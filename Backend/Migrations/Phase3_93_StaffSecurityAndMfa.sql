-- ============================================================================
-- PIRNAV SaaS Phase 3.93 – Staff/Admin Login Security, Lockout & TOTP MFA
-- Target: MySQL 8.0+ (Non-destructive, idempotent; preserves all existing data)
-- Compatibility: Aligns with HMS.Models.User, HMS.Models.AuditLog, AppDbContext,
--                AuthService, StaffMfaService, AuthController, SuperAdminController.
-- IMPORTANT: Contains NO DROP TABLE, TRUNCATE, or DELETE statements.
--            Review and run on an approved DB backup BEFORE backend deployment.
-- ============================================================================

DROP PROCEDURE IF EXISTS `phase3_93_upgrade_staff_security`;
DELIMITER //
CREATE PROCEDURE `phase3_93_upgrade_staff_security`()
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'failed_login_attempts') THEN
        SET @sql_stmt = 'ALTER TABLE `users` ADD COLUMN `failed_login_attempts` INT NOT NULL DEFAULT 0';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'lockout_until') THEN
        SET @sql_stmt = 'ALTER TABLE `users` ADD COLUMN `lockout_until` DATETIME(6) NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'last_failed_login_at') THEN
        SET @sql_stmt = 'ALTER TABLE `users` ADD COLUMN `last_failed_login_at` DATETIME(6) NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_enabled') THEN
        SET @sql_stmt = 'ALTER TABLE `users` ADD COLUMN `mfa_enabled` TINYINT(1) NOT NULL DEFAULT 0';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_secret_encrypted') THEN
        SET @sql_stmt = 'ALTER TABLE `users` ADD COLUMN `mfa_secret_encrypted` VARCHAR(512) NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_recovery_codes_json') THEN
        SET @sql_stmt = 'ALTER TABLE `users` ADD COLUMN `mfa_recovery_codes_json` TEXT NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'mfa_enrolled_at') THEN
        SET @sql_stmt = 'ALTER TABLE `users` ADD COLUMN `mfa_enrolled_at` DATETIME(6) NULL';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'ix_users_lockout_until') THEN
        SET @sql_stmt = 'CREATE INDEX `ix_users_lockout_until` ON `users` (`lockout_until`)';
        PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
    END IF;

    IF EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs') THEN
        IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'username') THEN
            SET @sql_stmt = 'ALTER TABLE `audit_logs` ADD COLUMN `username` VARCHAR(100) NULL DEFAULT ''System'' AFTER `user_id`';
            PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
        END IF;

        IF NOT EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'audit_logs' AND COLUMN_NAME = 'severity') THEN
            SET @sql_stmt = 'ALTER TABLE `audit_logs` ADD COLUMN `severity` VARCHAR(20) NOT NULL DEFAULT ''INFO'' AFTER `ip_address`';
            PREPARE s FROM @sql_stmt; EXECUTE s; DEALLOCATE PREPARE s;
        END IF;
    END IF;
END //
DELIMITER ;

CALL `phase3_93_upgrade_staff_security`();
DROP PROCEDURE IF EXISTS `phase3_93_upgrade_staff_security`;
