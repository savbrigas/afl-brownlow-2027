import { useState } from "react";
import {
  CLUB_PACK_ODDS,
  CLUB_PACK_TOKEN_COSTS,
  PACK_SIZE_META,
  buyClubPack,
  getClubSwatch,
  getPackGuaranteeText,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";

const SHOP_SIZES = ["small", "large", "jumbo"];

/**
 * Phase 2 — Club Pack Token Shop UI (POST /api/cards/buy-club).
 * Finalised prices: Small 100 | Large 200 | Jumbo 420 Draft Tokens.
 */
export function TokenShopView({
  playerId,
  summary,
  clubs = [],
  defaultClub = "",
  onPurchased,
  onOpenPacks,
  onToast,
}) {
  const initialClub =
    defaultClub && clubs.includes(defaultClub)
      ? defaultClub
      : clubs[0] || "COL";
  const [selectedClub, setSelectedClub] = useState(initialClub);
  const [buyingSize, setBuyingSize] = useState("");
  const [error, setError] = useState("");
  const [lastBought, setLastBought] = useState(null);

  const draftTokens = summary?.draftTokens ?? 0;
  const byClub = summary?.completion?.byClub || {};
  const sw = getClubSwatch(selectedClub);
  const clubStat = byClub[selectedClub] || { owned: 0, total: 0, pct: 0 };

  const handleBuy = async (size) => {
    if (buyingSize) return;
    const cost = CLUB_PACK_TOKEN_COSTS[size];
    if (draftTokens < cost) return;

    setBuyingSize(size);
    setError("");
    hapticTap(10);
    try {
      const res = await buyClubPack(playerId, { size, clubId: selectedClub });
      setLastBought({
        size,
        clubId: selectedClub,
        clubName: sw.name,
        tokensSpent: res.tokensSpent,
      });
      await onPurchased?.(res);
      onToast?.(
        `🛡️ Bought ${PACK_SIZE_META[size].label} ${sw.name} Club Pack (-${res.tokensSpent}🪙)`
      );
    } catch (err) {
      setError(err?.message || "Could not purchase Club Pack.");
    } finally {
      setBuyingSize("");
    }
  };

  return (
    <div>
      {lastBought && (
        <div className="shop-success-banner">
          <span>
            ✅ <strong>{PACK_SIZE_META[lastBought.size].label} {lastBought.clubName} Club Pack</strong>{" "}
            added to your Pack Queue (-{lastBought.tokensSpent}🪙).
          </span>
          {onOpenPacks && (
            <button
              type="button"
              className="btn btn-p btn-sm"
              onClick={() => {
                hapticTap(8);
                onOpenPacks();
              }}
            >
              🃏 Open Now →
            </button>
          )}
        </div>
      )}

      {error && (
        <div className="err" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          marginBottom: 8,
        }}
      >
        <div>
          <strong style={{ fontSize: 14 }}>
            1. Choose an AFL Club (100% players from that club)
          </strong>
          <div className="sub" style={{ fontSize: 12 }}>
            Selected: <strong>{sw.name} ({selectedClub})</strong> ·{" "}
            {clubStat.owned}/{clubStat.total} owned ({clubStat.pct}%)
          </div>
        </div>
        <span className="cards-pity-pill" title="Current card-based pity counters">
          Epic+ Pity: <strong>{summary?.pity?.cardsSinceEpic ?? 0}/25</strong>
          <span>•</span>
          Legendary: <strong>{summary?.pity?.cardsSinceLegendary ?? 0}/85</strong>
        </span>
      </div>

      {/* 18-Club Selector Grid */}
      <div className="binder-club-tabs" role="radiogroup" aria-label="Select Club Pack club">
        {clubs.map((code) => {
          const cSw = getClubSwatch(code);
          const stat = byClub[code] || { owned: 0, total: 0, pct: 0 };
          return (
            <button
              key={code}
              type="button"
              role="radio"
              aria-checked={selectedClub === code}
              className={`binder-club-tab ${selectedClub === code ? "is-active" : ""}`}
              onClick={() => {
                hapticTap(4);
                setSelectedClub(code);
                setError("");
              }}
              title={`${cSw.name}: ${stat.owned}/${stat.total} (${stat.pct}%)`}
            >
              <div className="binder-club-tab-top">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span
                    className="binder-club-dot"
                    style={{ background: cSw.primary }}
                  />
                  {code}
                </span>
                <span>
                  {stat.owned}/{stat.total}
                </span>
              </div>
              <div className="binder-club-mini-bar">
                <div
                  className="binder-club-mini-fill"
                  style={{
                    width: `${Math.min(100, stat.pct || 0)}%`,
                    background: cSw.primary,
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>

      <div style={{ marginTop: 14 }}>
        <strong style={{ fontSize: 14 }}>
          2. Pick Pack Size for {sw.name}
        </strong>
      </div>

      <div className="shop-pack-grid">
        {SHOP_SIZES.map((size) => {
          const cost = CLUB_PACK_TOKEN_COSTS[size];
          const sMeta = PACK_SIZE_META[size];
          const canAfford = draftTokens >= cost;
          const deficit = Math.max(0, cost - draftTokens);
          const isBuying = buyingSize === size;
          return (
            <div
              key={size}
              className="pack-tile"
              style={{
                background: `linear-gradient(135deg, ${sw.primary} 0%, ${sw.stripe} 100%)`,
              }}
            >
              <div className="pack-tile-head">
                <span>🛡️ {selectedClub} Club Pack</span>
                <span>{sMeta.cards} Cards</span>
              </div>
              <div className="pack-tile-title">
                {sMeta.label} {sw.name} Pack
              </div>
              <div className="pack-tile-sub">
                {getPackGuaranteeText("club", size)}
              </div>
              <button
                type="button"
                className="pack-rip-btn"
                disabled={!canAfford || Boolean(buyingSize)}
                onClick={() => handleBuy(size)}
              >
                {isBuying
                  ? "Purchasing..."
                  : canAfford
                    ? `Buy · ${cost}🪙`
                    : `Need ${deficit} more 🪙 (${cost}🪙)`}
              </button>
            </div>
          );
        })}
      </div>

      {/* Transparent Odds Disclosure */}
      <div className="shop-odds-box">
        <strong>Transparent Club Pack Odds (per base slot):</strong>{" "}
        Common {CLUB_PACK_ODDS.common}% · Uncommon {CLUB_PACK_ODDS.uncommon}% ·
        Rare {CLUB_PACK_ODDS.rare}% · Epic {CLUB_PACK_ODDS.epic}% · Legendary{" "}
        {CLUB_PACK_ODDS.legendary}%. Every card is guaranteed to be a 2027{" "}
        <strong>{sw.name}</strong> player and increments your Epic (25) &amp;
        Legendary (85) pity counters.
      </div>
    </div>
  );
}
