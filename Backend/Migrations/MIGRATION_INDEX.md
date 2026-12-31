# PIRNAV SaaS MySQL Migration Index (Canonical Execution Order)

This index defines the **single unambiguous canonical SQL script** for each PIRNAV SaaS database phase, aligned with the ASP.NET Core .NET 8 entities (`Backend/Models/SaasModels.cs`), EF Core mappings (`Backend/Data/AppDbContext.cs`), and stored procedures.

> [!IMPORTANT]
> **Production Safety:** Always take a full backup (`mysqldump --single-transaction --routines --triggers`) and inspect `information_schema.COLUMNS` / `TABLE_CONSTRAINTS` on the target MySQL database before applying any migration.

---

## 1. Canonical Execution Order

| Order | Phase / Scope | Canonical Script | Prerequisites & Dependencies |
| :---: | :--- | :--- | :--- |
| **1** | **Base SaaS Phase 3.31A** (`organizations`, `restaurants`, `branches.restaurant_id`, `user_workspace_access`, `restaurant_registrations`, `demo_requests`, `tenant_subscriptions`, `role_permissions`, `platform_settings`) | `Backend/Documentation/PIRNAV_SAAS_PHASE_3_31A_MIGRATION.sql` | Requires legacy core HMS tables (`users`, `roles`, `branches`). Creates foundational multi-tenant hierarchy. |
| **2** | **Base SaaS Phase 3.31B** (`branches.branch_code`, `saas_billing_invoices`, `support_tickets`, `support_ticket_notes`, `RestaurantOwner` role) | `Backend/Documentation/PIRNAV_SAAS_PHASE_3_31B_MIGRATION.sql` | Requires Step 1 (`organizations`, `branches`, `roles`). |
| **3** | **Canonical Phase 3.46** (`subscription_plans`, `custom_pricing_quotes`, `tenant_subscriptions.subscription_plan_id` + baseline seeds/backfill) | `Backend/Migrations/Phase3_46_SubscriptionPlansAndCustomPricing.sql` | Requires Step 1 (`organizations`, `tenant_subscriptions`). **Must run before Step 4** because `sp_saas_ApproveRegistration` and `sp_saas_GetSubscriptions` depend on `subscription_plans` and `tenant_subscriptions.subscription_plan_id`. |
| **4** | **SaaS Stored Procedures** (`sp_saas_*` including `sp_saas_GetSystemHealth`, `sp_saas_ApproveRegistration`, `sp_saas_GetSubscriptions`) | `Backend/Documentation/PIRNAV_SAAS_STORED_PROCEDURES.sql` | Requires Steps 1, 2, and 3 (`subscription_plans`, `tenant_subscriptions.subscription_plan_id`, `saas_billing_invoices`, `support_tickets`, etc.). |
| **5** | **Canonical Phase 3.77** (`brands`, `brand_tenants`, `brand_restaurants`) | `Backend/Migrations/Phase3_77_MultiBrandManagement.sql` | Requires Step 1 (`organizations`, `restaurants`). Includes non-destructive upgrade path if obsolete `Phase3_77_Brands.sql` was previously applied. |
| **6** | **Canonical Phase 3.79** (`user_sessions` server-side session & JWT revocation store) | `Backend/Migrations/Phase3_79_SuperAdminSessions.sql` | Requires Step 1 (`organizations`). **Hard blocker before deploying the .NET 8 backend**: `AuthService.LoginAsync`, `SessionSecurityService.ValidateStaffJwtSessionAsync`, `AuthController.Logout`, `TenantWorkspaceController.SwitchWorkspaceContext`, and `SuperAdminController` session endpoints depend on this table. Includes non-destructive upgrade path from obsolete `Phase3_47_UserSessions.sql` and omits `users` FKs for `BIGINT UNSIGNED` compatibility. |
| **7** | **Phase 3.83 Notifications** (`platform_notifications`) | `Backend/Migrations/Phase3_83_SuperAdminNotifications.sql` | Requires Step 1 (`organizations`). Includes all 8 EF-mapped indexes, dedupe unique constraint, and omits `users` FKs for `BIGINT UNSIGNED` compatibility. |
| **8** | **Phase 3.96 Menu & Tables Branch Isolation** (`menu_items.branch_id`, `menu_categories.branch_id` indexes + strictly branch-scoped menu/table stored procedures) | `Backend/Migrations/Phase3_96_MenuAndTablesBranchIsolation.sql` | Requires Step 1 (`branches`). Take a full `mysqldump --single-transaction --routines --triggers` backup first and review the NULL `branch_id` diagnostic query counts before deploying the updated backend. Preserves 10-param `sp_manage_restaurant_tables` and enforces `p_branch_id > 0` across all menu/table SPs. |
| **9** | **Phase 4.03 Daily Order Numbers** (`restaurant_orders.daily_order_number`, `daily_order_date`, `daily_order_scope_id`, and atomic per-branch `daily_order_sequences`) | `Backend/Migrations/Phase4_03_DailyOrderNumbers.sql` | Requires `restaurant_orders`. Uses the existing India-time 04:00 business-day cutoff and backfills existing orders by creation time. Run before deploying the backend/frontend changes. |

---

## 2. Obsolete / Superseded Scripts (DO NOT RUN)

These files are retained for historical/audit traceability only and must **not** be executed against any environment:

| Obsolete / Superseded File | Reason Obsolete | Replaced By (Canonical) |
| :--- | :--- | :--- |
| `Backend/Migrations/Phase3_47_UserSessions.sql` | Uses `issued_at` instead of `created_at`, `revocation_reason VARCHAR(300)` instead of `500`, and omits `ip_address`, `user_agent`, `device_summary`, `status`, `created_at`, `last_activity_at`, `updated_at`, and composite indexes. | `Backend/Migrations/Phase3_79_SuperAdminSessions.sql` |
| `Backend/Migrations/Phase3_77_Brands.sql` | Uses `name` instead of `brand_name`, `organization_id NOT NULL`, conflicting `ON DELETE CASCADE` (`fk_brands_org`), `logo_url VARCHAR(500)`, omits contact/audit/soft-delete columns, and omits `brand_tenants` and `brand_restaurants`. | `Backend/Migrations/Phase3_77_MultiBrandManagement.sql` |
| `Backend/Documentation/Phase3_78_SuperAdminNotifications.sql` | Earlier draft missing 4 EF-mapped indexes (`ix_pn_created_at`, `ix_pn_scope_status_created`, `ix_pn_read_at`, `ix_pn_archived_at`). | `Backend/Migrations/Phase3_83_SuperAdminNotifications.sql` |
| `Backend/Documentation/Phase3_46_SubscriptionPlansAndCustomPricing.sql` | Earlier documentation copy lacking incompatible-schema pre-check and `ix_tsub_plan_id` standalone index check. | `Backend/Migrations/Phase3_46_SubscriptionPlansAndCustomPricing.sql` |
| `Backend/Documentation/Phase3_77_MultiBrandManagement.sql` | Earlier documentation copy lacking upgrade path from obsolete `Phase3_77_Brands.sql`. | `Backend/Migrations/Phase3_77_MultiBrandManagement.sql` |
| `Backend/Documentation/Phase3_79_SuperAdminSessions.sql` | Declares signed `BIGINT` foreign keys to `users(user_id)` (fails with MySQL Error 3780 on legacy `BIGINT UNSIGNED` `users.user_id`) and lacks upgrade path from `Phase3_47_UserSessions.sql`. | `Backend/Migrations/Phase3_79_SuperAdminSessions.sql` |

---

## 3. Target Database Inspection Required Before Execution

Because the live production schema is not inspected here, verify the following on the target DB before applying:
1. Whether `users.user_id`, `organizations.organization_id`, and `restaurants.restaurant_id` match expected signedness (`organizations` and `restaurants` must be signed `BIGINT` for `ON DELETE RESTRICT`/`SET NULL` FKs).
2. Whether any pre-existing `user_sessions` or `brands` rows contain orphan `organization_id` values or duplicate `session_key`/`brand_key` values before adding FKs or unique indexes.
3. Whether `subscription_plans` or `custom_pricing_quotes` already exist with obsolete draft columns (`name`, `internal_notes`), in which case `Phase3_46_SubscriptionPlansAndCustomPricing.sql` will intentionally abort with `SQLSTATE '45000'` for manual review.
