import { hapticTap } from "../../lib/haptics";
import "./cards.css";

/**
 * Unopened Pack Queue Pill for the Arcade Header.
 * Hidden automatically when packCount === 0 or cards feature is disabled.
 */
export function PackQueuePill({ count = 0, onClick }) {
  if (!count || count <= 0) return null;

  return (
    <button
      type="button"
      className="cards-queue-pill"
      onClick={() => {
        hapticTap(8);
        onClick?.();
      }}
      title={`You have ${count} unopened AFL Player Card ${count === 1 ? "pack" : "packs"} waiting`}
      aria-label={`Open pack queue (${count} unopened ${count === 1 ? "pack" : "packs"})`}
    >
      <span aria-hidden="true">🃏</span>
      <span className="cards-queue-pill-lbl">Packs</span>
      <span className="cards-queue-pill-badge">{count}</span>
    </button>
  );
}
