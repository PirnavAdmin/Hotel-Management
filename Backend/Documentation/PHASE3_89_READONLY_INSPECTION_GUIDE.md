# Phase 3.89 — Read-Only Production MySQL Inspection Guide

This guide instructs an authorized database operator how to safely review and run [Phase3_89_ReadOnly_Production_Schema_Inspection.sql](Phase3_89_ReadOnly_Production_Schema_Inspection.sql) against the target PIRNAV MySQL 8.0+ database and return sanitized results for migration compatibility review.

---

## 1. Why This Script Is Read-Only & Safe

- **Strictly `SELECT`-only:** Every executable statement in the SQL script is a `SELECT` statement. It contains **no** `INSERT`, `UPDATE`, `DELETE`, `ALTER`, `CREATE`, `DROP`, `TRUNCATE`, `GRANT`, `REVOKE`, `CALL`, `EXECUTE`, `PREPARE`, `SET`, `USE`, or stored procedures.
- **No sensitive row contents:** Part A queries only MySQL `information_schema` views (`TABLES`, `COLUMNS`, `STATISTICS`, `KEY_COLUMN_USAGE`, `REFERENTIAL_CONSTRAINTS`, `ROUTINES`). Part B returns **numeric aggregate counts only** (`COUNT(*)`, `COUNT(DISTINCT ...)`) and never selects passwords, hashes, JWTs, `session_key` values, customer PII, emails, or key strings.
- **Read-only user compatible:** Designed to run under a MySQL account granted only `SELECT` on the target database (plus default `information_schema` visibility).

---

## 2. Pre-Execution Operator Review Checklist

Before connecting to the database, the operator should verify:
1. Open [Phase3_89_ReadOnly_Production_Schema_Inspection.sql](Phase3_89_ReadOnly_Production_Schema_Inspection.sql) and confirm every statement starts with `SELECT`.
2. Connect using a **read-only MySQL user** (or read-only replica) with the target schema selected as the default database (because all queries filter by `DATABASE()`).
3. Do **not** embed credentials in saved files or command logs that will be shared back.

---

## 3. Step-by-Step Execution

### Step 1 — Run Part A (Metadata Inspection) First
Execute **Part A (`A1` through `A5`)** first. Every query in Part A reads `information_schema` and runs safely even if some or all SaaS tables are absent:
- **`A1`:** Table existence (`EXISTS` / `MISSING`), engine, collation, and approximate row count for all 11 inspected tables (`users`, `organizations`, `restaurants`, `tenant_subscriptions`, `subscription_plans`, `custom_pricing_quotes`, `brands`, `brand_tenants`, `brand_restaurants`, `user_sessions`, `platform_notifications`).
- **`A2`:** Column names, exact `COLUMN_TYPE`, `SIGNED`/`UNSIGNED` status, nullability, defaults, and character lengths.
- **`A3`:** Primary keys and index definitions (uniqueness and column order).
- **`A4`:** Foreign key constraints and `ON UPDATE` / `ON DELETE` rules.
- **`A5`:** Existing `sp_saas_%` stored procedures.

Save the output of `A1`–`A5` before running any query from Part B.

### Step 2 — Run Only Applicable Part B Queries (Skip Missing Tables/Columns)
Part B queries target real tables and will fail with MySQL `Error 1146 (Table doesn't exist)` or `Error 1054 (Unknown column)` if those objects do not exist yet. **Using `A1` and `A2`, run only the checks whose prerequisites exist and skip all others:**

| Check ID | Prerequisite Table(s) & Column(s) Confirmed in Part A |
| :--- | :--- |
| **`B1`** | `subscription_plans` (`plan_key`) |
| **`B2`** | `custom_pricing_quotes` (`quote_code`) — *skip if obsolete draft lacks `quote_code`* |
| **`B3`** | `brands` (`brand_key`) |
| **`B4`** | `user_sessions` (`session_key`) |
| **`B5`** | `platform_notifications` (`dedupe_key`) |
| **`B6a`** | `restaurants` (`organization_id`) and `organizations` (`organization_id`) |
| **`B6b`** | `tenant_subscriptions` (`organization_id`) and `organizations` (`organization_id`) |
| **`B6c`** | `custom_pricing_quotes` (`organization_id`) and `organizations` (`organization_id`) |
| **`B6d`** | `brands` (`organization_id`) and `organizations` (`organization_id`) |
| **`B6e`** | `brand_tenants` (`organization_id`) and `organizations` (`organization_id`) |
| **`B6f`** | `brand_restaurants` (`organization_id`) and `organizations` (`organization_id`) |
| **`B6g`** | `user_sessions` (`organization_id`) and `organizations` (`organization_id`) |
| **`B6h`** | `platform_notifications` (`organization_id`) and `organizations` (`organization_id`) |
| **`B7a`** | `brand_restaurants` (`restaurant_id`) and `restaurants` (`restaurant_id`) |
| **`B7b`** | `user_sessions` (`restaurant_id`) and `restaurants` (`restaurant_id`) |
| **`B8`** | `custom_pricing_quotes` (`base_plan_id`) and `subscription_plans` (`subscription_plan_id`) |
| **`B9`** | `tenant_subscriptions` (`subscription_plan_id`) and `subscription_plans` (`subscription_plan_id`) |
| **`B10`** | `user_sessions` (`user_id`) and `users` (`user_id`) |
| **`B11a`** | `brand_tenants` (`brand_id`) and `brands` (`brand_id`) |
| **`B11b`** | `brand_restaurants` (`brand_id`) and `brands` (`brand_id`) |
| **`B12`** | `tenant_subscriptions` (`plan_key`) and `subscription_plans` (`subscription_plan_id`, `plan_key`) |

*(Note: If you run Part A as a standalone block in MySQL Workbench, DBeaver, or `mysql` CLI, copy only the applicable `B*` queries into a second read-only session/tab based on the `A1`/`A2` output.)*

---

## 4. Exporting Results Safely (Without Credentials or Sensitive Data)

- **Via `mysql` CLI (recommended tab-separated or table output):**
  Run interactively with `-p` (password prompt, never on the command line) and `--default-character-set=utf8mb4` into an output file:
  ```bash
  mysql -h <READONLY_HOST> -u <READONLY_USER> -p -D <DB_NAME> --table < part_a_metadata.sql > part_a_metadata_output.txt
  ```
  - Never pass the password after `-p` on the CLI, and never redirect connection commands or shell history into the exported report.
- **Via MySQL Workbench / DBeaver:**
  Export each result grid (`A1`–`A5` and applicable `B*` counts) to CSV or Markdown/JSON, keeping headers enabled (`TABLE_NAME`, `COLUMN_NAME`, `COLUMN_TYPE`, etc.).
- **Sanitization check before sharing:**
  Confirm the exported file contains only:
  - `information_schema` metadata (`A1`–`A5`), and
  - numeric count rows (`B1`–`B12`).
  Verify there are **no** hostnames, IP addresses, usernames, passwords, connection strings, or row-level user/customer data.

---

## 5. Returning Results for Migration Compatibility Review

Share back:
1. Full outputs of `A1`, `A2`, `A3`, `A4`, and `A5`.
2. Outputs of each applicable `B*` query, plus a note listing which `B*` queries were skipped because the table or column was `MISSING` in Part A.

With those outputs, each canonical migration in `Backend/Migrations/` (`Phase3_46_SubscriptionPlansAndCustomPricing.sql`, `Phase3_77_MultiBrandManagement.sql`, `Phase3_79_SuperAdminSessions.sql`, `Phase3_83_SuperAdminNotifications.sql`) can be signed off against the exact live schema before any approved deployment window.
