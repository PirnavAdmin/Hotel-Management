import React, { memo, useEffect, useState } from "react";
import { Calendar, Clock } from "lucide-react";
import { RESTAURANT_TIME_ZONE } from "../utils/dateTime";

/**
 * Isolated 1-second live clock so parent headers, dashboards, and large views
 * do not re-render every second.
 */
export const LiveClock = memo(function LiveClock({
  variant = "pos",
  showYear = true,
  locale = "en-IN",
}) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  if (variant === "admin") {
    const formattedDate = now.toLocaleDateString("en-GB", {
      timeZone: RESTAURANT_TIME_ZONE,
      weekday: "short",
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    const formattedTime = now.toLocaleTimeString("en-IN", {
      timeZone: RESTAURANT_TIME_ZONE,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });
    return (
      <>
        <Calendar size={14} color="var(--accent-amber)" style={{ flexShrink: 0 }} />
        <span style={{ color: "var(--text-main)", fontWeight: 700 }}>
          {formattedDate}
        </span>
        <span style={{ color: "var(--text-dim)", margin: "0 2px" }}>|</span>
        <span style={{ color: "var(--accent-amber-light)", fontWeight: 800 }}>
          {formattedTime}
        </span>
      </>
    );
  }

  return (
    <>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.35rem",
          color: "var(--text-main)",
        }}
      >
        <Calendar size={14} color="var(--accent-amber)" />
        <span>
          {now.toLocaleDateString(locale, {
            timeZone: RESTAURANT_TIME_ZONE,
            weekday: "short",
            day: "2-digit",
            month: "short",
            ...(showYear ? { year: "numeric" } : {}),
          })}
        </span>
      </div>
      <span style={{ color: "var(--border-subtle)", opacity: 0.6 }}>•</span>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.35rem",
          color: "var(--accent-amber-light)",
        }}
      >
        <Clock
          size={14}
          color="var(--accent-amber)"
          className="pulse-indicator"
        />
        <span>
          {now.toLocaleTimeString(locale, {
            timeZone: RESTAURANT_TIME_ZONE,
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })}
        </span>
      </div>
    </>
  );
});
