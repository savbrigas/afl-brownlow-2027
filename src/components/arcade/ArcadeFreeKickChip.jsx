import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ARCADE_GAMES } from "../../lib/arcadeEngine";
import { hapticTap } from "../../lib/haptics";

export function ArcadeFreeKickChip({
  available = true,
  usedGameId = "",
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const usedGame = usedGameId
    ? ARCADE_GAMES.find((g) => g.id === usedGameId)
    : null;

  return (
    <>
      <button
        type="button"
        className={`arc-fk-pill ${available ? "is-ready" : "is-used"}`}
        onClick={() => {
          hapticTap(6);
          setOpen(true);
        }}
        title={
          available
            ? "1× Daily Free Kick available (last-chance saver)"
            : "Daily Free Kick used today (resets at midnight)"
        }
        aria-label={
          available
            ? "1 Daily Free Kick available"
            : "0 Daily Free Kicks left today"
        }
      >
        <span aria-hidden="true">{available ? "❤️" : "🤍"}</span>
        <span>{available ? "1" : "0"}</span>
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
              aria-label="Daily Free Kick"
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
              <div className="arc-streak-big">
                {available ? "❤️ 1 / 1" : "🤍 0 / 1"}
              </div>
              <div className="arc-streak-sub">
                {available
                  ? "Daily Free Kick ready for today ✅"
                  : usedGame
                    ? `Used on ${usedGame.icon} ${usedGame.name} · resets at midnight`
                    : "Used today · resets at Melbourne midnight"}
              </div>

              <div className="arc-upd-list" style={{ marginTop: 12, textAlign: "left" }}>
                <div className="arc-upd-item">
                  <span className="arc-upd-ico" aria-hidden="true">
                    🛡️
                  </span>
                  <div className="arc-upd-txt">
                    <strong>Last-Chance Saver</strong>
                    <span>
                      Triggers automatically if you&apos;re about to run out of
                      guesses, miss your final clue, or bust on Club #5 in Stat
                      Target.
                    </span>
                  </div>
                </div>
                <div className="arc-upd-item">
                  <span className="arc-upd-ico" aria-hidden="true">
                    🎯
                  </span>
                  <div className="arc-upd-txt">
                    <strong>1× Per Melbourne Day</strong>
                    <span>
                      Spend it on any daily game for +1 bonus try or an undo —
                      or decline to save it for another game today.
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-p arc-streak-done"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
