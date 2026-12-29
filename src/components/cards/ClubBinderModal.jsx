import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import roster2027 from "../../data/afl_roster_2027.json";
import {
  RARITY_META,
  RARITY_ORDER,
  getClubSwatch,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";
import { PlayerCardTile } from "./PlayerCardTile";
import "./cards.css";

const RARITY_RANK = Object.fromEntries(
  RARITY_ORDER.map((r, i) => [r, i])
);

/**
 * Phase 1 — 18-Club Binder (Collection Album).
 * Powered by GET /api/cards/summary and src/data/afl_roster_2027.json.
 */
export function ClubBinderModal({
  summary,
  onOpenPacks,
  onClose,
}) {
  const clubs = useMemo(() => {
    const set = new Set((roster2027.players || []).map((p) => p.club));
    return Array.from(set).sort();
  }, []);

  const [selectedClub, setSelectedClub] = useState("ALL");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [ownedFilter, setOwnedFilter] = useState("all"); // all | owned | missing
  const [search, setSearch] = useState("");

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const collection = useMemo(() => summary?.collection || {}, [summary]);
  const completion = summary?.completion || {
    ownedUnique: 0,
    totalRoster: (roster2027.players || []).length,
    completionPct: 0,
    totalSpareCount: 0,
    byRarity: {},
    byClub: {},
  };
  const unopenedCount = summary?.unopenedPacks?.length || 0;

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (roster2027.players || [])
      .filter((p) => {
        if (selectedClub !== "ALL" && p.club !== selectedClub) return false;
        if (rarityFilter !== "all" && p.rarity !== rarityFilter) return false;
        const isOwned = Boolean(collection[p.id] && collection[p.id].totalPulled >= 1);
        if (ownedFilter === "owned" && !isOwned) return false;
        if (ownedFilter === "missing" && isOwned) return false;
        if (q && !p.name.toLowerCase().includes(q) && !p.club.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ownedA = collection[a.id]?.totalPulled >= 1 ? 1 : 0;
        const ownedB = collection[b.id]?.totalPulled >= 1 ? 1 : 0;
        if (ownedB !== ownedA) return ownedB - ownedA;
        const rDiff = (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
        if (rDiff !== 0) return rDiff;
        return (b.ovr || 0) - (a.ovr || 0) || a.name.localeCompare(b.name);
      });
  }, [collection, ownedFilter, rarityFilter, search, selectedClub]);

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet cards-modal-wide"
        role="dialog"
        aria-modal="true"
        aria-label="2027 AFL 18-Club Binder"
      >
        <div className="cards-modal-head">
          <div>
            <div className="arc-kicker">
              SEASON {summary?.season || "2027"} COLLECTION
            </div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>
              18-Club Player Binder
            </h2>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {onOpenPacks && (
              <button
                type="button"
                className={`btn btn-sm ${unopenedCount > 0 ? "btn-p" : ""}`}
                onClick={() => {
                  hapticTap(6);
                  onOpenPacks();
                }}
              >
                🃏 Packs{unopenedCount > 0 ? ` (${unopenedCount})` : ""}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        </div>

        <div className="cards-modal-body">
          {/* Overall Completion Header */}
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "baseline",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 15 }}>
                Overall Collection: {completion.ownedUnique} /{" "}
                {completion.totalRoster} ({completion.completionPct}%)
              </strong>
              <span className="sub" style={{ fontSize: 12 }}>
                🪙 {summary?.draftTokens ?? 0} Draft Tokens · 📦{" "}
                {completion.totalSpareCount ?? 0} spares in Vault
                {summary?.badges?.includes("founding_collector")
                  ? " · 🏅 Founding Collector"
                  : ""}
              </span>
            </div>
            <div className="binder-progress-bar">
              <div
                className="binder-progress-fill"
                style={{ width: `${Math.min(100, completion.completionPct || 0)}%` }}
              />
            </div>
          </div>

          {/* Rarity Breakdown Chips */}
          <div className="cards-stats-strip">
            {[...RARITY_ORDER].reverse().map((r) => {
              const rMeta = RARITY_META[r];
              const stat = completion.byRarity?.[r] || { owned: 0, total: 0 };
              return (
                <button
                  key={r}
                  type="button"
                  className="cards-stat-chip"
                  style={{
                    cursor: "pointer",
                    borderColor: rarityFilter === r ? rMeta.color : undefined,
                  }}
                  onClick={() => {
                    hapticTap(4);
                    setRarityFilter((prev) => (prev === r ? "all" : r));
                  }}
                >
                  <span
                    className="binder-club-dot"
                    style={{ background: rMeta.color }}
                  />
                  <span>{rMeta.label}:</span>
                  <strong>
                    {stat.owned}/{stat.total}
                  </strong>
                </button>
              );
            })}
          </div>

          {/* 18-Club Selector Tabs */}
          <div className="binder-club-tabs" role="tablist" aria-label="AFL Clubs">
            <button
              type="button"
              role="tab"
              aria-selected={selectedClub === "ALL"}
              className={`binder-club-tab ${selectedClub === "ALL" ? "is-active" : ""}`}
              onClick={() => {
                hapticTap(4);
                setSelectedClub("ALL");
              }}
            >
              <div className="binder-club-tab-top">
                <span>ALL 18</span>
                <span>
                  {completion.ownedUnique}/{completion.totalRoster}
                </span>
              </div>
              <div className="binder-club-mini-bar">
                <div
                  className="binder-club-mini-fill"
                  style={{
                    width: `${Math.min(100, completion.completionPct || 0)}%`,
                    background: "#2563eb",
                  }}
                />
              </div>
            </button>

            {clubs.map((code) => {
              const sw = getClubSwatch(code);
              const cStat = completion.byClub?.[code] || {
                owned: 0,
                total: 0,
                pct: 0,
              };
              return (
                <button
                  key={code}
                  type="button"
                  role="tab"
                  aria-selected={selectedClub === code}
                  className={`binder-club-tab ${selectedClub === code ? "is-active" : ""}`}
                  onClick={() => {
                    hapticTap(4);
                    setSelectedClub(code);
                  }}
                  title={`${sw.name}: ${cStat.owned} of ${cStat.total} (${cStat.pct}%)`}
                >
                  <div className="binder-club-tab-top">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <span
                        className="binder-club-dot"
                        style={{ background: sw.primary }}
                      />
                      {code}
                    </span>
                    <span>
                      {cStat.owned}/{cStat.total}
                    </span>
                  </div>
                  <div className="binder-club-mini-bar">
                    <div
                      className="binder-club-mini-fill"
                      style={{
                        width: `${Math.min(100, cStat.pct || 0)}%`,
                        background: sw.primary,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Filters */}
          <div className="binder-filters">
            <div className="seg">
              {[
                { id: "all", label: "All" },
                { id: "owned", label: "Owned" },
                { id: "missing", label: "Missing" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={ownedFilter === opt.id ? "active" : ""}
                  onClick={() => {
                    hapticTap(4);
                    setOwnedFilter(opt.id);
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <select
              className="inp"
              style={{ width: "auto", minWidth: 130, padding: "6px 10px", fontSize: 12.5 }}
              value={rarityFilter}
              onChange={(e) => setRarityFilter(e.target.value)}
              aria-label="Filter by rarity"
            >
              <option value="all">All Rarities</option>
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
              placeholder="Search player name..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search player name"
            />
          </div>

          {/* Player Card Grid */}
          {filteredPlayers.length === 0 ? (
            <div className="sub" style={{ textAlign: "center", padding: "28px 0" }}>
              No players match your current filter.
            </div>
          ) : (
            <div className="binder-grid">
              {filteredPlayers.map((card) => {
                const entry = collection[card.id];
                const isOwned = Boolean(entry && entry.totalPulled >= 1);
                return (
                  <PlayerCardTile
                    key={card.id}
                    card={card}
                    owned={isOwned}
                    variant={entry?.variant || "base"}
                    totalPulled={entry?.totalPulled || 0}
                    spareCount={entry?.spareCount || 0}
                  />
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
