-- ============================================================================
-- PIRNAV SaaS Phase 3.78 – Super Admin Notifications & Alerts Migration
-- Target: MySQL 8.0+ (Non-destructive, idempotent; preserves all existing data)
-- Compatibility: Aligns with organizations and users tables
-- IMPORTANT: Contains NO DROP, DELETE, or ALTER statements on existing tables.
--            Review and run on an approved DB backup before deploying Phase 3.78.
-- ============================================================================

CREATE TABLE IF NOT EXISTS `platform_notifications` (
    `notification_id` BIGINT NOT NULL AUTO_INCREMENT,
    `scope` VARCHAR(30) NOT NULL DEFAULT 'Platform',
    `organization_id` BIGINT NULL,
    `target_user_id` BIGINT NULL,
    `title` VARCHAR(200) NOT NULL,
    `message` VARCHAR(2000) NOT NULL,
    `category` VARCHAR(50) NOT NULL DEFAULT 'System',
    `severity` VARCHAR(20) NOT NULL DEFAULT 'INFO',
    `status` VARCHAR(20) NOT NULL DEFAULT 'Unread',
    `source_type` VARCHAR(60) NULL,
    `source_record_id` BIGINT NULL,
    `action_module` VARCHAR(60) NULL,
    `action_record_id` BIGINT NULL,
    `dedupe_key` VARCHAR(120) NULL,
    `created_by_user_id` BIGINT NULL,
    `read_by_user_id` BIGINT NULL,
    `read_at` DATETIME(6) NULL,
    `archived_by_user_id` BIGINT NULL,
    `archived_at` DATETIME(6) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`notification_id`),
    UNIQUE KEY `ux_platform_notifications_dedupe_key` (`dedupe_key`),
    KEY `ix_pn_status_severity_category_created` (`status`, `severity`, `category`, `created_at`),
    KEY `ix_pn_org_status_created` (`organization_id`, `status`, `created_at`),
    KEY `ix_pn_target_user_status` (`target_user_id`, `status`),
    CONSTRAINT `fk_pn_organization` FOREIGN KEY (`organization_id`)
        REFERENCES `organizations` (`organization_id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- ROLLBACK GUIDANCE (DO NOT RUN AUTOMATICALLY)
-- ============================================================================
-- Because this migration only creates `platform_notifications` and makes no
-- changes to existing tables:
-- 1. If rolling back prior to production notification writes:
--      DROP TABLE IF EXISTS `platform_notifications`;
-- 2. If notifications already exist in production, take a backup first:
--      CREATE TABLE `backup_platform_notifications_phase378`
--        AS SELECT * FROM `platform_notifications`;
--    before deciding whether to retain or drop the table.
-- ============================================================================
