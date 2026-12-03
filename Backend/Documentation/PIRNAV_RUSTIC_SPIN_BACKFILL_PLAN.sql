-- ============================================================================
-- REVIEWED MIGRATION / BACKFILL PLAN (UNEXECUTED - REQUIRES EXPLICIT APPROVAL)
-- Purpose: Safely migrate Rustic Spin branding from legacy restaurant_settings
--          row (restaurant_id = 'restaurant_1', id = 1) to its true tenant
--          record (restaurants.restaurant_id = 2 -> 'restaurant_2', branch_id = 4)
--          without overwriting existing rows.
-- ============================================================================

-- Step 0: Take non-destructive safety backups before making any row changes
CREATE TABLE IF NOT EXISTS `backup_restaurant_settings_20261203`
AS SELECT * FROM `restaurant_settings`;

CREATE TABLE IF NOT EXISTS `backup_settings_20261203`
AS SELECT * FROM `settings`;

START TRANSACTION;

-- Step 1: Insert Rustic Spin's branding under restaurant_id = 'restaurant_2'
--         ONLY if no row currently exists for 'restaurant_2' (no overwrite).
INSERT INTO `restaurant_settings` (
    `restaurant_id`,
    `restaurant_name`,
    `tagline`,
    `contact_number`,
    `address`,
    `gstin`,
    `restaurant_logo`,
    `food_gst_rate`,
    `service_charge_rate`,
    `service_charge_enabled`,
    `rounding_mode`,
    `currency`,
    `receipt_header`,
    `receipt_footer`,
    `selected_qr_id`,
    `payment_qrs`,
    `show_logo_on_receipt`,
    `show_address_on_receipt`,
    `show_gst_breakdown`,
    `low_stock_alerts_enabled`,
    `display_theme`,
    `accent_color`,
    `updated_by`
)
SELECT
    'restaurant_2',
    src.`restaurant_name`,
    src.`tagline`,
    src.`contact_number`,
    src.`address`,
    src.`gstin`,
    src.`restaurant_logo`,
    src.`food_gst_rate`,
    src.`service_charge_rate`,
    src.`service_charge_enabled`,
    src.`rounding_mode`,
    src.`currency`,
    src.`receipt_header`,
    src.`receipt_footer`,
    src.`selected_qr_id`,
    src.`payment_qrs`,
    src.`show_logo_on_receipt`,
    src.`show_address_on_receipt`,
    src.`show_gst_breakdown`,
    src.`low_stock_alerts_enabled`,
    src.`display_theme`,
    src.`accent_color`,
    'migration_rustic_spin_backfill'
FROM `restaurant_settings` src
WHERE src.`restaurant_id` = 'restaurant_1'
  AND NOT EXISTS (
      SELECT 1
      FROM `restaurant_settings` existing
      WHERE existing.`restaurant_id` = 'restaurant_2'
  )
LIMIT 1;

-- Step 2: Sync Rustic Spin metadata into key-value settings for branch_id = 4 (Madhapur)
--         using INSERT IGNORE so existing branch 4 keys are never overwritten.
INSERT IGNORE INTO `settings` (`branch_id`, `setting_key`, `setting_value`)
SELECT 4, 'RESTAURANT_NAME', `restaurant_name`
FROM `restaurant_settings`
WHERE `restaurant_id` = 'restaurant_2';

INSERT IGNORE INTO `settings` (`branch_id`, `setting_key`, `setting_value`)
SELECT 4, 'RESTAURANT_TAGLINE', COALESCE(`tagline`, '')
FROM `restaurant_settings`
WHERE `restaurant_id` = 'restaurant_2';

INSERT IGNORE INTO `settings` (`branch_id`, `setting_key`, `setting_value`)
SELECT 4, 'CONTACT_NUMBER', COALESCE(`contact_number`, '')
FROM `restaurant_settings`
WHERE `restaurant_id` = 'restaurant_2';

-- Step 3 (Optional - Approve Separately): Sync restaurants.brand_tagline for id = 2 if NULL
UPDATE `restaurants` r
JOIN `restaurant_settings` rs ON rs.`restaurant_id` = 'restaurant_2'
SET r.`brand_tagline` = rs.`tagline`
WHERE r.`restaurant_id` = 2
  AND (r.`brand_tagline` IS NULL OR TRIM(r.`brand_tagline`) = '')
  AND rs.`tagline` IS NOT NULL;

-- Step 4 (Manual Decision Before Re-Pointing restaurant_1):
-- Currently id = 1 ('restaurant_1', Default Restaurant / Bhanu Bistro) still holds
-- Rustic Spin's branding. Do NOT delete/clear 'restaurant_1' until Rustic Spin
-- ('restaurant_2') login + settings are verified in production; afterwards,
-- update 'restaurant_1' with Default Restaurant / Bhanu Bistro branding if needed.

-- Verification queries to inspect result before COMMIT (or ROLLBACK if unexpected):
SELECT `id`, `restaurant_id`, `restaurant_name`, `tagline`, `contact_number`, `gstin`,
       LENGTH(`restaurant_logo`) AS `logo_bytes`
FROM `restaurant_settings`
WHERE `restaurant_id` IN ('restaurant_1', 'restaurant_2')
ORDER BY `id`;

SELECT `branch_id`, `setting_key`, `setting_value`
FROM `settings`
WHERE `branch_id` = 4;

COMMIT;
