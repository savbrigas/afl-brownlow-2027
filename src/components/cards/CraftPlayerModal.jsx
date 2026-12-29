import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  CRAFT_TOKEN_COSTS,
  RARITY_META,
  craftPlayerCard,
  formatCommunityOwnership,
  getClubSwatch,
} from "../../lib/cardsService";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import { PlayerCardTile } from "./PlayerCardTile";

/**
 * Phase 2 — Direct Missing-Player Crafting confirmation modal (POST /api/cards/craft).
 * Finalised costs: Common 75 | Uncommon 180 | Rare 450 | Epic 1,100 | Legendary 2,400.
 */
export function CraftPlayerModal({
  playerId,
  card,
  draftTokens = 0,
  communityOwnership = null,
  onCrafted,
  onClose,
}) {
  const [crafting, setCrafting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !crafting) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [crafting, onClose]);

  if (!card) return null;

  const rarity = RARITY_META[card.rarity] || RARITY_META.common;
  const sw = getClubSwatch(card.club);
  const cost = CRAFT_TOKEN_COSTS[card.rarity] || 75;
  const canAfford = draftTokens >= cost;
  const ownership = formatCommunityOwnership(communityOwnership, card.id, false);
  const deficit = Math.max(0, cost - draftTokens);

  const handleCraft = async () => {
    if (crafting || !canAfford) return;
    setCrafting(true);
    setError("");
    hapticTap(12);
    try {
      const res = await craftPlayerCard(playerId, card.id);
      fireConfetti();
      await onCrafted?.(res);
      onClose?.();
    } catch (err) {
      setError(err?.message || "Failed to craft player card.");
    } finally {
      setCrafting(false);
    }
  };

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      style={{ zIndex: 1200 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !crafting) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet"
        style={{ width: "min(440px, 94vw)" }}
        role="dialog"
        aria-modal="true"
        aria-label={`Craft ${card.name}`}
      >
        <div className="mod-head">
          <div>
            <div className="arc-kicker">DIRECT CRAFTING</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 900 }}>
              Craft {card.name}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            disabled={crafting}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div style={{ maxWidth: 210, margin: "8px auto 14px" }}>
          <PlayerCardTile
            card={card}
            owned
            variant="base"
            totalPulled={1}
          />
        </div>

        <div className="loyalty-list" style={{ marginTop: 0 }}>
          <div className="loyalty-row">
            <span>Club &amp; Position</span>
            <strong>
              {sw.name} ({card.club}) · {card.pos || "AFL"}
            </strong>
          </div>
          <div className="loyalty-row">
            <span>Rarity &amp; Rating</span>
            <strong>
              {rarity.label} · {card.ovr} OVR
            </strong>
          </div>
          <div className="loyalty-row">
            <span>Community</span>
            <strong>👥 {ownership.label}</strong>
          </div>
          <div className="loyalty-row">
            <span>Craft Cost</span>
            <strong>{cost.toLocaleString()}🪙 Draft Tokens</strong>
          </div>
          <div className="loyalty-row">
            <span>Your Balance</span>
            <strong style={{ color: canAfford ? "#16a34a" : "#dc2626" }}>
              {draftTokens.toLocaleString()}🪙
              {!canAfford ? ` (need ${deficit.toLocaleString()} more)` : ""}
            </strong>
          </div>
        </div>

        <p className="sub" style={{ fontSize: 11.5, margin: "0 0 12px" }}>
          Adds {card.name} directly to your 2027 Binder as a Base card.
        </p>

        {error && (
          <div className="err" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            className="btn"
            onClick={onClose}
            disabled={crafting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-p"
            disabled={!canAfford || crafting}
            onClick={handleCraft}
          >
            {crafting
              ? "Crafting..."
              : canAfford
                ? `🔨 Craft for ${cost.toLocaleString()}🪙`
                : `Need ${deficit.toLocaleString()} more 🪙`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
