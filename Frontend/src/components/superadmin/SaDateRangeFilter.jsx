import React from "react";
import { resolveDateRangeBounds } from "../../utils/superAdminExport";

export const DATE_PRESETS = [
  { value: "all", label: "All Dates" },
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7", label: "Last 7 Days" },
  { value: "last30", label: "Last 30 Days" },
  { value: "thisMonth", label: "This Month" },
  { value: "previousMonth", label: "Previous Month" },
  { value: "custom", label: "Custom Range" },
];

export default function SaDateRangeFilter({
  preset = "all",
  startDate = "",
  endDate = "",
  onChange,
  scopeLabel = "Client-side filter",
  ariaLabel = "Filter by date range",
}) {
  const bounds = resolveDateRangeBounds(preset, startDate, endDate);

  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <select
        className="sa-select"
        value={preset}
        aria-label={ariaLabel}
        onChange={(e) => {
          const nextPreset = e.target.value;
          const nextBounds = resolveDateRangeBounds(nextPreset, startDate, endDate);
          onChange?.({
            preset: nextPreset,
            startDate: nextBounds.startDate,
            endDate: nextBounds.endDate,
            error: nextBounds.error,
          });
        }}
      >
        {DATE_PRESETS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>

      {preset === "custom" && (
        <>
          <input
            type="date"
            className="sa-input"
            style={{ width: 145 }}
            value={startDate}
            aria-label="Start date"
            onChange={(e) => {
              const nextStart = e.target.value;
              const nextBounds = resolveDateRangeBounds("custom", nextStart, endDate);
              onChange?.({
                preset: "custom",
                startDate: nextStart,
                endDate,
                error: nextBounds.error,
              });
            }}
          />
          <span style={{ fontSize: 12, color: "#94a3b8" }}>to</span>
          <input
            type="date"
            className="sa-input"
            style={{ width: 145 }}
            value={endDate}
            aria-label="End date"
            onChange={(e) => {
              const nextEnd = e.target.value;
              const nextBounds = resolveDateRangeBounds("custom", startDate, nextEnd);
              onChange?.({
                preset: "custom",
                startDate,
                endDate: nextEnd,
                error: nextBounds.error,
              });
            }}
          />
        </>
      )}

      <span style={{ fontSize: 11.5, color: "#94a3b8" }}>{scopeLabel}</span>
      {bounds.error && (
        <span role="alert" style={{ fontSize: 12, color: "#fca5a5" }}>
          {bounds.error}
        </span>
      )}
    </div>
  );
}
