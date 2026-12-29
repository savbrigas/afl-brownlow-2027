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
 * IP-safe Collectible AFL Player Card (FUT-style layout + club guernsey centrepiece).
 * Reuses GuernseyPattern & JUMPER_PATH from ClubBadge.jsx; GPU-only 3D tilt & glare.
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
}) {
  const clipId = useId();
  const cardRef = useRef(null);

  const rarityKey = card?.rarity || "common";
  const rarity = RARITY_META[rarityKey] || RARITY_META.common;
  const swatch = getClubSwatch(card?.club);
  const rawNum =
    card?.guernsey && String(card.guernsey).toUpperCase() !== "TBA"
      ? String(card.guernsey).replace(/^#/, "")
      : "TBA";
  const isTba = rawNum === "TBA";

  const handleMouseMove = (e) => {
    const el = cardRef.current;
    if (!el || !owned) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * 14; // -7deg..+7deg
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
        aria-label={isTba ? "Guernsey number TBA" : `Guernsey number ${rawNum}`}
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
      className={`pcard pcard-tilt is-rarity-${rarityKey} ${variantClass} ${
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

      {revealMeta && (
        <div className="pcard-badge-row">
          {revealMeta.isNew && <span className="pcard-tag is-new">NEW!</span>}
          {revealMeta.isDuplicate && (
            <span className="pcard-tag is-dupe">
              {revealMeta.autoScrappedTokens > 0
                ? `+${revealMeta.autoScrappedTokens} Tokens`
                : "Vault +1"}
            </span>
          )}
          {revealMeta.upgradedVariant === "silver_foil" && (
            <span className="pcard-tag is-upgrade">SILVER FOIL UNLOCKED!</span>
          )}
          {revealMeta.upgradedVariant === "gold_holo" && (
            <span className="pcard-tag is-upgrade">GOLD HOLO UNLOCKED!</span>
          )}
          {revealMeta.pityTriggered && (
            <span className="pcard-tag is-pity">
              ⚡ {revealMeta.pityTriggered.toUpperCase()} PITY
            </span>
          )}
        </div>
      )}

      {/* FUT-Style Top Corner Block (OVR + POS) & Club Tag */}
      <div className="pcard-top-strip">
        <div className="pcard-fut-corner">
          <strong>{card.ovr}</strong>
          <span>{card.pos || "AFL"}</span>
        </div>
        <span
          className="pcard-club-tag"
          style={{ background: swatch.primary, color: "#ffffff" }}
        >
          {card.club}
        </span>
      </div>

      {/* Club Guernsey Artwork Centrepiece */}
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
          <span>
            ×{totalPulled}
            {spareCount > 0 ? ` (${spareCount} spare)` : ""}
          </span>
        </div>
      </div>
    </Wrapper>
  );
}
