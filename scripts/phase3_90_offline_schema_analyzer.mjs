#!/usr/bin/env node
/**
 * Phase 3.90A — Offline Production Schema Compatibility Analyzer
 *
 * Strictly offline tool: reads sanitized Part A (information_schema) and
 * Part B (count-only duplicate/orphan checks) DBA outputs from local files
 * and compares them against the canonical PIRNAV Phase 3.46, 3.77, 3.79,
 * and 3.83 migrations.
 *
 * ZERO database connectivity, ZERO SQL execution, ZERO network access.
 */

import fs from "node:fs";
import path from "node:path";

export const STATUS = Object.freeze({
  MATCH: "MATCH",
  MISSING: "MISSING",
  MISMATCH: "MISMATCH",
  UPGRADE_REQUIRED: "UPGRADE REQUIRED",
  BLOCKED: "BLOCKED — insufficient inspection evidence",
});

/** Canonical expected schema definitions derived from Phase 3.31A, 3.46, 3.77, 3.79, 3.83 */
export const CANONICAL_TABLES = {
  users: {
    phase: "Core HMS",
    critical: true,
    requiredColumns: [
      { name: "user_id", dataType: "bigint", nullable: false, note: "Legacy schemas may be UNSIGNED; SaaS tables omit FKs to users.user_id" },
      { name: "role_id", dataType: "bigint", nullable: false },
      { name: "branch_id", dataType: "bigint", nullable: true },
      { name: "user_name", dataType: "varchar", minLength: 60, nullable: false },
      { name: "password_hash", dataType: "varchar", minLength: 255, nullable: false },
      { name: "email", dataType: "varchar", minLength: 100, nullable: false },
      { name: "is_active", dataType: "tinyint", nullable: false },
      { name: "deleted_at", dataType: "datetime", nullable: true },
    ],
    primaryKey: ["user_id"],
    requiredIndexes: [],
    uniqueConstraints: [],
    requiredForeignKeys: [],
  },

  organizations: {
    phase: "Phase 3.31A",
    critical: true,
    requiredColumns: [
      { name: "organization_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "name", dataType: "varchar", minLength: 160, nullable: false },
      { name: "slug", dataType: "varchar", minLength: 120, nullable: false },
      { name: "gstin", dataType: "varchar", minLength: 20, nullable: true },
      { name: "owner_email", dataType: "varchar", minLength: 150, nullable: true },
      { name: "status", dataType: "varchar", minLength: 30, nullable: false, defaultContains: "Active" },
      { name: "created_at", dataType: "datetime", nullable: false },
      { name: "updated_at", dataType: "datetime", nullable: false },
      { name: "deleted_at", dataType: "datetime", nullable: true },
    ],
    primaryKey: ["organization_id"],
    uniqueConstraints: [["slug"]],
    requiredIndexes: [["slug"]],
    requiredForeignKeys: [],
  },

  restaurants: {
    phase: "Phase 3.31A",
    critical: true,
    requiredColumns: [
      { name: "restaurant_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "organization_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "name", dataType: "varchar", minLength: 160, nullable: false },
      { name: "code", dataType: "varchar", minLength: 60, nullable: false },
      { name: "brand_tagline", dataType: "varchar", minLength: 200, nullable: true },
      { name: "status", dataType: "varchar", minLength: 30, nullable: false, defaultContains: "Active" },
      { name: "created_at", dataType: "datetime", nullable: false },
      { name: "updated_at", dataType: "datetime", nullable: false },
      { name: "deleted_at", dataType: "datetime", nullable: true },
    ],
    primaryKey: ["restaurant_id"],
    uniqueConstraints: [["code"]],
    requiredIndexes: [["code"], ["organization_id"]],
    requiredForeignKeys: [
      { column: "organization_id", refTable: "organizations", refColumn: "organization_id", deleteRule: "RESTRICT" },
    ],
  },

  tenant_subscriptions: {
    phase: "Phase 3.31A + 3.46",
    critical: true,
    requiredColumns: [
      { name: "tenant_subscription_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "organization_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "subscription_plan_id", dataType: "bigint", signedness: "SIGNED", nullable: true, addedIn: "Phase 3.46" },
      { name: "plan_key", dataType: "varchar", minLength: 60, nullable: false },
      { name: "plan_name", dataType: "varchar", minLength: 100, nullable: false },
      { name: "status", dataType: "varchar", minLength: 30, nullable: false },
      { name: "trial_status", dataType: "varchar", minLength: 40, nullable: false },
      { name: "branch_limit", dataType: "int", signedness: "SIGNED", nullable: false },
      { name: "user_limit", dataType: "int", signedness: "SIGNED", nullable: false },
      { name: "enabled_modules_json", dataType: "text", nullable: true },
      { name: "monthly_price_inr", dataType: "decimal", precision: 12, scale: 2, nullable: false },
      { name: "current_period_start", dataType: "datetime", nullable: false },
      { name: "current_period_end", dataType: "datetime", nullable: false },
      { name: "created_at", dataType: "datetime", nullable: false },
      { name: "updated_at", dataType: "datetime", nullable: false },
    ],
    primaryKey: ["tenant_subscription_id"],
    uniqueConstraints: [],
    requiredIndexes: [["organization_id", "status"], ["subscription_plan_id"]],
    requiredForeignKeys: [
      { column: "organization_id", refTable: "organizations", refColumn: "organization_id", deleteRule: "RESTRICT" },
      { column: "subscription_plan_id", refTable: "subscription_plans", refColumn: "subscription_plan_id", deleteRule: "SET NULL", addedIn: "Phase 3.46" },
    ],
  },

  subscription_plans: {
    phase: "Phase 3.46",
    critical: false,
    requiredColumns: [
      { name: "subscription_plan_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "plan_key", dataType: "varchar", minLength: 60, nullable: false },
      { name: "plan_name", dataType: "varchar", minLength: 100, nullable: false },
      { name: "description", dataType: "varchar", minLength: 500, nullable: true },
      { name: "monthly_price_inr", dataType: "decimal", precision: 12, scale: 2, nullable: false, defaultContains: "0.00" },
      { name: "annual_price_inr", dataType: "decimal", precision: 12, scale: 2, nullable: false, defaultContains: "0.00" },
      { name: "annual_discount_percent", dataType: "decimal", precision: 5, scale: 2, nullable: false, defaultContains: "20.00" },
      { name: "branch_limit", dataType: "int", signedness: "SIGNED", nullable: false, defaultContains: "1" },
      { name: "user_limit", dataType: "int", signedness: "SIGNED", nullable: false, defaultContains: "15" },
      { name: "trial_days", dataType: "int", signedness: "SIGNED", nullable: false, defaultContains: "14" },
      { name: "enabled_modules_json", dataType: "text", nullable: true },
      { name: "is_custom", dataType: "tinyint", nullable: false, defaultContains: "0" },
      { name: "is_active", dataType: "tinyint", nullable: false, defaultContains: "1" },
      { name: "display_order", dataType: "int", signedness: "SIGNED", nullable: false, defaultContains: "0" },
      { name: "created_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "updated_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "created_at", dataType: "datetime", nullable: false },
      { name: "updated_at", dataType: "datetime", nullable: false },
    ],
    obsoleteColumnMarkers: ["name", "currency"],
    primaryKey: ["subscription_plan_id"],
    uniqueConstraints: [["plan_key"]],
    requiredIndexes: [["plan_key"], ["is_active", "display_order"]],
    requiredForeignKeys: [],
  },

  custom_pricing_quotes: {
    phase: "Phase 3.46",
    critical: false,
    requiredColumns: [
      { name: "custom_pricing_quote_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "quote_code", dataType: "varchar", minLength: 40, nullable: false },
      { name: "organization_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "base_plan_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "customer_name", dataType: "varchar", minLength: 160, nullable: true },
      { name: "contact_email", dataType: "varchar", minLength: 150, nullable: true },
      { name: "branch_count", dataType: "int", signedness: "SIGNED", nullable: false, defaultContains: "1" },
      { name: "user_count", dataType: "int", signedness: "SIGNED", nullable: false, defaultContains: "15" },
      { name: "billing_cycle", dataType: "varchar", minLength: 20, nullable: false, defaultContains: "monthly" },
      { name: "selected_addons_json", dataType: "text", nullable: true },
      { name: "base_price_inr", dataType: "decimal", precision: 12, scale: 2, nullable: false, defaultContains: "1499.00" },
      { name: "extra_branches_cost_inr", dataType: "decimal", precision: 12, scale: 2, nullable: false, defaultContains: "0.00" },
      { name: "extra_users_cost_inr", dataType: "decimal", precision: 12, scale: 2, nullable: false, defaultContains: "0.00" },
      { name: "addons_cost_inr", dataType: "decimal", precision: 12, scale: 2, nullable: false, defaultContains: "0.00" },
      { name: "discount_percent", dataType: "decimal", precision: 5, scale: 2, nullable: false, defaultContains: "0.00" },
      { name: "monthly_price_inr", dataType: "decimal", precision: 12, scale: 2, nullable: false, defaultContains: "0.00" },
      { name: "annual_price_inr", dataType: "decimal", precision: 12, scale: 2, nullable: false, defaultContains: "0.00" },
      { name: "status", dataType: "varchar", minLength: 30, nullable: false, defaultContains: "Draft" },
      { name: "notes", dataType: "varchar", minLength: 1000, nullable: true },
      { name: "created_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "approved_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "approved_at", dataType: "datetime", nullable: true },
      { name: "expires_at", dataType: "datetime", nullable: true },
      { name: "created_at", dataType: "datetime", nullable: false },
      { name: "updated_at", dataType: "datetime", nullable: false },
    ],
    obsoleteColumnMarkers: ["internal_notes", "plan_key"],
    primaryKey: ["custom_pricing_quote_id"],
    uniqueConstraints: [["quote_code"]],
    requiredIndexes: [["quote_code"], ["organization_id", "status"], ["base_plan_id"], ["status", "created_at"]],
    requiredForeignKeys: [
      { column: "organization_id", refTable: "organizations", refColumn: "organization_id", deleteRule: "SET NULL" },
      { column: "base_plan_id", refTable: "subscription_plans", refColumn: "subscription_plan_id", deleteRule: "SET NULL" },
    ],
  },

  brands: {
    phase: "Phase 3.77",
    critical: false,
    requiredColumns: [
      { name: "brand_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "organization_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "brand_name", dataType: "varchar", minLength: 160, nullable: false },
      { name: "brand_key", dataType: "varchar", minLength: 80, nullable: false },
      { name: "description", dataType: "varchar", minLength: 500, nullable: true },
      { name: "logo_url", dataType: "varchar", minLength: 1000, nullable: true },
      { name: "contact_email", dataType: "varchar", minLength: 150, nullable: true },
      { name: "contact_phone", dataType: "varchar", minLength: 25, nullable: true },
      { name: "status", dataType: "varchar", minLength: 30, nullable: false, defaultContains: "Active" },
      { name: "created_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "updated_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "created_at", dataType: "datetime", nullable: false },
      { name: "updated_at", dataType: "datetime", nullable: false },
      { name: "deleted_at", dataType: "datetime", nullable: true },
    ],
    obsoleteColumnMarkers: ["name"],
    forbiddenForeignKeys: [{ constraintName: "fk_brands_org", deleteRule: "CASCADE" }],
    primaryKey: ["brand_id"],
    uniqueConstraints: [["brand_key"]],
    requiredIndexes: [["brand_key"], ["organization_id"], ["status"], ["deleted_at"]],
    requiredForeignKeys: [
      { column: "organization_id", refTable: "organizations", refColumn: "organization_id", deleteRule: "RESTRICT" },
    ],
  },

  brand_tenants: {
    phase: "Phase 3.77",
    critical: false,
    requiredColumns: [
      { name: "brand_tenant_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "brand_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "organization_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "created_at", dataType: "datetime", nullable: false },
    ],
    primaryKey: ["brand_tenant_id"],
    uniqueConstraints: [["brand_id", "organization_id"]],
    requiredIndexes: [["brand_id", "organization_id"], ["organization_id"]],
    requiredForeignKeys: [
      { column: "brand_id", refTable: "brands", refColumn: "brand_id", deleteRule: "CASCADE" },
      { column: "organization_id", refTable: "organizations", refColumn: "organization_id", deleteRule: "RESTRICT" },
    ],
  },

  brand_restaurants: {
    phase: "Phase 3.77",
    critical: false,
    requiredColumns: [
      { name: "brand_restaurant_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "brand_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "organization_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "restaurant_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "created_at", dataType: "datetime", nullable: false },
    ],
    primaryKey: ["brand_restaurant_id"],
    uniqueConstraints: [["brand_id", "restaurant_id"]],
    requiredIndexes: [["brand_id", "restaurant_id"], ["organization_id"], ["restaurant_id"]],
    requiredForeignKeys: [
      { column: "brand_id", refTable: "brands", refColumn: "brand_id", deleteRule: "CASCADE" },
      { column: "organization_id", refTable: "organizations", refColumn: "organization_id", deleteRule: "RESTRICT" },
      { column: "restaurant_id", refTable: "restaurants", refColumn: "restaurant_id", deleteRule: "RESTRICT" },
    ],
  },

  user_sessions: {
    phase: "Phase 3.79 (CRITICAL ROLLOUT BLOCKER)",
    critical: true,
    requiredColumns: [
      { name: "user_session_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "session_key", dataType: "varchar", minLength: 64, nullable: false },
      { name: "user_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "organization_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "restaurant_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "branch_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "role_name", dataType: "varchar", minLength: 60, nullable: false },
      { name: "ip_address", dataType: "varchar", minLength: 64, nullable: true },
      { name: "user_agent", dataType: "varchar", minLength: 512, nullable: true },
      { name: "device_summary", dataType: "varchar", minLength: 160, nullable: true },
      { name: "status", dataType: "varchar", minLength: 20, nullable: false, defaultContains: "Active" },
      { name: "created_at", dataType: "datetime", nullable: false },
      { name: "last_activity_at", dataType: "datetime", nullable: false },
      { name: "expires_at", dataType: "datetime", nullable: false },
      { name: "revoked_at", dataType: "datetime", nullable: true },
      { name: "revoked_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "revocation_reason", dataType: "varchar", minLength: 500, nullable: true },
      { name: "updated_at", dataType: "datetime", nullable: false },
    ],
    obsoleteColumnMarkers: ["issued_at"],
    forbidUserForeignKeys: true,
    primaryKey: ["user_session_id"],
    uniqueConstraints: [["session_key"]],
    requiredIndexes: [
      ["session_key"],
      ["user_id", "status", "expires_at"],
      ["organization_id", "status", "created_at"],
      ["status", "created_at"],
      ["revoked_by_user_id"],
    ],
    requiredForeignKeys: [
      { column: "organization_id", refTable: "organizations", refColumn: "organization_id", deleteRule: "SET NULL" },
    ],
  },

  platform_notifications: {
    phase: "Phase 3.83",
    critical: false,
    requiredColumns: [
      { name: "notification_id", dataType: "bigint", signedness: "SIGNED", nullable: false },
      { name: "scope", dataType: "varchar", minLength: 30, nullable: false, defaultContains: "Platform" },
      { name: "organization_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "target_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "title", dataType: "varchar", minLength: 200, nullable: false },
      { name: "message", dataType: "varchar", minLength: 2000, nullable: false },
      { name: "category", dataType: "varchar", minLength: 50, nullable: false, defaultContains: "System" },
      { name: "severity", dataType: "varchar", minLength: 20, nullable: false, defaultContains: "INFO" },
      { name: "status", dataType: "varchar", minLength: 20, nullable: false, defaultContains: "Unread" },
      { name: "source_type", dataType: "varchar", minLength: 60, nullable: true },
      { name: "source_record_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "action_module", dataType: "varchar", minLength: 60, nullable: true },
      { name: "action_record_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "dedupe_key", dataType: "varchar", minLength: 120, nullable: true },
      { name: "created_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "read_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "read_at", dataType: "datetime", nullable: true },
      { name: "archived_by_user_id", dataType: "bigint", signedness: "SIGNED", nullable: true },
      { name: "archived_at", dataType: "datetime", nullable: true },
      { name: "created_at", dataType: "datetime", nullable: false },
      { name: "updated_at", dataType: "datetime", nullable: false },
    ],
    forbidUserForeignKeys: true,
    primaryKey: ["notification_id"],
    uniqueConstraints: [["dedupe_key"]],
    requiredIndexes: [
      ["dedupe_key"],
      ["created_at"],
      ["scope", "status", "created_at"],
      ["status", "severity", "category", "created_at"],
      ["organization_id", "status", "created_at"],
      ["target_user_id", "status"],
      ["read_at"],
      ["archived_at"],
    ],
    requiredForeignKeys: [
      { column: "organization_id", refTable: "organizations", refColumn: "organization_id", deleteRule: "RESTRICT" },
    ],
  },
};

export const EXPECTED_DUPLICATE_CHECKS = [
  { id: "B1", key: "subscription_plans.plan_key", table: "subscription_plans", column: "plan_key" },
  { id: "B2", key: "custom_pricing_quotes.quote_code", table: "custom_pricing_quotes", column: "quote_code" },
  { id: "B3", key: "brands.brand_key", table: "brands", column: "brand_key" },
  { id: "B4", key: "user_sessions.session_key", table: "user_sessions", column: "session_key" },
  { id: "B5", key: "platform_notifications.dedupe_key", table: "platform_notifications", column: "dedupe_key" },
];

export const EXPECTED_ORPHAN_CHECKS = [
  { id: "B6a", key: "restaurants.organization_id -> organizations", table: "restaurants", parent: "organizations", blockingFk: true },
  { id: "B6b", key: "tenant_subscriptions.organization_id -> organizations", table: "tenant_subscriptions", parent: "organizations", blockingFk: true },
  { id: "B6c", key: "custom_pricing_quotes.organization_id -> organizations", table: "custom_pricing_quotes", parent: "organizations", blockingFk: true },
  { id: "B6d", key: "brands.organization_id -> organizations", table: "brands", parent: "organizations", blockingFk: true },
  { id: "B6e", key: "brand_tenants.organization_id -> organizations", table: "brand_tenants", parent: "organizations", blockingFk: true },
  { id: "B6f", key: "brand_restaurants.organization_id -> organizations", table: "brand_restaurants", parent: "organizations", blockingFk: true },
  { id: "B6g", key: "user_sessions.organization_id -> organizations", table: "user_sessions", parent: "organizations", blockingFk: true },
  { id: "B6h", key: "platform_notifications.organization_id -> organizations", table: "platform_notifications", parent: "organizations", blockingFk: true },
  { id: "B7a", key: "brand_restaurants.restaurant_id -> restaurants", table: "brand_restaurants", parent: "restaurants", blockingFk: true },
  { id: "B7b", key: "user_sessions.restaurant_id -> restaurants", table: "user_sessions", parent: "restaurants", blockingFk: false },
  { id: "B8", key: "custom_pricing_quotes.base_plan_id -> subscription_plans", table: "custom_pricing_quotes", parent: "subscription_plans", blockingFk: true },
  { id: "B9", key: "tenant_subscriptions.subscription_plan_id -> subscription_plans", table: "tenant_subscriptions", parent: "subscription_plans", blockingFk: true },
  { id: "B10", key: "user_sessions.user_id -> users (informational)", table: "user_sessions", parent: "users", blockingFk: false },
  { id: "B11a", key: "brand_tenants.brand_id -> brands", table: "brand_tenants", parent: "brands", blockingFk: true },
  { id: "B11b", key: "brand_restaurants.brand_id -> brands", table: "brand_restaurants", parent: "brands", blockingFk: true },
];

export const EXPECTED_STORED_PROCEDURES = [
  "sp_saas_GetSystemHealth",
  "sp_saas_ApproveRegistration",
  "sp_saas_GetSubscriptions",
];

function norm(val) {
  return String(val ?? "").trim();
}

function normLower(val) {
  return norm(val).toLowerCase();
}

function parseBoolNullable(val) {
  const s = normLower(val);
  if (s === "yes" || s === "true" || s === "1") return true;
  if (s === "no" || s === "false" || s === "0") return false;
  return null;
}

function parseSignedness(row) {
  const s = norm(row.signedness || row.SIGNEDNESS).toUpperCase();
  if (s === "SIGNED" || s === "UNSIGNED" || s === "N/A") return s;
  const colType = normLower(row.COLUMN_TYPE || row.column_type);
  if (colType.includes("unsigned")) return "UNSIGNED";
  const dt = normLower(row.DATA_TYPE || row.data_type || colType);
  if (["tinyint", "smallint", "mediumint", "int", "bigint", "decimal", "float", "double"].some((t) => dt.startsWith(t))) {
    return "SIGNED";
  }
  return "N/A";
}

function groupIndexes(statRows) {
  const byTable = new Map();
  for (const r of statRows || []) {
    const tbl = normLower(r.TABLE_NAME || r.table_name);
    const idx = norm(r.INDEX_NAME || r.index_name);
    const col = normLower(r.COLUMN_NAME || r.column_name);
    if (!tbl || !idx || !col) continue;
    if (!byTable.has(tbl)) byTable.set(tbl, new Map());
    const tMap = byTable.get(tbl);
    if (!tMap.has(idx)) {
      const uniqRaw = norm(r.index_uniqueness || r.INDEX_UNIQUENESS).toUpperCase();
      const nonUnique = r.NON_UNIQUE ?? r.non_unique;
      const isUnique =
        idx.toUpperCase() === "PRIMARY" ||
        uniqRaw === "PRIMARY_KEY" ||
        uniqRaw === "UNIQUE" ||
        String(nonUnique) === "0";
      tMap.set(idx, {
        name: idx,
        isPrimary: idx.toUpperCase() === "PRIMARY" || uniqRaw === "PRIMARY_KEY",
        isUnique,
        cols: [],
      });
    }
    tMap.get(idx).cols.push({
      seq: Number(r.SEQ_IN_INDEX ?? r.seq_in_index ?? 1),
      col,
    });
  }
  for (const tMap of byTable.values()) {
    for (const idxObj of tMap.values()) {
      idxObj.cols.sort((a, b) => a.seq - b.seq);
      idxObj.colList = idxObj.cols.map((c) => c.col);
    }
  }
  return byTable;
}

function groupForeignKeys(fkRows) {
  const byTable = new Map();
  for (const r of fkRows || []) {
    const tbl = normLower(r.TABLE_NAME || r.table_name);
    if (!tbl) continue;
    if (!byTable.has(tbl)) byTable.set(tbl, []);
    byTable.get(tbl).push({
      constraintName: norm(r.CONSTRAINT_NAME || r.constraint_name),
      column: normLower(r.COLUMN_NAME || r.column_name),
      refTable: normLower(r.REFERENCED_TABLE_NAME || r.referenced_table_name),
      refColumn: normLower(r.REFERENCED_COLUMN_NAME || r.referenced_column_name),
      updateRule: norm(r.UPDATE_RULE || r.update_rule).toUpperCase(),
      deleteRule: norm(r.DELETE_RULE || r.delete_rule).toUpperCase(),
    });
  }
  return byTable;
}

function sameColSequence(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * Analyze sanitized Part A + Part B DBA output against canonical schema expectations.
 */
export function analyzeDbaInspection(input = {}) {
  const a1 = Array.isArray(input.A1_tables) ? input.A1_tables : null;
  const a2 = Array.isArray(input.A2_columns) ? input.A2_columns : null;
  const a3 = Array.isArray(input.A3_indexes) ? input.A3_indexes : null;
  const a4 = Array.isArray(input.A4_foreign_keys) ? input.A4_foreign_keys : null;
  const a5 = Array.isArray(input.A5_stored_procedures) ? input.A5_stored_procedures : null;
  const partB = input.PartB && typeof input.PartB === "object" ? input.PartB : {};

  const tableMetaByName = new Map();
  if (a1) {
    for (const r of a1) {
      const name = normLower(r.target_table || r.TABLE_NAME || r.table_name);
      if (name) tableMetaByName.set(name, r);
    }
  }

  const colsByTable = new Map();
  if (a2) {
    for (const r of a2) {
      const tbl = normLower(r.TABLE_NAME || r.table_name);
      const col = normLower(r.COLUMN_NAME || r.column_name);
      if (!tbl || !col) continue;
      if (!colsByTable.has(tbl)) colsByTable.set(tbl, new Map());
      colsByTable.get(tbl).set(col, r);
    }
  }

  const idxByTable = a3 ? groupIndexes(a3) : null;
  const fkByTable = a4 ? groupForeignKeys(a4) : null;

  const tableReports = {};
  const blockers = [];

  for (const [tableName, spec] of Object.entries(CANONICAL_TABLES)) {
    if (!a1 || !a2 || !a3 || !a4) {
      tableReports[tableName] = {
        phase: spec.phase,
        critical: spec.critical,
        status: STATUS.BLOCKED,
        reason: "Missing one or more Part A sections (A1_tables, A2_columns, A3_indexes, A4_foreign_keys).",
        missingColumns: [],
        columnMismatches: [],
        missingIndexes: [],
        missingUniqueConstraints: [],
        foreignKeyIssues: [],
        obsoleteMarkersFound: [],
      };
      blockers.push(`${tableName}: ${STATUS.BLOCKED}`);
      continue;
    }

    const tRow = tableMetaByName.get(tableName);
    if (!tRow) {
      tableReports[tableName] = {
        phase: spec.phase,
        critical: spec.critical,
        status: STATUS.BLOCKED,
        reason: "Table missing from A1_tables evidence.",
        missingColumns: [],
        columnMismatches: [],
        missingIndexes: [],
        missingUniqueConstraints: [],
        foreignKeyIssues: [],
        obsoleteMarkersFound: [],
      };
      blockers.push(`${tableName}: not present in A1_tables evidence.`);
      continue;
    }

    const tStatus = norm(tRow.table_status || tRow.TABLE_STATUS).toUpperCase();
    const engine = norm(tRow.ENGINE || tRow.engine);
    if (tStatus === "MISSING") {
      tableReports[tableName] = {
        phase: spec.phase,
        critical: spec.critical,
        status: STATUS.MISSING,
        reason: `Table does not exist yet in target DB (expected in ${spec.phase}).`,
        missingColumns: spec.requiredColumns.map((c) => c.name),
        columnMismatches: [],
        missingIndexes: spec.requiredIndexes.map((i) => i.join(", ")),
        missingUniqueConstraints: spec.uniqueConstraints.map((u) => u.join(", ")),
        foreignKeyIssues: [],
        obsoleteMarkersFound: [],
      };
      if (tableName === "user_sessions") {
        blockers.push("CRITICAL: `user_sessions` is MISSING — backend auth/login/JWT validation will fail until Phase 3.79 is applied.");
      }
      continue;
    }

    const actualCols = colsByTable.get(tableName) || new Map();
    const missingColumns = [];
    const columnMismatches = [];
    const obsoleteMarkersFound = [];

    if (engine && normLower(engine) !== "innodb") {
      columnMismatches.push(`Engine is '${engine}' (expected InnoDB for FK support).`);
    }

    for (const marker of spec.obsoleteColumnMarkers || []) {
      if (actualCols.has(marker)) {
        obsoleteMarkersFound.push(marker);
      }
    }

    for (const expCol of spec.requiredColumns) {
      const act = actualCols.get(expCol.name);
      if (!act) {
        missingColumns.push(expCol.name);
        continue;
      }

      const actType = normLower(act.DATA_TYPE || act.data_type || act.COLUMN_TYPE || act.column_type);
      const actColType = normLower(act.COLUMN_TYPE || act.column_type);
      if (expCol.dataType && !actType.startsWith(expCol.dataType)) {
        columnMismatches.push(`${expCol.name}: type '${actColType || actType}' != expected '${expCol.dataType}'`);
      }

      if (expCol.signedness) {
        const actSign = parseSignedness(act);
        if (actSign !== expCol.signedness) {
          columnMismatches.push(`${expCol.name}: signedness '${actSign}' != expected '${expCol.signedness}'`);
        }
      }

      const actNullable = parseBoolNullable(act.IS_NULLABLE ?? act.is_nullable);
      if (actNullable !== null && actNullable !== expCol.nullable) {
        columnMismatches.push(`${expCol.name}: nullable=${actNullable} != expected ${expCol.nullable}`);
      }

      if (expCol.minLength !== undefined) {
        const actLen = Number(act.CHARACTER_MAXIMUM_LENGTH ?? act.character_maximum_length ?? 0);
        if (!Number.isFinite(actLen) || actLen < expCol.minLength) {
          columnMismatches.push(`${expCol.name}: maxLength=${actLen} < expected ${expCol.minLength}`);
        }
      }

      if (expCol.precision !== undefined && expCol.scale !== undefined) {
        const p = Number(act.NUMERIC_PRECISION ?? act.numeric_precision ?? 0);
        const s = Number(act.NUMERIC_SCALE ?? act.numeric_scale ?? 0);
        if (p !== expCol.precision || s !== expCol.scale) {
          columnMismatches.push(`${expCol.name}: decimal(${p},${s}) != expected decimal(${expCol.precision},${expCol.scale})`);
        }
      }
    }

    const tblIndexes = Array.from((idxByTable.get(tableName) || new Map()).values());
    const pkIndex = tblIndexes.find((i) => i.isPrimary);
    const missingIndexes = [];
    const missingUniqueConstraints = [];

    if (spec.primaryKey.length > 0 && (!pkIndex || !sameColSequence(pkIndex.colList, spec.primaryKey))) {
      missingIndexes.push(`PRIMARY(${spec.primaryKey.join(", ")})`);
    }

    for (const uniqCols of spec.uniqueConstraints) {
      const found = tblIndexes.some((i) => i.isUnique && sameColSequence(i.colList, uniqCols));
      if (!found) missingUniqueConstraints.push(`UNIQUE(${uniqCols.join(", ")})`);
    }

    for (const reqIdxCols of spec.requiredIndexes) {
      const found = tblIndexes.some((i) => sameColSequence(i.colList, reqIdxCols));
      if (!found) missingIndexes.push(`INDEX(${reqIdxCols.join(", ")})`);
    }

    const actualFks = fkByTable.get(tableName) || [];
    const foreignKeyIssues = [];

    for (const reqFk of spec.requiredForeignKeys) {
      const match = actualFks.find(
        (f) => f.column === reqFk.column && f.refTable === reqFk.refTable && f.refColumn === reqFk.refColumn
      );
      if (!match) {
        foreignKeyIssues.push(`Missing FK ${reqFk.column} -> ${reqFk.refTable}.${reqFk.refColumn} (ON DELETE ${reqFk.deleteRule})`);
      } else if (match.deleteRule !== reqFk.deleteRule) {
        foreignKeyIssues.push(
          `Conflicting FK ${match.constraintName} (${reqFk.column}): ON DELETE ${match.deleteRule} != expected ${reqFk.deleteRule}`
        );
      }
    }

    for (const forb of spec.forbiddenForeignKeys || []) {
      const hit = actualFks.find(
        (f) =>
          (forb.constraintName && normLower(f.constraintName) === normLower(forb.constraintName)) ||
          (forb.deleteRule && f.deleteRule === forb.deleteRule && f.refTable === "organizations")
      );
      if (hit) {
        foreignKeyIssues.push(`Forbidden FK present: ${hit.constraintName} (${hit.column} -> ${hit.refTable} ON DELETE ${hit.deleteRule})`);
      }
    }

    if (spec.forbidUserForeignKeys) {
      const userFks = actualFks.filter((f) => f.refTable === "users");
      for (const uf of userFks) {
        foreignKeyIssues.push(`Incompatible/forbidden FK to users: ${uf.constraintName} (${uf.column} -> users.${uf.refColumn})`);
      }
    }

    let status = STATUS.MATCH;
    let reason = "Matches canonical migration specification.";

    if (tableName === "subscription_plans" || tableName === "custom_pricing_quotes") {
      if (missingColumns.length > 0 || obsoleteMarkersFound.length > 0 || columnMismatches.length > 0) {
        status = STATUS.MISMATCH;
        reason = "Incompatible with canonical Phase 3.46 schema; Phase 3.46 safety guard will abort for manual review.";
      } else if (missingIndexes.length > 0 || missingUniqueConstraints.length > 0 || foreignKeyIssues.length > 0) {
        status = STATUS.UPGRADE_REQUIRED;
        reason = "Columns present, but missing required indexes, unique constraints, or FKs.";
      }
    } else if (tableName === "brands" || tableName === "user_sessions" || tableName === "tenant_subscriptions") {
      const hasBlockingMismatch = columnMismatches.some((m) => m.includes("signedness") || m.includes("type "));
      if (hasBlockingMismatch) {
        status = STATUS.MISMATCH;
        reason = "Column type/signedness mismatch requires manual schema review.";
      } else if (
        missingColumns.length > 0 ||
        obsoleteMarkersFound.length > 0 ||
        columnMismatches.length > 0 ||
        missingIndexes.length > 0 ||
        missingUniqueConstraints.length > 0 ||
        foreignKeyIssues.length > 0
      ) {
        status = STATUS.UPGRADE_REQUIRED;
        reason = `Existing table requires non-destructive upgrade (${spec.phase}).`;
      }
    } else {
      if (columnMismatches.length > 0 || missingColumns.length > 0 || foreignKeyIssues.length > 0) {
        status = STATUS.MISMATCH;
        reason = "Schema differs from canonical definition.";
      } else if (missingIndexes.length > 0 || missingUniqueConstraints.length > 0) {
        status = STATUS.UPGRADE_REQUIRED;
        reason = "Missing expected indexes or unique constraints.";
      }
    }

    if (status === STATUS.MISMATCH || status === STATUS.UPGRADE_REQUIRED) {
      if (tableName === "user_sessions") {
        blockers.push(`CRITICAL: user_sessions is ${status} (${reason}) — must be upgraded before backend rollout.`);
      } else if (status === STATUS.MISMATCH) {
        blockers.push(`${tableName}: ${status} (${reason})`);
      }
    }

    tableReports[tableName] = {
      phase: spec.phase,
      critical: spec.critical,
      status,
      reason,
      engine: engine || "UNKNOWN",
      missingColumns,
      columnMismatches,
      missingIndexes,
      missingUniqueConstraints,
      foreignKeyIssues,
      obsoleteMarkersFound,
    };
  }

  // Evaluate Part B duplicate & orphan counts
  const duplicateReports = EXPECTED_DUPLICATE_CHECKS.map((chk) => {
    const tState = tableReports[chk.table]?.status;
    if (tState === STATUS.MISSING) {
      return { ...chk, status: "N/A (table missing)", count: null };
    }
    const val = partB[chk.id];
    if (!val || typeof val !== "object") {
      return { ...chk, status: STATUS.BLOCKED, count: null };
    }
    const excess = Number(val.duplicate_excess_rows ?? val.duplicate_non_null_excess_rows ?? 0);
    const groups = Number(val.duplicate_key_groups ?? val.duplicate_non_null_key_groups ?? 0);
    if (excess > 0 || groups > 0) {
      blockers.push(`Duplicate keys found in ${chk.key}: excess=${excess}, groups=${groups}`);
      return { ...chk, status: STATUS.MISMATCH, count: excess, groups };
    }
    return { ...chk, status: STATUS.MATCH, count: 0, groups: 0 };
  });

  const orphanReports = EXPECTED_ORPHAN_CHECKS.map((chk) => {
    const childState = tableReports[chk.table]?.status;
    const parentState = tableReports[chk.parent]?.status;
    if (childState === STATUS.MISSING || parentState === STATUS.MISSING) {
      return { ...chk, status: "N/A (table missing)", orphanCount: null };
    }
    const val = partB[chk.id];
    if (!val || typeof val !== "object") {
      return { ...chk, status: STATUS.BLOCKED, orphanCount: null };
    }
    const count = Number(val.orphan_count ?? 0);
    if (count > 0 && chk.blockingFk) {
      blockers.push(`Orphaned references in ${chk.key}: orphan_count=${count}`);
      return { ...chk, status: STATUS.MISMATCH, orphanCount: count };
    }
    return { ...chk, status: count > 0 ? "WARN (non-blocking)" : STATUS.MATCH, orphanCount: count };
  });

  // Evaluate stored procedures (A5)
  const spPresent = new Set((a5 || []).map((r) => normLower(r.ROUTINE_NAME || r.routine_name)));
  const storedProcedures = EXPECTED_STORED_PROCEDURES.map((sp) => ({
    name: sp,
    status: !a5 ? STATUS.BLOCKED : spPresent.has(normLower(sp)) ? STATUS.MATCH : STATUS.MISSING,
  }));

  // Evaluate B12 subscription backfill check
  let backfillStatus = STATUS.BLOCKED;
  let backfillDetail = "No B12 evidence provided.";
  if (tableReports.tenant_subscriptions?.status === STATUS.MISSING || tableReports.subscription_plans?.status === STATUS.MISSING) {
    backfillStatus = "N/A (table missing)";
    backfillDetail = "Pending Phase 3.46 table creation & baseline seed.";
  } else if (partB.B12 && typeof partB.B12 === "object") {
    const unmatched = Number(partB.B12.unmatched_plan_key_count ?? 0);
    backfillStatus = unmatched === 0 ? STATUS.MATCH : "WARN (unmatched plan_key rows)";
    backfillDetail = `total=${partB.B12.total_subscriptions ?? 0}, matched=${partB.B12.matching_plan_key_count ?? 0}, unmatched=${unmatched}`;
  }

  return {
    tableReports,
    duplicateReports,
    orphanReports,
    storedProcedures,
    subscriptionBackfill: { status: backfillStatus, detail: backfillDetail },
    blockers,
  };
}

export function buildEmptyDbaInputTemplate() {
  return {
    _note: "Paste sanitized Part A (A1..A5) and eligible Part B (B1..B12) results from Phase3_89_ReadOnly_Production_Schema_Inspection.sql. Never include credentials or row PII.",
    A1_tables: [],
    A2_columns: [],
    A3_indexes: [],
    A4_foreign_keys: [],
    A5_stored_procedures: [],
    PartB: {
      B1: null,
      B2: null,
      B3: null,
      B4: null,
      B5: null,
      B6a: null,
      B6b: null,
      B6c: null,
      B6d: null,
      B6e: null,
      B6f: null,
      B6g: null,
      B6h: null,
      B7a: null,
      B7b: null,
      B8: null,
      B9: null,
      B10: null,
      B11a: null,
      B11b: null,
      B12: null,
    },
  };
}

export function formatMarkdownReport(analysis) {
  const lines = [
    "# Phase 3.90 — Offline Production Schema Compatibility Report",
    "",
    "## 1. Table Compatibility Matrix",
    "",
    "| Table | Phase | Status | Missing Columns | Mismatches / Issues |",
    "| :--- | :--- | :--- | :--- | :--- |",
  ];

  for (const [tbl, rep] of Object.entries(analysis.tableReports)) {
    const issues = [
      ...rep.columnMismatches,
      ...rep.missingIndexes.map((i) => `Missing ${i}`),
      ...rep.missingUniqueConstraints.map((u) => `Missing ${u}`),
      ...rep.foreignKeyIssues,
      ...rep.obsoleteMarkersFound.map((m) => `Obsolete col '${m}'`),
    ];
    lines.push(
      `| \`${tbl}\` | ${rep.phase} | **${rep.status}** | ${rep.missingColumns.join(", ") || "—"} | ${issues.join("; ") || rep.reason} |`
    );
  }

  lines.push("", "## 2. Duplicate Key & Orphan FK Checks", "");
  lines.push("| Check ID | Target | Status | Count |");
  lines.push("| :--- | :--- | :--- | :---: |");
  for (const d of analysis.duplicateReports) {
    lines.push(`| ${d.id} | \`${d.key}\` | ${d.status} | ${d.count ?? "—"} |`);
  }
  for (const o of analysis.orphanReports) {
    lines.push(`| ${o.id} | \`${o.key}\` | ${o.status} | ${o.orphanCount ?? "—"} |`);
  }

  lines.push("", "## 3. Stored Procedures & Subscription Backfill", "");
  for (const sp of analysis.storedProcedures) {
    lines.push(`- \`${sp.name}\`: **${sp.status}**`);
  }
  lines.push(`- Subscription plan_key backfill (\`B12\`): **${analysis.subscriptionBackfill.status}** (${analysis.subscriptionBackfill.detail})`);

  lines.push("", "## 4. Critical Blockers", "");
  if (analysis.blockers.length === 0) {
    lines.push("- None detected.");
  } else {
    for (const b of analysis.blockers) {
      lines.push(`- ${b}`);
    }
  }

  return lines.join("\n");
}

function parseCliArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--print-template") opts.printTemplate = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--input" && argv[i + 1]) opts.input = argv[++i];
    else if (arg === "--out" && argv[i + 1]) opts.out = argv[++i];
  }
  return opts;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.printTemplate) {
    console.log(JSON.stringify(buildEmptyDbaInputTemplate(), null, 2));
    process.exit(0);
  }

  const inputObj = opts.input ? JSON.parse(fs.readFileSync(opts.input, "utf8")) : {};
  const result = analyzeDbaInspection(inputObj);
  const output = opts.json ? JSON.stringify(result, null, 2) : formatMarkdownReport(result);

  if (opts.out) {
    fs.writeFileSync(opts.out, output, "utf8");
  } else {
    console.log(output);
  }
}
