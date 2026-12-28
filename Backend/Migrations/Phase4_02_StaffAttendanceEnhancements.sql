-- Phase 4.02: Staff Attendance Enhancements (branch scoping, breaks, net/overtime hours, admin edit audit)
-- Safe, idempotent MySQL 8.0+ / 8.4+ migration for hoteldb.attendances
-- Uses information_schema.COLUMNS / information_schema.STATISTICS guards with PREPARE/EXECUTE
-- to avoid ERROR 1064 (no ADD COLUMN IF NOT EXISTS in MySQL 8.4), ERROR 1060 (duplicate column),
-- and ERROR 1061 (duplicate index).

SET @db := DATABASE();

-- branch_id
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND COLUMN_NAME = 'branch_id'
        ),
        'SELECT 1',
        'ALTER TABLE `attendances` ADD COLUMN `branch_id` BIGINT NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- break_start
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND COLUMN_NAME = 'break_start'
        ),
        'SELECT 1',
        'ALTER TABLE `attendances` ADD COLUMN `break_start` DATETIME NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- break_end
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND COLUMN_NAME = 'break_end'
        ),
        'SELECT 1',
        'ALTER TABLE `attendances` ADD COLUMN `break_end` DATETIME NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- break_minutes
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND COLUMN_NAME = 'break_minutes'
        ),
        'SELECT 1',
        'ALTER TABLE `attendances` ADD COLUMN `break_minutes` INT NOT NULL DEFAULT 0'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- net_minutes
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND COLUMN_NAME = 'net_minutes'
        ),
        'SELECT 1',
        'ALTER TABLE `attendances` ADD COLUMN `net_minutes` INT NOT NULL DEFAULT 0'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- overtime_minutes
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND COLUMN_NAME = 'overtime_minutes'
        ),
        'SELECT 1',
        'ALTER TABLE `attendances` ADD COLUMN `overtime_minutes` INT NOT NULL DEFAULT 0'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- edited_by_user_id
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND COLUMN_NAME = 'edited_by_user_id'
        ),
        'SELECT 1',
        'ALTER TABLE `attendances` ADD COLUMN `edited_by_user_id` BIGINT NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- edited_at
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND COLUMN_NAME = 'edited_at'
        ),
        'SELECT 1',
        'ALTER TABLE `attendances` ADD COLUMN `edited_at` DATETIME NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- edit_reason
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND COLUMN_NAME = 'edit_reason'
        ),
        'SELECT 1',
        'ALTER TABLE `attendances` ADD COLUMN `edit_reason` VARCHAR(300) NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Index on (branch_id, check_in)
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'attendances' AND INDEX_NAME = 'idx_attendances_branch_checkin'
        ),
        'SELECT 1',
        'CREATE INDEX `idx_attendances_branch_checkin` ON `attendances` (`branch_id`, `check_in`)'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
