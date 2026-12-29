import { useCallback, useEffect, useState } from "react";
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
 * Phase 1 + Polish — Pack Queue & Pack-Opening Theatre.
 * - Larger desktop modal (up to 1160px) so 3-, 6-, and 10-card spreads breathe cleanly
 * - Pre-flip labels: "Common Player" ... "Legendary Player"
 * - Snappy ~200ms flips for Common/Uncommon/Rare; brief ~400ms burst for Epic/Legendary
 * - Keyboard shortcuts: Space = flip next card, R = Reveal All
 * - Compact Pity Counter & "Open Next Pack" directly on the summary bar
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

  const unopenedPacks = summary?.unopenedPacks || [];

  const handleFlipCard = useCallback((slotIdx, card) => {
    setFlippedSet((prev) => {
      if (prev.has(slotIdx)) return prev;
      hapticTap(card.rarity === "legendary" || card.rarity === "epic" ? 16 : 6);
      if (card.rarity === "legendary" || card.rarity === "epic") {
        fireConfetti();
      }
      const next = new Set(prev);
      next.add(slotIdx);
      return next;
    });
  }, []);

  const handleRevealAll = useCallback(() => {
    if (!activeReveal?.cards?.length) return;
    hapticTap(12);
    const hasHit = activeReveal.cards.some(
      (c) => c.rarity === "legendary" || c.rarity === "epic"
    );
    if (hasHit) fireConfetti();
    setFlippedSet(new Set(activeReveal.cards.map((_, i) => i)));
  }, [activeReveal]);

  // Keyboard shortcuts: Escape to close, Space = flip next card, R = Reveal All
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !openingPackId) {
        onClose?.();
        return;
      }
      if (!activeReveal?.cards?.length) return;
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) {
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        const nextIdx = activeReveal.cards.findIndex((_, i) => !flippedSet.has(i));
        if (nextIdx >= 0) {
          handleFlipCard(nextIdx, activeReveal.cards[nextIdx]);
        }
      } else if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        handleRevealAll();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    openingPackId,
    onClose,
    activeReveal,
    flippedSet,
    handleFlipCard,
    handleRevealAll,
  ]);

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

  const allRevealed =
    activeReveal &&
    activeReveal.cards.length > 0 &&
    flippedSet.size >= activeReveal.cards.length;

  const spreadClass =
    activeReveal?.cards?.length >= 10
      ? "is-jumbo"
      : activeReveal?.cards?.length >= 6
        ? "is-large"
        : "is-small";

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget && !openingPackId) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet cards-modal-wide cards-theatre-modal"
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
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <span className="cards-pity-pill" title="Card-based pity protection">
              Epic+ Pity: <strong>{summary?.pity?.cardsSinceEpic ?? 0}/25</strong>
              <span>•</span>
              Legendary: <strong>{summary?.pity?.cardsSinceLegendary ?? 0}/85</strong>
            </span>
            <span className="cards-token-pill">
              🪙 {(summary?.draftTokens ?? 0).toLocaleString()}
            </span>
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
                  <strong style={{ fontSize: 15.5 }}>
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
                      : `Tap a card or press Space to flip (${flippedSet.size}/${activeReveal.cards.length}) · R = Reveal All`}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {!allRevealed && (
                    <button
                      type="button"
                      className="btn btn-p btn-sm"
                      onClick={handleRevealAll}
                    >
                      ✨ Reveal All (R)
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
                    ← Pack Queue ({unopenedPacks.length})
                  </button>
                </div>
              </div>

              <div className={`reveal-grid ${spreadClass}`}>
                {activeReveal.cards.map((card, idx) => {
                  const isFlipped = flippedSet.has(idx);
                  const rMeta = RARITY_META[card.rarity] || RARITY_META.common;
                  const isHighHit =
                    card.rarity === "epic" || card.rarity === "legendary";

                  if (!isFlipped) {
                    return (
                      <button
                        key={`${card.id}_${idx}`}
                        type="button"
                        className={`pcard-back is-rarity-${card.rarity}`}
                        style={{
                          "--pcard-border": rMeta.border,
                          "--pcard-glow": rMeta.glow,
                        }}
                        onClick={() => handleFlipCard(idx, card)}
                        aria-label={`Reveal ${rMeta.label} Player (card ${idx + 1} of ${activeReveal.cards.length})`}
                      >
                        <div className="pcard-back-emblem" aria-hidden="true">
                          🏉
                        </div>
                        <div
                          className="pcard-back-tier"
                          style={{ color: rMeta.border }}
                        >
                          {rMeta.label} Player
                        </div>
                        <div style={{ fontSize: 11.5, opacity: 0.8 }}>
                          Tap / Space · #{idx + 1}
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
                      revealAnim={isHighHit ? "is-flip-burst" : "is-flip-snap"}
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
                <div className="theatre-summary-bar">
                  <div style={{ fontSize: 13 }}>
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
                          +{activeReveal.summary.autoScrappedTokensTotal} Tokens
                        </strong>
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {unopenedPacks.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-p btn-sm"
                        onClick={() => handleRipPack(unopenedPacks[0])}
                        disabled={Boolean(openingPackId)}
                      >
                        {openingPackId
                          ? "Opening..."
                          : `⚡ Open Next Pack (${unopenedPacks.length} left)`}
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
            <div style={{ textAlign: "center", padding: "36px 12px" }}>
              <div style={{ fontSize: 38, marginBottom: 8 }}>🃏</div>
              <h3 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 900 }}>
                No Unopened Packs in Queue
              </h3>
              <p
                className="sub"
                style={{ maxWidth: 420, margin: "0 auto 16px", fontSize: 13 }}
              >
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
