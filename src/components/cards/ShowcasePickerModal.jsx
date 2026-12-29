import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import roster2027 from "../../data/afl_roster_2027.json";
import {
  RARITY_META,
  RARITY_ORDER,
  getClubSwatch,
  updatePinnedShowcase,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";
import { PlayerCardTile } from "./PlayerCardTile";
import "./cards.css";

const MAX_SHOWCASE = 3;
const RARITY_RANK = Object.fromEntries(RARITY_ORDER.map((r, i) => [r, i]));

/**
 * Phase 3 — Profile Showcase Picker Modal (POST /api/cards/showcase).
 * Lets players pick up to 3 unique owned cards (or clear all) to display on their profile.
 */
export function ShowcasePickerModal({
  playerId,
  summary,
  onSaved,
  onClose,
}) {
  const rosterPlayers = useMemo(() => roster2027.players || [], []);
  const rosterById = useMemo(() => {
    const map = {};
    for (const p of rosterPlayers) map[p.id] = p;
    return map;
  }, [rosterPlayers]);

  const collection = useMemo(() => summary?.collection || {}, [summary]);
  const [selectedIds, setSelectedIds] = useState(() =>
    Array.isArray(summary?.pinnedShowcase)
      ? summary.pinnedShowcase.slice(0, MAX_SHOWCASE)
      : []
  );
  const [rarityFilter, setRarityFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saving, onClose]);

  const ownedCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rosterPlayers
      .filter((p) => {
        const entry = collection[p.id];
        if (!entry || Number(entry.totalPulled) < 1) return false;
        if (rarityFilter !== "all" && p.rarity !== rarityFilter) return false;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.club.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const rDiff =
          (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
        if (rDiff !== 0) return rDiff;
        return (b.ovr || 0) - (a.ovr || 0) || a.name.localeCompare(b.name);
      });
  }, [rosterPlayers, collection, rarityFilter, search]);

  const toggleCard = (cardId) => {
    hapticTap(5);
    setError("");
    setSelectedIds((prev) => {
      if (prev.includes(cardId)) {
        return prev.filter((id) => id !== cardId);
      }
      if (prev.length >= MAX_SHOWCASE) {
        setError(`You can pin at most ${MAX_SHOWCASE} cards. Remove one first to swap.`);
        return prev;
      }
      return [...prev, cardId];
    });
  };

  const handleSave = async (idsToSave = selectedIds) => {
    if (saving) return;
    setSaving(true);
    setError("");
    hapticTap(10);
    try {
      const unique = Array.from(new Set(idsToSave)).slice(0, MAX_SHOWCASE);
      const res = await updatePinnedShowcase(playerId, unique);
      await onSaved?.(res);
      onClose?.();
    } catch (err) {
      setError(err?.message || "Failed to save pinned showcase.");
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      style={{ zIndex: 1250 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet cards-modal-wide"
        role="dialog"
        aria-modal="true"
        aria-label="Edit Pinned Card Showcase"
      >
        <div className="cards-modal-head">
          <div>
            <div className="arc-kicker">PROFILE SHOWCASE</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>
              Pin Up to 3 Favourite Cards ({selectedIds.length}/{MAX_SHOWCASE})
            </h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={saving || selectedIds.length === 0}
              onClick={() => {
                hapticTap(5);
                setSelectedIds([]);
                setError("");
              }}
            >
              Clear All
            </button>
            <button
              type="button"
              className="btn btn-p btn-sm"
              disabled={saving}
              onClick={() => handleSave(selectedIds)}
            >
              {saving ? "Saving..." : "💾 Save Showcase"}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={saving}
              onClick={onClose}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        </div>

        <div className="cards-modal-body">
          {/* Selected 3 Slots Preview */}
          <div className="showcase-picker-slots">
            {[0, 1, 2].map((idx) => {
              const cid = selectedIds[idx];
              const card = cid ? rosterById[cid] : null;
              const entry = cid ? collection[cid] : null;
              if (!card) {
                return (
                  <div key={`slot-${idx}`} className="showcase-slot-card">
                    <span className="sub" style={{ fontSize: 12 }}>
                      Slot #{idx + 1} · Empty
                    </span>
                  </div>
                );
              }
              const sw = getClubSwatch(card.club);
              return (
                <div
                  key={`slot-${idx}`}
                  className="showcase-slot-card"
                  style={{ borderColor: sw.primary }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 900,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {card.name}
                    </div>
                    <div className="sub" style={{ fontSize: 11 }}>
                      {card.club} · {card.ovr} OVR
                      {entry?.variant === "gold_holo"
                        ? " · 🌟 Holo"
                        : entry?.variant === "silver_foil"
                          ? " · ✨ Foil"
                          : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => toggleCard(card.id)}
                    aria-label={`Remove ${card.name} from showcase`}
                  >
                    &times;
                  </button>
                </div>
              );
            })}
          </div>

          {error && (
            <div className="err" style={{ marginBottom: 12 }}>
              {error}
            </div>
          )}

          {/* Filters */}
          <div className="binder-filters">
            <select
              className="inp"
              style={{ width: "auto", minWidth: 130, padding: "6px 10px", fontSize: 12.5 }}
              value={rarityFilter}
              onChange={(e) => setRarityFilter(e.target.value)}
              aria-label="Filter owned cards by rarity"
            >
              <option value="all">All Owned Rarities</option>
              {[...RARITY_ORDER].reverse().map((r) => (
                <option key={r} value={r}>
                  {RARITY_META[r].label}
                </option>
              ))}
            </select>
            <input
              type="search"
              className="inp"
              style={{ flex: 1, minWidth: 160, padding: "6px 10px", fontSize: 12.5 }}
              placeholder="Search your owned players..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search owned players"
            />
          </div>

          {ownedCards.length === 0 ? (
            <div className="sub" style={{ textAlign: "center", padding: "28px 0" }}>
              No owned cards match your filter yet. Rip packs in the Pack Theatre to build your collection!
            </div>
          ) : (
            <div className="binder-grid">
              {ownedCards.map((card) => {
                const entry = collection[card.id];
                const selIdx = selectedIds.indexOf(card.id);
                const isSelected = selIdx >= 0;
                return (
                  <button
                    key={card.id}
                    type="button"
                    className={`showcase-pick-item ${isSelected ? "is-selected" : ""}`}
                    onClick={() => toggleCard(card.id)}
                    aria-pressed={isSelected}
                  >
                    {isSelected && (
                      <span className="showcase-pick-check">#{selIdx + 1} ✓</span>
                    )}
                    <PlayerCardTile
                      card={card}
                      owned
                      variant={entry?.variant || "base"}
                      totalPulled={entry?.totalPulled || 1}
                      spareCount={entry?.spareCount || 0}
                    />
                  </button>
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
