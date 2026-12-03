-- ============================================================================
-- PIRNAV MULTI-TENANT SAAS SUPER ADMIN STORED PROCEDURES (hoteldb)
-- Aligns Super Admin module with HMS MySQL Stored Procedure Architecture
-- ============================================================================

DELIMITER //

-- 1. Dashboard Summary
DROP PROCEDURE IF EXISTS sp_saas_GetDashboardSummary //
CREATE PROCEDURE sp_saas_GetDashboardSummary()
BEGIN
    SELECT
        (SELECT COUNT(*) FROM organizations WHERE deleted_at IS NULL) AS total_tenants,
        (SELECT COUNT(*) FROM organizations WHERE deleted_at IS NULL AND status = 'Suspended') AS suspended_tenants,
        (SELECT COUNT(*) FROM restaurants WHERE deleted_at IS NULL AND status = 'Active') AS active_restaurants,
        (SELECT COUNT(*) FROM branches WHERE deleted_at IS NULL) AS total_branches,
        (SELECT COUNT(*) FROM restaurant_registrations WHERE status IN ('PendingApproval', 'Pending')) AS pending_registrations,
        (SELECT COUNT(*) FROM restaurant_registrations WHERE status = 'Approved') AS approved_registrations,
        (SELECT COUNT(*) FROM restaurant_registrations WHERE status = 'Rejected') AS rejected_registrations,
        (SELECT COUNT(*) FROM tenant_subscriptions WHERE status IN ('Active', 'Trial')) AS active_subscriptions,
        (SELECT COALESCE(SUM(CASE WHEN status = 'Active' THEN monthly_price_inr ELSE 0 END), 0) FROM tenant_subscriptions) AS active_mrr,
        (SELECT COALESCE(SUM(monthly_price_inr), 0) FROM tenant_subscriptions WHERE status IN ('Active', 'Trial')) AS total_mrr;

    SELECT
        restaurant_registration_id AS id,
        'REGISTRATION' AS action,
        CONCAT(restaurant_name, ' (', organization_name, ') — ', status) AS description,
        status,
        updated_at AS created_at
    FROM restaurant_registrations
    ORDER BY updated_at DESC
    LIMIT 8;
END //

-- 2. Audit Log Helper (stores valid JSON into audit_logs.new_value)
DROP PROCEDURE IF EXISTS sp_saas_LogAudit //
CREATE PROCEDURE sp_saas_LogAudit(
    IN p_user_id BIGINT,
    IN p_action VARCHAR(50),
    IN p_table_name VARCHAR(60),
    IN p_record_id BIGINT,
    IN p_summary TEXT
)
BEGIN
    INSERT INTO audit_logs (user_id, action, table_name, record_id, new_value, created_at)
    VALUES (p_user_id, p_action, p_table_name, p_record_id, JSON_OBJECT('summary', COALESCE(p_summary, '')), UTC_TIMESTAMP());
END //

-- 3. Tenants Directory
DROP PROCEDURE IF EXISTS sp_saas_GetTenants //
CREATE PROCEDURE sp_saas_GetTenants(
    IN p_status VARCHAR(50)
)
BEGIN
    SELECT
        o.organization_id,
        o.name AS organization_name,
        o.slug,
        o.gstin,
        o.owner_email,
        o.status,
        o.created_at,
        (
            SELECT r.name
            FROM restaurants r
            WHERE r.organization_id = o.organization_id AND r.deleted_at IS NULL
            ORDER BY r.restaurant_id ASC
            LIMIT 1
        ) AS restaurant_name,
        (
            SELECT b.branch_name
            FROM branches b
            INNER JOIN restaurants r ON b.restaurant_id = r.restaurant_id
            WHERE r.organization_id = o.organization_id AND r.deleted_at IS NULL AND b.deleted_at IS NULL
            ORDER BY b.branch_id ASC
            LIMIT 1
        ) AS branch_name,
        (
            SELECT b.city
            FROM branches b
            INNER JOIN restaurants r ON b.restaurant_id = r.restaurant_id
            WHERE r.organization_id = o.organization_id AND r.deleted_at IS NULL AND b.deleted_at IS NULL
            ORDER BY b.branch_id ASC
            LIMIT 1
        ) AS city,
        (
            SELECT b.phone
            FROM branches b
            INNER JOIN restaurants r ON b.restaurant_id = r.restaurant_id
            WHERE r.organization_id = o.organization_id AND r.deleted_at IS NULL AND b.deleted_at IS NULL
            ORDER BY b.branch_id ASC
            LIMIT 1
        ) AS phone,
        (SELECT COUNT(*) FROM restaurants r WHERE r.organization_id = o.organization_id AND r.deleted_at IS NULL) AS restaurant_count,
        (
            SELECT COUNT(*)
            FROM branches b
            INNER JOIN restaurants r ON b.restaurant_id = r.restaurant_id
            WHERE r.organization_id = o.organization_id AND r.deleted_at IS NULL AND b.deleted_at IS NULL
        ) AS branch_count
    FROM organizations o
    WHERE o.deleted_at IS NULL
      AND (p_status IS NULL OR TRIM(p_status) = '' OR LOWER(TRIM(p_status)) = 'all' OR o.status = TRIM(p_status))
    ORDER BY o.created_at DESC;
END //

-- 4. Create Tenant Atomically
DROP PROCEDURE IF EXISTS sp_saas_CreateTenant //
CREATE PROCEDURE sp_saas_CreateTenant(
    IN p_org_name VARCHAR(160),
    IN p_org_slug VARCHAR(120),
    IN p_owner_email VARCHAR(150),
    IN p_gstin VARCHAR(20),
    IN p_rest_name VARCHAR(160),
    IN p_rest_code VARCHAR(60),
    IN p_branch_name VARCHAR(150),
    IN p_branch_code VARCHAR(80),
    IN p_city VARCHAR(80),
    IN p_phone VARCHAR(20),
    IN p_actor_user_id BIGINT
)
BEGIN
    DECLARE v_org_id BIGINT;
    DECLARE v_rest_id BIGINT;
    DECLARE v_branch_id BIGINT;
    DECLARE v_plan_id BIGINT DEFAULT NULL;
    DECLARE v_plan_key VARCHAR(60) DEFAULT NULL;
    DECLARE v_plan_name VARCHAR(100) DEFAULT NULL;
    DECLARE v_branch_limit INT DEFAULT 1;
    DECLARE v_user_limit INT DEFAULT 15;
    DECLARE v_monthly_price DECIMAL(12,2) DEFAULT 0.00;
    DECLARE v_modules_json TEXT DEFAULT NULL;
    DECLARE v_trial_days INT DEFAULT 14;
    DECLARE v_now DATETIME(6) DEFAULT UTC_TIMESTAMP(6);

    SELECT
        subscription_plan_id, plan_key, plan_name, branch_limit, user_limit,
        monthly_price_inr, enabled_modules_json, COALESCE(NULLIF(trial_days, 0), 14)
    INTO
        v_plan_id, v_plan_key, v_plan_name, v_branch_limit, v_user_limit,
        v_monthly_price, v_modules_json, v_trial_days
    FROM subscription_plans
    WHERE is_active = 1
    ORDER BY (plan_key = 'single-outlet') DESC, display_order ASC, subscription_plan_id ASC
    LIMIT 1;

    IF v_plan_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'No active starter subscription plan exists in subscription_plans.';
    END IF;

    START TRANSACTION;

    INSERT INTO organizations (name, slug, owner_email, gstin, status, created_at, updated_at)
    VALUES (p_org_name, p_org_slug, p_owner_email, p_gstin, 'Active', v_now, v_now);
    SET v_org_id = LAST_INSERT_ID();

    INSERT INTO restaurants (organization_id, name, code, status, created_at, updated_at)
    VALUES (v_org_id, p_rest_name, p_rest_code, 'Active', v_now, v_now);
    SET v_rest_id = LAST_INSERT_ID();

    INSERT INTO branches (restaurant_id, branch_name, branch_code, city, phone, email, is_active, currency_code, created_at, updated_at)
    VALUES (v_rest_id, p_branch_name, p_branch_code, p_city, p_phone, p_owner_email, 1, 'INR', v_now, v_now);
    SET v_branch_id = LAST_INSERT_ID();

    INSERT INTO tenant_subscriptions (
        organization_id, subscription_plan_id, plan_key, plan_name, status, trial_status,
        branch_limit, user_limit, enabled_modules_json, monthly_price_inr,
        current_period_start, current_period_end, created_at, updated_at
    )
    VALUES (
        v_org_id, v_plan_id, v_plan_key, v_plan_name, 'Trial', 'ActiveTrial',
        v_branch_limit, v_user_limit, v_modules_json, v_monthly_price,
        v_now, DATE_ADD(v_now, INTERVAL v_trial_days DAY), v_now, v_now
    );

    CALL sp_saas_LogAudit(p_actor_user_id, 'CREATE', 'organizations', v_org_id, CONCAT('Created tenant ', p_org_name));

    COMMIT;

    SELECT
        v_org_id AS organization_id,
        p_org_name AS organization_name,
        p_owner_email AS owner_email,
        p_rest_name AS restaurant_name,
        p_branch_name AS branch_name,
        'Active' AS status;
END //

-- 5. Update Tenant Status
DROP PROCEDURE IF EXISTS sp_saas_SetTenantStatus //
CREATE PROCEDURE sp_saas_SetTenantStatus(
    IN p_organization_id BIGINT,
    IN p_status VARCHAR(30),
    IN p_reason VARCHAR(500),
    IN p_actor_user_id BIGINT
)
BEGIN
    DECLARE v_now DATETIME(6) DEFAULT UTC_TIMESTAMP(6);
    DECLARE v_exists INT DEFAULT 0;

    SELECT COUNT(*) INTO v_exists FROM organizations WHERE organization_id = p_organization_id AND deleted_at IS NULL;
    IF v_exists = 0 THEN
        SELECT 0 AS found, p_organization_id AS organization_id, '' AS status;
    ELSE
        START TRANSACTION;
        UPDATE organizations SET status = p_status, updated_at = v_now WHERE organization_id = p_organization_id AND deleted_at IS NULL;
        UPDATE restaurants SET status = p_status, updated_at = v_now WHERE organization_id = p_organization_id AND deleted_at IS NULL;
        UPDATE branches b
        INNER JOIN restaurants r ON b.restaurant_id = r.restaurant_id
        SET b.is_active = CASE WHEN p_status = 'Active' THEN 1 ELSE 0 END, b.updated_at = v_now
        WHERE r.organization_id = p_organization_id AND r.deleted_at IS NULL AND b.deleted_at IS NULL;

        CALL sp_saas_LogAudit(p_actor_user_id, 'UPDATE', 'organizations', p_organization_id, CONCAT('Set status=', p_status, '; reason=', COALESCE(p_reason, '')));
        COMMIT;

        SELECT 1 AS found, p_organization_id AS organization_id, p_status AS status;
    END IF;
END //

-- 6. Registration Queue
DROP PROCEDURE IF EXISTS sp_saas_GetRegistrations //
CREATE PROCEDURE sp_saas_GetRegistrations(
    IN p_status VARCHAR(50)
)
BEGIN
    SELECT
        restaurant_registration_id,
        organization_name,
        restaurant_name,
        branch_name,
        owner_name,
        email,
        phone,
        city,
        address,
        gstin,
        status,
        rejection_reason,
        reviewed_by_user_id,
        reviewed_at,
        provisioned_organization_id,
        provisioned_restaurant_id,
        provisioned_branch_id,
        created_at
    FROM restaurant_registrations
    WHERE (
        p_status IS NULL OR TRIM(p_status) = '' OR LOWER(TRIM(p_status)) = 'all'
        OR (LOWER(TRIM(p_status)) = 'pending' AND status IN ('PendingApproval', 'Pending'))
        OR status = TRIM(p_status)
    )
    ORDER BY created_at DESC;
END //

-- 7. Branches Directory
DROP PROCEDURE IF EXISTS sp_saas_GetBranches //
CREATE PROCEDURE sp_saas_GetBranches(
    IN p_status VARCHAR(50)
)
BEGIN
    SELECT
        b.branch_id,
        b.branch_name,
        b.branch_code,
        b.restaurant_id,
        COALESCE(r.name, 'Unassigned') AS restaurant_name,
        r.organization_id,
        COALESCE(b.city, '') AS city,
        COALESCE(b.address, '') AS address,
        COALESCE(b.phone, '') AS phone,
        b.is_active
    FROM branches b
    LEFT JOIN restaurants r ON b.restaurant_id = r.restaurant_id
    WHERE b.deleted_at IS NULL
      AND (
          p_status IS NULL OR TRIM(p_status) = '' OR LOWER(TRIM(p_status)) = 'all'
          OR (LOWER(TRIM(p_status)) = 'active' AND b.is_active = 1)
          OR (LOWER(TRIM(p_status)) = 'inactive' AND b.is_active = 0)
      )
    ORDER BY b.branch_id ASC;
END //

-- 8. Roles & Permissions (compatible with existing hoteldb roles + permissions + role_permissions schema)
DROP PROCEDURE IF EXISTS sp_saas_GetRolePermissions //
CREATE PROCEDURE sp_saas_GetRolePermissions(
    IN p_role_key VARCHAR(60)
)
BEGIN
    DECLARE v_role_id BIGINT UNSIGNED DEFAULT NULL;
    DECLARE v_role_name VARCHAR(60) DEFAULT p_role_key;

    SELECT role_id, role_name INTO v_role_id, v_role_name
    FROM roles
    WHERE deleted_at IS NULL AND LOWER(role_name) = LOWER(TRIM(p_role_key))
    LIMIT 1;

    SELECT v_role_id AS role_id, COALESCE(v_role_name, TRIM(p_role_key)) AS role_key;

    IF v_role_id IS NOT NULL THEN
        SELECT
            p.permission_name,
            p.module,
            CASE WHEN rp.role_id IS NOT NULL THEN 1 ELSE 0 END AS is_granted
        FROM permissions p
        LEFT JOIN role_permissions rp ON rp.permission_id = p.permission_id AND rp.role_id = v_role_id
        WHERE p.is_active = 1
        ORDER BY p.permission_id ASC;
    ELSE
        SELECT permission_name, module, 0 AS is_granted
        FROM permissions
        WHERE 1 = 0;
    END IF;
END //

DROP PROCEDURE IF EXISTS sp_saas_UpsertRolePermission //
CREATE PROCEDURE sp_saas_UpsertRolePermission(
    IN p_role_key VARCHAR(60),
    IN p_permission_name VARCHAR(100),
    IN p_module VARCHAR(50),
    IN p_is_granted TINYINT(1),
    IN p_actor_user_id BIGINT
)
BEGIN
    DECLARE v_role_id BIGINT UNSIGNED DEFAULT NULL;
    DECLARE v_perm_id BIGINT UNSIGNED DEFAULT NULL;

    SELECT role_id INTO v_role_id FROM roles WHERE deleted_at IS NULL AND LOWER(role_name) = LOWER(TRIM(p_role_key)) LIMIT 1;
    IF v_role_id IS NULL THEN
        INSERT INTO roles (role_name, description, is_active, created_at, updated_at)
        VALUES (TRIM(p_role_key), CONCAT('Custom platform role (', TRIM(p_role_key), ')'), 1, UTC_TIMESTAMP(), UTC_TIMESTAMP());
        SET v_role_id = LAST_INSERT_ID();
    END IF;

    SELECT permission_id INTO v_perm_id FROM permissions WHERE LOWER(permission_name) = LOWER(TRIM(p_permission_name)) LIMIT 1;
    IF v_perm_id IS NULL THEN
        INSERT INTO permissions (permission_name, module, description, is_active, created_at, updated_at)
        VALUES (TRIM(p_permission_name), COALESCE(NULLIF(TRIM(p_module), ''), 'General'), TRIM(p_permission_name), 1, UTC_TIMESTAMP(), UTC_TIMESTAMP());
        SET v_perm_id = LAST_INSERT_ID();
    END IF;

    IF p_is_granted = 1 THEN
        INSERT IGNORE INTO role_permissions (role_id, permission_id, granted_at, granted_by)
        VALUES (v_role_id, v_perm_id, UTC_TIMESTAMP(), p_actor_user_id);
    ELSE
        DELETE FROM role_permissions WHERE role_id = v_role_id AND permission_id = v_perm_id;
    END IF;

    SELECT v_role_id AS role_id, TRIM(p_role_key) AS role_key;
END //

-- 9. Subscriptions
DROP PROCEDURE IF EXISTS sp_saas_GetSubscriptions //
CREATE PROCEDURE sp_saas_GetSubscriptions()
BEGIN
    SELECT
        ts.tenant_subscription_id AS id,
        ts.organization_id,
        COALESCE(o.name, CONCAT('Org #', ts.organization_id)) AS organization_name,
        ts.subscription_plan_id,
        ts.plan_key,
        ts.plan_name,
        ts.status,
        ts.trial_status,
        DATE_FORMAT(ts.current_period_end, '%Y-%m-%d') AS expires_at,
        ts.branch_limit,
        ts.user_limit,
        ts.monthly_price_inr,
        sp.annual_price_inr,
        sp.annual_discount_percent,
        COALESCE(ts.enabled_modules_json, sp.enabled_modules_json) AS enabled_modules_json
    FROM tenant_subscriptions ts
    LEFT JOIN organizations o ON ts.organization_id = o.organization_id
    LEFT JOIN subscription_plans sp ON sp.subscription_plan_id = ts.subscription_plan_id
    ORDER BY ts.updated_at DESC;
END //

-- 10. SaaS Billing Invoices
DROP PROCEDURE IF EXISTS sp_saas_GetBillingInvoices //
CREATE PROCEDURE sp_saas_GetBillingInvoices(
    IN p_status VARCHAR(50)
)
BEGIN
    SELECT
        COALESCE(SUM(amount), 0) AS total_billed,
        COALESCE(SUM(CASE WHEN LOWER(status) = 'paid' THEN 1 ELSE 0 END), 0) AS paid_count,
        COALESCE(SUM(CASE WHEN LOWER(status) = 'pending' THEN 1 ELSE 0 END), 0) AS pending_count,
        COALESCE(SUM(CASE WHEN LOWER(status) = 'overdue' THEN 1 ELSE 0 END), 0) AS overdue_count
    FROM saas_billing_invoices;

    SELECT
        i.saas_billing_invoice_id AS id,
        i.invoice_number,
        i.organization_id,
        COALESCE(o.name, CONCAT('Org #', i.organization_id)) AS organization_name,
        i.plan_name,
        i.amount,
        DATE_FORMAT(i.due_date, '%Y-%m-%d') AS due_date,
        i.status,
        i.payment_reference
    FROM saas_billing_invoices i
    LEFT JOIN organizations o ON i.organization_id = o.organization_id
    WHERE (p_status IS NULL OR TRIM(p_status) = '' OR LOWER(TRIM(p_status)) = 'all' OR LOWER(i.status) = LOWER(TRIM(p_status)))
    ORDER BY i.due_date DESC;
END //

-- 11. Support Tickets & Notes
DROP PROCEDURE IF EXISTS sp_saas_GetSupportTickets //
CREATE PROCEDURE sp_saas_GetSupportTickets(
    IN p_priority VARCHAR(50)
)
BEGIN
    SELECT
        t.support_ticket_id AS id,
        t.ticket_number,
        t.subject,
        t.organization_id,
        COALESCE(o.name, CONCAT('Org #', t.organization_id)) AS organization_name,
        t.priority,
        t.status,
        t.description,
        t.created_at
    FROM support_tickets t
    LEFT JOIN organizations o ON t.organization_id = o.organization_id
    WHERE (p_priority IS NULL OR TRIM(p_priority) = '' OR LOWER(TRIM(p_priority)) = 'all' OR t.priority = TRIM(p_priority))
    ORDER BY t.created_at DESC;

    SELECT
        n.support_ticket_note_id AS id,
        n.support_ticket_id,
        n.note,
        n.author_user_id,
        n.created_at
    FROM support_ticket_notes n
    ORDER BY n.created_at DESC;
END //

-- 12. Platform Settings
DROP PROCEDURE IF EXISTS sp_saas_GetPlatformSettings //
CREATE PROCEDURE sp_saas_GetPlatformSettings()
BEGIN
    SELECT
        platform_setting_id,
        setting_key,
        platform_name,
        require_manual_approval,
        default_currency,
        default_tax_rate,
        notify_on_registration,
        settings_json
    FROM platform_settings
    WHERE setting_key = 'default'
    LIMIT 1;
END //

DROP PROCEDURE IF EXISTS sp_saas_SavePlatformSettings //
CREATE PROCEDURE sp_saas_SavePlatformSettings(
    IN p_platform_name VARCHAR(120),
    IN p_require_manual_approval TINYINT(1),
    IN p_default_currency VARCHAR(10),
    IN p_default_tax_rate DECIMAL(5,2),
    IN p_notify_on_registration TINYINT(1),
    IN p_settings_json TEXT,
    IN p_actor_user_id BIGINT
)
BEGIN
    DECLARE v_now DATETIME(6) DEFAULT UTC_TIMESTAMP(6);
    DECLARE v_setting_id BIGINT;

    INSERT INTO platform_settings (
        setting_key, platform_name, require_manual_approval, default_currency,
        default_tax_rate, notify_on_registration, settings_json, updated_by_user_id, created_at, updated_at
    )
    VALUES (
        'default', p_platform_name, p_require_manual_approval, p_default_currency,
        p_default_tax_rate, p_notify_on_registration, p_settings_json, p_actor_user_id, v_now, v_now
    )
    ON DUPLICATE KEY UPDATE
        platform_name = VALUES(platform_name),
        require_manual_approval = VALUES(require_manual_approval),
        default_currency = VALUES(default_currency),
        default_tax_rate = VALUES(default_tax_rate),
        notify_on_registration = VALUES(notify_on_registration),
        settings_json = VALUES(settings_json),
        updated_by_user_id = VALUES(updated_by_user_id),
        updated_at = v_now;

    SELECT platform_setting_id INTO v_setting_id FROM platform_settings WHERE setting_key = 'default' LIMIT 1;
    CALL sp_saas_LogAudit(p_actor_user_id, 'UPDATE', 'platform_settings', v_setting_id, 'Updated platform settings');

    SELECT
        platform_setting_id,
        setting_key,
        platform_name,
        require_manual_approval,
        default_currency,
        default_tax_rate,
        notify_on_registration,
        settings_json
    FROM platform_settings
    WHERE platform_setting_id = v_setting_id;
END //

-- 13. Demo Requests
DROP PROCEDURE IF EXISTS sp_saas_GetDemoRequests //
CREATE PROCEDURE sp_saas_GetDemoRequests(
    IN p_status VARCHAR(50)
)
BEGIN
    SELECT
        demo_request_id AS id,
        name,
        restaurant_or_org,
        email,
        phone,
        branch_count,
        message,
        status,
        created_at,
        updated_at
    FROM demo_requests
    WHERE (p_status IS NULL OR TRIM(p_status) = '' OR LOWER(TRIM(p_status)) = 'all' OR status = TRIM(p_status))
    ORDER BY created_at DESC;
END //

-- 14. JWT Granular Permissions Resolver
DROP PROCEDURE IF EXISTS sp_saas_GetUserJwtPermissions //
CREATE PROCEDURE sp_saas_GetUserJwtPermissions(
    IN p_role_id BIGINT
)
BEGIN
    SELECT DISTINCT p.permission_name
    FROM role_permissions rp
    INNER JOIN permissions p ON p.permission_id = rp.permission_id
    WHERE rp.role_id = p_role_id
      AND p.is_active = 1
    ORDER BY p.permission_name ASC;
END //

-- 15. Platform System Health Probe
DROP PROCEDURE IF EXISTS sp_saas_GetSystemHealth //
CREATE PROCEDURE sp_saas_GetSystemHealth()
BEGIN
    SELECT
        DATABASE() AS database_name,
        VERSION() AS mysql_version,
        (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE') AS table_count,
        (SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema = DATABASE() AND routine_type = 'PROCEDURE') AS stored_procedure_count,
        (SELECT COUNT(*) FROM users WHERE deleted_at IS NULL AND is_active = 1) AS active_users,
        (SELECT COUNT(*) FROM organizations WHERE deleted_at IS NULL) AS total_tenants,
        (SELECT COUNT(*) FROM restaurants WHERE deleted_at IS NULL) AS total_restaurants,
        (SELECT COUNT(*) FROM branches WHERE deleted_at IS NULL AND is_active = 1) AS active_branches,
        (SELECT COUNT(*) FROM tenant_subscriptions) AS subscription_records,
        (SELECT COUNT(*) FROM saas_billing_invoices) AS billing_invoice_records,
        (SELECT COUNT(*) FROM restaurant_registrations) AS registration_records,
        (SELECT COUNT(*) FROM audit_logs WHERE created_at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 24 HOUR)) AS audit_logs_24h;
END //

DELIMITER ;
