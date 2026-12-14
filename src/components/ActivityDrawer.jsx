import { useEffect } from "react";
import { formatRelativeTime } from "../lib/activityLog";
import { hapticTap } from "../lib/haptics";
import { useSheetDragDismiss } from "../lib/useSheetDragDismiss";

function iconForType(type) {
  if (type === "vote") return "✅";
  if (type === "stats") return "📊";
  if (type === "backup") return "🛡️";
  if (type === "flag") return "⚠️";
  if (type === "injury") return "🤕";
  if (type === "afl") return "🏈";
  return "🔔";
}

function toneForType(type) {
  if (type === "vote") return "tone-ok";
  if (type === "stats" || type === "afl") return "tone-info";
  if (type === "flag" || type === "injury") return "tone-warn";
  return "tone-gold";
}

export function ActivityDrawer({
  items = [],
  onOpenPlayer,
  onJumpRound,
  onClose,
}) {
  const sheetRef = useSheetDragDismiss(onClose);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="bd bd-mob-sheet act-popover-bd"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="mod mod-mob-sheet act-drawer act-popover"
        role="dialog"
        aria-modal="true"
        aria-label="Crew Activity Feed"
      >
        <div className="sheet-handle mob-only-handle" aria-hidden="true" />
        <div className="mod-head act-pop-head">
          <div>
            <div className="bc-kicker" style={{ marginBottom: 2 }}>
              LIVE CREW PULSE
            </div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
              Recent Activity
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close activity feed"
          >
            &times;
          </button>
        </div>

        <div className="act-list">
          {items.length === 0 ? (
            <div
              className="sub"
              style={{ textAlign: "center", padding: "24px 8px" }}
            >
              No recent activity yet. Confirm votes, sync match stats, or tag a
              player to see live crew updates here.
            </div>
          ) : (
            items.map((ev, idx) => {
              const clickable =
                ev.target?.kind === "player" || ev.target?.kind === "round";
              const tone = toneForType(ev.type);
              const handleClick = () => {
                if (!clickable) return;
                hapticTap(6);
                if (ev.target.kind === "player" && onOpenPlayer) {
                  onClose();
                  onOpenPlayer(ev.target.player);
                } else if (ev.target.kind === "round" && onJumpRound) {
                  onClose();
                  onJumpRound(ev.target.round);
                }
              };
              return (
                <button
                  key={ev.id}
                  type="button"
                  className={`act-row ${tone} ${
                    idx < 3 ? "is-recent" : ""
                  } ${clickable ? "is-click" : ""}`}
                  onClick={handleClick}
                  disabled={!clickable}
                >
                  <span className={`act-ico ${tone}`} aria-hidden="true">
                    {iconForType(ev.type)}
                  </span>
                  <div className="act-body">
                    <div className="act-title">{ev.title}</div>
                    {ev.detail && <div className="act-detail">{ev.detail}</div>}
                  </div>
                  <span className="act-time">{formatRelativeTime(ev.ts)}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
