-- Phase 4.03: Persisted daily order numbers for POS and KOT
-- Business day follows the existing India-time 04:00 cutoff.
-- Numbering is scoped per branch (outlet_id is used for legacy rows without branch_id).

SET @db := DATABASE();

-- Add persisted daily-number fields to restaurant_orders.
SET @sql := (
    SELECT IF(
        EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'restaurant_orders' AND COLUMN_NAME = 'daily_order_number'),
        'SELECT 1',
        'ALTER TABLE `restaurant_orders` ADD COLUMN `daily_order_number` INT NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
    SELECT IF(
        EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'restaurant_orders' AND COLUMN_NAME = 'daily_order_date'),
        'SELECT 1',
        'ALTER TABLE `restaurant_orders` ADD COLUMN `daily_order_date` DATE NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := (
    SELECT IF(
        EXISTS(SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'restaurant_orders' AND COLUMN_NAME = 'daily_order_scope_id'),
        'SELECT 1',
        'ALTER TABLE `restaurant_orders` ADD COLUMN `daily_order_scope_id` BIGINT NULL'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Backfill historical orders in created-time order without changing invoice/order IDs.
DROP TEMPORARY TABLE IF EXISTS `tmp_daily_order_number_backfill`;
CREATE TEMPORARY TABLE `tmp_daily_order_number_backfill` AS
SELECT
    `order_id`,
    `scope_id`,
    `business_date`,
    ROW_NUMBER() OVER (
        PARTITION BY `scope_id`, `business_date`
        ORDER BY `created_at`, `order_id`
    ) AS `daily_order_number`
FROM (
    SELECT
        `order_id`,
        COALESCE(NULLIF(`branch_id`, 0), NULLIF(`outlet_id`, 0), 1) AS `scope_id`,
        DATE(DATE_SUB(DATE_ADD(`created_at`, INTERVAL 330 MINUTE), INTERVAL 4 HOUR)) AS `business_date`,
        `created_at`
    FROM `restaurant_orders`
) AS `dated_orders`;

UPDATE `restaurant_orders` AS `orders`
JOIN `tmp_daily_order_number_backfill` AS `numbers` ON `numbers`.`order_id` = `orders`.`order_id`
SET
    `orders`.`daily_order_scope_id` = `numbers`.`scope_id`,
    `orders`.`daily_order_date` = `numbers`.`business_date`,
    `orders`.`daily_order_number` = `numbers`.`daily_order_number`
WHERE
    `orders`.`daily_order_number` IS NULL
    OR `orders`.`daily_order_date` IS NULL
    OR `orders`.`daily_order_scope_id` IS NULL;

ALTER TABLE `restaurant_orders`
    MODIFY COLUMN `daily_order_number` INT NOT NULL,
    MODIFY COLUMN `daily_order_date` DATE NOT NULL,
    MODIFY COLUMN `daily_order_scope_id` BIGINT NOT NULL;

CREATE TABLE IF NOT EXISTS `daily_order_sequences` (
    `scope_id` BIGINT NOT NULL,
    `business_date` DATE NOT NULL,
    `last_number` INT NOT NULL,
    PRIMARY KEY (`scope_id`, `business_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Seed the atomic allocators from persisted orders; reruns only raise the counter.
INSERT INTO `daily_order_sequences` (`scope_id`, `business_date`, `last_number`)
SELECT `daily_order_scope_id`, `daily_order_date`, MAX(`daily_order_number`)
FROM `restaurant_orders`
GROUP BY `daily_order_scope_id`, `daily_order_date`
ON DUPLICATE KEY UPDATE `last_number` = GREATEST(`last_number`, VALUES(`last_number`));

SET @sql := (
    SELECT IF(
        EXISTS(SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = @db AND TABLE_NAME = 'restaurant_orders' AND INDEX_NAME = 'ux_restaurant_orders_daily_number'),
        'SELECT 1',
        'CREATE UNIQUE INDEX `ux_restaurant_orders_daily_number` ON `restaurant_orders` (`daily_order_scope_id`, `daily_order_date`, `daily_order_number`)'
    )
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
