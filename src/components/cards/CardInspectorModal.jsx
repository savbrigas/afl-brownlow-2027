import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  RARITY_META,
  getClubSwatch,
  updatePinnedShowcase,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";
import { PlayerCardTile } from "./PlayerCardTile";
import "./cards.css";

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
 * Zoomed Card Inspector Modal for owned cards in the 18-Club Binder.
 * Displays an enlarged 3D-tilt PlayerCardTile, firstPulledAt, prestige progress bar,
 * and a 1-click Pin / Unpin to Showcase toggle (POST /api/cards/showcase).
 */
export function CardInspectorModal({
  playerId,
  card,
  entry,
  pinnedShowcase = [],
  onShowcaseUpdated,
  onToast,
  onClose,
}) {
  const [savingPin, setSavingPin] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !savingPin) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [savingPin, onClose]);

  if (!card || !entry) return null;

  const sw = getClubSwatch(card.club);
  const rarity = RARITY_META[card.rarity] || RARITY_META.common;
  const prestige = getPrestigeProgress(entry.totalPulled);
  const isPinned = pinnedShowcase.includes(card.id);
  const showcaseFull = !isPinned && pinnedShowcase.length >= 3;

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
        style={{ width: "min(460px, 94vw)" }}
        role="dialog"
        aria-modal="true"
        aria-label={`${card.name} card details`}
      >
        <div className="mod-head">
          <div>
            <div className="arc-kicker">
              {sw.name} · {rarity.label.toUpperCase()}
            </div>
            <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 900 }}>
              {card.name}
            </h2>
          </div>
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

        <div className="inspector-card-stage">
          <PlayerCardTile
            card={card}
            owned
            variant={entry.variant || "base"}
            totalPulled={entry.totalPulled || 1}
            spareCount={entry.spareCount || 0}
            size="lg"
          />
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

        <div className="loyalty-list" style={{ marginTop: 10 }}>
          <div className="loyalty-row">
            <span>First Pulled</span>
            <strong>{formatPulledDate(entry.firstPulledAt)}</strong>
          </div>
          <div className="loyalty-row">
            <span>Lifetime Pulls / Vault Spares</span>
            <strong>
              ×{entry.totalPulled || 1} pulled · {entry.spareCount || 0} spare
            </strong>
          </div>
        </div>

        {error && (
          <div className="err" style={{ marginBottom: 10 }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 8, justifyContent: "space-between", alignItems: "center" }}>
          <span className="sub" style={{ fontSize: 11.5 }}>
            Showcase: {pinnedShowcase.length}/3 pinned
          </span>
          <div style={{ display: "flex", gap: 8 }}>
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
      </div>
    </div>,
    document.body
  );
}
