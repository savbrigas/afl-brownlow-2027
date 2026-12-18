import { useEffect, useState } from "react";

function getSecondsToMelbourneMidnight() {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Australia/Melbourne",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const map = {};
    parts.forEach((p) => {
      map[p.type] = Number(p.value) || 0;
    });
    const h = map.hour === 24 ? 0 : map.hour;
    const elapsed = h * 3600 + map.minute * 60 + map.second;
    return Math.max(0, 86400 - elapsed);
  } catch {
    const now = new Date();
    const elapsed =
      now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
    return Math.max(0, 86400 - elapsed);
  }
}

function formatHms(totalSec) {
  const s = Math.max(0, totalSec);
  const hh = String(Math.floor(s / 3600)).padStart(2, "0");
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

export function MidnightCountdown({ prefix = "Next puzzles in", compact = false }) {
  const [secs, setSecs] = useState(() => getSecondsToMelbourneMidnight());

  useEffect(() => {
    const id = window.setInterval(() => {
      setSecs(getSecondsToMelbourneMidnight());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <span className={`nyt-countdown ${compact ? "is-compact" : ""}`}>
      {prefix ? <span className="nyt-cd-lbl">{prefix} </span> : null}
      <strong className="nyt-cd-time">{formatHms(secs)}</strong>
    </span>
  );
}

export function DailyProgressRing({ done = 0, total = 12, size = 48 }) {
  const stroke = size <= 40 ? 3.5 : 4;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const pct = total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  const offset = circ * (1 - pct);
  const allDone = total > 0 && done >= total;

  return (
    <div
      className={`nyt-ring-wrap ${allDone ? "is-complete" : ""} ${
        size <= 40 ? "is-sm" : ""
      }`}
      style={{ width: size, height: size }}
      title={`${done} of ${total} daily games completed`}
      aria-label={`${done} of ${total} daily games completed`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          className="nyt-ring-bg"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
        />
        <circle
          className="nyt-ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={circ}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <span className="nyt-ring-txt">
        <strong>{done}</strong>
        <small>/{total}</small>
      </span>
    </div>
  );
}
