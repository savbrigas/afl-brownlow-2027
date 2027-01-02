import { useId } from "react";
import { GuernseyPattern, JUMPER_PATH } from "../ClubBadge";
import { getClubSwatch } from "../../lib/cardsService";

function shortSurname(fullName) {
  const parts = String(fullName || "").trim().split(/\s+/);
  if (parts.length <= 1) return fullName || "";
  return `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}

/**
 * Tiny IP-safe AFL club guernsey SVG reusing ClubBadge's exact GuernseyPattern & JUMPER_PATH.
 */
export function MiniGuernseyIcon({ club, guernsey, size = 32, hidden = false }) {
  const uid = useId().replace(/:/g, "");
  const clipId = `mg-clip-${uid}`;
  const rawNum =
    guernsey && !["TBA", "TBC"].includes(String(guernsey).toUpperCase())
      ? String(guernsey).replace(/^#/, "")
      : "";

  return (
    <div
      className="mg-jersey-wrap"
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="mg-jersey-svg">
        <defs>
          <clipPath id={clipId}>
            <path d={JUMPER_PATH} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`} opacity={hidden ? 0.25 : 1}>
          {hidden ? (
            <rect width="24" height="24" fill="#334155" />
          ) : (
            <GuernseyPattern code={club} />
          )}
        </g>
        <path
          d={JUMPER_PATH}
          fill="none"
          stroke={hidden ? "rgba(148,163,184,0.5)" : "rgba(15,23,42,0.55)"}
          strokeWidth="0.95"
          strokeLinejoin="round"
        />
      </svg>
      {!hidden && rawNum && <span className="mg-jersey-num">{rawNum}</span>}
    </div>
  );
}

/**
 * #3 — Compact Mini-Guernsey Trading Card for Mini Games (Daily Clash, Weekly Draft, Chase 23-0).
 * Brings Binder/Pack Theatre card aesthetics (club guernsey SVG, rarity borders, foil/holo sheen)
 * into all 5-slot lineups, draft choices, and head-to-head duel arenas.
 */
export function MiniGuernseyCard({
  card,
  slotLabel = "",
  ovrValue = null,
  ovrSuffix = "",
  delta = 0,
  isCaptain = false,
  badgeText = "",
  subText = "",
  size = "md", // "sm" | "md" | "duel"
  selected = false,
  dimmed = false,
  hidden = false,
  footerSlot = null,
  onClick = null,
  disabled = false,
  title = "",
  className = "",
}) {
  const rarity = String(card?.rarity || "common").toLowerCase();
  const variant = String(card?.variant || "base").toLowerCase();
  const swatch = card?.club ? getClubSwatch(card.club) : null;
  const displayOvr = ovrValue != null ? ovrValue : card?.ovr ?? "—";
  const deltaNum = Number(delta) || 0;
  const deltaTxt =
    deltaNum > 0 ? `+${deltaNum}` : deltaNum < 0 ? `${deltaNum}` : "";
  const Wrapper = typeof onClick === "function" ? "button" : "div";

  return (
    <Wrapper
      type={typeof onClick === "function" ? "button" : undefined}
      onClick={onClick || undefined}
      disabled={typeof onClick === "function" ? disabled : undefined}
      title={title || undefined}
      className={[
        "mg-card",
        `is-rarity-${hidden ? "hidden" : rarity}`,
        variant === "gold_holo"
          ? "is-holo"
          : variant === "silver_foil"
            ? "is-foil"
            : "",
        `is-size-${size}`,
        selected ? "is-selected" : "",
        dimmed ? "is-dimmed" : "",
        isCaptain ? "is-captain" : "",
        typeof onClick === "function" && !disabled ? "is-interactive" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      style={
        swatch && !hidden
          ? {
              "--mg-primary": swatch.primary,
              "--mg-accent": swatch.accent || swatch.primary,
            }
          : undefined
      }
    >
      <div className="mg-card-top">
        {slotLabel && <span className="mg-slot-pill">{slotLabel}</span>}
        <span className="mg-ovr-pill">
          <strong>{hidden ? "—" : displayOvr}</strong>
          {!hidden && ovrSuffix && <small className="mg-ovr-sfx">{ovrSuffix}</small>}
          {!hidden && deltaTxt && (
            <small className={`mg-delta ${deltaNum > 0 ? "is-pos" : "is-neg"}`}>
              {deltaTxt}
            </small>
          )}
        </span>
      </div>

      {isCaptain && !hidden && (
        <span className="mg-cap-badge" title="Captain Boost Active">
          👑 C
        </span>
      )}

      {badgeText && !hidden && (
        <span className="mg-extra-badge">{badgeText}</span>
      )}

      <div className="mg-card-art">
        <MiniGuernseyIcon
          club={card?.club}
          guernsey={card?.guernsey}
          size={size === "sm" ? 30 : size === "duel" ? 36 : 38}
          hidden={hidden}
        />
      </div>

      <div className="mg-card-name">
        {hidden
          ? "???"
          : size === "duel"
            ? shortSurname(card?.name)
            : card?.name || "Unknown"}
      </div>

      <div className="mg-card-sub">
        {hidden
          ? "Rival Card"
          : subText || `${card?.club || ""} · ${card?.pos || ""}`}
      </div>

      {footerSlot}
    </Wrapper>
  );
}
