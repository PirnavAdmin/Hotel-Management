-- ============================================================================
-- PIRNAV SaaS Phase 3.46 – Canonical Subscription Plans & Custom Pricing Quotes
-- Target: MySQL 8.0+ (Non-destructive, idempotent; preserves existing tenant data)
-- Compatibility: Aligns with HMS.Models.SubscriptionPlan, CustomPricingQuote,
--                TenantSubscription, AppDbContext, and PIRNAV_SAAS_STORED_PROCEDURES.sql
-- Prerequisite: PIRNAV_SAAS_PHASE_3_31A_MIGRATION.sql (`organizations`, `tenant_subscriptions`)
-- Required Before: PIRNAV_SAAS_STORED_PROCEDURES.sql (`sp_saas_ApproveRegistration`,
--                  `sp_saas_GetSubscriptions` read `subscription_plans` and
--                  `tenant_subscriptions.subscription_plan_id`)
-- IMPORTANT: Contains NO DROP TABLE, TRUNCATE, or DELETE statements.
--            Review and run on an approved DB backup before deploying.
-- ============================================================================

-- Guard against an obsolete pre-existing schema (e.g., earlier draft with
-- `subscription_plans.name` instead of `plan_name`, or `custom_pricing_quotes`
-- without `quote_code`). Fails loudly rather than silently masking mismatches.
DROP PROCEDURE IF EXISTS `phase3_46_verify_schema_compatibility`;
DELIMITER //
CREATE PROCEDURE `phase3_46_verify_schema_compatibility`()
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'subscription_plans'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'subscription_plans' AND COLUMN_NAME = 'plan_name'
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Phase 3.46 aborted: existing subscription_plans lacks plan_name; inspect and migrate manually before proceeding.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.TABLES
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'custom_pricing_quotes'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'custom_pricing_quotes' AND COLUMN_NAME = 'quote_code'
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Phase 3.46 aborted: existing custom_pricing_quotes lacks quote_code; inspect and migrate manually before proceeding.';
    END IF;
END//
DELIMITER ;
CALL `phase3_46_verify_schema_compatibility`();
DROP PROCEDURE `phase3_46_verify_schema_compatibility`;

-- 1. Subscription Plans Catalog (`HMS.Models.SubscriptionPlan`)
CREATE TABLE IF NOT EXISTS `subscription_plans` (
    `subscription_plan_id` BIGINT NOT NULL AUTO_INCREMENT,
    `plan_key` VARCHAR(60) NOT NULL,
    `plan_name` VARCHAR(100) NOT NULL,
    `description` VARCHAR(500) NULL,
    `monthly_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `annual_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `annual_discount_percent` DECIMAL(5,2) NOT NULL DEFAULT 20.00,
    `branch_limit` INT NOT NULL DEFAULT 1,
    `user_limit` INT NOT NULL DEFAULT 15,
    `trial_days` INT NOT NULL DEFAULT 14,
    `enabled_modules_json` TEXT NULL,
    `is_custom` TINYINT(1) NOT NULL DEFAULT 0,
    `is_active` TINYINT(1) NOT NULL DEFAULT 1,
    `display_order` INT NOT NULL DEFAULT 0,
    `created_by_user_id` BIGINT NULL,
    `updated_by_user_id` BIGINT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`subscription_plan_id`),
    UNIQUE KEY `ux_subscription_plans_plan_key` (`plan_key`),
    KEY `ix_subscription_plans_active_order` (`is_active`, `display_order`),
    KEY `ix_subscription_plans_created_by` (`created_by_user_id`),
    KEY `ix_subscription_plans_updated_by` (`updated_by_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Custom Pricing Quotes (`HMS.Models.CustomPricingQuote`)
-- Note: `created_by_user_id` and `approved_by_user_id` omit FKs to `users`
-- due to legacy `users.user_id` BIGINT UNSIGNED compatibility.
CREATE TABLE IF NOT EXISTS `custom_pricing_quotes` (
    `custom_pricing_quote_id` BIGINT NOT NULL AUTO_INCREMENT,
    `quote_code` VARCHAR(40) NOT NULL,
    `organization_id` BIGINT NULL,
    `base_plan_id` BIGINT NULL,
    `customer_name` VARCHAR(160) NULL,
    `contact_email` VARCHAR(150) NULL,
    `branch_count` INT NOT NULL DEFAULT 1,
    `user_count` INT NOT NULL DEFAULT 15,
    `billing_cycle` VARCHAR(20) NOT NULL DEFAULT 'monthly',
    `selected_addons_json` TEXT NULL,
    `base_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 1499.00,
    `extra_branches_cost_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `extra_users_cost_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `addons_cost_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `discount_percent` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
    `monthly_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `annual_price_inr` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    `status` VARCHAR(30) NOT NULL DEFAULT 'Draft',
    `notes` VARCHAR(1000) NULL,
    `created_by_user_id` BIGINT NULL,
    `approved_by_user_id` BIGINT NULL,
    `approved_at` DATETIME(6) NULL,
    `expires_at` DATETIME(6) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`custom_pricing_quote_id`),
    UNIQUE KEY `ux_custom_pricing_quotes_code` (`quote_code`),
    KEY `ix_cpq_org_status` (`organization_id`, `status`),
    KEY `ix_cpq_base_plan` (`base_plan_id`),
    KEY `ix_cpq_status_created` (`status`, `created_at`),
    KEY `ix_cpq_created_by` (`created_by_user_id`),
    KEY `ix_cpq_approved_by` (`approved_by_user_id`),
    CONSTRAINT `fk_cpq_organization` FOREIGN KEY (`organization_id`)
        REFERENCES `organizations` (`organization_id`) ON DELETE SET NULL,
    CONSTRAINT `fk_cpq_base_plan` FOREIGN KEY (`base_plan_id`)
        REFERENCES `subscription_plans` (`subscription_plan_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Safely link `tenant_subscriptions.subscription_plan_id` -> `subscription_plans`
SET @ts_plan_col_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tenant_subscriptions'
      AND COLUMN_NAME = 'subscription_plan_id'
);
SET @sql_add_ts_plan_col := IF(
    @ts_plan_col_exists = 0,
    'ALTER TABLE `tenant_subscriptions` ADD COLUMN `subscription_plan_id` BIGINT NULL AFTER `organization_id`, ADD INDEX `ix_tsub_plan_id` (`subscription_plan_id`)',
    'SELECT ''tenant_subscriptions.subscription_plan_id already exists'' AS migration_status'
);
PREPARE stmt_add_ts_plan_col FROM @sql_add_ts_plan_col;
EXECUTE stmt_add_ts_plan_col;
DEALLOCATE PREPARE stmt_add_ts_plan_col;

SET @ts_plan_idx_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tenant_subscriptions'
      AND INDEX_NAME = 'ix_tsub_plan_id'
);
SET @sql_add_ts_plan_idx := IF(
    @ts_plan_idx_exists = 0,
    'ALTER TABLE `tenant_subscriptions` ADD INDEX `ix_tsub_plan_id` (`subscription_plan_id`)',
    'SELECT ''ix_tsub_plan_id already exists'' AS migration_status'
);
PREPARE stmt_add_ts_plan_idx FROM @sql_add_ts_plan_idx;
EXECUTE stmt_add_ts_plan_idx;
DEALLOCATE PREPARE stmt_add_ts_plan_idx;

SET @ts_plan_fk_exists := (
    SELECT COUNT(*)
    FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
    WHERE CONSTRAINT_SCHEMA = DATABASE()
      AND TABLE_NAME = 'tenant_subscriptions'
      AND CONSTRAINT_NAME = 'fk_tsub_subscription_plan'
);
SET @sql_add_ts_plan_fk := IF(
    @ts_plan_fk_exists = 0,
    'ALTER TABLE `tenant_subscriptions` ADD CONSTRAINT `fk_tsub_subscription_plan` FOREIGN KEY (`subscription_plan_id`) REFERENCES `subscription_plans` (`subscription_plan_id`) ON DELETE SET NULL',
    'SELECT ''fk_tsub_subscription_plan already exists'' AS migration_status'
);
PREPARE stmt_add_ts_plan_fk FROM @sql_add_ts_plan_fk;
EXECUTE stmt_add_ts_plan_fk;
DEALLOCATE PREPARE stmt_add_ts_plan_fk;

-- 4. Idempotent baseline plan seeds (never overwrites existing records)
INSERT INTO `subscription_plans` (
    `plan_key`, `plan_name`, `description`, `monthly_price_inr`, `annual_price_inr`, `annual_discount_percent`,
    `branch_limit`, `user_limit`, `trial_days`, `enabled_modules_json`, `is_custom`, `is_active`, `display_order`
)
SELECT
    'single-outlet',
    'Single Outlet',
    'Core single-branch restaurant POS, KOT, and QR self-service plan',
    2499.00,
    23990.40,
    20.00,
    1,
    15,
    14,
    '["Dine-In POS","Takeaway","Kitchen KOT","QR Self-Service"]',
    0,
    1,
    1
WHERE NOT EXISTS (
    SELECT 1 FROM `subscription_plans` WHERE `plan_key` = 'single-outlet'
);

INSERT INTO `subscription_plans` (
    `plan_key`, `plan_name`, `description`, `monthly_price_inr`, `annual_price_inr`, `annual_discount_percent`,
    `branch_limit`, `user_limit`, `trial_days`, `enabled_modules_json`, `is_custom`, `is_active`, `display_order`
)
SELECT
    'growth-multi',
    'Growth Multi-Branch',
    'Multi-outlet restaurant plan with centralized reporting and branch management',
    4999.00,
    47990.40,
    20.00,
    5,
    60,
    14,
    '["Dine-In POS","Takeaway","Kitchen KOT","QR Self-Service","Multi-Branch","Centralized Reports"]',
    0,
    1,
    2
WHERE NOT EXISTS (
    SELECT 1 FROM `subscription_plans` WHERE `plan_key` = 'growth-multi'
);

INSERT INTO `subscription_plans` (
    `plan_key`, `plan_name`, `description`, `monthly_price_inr`, `annual_price_inr`, `annual_discount_percent`,
    `branch_limit`, `user_limit`, `trial_days`, `enabled_modules_json`, `is_custom`, `is_active`, `display_order`
)
SELECT
    'enterprise',
    'Enterprise Chain',
    'Multi-brand enterprise hospitality plan with custom RBAC, audit logs, and priority SLA',
    0.00,
    0.00,
    20.00,
    9999,
    9999,
    14,
    '["Dine-In POS","Takeaway","Kitchen KOT","QR Self-Service","Multi-Branch","Multi-Brand","Custom RBAC","Audit Logs","Priority SLA"]',
    1,
    1,
    3
WHERE NOT EXISTS (
    SELECT 1 FROM `subscription_plans` WHERE `plan_key` = 'enterprise'
);

-- 5. Non-destructive FK link backfill only where subscription_plan_id is NULL
UPDATE `tenant_subscriptions` ts
JOIN `subscription_plans` sp ON sp.`plan_key` = ts.`plan_key`
SET ts.`subscription_plan_id` = sp.`subscription_plan_id`
WHERE ts.`subscription_plan_id` IS NULL;
