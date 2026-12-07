-- ============================================================================
-- PIRNAV SaaS Phase 3.79 – Super Admin Session Management & JWT Revocation
-- Target: MySQL 8.0+ (Non-destructive, idempotent; preserves all existing data)
-- Compatibility: Aligns with users and organizations tables without altering them
-- IMPORTANT: Contains NO DROP, DELETE, or ALTER statements on existing tables.
--            Review and run on an approved DB backup before deploying Phase 3.79.
--            NOTE: Deploying Phase 3.79 code requires this table to exist so
--            staff/admin/SuperAdmin login and JWT sid validation succeed.
-- ============================================================================

CREATE TABLE IF NOT EXISTS `user_sessions` (
    `user_session_id` BIGINT NOT NULL AUTO_INCREMENT,
    `session_key` VARCHAR(64) NOT NULL,
    `user_id` BIGINT NOT NULL,
    `organization_id` BIGINT NULL,
    `restaurant_id` BIGINT NULL,
    `branch_id` BIGINT NULL,
    `role_name` VARCHAR(60) NOT NULL,
    `ip_address` VARCHAR(64) NULL,
    `user_agent` VARCHAR(512) NULL,
    `device_summary` VARCHAR(160) NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'Active',
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `last_activity_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `expires_at` DATETIME(6) NOT NULL,
    `revoked_at` DATETIME(6) NULL,
    `revoked_by_user_id` BIGINT NULL,
    `revocation_reason` VARCHAR(500) NULL,
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (`user_session_id`),
    UNIQUE KEY `ux_user_sessions_session_key` (`session_key`),
    KEY `ix_us_user_status_expires` (`user_id`, `status`, `expires_at`),
    KEY `ix_us_org_status_created` (`organization_id`, `status`, `created_at`),
    KEY `ix_us_status_created` (`status`, `created_at`),
    KEY `ix_us_revoked_by_user_id` (`revoked_by_user_id`),
    CONSTRAINT `fk_us_user` FOREIGN KEY (`user_id`)
        REFERENCES `users` (`user_id`) ON DELETE CASCADE,
    CONSTRAINT `fk_us_organization` FOREIGN KEY (`organization_id`)
        REFERENCES `organizations` (`organization_id`) ON DELETE SET NULL,
    CONSTRAINT `fk_us_revoked_by_user` FOREIGN KEY (`revoked_by_user_id`)
        REFERENCES `users` (`user_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- ROLLBACK GUIDANCE (DO NOT RUN AUTOMATICALLY)
-- ============================================================================
-- Because this migration only creates `user_sessions` and makes no changes
-- to `users` or other existing tables:
-- 1. Roll back application deployment to pre-Phase 3.79 first so JWT sid
--    validation no longer queries `user_sessions`.
-- 2. Back up session records if needed:
--      CREATE TABLE `backup_user_sessions_phase379`
--        AS SELECT * FROM `user_sessions`;
-- 3. Drop the table only after rollback verification:
--      DROP TABLE IF EXISTS `user_sessions`;
-- ============================================================================
