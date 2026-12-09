import { formatRelativeTime } from "../lib/activityLog";
import { hapticTap } from "../lib/haptics";

function iconForType(type) {
  if (type === "vote") return "✅";
  if (type === "stats") return "📊";
  if (type === "backup") return "🛡️";
  if (type === "flag") return "⚠️";
  if (type === "injury") return "🤕";
  if (type === "afl") return "🏈";
  return "🔔";
}

export function ActivityDrawer({
  items = [],
  onOpenPlayer,
  onJumpRound,
  onClose,
}) {
  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="mod mod-mob-sheet act-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Crew Activity Feed"
      >
        <div className="sheet-handle mob-only-handle" aria-hidden="true" />
        <div className="mod-head">
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              &#128276; Crew Activity Feed
            </h2>
            <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
              Latest confirmations, match stats syncs, backups &amp; player flags
            </div>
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
            <div className="sub" style={{ textAlign: "center", padding: "24px 8px" }}>
              No recent activity yet. Confirm votes, sync match stats, or tag a
              player to see live crew updates here.
            </div>
          ) : (
            items.map((ev) => {
              const clickable =
                ev.target?.kind === "player" || ev.target?.kind === "round";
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
                  className={`act-row ${clickable ? "is-click" : ""}`}
                  onClick={handleClick}
                  disabled={!clickable}
                >
                  <span className="act-ico" aria-hidden="true">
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
