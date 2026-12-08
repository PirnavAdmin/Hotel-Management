-- ============================================================================
-- PIRNAV SaaS Phase 3.77 – Canonical Multi-Brand Management Migration
-- Target: MySQL 8.0+ (Non-destructive, idempotent; preserves all existing data)
-- Compatibility: Aligns with HMS.Models.Brand, BrandTenant, BrandRestaurant,
--                and AppDbContext (DeleteBehavior.Restrict on org/restaurant)
-- Prerequisites: PIRNAV_SAAS_PHASE_3_31A_MIGRATION.sql (`organizations`, `restaurants`)
-- Supersedes: Backend/Migrations/Phase3_77_Brands.sql (obsolete draft)
-- IMPORTANT: Contains NO DROP TABLE, TRUNCATE, or DELETE statements.
--            Does NOT use ON DELETE CASCADE on `brands.organization_id`.
--            Review and run on an approved DB backup before deploying.
-- ============================================================================

-- 1. Create `brands` if missing (canonical schema)
CREATE TABLE IF NOT EXISTS `brands` (
    `brand_id` BIGINT NOT NULL AUTO_INCREMENT,
    `organization_id` BIGINT NULL,
    `brand_name` VARCHAR(160) NOT NULL,
    `brand_key` VARCHAR(80) NOT NULL,
    `description` VARCHAR(500) NULL,
    `logo_url` VARCHAR(1000) NULL,
    `contact_email` VARCHAR(150) NULL,
    `contact_phone` VARCHAR(25) NULL,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Active',
    `created_by_user_id` BIGINT NULL,
    `updated_by_user_id` BIGINT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    `deleted_at` DATETIME(6) NULL,
    PRIMARY KEY (`brand_id`),
    UNIQUE KEY `ux_brands_brand_key` (`brand_key`),
    KEY `ix_brands_organization_id` (`organization_id`),
    KEY `ix_brands_status` (`status`),
    KEY `ix_brands_deleted_at` (`deleted_at`),
    CONSTRAINT `fk_brands_organization` FOREIGN KEY (`organization_id`)
        REFERENCES `organizations` (`organization_id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Non-destructive upgrade path if an older incomplete `brands` table exists
--    (e.g., from obsolete Phase3_77_Brands.sql with `name`, NOT NULL org, or ON DELETE CASCADE)
DROP PROCEDURE IF EXISTS `phase3_77_upgrade_brands`;
DELIMITER //
CREATE PROCEDURE `phase3_77_upgrade_brands`()
BEGIN
    DECLARE v_has_brand_name INT DEFAULT 0;
    DECLARE v_has_legacy_name INT DEFAULT 0;
    DECLARE v_has_old_cascade_fk INT DEFAULT 0;
    DECLARE v_has_new_restrict_fk INT DEFAULT 0;

    SELECT COUNT(*) INTO v_has_brand_name
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND COLUMN_NAME = 'brand_name';

    SELECT COUNT(*) INTO v_has_legacy_name
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND COLUMN_NAME = 'name';

    IF v_has_brand_name = 0 THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD COLUMN `brand_name` VARCHAR(160) NOT NULL DEFAULT '''' AFTER `organization_id`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;

        IF v_has_legacy_name > 0 THEN
            SET @sql_stmt = 'UPDATE `brands` SET `brand_name` = COALESCE(`name`, '''') WHERE `brand_name` = ''''';
            PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
        END IF;
    END IF;

    -- Allow EF inserts that omit legacy `name` column if it exists from Phase3_77_Brands.sql
    IF v_has_legacy_name > 0 THEN
        SET @sql_stmt = 'ALTER TABLE `brands` MODIFY COLUMN `name` VARCHAR(120) NULL DEFAULT NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    -- Remove conflicting ON DELETE CASCADE FK (`fk_brands_org`) if present from obsolete draft
    SELECT COUNT(*) INTO v_has_old_cascade_fk
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'brands'
      AND CONSTRAINT_NAME = 'fk_brands_org'
      AND CONSTRAINT_TYPE = 'FOREIGN KEY';

    IF v_has_old_cascade_fk > 0 THEN
        SET @sql_stmt = 'ALTER TABLE `brands` DROP FOREIGN KEY `fk_brands_org`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    -- Align `organization_id` nullability, `description` nullability, and `logo_url` length (1000)
    IF EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands'
          AND COLUMN_NAME = 'organization_id' AND IS_NULLABLE = 'NO'
    ) THEN
        SET @sql_stmt = 'ALTER TABLE `brands` MODIFY COLUMN `organization_id` BIGINT NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands'
          AND COLUMN_NAME = 'description' AND IS_NULLABLE = 'NO'
    ) THEN
        SET @sql_stmt = 'ALTER TABLE `brands` MODIFY COLUMN `description` VARCHAR(500) NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands'
          AND COLUMN_NAME = 'logo_url' AND COALESCE(CHARACTER_MAXIMUM_LENGTH, 0) < 1000
    ) THEN
        SET @sql_stmt = 'ALTER TABLE `brands` MODIFY COLUMN `logo_url` VARCHAR(1000) NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    -- Add missing contact, audit, and soft-delete columns
    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND COLUMN_NAME = 'contact_email') THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD COLUMN `contact_email` VARCHAR(150) NULL AFTER `logo_url`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND COLUMN_NAME = 'contact_phone') THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD COLUMN `contact_phone` VARCHAR(25) NULL AFTER `contact_email`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND COLUMN_NAME = 'created_by_user_id') THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD COLUMN `created_by_user_id` BIGINT NULL AFTER `status`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND COLUMN_NAME = 'updated_by_user_id') THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD COLUMN `updated_by_user_id` BIGINT NULL AFTER `created_by_user_id`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND COLUMN_NAME = 'deleted_at') THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD COLUMN `deleted_at` DATETIME(6) NULL AFTER `updated_at`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    -- Ensure canonical indexes
    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND INDEX_NAME = 'ux_brands_brand_key') THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD UNIQUE KEY `ux_brands_brand_key` (`brand_key`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND INDEX_NAME = 'ix_brands_organization_id') THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD INDEX `ix_brands_organization_id` (`organization_id`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND INDEX_NAME = 'ix_brands_status') THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD INDEX `ix_brands_status` (`status`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'brands' AND INDEX_NAME = 'ix_brands_deleted_at') THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD INDEX `ix_brands_deleted_at` (`deleted_at`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    -- Ensure canonical Restrict FK (`fk_brands_organization`)
    SELECT COUNT(*) INTO v_has_new_restrict_fk
    FROM information_schema.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'brands'
      AND CONSTRAINT_NAME = 'fk_brands_organization'
      AND CONSTRAINT_TYPE = 'FOREIGN KEY';

    IF v_has_new_restrict_fk = 0 THEN
        SET @sql_stmt = 'ALTER TABLE `brands` ADD CONSTRAINT `fk_brands_organization` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`organization_id`) ON DELETE RESTRICT';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;
END//
DELIMITER ;
CALL `phase3_77_upgrade_brands`();
DROP PROCEDURE `phase3_77_upgrade_brands`;

-- 3. Brand-to-Organization Associations (`HMS.Models.BrandTenant`)
CREATE TABLE IF NOT EXISTS `brand_tenants` (
    `brand_tenant_id` BIGINT NOT NULL AUTO_INCREMENT,
    `brand_id` BIGINT NOT NULL,
    `organization_id` BIGINT NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`brand_tenant_id`),
    UNIQUE KEY `ux_brand_tenants_brand_org` (`brand_id`, `organization_id`),
    KEY `ix_brand_tenants_organization_id` (`organization_id`),
    CONSTRAINT `fk_brand_tenants_brand` FOREIGN KEY (`brand_id`)
        REFERENCES `brands` (`brand_id`) ON DELETE CASCADE,
    CONSTRAINT `fk_brand_tenants_organization` FOREIGN KEY (`organization_id`)
        REFERENCES `organizations` (`organization_id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Brand-to-Restaurant Associations (`HMS.Models.BrandRestaurant`)
CREATE TABLE IF NOT EXISTS `brand_restaurants` (
    `brand_restaurant_id` BIGINT NOT NULL AUTO_INCREMENT,
    `brand_id` BIGINT NOT NULL,
    `organization_id` BIGINT NOT NULL,
    `restaurant_id` BIGINT NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`brand_restaurant_id`),
    UNIQUE KEY `ux_brand_restaurants_brand_rest` (`brand_id`, `restaurant_id`),
    KEY `ix_brand_restaurants_organization_id` (`organization_id`),
    KEY `ix_brand_restaurants_restaurant_id` (`restaurant_id`),
    CONSTRAINT `fk_brand_restaurants_brand` FOREIGN KEY (`brand_id`)
        REFERENCES `brands` (`brand_id`) ON DELETE CASCADE,
    CONSTRAINT `fk_brand_restaurants_organization` FOREIGN KEY (`organization_id`)
        REFERENCES `organizations` (`organization_id`) ON DELETE RESTRICT,
    CONSTRAINT `fk_brand_restaurants_restaurant` FOREIGN KEY (`restaurant_id`)
        REFERENCES `restaurants` (`restaurant_id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
