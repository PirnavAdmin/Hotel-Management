export const RESTAURANT_TIME_ZONE = "Asia/Kolkata";

const TIME_ONLY_PATTERN = /^\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?$/i;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}(?:$|[T\s])/;
const TIME_ZONE_SUFFIX_PATTERN = /(?:Z|[+-]\d{2}:?\d{2})$/i;

export function parseUtcTimestamp(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    const milliseconds = Math.abs(value) < 1e12 ? value * 1000 : value;
    const date = new Date(milliseconds);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const raw = String(value ?? "").trim();
  if (!raw || TIME_ONLY_PATTERN.test(raw) || !ISO_DATE_PATTERN.test(raw)) return null;

  let iso = raw.replace(/^(\d{4}-\d{2}-\d{2})\s+/, "$1T");
  if (!TIME_ZONE_SUFFIX_PATTERN.test(iso)) iso += "Z";

  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function toUtcIsoString(value) {
  return parseUtcTimestamp(value)?.toISOString() ?? null;
}

export function getUtcTimestampMilliseconds(value) {
  return parseUtcTimestamp(value)?.getTime() ?? 0;
}

function formatTimeOnlyValue(value) {
  const raw = String(value ?? "").trim();
  return TIME_ONLY_PATTERN.test(raw) ? raw.toUpperCase() : "";
}

export function formatTimeIST(value) {
  const timeOnly = formatTimeOnlyValue(value);
  if (timeOnly) return timeOnly;

  const date = parseUtcTimestamp(value);
  if (!date) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: RESTAURANT_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

export function formatDateIST(value) {
  const date = parseUtcTimestamp(value);
  if (!date) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: RESTAURANT_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function formatDateTimeIST(value) {
  const timeOnly = formatTimeOnlyValue(value);
  if (timeOnly) return timeOnly;

  const date = parseUtcTimestamp(value);
  if (!date) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: RESTAURANT_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}
