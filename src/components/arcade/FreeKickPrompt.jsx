import { hapticTap } from "../../lib/haptics";

/**
 * Option B ("Last-Chance Saver") Daily Free Kick prompt.
 * Rendered inline inside a game ONLY when the player is about to lose / bust /
 * run out of guesses and still has today's 1× Daily Free Kick available.
 */
export function FreeKickPrompt({
  title = "Out of guesses!",
  description = "Use today's 1× Daily Free Kick for a bonus try?",
  acceptLabel = "❤️ Use Free Kick",
  declineLabel = "Accept Result",
  onAccept,
  onDecline,
}) {
  return (
    <div
      className="arc-fk-banner"
      role="alertdialog"
      aria-label="Daily Free Kick saver"
    >
      <div className="arc-fk-banner-left">
        <span className="arc-fk-heart" aria-hidden="true">
          ❤️
        </span>
        <div>
          <strong className="arc-fk-title">{title}</strong>
          <div className="arc-fk-desc">{description}</div>
        </div>
      </div>
      <div className="arc-fk-actions">
        <button
          type="button"
          className="btn btn-sm arc-fk-use-btn"
          onClick={() => {
            hapticTap(12);
            onAccept?.();
          }}
        >
          {acceptLabel}
        </button>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            hapticTap(5);
            onDecline?.();
          }}
        >
          {declineLabel}
        </button>
      </div>
    </div>
  );
}
