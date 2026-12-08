-- ============================================================================
-- PIRNAV SaaS Phase 3.89 – Read-Only Production MySQL Schema Inspection Script
-- Target: MySQL 8.0+ (Strictly READ-ONLY: contains ONLY SELECT statements)
-- Purpose: Inspect existing metadata, duplicate key counts, and orphan FK
--          counts prior to applying canonical Phase 3.46, 3.77, 3.79, and
--          3.83 migrations.
--
-- EXECUTION INSTRUCTIONS FOR AUTHORIZED OPERATOR:
--   1. Connect using a read-only MySQL account against the target schema.
--   2. Run PART A (Metadata Inspection) FIRST and review which tables and
--      columns exist.
--   3. In PART B (Duplicate & Orphan Counts), run ONLY the queries whose
--      listed prerequisite tables and columns were confirmed as PRESENT in
--      PART A. Skip any query for a missing table or missing column.
--   4. No credentials, tokens, passwords, or row contents are selected.
-- ============================================================================

-- ============================================================================
-- PART A: METADATA INSPECTION (SAFE ON ANY TARGET SCHEMA — RUN FIRST)
-- ============================================================================

-- A1. Table existence check for all 11 target tables
SELECT
    expected.table_name AS target_table,
    CASE WHEN t.TABLE_NAME IS NOT NULL THEN 'EXISTS' ELSE 'MISSING' END AS table_status,
    t.TABLE_TYPE,
    t.ENGINE,
    t.TABLE_COLLATION,
    t.TABLE_ROWS AS approx_table_rows,
    t.CREATE_TIME,
    t.UPDATE_TIME
FROM (
    SELECT 'users' AS table_name
    UNION ALL SELECT 'organizations'
    UNION ALL SELECT 'restaurants'
    UNION ALL SELECT 'tenant_subscriptions'
    UNION ALL SELECT 'subscription_plans'
    UNION ALL SELECT 'custom_pricing_quotes'
    UNION ALL SELECT 'brands'
    UNION ALL SELECT 'brand_tenants'
    UNION ALL SELECT 'brand_restaurants'
    UNION ALL SELECT 'user_sessions'
    UNION ALL SELECT 'platform_notifications'
) AS expected
LEFT JOIN information_schema.TABLES AS t
    ON t.TABLE_SCHEMA = DATABASE()
   AND t.TABLE_NAME = expected.table_name
ORDER BY expected.table_name;

-- A2. Column names, data types, signed/unsigned status, nullability, defaults
SELECT
    c.TABLE_NAME,
    c.ORDINAL_POSITION,
    c.COLUMN_NAME,
    c.COLUMN_TYPE,
    c.DATA_TYPE,
    CASE
        WHEN c.COLUMN_TYPE LIKE '%unsigned%' THEN 'UNSIGNED'
        WHEN c.DATA_TYPE IN ('tinyint', 'smallint', 'mediumint', 'int', 'bigint', 'decimal', 'float', 'double') THEN 'SIGNED'
        ELSE 'N/A'
    END AS signedness,
    c.IS_NULLABLE,
    c.COLUMN_DEFAULT,
    c.CHARACTER_MAXIMUM_LENGTH,
    c.NUMERIC_PRECISION,
    c.NUMERIC_SCALE,
    c.COLUMN_KEY,
    c.EXTRA
FROM information_schema.COLUMNS AS c
WHERE c.TABLE_SCHEMA = DATABASE()
  AND c.TABLE_NAME IN (
      'users',
      'organizations',
      'restaurants',
      'tenant_subscriptions',
      'subscription_plans',
      'custom_pricing_quotes',
      'brands',
      'brand_tenants',
      'brand_restaurants',
      'user_sessions',
      'platform_notifications'
  )
ORDER BY c.TABLE_NAME, c.ORDINAL_POSITION;

-- A3. Primary keys and index definitions (name, uniqueness, column order)
SELECT
    s.TABLE_NAME,
    s.INDEX_NAME,
    CASE WHEN s.INDEX_NAME = 'PRIMARY' THEN 'PRIMARY_KEY'
         WHEN s.NON_UNIQUE = 0 THEN 'UNIQUE'
         ELSE 'NON_UNIQUE'
    END AS index_uniqueness,
    s.SEQ_IN_INDEX,
    s.COLUMN_NAME,
    s.INDEX_TYPE,
    s.NULLABLE
FROM information_schema.STATISTICS AS s
WHERE s.TABLE_SCHEMA = DATABASE()
  AND s.TABLE_NAME IN (
      'users',
      'organizations',
      'restaurants',
      'tenant_subscriptions',
      'subscription_plans',
      'custom_pricing_quotes',
      'brands',
      'brand_tenants',
      'brand_restaurants',
      'user_sessions',
      'platform_notifications'
  )
ORDER BY s.TABLE_NAME, s.INDEX_NAME, s.SEQ_IN_INDEX;

-- A4. Foreign keys and referential actions (ON UPDATE / ON DELETE)
SELECT
    kcu.TABLE_NAME,
    kcu.CONSTRAINT_NAME,
    kcu.ORDINAL_POSITION,
    kcu.COLUMN_NAME,
    kcu.REFERENCED_TABLE_NAME,
    kcu.REFERENCED_COLUMN_NAME,
    rc.UPDATE_RULE,
    rc.DELETE_RULE
FROM information_schema.KEY_COLUMN_USAGE AS kcu
INNER JOIN information_schema.REFERENTIAL_CONSTRAINTS AS rc
    ON rc.CONSTRAINT_SCHEMA = kcu.CONSTRAINT_SCHEMA
   AND rc.TABLE_NAME = kcu.TABLE_NAME
   AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
WHERE kcu.TABLE_SCHEMA = DATABASE()
  AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
  AND kcu.TABLE_NAME IN (
      'users',
      'organizations',
      'restaurants',
      'tenant_subscriptions',
      'subscription_plans',
      'custom_pricing_quotes',
      'brands',
      'brand_tenants',
      'brand_restaurants',
      'user_sessions',
      'platform_notifications'
  )
ORDER BY kcu.TABLE_NAME, kcu.CONSTRAINT_NAME, kcu.ORDINAL_POSITION;

-- A5. Existing PIRNAV SaaS stored procedures check
SELECT
    r.ROUTINE_NAME,
    r.ROUTINE_TYPE,
    r.CREATED,
    r.LAST_ALTERED
FROM information_schema.ROUTINES AS r
WHERE r.ROUTINE_SCHEMA = DATABASE()
  AND r.ROUTINE_NAME LIKE 'sp\_saas\_%'
ORDER BY r.ROUTINE_NAME;


-- ============================================================================
-- PART B: TABLE-DEPENDENT DUPLICATE & ORPHAN COUNT CHECKS (CONDITIONAL)
-- Run each query ONLY after Part A confirms the referenced table(s) and
-- column(s) exist in the target schema. Skip queries for missing objects.
-- All queries return aggregate COUNTS ONLY (zero sensitive row values).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- B1–B5: Unique Key Duplicate Checks
-- ----------------------------------------------------------------------------

-- [B1] CONDITIONAL: Run ONLY if `subscription_plans` and `plan_key` exist.
SELECT
    'subscription_plans.plan_key' AS check_name,
    COUNT(*) AS total_rows,
    COUNT(`plan_key`) AS non_null_rows,
    COUNT(DISTINCT `plan_key`) AS distinct_keys,
    COUNT(`plan_key`) - COUNT(DISTINCT `plan_key`) AS duplicate_excess_rows,
    (
        SELECT COUNT(*)
        FROM (
            SELECT 1
            FROM `subscription_plans`
            GROUP BY `plan_key`
            HAVING COUNT(*) > 1
        ) AS dup_groups
    ) AS duplicate_key_groups
FROM `subscription_plans`;

-- [B2] CONDITIONAL: Run ONLY if `custom_pricing_quotes` and `quote_code` exist.
-- (If `custom_pricing_quotes` exists without `quote_code`, it is an obsolete Phase 3.46 draft.)
SELECT
    'custom_pricing_quotes.quote_code' AS check_name,
    COUNT(*) AS total_rows,
    COUNT(`quote_code`) AS non_null_rows,
    COUNT(DISTINCT `quote_code`) AS distinct_keys,
    COUNT(`quote_code`) - COUNT(DISTINCT `quote_code`) AS duplicate_excess_rows,
    (
        SELECT COUNT(*)
        FROM (
            SELECT 1
            FROM `custom_pricing_quotes`
            GROUP BY `quote_code`
            HAVING COUNT(*) > 1
        ) AS dup_groups
    ) AS duplicate_key_groups
FROM `custom_pricing_quotes`;

-- [B3] CONDITIONAL: Run ONLY if `brands` and `brand_key` exist.
SELECT
    'brands.brand_key' AS check_name,
    COUNT(*) AS total_rows,
    COUNT(`brand_key`) AS non_null_rows,
    COUNT(DISTINCT `brand_key`) AS distinct_keys,
    COUNT(`brand_key`) - COUNT(DISTINCT `brand_key`) AS duplicate_excess_rows,
    (
        SELECT COUNT(*)
        FROM (
            SELECT 1
            FROM `brands`
            GROUP BY `brand_key`
            HAVING COUNT(*) > 1
        ) AS dup_groups
    ) AS duplicate_key_groups
FROM `brands`;

-- [B4] CONDITIONAL: Run ONLY if `user_sessions` and `session_key` exist.
SELECT
    'user_sessions.session_key' AS check_name,
    COUNT(*) AS total_rows,
    COUNT(`session_key`) AS non_null_rows,
    COUNT(DISTINCT `session_key`) AS distinct_keys,
    COUNT(`session_key`) - COUNT(DISTINCT `session_key`) AS duplicate_excess_rows,
    (
        SELECT COUNT(*)
        FROM (
            SELECT 1
            FROM `user_sessions`
            GROUP BY `session_key`
            HAVING COUNT(*) > 1
        ) AS dup_groups
    ) AS duplicate_key_groups
FROM `user_sessions`;

-- [B5] CONDITIONAL: Run ONLY if `platform_notifications` and `dedupe_key` exist.
-- Note: NULL `dedupe_key` values are permitted multiple times by MySQL UNIQUE KEY.
SELECT
    'platform_notifications.dedupe_key' AS check_name,
    COUNT(*) AS total_rows,
    COUNT(`dedupe_key`) AS non_null_rows,
    COUNT(DISTINCT `dedupe_key`) AS distinct_non_null_keys,
    COUNT(`dedupe_key`) - COUNT(DISTINCT `dedupe_key`) AS duplicate_non_null_excess_rows,
    (
        SELECT COUNT(*)
        FROM (
            SELECT 1
            FROM `platform_notifications`
            WHERE `dedupe_key` IS NOT NULL
            GROUP BY `dedupe_key`
            HAVING COUNT(*) > 1
        ) AS dup_groups
    ) AS duplicate_non_null_key_groups
FROM `platform_notifications`;


-- ----------------------------------------------------------------------------
-- B6–B12: Orphan Foreign-Key Reference & Backfill Readiness Checks
-- ----------------------------------------------------------------------------

-- [B6a] CONDITIONAL: Run ONLY if `restaurants.organization_id` and `organizations.organization_id` exist.
SELECT
    'restaurants.organization_id -> organizations' AS check_name,
    COUNT(*) AS orphan_count
FROM `restaurants` AS r
LEFT JOIN `organizations` AS o
    ON o.`organization_id` = r.`organization_id`
WHERE r.`organization_id` IS NOT NULL
  AND o.`organization_id` IS NULL;

-- [B6b] CONDITIONAL: Run ONLY if `tenant_subscriptions.organization_id` and `organizations.organization_id` exist.
SELECT
    'tenant_subscriptions.organization_id -> organizations' AS check_name,
    COUNT(*) AS orphan_count
FROM `tenant_subscriptions` AS ts
LEFT JOIN `organizations` AS o
    ON o.`organization_id` = ts.`organization_id`
WHERE ts.`organization_id` IS NOT NULL
  AND o.`organization_id` IS NULL;

-- [B6c] CONDITIONAL: Run ONLY if `custom_pricing_quotes.organization_id` and `organizations.organization_id` exist.
SELECT
    'custom_pricing_quotes.organization_id -> organizations' AS check_name,
    COUNT(*) AS orphan_count
FROM `custom_pricing_quotes` AS cpq
LEFT JOIN `organizations` AS o
    ON o.`organization_id` = cpq.`organization_id`
WHERE cpq.`organization_id` IS NOT NULL
  AND o.`organization_id` IS NULL;

-- [B6d] CONDITIONAL: Run ONLY if `brands.organization_id` and `organizations.organization_id` exist.
SELECT
    'brands.organization_id -> organizations' AS check_name,
    COUNT(*) AS orphan_count
FROM `brands` AS b
LEFT JOIN `organizations` AS o
    ON o.`organization_id` = b.`organization_id`
WHERE b.`organization_id` IS NOT NULL
  AND o.`organization_id` IS NULL;

-- [B6e] CONDITIONAL: Run ONLY if `brand_tenants.organization_id` and `organizations.organization_id` exist.
SELECT
    'brand_tenants.organization_id -> organizations' AS check_name,
    COUNT(*) AS orphan_count
FROM `brand_tenants` AS bt
LEFT JOIN `organizations` AS o
    ON o.`organization_id` = bt.`organization_id`
WHERE bt.`organization_id` IS NOT NULL
  AND o.`organization_id` IS NULL;

-- [B6f] CONDITIONAL: Run ONLY if `brand_restaurants.organization_id` and `organizations.organization_id` exist.
SELECT
    'brand_restaurants.organization_id -> organizations' AS check_name,
    COUNT(*) AS orphan_count
FROM `brand_restaurants` AS br
LEFT JOIN `organizations` AS o
    ON o.`organization_id` = br.`organization_id`
WHERE br.`organization_id` IS NOT NULL
  AND o.`organization_id` IS NULL;

-- [B6g] CONDITIONAL: Run ONLY if `user_sessions.organization_id` and `organizations.organization_id` exist.
SELECT
    'user_sessions.organization_id -> organizations' AS check_name,
    COUNT(*) AS orphan_count
FROM `user_sessions` AS us
LEFT JOIN `organizations` AS o
    ON o.`organization_id` = us.`organization_id`
WHERE us.`organization_id` IS NOT NULL
  AND o.`organization_id` IS NULL;

-- [B6h] CONDITIONAL: Run ONLY if `platform_notifications.organization_id` and `organizations.organization_id` exist.
SELECT
    'platform_notifications.organization_id -> organizations' AS check_name,
    COUNT(*) AS orphan_count
FROM `platform_notifications` AS pn
LEFT JOIN `organizations` AS o
    ON o.`organization_id` = pn.`organization_id`
WHERE pn.`organization_id` IS NOT NULL
  AND o.`organization_id` IS NULL;

-- [B7a] CONDITIONAL: Run ONLY if `brand_restaurants.restaurant_id` and `restaurants.restaurant_id` exist.
SELECT
    'brand_restaurants.restaurant_id -> restaurants' AS check_name,
    COUNT(*) AS orphan_count
FROM `brand_restaurants` AS br
LEFT JOIN `restaurants` AS r
    ON r.`restaurant_id` = br.`restaurant_id`
WHERE br.`restaurant_id` IS NOT NULL
  AND r.`restaurant_id` IS NULL;

-- [B7b] CONDITIONAL: Run ONLY if `user_sessions.restaurant_id` and `restaurants.restaurant_id` exist.
SELECT
    'user_sessions.restaurant_id -> restaurants' AS check_name,
    COUNT(*) AS orphan_count
FROM `user_sessions` AS us
LEFT JOIN `restaurants` AS r
    ON r.`restaurant_id` = us.`restaurant_id`
WHERE us.`restaurant_id` IS NOT NULL
  AND r.`restaurant_id` IS NULL;

-- [B8] CONDITIONAL: Run ONLY if `custom_pricing_quotes.base_plan_id` and `subscription_plans.subscription_plan_id` exist.
SELECT
    'custom_pricing_quotes.base_plan_id -> subscription_plans' AS check_name,
    COUNT(*) AS orphan_count
FROM `custom_pricing_quotes` AS cpq
LEFT JOIN `subscription_plans` AS sp
    ON sp.`subscription_plan_id` = cpq.`base_plan_id`
WHERE cpq.`base_plan_id` IS NOT NULL
  AND sp.`subscription_plan_id` IS NULL;

-- [B9] CONDITIONAL: Run ONLY if `tenant_subscriptions.subscription_plan_id` and `subscription_plans.subscription_plan_id` exist.
SELECT
    'tenant_subscriptions.subscription_plan_id -> subscription_plans' AS check_name,
    COUNT(*) AS orphan_count
FROM `tenant_subscriptions` AS ts
LEFT JOIN `subscription_plans` AS sp
    ON sp.`subscription_plan_id` = ts.`subscription_plan_id`
WHERE ts.`subscription_plan_id` IS NOT NULL
  AND sp.`subscription_plan_id` IS NULL;

-- [B10] CONDITIONAL: Run ONLY if `user_sessions.user_id` and `users.user_id` exist.
-- Informational only: canonical Phase 3.79 omits DB FK to `users` due to BIGINT UNSIGNED compatibility.
SELECT
    'user_sessions.user_id -> users (informational)' AS check_name,
    COUNT(*) AS orphan_count
FROM `user_sessions` AS us
LEFT JOIN `users` AS u
    ON u.`user_id` = us.`user_id`
WHERE us.`user_id` IS NOT NULL
  AND u.`user_id` IS NULL;

-- [B11a] CONDITIONAL: Run ONLY if `brand_tenants.brand_id` and `brands.brand_id` exist.
SELECT
    'brand_tenants.brand_id -> brands' AS check_name,
    COUNT(*) AS orphan_count
FROM `brand_tenants` AS bt
LEFT JOIN `brands` AS b
    ON b.`brand_id` = bt.`brand_id`
WHERE bt.`brand_id` IS NOT NULL
  AND b.`brand_id` IS NULL;

-- [B11b] CONDITIONAL: Run ONLY if `brand_restaurants.brand_id` and `brands.brand_id` exist.
SELECT
    'brand_restaurants.brand_id -> brands' AS check_name,
    COUNT(*) AS orphan_count
FROM `brand_restaurants` AS br
LEFT JOIN `brands` AS b
    ON b.`brand_id` = br.`brand_id`
WHERE br.`brand_id` IS NOT NULL
  AND b.`brand_id` IS NULL;

-- [B12] CONDITIONAL: Run ONLY if `tenant_subscriptions` (`plan_key`) and `subscription_plans` (`plan_key`) exist.
-- Note: If `subscription_plan_id` does not exist yet on `tenant_subscriptions`, omit the `subscription_plan_id` columns below.
SELECT
    'tenant_subscriptions.plan_key -> subscription_plans backfill check' AS check_name,
    COUNT(*) AS total_subscriptions,
    SUM(CASE WHEN sp.`subscription_plan_id` IS NOT NULL THEN 1 ELSE 0 END) AS matching_plan_key_count,
    SUM(CASE WHEN sp.`subscription_plan_id` IS NULL THEN 1 ELSE 0 END) AS unmatched_plan_key_count
FROM `tenant_subscriptions` AS ts
LEFT JOIN `subscription_plans` AS sp
    ON sp.`plan_key` = ts.`plan_key`;
