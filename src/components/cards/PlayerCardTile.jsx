import { RARITY_META, getClubSwatch } from "../../lib/cardsService";
import "./cards.css";

const VARIANT_LABELS = {
  base: "Base",
  silver_foil: "✨ Silver Foil",
  gold_holo: "🌟 Gold Holo",
};

/**
 * IP-safe AFL Player Card Tile.
 * Uses custom club colour bars/swatches, player name, guernsey, position, OVR (max 94),
 * rarity framing, and prestige variant treatments (base / silver_foil / gold_holo).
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
}) {
  const rarity = RARITY_META[card?.rarity] || RARITY_META.common;
  const swatch = getClubSwatch(card?.club);
  const guernseyDisplay =
    card?.guernsey && String(card.guernsey).toUpperCase() !== "TBA"
      ? `#${card.guernsey}`
      : "TBA";

  if (!owned) {
    const interactive = typeof onCraftClick === "function";
    const Wrapper = interactive ? "button" : "div";
    return (
      <Wrapper
        type={interactive ? "button" : undefined}
        className={`pcard is-locked ${interactive ? "is-craftable" : ""}`}
        onClick={interactive ? () => onCraftClick(card) : undefined}
        aria-label={
          interactive
            ? `Craft ${card.name} (${card.club}, ${rarity.label}) for ${craftCost} Draft Tokens`
            : `${card.name} (${card.club}, unowned)`
        }
      >
        <div
          className="pcard-club-bar"
          style={{ background: "#475569", opacity: 0.78 }}
        >
          <span>{card.club}</span>
          <span>{interactive ? "🔨 CRAFT" : "🔒 LOCKED"}</span>
        </div>
        <div
          className="pcard-club-stripe"
          style={{ background: swatch.primary, opacity: 0.5 }}
        />
        <div className="pcard-body">
          <div className="pcard-top-row">
            <div className="pcard-ovr">
              <strong>{card.ovr}</strong>
              <span>OVR</span>
            </div>
            <span className="pcard-guernsey">{guernseyDisplay}</span>
          </div>
          <div className="pcard-name">{card.name}</div>
          <div className="pcard-meta-row">
            <span
              className="pcard-rarity-pill"
              style={{ background: rarity.color, opacity: 0.72 }}
            >
              {rarity.label}
            </span>
            <span className="pcard-pos-pill">{card.pos || "AFL"}</span>
          </div>
          <div className="pcard-footer">
            <span>{interactive ? "Tap to Craft" : "Not yet pulled"}</span>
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

  return (
    <div
      className={`pcard ${variantClass}`}
      style={{
        "--pcard-border": rarity.border,
        "--pcard-bg": rarity.bg,
        "--pcard-glow": rarity.glow,
      }}
      aria-label={`${card.name}, ${rarity.label} ${card.ovr} OVR, ${swatch.name}`}
    >
      <div className="pcard-club-bar" style={{ background: swatch.primary }}>
        <span>{swatch.name}</span>
        <span>{card.club}</span>
      </div>
      <div
        className="pcard-club-stripe"
        style={{
          background: `linear-gradient(90deg, ${swatch.accent}, ${swatch.stripe})`,
        }}
      />

      {revealMeta && (
        <div className="pcard-badge-row">
          {revealMeta.isNew && <span className="pcard-tag is-new">NEW!</span>}
          {revealMeta.isDuplicate && (
            <span className="pcard-tag is-dupe">
              {revealMeta.autoScrappedTokens > 0
                ? `DUPE +${revealMeta.autoScrappedTokens}🪙`
                : "DUPE → VAULT"}
            </span>
          )}
          {revealMeta.upgradedVariant === "silver_foil" && (
            <span className="pcard-tag is-upgrade">✨ FOIL UPGRADE</span>
          )}
          {revealMeta.upgradedVariant === "gold_holo" && (
            <span className="pcard-tag is-upgrade">🌟 HOLO UPGRADE</span>
          )}
          {revealMeta.pityTriggered && (
            <span className="pcard-tag is-pity">
              ⚡ {revealMeta.pityTriggered.toUpperCase()} PITY
            </span>
          )}
        </div>
      )}

      <div className="pcard-body">
        <div className="pcard-top-row">
          <div className="pcard-ovr">
            <strong>{card.ovr}</strong>
            <span>OVR</span>
          </div>
          <span className="pcard-guernsey">{guernseyDisplay}</span>
        </div>

        <div className="pcard-name">{card.name}</div>

        <div className="pcard-meta-row">
          <span
            className="pcard-rarity-pill"
            style={{ background: rarity.color }}
          >
            {rarity.label}
          </span>
          <span className="pcard-pos-pill">{card.pos || "AFL"}</span>
        </div>

        <div className="pcard-footer">
          <span>{VARIANT_LABELS[variant] || "Base"}</span>
          <span>
            ×{totalPulled}
            {spareCount > 0 ? ` (${spareCount} spare)` : ""}
          </span>
        </div>
      </div>
    </div>
  );
}
