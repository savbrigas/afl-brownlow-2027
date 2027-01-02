import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import rosterData from "../../data/afl_roster_2027.json";
import { PLAYER_CAREER_BL } from "../../data/playerCareerBL";
import {
  RARITY_META,
  formatCommunityOwnership,
  getClubSwatch,
  updatePinnedShowcase,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";
import { GuernseyPattern } from "../ClubBadge";
import { PlayerCardTile } from "./PlayerCardTile";
import "./cards.css";

function lookupCareerBL(name) {
  if (!name) return null;
  if (PLAYER_CAREER_BL[name]) return PLAYER_CAREER_BL[name];
  const norm = String(name).toLowerCase().replace(/[^a-z0-9]/g, "");
  const key = Object.keys(PLAYER_CAREER_BL).find(
    (k) => k.toLowerCase().replace(/[^a-z0-9]/g, "") === norm
  );
  return key ? PLAYER_CAREER_BL[key] : null;
}

function formatPulledDate(iso) {
  if (!iso) return "Unknown";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "Unknown";
  return dt.toLocaleDateString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function getPrestigeProgress(totalPulled = 1) {
  const n = Math.max(1, Number(totalPulled) || 1);
  if (n >= 6) {
    return {
      pct: 100,
      label: "🌟 Max Prestige — Gold Holo Unlocked!",
      nextLabel: `${n} lifetime pulls`,
    };
  }
  if (n >= 3) {
    return {
      pct: Math.round((n / 6) * 100),
      label: `${n} / 6 pulls to Gold Holo`,
      nextLabel: "✨ Silver Foil active",
    };
  }
  return {
    pct: Math.round((n / 3) * 100),
    label: `${n} / 3 pulls to Silver Foil`,
    nextLabel: "Base card",
  };
}

/**
 * Zoomed Card Inspector Modal (#3 Interactive Card Back Flip + #4 Mobile Gyroscope Tilt).
 * Displays an enlarged 3D-tilt PlayerCardTile, tap-to-flip 180° Card Back with full pull stats,
 * community ownership scarcity ("X% of other users own this"), prestige bar, and Showcase toggle.
 */
export function CardInspectorModal({
  playerId,
  card,
  entry,
  pinnedShowcase = [],
  isFounding = false,
  communityOwnership = null,
  onPrev,
  onNext,
  currentIndex = -1,
  totalCount = 0,
  onShowcaseUpdated,
  onToast,
  onClose,
}) {
  const [flipped, setFlipped] = useState(false);
  const [compareMode, setCompareMode] = useState(false);
  const [compareQuery, setCompareQuery] = useState("");
  const [compareId, setCompareId] = useState("");
  const [savingPin, setSavingPin] = useState(false);
  const [error, setError] = useState("");
  const tiltRef = useRef(null);
  const touchStartXRef = useRef(null);
  const canNavigate = totalCount > 1 && Boolean(onPrev || onNext);

  const allRoster = useMemo(
    () => (Array.isArray(rosterData?.players) ? rosterData.players : []),
    []
  );

  const compareCard = useMemo(() => {
    if (!card) return null;
    if (compareId) {
      const found = allRoster.find((p) => p.id === compareId);
      if (found) return found;
    }
    // Default to highest-OVR peer of the same position
    const peers = allRoster
      .filter((p) => p.id !== card.id && p.pos === card.pos)
      .sort((a, b) => (b.ovr || 0) - (a.ovr || 0));
    return peers[0] || allRoster.find((p) => p.id !== card.id) || null;
  }, [allRoster, card, compareId]);

  const compareSuggestions = useMemo(() => {
    const q = compareQuery.trim().toLowerCase();
    if (!q) return [];
    return allRoster
      .filter(
        (p) =>
          p.id !== card?.id &&
          (`${p.name} ${p.club} ${p.pos}`).toLowerCase().includes(q)
      )
      .sort((a, b) => (b.ovr || 0) - (a.ovr || 0))
      .slice(0, 6);
  }, [allRoster, card?.id, compareQuery]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !savingPin) onClose?.();
      if (!savingPin && canNavigate && e.key === "ArrowLeft") {
        e.preventDefault();
        hapticTap(5);
        onPrev?.();
      }
      if (!savingPin && canNavigate && e.key === "ArrowRight") {
        e.preventDefault();
        hapticTap(5);
        onNext?.();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [savingPin, onClose, canNavigate, onPrev, onNext]);

  // #4 — Lightweight mobile gyroscope tilt for Foil/Holo shimmer (respects prefers-reduced-motion)
  useEffect(() => {
    if (typeof window === "undefined" || !("DeviceOrientationEvent" in window)) {
      return undefined;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduced) return undefined;

    const onOrient = (e) => {
      const el = tiltRef.current;
      if (!el || flipped) return;
      const beta = typeof e.beta === "number" ? e.beta : 0; // front/back tilt
      const gamma = typeof e.gamma === "number" ? e.gamma : 0; // left/right tilt
      const rx = Math.max(-10, Math.min(10, (beta - 45) * 0.25));
      const ry = Math.max(-10, Math.min(10, gamma * 0.3));
      const gx = Math.max(10, Math.min(90, 50 + gamma * 1.2));
      const gy = Math.max(10, Math.min(90, 50 + (beta - 45) * 0.9));
      el.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
      el.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
      el.style.setProperty("--gx", `${Math.round(gx)}%`);
      el.style.setProperty("--gy", `${Math.round(gy)}%`);
    };

    window.addEventListener("deviceorientation", onOrient, { passive: true });
    return () => window.removeEventListener("deviceorientation", onOrient);
  }, [flipped]);

  if (!card || !entry) return null;

  const sw = getClubSwatch(card.club);
  const rarity = RARITY_META[card.rarity] || RARITY_META.common;
  const prestige = getPrestigeProgress(entry.totalPulled);
  const ownership = formatCommunityOwnership(communityOwnership, card.id, true);
  const isPinned = pinnedShowcase.includes(card.id);
  const showcaseFull = !isPinned && pinnedShowcase.length >= 3;
  const guernseyDisplay =
    card?.guernsey &&
    !["TBA", "TBC"].includes(String(card.guernsey).toUpperCase())
      ? `#${card.guernsey}`
      : "TBC";

  const handleTogglePin = async () => {
    if (savingPin || showcaseFull) return;
    setSavingPin(true);
    setError("");
    hapticTap(8);
    try {
      const nextIds = isPinned
        ? pinnedShowcase.filter((id) => id !== card.id)
        : [...pinnedShowcase, card.id].slice(0, 3);
      const res = await updatePinnedShowcase(playerId, nextIds);
      await onShowcaseUpdated?.(res);
      onToast?.(
        isPinned
          ? `Unpinned ${card.name} from Showcase`
          : `⭐ Pinned ${card.name} to your Profile Showcase!`
      );
    } catch (err) {
      setError(err?.message || "Could not update Showcase.");
    } finally {
      setSavingPin(false);
    }
  };

  const myCareer = lookupCareerBL(card.name);
  const peerCareer = compareCard ? lookupCareerBL(compareCard.name) : null;
  const peerSw = compareCard ? getClubSwatch(compareCard.club) : null;
  const peerOwnership = compareCard
    ? formatCommunityOwnership(communityOwnership, compareCard.id, true)
    : null;

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      style={{ zIndex: 1220 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !savingPin) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet"
        style={{ width: compareMode ? "min(620px, 96vw)" : "min(480px, 95vw)" }}
        role="dialog"
        aria-modal="true"
        aria-label={`${card.name} card details`}
      >
        <div className="mod-head">
          <div>
            <div className="arc-kicker">
              {sw.name} · {rarity.label.toUpperCase()}
              {canNavigate && currentIndex >= 0
                ? ` · ${currentIndex + 1} / ${totalCount}`
                : ""}
            </div>
            <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 900 }}>
              {compareMode && compareCard
                ? `${card.name} vs ${compareCard.name}`
                : card.name}
            </h2>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button
              type="button"
              className={`btn btn-sm ${compareMode ? "btn-p" : ""}`}
              onClick={() => {
                hapticTap(5);
                setCompareMode((v) => !v);
              }}
              aria-pressed={compareMode}
              title="Compare side-by-side with any 2027 AFL player"
            >
              ⚖️ {compareMode ? "Card" : "Compare"}
            </button>
            {!compareMode && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  hapticTap(5);
                  setFlipped((v) => !v);
                }}
                aria-pressed={flipped}
              >
                🔄 {flipped ? "Front" : "Flip"}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              disabled={savingPin}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        </div>

        {/* #16 — Side-by-Side Card Compare Bench */}
        {compareMode && compareCard ? (
          <div className="compare-bench-wrap">
            <div className="compare-search-row">
              <input
                type="search"
                className="inp"
                placeholder="Search any 2027 AFL player to compare..."
                value={compareQuery}
                onChange={(e) => setCompareQuery(e.target.value)}
                style={{ width: "100%", fontSize: 13 }}
              />
              {compareSuggestions.length > 0 && (
                <div className="compare-suggest-list">
                  {compareSuggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="compare-suggest-item"
                      onClick={() => {
                        hapticTap(5);
                        setCompareId(p.id);
                        setCompareQuery("");
                      }}
                    >
                      <strong>{p.name}</strong>
                      <span>
                        {p.club} · {p.pos} · {p.ovr} OVR
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="compare-heads">
              <div className="compare-col-head">
                <span
                  className="compare-col-bar"
                  style={{
                    background: `linear-gradient(90deg, ${sw.primary}, ${sw.accent})`,
                  }}
                />
                <strong>{card.name}</strong>
                <small>
                  {card.club} · {card.pos} · {rarity.label}
                </small>
              </div>
              <span className="compare-vs-pill">VS</span>
              <div className="compare-col-head">
                <span
                  className="compare-col-bar"
                  style={{
                    background: `linear-gradient(90deg, ${peerSw.primary}, ${peerSw.accent})`,
                  }}
                />
                <strong>{compareCard.name}</strong>
                <small>
                  {compareCard.club} · {compareCard.pos} ·{" "}
                  {(RARITY_META[compareCard.rarity] || RARITY_META.common).label}
                </small>
              </div>
            </div>

            <div className="compare-rows">
              {[
                {
                  label: "2027 OVR",
                  a: card.ovr || 0,
                  b: compareCard.ovr || 0,
                  fmt: (v) => String(v),
                },
                {
                  label: "Career Games",
                  a: myCareer?.[0] ?? null,
                  b: peerCareer?.[0] ?? null,
                  fmt: (v) => (v == null ? "—" : String(v)),
                },
                {
                  label: "Avg Rating",
                  a: myCareer?.[1] ?? null,
                  b: peerCareer?.[1] ?? null,
                  fmt: (v) => (v == null ? "—" : Number(v).toFixed(1)),
                },
                {
                  label: "Peak Rating",
                  a: myCareer?.[2] ?? null,
                  b: peerCareer?.[2] ?? null,
                  fmt: (v) => (v == null ? "—" : String(v)),
                },
                {
                  label: "Big Games",
                  a: myCareer?.[4] ?? null,
                  b: peerCareer?.[4] ?? null,
                  fmt: (v) => (v == null ? "—" : String(v)),
                },
                ...(ownership?.text && peerOwnership?.text
                  ? [
                      {
                        label: "Owned By",
                        a: ownership.pct ?? null,
                        b: peerOwnership.pct ?? null,
                        fmt: (v) => (v == null ? "—" : `${v}%`),
                        lowerIsRarer: true,
                      },
                    ]
                  : []),
              ].map((row) => {
                const aNum = typeof row.a === "number" ? row.a : null;
                const bNum = typeof row.b === "number" ? row.b : null;
                const aWins =
                  aNum != null &&
                  bNum != null &&
                  (row.lowerIsRarer ? aNum < bNum : aNum > bNum);
                const bWins =
                  aNum != null &&
                  bNum != null &&
                  (row.lowerIsRarer ? bNum < aNum : bNum > aNum);
                return (
                  <div key={row.label} className="compare-stat-row">
                    <strong className={aWins ? "is-win" : ""}>
                      {row.fmt(row.a)}
                    </strong>
                    <span>{row.label}</span>
                    <strong className={bWins ? "is-win" : ""}>
                      {row.fmt(row.b)}
                    </strong>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
        <>
        {/* #3 Interactive 180° Flip Card Stage + #14 Prev/Next Navigation */}
        <div
          className="inspector-card-stage"
          onTouchStart={(e) => {
            if (!canNavigate) return;
            touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (!canNavigate || touchStartXRef.current == null) return;
            const endX = e.changedTouches?.[0]?.clientX ?? touchStartXRef.current;
            const dx = endX - touchStartXRef.current;
            touchStartXRef.current = null;
            if (Math.abs(dx) >= 48) {
              hapticTap(5);
              if (dx < 0) onNext?.();
              else onPrev?.();
            }
          }}
        >
          {canNavigate && (
            <button
              type="button"
              className="inspector-nav-btn is-prev"
              onClick={(e) => {
                e.stopPropagation();
                hapticTap(5);
                onPrev?.();
              }}
              aria-label="Previous owned card"
              title="Previous card (←)"
            >
              ‹
            </button>
          )}

          <div
            className={`inspector-flip-scene ${flipped ? "is-flipped" : ""}`}
            onClick={() => {
              hapticTap(5);
              setFlipped((v) => !v);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setFlipped((v) => !v);
              }
            }}
            aria-label={flipped ? "Flip card to front" : "Flip card to back"}
          >
            <div className="inspector-flip-inner">
              <div className="inspector-flip-face is-front">
                <PlayerCardTile
                  card={card}
                  owned
                  variant={entry.variant || "base"}
                  totalPulled={entry.totalPulled || 1}
                  spareCount={entry.spareCount || 0}
                  isFounding={isFounding}
                  size="lg"
                  tiltRef={tiltRef}
                />
              </div>

              <div
                className="inspector-flip-face is-back"
                style={{ borderColor: rarity.border }}
              >
                <div className="inspector-back-banner">
                  <svg
                    viewBox="0 0 24 24"
                    preserveAspectRatio="none"
                    className="club-binder-banner-bg"
                    aria-hidden="true"
                  >
                    <GuernseyPattern code={card.club} />
                  </svg>
                  <div className="club-binder-banner-scrim" aria-hidden="true" />
                  <div style={{ position: "relative", zIndex: 1 }}>
                    <div style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", opacity: 0.85 }}>
                      FOOTY DAILY ARCADE · 2027 SERIES 1
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 900, marginTop: 2 }}>
                      {card.name}
                    </div>
                  </div>
                </div>

                <div className="inspector-back-stats">
                  <div>
                    <span>Club</span>
                    <strong>{sw.name} ({card.club})</strong>
                  </div>
                  <div>
                    <span>Guernsey / Pos</span>
                    <strong>{guernseyDisplay} · {card.pos || "AFL"}</strong>
                  </div>
                  <div>
                    <span>Rating / Rarity</span>
                    <strong>{card.ovr} OVR · {rarity.label}</strong>
                  </div>
                  <div>
                    <span>First Pulled</span>
                    <strong>{formatPulledDate(entry.firstPulledAt)}</strong>
                  </div>
                  <div>
                    <span>Lifetime Pulls</span>
                    <strong>×{entry.totalPulled || 1}</strong>
                  </div>
                  <div>
                    <span>Community</span>
                    <strong>{ownership.shortLabel}</strong>
                  </div>
                </div>
                <div style={{ fontSize: 10.5, opacity: 0.7, textAlign: "center", marginTop: "auto" }}>
                  Tap card to flip back to front
                </div>
              </div>
            </div>
          </div>

          {canNavigate && (
            <button
              type="button"
              className="inspector-nav-btn is-next"
              onClick={(e) => {
                e.stopPropagation();
                hapticTap(5);
                onNext?.();
              }}
              aria-label="Next owned card"
              title="Next card (→)"
            >
              ›
            </button>
          )}
        </div>

        {/* Community Ownership Scarcity Stat */}
        <div
          className={`inspector-ownership-pill ${
            !ownership.hasOthers || ownership.otherCount === 0 ? "is-exclusive" : ""
          }`}
        >
          <span>
            {!ownership.hasOthers || ownership.otherCount === 0 ? "💎" : "👥"}{" "}
            {ownership.label}
          </span>
          {ownership.hasOthers && (
            <span className="sub" style={{ fontSize: 11 }}>
              {ownership.otherCount}/{ownership.otherCollectors} collectors
            </span>
          )}
        </div>

        {/* Prestige Progress Bar */}
        <div className="inspector-prestige-box">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              fontSize: 12,
              fontWeight: 800,
              gap: 8,
            }}
          >
            <span>{prestige.label}</span>
            <span className="sub">{prestige.nextLabel}</span>
          </div>
          <div className="binder-progress-bar" style={{ marginTop: 7 }}>
            <div
              className="binder-progress-fill"
              style={{
                width: `${prestige.pct}%`,
                background:
                  entry.variant === "gold_holo"
                    ? "linear-gradient(90deg, #f59e0b, #fbbf24)"
                    : entry.variant === "silver_foil"
                      ? "linear-gradient(90deg, #94a3b8, #e2e8f0)"
                      : "linear-gradient(90deg, #2563eb, #60a5fa)",
              }}
            />
          </div>
        </div>
        </>
        )}

        {error && (
          <div className="err" style={{ margin: "10px 0" }}>
            {error}
          </div>
        )}

        <div
          style={{
            display: "flex",
            gap: 8,
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 12,
          }}
        >
          <span className="sub" style={{ fontSize: 11.5 }}>
            Showcase: {pinnedShowcase.length}/3 pinned
          </span>
          <button
            type="button"
            className={`btn btn-sm ${isPinned ? "" : "btn-p"}`}
            disabled={savingPin || showcaseFull}
            onClick={handleTogglePin}
            title={
              showcaseFull
                ? "Showcase is full (3/3) — unpin another card first"
                : isPinned
                  ? "Remove from your Profile Showcase"
                  : "Pin to your Profile Showcase"
            }
          >
            {savingPin
              ? "Saving..."
              : isPinned
                ? "★ Unpin from Showcase"
                : showcaseFull
                  ? "Showcase Full (3/3)"
                  : "⭐ Pin to Showcase"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
