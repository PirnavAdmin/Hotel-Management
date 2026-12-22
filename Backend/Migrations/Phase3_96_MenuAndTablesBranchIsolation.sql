-- =============================================================================
-- Phase 3.96: Menu Items, Menu Categories & Restaurant Tables Branch Isolation
-- =============================================================================
-- PURPOSE:
--   1. Ensure `branch_id` columns and indexes exist on menu/table tables.
--   2. Report any legacy rows with NULL `branch_id` so the DBA can assign them
--      to the correct branch BEFORE deploying strict branch-scoped queries.
--   3. Replace global / default-branch-1 stored procedures with strictly
--      branch-scoped procedures (`p_branch_id` required, > 0; no COALESCE(..., 1)).
--
-- MANDATORY BACKUP BEFORE RUNNING:
--   mysqldump --single-transaction --routines --triggers \
--     -h <DB_HOST> -P 3306 -u <DB_USER> -p <DB_NAME> \
--     > backup_pre_phase3_96_$(date +%Y%m%d_%H%M%S).sql
--
-- NOTES:
--   * Compatible with MySQL 8.0+.
--   * Preserves the 10-parameter signature of `sp_manage_restaurant_tables`
--     (including `p_table_name`) expected by Backend/Services/TableService.cs.
--   * Does NOT silently backfill NULL `branch_id` rows to Branch 1, to avoid
--     reassigning another tenant's data. Review the diagnostic SELECT counts
--     below and assign real branch IDs explicitly where needed.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Pre-flight diagnostics: inspect NULL branch_id counts
-- -----------------------------------------------------------------------------
SELECT 'menu_items_null_branch' AS check_name, COUNT(*) AS row_count
FROM `menu_items` WHERE `deleted_at` IS NULL AND (`branch_id` IS NULL OR `branch_id` <= 0)
UNION ALL
SELECT 'menu_categories_null_branch', COUNT(*)
FROM `menu_categories` WHERE `branch_id` IS NULL OR `branch_id` <= 0
UNION ALL
SELECT 'restaurant_tables_null_branch', COUNT(*)
FROM `restaurant_tables` WHERE `deleted_at` IS NULL AND (`branch_id` IS NULL OR `branch_id` <= 0)
UNION ALL
SELECT 'dining_tables_null_branch', COUNT(*)
FROM `dining_tables` WHERE `is_deleted` = 0 AND (`branch_id` IS NULL OR `branch_id` <= 0);

-- -----------------------------------------------------------------------------
-- 2. Optional explicit backfill (COMMENTED OUT — REVIEW BEFORE UNCOMMENTING)
-- -----------------------------------------------------------------------------
-- Only uncomment if you have confirmed ALL NULL branch_id rows belong to one
-- specific branch (replace <TARGET_BRANCH_ID> with the verified branch_id):
--
-- SET @LEGACY_BRANCH_ID = <TARGET_BRANCH_ID>;
-- UPDATE `menu_items`        SET `branch_id` = @LEGACY_BRANCH_ID WHERE `branch_id` IS NULL OR `branch_id` <= 0;
-- UPDATE `menu_categories`   SET `branch_id` = @LEGACY_BRANCH_ID WHERE `branch_id` IS NULL OR `branch_id` <= 0;
-- UPDATE `restaurant_tables` SET `branch_id` = @LEGACY_BRANCH_ID WHERE `branch_id` IS NULL OR `branch_id` <= 0;
-- UPDATE `dining_tables`     SET `branch_id` = @LEGACY_BRANCH_ID WHERE `branch_id` IS NULL OR `branch_id` <= 0;

-- -----------------------------------------------------------------------------
-- 3. Idempotent columns & indexes for branch_id scoping
-- -----------------------------------------------------------------------------
SET @db := DATABASE();

-- Ensure menu_items.branch_id exists
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'menu_items' AND COLUMN_NAME = 'branch_id'
        ),
        'SELECT 1',
        'ALTER TABLE `menu_items` ADD COLUMN `branch_id` BIGINT NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Ensure index on menu_items(branch_id, deleted_at)
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'menu_items' AND INDEX_NAME = 'ix_menu_items_branch_deleted'
        ),
        'SELECT 1',
        'CREATE INDEX `ix_menu_items_branch_deleted` ON `menu_items` (`branch_id`, `deleted_at`)'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Ensure menu_categories.branch_id exists
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.COLUMNS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'menu_categories' AND COLUMN_NAME = 'branch_id'
        ),
        'SELECT 1',
        'ALTER TABLE `menu_categories` ADD COLUMN `branch_id` BIGINT NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Ensure index on menu_categories(branch_id)
SET @sql := (
    SELECT IF(
        EXISTS(
            SELECT 1 FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'menu_categories' AND INDEX_NAME = 'ix_menu_categories_branch_id'
        ),
        'SELECT 1',
        'CREATE INDEX `ix_menu_categories_branch_id` ON `menu_categories` (`branch_id`)'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- -----------------------------------------------------------------------------
-- 4. Strictly branch-scoped Menu stored procedures
-- -----------------------------------------------------------------------------
DELIMITER ;;

DROP PROCEDURE IF EXISTS `sp_GetMenuItems`;;
CREATE PROCEDURE `sp_GetMenuItems`(
    IN p_search       VARCHAR(100),
    IN p_category     VARCHAR(100),
    IN p_dietary_type VARCHAR(20),
    IN p_branch_id    BIGINT
)
BEGIN
    IF p_branch_id IS NULL OR p_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A valid p_branch_id (> 0) is required.';
    END IF;

    SELECT menu_item_id, branch_id, dish_name, category, price, dietary_type, spice_level,
           prep_time_minutes, short_description, image_url, is_chefs_special, is_available,
           created_at, updated_at,
           serving_measure, drink_type, alcohol_pct, is_bar_item
    FROM `menu_items`
    WHERE deleted_at IS NULL
      AND branch_id = p_branch_id
      AND (p_search IS NULL OR p_search = '' OR LOWER(dish_name) LIKE CONCAT('%', LOWER(p_search), '%') OR LOWER(category) LIKE CONCAT('%', LOWER(p_search), '%'))
      AND (p_category IS NULL OR p_category = '' OR LOWER(category) = LOWER(p_category))
      AND (p_dietary_type IS NULL OR p_dietary_type = '' OR LOWER(dietary_type) = LOWER(p_dietary_type))
    ORDER BY created_at DESC;
END;;

DROP PROCEDURE IF EXISTS `sp_GetMenuItemById`;;
CREATE PROCEDURE `sp_GetMenuItemById`(
    IN p_menu_item_id BIGINT,
    IN p_branch_id    BIGINT
)
BEGIN
    IF p_branch_id IS NULL OR p_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A valid p_branch_id (> 0) is required.';
    END IF;

    SELECT menu_item_id, branch_id, dish_name, category, price, dietary_type, spice_level,
           prep_time_minutes, short_description, image_url, is_chefs_special, is_available,
           created_at, updated_at,
           serving_measure, drink_type, alcohol_pct, is_bar_item
    FROM `menu_items`
    WHERE menu_item_id = p_menu_item_id
      AND branch_id = p_branch_id
      AND deleted_at IS NULL;
END;;

DROP PROCEDURE IF EXISTS `sp_GetSpecialMenuItems`;;
CREATE PROCEDURE `sp_GetSpecialMenuItems`(
    IN p_category  VARCHAR(100),
    IN p_branch_id BIGINT
)
BEGIN
    IF p_branch_id IS NULL OR p_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A valid p_branch_id (> 0) is required.';
    END IF;

    SELECT menu_item_id, branch_id, dish_name, category, price, dietary_type, spice_level,
           prep_time_minutes, short_description, image_url, is_chefs_special, is_available,
           created_at, updated_at,
           serving_measure, drink_type, alcohol_pct, is_bar_item
    FROM `menu_items`
    WHERE deleted_at IS NULL
      AND branch_id = p_branch_id
      AND is_chefs_special = 1
      AND is_available = 1
      AND (p_category IS NULL OR p_category = '' OR LOWER(category) = LOWER(p_category))
    ORDER BY created_at DESC;
END;;

DROP PROCEDURE IF EXISTS `sp_GetMenuCategories`;;
CREATE PROCEDURE `sp_GetMenuCategories`(
    IN p_branch_id BIGINT
)
BEGIN
    IF p_branch_id IS NULL OR p_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A valid p_branch_id (> 0) is required.';
    END IF;

    SELECT DISTINCT name FROM (
        SELECT category AS name
        FROM `menu_items`
        WHERE deleted_at IS NULL
          AND branch_id = p_branch_id
          AND category IS NOT NULL
          AND TRIM(category) <> ''
        UNION
        SELECT name
        FROM `menu_categories`
        WHERE branch_id = p_branch_id
          AND name IS NOT NULL
          AND TRIM(name) <> ''
    ) AS scoped_categories
    ORDER BY name;
END;;

DROP PROCEDURE IF EXISTS `sp_CreateMenuCategory`;;
CREATE PROCEDURE `sp_CreateMenuCategory`(
    IN p_id            CHAR(36),
    IN p_name          VARCHAR(100),
    IN p_display_order INT,
    IN p_branch_id     BIGINT
)
BEGIN
    IF p_branch_id IS NULL OR p_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A valid p_branch_id (> 0) is required.';
    END IF;

    INSERT INTO `menu_categories` (id, name, display_order, branch_id)
    VALUES (p_id, p_name, p_display_order, p_branch_id);
END;;

DROP PROCEDURE IF EXISTS `sp_DeleteMenuCategory`;;
CREATE PROCEDURE `sp_DeleteMenuCategory`(
    IN p_name      VARCHAR(100),
    IN p_branch_id BIGINT
)
BEGIN
    IF p_branch_id IS NULL OR p_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A valid p_branch_id (> 0) is required.';
    END IF;

    DELETE FROM `menu_categories`
    WHERE LOWER(name) = LOWER(p_name)
      AND branch_id = p_branch_id;
END;;

DROP PROCEDURE IF EXISTS `sp_DeleteMenuItem`;;
CREATE PROCEDURE `sp_DeleteMenuItem`(
    IN p_menu_item_id BIGINT,
    IN p_branch_id    BIGINT
)
BEGIN
    IF p_branch_id IS NULL OR p_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A valid p_branch_id (> 0) is required.';
    END IF;

    UPDATE `menu_items`
    SET deleted_at = NOW(), updated_at = NOW()
    WHERE menu_item_id = p_menu_item_id
      AND branch_id = p_branch_id
      AND deleted_at IS NULL;
END;;

DROP PROCEDURE IF EXISTS `sp_ToggleMenuItemAvailability`;;
CREATE PROCEDURE `sp_ToggleMenuItemAvailability`(
    IN p_menu_item_id BIGINT,
    IN p_is_available TINYINT(1),
    IN p_branch_id    BIGINT
)
BEGIN
    IF p_branch_id IS NULL OR p_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A valid p_branch_id (> 0) is required.';
    END IF;

    UPDATE `menu_items`
    SET is_available = p_is_available, updated_at = NOW()
    WHERE menu_item_id = p_menu_item_id
      AND branch_id = p_branch_id
      AND deleted_at IS NULL;
END;;

DROP PROCEDURE IF EXISTS `sp_ToggleMenuItemSpecialStatus`;;
CREATE PROCEDURE `sp_ToggleMenuItemSpecialStatus`(
    IN p_menu_item_id     BIGINT,
    IN p_is_chefs_special TINYINT(1),
    IN p_branch_id        BIGINT
)
BEGIN
    IF p_branch_id IS NULL OR p_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A valid p_branch_id (> 0) is required.';
    END IF;

    UPDATE `menu_items`
    SET is_chefs_special = p_is_chefs_special, updated_at = NOW()
    WHERE menu_item_id = p_menu_item_id
      AND branch_id = p_branch_id
      AND deleted_at IS NULL;
END;;

-- -----------------------------------------------------------------------------
-- 5. Strictly branch-scoped Table stored procedures
--    (Preserves 10-param signature of sp_manage_restaurant_tables)
-- -----------------------------------------------------------------------------
DROP PROCEDURE IF EXISTS `sp_manage_restaurant_tables`;;
CREATE PROCEDURE `sp_manage_restaurant_tables`(
    IN p_action             VARCHAR(30),
    IN p_table_id           BIGINT UNSIGNED,
    IN p_branch_id          BIGINT UNSIGNED,
    IN p_table_number       VARCHAR(50),
    IN p_table_name         VARCHAR(50),
    IN p_capacity           INT,
    IN p_location           VARCHAR(50),
    IN p_qr_code_url        VARCHAR(255),
    IN p_status             VARCHAR(20),
    IN p_assigned_server_id BIGINT UNSIGNED
)
proc_label: BEGIN
    DECLARE v_existing_active_id  BIGINT UNSIGNED DEFAULT NULL;
    DECLARE v_existing_deleted_id BIGINT UNSIGNED DEFAULT NULL;
    DECLARE v_resolved_name       VARCHAR(50);
    DECLARE v_error_msg           VARCHAR(255);

    DECLARE EXIT HANDLER FOR 1062
    BEGIN
        ROLLBACK;
        SELECT 'CONFLICT' AS status, 409 AS status_code, 'Table number already exists for this branch.' AS message, NULL AS data_id;
    END;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        GET DIAGNOSTICS CONDITION 1 v_error_msg = MESSAGE_TEXT;
        ROLLBACK;
        SELECT 'ERROR' AS status, 500 AS status_code, CONCAT('Database Error: ', v_error_msg) AS message, NULL AS data_id;
    END;

    IF p_branch_id IS NULL OR p_branch_id = 0 THEN
        SELECT 'BAD_REQUEST' AS status, 400 AS status_code, 'A valid p_branch_id (> 0) is required.' AS message, NULL AS data_id;
        LEAVE proc_label;
    END IF;

    SET v_resolved_name = COALESCE(NULLIF(TRIM(p_table_name), ''), TRIM(p_table_number));

    IF p_action = 'CREATE' THEN
        SELECT table_id INTO v_existing_active_id
        FROM restaurant_tables
        WHERE branch_id = p_branch_id
          AND table_number = TRIM(p_table_number)
          AND deleted_at IS NULL
        LIMIT 1;

        IF v_existing_active_id IS NOT NULL THEN
            SELECT 'CONFLICT' AS status, 409 AS status_code, CONCAT('Table number ', TRIM(p_table_number), ' already exists for this branch.') AS message, v_existing_active_id AS data_id;
        ELSE
            SELECT table_id INTO v_existing_deleted_id
            FROM restaurant_tables
            WHERE branch_id = p_branch_id
              AND table_number = TRIM(p_table_number)
              AND deleted_at IS NOT NULL
            LIMIT 1;

            IF v_existing_deleted_id IS NOT NULL THEN
                START TRANSACTION;
                    UPDATE restaurant_tables
                    SET deleted_at = NULL,
                        table_name = v_resolved_name,
                        capacity = COALESCE(p_capacity, 4),
                        capacity_chairs = COALESCE(p_capacity, 4),
                        location = COALESCE(p_location, 'Main Hall'),
                        section_area = COALESCE(p_location, 'Main Hall'),
                        qr_code_url = p_qr_code_url,
                        status = COALESCE(NULLIF(TRIM(p_status), ''), 'available'),
                        occupied_chairs = 0,
                        assigned_server_id = p_assigned_server_id,
                        updated_at = NOW()
                    WHERE table_id = v_existing_deleted_id
                      AND branch_id = p_branch_id;
                COMMIT;
                SELECT 'SUCCESS' AS status, 201 AS status_code, 'Table added to floor layout' AS message, v_existing_deleted_id AS data_id;
            ELSE
                START TRANSACTION;
                    INSERT INTO restaurant_tables (
                        branch_id, table_number, table_name, capacity, capacity_chairs,
                        location, section_area, qr_code_url, status, occupied_chairs,
                        assigned_server_id, created_at, updated_at
                    ) VALUES (
                        p_branch_id, TRIM(p_table_number), v_resolved_name,
                        COALESCE(p_capacity, 4), COALESCE(p_capacity, 4),
                        COALESCE(p_location, 'Main Hall'), COALESCE(p_location, 'Main Hall'),
                        p_qr_code_url, COALESCE(NULLIF(TRIM(p_status), ''), 'available'),
                        0, p_assigned_server_id, NOW(), NOW()
                    );
                    SET v_existing_active_id = LAST_INSERT_ID();
                COMMIT;
                SELECT 'SUCCESS' AS status, 201 AS status_code, 'Table added to floor layout' AS message, v_existing_active_id AS data_id;
            END IF;
        END IF;

    ELSEIF p_action = 'GET_BY_BRANCH' THEN
        SELECT t.*,
               sp.full_name AS server_name,
               sp.role_title AS server_role,
               (SELECT o.order_number
                FROM orders o
                WHERE o.table_id = t.table_id
                  AND o.status IN ('pending', 'confirmed', 'preparing', 'ready', 'served')
                ORDER BY o.order_id DESC LIMIT 1) AS active_order_number
        FROM restaurant_tables t
        LEFT JOIN staff_persons sp ON t.assigned_server_id = sp.staff_id
        WHERE t.branch_id = p_branch_id
          AND t.deleted_at IS NULL
        ORDER BY t.table_number ASC, t.table_id ASC;

    ELSEIF p_action = 'GET_BY_ID' THEN
        SELECT t.*,
               sp.full_name AS server_name,
               sp.role_title AS server_role
        FROM restaurant_tables t
        LEFT JOIN staff_persons sp ON t.assigned_server_id = sp.staff_id
        WHERE t.table_id = p_table_id
          AND t.branch_id = p_branch_id
          AND t.deleted_at IS NULL;

    ELSEIF p_action = 'UPDATE_DETAILS' THEN
        IF NOT EXISTS (
            SELECT 1 FROM restaurant_tables
            WHERE table_id = p_table_id AND branch_id = p_branch_id AND deleted_at IS NULL
        ) THEN
            SELECT 'NOT_FOUND' AS status, 404 AS status_code, 'Table not found in the specified branch.' AS message, NULL AS data_id;
            LEAVE proc_label;
        END IF;

        IF p_table_number IS NOT NULL AND EXISTS (
            SELECT 1 FROM restaurant_tables
            WHERE branch_id = p_branch_id
              AND table_number = TRIM(p_table_number)
              AND table_id <> p_table_id
              AND deleted_at IS NULL
        ) THEN
            SELECT 'CONFLICT' AS status, 409 AS status_code, 'Table number already exists for this branch.' AS message, NULL AS data_id;
            LEAVE proc_label;
        END IF;

        START TRANSACTION;
            UPDATE restaurant_tables
            SET table_number = COALESCE(NULLIF(TRIM(p_table_number), ''), table_number),
                table_name = COALESCE(NULLIF(TRIM(v_resolved_name), ''), table_name),
                capacity = COALESCE(p_capacity, capacity),
                capacity_chairs = COALESCE(p_capacity, capacity_chairs),
                location = COALESCE(NULLIF(TRIM(p_location), ''), location),
                section_area = COALESCE(NULLIF(TRIM(p_location), ''), section_area),
                qr_code_url = COALESCE(p_qr_code_url, qr_code_url),
                assigned_server_id = p_assigned_server_id,
                updated_at = NOW()
            WHERE table_id = p_table_id
              AND branch_id = p_branch_id
              AND deleted_at IS NULL;
        COMMIT;
        SELECT 'SUCCESS' AS status, 200 AS status_code, 'Table details updated' AS message, p_table_id AS data_id;

    ELSEIF p_action = 'UPDATE_STATUS' THEN
        IF NOT EXISTS (
            SELECT 1 FROM restaurant_tables
            WHERE table_id = p_table_id AND branch_id = p_branch_id AND deleted_at IS NULL
        ) THEN
            SELECT 'NOT_FOUND' AS status, 404 AS status_code, 'Table not found in the specified branch.' AS message, NULL AS data_id;
            LEAVE proc_label;
        END IF;

        START TRANSACTION;
            UPDATE restaurant_tables
            SET status = COALESCE(NULLIF(TRIM(p_status), ''), status),
                occupied_chairs = IF(LOWER(COALESCE(p_status, '')) IN ('available', 'vacant', 'free'), 0, occupied_chairs),
                updated_at = NOW()
            WHERE table_id = p_table_id
              AND branch_id = p_branch_id
              AND deleted_at IS NULL;
        COMMIT;
        SELECT 'SUCCESS' AS status, 200 AS status_code, 'Table status updated' AS message, p_table_id AS data_id;

    ELSEIF p_action = 'DELETE' THEN
        START TRANSACTION;
            UPDATE restaurant_tables
            SET deleted_at = NOW(), status = 'inactive', updated_at = NOW()
            WHERE table_id = p_table_id
              AND branch_id = p_branch_id
              AND deleted_at IS NULL;
        COMMIT;

        IF ROW_COUNT() = 0 THEN
            SELECT 'NOT_FOUND' AS status, 404 AS status_code, 'Table not found in the specified branch.' AS message, NULL AS data_id;
        ELSE
            SELECT 'SUCCESS' AS status, 200 AS status_code, 'Table deleted' AS message, p_table_id AS data_id;
        END IF;

    ELSE
        SELECT 'BAD_REQUEST' AS status, 400 AS status_code, CONCAT('Unknown action: ', COALESCE(p_action, 'NULL')) AS message, NULL AS data_id;
    END IF;
END;;

DROP PROCEDURE IF EXISTS `sp_TransferTable`;;
CREATE PROCEDURE `sp_TransferTable`(
    IN p_source_table_id BIGINT,
    IN p_target_table_id BIGINT
)
BEGIN
    DECLARE v_source_branch_id BIGINT DEFAULT NULL;
    DECLARE v_target_branch_id BIGINT DEFAULT NULL;
    DECLARE v_target_name      VARCHAR(50);
    DECLARE v_target_section   VARCHAR(50);
    DECLARE v_source_occupied  INT DEFAULT 0;
    DECLARE v_target_status    VARCHAR(20) DEFAULT 'VACANT';

    -- Check source table
    SELECT branch_id, IFNULL(occupied_chairs, 1)
    INTO v_source_branch_id, v_source_occupied
    FROM `restaurant_tables`
    WHERE table_id = p_source_table_id AND deleted_at IS NULL;

    IF v_source_branch_id IS NULL OR v_source_branch_id <= 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Source table not found or missing branch assignment.';
    END IF;

    -- Check target table
    SELECT branch_id, status, table_name, section_area
    INTO v_target_branch_id, v_target_status, v_target_name, v_target_section
    FROM `restaurant_tables`
    WHERE table_id = p_target_table_id AND deleted_at IS NULL;

    IF v_target_name IS NULL THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Target table not found.';
    END IF;

    IF v_target_branch_id IS NULL OR v_target_branch_id <> v_source_branch_id THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Cross-branch table transfer is not permitted.';
    END IF;

    IF UPPER(IFNULL(v_target_status, 'VACANT')) = 'OCCUPIED' THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Target table already has an active order.';
    END IF;

    -- Transfer active restaurant_orders scoped to source branch
    UPDATE `restaurant_orders`
    SET dining_table_id = p_target_table_id, updated_at = NOW()
    WHERE dining_table_id = p_source_table_id
      AND branch_id = v_source_branch_id
      AND is_deleted = 0
      AND UPPER(order_status) = 'ACTIVE';

    -- Transfer active kot_orders scoped to source branch
    UPDATE `kot_orders`
    SET table_id = p_target_table_id, table_name = v_target_name, section_area = v_target_section, updated_at = NOW()
    WHERE table_id = p_source_table_id
      AND branch_id = v_source_branch_id
      AND deleted_at IS NULL
      AND UPPER(order_status) NOT IN ('COMPLETED', 'CANCELLED');

    -- Update tables status strictly within branch
    UPDATE `restaurant_tables`
    SET status = 'VACANT', occupied_chairs = 0, updated_at = NOW()
    WHERE table_id = p_source_table_id AND branch_id = v_source_branch_id;

    UPDATE `restaurant_tables`
    SET status = 'OCCUPIED', occupied_chairs = v_source_occupied, updated_at = NOW()
    WHERE table_id = p_target_table_id AND branch_id = v_source_branch_id;
END;;

DELIMITER ;
