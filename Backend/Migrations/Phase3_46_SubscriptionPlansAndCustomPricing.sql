-- Phase 3.46: Subscription Plan Catalog & Custom Pricing Persistence
-- Run only when both target tables are absent. Existing tables are rejected for manual schema review;
-- this prevents CREATE TABLE IF NOT EXISTS from silently accepting an incompatible schema.

DROP PROCEDURE IF EXISTS phase3_46_assert_subscription_tables_absent;
DELIMITER //
CREATE PROCEDURE phase3_46_assert_subscription_tables_absent()
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = DATABASE()
          AND table_name IN ('subscription_plans', 'custom_pricing_quotes')
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Phase 3.46 stopped: inspect existing subscription tables before applying this migration.';
    END IF;
END//
DELIMITER ;

CALL phase3_46_assert_subscription_tables_absent();
DROP PROCEDURE phase3_46_assert_subscription_tables_absent;

CREATE TABLE subscription_plans (
    subscription_plan_id BIGINT NOT NULL AUTO_INCREMENT,
    plan_key VARCHAR(60) NOT NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(500) NOT NULL DEFAULT '',
    monthly_price_inr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    annual_price_inr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    currency VARCHAR(10) NOT NULL DEFAULT 'INR',
    branch_limit INT NOT NULL DEFAULT 1,
    user_limit INT NOT NULL DEFAULT 15,
    enabled_modules_json TEXT NULL,
    trial_days INT NOT NULL DEFAULT 14,
    status VARCHAR(30) NOT NULL DEFAULT 'Active',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (subscription_plan_id),
    UNIQUE KEY ux_subscription_plans_plan_key (plan_key),
    KEY ix_subscription_plans_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE custom_pricing_quotes (
    custom_pricing_quote_id BIGINT NOT NULL AUTO_INCREMENT,
    organization_id BIGINT NOT NULL,
    plan_key VARCHAR(60) NOT NULL DEFAULT 'custom',
    monthly_price_inr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    annual_price_inr DECIMAL(12,2) NOT NULL DEFAULT 0.00,
    branch_limit INT NOT NULL DEFAULT 1,
    user_limit INT NOT NULL DEFAULT 15,
    enabled_modules_json TEXT NULL,
    internal_notes VARCHAR(500) NOT NULL DEFAULT '',
    status VARCHAR(30) NOT NULL DEFAULT 'Active',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (custom_pricing_quote_id),
    KEY ix_custom_pricing_quotes_org_id (organization_id),
    KEY ix_custom_pricing_quotes_status (status),
    CONSTRAINT fk_custom_pricing_quotes_org
        FOREIGN KEY (organization_id) REFERENCES organizations (organization_id)
        ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
