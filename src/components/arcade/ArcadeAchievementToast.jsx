import { createPortal } from "react-dom";
import { hapticTap } from "../../lib/haptics";

export function ArcadeAchievementToast({
  banner,
  onOpenTrophies,
  onDismiss,
}) {
  if (!banner) return null;

  const { unlockedBadges = [], leveledUp = false, nextTier = null } = banner;
  const primary = unlockedBadges[0] || null;
  const extraCount = Math.max(0, unlockedBadges.length - 1);

  if (!primary && !leveledUp) return null;

  return createPortal(
    <div className="arc-trophy-toast-wrap" role="status" aria-live="polite">
      <div
        className={`arc-trophy-toast ${
          primary ? `tier-${primary.tier}` : "is-levelup"
        }`}
      >
        <button
          type="button"
          className="arc-trophy-toast-main"
          onClick={() => {
            hapticTap(6);
            onDismiss?.();
            onOpenTrophies?.();
          }}
        >
          <span className="arc-trophy-toast-ico" aria-hidden="true">
            {primary ? primary.icon : nextTier?.current?.icon || "⬆️"}
          </span>
          <div className="arc-trophy-toast-txt">
            <span className="arc-trophy-toast-kicker">
              {primary
                ? `🎖️ ACHIEVEMENT UNLOCKED${
                    extraCount > 0 ? ` (+${extraCount} MORE)` : ""
                  }`
                : "🎉 LEVEL UP!"}
            </span>
            <strong className="arc-trophy-toast-title">
              {primary
                ? `${primary.name} · ${primary.tierLabel}`
                : `Reached Level ${nextTier?.level} (${nextTier?.current?.name})`}
            </strong>
          </div>
          {primary && primary.xpEarned > 0 && (
            <span className="arc-xp-reward-tag">+{primary.xpEarned} XP</span>
          )}
        </button>
        <button
          type="button"
          className="arc-trophy-toast-x"
          onClick={() => {
            hapticTap(4);
            onDismiss?.();
          }}
          aria-label="Dismiss notification"
        >
          &times;
        </button>
      </div>
    </div>,
    document.body
  );
}
