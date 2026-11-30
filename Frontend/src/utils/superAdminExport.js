/**
 * Reusable CSV export and date-range filtering utilities for Super Admin reporting.
 * Strictly client-side formatting; never fabricates data or exports sensitive auth fields.
 */

const SENSITIVE_KEYS = new Set(["password", "passwordhash", "token", "jwt", "secret", "pincode"]);

export function toLocalYmd(dateInput) {
  if (!dateInput) return "";
  if (typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function resolveDateRangeBounds(preset, customStart = "", customEnd = "") {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const fmt = (d) => toLocalYmd(d);

  switch (preset) {
    case "today": {
      const ymd = fmt(today);
      return { startDate: ymd, endDate: ymd, error: "" };
    }
    case "yesterday": {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      const ymd = fmt(y);
      return { startDate: ymd, endDate: ymd, error: "" };
    }
    case "last7": {
      const s = new Date(today);
      s.setDate(s.getDate() - 6);
      return { startDate: fmt(s), endDate: fmt(today), error: "" };
    }
    case "last30": {
      const s = new Date(today);
      s.setDate(s.getDate() - 29);
      return { startDate: fmt(s), endDate: fmt(today), error: "" };
    }
    case "thisMonth": {
      const s = new Date(today.getFullYear(), today.getMonth(), 1);
      return { startDate: fmt(s), endDate: fmt(today), error: "" };
    }
    case "previousMonth": {
      const s = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const e = new Date(today.getFullYear(), today.getMonth(), 0);
      return { startDate: fmt(s), endDate: fmt(e), error: "" };
    }
    case "custom": {
      if (customStart && customEnd && customEnd < customStart) {
        return { startDate: customStart, endDate: customEnd, error: "End date cannot be earlier than start date." };
      }
      return { startDate: customStart || "", endDate: customEnd || "", error: "" };
    }
    case "all":
    default:
      return { startDate: "", endDate: "", error: "" };
  }
}

export function filterRowsByDateRange(rows, getDateValue, { preset = "all", startDate = "", endDate = "" } = {}) {
  const bounds = resolveDateRangeBounds(preset, startDate, endDate);
  if (bounds.error || (!bounds.startDate && !bounds.endDate)) {
    return { rows: Array.isArray(rows) ? rows : [], bounds };
  }
  const filtered = (Array.isArray(rows) ? rows : []).filter((row) => {
    const raw = getDateValue(row);
    const ymd = toLocalYmd(raw);
    if (!ymd) return false;
    if (bounds.startDate && ymd < bounds.startDate) return false;
    if (bounds.endDate && ymd > bounds.endDate) return false;
    return true;
  });
  return { rows: filtered, bounds };
}

export function sanitizeCsvCell(rawValue) {
  if (rawValue === null || rawValue === undefined) return "";
  let str = String(rawValue);
  // Prevent spreadsheet formula injection (=, +, -, @, tab, carriage return)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(columns, rows) {
  const safeCols = (columns || []).filter((c) => !SENSITIVE_KEYS.has(String(c.key || "").toLowerCase()));
  const header = safeCols.map((c) => sanitizeCsvCell(c.label)).join(",");
  const lines = (rows || []).map((row) =>
    safeCols
      .map((col) => {
        const val = typeof col.getValue === "function" ? col.getValue(row) : row?.[col.key];
        return sanitizeCsvCell(val);
      })
      .join(",")
  );
  return `\uFEFF${[header, ...lines].join("\r\n")}`;
}

export function downloadCsv({ filename, columns, rows }) {
  const csv = buildCsvContent(columns, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename || `pirnav-report-${toLocalYmd(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
