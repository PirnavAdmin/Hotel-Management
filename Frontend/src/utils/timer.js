// Utilities for Live Restaurant Clocks & Dining Elapsed Timers

const parseComponents = (str) => {
  const match = String(str).match(/(?:^|\s)(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return null;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const seconds = match[3] ? parseInt(match[3], 10) : 0;
  const meridian = match[4];
  if (meridian) {
    if (meridian.toUpperCase() === 'PM' && hours < 12) hours += 12;
    if (meridian.toUpperCase() === 'AM' && hours === 12) hours = 0;
  }
  return { hours, minutes, seconds };
};

const parseTimestampToMs = (val) => {
  if (val == null || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val > 1e12 ? val : val * 1000;
  }
  const raw = String(val).trim();
  if (!raw) return null;

  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    if (Number.isFinite(num) && num > 1e9) {
      return num > 1e12 ? num : num * 1000;
    }
  }

  const isIso = /^\d{4}-\d{2}-\d{2}/.test(raw);
  if (isIso) {
    let isoStr = raw;
    if (!isoStr.includes('T') && /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}/.test(isoStr)) {
      isoStr = isoStr.replace(/\s+/, 'T');
    }
    if (!isoStr.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(isoStr)) {
      isoStr += 'Z';
    }
    const d = new Date(isoStr);
    if (!Number.isNaN(d.getTime())) {
      return d.getTime();
    }
  }

  const comps = parseComponents(raw);
  if (comps) {
    const d = new Date();
    d.setHours(comps.hours, comps.minutes, comps.seconds, 0);
    return d.getTime();
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
};

export function parseTimeToSeconds(timeStr, endTimeStr = null) {
  if (!timeStr) return 0;
  try {
    const startMs = parseTimestampToMs(timeStr);
    if (startMs == null) return 0;

    let endMs = Date.now();
    if (endTimeStr) {
      const parsedEnd = parseTimestampToMs(endTimeStr);
      if (parsedEnd != null) {
        endMs = parsedEnd;
      }
    }

    let diffSec = Math.floor((endMs - startMs) / 1000);
    // Only apply midnight wrap adjustment when both sides are time-of-day strings without calendar dates
    if (
      diffSec < 0 &&
      !/^\d{4}-\d{2}-\d{2}/.test(String(timeStr).trim()) &&
      (!endTimeStr || !/^\d{4}-\d{2}-\d{2}/.test(String(endTimeStr).trim()))
    ) {
      diffSec += 24 * 3600;
    }
    return Math.max(0, diffSec);
  } catch {
    return 0;
  }
}

export function formatElapsedTimer(totalSeconds) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  
  const pad = (n) => n.toString().padStart(2, '0');
  
  if (hours > 0) {
    return `${hours}h ${pad(minutes)}m ${pad(seconds)}s`;
  }
  return `${pad(minutes)}m ${pad(seconds)}s`;
}

export function getTimerUrgencyColor(totalSeconds) {
  if (totalSeconds >= 3600) {
    return {
      text: '#ef4444',
      bg: 'rgba(239, 68, 68, 0.14)',
      border: 'rgba(239, 68, 68, 0.35)',
      dot: '#ef4444',
      label: 'Long Dining'
    };
  }
  if (totalSeconds >= 1800) {
    return {
      text: 'var(--accent-amber)',
      bg: 'color-mix(in srgb, var(--accent-amber) 14%, transparent)',
      border: 'color-mix(in srgb, var(--accent-amber) 35%, transparent)',
      dot: 'var(--accent-amber)',
      label: 'Serving'
    };
  }
  return {
    text: '#10b981',
    bg: 'rgba(16, 185, 129, 0.14)',
    border: 'rgba(16, 185, 129, 0.35)',
    dot: '#10b981',
    label: 'Normal'
  };
}

export function formatDisplayTime(raw) {
  if (!raw) return "--:--";
  const str = String(raw).trim();
  if (["in queue", "started", "done", "ready", "pending", "waiting", "active", "cooked"].includes(str.toLowerCase())) {
    return str;
  }
  if (/^\d{1,2}:\d{2}\s*(?:AM|PM)$/i.test(str)) {
    return str.toUpperCase();
  }
  if (/^\d{1,2}:\d{2}:\d{2}\s*(?:AM|PM)$/i.test(str)) {
    const parts = str.split(' ');
    const timeParts = parts[0].split(':');
    return (timeParts[0] + ':' + timeParts[1] + (parts[1] ? ' ' + parts[1] : '')).toUpperCase();
  }
  let isoStr = str;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/i.test(isoStr)) {
    if (!isoStr.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(isoStr)) {
      isoStr += 'Z';
    }
  }
  const d = new Date(isoStr);
  if (!Number.isNaN(d.getTime())) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
  }
  return str.replace(/T/g, ' ').replace(/\.\d+.*$/g, '').trim();
}
