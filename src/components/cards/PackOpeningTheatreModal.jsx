import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  PACK_SIZE_META,
  PACK_TIER_META,
  RARITY_META,
  getClubSwatch,
  getPackGuaranteeText,
  openQueuedPack,
} from "../../lib/cardsService";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import { PlayerCardTile } from "./PlayerCardTile";
import "./cards.css";

/**
 * Phase 1 — Pack Queue & Pack-Opening Theatre.
 * Supports Small (3), Large (6), and Jumbo (10) packs across Standard, Club, Gold, and Elite.
 * Players can click-to-flip individual cards or click "Reveal All", then view pack summary.
 */
export function PackOpeningTheatreModal({
  playerId,
  summary,
  onPackOpened,
  onOpenBinder,
  onClose,
}) {
  const [openingPackId, setOpeningPackId] = useState("");
  const [error, setError] = useState("");
  const [activeReveal, setActiveReveal] = useState(null);
  const [flippedSet, setFlippedSet] = useState(() => new Set());

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !openingPackId) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openingPackId, onClose]);

  const unopenedPacks = summary?.unopenedPacks || [];

  const handleRipPack = async (pack) => {
    if (openingPackId) return;
    setOpeningPackId(pack.packId);
    setError("");
    hapticTap(12);
    try {
      const data = await openQueuedPack(playerId, pack.packId, {
        clubId: pack.clubId || "",
      });
      setActiveReveal(data);
      setFlippedSet(new Set());
      onPackOpened?.(data);
    } catch (err) {
      setError(err?.message || "Failed to open pack. Please refresh and retry.");
    } finally {
      setOpeningPackId("");
    }
  };

  const handleFlipCard = (slotIdx, card) => {
    if (flippedSet.has(slotIdx)) return;
    hapticTap(card.rarity === "legendary" || card.rarity === "epic" ? 16 : 6);
    if (card.rarity === "legendary" || card.rarity === "epic") {
      fireConfetti();
    }
    setFlippedSet((prev) => {
      const next = new Set(prev);
      next.add(slotIdx);
      return next;
    });
  };

  const handleRevealAll = () => {
    if (!activeReveal?.cards?.length) return;
    hapticTap(12);
    const hasHit = activeReveal.cards.some(
      (c) => c.rarity === "legendary" || c.rarity === "epic"
    );
    if (hasHit) fireConfetti();
    setFlippedSet(new Set(activeReveal.cards.map((_, i) => i)));
  };

  const allRevealed =
    activeReveal &&
    activeReveal.cards.length > 0 &&
    flippedSet.size >= activeReveal.cards.length;

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget && !openingPackId) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet cards-modal-wide"
        role="dialog"
        aria-modal="true"
        aria-label="Pack Opening Theatre"
      >
        <div className="cards-modal-head">
          <div>
            <div className="arc-kicker">2027 AFL PLAYER CARDS</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>
              {activeReveal ? "Pack Reveal Theatre" : "Unopened Pack Queue"}
            </h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {onOpenBinder && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  hapticTap(6);
                  onOpenBinder();
                }}
              >
                📖 18-Club Binder
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              disabled={Boolean(openingPackId)}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        </div>

        <div className="cards-modal-body">
          <div className="cards-stats-strip">
            <span className="cards-stat-chip">
              🃏 Queued Packs: <strong>{unopenedPacks.length}</strong>
            </span>
            <span className="cards-stat-chip">
              🪙 Draft Tokens: <strong>{summary?.draftTokens ?? 0}</strong>
            </span>
            <span className="cards-stat-chip">
              ⚡ Epic Pity:{" "}
              <strong>{summary?.pity?.cardsSinceEpic ?? 0}/25</strong>
            </span>
            <span className="cards-stat-chip">
              👑 Leg Pity:{" "}
              <strong>{summary?.pity?.cardsSinceLegendary ?? 0}/85</strong>
            </span>
          </div>

          {error && (
            <div className="err" style={{ marginBottom: 12 }}>
              {error}
            </div>
          )}

          {activeReveal ? (
            <div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <div>
                  <strong style={{ fontSize: 15 }}>
                    {(PACK_TIER_META[activeReveal.openedPack?.tier] || PACK_TIER_META.standard).icon}{" "}
                    {(PACK_SIZE_META[activeReveal.openedPack?.size] || PACK_SIZE_META.small).label}{" "}
                    {(PACK_TIER_META[activeReveal.openedPack?.tier] || PACK_TIER_META.standard).label}
                    {activeReveal.openedPack?.clubId
                      ? ` (${getClubSwatch(activeReveal.openedPack.clubId).name})`
                      : ""}
                  </strong>
                  <div className="sub" style={{ fontSize: 12 }}>
                    {allRevealed
                      ? "All cards revealed!"
                      : `Tap each card to reveal (${flippedSet.size}/${activeReveal.cards.length})`}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {!allRevealed && (
                    <button
                      type="button"
                      className="btn btn-p btn-sm"
                      onClick={handleRevealAll}
                    >
                      ✨ Reveal All
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      hapticTap(5);
                      setActiveReveal(null);
                      setFlippedSet(new Set());
                    }}
                  >
                    ← Back to Queue ({unopenedPacks.length})
                  </button>
                </div>
              </div>

              <div className="reveal-grid">
                {activeReveal.cards.map((card, idx) => {
                  const isFlipped = flippedSet.has(idx);
                  const rMeta = RARITY_META[card.rarity] || RARITY_META.common;
                  if (!isFlipped) {
                    return (
                      <button
                        key={`${card.id}_${idx}`}
                        type="button"
                        className="pcard-back"
                        style={{
                          "--pcard-border": rMeta.border,
                          "--pcard-glow": rMeta.glow,
                        }}
                        onClick={() => handleFlipCard(idx, card)}
                        aria-label={`Reveal card ${idx + 1} of ${activeReveal.cards.length}`}
                      >
                        <div className="pcard-back-emblem" aria-hidden="true">
                          🏉
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 900,
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                            color: rMeta.border,
                          }}
                        >
                          {rMeta.label} Glow
                        </div>
                        <div style={{ fontSize: 12, opacity: 0.85 }}>
                          Tap to Flip · #{idx + 1}
                        </div>
                      </button>
                    );
                  }

                  return (
                    <PlayerCardTile
                      key={`${card.id}_${idx}`}
                      card={card}
                      owned
                      variant={card.variant || "base"}
                      totalPulled={card.totalPulled || 1}
                      spareCount={card.spareCount || 0}
                      revealMeta={{
                        isNew: card.isNew,
                        isDuplicate: card.isDuplicate,
                        autoScrappedTokens: card.autoScrappedTokens,
                        upgradedVariant: card.upgradedVariant,
                        pityTriggered: card.pityTriggered,
                      }}
                    />
                  );
                })}
              </div>

              {allRevealed && (
                <div
                  style={{
                    marginTop: 16,
                    padding: "12px 14px",
                    borderRadius: 12,
                    background: "var(--surface-2, rgba(148, 163, 184, 0.12))",
                    border: "1px solid var(--border, rgba(148, 163, 184, 0.22))",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                  }}
                >
                  <div style={{ fontSize: 12.5 }}>
                    <strong>Pack Summary:</strong>{" "}
                    <span>{activeReveal.summary?.newCount ?? 0} new</span> ·{" "}
                    <span>
                      {activeReveal.summary?.duplicateCount ?? 0} duplicates
                    </span>
                    {(activeReveal.summary?.autoScrappedTokensTotal ?? 0) > 0 && (
                      <span>
                        {" "}
                        ·{" "}
                        <strong>
                          +{activeReveal.summary.autoScrappedTokensTotal}🪙 auto-scrapped
                        </strong>
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {unopenedPacks.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-p btn-sm"
                        onClick={() => handleRipPack(unopenedPacks[0])}
                        disabled={Boolean(openingPackId)}
                      >
                        🃏 Open Next Pack ({unopenedPacks.length} left)
                      </button>
                    )}
                    {onOpenBinder && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={onOpenBinder}
                      >
                        📖 View in Binder
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : unopenedPacks.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 12px" }}>
              <div style={{ fontSize: 36, marginBottom: 8 }}>🃏</div>
              <h3 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 900 }}>
                No Unopened Packs in Queue
              </h3>
              <p className="sub" style={{ maxWidth: 420, margin: "0 auto 16px", fontSize: 13 }}>
                Complete 3+ daily games, pull off a 12-for-12 Clean Sweep, level
                up, or land a podium to earn fresh 2027 Player Card packs!
              </p>
              {onOpenBinder && (
                <button
                  type="button"
                  className="btn btn-p"
                  onClick={onOpenBinder}
                >
                  📖 Browse 18-Club Binder
                </button>
              )}
            </div>
          ) : (
            <div className="pack-queue-grid">
              {unopenedPacks.map((pack) => {
                const tMeta =
                  PACK_TIER_META[pack.tier] || PACK_TIER_META.standard;
                const sMeta = PACK_SIZE_META[pack.size] || PACK_SIZE_META.small;
                const clubInfo = pack.clubId ? getClubSwatch(pack.clubId) : null;
                const isOpening = openingPackId === pack.packId;
                return (
                  <div
                    key={pack.packId}
                    className="pack-tile"
                    style={{
                      background:
                        pack.tier === "club" && clubInfo
                          ? `linear-gradient(135deg, ${clubInfo.primary} 0%, ${clubInfo.stripe} 100%)`
                          : tMeta.gradient,
                    }}
                  >
                    <div className="pack-tile-head">
                      <span>
                        {tMeta.icon} {tMeta.short}
                      </span>
                      <span>{sMeta.cards} Cards</span>
                    </div>
                    <div className="pack-tile-title">
                      {sMeta.label} {tMeta.label}
                      {clubInfo ? ` · ${clubInfo.name}` : ""}
                    </div>
                    <div className="pack-tile-sub">
                      {getPackGuaranteeText(pack.tier, pack.size)}
                    </div>
                    <button
                      type="button"
                      className="pack-rip-btn"
                      onClick={() => handleRipPack(pack)}
                      disabled={Boolean(openingPackId)}
                    >
                      {isOpening ? "Ripping Pack..." : "⚡ Rip Pack"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
