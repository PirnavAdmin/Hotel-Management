-- ============================================================================
-- PIRNAV SaaS Phase 3.79 – Canonical Server-Side User Sessions & JWT Revocation
-- Target: MySQL 8.0+ (Non-destructive, idempotent; preserves all existing data)
-- Compatibility: Aligns with HMS.Models.UserSession, AppDbContext,
--                AuthService.GenerateJwtToken, SessionSecurityService, and
--                SuperAdminController session endpoints.
-- Prerequisite: PIRNAV_SAAS_PHASE_3_31A_MIGRATION.sql (`organizations`)
-- Supersedes: Backend/Migrations/Phase3_47_UserSessions.sql (obsolete draft)
-- Foreign Key Note:
--   - `organization_id` references `organizations(organization_id)` (BIGINT)
--     with ON DELETE SET NULL, matching AppDbContext DeleteBehavior.SetNull.
--   - `user_id` and `revoked_by_user_id` intentionally omit FKs to `users(user_id)`
--     because legacy MySQL `users.user_id` is `BIGINT UNSIGNED` while SaaS
--     session columns are signed `BIGINT` (matching Phase3_83 pattern and avoiding
--     MySQL Error 3780 FK incompatibility).
-- IMPORTANT: Contains NO DROP TABLE, TRUNCATE, or DELETE statements.
--            Review and run on an approved DB backup BEFORE backend deployment.
-- ============================================================================

-- Case A: `user_sessions` does not exist yet
CREATE TABLE IF NOT EXISTS `user_sessions` (
    `user_session_id` BIGINT NOT NULL AUTO_INCREMENT,
    `session_key` VARCHAR(64) NOT NULL,
    `user_id` BIGINT NOT NULL,
    `organization_id` BIGINT NULL,
    `restaurant_id` BIGINT NULL,
    `branch_id` BIGINT NULL,
    `role_name` VARCHAR(60) NOT NULL DEFAULT '',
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
    CONSTRAINT `fk_us_organization` FOREIGN KEY (`organization_id`)
        REFERENCES `organizations` (`organization_id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Case B: `user_sessions` already exists (e.g., from obsolete Phase3_47_UserSessions.sql)
-- Non-destructively adds missing columns, backfills status/timestamps, widens
-- `revocation_reason`, and creates missing indexes and organization FK.
DROP PROCEDURE IF EXISTS `phase3_79_upgrade_user_sessions`;
DELIMITER //
CREATE PROCEDURE `phase3_79_upgrade_user_sessions`()
BEGIN
    DECLARE v_has_issued_at INT DEFAULT 0;
    DECLARE v_added_created_at INT DEFAULT 0;
    DECLARE v_added_status INT DEFAULT 0;

    SELECT COUNT(*) INTO v_has_issued_at
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'issued_at';

    -- Nullable/metadata columns
    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'organization_id') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `organization_id` BIGINT NULL AFTER `user_id`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'restaurant_id') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `restaurant_id` BIGINT NULL AFTER `organization_id`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'branch_id') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `branch_id` BIGINT NULL AFTER `restaurant_id`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'role_name') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `role_name` VARCHAR(60) NOT NULL DEFAULT '''' AFTER `branch_id`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'ip_address') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `ip_address` VARCHAR(64) NULL AFTER `role_name`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'user_agent') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `user_agent` VARCHAR(512) NULL AFTER `ip_address`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'device_summary') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `device_summary` VARCHAR(160) NULL AFTER `user_agent`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'status') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `status` VARCHAR(20) NOT NULL DEFAULT ''Active'' AFTER `device_summary`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
        SET v_added_status = 1;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'created_at') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) AFTER `status`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
        SET v_added_created_at = 1;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'last_activity_at') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `last_activity_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) AFTER `created_at`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'expires_at') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `expires_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) AFTER `last_activity_at`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'revoked_at') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `revoked_at` DATETIME(6) NULL AFTER `expires_at`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'revoked_by_user_id') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `revoked_by_user_id` BIGINT NULL AFTER `revoked_at`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'revocation_reason') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `revocation_reason` VARCHAR(500) NULL AFTER `revoked_by_user_id`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    ELSEIF EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions'
          AND COLUMN_NAME = 'revocation_reason' AND COALESCE(CHARACTER_MAXIMUM_LENGTH, 0) < 500
    ) THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` MODIFY COLUMN `revocation_reason` VARCHAR(500) NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND COLUMN_NAME = 'updated_at') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD COLUMN `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6) AFTER `revocation_reason`';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    -- Preserve Phase 3.47 `issued_at` column without breaking EF inserts that omit it
    IF v_has_issued_at > 0 THEN
        IF v_added_created_at > 0 THEN
            SET @sql_stmt = 'UPDATE `user_sessions` SET `created_at` = COALESCE(`issued_at`, `created_at`), `last_activity_at` = COALESCE(`issued_at`, `last_activity_at`)';
            PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
        END IF;

        SET @sql_stmt = 'ALTER TABLE `user_sessions` MODIFY COLUMN `issued_at` DATETIME NULL DEFAULT CURRENT_TIMESTAMP';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    -- Derive accurate `status` for any pre-existing Phase 3.47 rows
    IF v_added_status > 0 THEN
        SET @sql_stmt = 'UPDATE `user_sessions` SET `status` = ''Revoked'' WHERE `revoked_at` IS NOT NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;

        SET @sql_stmt = 'UPDATE `user_sessions` SET `status` = ''Expired'' WHERE `revoked_at` IS NULL AND `expires_at` <= UTC_TIMESTAMP(6)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    -- Ensure canonical indexes
    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND INDEX_NAME = 'ux_user_sessions_session_key') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD UNIQUE KEY `ux_user_sessions_session_key` (`session_key`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND INDEX_NAME = 'ix_us_user_status_expires') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD INDEX `ix_us_user_status_expires` (`user_id`, `status`, `expires_at`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND INDEX_NAME = 'ix_us_org_status_created') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD INDEX `ix_us_org_status_created` (`organization_id`, `status`, `created_at`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND INDEX_NAME = 'ix_us_status_created') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD INDEX `ix_us_status_created` (`status`, `created_at`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_sessions' AND INDEX_NAME = 'ix_us_revoked_by_user_id') THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD INDEX `ix_us_revoked_by_user_id` (`revoked_by_user_id`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    -- Ensure `fk_us_organization` exists
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE CONSTRAINT_SCHEMA = DATABASE()
          AND TABLE_NAME = 'user_sessions'
          AND CONSTRAINT_NAME = 'fk_us_organization'
          AND CONSTRAINT_TYPE = 'FOREIGN KEY'
    ) THEN
        SET @sql_stmt = 'ALTER TABLE `user_sessions` ADD CONSTRAINT `fk_us_organization` FOREIGN KEY (`organization_id`) REFERENCES `organizations` (`organization_id`) ON DELETE SET NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;
END//
DELIMITER ;
CALL `phase3_79_upgrade_user_sessions`();
DROP PROCEDURE `phase3_79_upgrade_user_sessions`;
