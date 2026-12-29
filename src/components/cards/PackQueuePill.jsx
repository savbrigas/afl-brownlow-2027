import { hapticTap } from "../../lib/haptics";
import "./cards.css";

/**
 * Clickable Foil Packet Header Button for "My Collection".
 * Always visible in the top header when the feature is enabled, replacing the old
 * coin/pack pill with a physical foil packet icon + unopened pack count badge.
 */
export function PackQueuePill({ count = 0, active = false, onClick }) {
  const hasPacks = Number(count) > 0;

  return (
    <button
      type="button"
      className={`collection-packet-btn ${active ? "is-active" : ""} ${
        hasPacks ? "has-packs" : ""
      }`}
      onClick={() => {
        hapticTap(8);
        onClick?.();
      }}
      title={
        hasPacks
          ? `My Collection · ${count} unopened ${count === 1 ? "pack" : "packs"} ready`
          : "Open My Collection"
      }
      aria-label={
        hasPacks
          ? `Open My Collection (${count} unopened ${count === 1 ? "pack" : "packs"})`
          : "Open My Collection"
      }
      aria-current={active ? "page" : undefined}
    >
      <span className="collection-packet-icon" aria-hidden="true">
        <span className="collection-packet-crimp is-top" />
        <span className="collection-packet-foil">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none">
            <path
              d="M12 2.5 19.5 6v5.5c0 4.6-3.1 8.5-7.5 10-4.4-1.5-7.5-5.4-7.5-10V6L12 2.5Z"
              fill="url(#pktShieldGrad)"
              stroke="rgba(255,255,255,0.85)"
              strokeWidth="1.4"
            />
            <defs>
              <linearGradient id="pktShieldGrad" x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
                <stop stopColor="#fde68a" />
                <stop offset="1" stopColor="#d97706" />
              </linearGradient>
            </defs>
          </svg>
        </span>
        <span className="collection-packet-crimp is-bottom" />
        {hasPacks && (
          <span className="collection-packet-badge">{count}</span>
        )}
      </span>
      <span className="collection-packet-label">My Collection</span>
    </button>
  );
}
