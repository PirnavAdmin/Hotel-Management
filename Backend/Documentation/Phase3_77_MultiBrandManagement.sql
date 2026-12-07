-- ============================================================================
-- PIRNAV SaaS Phase 3.77 – Super Admin Multi-Brand Management Migration
-- Target: MySQL 8.0+ (Non-destructive, idempotent; preserves all existing data)
-- Compatibility: Aligns with organizations, restaurants, branches, and users
-- IMPORTANT: Contains NO DROP, DELETE, or ALTER statements on existing tables.
--            Review and run on an approved DB backup before deploying Phase 3.77.
-- ============================================================================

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

-- ============================================================================
-- ROLLBACK GUIDANCE (DO NOT RUN AUTOMATICALLY)
-- ============================================================================
-- Because this migration only adds new tables (`brands`, `brand_tenants`,
-- `brand_restaurants`) and does not alter `organizations`, `restaurants`,
-- `branches`, or `restaurant_settings`:
-- 1. If rolling back code prior to any production brand writes:
--      DROP TABLE IF EXISTS `brand_restaurants`;
--      DROP TABLE IF EXISTS `brand_tenants`;
--      DROP TABLE IF EXISTS `brands`;
-- 2. If brands have already been created in production, export backups first:
--      CREATE TABLE `backup_brands_phase377` AS SELECT * FROM `brands`;
--      CREATE TABLE `backup_brand_tenants_phase377` AS SELECT * FROM `brand_tenants`;
--      CREATE TABLE `backup_brand_restaurants_phase377` AS SELECT * FROM `brand_restaurants`;
--    before deciding whether to retire or drop the tables.
-- ============================================================================
