-- ============================================================================
-- PIRNAV SaaS Tenant-Isolated Restaurant Settings Stored Procedures
-- Replaces unscoped sp_get_restaurant_settings / sp_save_restaurant_settings
-- (removes hardcoded id = 1 and branch_id = 1)
-- NOTE: Does NOT modify any existing rows in restaurant_settings.
-- ============================================================================

DROP PROCEDURE IF EXISTS `sp_get_restaurant_settings`;
DELIMITER $$
CREATE PROCEDURE `sp_get_restaurant_settings`(
    IN p_restaurant_id VARCHAR(100)
)
BEGIN
    SELECT
        `id`,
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
        `updated_by`,
        `created_at`,
        `updated_at`
    FROM `restaurant_settings`
    WHERE p_restaurant_id IS NOT NULL
      AND TRIM(p_restaurant_id) <> ''
      AND `restaurant_id` = TRIM(p_restaurant_id)
    LIMIT 1;
END$$
DELIMITER ;

DROP PROCEDURE IF EXISTS `sp_save_restaurant_settings`;
DELIMITER $$
CREATE PROCEDURE `sp_save_restaurant_settings`(
    IN p_restaurant_id VARCHAR(100),
    IN p_branch_id BIGINT,
    IN p_restaurant_name VARCHAR(200),
    IN p_tagline VARCHAR(255),
    IN p_contact_number VARCHAR(50),
    IN p_address VARCHAR(255),
    IN p_gstin VARCHAR(50),
    IN p_restaurant_logo LONGTEXT,
    IN p_food_gst_rate DECIMAL(5,2),
    IN p_service_charge_rate DECIMAL(5,2),
    IN p_service_charge_enabled TINYINT(1),
    IN p_rounding_mode VARCHAR(20),
    IN p_currency VARCHAR(10),
    IN p_receipt_header VARCHAR(255),
    IN p_receipt_footer VARCHAR(255),
    IN p_selected_qr_id VARCHAR(50),
    IN p_payment_qrs LONGTEXT,
    IN p_show_logo_on_receipt TINYINT(1),
    IN p_show_address_on_receipt TINYINT(1),
    IN p_show_gst_breakdown TINYINT(1),
    IN p_low_stock_alerts_enabled TINYINT(1),
    IN p_display_theme VARCHAR(50),
    IN p_accent_color VARCHAR(20),
    IN p_updated_by VARCHAR(100)
)
BEGIN
    DECLARE v_existing_id INT DEFAULT NULL;
    DECLARE v_target_restaurant_id VARCHAR(100);

    SET v_target_restaurant_id = TRIM(COALESCE(p_restaurant_id, ''));
    IF v_target_restaurant_id = '' THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'p_restaurant_id is required for tenant-scoped settings update.';
    END IF;

    SELECT `id`
      INTO v_existing_id
    FROM `restaurant_settings`
    WHERE `restaurant_id` = v_target_restaurant_id
    LIMIT 1;

    IF v_existing_id IS NULL THEN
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
        ) VALUES (
            v_target_restaurant_id,
            p_restaurant_name,
            p_tagline,
            p_contact_number,
            p_address,
            p_gstin,
            p_restaurant_logo,
            p_food_gst_rate,
            p_service_charge_rate,
            p_service_charge_enabled,
            p_rounding_mode,
            p_currency,
            p_receipt_header,
            p_receipt_footer,
            p_selected_qr_id,
            p_payment_qrs,
            p_show_logo_on_receipt,
            p_show_address_on_receipt,
            p_show_gst_breakdown,
            p_low_stock_alerts_enabled,
            p_display_theme,
            p_accent_color,
            p_updated_by
        );
    ELSE
        UPDATE `restaurant_settings`
        SET
            `restaurant_name` = p_restaurant_name,
            `tagline` = p_tagline,
            `contact_number` = p_contact_number,
            `address` = p_address,
            `gstin` = p_gstin,
            `restaurant_logo` = COALESCE(p_restaurant_logo, `restaurant_logo`),
            `food_gst_rate` = p_food_gst_rate,
            `service_charge_rate` = p_service_charge_rate,
            `service_charge_enabled` = p_service_charge_enabled,
            `rounding_mode` = p_rounding_mode,
            `currency` = p_currency,
            `receipt_header` = p_receipt_header,
            `receipt_footer` = p_receipt_footer,
            `selected_qr_id` = p_selected_qr_id,
            `payment_qrs` = COALESCE(p_payment_qrs, `payment_qrs`),
            `show_logo_on_receipt` = p_show_logo_on_receipt,
            `show_address_on_receipt` = p_show_address_on_receipt,
            `show_gst_breakdown` = p_show_gst_breakdown,
            `low_stock_alerts_enabled` = p_low_stock_alerts_enabled,
            `display_theme` = p_display_theme,
            `accent_color` = COALESCE(p_accent_color, `accent_color`),
            `updated_by` = COALESCE(p_updated_by, `updated_by`),
            `updated_at` = NOW()
        WHERE `id` = v_existing_id
          AND `restaurant_id` = v_target_restaurant_id;
    END IF;

    -- Persist key-value mirrors scoped to the caller's explicit active branch only
    IF p_branch_id IS NOT NULL AND p_branch_id > 0 THEN
        INSERT INTO `settings` (`branch_id`, `setting_key`, `setting_value`)
        VALUES (p_branch_id, 'RESTAURANT_NAME', p_restaurant_name)
        ON DUPLICATE KEY UPDATE `setting_value` = p_restaurant_name;

        INSERT INTO `settings` (`branch_id`, `setting_key`, `setting_value`)
        VALUES (p_branch_id, 'RESTAURANT_TAGLINE', COALESCE(p_tagline, ''))
        ON DUPLICATE KEY UPDATE `setting_value` = COALESCE(p_tagline, '');

        INSERT INTO `settings` (`branch_id`, `setting_key`, `setting_value`)
        VALUES (p_branch_id, 'CONTACT_NUMBER', COALESCE(p_contact_number, ''))
        ON DUPLICATE KEY UPDATE `setting_value` = COALESCE(p_contact_number, '');
    END IF;

    SELECT
        `id`,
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
        `updated_by`,
        `created_at`,
        `updated_at`
    FROM `restaurant_settings`
    WHERE `restaurant_id` = v_target_restaurant_id
    LIMIT 1;
END$$
DELIMITER ;
