import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  PACK_SIZE_META,
  PACK_TIER_META,
  RARITY_META,
  getClubSwatch,
  getPackGuaranteeText,
  openQueuedPack,
} from "../../lib/cardsService";
import {
  isCardsSfxMuted,
  playCardFlip,
  playFoilShimmer,
  playPackRip,
  subscribeCardsSfxMuted,
  toggleCardsSfxMuted,
} from "../../lib/cardsSoundEngine";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import { GuernseyPattern } from "../ClubBadge";
import { PlayerCardTile } from "./PlayerCardTile";
import "./cards.css";

function nextLevelMilestoneHint(level = 0) {
  const nextLv = Math.max(1, Math.floor(Number(level) || 0) + 1);
  if (nextLv % 25 === 0) return `Lv ${nextLv} → Jumbo Elite Pack 👑`;
  if (nextLv % 10 === 0) return `Lv ${nextLv} → Jumbo Gold Pack ✨`;
  if (nextLv % 5 === 0) return `Lv ${nextLv} → Large Gold Pack ✨`;
  return `Lv ${nextLv} → Small Standard Pack 📦`;
}

/**
 * Pack Queue & Pack-Opening Theatre:
 * - #6 Physical "Tear / Rip" sealed pack interaction (tap or swipe tear-strip)
 * - #8 Walkout spotlight banner for Epic & Legendary hits (click-to-skip)
 * - #17 Live "How to Earn Packs" checklist drawer & empty-queue guide
 * - #19 Optional Web Audio synthesized sound effects
 * - Space to flip next card, R for Reveal All, snappy 200ms/400ms flips
 */
export function PackOpeningTheatreModal({
  playerId,
  summary,
  completedTodayCount = 0,
  currentLevel = 0,
  embedded = false,
  onPackOpened,
  onOpenBinder,
  onPlayDailyGames,
  onClose,
}) {
  const [stagedPack, setStagedPack] = useState(null);
  const [tearing, setTearing] = useState(false);
  const [openingPackId, setOpeningPackId] = useState("");
  const [error, setError] = useState("");
  const [activeReveal, setActiveReveal] = useState(null);
  const [flippedSet, setFlippedSet] = useState(() => new Set());
  const [walkoutCard, setWalkoutCard] = useState(null);
  const [showEarnGuide, setShowEarnGuide] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(() => isCardsSfxMuted());

  const swipeStartX = useRef(null);
  const walkoutTimer = useRef(null);

  useEffect(() => subscribeCardsSfxMuted(setSfxMuted), []);

  const unopenedPacks = summary?.unopenedPacks || [];

  const triggerWalkout = useCallback((card) => {
    if (!card || (card.rarity !== "epic" && card.rarity !== "legendary")) return;
    if (walkoutTimer.current) window.clearTimeout(walkoutTimer.current);
    setWalkoutCard(card);
    walkoutTimer.current = window.setTimeout(() => {
      setWalkoutCard(null);
    }, 950);
  }, []);

  useEffect(
    () => () => {
      if (walkoutTimer.current) window.clearTimeout(walkoutTimer.current);
    },
    []
  );

  const handleFlipCard = useCallback(
    (slotIdx, card) => {
      setFlippedSet((prev) => {
        if (prev.has(slotIdx)) return prev;
        const isHigh = card.rarity === "legendary" || card.rarity === "epic";
        hapticTap(isHigh ? 16 : 6);
        playCardFlip(card.rarity);
        if (card.upgradedVariant === "silver_foil" || card.upgradedVariant === "gold_holo") {
          playFoilShimmer(card.upgradedVariant);
        }
        if (isHigh) {
          fireConfetti();
          triggerWalkout(card);
        }
        const next = new Set(prev);
        next.add(slotIdx);
        return next;
      });
    },
    [triggerWalkout]
  );

  const handleRevealAll = useCallback(() => {
    if (!activeReveal?.cards?.length) return;
    hapticTap(12);
    const bestHit =
      activeReveal.cards.find((c) => c.rarity === "legendary") ||
      activeReveal.cards.find((c) => c.rarity === "epic") ||
      activeReveal.cards.find((c) => c.rarity === "rare") ||
      activeReveal.cards[0] ||
      null;
    if (bestHit) {
      playCardFlip(bestHit.rarity);
    }
    const foilHit = activeReveal.cards.find(
      (c) => c.upgradedVariant === "gold_holo" || c.upgradedVariant === "silver_foil"
    );
    if (foilHit) {
      playFoilShimmer(foilHit.upgradedVariant);
    }
    if (bestHit && (bestHit.rarity === "legendary" || bestHit.rarity === "epic")) {
      fireConfetti();
      triggerWalkout(bestHit);
    }
    setFlippedSet(new Set(activeReveal.cards.map((_, i) => i)));
  }, [activeReveal, triggerWalkout]);

  const executeRipPack = useCallback(
    async (pack) => {
      if (!pack || openingPackId) return;
      setTearing(true);
      setOpeningPackId(pack.packId);
      setError("");
      hapticTap([10, 20, 14]);
      playPackRip();
      try {
        const [data] = await Promise.all([
          openQueuedPack(playerId, pack.packId, {
            clubId: pack.clubId || "",
          }),
          new Promise((r) => window.setTimeout(r, 230)),
        ]);
        setStagedPack(null);
        setTearing(false);
        setActiveReveal(data);
        setFlippedSet(new Set());
        onPackOpened?.(data);
      } catch (err) {
        setTearing(false);
        setError(err?.message || "Failed to open pack. Please refresh and retry.");
      } finally {
        setOpeningPackId("");
      }
    },
    [openingPackId, playerId, onPackOpened]
  );

  // Keyboard shortcuts: Escape to close, Space = flip next card (or tear staged pack), R = Reveal All
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !openingPackId) {
        if (walkoutCard) {
          setWalkoutCard(null);
          return;
        }
        onClose?.();
        return;
      }
      if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) {
        return;
      }
      if (stagedPack && !activeReveal && e.code === "Space") {
        e.preventDefault();
        executeRipPack(stagedPack);
        return;
      }
      if (!activeReveal?.cards?.length) return;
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
    walkoutCard,
    stagedPack,
    activeReveal,
    flippedSet,
    executeRipPack,
    handleFlipCard,
    handleRevealAll,
  ]);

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

  const isFoundingPack = String(activeReveal?.openedPack?.source || "").startsWith(
    "loyalty_"
  );

  const earnChecklist = (
    <div className="earn-checklist">
      <div style={{ fontSize: 12.5, fontWeight: 900, marginBottom: 8 }}>
        📋 Today&apos;s Pack Checklist
      </div>
      <div className="earn-check-row">
        <span>
          {completedTodayCount >= 3 ? "✅" : "○"} <strong>Daily Play</strong> (
          {Math.min(3, completedTodayCount)}/3 games today)
        </span>
        <span className="sub">Small Standard (max 1/day)</span>
      </div>
      <div className="earn-check-row">
        <span>
          {completedTodayCount >= 12 ? "✅" : "○"}{" "}
          <strong>12-for-12 Clean Sweep</strong> (
          {Math.min(12, completedTodayCount)}/12 games)
        </span>
        <span className="sub">Large Standard (max 1/day)</span>
      </div>
      <div className="earn-check-row">
        <span>
          ⬆️ <strong>Next Level-Up</strong>
        </span>
        <span className="sub">{nextLevelMilestoneHint(currentLevel)}</span>
      </div>
      <div className="earn-check-row">
        <span>
          🏆 <strong>Podiums &amp; Achievements</strong>
        </span>
        <span className="sub">
          Daily/Weekly Top 3 &amp; Tier 3–5 Badges → Gold / Elite Packs
        </span>
      </div>
    </div>
  );

  const theatreInner = (
    <div
      className={
        embedded
          ? "collection-embedded-packs"
          : "mod mod-mob-sheet cards-modal-wide cards-theatre-modal"
      }
      role={embedded ? "region" : "dialog"}
      aria-modal={embedded ? undefined : "true"}
      aria-label="My Collection Pack Theatre"
    >
      {/* #8 — Epic / Legendary Walkout Spotlight Banner (click to skip) */}
      {walkoutCard && (
        <button
          type="button"
          className={`walkout-overlay is-${walkoutCard.rarity}`}
          onClick={() => setWalkoutCard(null)}
          aria-label="Dismiss walkout spotlight"
        >
          <svg
            viewBox="0 0 24 24"
            preserveAspectRatio="none"
            className="club-binder-banner-bg"
            aria-hidden="true"
          >
            <GuernseyPattern code={walkoutCard.club} />
          </svg>
          <div className="walkout-scrim" aria-hidden="true" />
          <div className="walkout-content">
            <div className="walkout-kicker">
              {walkoutCard.rarity === "legendary"
                ? "👑 LEGENDARY WALKOUT"
                : "⚡ EPIC WALKOUT"}
            </div>
            <div className="walkout-meta">
              {getClubSwatch(walkoutCard.club).name} · {walkoutCard.pos || "AFL"} ·{" "}
              <strong>{walkoutCard.ovr} OVR</strong>
            </div>
            <div className="walkout-name">{walkoutCard.name}</div>
          </div>
        </button>
      )}

      <div className={embedded ? "collection-packs-subhead" : "cards-modal-head"}>
        <div>
          {!embedded && <div className="arc-kicker">MY COLLECTION · 2027</div>}
          <h2
            style={{
              margin: embedded ? 0 : "2px 0 0",
              fontSize: embedded ? 17 : 19,
              fontWeight: 900,
            }}
          >
            {activeReveal
              ? "Pack Reveal Theatre"
              : stagedPack
                ? "Tear Open Your Pack"
                : "Unopened Pack Queue"}
          </h2>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            justifyContent: "flex-end",
          }}
        >
          {!embedded && (
            <span className="cards-token-pill">
              🪙 {(summary?.draftTokens ?? 0).toLocaleString()}
            </span>
          )}
          <button
            type="button"
            className="btn btn-sm cards-sfx-btn"
            onClick={() => {
              hapticTap(4);
              toggleCardsSfxMuted();
            }}
            title={sfxMuted ? "Unmute pack sound effects" : "Mute pack sound effects"}
            aria-pressed={!sfxMuted}
            aria-label={sfxMuted ? "Sound effects muted" : "Sound effects on"}
          >
            {sfxMuted ? "🔇" : "🔊"}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${showEarnGuide ? "btn-p" : ""}`}
            onClick={() => {
              hapticTap(5);
              setShowEarnGuide((v) => !v);
            }}
            aria-expanded={showEarnGuide}
          >
            ? How to Earn
          </button>
          {!embedded && onOpenBinder && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                hapticTap(6);
                onOpenBinder();
              }}
            >
              📖 My Collection
            </button>
          )}
          {!embedded && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              disabled={Boolean(openingPackId)}
              aria-label="Close"
            >
              &times;
            </button>
          )}
        </div>
      </div>

      <div className={embedded ? "collection-packs-body" : "cards-modal-body"}>
        {showEarnGuide && <div style={{ marginBottom: 14 }}>{earnChecklist}</div>}

          {error && (
            <div className="err" style={{ marginBottom: 12 }}>
              {error}
            </div>
          )}

          {/* #6 — Sealed Pack Tear-Strip Stage */}
          {stagedPack && !activeReveal ? (
            <div className="pack-tear-stage">
              {(() => {
                const tMeta =
                  PACK_TIER_META[stagedPack.tier] || PACK_TIER_META.standard;
                const sMeta =
                  PACK_SIZE_META[stagedPack.size] || PACK_SIZE_META.small;
                const clubInfo = stagedPack.clubId
                  ? getClubSwatch(stagedPack.clubId)
                  : null;
                const bg =
                  stagedPack.tier === "club" && clubInfo
                    ? `linear-gradient(145deg, ${clubInfo.primary} 0%, ${clubInfo.stripe} 100%)`
                    : tMeta.gradient;

                return (
                  <>
                    <div
                      className={`sealed-pack-pouch ${tearing ? "is-tearing" : ""}`}
                      style={{ background: bg }}
                      onPointerDown={(e) => {
                        swipeStartX.current = e.clientX;
                      }}
                      onPointerUp={(e) => {
                        if (tearing) return;
                        const dx =
                          swipeStartX.current != null
                            ? Math.abs(e.clientX - swipeStartX.current)
                            : 0;
                        swipeStartX.current = null;
                        if (dx >= 28 || dx < 12) {
                          executeRipPack(stagedPack);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          executeRipPack(stagedPack);
                        }
                      }}
                      aria-label={`Tear open ${sMeta.label} ${tMeta.label}`}
                    >
                      <div className="sealed-tear-strip">
                        <span>✂️ TAP OR SWIPE TO TEAR OPEN</span>
                      </div>
                      <div className="sealed-pouch-body">
                        <div style={{ fontSize: 44 }} aria-hidden="true">
                          {tMeta.icon}
                        </div>
                        <div className="sealed-pouch-tier">
                          2027 SERIES 1 · {sMeta.cards} CARDS
                        </div>
                        <div className="sealed-pouch-title">
                          {sMeta.label} {tMeta.label}
                          {clubInfo ? ` · ${clubInfo.name}` : ""}
                        </div>
                        <div className="sealed-pouch-sub">
                          {getPackGuaranteeText(stagedPack.tier, stagedPack.size)}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={Boolean(openingPackId)}
                        onClick={() => setStagedPack(null)}
                      >
                        ← Back to Queue
                      </button>
                      <button
                        type="button"
                        className="btn btn-p btn-sm"
                        disabled={Boolean(openingPackId)}
                        onClick={() => executeRipPack(stagedPack)}
                      >
                        {openingPackId ? "Ripping..." : "⚡ Tear Open Now (Space)"}
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          ) : activeReveal ? (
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
                      isFounding={isFoundingPack}
                      revealAnim={isHighHit ? "is-flip-burst" : "is-flip-snap"}
                      revealMeta={{
                        isNew: card.isNew,
                        isDuplicate: card.isDuplicate,
                        autoScrappedTokens: card.autoScrappedTokens,
                        upgradedVariant: card.upgradedVariant,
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
                          +{activeReveal.summary.autoScrappedTokensTotal} 🪙
                        </strong>
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {unopenedPacks.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-p btn-sm"
                        onClick={() => executeRipPack(unopenedPacks[0])}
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
            <div style={{ padding: "12px 0" }}>
              <div style={{ textAlign: "center", padding: "16px 12px 20px" }}>
                <div style={{ fontSize: 36, marginBottom: 6 }}>🃏</div>
                <h3 style={{ margin: "0 0 6px", fontSize: 17, fontWeight: 900 }}>
                  No Unopened Packs in Queue
                </h3>
                <p
                  className="sub"
                  style={{ maxWidth: 440, margin: "0 auto 14px", fontSize: 13 }}
                >
                  Complete daily games, hit level milestones, or visit the Token
                  Shop to stock up on 2027 Player Card packs!
                </p>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  {onPlayDailyGames && (
                    <button
                      type="button"
                      className="btn btn-p btn-sm"
                      onClick={() => {
                        hapticTap(8);
                        onPlayDailyGames();
                      }}
                    >
                      🎮 Play Today&apos;s Games →
                    </button>
                  )}
                  {onOpenBinder && (
                    <button
                      type="button"
                      className={`btn btn-sm ${onPlayDailyGames ? "" : "btn-p"}`}
                      onClick={onOpenBinder}
                    >
                      📖 Browse 18-Club Binder
                    </button>
                  )}
                </div>
              </div>
              {!showEarnGuide && earnChecklist}
            </div>
          ) : (
            <div className="pack-queue-grid">
              {unopenedPacks.map((pack) => {
                const tMeta =
                  PACK_TIER_META[pack.tier] || PACK_TIER_META.standard;
                const sMeta = PACK_SIZE_META[pack.size] || PACK_SIZE_META.small;
                const clubInfo = pack.clubId ? getClubSwatch(pack.clubId) : null;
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
                      onClick={() => {
                        hapticTap(8);
                        setStagedPack(pack);
                      }}
                      disabled={Boolean(openingPackId)}
                    >
                      ✂️ Rip Pack
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
  );

  if (embedded) return theatreInner;

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget && !openingPackId) onClose?.();
      }}
    >
      {theatreInner}
    </div>,
    document.body
  );
}
