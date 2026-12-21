import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MAX_FREEZES, lastNDays } from "../../lib/arcadeStreak";
import { hapticTap } from "../../lib/haptics";

export function ArcadeStreakChip({ info, todayKey }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!info) return null;
  const {
    streak,
    best,
    freezes,
    atRisk,
    playedToday,
    playedDays,
    frozenDays,
    fullDays,
  } = info;
  const days = lastNDays(todayKey, 14);

  return (
    <>
      <button
        type="button"
        className={`arc-streak-chip${streak > 0 ? " is-live" : ""}${atRisk ? " is-risk" : ""}`}
        onClick={() => {
          hapticTap(6);
          setOpen(true);
        }}
        title={
          atRisk
            ? "Play any game today to keep your streak!"
            : `${streak}-day streak`
        }
        aria-label={`Daily streak: ${streak} days`}
      >
        <span aria-hidden="true">🔥</span>
        <strong>{streak}</strong>
      </button>
      {open &&
        createPortal(
          <div
            className="bd arc-streak-bd"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              className="mod arc-streak-mod"
              role="dialog"
              aria-modal="true"
              aria-label="Daily streak"
            >
              <div className="arc-streak-top">
                <button
                  type="button"
                  className="arc-streak-x"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                >
                  &times;
                </button>
              </div>
              <div className="arc-streak-big">🔥 {streak}</div>
              <div className="arc-streak-sub">
                {streak === 1 ? "day streak" : "day streak"} ·{" "}
                {playedToday
                  ? "locked in for today ✅"
                  : atRisk
                    ? "play any game today to keep it alive!"
                    : "play any game to start one"}
              </div>
              <div className="arc-streak-stats">
                <div>
                  <strong>{best}</strong>
                  <span>Best</span>
                </div>
                <div>
                  <strong>
                    {freezes}/{MAX_FREEZES}
                  </strong>
                  <span>❄️ Freezes</span>
                </div>
              </div>
              <div className="arc-streak-cal" aria-label="Last 14 days">
                {days.map((d) => {
                  const cls = fullDays.has(d)
                    ? "is-full"
                    : playedDays.has(d)
                      ? "is-played"
                      : frozenDays.has(d)
                        ? "is-frozen"
                        : d === todayKey
                          ? "is-today"
                          : "";
                  return (
                    <span key={d} className={`arc-streak-day ${cls}`} title={d}>
                      {frozenDays.has(d) ? "❄" : Number(d.slice(8))}
                    </span>
                  );
                })}
              </div>
              <p className="sub" style={{ fontSize: 12, margin: "10px 0 0" }}>
                Any one game keeps your streak going. Finish all of a day&apos;s
                games to earn a ❄️ freeze (max {MAX_FREEZES}) that automatically
                covers a missed day.
              </p>
              <button
                type="button"
                className="btn btn-p arc-streak-done"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
