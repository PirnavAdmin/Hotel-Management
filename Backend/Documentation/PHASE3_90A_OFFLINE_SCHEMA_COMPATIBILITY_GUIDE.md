# Phase 3.90A — Offline Production Schema Compatibility Guide & Checklist

This document defines the offline workflow for **Phase 3.90** schema compatibility verification once the DBA returns sanitized **Part A** and **Part B** outputs from [Phase3_89_ReadOnly_Production_Schema_Inspection.sql](Phase3_89_ReadOnly_Production_Schema_Inspection.sql).

> [!IMPORTANT]
> **Evidence Rule:** Never classify any table, column, index, foreign key, or feature as production-ready (`MATCH`) without corresponding DBA inspection evidence. Missing evidence must be classified as **`BLOCKED — insufficient inspection evidence`**.

---

## 1. Classification Rules

| Classification | Meaning |
| :--- | :--- |
| **`MATCH`** | DBA evidence confirms table exists (`InnoDB`), all expected columns (type, signedness, nullability, length/precision), PK, unique constraints, indexes, FKs/delete rules, and `0` blocking duplicates/orphans. |
| **`MISSING`** | Part A (`A1`) confirms the table does not yet exist in the target schema and can be created by the canonical migration (subject to prerequisite parent tables). |
| **`MISMATCH`** | Existing table/column/type/signedness/FK conflicts with canonical expectations (e.g., `organizations.organization_id` is `UNSIGNED`, obsolete `subscription_plans.name` draft exists, incompatible `fk_us_user` to `users` exists, or duplicate/orphan count `> 0`). Requires manual remediation before migration. |
| **`UPGRADE REQUIRED`** | Existing table was created by an earlier draft (e.g., `Phase3_47_UserSessions.sql`, `Phase3_77_Brands.sql`, or pre-3.46 `tenant_subscriptions`) or lacks required indexes/columns, and is handled by the canonical script's non-destructive `INFORMATION_SCHEMA` upgrade path. |
| **`BLOCKED — insufficient inspection evidence`** | One or more required Part A (`A1`–`A5`) or eligible Part B (`B1`–`B12`) outputs are missing or incomplete. |

---

## 2. Expected Canonical Schema Checklist (11 Target Tables)

All SaaS tables must use `ENGINE=InnoDB` and `utf8mb4`.

### A. Core & Base Multi-Tenant Tables (`users`, `organizations`, `restaurants`, `tenant_subscriptions`)
- **`users`** *(Core HMS)*:
  - PK: `user_id` (`bigint`, may be `UNSIGNED` in legacy schemas — verify signedness; canonical SaaS tables omit FKs to `users.user_id` to prevent Error 3780).
  - Required columns: `user_id`, `role_id`, `branch_id` (NULL), `user_name` (`varchar(60)`), `password_hash` (`varchar(255)`), `email` (`varchar(100)`), `is_active` (`tinyint(1)`), `deleted_at` (`datetime` NULL).
- **`organizations`** *(Phase 3.31A)*:
  - PK: `organization_id` (`bigint` **SIGNED** — required for FKs from `custom_pricing_quotes`, `brands`, `brand_tenants`, `brand_restaurants`, `user_sessions`, `platform_notifications`).
  - Columns: `name` (`varchar(160)` NOT NULL), `slug` (`varchar(120)` NOT NULL), `gstin` (`varchar(20)` NULL), `owner_email` (`varchar(150)` NULL), `status` (`varchar(30)` NOT NULL default `'Active'`), `created_at`, `updated_at`, `deleted_at` (NULL).
  - Indexes: `PRIMARY(organization_id)`, `UNIQUE(slug)`.
- **`restaurants`** *(Phase 3.31A)*:
  - PK: `restaurant_id` (`bigint` **SIGNED** — required for FK from `brand_restaurants`).
  - Columns: `organization_id` (`bigint` SIGNED NOT NULL), `name` (`varchar(160)` NOT NULL), `code` (`varchar(60)` NOT NULL), `brand_tagline` (`varchar(200)` NULL), `status` (`varchar(30)` NOT NULL default `'Active'`), `created_at`, `updated_at`, `deleted_at` (NULL).
  - Indexes/FKs: `PRIMARY(restaurant_id)`, `UNIQUE(code)`, `INDEX(organization_id)`, `FK(organization_id -> organizations.organization_id ON DELETE RESTRICT)`.
- **`tenant_subscriptions`** *(Phase 3.31A + Phase 3.46)*:
  - PK: `tenant_subscription_id` (`bigint` SIGNED).
  - Columns: `organization_id` (`bigint` SIGNED NOT NULL), **`subscription_plan_id`** (`bigint` SIGNED NULL — added in Phase 3.46), `plan_key` (`varchar(60)`), `plan_name` (`varchar(100)`), `status` (`varchar(30)`), `trial_status` (`varchar(40)`), `branch_limit` (`int`), `user_limit` (`int`), `enabled_modules_json` (`text` NULL), `monthly_price_inr` (`decimal(12,2)`), `current_period_start`, `current_period_end`, `created_at`, `updated_at`.
  - Indexes/FKs: `INDEX(organization_id, status)`, `INDEX ix_tsub_plan_id(subscription_plan_id)`, `FK(organization_id -> organizations ON DELETE RESTRICT)`, `FK fk_tsub_subscription_plan(subscription_plan_id -> subscription_plans ON DELETE SET NULL)`.

### B. Canonical Phase 3.46 (`../Migrations/Phase3_46_SubscriptionPlansAndCustomPricing.sql`)
- **`subscription_plans`** (18 columns): `subscription_plan_id` (PK, `bigint`), `plan_key` (`varchar(60)` NOT NULL, `UNIQUE ux_subscription_plans_plan_key`), `plan_name` (`varchar(100)` NOT NULL), `description` (`varchar(500)` NULL), `monthly_price_inr` (`decimal(12,2)` default `0.00`), `annual_price_inr` (`decimal(12,2)` default `0.00`), `annual_discount_percent` (`decimal(5,2)` default `20.00`), `branch_limit` (`int` default `1`), `user_limit` (`int` default `15`), `trial_days` (`int` default `14`), `enabled_modules_json` (`text` NULL), `is_custom` (`tinyint(1)` default `0`), `is_active` (`tinyint(1)` default `1`), `display_order` (`int` default `0`), `created_by_user_id` (`bigint` NULL), `updated_by_user_id` (`bigint` NULL), `created_at` (`datetime(6)`), `updated_at` (`datetime(6)`).
  - Indexes: `PRIMARY(subscription_plan_id)`, `UNIQUE(plan_key)`, `INDEX(is_active, display_order)`.
  - Obsolete draft guard: if `name` / `currency` exists and `plan_name` is missing -> **`MISMATCH`** (Phase 3.46 intentionally aborts with `SQLSTATE '45000'`).
- **`custom_pricing_quotes`** (25 columns): `custom_pricing_quote_id` (PK, `bigint`), `quote_code` (`varchar(40)` NOT NULL, `UNIQUE ux_custom_pricing_quotes_code`), `organization_id` (`bigint` NULL), `base_plan_id` (`bigint` NULL), `customer_name` (`varchar(160)` NULL), `contact_email` (`varchar(150)` NULL), `branch_count` (`int` default `1`), `user_count` (`int` default `15`), `billing_cycle` (`varchar(20)` default `'monthly'`), `selected_addons_json` (`text` NULL), `base_price_inr` (`decimal(12,2)` default `1499.00`), `extra_branches_cost_inr` (`decimal(12,2)` default `0.00`), `extra_users_cost_inr` (`decimal(12,2)` default `0.00`), `addons_cost_inr` (`decimal(12,2)` default `0.00`), `discount_percent` (`decimal(5,2)` default `0.00`), `monthly_price_inr` (`decimal(12,2)` default `0.00`), `annual_price_inr` (`decimal(12,2)` default `0.00`), `status` (`varchar(30)` default `'Draft'`), `notes` (`varchar(1000)` NULL), `created_by_user_id` (`bigint` NULL), `approved_by_user_id` (`bigint` NULL), `approved_at` (`datetime(6)` NULL), `expires_at` (`datetime(6)` NULL), `created_at` (`datetime(6)`), `updated_at` (`datetime(6)`).
  - Indexes/FKs: `UNIQUE(quote_code)`, `INDEX(organization_id, status)`, `INDEX(base_plan_id)`, `INDEX(status, created_at)`, `FK(organization_id -> organizations ON DELETE SET NULL)`, `FK(base_plan_id -> subscription_plans ON DELETE SET NULL)`.

### C. Canonical Phase 3.77 (`../Migrations/Phase3_77_MultiBrandManagement.sql`)
- **`brands`** (14 columns): `brand_id` (PK, `bigint`), `organization_id` (`bigint` NULL), `brand_name` (`varchar(160)` NOT NULL), `brand_key` (`varchar(80)` NOT NULL, `UNIQUE ux_brands_brand_key`), `description` (`varchar(500)` NULL), `logo_url` (`varchar(1000)` NULL), `contact_email` (`varchar(150)` NULL), `contact_phone` (`varchar(25)` NULL), `status` (`varchar(30)` default `'Active'`), `created_by_user_id` (`bigint` NULL), `updated_by_user_id` (`bigint` NULL), `created_at` (`datetime(6)`), `updated_at` (`datetime(6)`), `deleted_at` (`datetime(6)` NULL).
  - Indexes/FKs: `UNIQUE(brand_key)`, `INDEX(organization_id)`, `INDEX(status)`, `INDEX(deleted_at)`, `FK fk_brands_organization(organization_id -> organizations ON DELETE RESTRICT)`.
  - Upgrade check: if obsolete `name` exists, `organization_id` is `NOT NULL`, `logo_url < 1000`, or `fk_brands_org` (`ON DELETE CASCADE`) exists -> **`UPGRADE REQUIRED`**.
- **`brand_tenants`** (4 columns): `brand_tenant_id` (PK), `brand_id` (`bigint` NOT NULL), `organization_id` (`bigint` NOT NULL), `created_at`; `UNIQUE(brand_id, organization_id)`, `INDEX(organization_id)`; `FK(brand_id -> brands CASCADE)`, `FK(organization_id -> organizations RESTRICT)`.
- **`brand_restaurants`** (5 columns): `brand_restaurant_id` (PK), `brand_id` (`bigint` NOT NULL), `organization_id` (`bigint` NOT NULL), `restaurant_id` (`bigint` NOT NULL), `created_at`; `UNIQUE(brand_id, restaurant_id)`, `INDEX(organization_id)`, `INDEX(restaurant_id)`; `FK(brand_id -> brands CASCADE)`, `FK(organization_id -> organizations RESTRICT)`, `FK(restaurant_id -> restaurants RESTRICT)`.

### D. Canonical Phase 3.79 (`../Migrations/Phase3_79_SuperAdminSessions.sql`) — Critical Rollout Prerequisite
- **`user_sessions`** (18 columns): `user_session_id` (PK, `bigint`), `session_key` (`varchar(64)` NOT NULL, `UNIQUE ux_user_sessions_session_key`), `user_id` (`bigint` NOT NULL), `organization_id` (`bigint` NULL), `restaurant_id` (`bigint` NULL), `branch_id` (`bigint` NULL), `role_name` (`varchar(60)` NOT NULL default `''`), `ip_address` (`varchar(64)` NULL), `user_agent` (`varchar(512)` NULL), `device_summary` (`varchar(160)` NULL), `status` (`varchar(20)` NOT NULL default `'Active'`), `created_at` (`datetime(6)`), `last_activity_at` (`datetime(6)`), `expires_at` (`datetime(6)` NOT NULL), `revoked_at` (`datetime(6)` NULL), `revoked_by_user_id` (`bigint` NULL), `revocation_reason` (`varchar(500)` NULL), `updated_at` (`datetime(6)`).
  - Indexes: `PRIMARY(user_session_id)`, `UNIQUE(session_key)`, `INDEX(user_id, status, expires_at)`, `INDEX(organization_id, status, created_at)`, `INDEX(status, created_at)`, `INDEX(revoked_by_user_id)`.
  - FKs: `FK fk_us_organization(organization_id -> organizations ON DELETE SET NULL)`. **Must NOT have FKs to `users(user_id)`** (avoids `BIGINT UNSIGNED` Error 3780).

### E. Canonical Phase 3.83 (`../Migrations/Phase3_83_SuperAdminNotifications.sql`)
- **`platform_notifications`** (21 columns): `notification_id` (PK, `bigint`), `scope` (`varchar(30)` default `'Platform'`), `organization_id` (`bigint` NULL), `target_user_id` (`bigint` NULL), `title` (`varchar(200)`), `message` (`varchar(2000)`), `category` (`varchar(50)` default `'System'`), `severity` (`varchar(20)` default `'INFO'`), `status` (`varchar(20)` default `'Unread'`), `source_type` (`varchar(60)` NULL), `source_record_id` (`bigint` NULL), `action_module` (`varchar(60)` NULL), `action_record_id` (`bigint` NULL), `dedupe_key` (`varchar(120)` NULL, `UNIQUE ux_platform_notifications_dedupe_key`), `created_by_user_id` (`bigint` NULL), `read_by_user_id` (`bigint` NULL), `read_at` (`datetime(6)` NULL), `archived_by_user_id` (`bigint` NULL), `archived_at` (`datetime(6)` NULL), `created_at` (`datetime(6)`), `updated_at` (`datetime(6)`).
  - Indexes (8 total): `UNIQUE(dedupe_key)`, `INDEX(created_at)`, `INDEX(scope, status, created_at)`, `INDEX(status, severity, category, created_at)`, `INDEX(organization_id, status, created_at)`, `INDEX(target_user_id, status)`, `INDEX(read_at)`, `INDEX(archived_at)`.
  - FK: `FK fk_pn_organization(organization_id -> organizations ON DELETE RESTRICT)`. No FKs to `users`.

### F. Stored Procedures (`A5`)
- Verify `sp_saas_GetSystemHealth`, `sp_saas_ApproveRegistration`, `sp_saas_GetSubscriptions` (from `PIRNAV_SAAS_STORED_PROCEDURES.sql`, which depends on Phase 3.46).

---

## 3. Session Security Priority (`user_sessions`)

`user_sessions` is a **hard rollout blocker** for the .NET 8 backend:
- **`AuthService.LoginAsync` -> `GenerateJwtToken`:** Inserts a `UserSession` row on every login. If `user_sessions` is missing or lacks `ip_address`, `user_agent`, `device_summary`, `status`, `created_at`, `last_activity_at`, `updated_at`, or `revocation_reason(500)`, login fails with HTTP `401` (`"Unable to establish server-side session. Please try again."`).
- **`Program.cs` -> `SessionSecurityService.ValidateStaffJwtSessionAsync`:** Validates `sid` against `user_sessions` on **every** authenticated staff, Admin, and `PlatformSuperAdmin` API call. Missing table/columns or missing `(user_id, status, expires_at)` / `session_key` indexes degrade or break all authenticated endpoints.
- **`AuthController.Logout` & `TenantWorkspaceController.SwitchWorkspaceContext`:** Update `status`, `revoked_at`, `revoked_by_user_id`, `revocation_reason`, `organization_id`, `restaurant_id`, `branch_id`, `last_activity_at`, `expires_at`, and `updated_at`.
- **Legacy Phase 3.47 upgrade:** If `issued_at` is present from `Phase3_47_UserSessions.sql`, `Phase3_79_SuperAdminSessions.sql` must run before backend deployment to add the 7 missing columns, widen `revocation_reason`, make `issued_at` nullable, backfill `status`/`created_at`, and add composite indexes.

---

## 4. DBA Result Input Template

Generate an empty JSON input template anytime with:
```bash
node scripts/phase3_90_offline_schema_analyzer.mjs --print-template > dba_inspection_input.json
```
Populate `A1_tables`, `A2_columns`, `A3_indexes`, `A4_foreign_keys`, `A5_stored_procedures` with the exported Part A rows, and populate each eligible `PartB.B1` .. `PartB.B12` object (leaving skipped checks as `null`).

Example `PartB` entries (counts only):
```json
{
  "B1": { "total_rows": 3, "non_null_rows": 3, "distinct_keys": 3, "duplicate_excess_rows": 0, "duplicate_key_groups": 0 },
  "B6a": { "orphan_count": 0 },
  "B12": { "total_subscriptions": 1, "matching_plan_key_count": 1, "unmatched_plan_key_count": 0 }
}
```

---

## 5. Offline Comparison Procedure & Running Phase 3.90

Once sanitized DBA outputs arrive:
1. **Sanitize & Save:** Confirm the DBA payload contains **zero** passwords, tokens, hostnames, IPs, or row-level PII, and save it as a local JSON file (e.g., outside tracked repo files or in scratch).
2. **Run Offline Analyzer:**
   ```bash
   node scripts/phase3_90_offline_schema_analyzer.mjs --input <path-to-dba-json>
   ```
   (Add `--json` for machine-readable output or `--out <report.md>` to save.)
3. **Review Classifications:**
   - Verify no table is `BLOCKED — insufficient inspection evidence` or `MISMATCH`.
   - Confirm `user_sessions` is either `MATCH`, `MISSING` (ready for `Phase3_79`), or `UPGRADE REQUIRED` (Phase 3.47 ready for `Phase3_79` upgrade) with `0` duplicate `session_key`s and `0` orphan `organization_id`s.
   - Confirm `organizations.organization_id` and `restaurants.restaurant_id` are `SIGNED` `bigint`.
   - Confirm `B1`–`B5` duplicate counts = `0` and `B6`–`B9`, `B11` orphan counts = `0`.
4. **Gate Deployment:** Only after every blocker is cleared should an approved migration window follow [MIGRATION_INDEX.md](../Migrations/MIGRATION_INDEX.md).

---

## 6. Critical Deployment Blockers Checklist

- [ ] `A1`–`A5` metadata collected from target production MySQL (`BLOCKED` until present).
- [ ] `organizations.organization_id` and `restaurants.restaurant_id` confirmed `BIGINT` (`SIGNED`).
- [ ] `user_sessions` verified (`MATCH`, `MISSING`, or `UPGRADE REQUIRED` from Phase 3.47) with **no** FK to `users(user_id)`.
- [ ] `subscription_plans` and `custom_pricing_quotes` have no obsolete `name`/`internal_notes` schema conflict (`MISMATCH`).
- [ ] `brands` has no conflicting `fk_brands_org` `ON DELETE CASCADE` left unresolved (`UPGRADE REQUIRED` handled by `Phase3_77_MultiBrandManagement.sql`).
- [ ] Duplicate key checks (`B1`–`B5`) = `0` for all existing tables.
- [ ] Orphan FK checks (`B6a`–`B6h`, `B7a`, `B8`, `B9`, `B11a`–`B11b`) = `0` for all existing tables.
- [ ] Phase 3.46 scheduled **before** `PIRNAV_SAAS_STORED_PROCEDURES.sql`; Phase 3.79 scheduled **before** .NET 8 backend deployment.
