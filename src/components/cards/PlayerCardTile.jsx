import { useId, useRef } from "react";
import { RARITY_META, getClubSwatch } from "../../lib/cardsService";
import { GuernseyPattern, JUMPER_PATH } from "../ClubBadge";
import "./cards.css";

const VARIANT_LABELS = {
  base: "Base",
  silver_foil: "✨ Silver Foil",
  gold_holo: "🌟 Gold Holo",
};

/**
 * #1 — Subtle position-specific SVG silhouette watermark behind the guernsey.
 */
function PositionMotif({ pos = "" }) {
  const p = String(pos || "").toUpperCase();
  if (p.includes("FWD")) {
    // Goalposts motif
    return (
      <svg viewBox="0 0 64 64" className="pcard-pos-motif" aria-hidden="true">
        <path
          d="M14 54 V24 M25 54 V10 M39 54 V10 M50 54 V24 M10 54 H54"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (p.includes("DEF")) {
    // Defender shield motif
    return (
      <svg viewBox="0 0 64 64" className="pcard-pos-motif" aria-hidden="true">
        <path
          d="M32 8 L52 16 V32 C52 45 43 52 32 57 C21 52 12 45 12 32 V16 Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
        />
      </svg>
    );
  }
  if (p.includes("RUC")) {
    // Ruck aerial tap chevrons
    return (
      <svg viewBox="0 0 64 64" className="pcard-pos-motif" aria-hidden="true">
        <path
          d="M16 44 L32 28 L48 44 M16 30 L32 14 L48 30"
          fill="none"
          stroke="currentColor"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  // MID / default: midfield compass/engine ring
  return (
    <svg viewBox="0 0 64 64" className="pcard-pos-motif" aria-hidden="true">
      <circle cx="32" cy="32" r="20" fill="none" stroke="currentColor" strokeWidth="2.8" />
      <path
        d="M32 8 V18 M32 46 V56 M8 32 H18 M46 32 H56"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * IP-safe Collectible AFL Player Card:
 * - #1 Position-specific background motif (MID / FWD / DEF / RUC)
 * - #2 Rarity-specific card shapes (notched Legendary crown, chamfered Epic, chrome Rare)
 * - #5 Season 2027 · S1 stamp & optional FOUNDING watermark
 * - Reuses GuernseyPattern & JUMPER_PATH from ClubBadge.jsx; GPU-only 3D tilt & glare.
 */
export function PlayerCardTile({
  card,
  owned = true,
  variant = "base",
  totalPulled = 1,
  spareCount = 0,
  revealMeta = null,
  craftCost = 0,
  onCraftClick = null,
  onInspectClick = null,
  size = "md",
  revealAnim = "",
  isFounding = false,
  isRecentlyPulled = false,
  isPinned = false,
  onTogglePin = null,
  tiltRef = null,
}) {
  const clipId = useId();
  const localRef = useRef(null);
  const cardRef = tiltRef || localRef;

  const rarityKey = card?.rarity || "common";
  const rarity = RARITY_META[rarityKey] || RARITY_META.common;
  const swatch = getClubSwatch(card?.club);
  const rawNum =
    card?.guernsey &&
    !["TBA", "TBC"].includes(String(card.guernsey).toUpperCase())
      ? String(card.guernsey).replace(/^#/, "")
      : "TBC";
  const isTba = rawNum === "TBC";

  const handleMouseMove = (e) => {
    const el = cardRef.current;
    if (!el || !owned) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * 14;
    const ry = (px - 0.5) * 14;
    el.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
    el.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
    el.style.setProperty("--gx", `${Math.round(px * 100)}%`);
    el.style.setProperty("--gy", `${Math.round(py * 100)}%`);
  };

  const handleMouseLeave = () => {
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--gx", "50%");
    el.style.setProperty("--gy", "30%");
  };

  const guernseySvg = (locked = false) => (
    <div className={`pcard-guernsey-art ${size === "lg" ? "is-lg" : ""}`}>
      {!locked && <PositionMotif pos={card?.pos} />}
      <svg
        viewBox="0 0 24 24"
        className="pcard-guernsey-svg"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <path d={JUMPER_PATH} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} opacity={locked ? 0.35 : 1}>
          <GuernseyPattern code={card?.club} />
        </g>
        <path
          d={JUMPER_PATH}
          fill="none"
          stroke={locked ? "rgba(148,163,184,0.6)" : "rgba(15,23,42,0.55)"}
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
      </svg>
      <span
        className={`pcard-jersey-num ${isTba ? "is-tba" : ""}`}
        aria-label={isTba ? "Guernsey number TBC" : `Guernsey number ${rawNum}`}
      >
        {rawNum}
      </span>
    </div>
  );

  if (!owned) {
    const interactive = typeof onCraftClick === "function";
    const Wrapper = interactive ? "button" : "div";
    return (
      <Wrapper
        type={interactive ? "button" : undefined}
        className={`pcard is-locked is-rarity-${rarityKey} ${interactive ? "is-craftable" : ""}`}
        onClick={interactive ? () => onCraftClick(card) : undefined}
        aria-label={
          interactive
            ? `Craft ${card.name} (${card.club}, ${rarity.label}) for ${craftCost} Draft Tokens`
            : `${card.name} (${card.club}, unowned)`
        }
      >
        <div className="pcard-top-strip">
          <div className="pcard-fut-corner is-locked">
            <strong>{card.ovr}</strong>
            <span>{card.pos || "AFL"}</span>
          </div>
          <span className="pcard-club-tag">{card.club}</span>
        </div>

        {guernseySvg(true)}

        <div className="pcard-body">
          <div className="pcard-name">{card.name}</div>
          <div className="pcard-meta-row">
            <span
              className="pcard-rarity-pill"
              style={{ background: rarity.color, opacity: 0.7 }}
            >
              {rarity.label}
            </span>
          </div>
          <div className="pcard-footer">
            <span>{interactive ? "🔨 Tap to Craft" : "🔒 Locked"}</span>
            <strong>{interactive && craftCost > 0 ? `${craftCost}🪙` : "0×"}</strong>
          </div>
        </div>
      </Wrapper>
    );
  }

  const variantClass =
    variant === "gold_holo"
      ? "is-gold-holo"
      : variant === "silver_foil"
        ? "is-silver-foil"
        : "";

  const inspectable = typeof onInspectClick === "function";
  const Wrapper = inspectable ? "button" : "div";

  return (
    <Wrapper
      ref={cardRef}
      type={inspectable ? "button" : undefined}
      className={`pcard is-owned pcard-tilt is-rarity-${rarityKey} ${variantClass} ${
        size === "lg" ? "is-lg" : ""
      } ${inspectable ? "is-inspectable" : ""} ${revealAnim}`.trim()}
      style={{
        "--pcard-border": rarity.border,
        "--pcard-bg": rarity.bg,
        "--pcard-glow": rarity.glow,
        "--club-primary": swatch.primary,
        "--club-accent": swatch.accent,
        "--club-stripe": swatch.stripe,
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onClick={inspectable ? () => onInspectClick(card) : undefined}
      aria-label={`${card.name}, ${rarity.label} ${card.ovr} OVR ${card.pos || "AFL"}, ${swatch.name}`}
    >
      <div className="pcard-glare" aria-hidden="true" />
      <div
        className="pcard-club-stripe"
        style={{
          background: `linear-gradient(90deg, ${swatch.primary}, ${swatch.accent}, ${swatch.stripe})`,
        }}
      />

      {revealMeta ? (
        <div className="pcard-badge-row">
          {revealMeta.isNew && <span className="pcard-tag is-new">NEW!</span>}
          {revealMeta.isDuplicate && (
            <span className="pcard-tag is-dupe is-dupe-coin">
              {revealMeta.autoScrappedTokens > 0
                ? `+${revealMeta.autoScrappedTokens} 🪙`
                : "Duplicate"}
            </span>
          )}
          {revealMeta.upgradedVariant === "silver_foil" && (
            <span className="pcard-tag is-upgrade">SILVER FOIL UNLOCKED!</span>
          )}
          {revealMeta.upgradedVariant === "gold_holo" && (
            <span className="pcard-tag is-upgrade">GOLD HOLO UNLOCKED!</span>
          )}
        </div>
      ) : (
        isRecentlyPulled && (
          <div className="pcard-badge-row">
            <span className="pcard-tag is-new is-binder-new">NEW</span>
          </div>
        )
      )}

      {/* FUT-Style Top Corner Block (OVR + POS) & Club Tag */}
      <div className="pcard-top-strip">
        <div className="pcard-fut-corner">
          <strong>{card.ovr}</strong>
          <span>{card.pos || "AFL"}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            {onTogglePin && (
              <button
                type="button"
                className={`pcard-pin-star ${isPinned ? "is-pinned" : ""}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePin(card);
                }}
                aria-label={
                  isPinned
                    ? `Unpin ${card.name} from Showcase`
                    : `Pin ${card.name} to Showcase`
                }
                aria-pressed={isPinned}
                title={isPinned ? "Pinned to Showcase" : "Pin to Showcase"}
              >
                {isPinned ? "★" : "☆"}
              </button>
            )}
            <span
              className="pcard-club-tag"
              style={{ background: swatch.primary, color: "#ffffff" }}
            >
              {card.club}
            </span>
          </div>
          {isFounding && (
            <span className="pcard-founding-stamp" title="Founding Collector Edition">
              FOUNDING
            </span>
          )}
        </div>
      </div>

      {/* Club Guernsey Artwork Centrepiece + Position Motif */}
      {guernseySvg(false)}

      <div className="pcard-body">
        <div className="pcard-name">{card.name}</div>

        <div className="pcard-meta-row">
          <span
            className="pcard-rarity-pill"
            style={{ background: rarity.color }}
          >
            {rarity.label}
          </span>
          <span className="pcard-club-mini">{swatch.name}</span>
        </div>

        <div className="pcard-footer">
          <span>{VARIANT_LABELS[variant] || "Base"}</span>
          <span className="pcard-series-stamp">2027 · S1</span>
          <span>
            ×{totalPulled}
            {spareCount > 0 ? ` (${spareCount}s)` : ""}
          </span>
        </div>
      </div>
    </Wrapper>
  );
}
