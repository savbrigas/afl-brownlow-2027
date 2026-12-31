import { useState } from "react";
import { GuernseyPattern, JUMPER_PATH } from "../ClubBadge";
import {
  CLUB_PACK_ODDS,
  CLUB_PACK_TOKEN_COSTS,
  LUCKY_DIP_TOKEN_COST,
  PACK_SIZE_META,
  buyClubPack,
  getClubSwatch,
  getPackGuaranteeText,
  openLuckyDipChoice,
} from "../../lib/cardsService";
import {
  playErrorBuzz,
  playShopPurchase,
  playUiClick,
} from "../../lib/cardsSoundEngine";
import { hapticTap } from "../../lib/haptics";

const SHOP_SIZES = ["small", "large", "jumbo"];

const SIZE_TIER_ACCENT = {
  small: { label: "3 CARDS", badgeBg: "rgba(15, 23, 42, 0.45)" },
  large: { label: "6 CARDS", badgeBg: "rgba(37, 99, 235, 0.65)" },
  jumbo: { label: "10 CARDS", badgeBg: "rgba(217, 119, 6, 0.78)" },
};

/**
 * Phase 2 + #17 — Club Pack & Lucky Dip Choice Pack Token Shop UI.
 * Finalised prices: Small 100 | Large 200 | Jumbo 420 | Lucky Dip 150 Draft Tokens.
 */
export function TokenShopView({
  playerId,
  summary,
  clubs = [],
  defaultClub = "",
  onPurchased,
  onOpenPacks,
  onOpenLuckyDip,
  onToast,
}) {
  const initialClub =
    defaultClub && clubs.includes(defaultClub)
      ? defaultClub
      : clubs[0] || "COL";
  const [selectedClub, setSelectedClub] = useState(initialClub);
  const [buyingSize, setBuyingSize] = useState("");
  const [buyingLuckyDip, setBuyingLuckyDip] = useState(false);
  const [error, setError] = useState("");
  const [lastBought, setLastBought] = useState(null);

  const draftTokens = summary?.draftTokens ?? 0;
  const byClub = summary?.completion?.byClub || {};
  const sw = getClubSwatch(selectedClub);
  const clubStat = byClub[selectedClub] || { owned: 0, total: 0, pct: 0 };
  const hasPendingLuckyDip = Boolean(summary?.pendingLuckyDip?.candidates?.length);

  const handleBuy = async (size) => {
    if (buyingSize || buyingLuckyDip) return;
    const cost = CLUB_PACK_TOKEN_COSTS[size];
    if (draftTokens < cost) {
      playErrorBuzz();
      return;
    }

    setBuyingSize(size);
    setError("");
    hapticTap(10);
    try {
      const res = await buyClubPack(playerId, { size, clubId: selectedClub });
      playShopPurchase();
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
      playErrorBuzz();
      setError(err?.message || "Could not purchase Club Pack.");
    } finally {
      setBuyingSize("");
    }
  };

  const handleBuyLuckyDip = async () => {
    if (buyingLuckyDip || buyingSize) return;
    if (!hasPendingLuckyDip && draftTokens < LUCKY_DIP_TOKEN_COST) {
      playErrorBuzz();
      return;
    }
    setBuyingLuckyDip(true);
    setError("");
    hapticTap(10);
    try {
      const res = await openLuckyDipChoice(playerId, { buyWithTokens: true });
      if (!res.resumed) playShopPurchase();
      await onPurchased?.(res);
      onOpenLuckyDip?.(res.pendingLuckyDip);
    } catch (err) {
      playErrorBuzz();
      setError(err?.message || "Could not open Lucky Dip Choice Pack.");
    } finally {
      setBuyingLuckyDip(false);
    }
  };

  return (
    <div>
      {/* #17 — Featured Lucky Dip 1-of-3 Choice Pack */}
      <div className="lucky-dip-shop-card">
        <div className="lucky-dip-shop-info">
          <div className="lucky-dip-shop-kicker">🎲 PICK 1 OF 3 · FAVOURS UNOWNED</div>
          <div className="lucky-dip-shop-title">Lucky Dip Choice Pack (Rare+)</div>
          <div className="lucky-dip-shop-sub">
            Reveal 3 Rare, Epic, or Legendary players and pick the 1 you need most for your Binder!
          </div>
        </div>
        <button
          type="button"
          className={`shop-foil-buy-btn ${
            hasPendingLuckyDip || draftTokens >= LUCKY_DIP_TOKEN_COST
              ? "is-ready"
              : "is-locked"
          }`}
          disabled={
            buyingLuckyDip ||
            Boolean(buyingSize) ||
            (!hasPendingLuckyDip && draftTokens < LUCKY_DIP_TOKEN_COST)
          }
          onClick={handleBuyLuckyDip}
        >
          {buyingLuckyDip ? (
            <span>Opening…</span>
          ) : hasPendingLuckyDip ? (
            <>
              <strong>Resume</strong>
              <span>Pick 1/3</span>
            </>
          ) : draftTokens >= LUCKY_DIP_TOKEN_COST ? (
            <>
              <strong>Open</strong>
              <span>{LUCKY_DIP_TOKEN_COST}🪙</span>
            </>
          ) : (
            <>
              <strong>{LUCKY_DIP_TOKEN_COST}🪙</strong>
              <small>Need {LUCKY_DIP_TOKEN_COST - draftTokens} more</small>
            </>
          )}
        </button>
      </div>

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
                playUiClick();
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

      <div style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 14 }}>
          1. Choose an AFL Club (100% players from that club)
        </strong>
        <div className="sub" style={{ fontSize: 12 }}>
          Selected: <strong>{sw.name} ({selectedClub})</strong> ·{" "}
          {clubStat.owned}/{clubStat.total} owned ({clubStat.pct}%)
        </div>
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

      <div className="shop-pack-stack">
        {SHOP_SIZES.map((size) => {
          const cost = CLUB_PACK_TOKEN_COSTS[size];
          const sMeta = PACK_SIZE_META[size];
          const accent = SIZE_TIER_ACCENT[size];
          const canAfford = draftTokens >= cost;
          const deficit = Math.max(0, cost - draftTokens);
          const isBuying = buyingSize === size;
          const clipId = `shop-pack-j-${selectedClub}-${size}`;

          return (
            <div
              key={size}
              className={`shop-foil-pack is-size-${size}`}
              style={{
                "--pack-c1": sw.primary,
                "--pack-c2": sw.stripe || sw.primary,
              }}
            >
              {/* Physical mini foil pack sleeve */}
              <div className="shop-foil-sleeve" aria-hidden="true">
                <span className="shop-foil-crimp is-top" />
                <svg
                  className="shop-foil-jumper"
                  viewBox="0 0 100 100"
                  width="36"
                  height="36"
                >
                  <defs>
                    <clipPath id={clipId}>
                      <path d={JUMPER_PATH} />
                    </clipPath>
                  </defs>
                  <g clipPath={`url(#${clipId})`}>
                    <GuernseyPattern code={selectedClub} />
                  </g>
                  <path
                    d={JUMPER_PATH}
                    fill="none"
                    stroke="rgba(255,255,255,0.55)"
                    strokeWidth="2.5"
                  />
                </svg>
                <span
                  className="shop-foil-count"
                  style={{ background: accent.badgeBg }}
                >
                  {sMeta.cards}
                </span>
                <span className="shop-foil-crimp is-bottom" />
              </div>

              {/* Pack Info */}
              <div className="shop-foil-body">
                <div className="shop-foil-meta">
                  <span className="shop-foil-club-pill">{selectedClub} CLUB</span>
                  <span className="shop-foil-cards-pill">{accent.label}</span>
                </div>
                <div className="shop-foil-title">
                  {sMeta.label} {sw.name} Pack
                </div>
                <div className="shop-foil-sub">
                  {getPackGuaranteeText("club", size)}
                </div>
              </div>

              {/* Compact uniform action CTA */}
              <div className="shop-foil-cta">
                <button
                  type="button"
                  className={`shop-foil-buy-btn ${canAfford ? "is-ready" : "is-locked"}`}
                  disabled={!canAfford || Boolean(buyingSize)}
                  onClick={() => handleBuy(size)}
                >
                  {isBuying ? (
                    <span>Buying...</span>
                  ) : canAfford ? (
                    <>
                      <strong>Buy</strong>
                      <span>{cost}🪙</span>
                    </>
                  ) : (
                    <>
                      <strong>{cost}🪙</strong>
                      <small>Need {deficit} more</small>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Club Pack Odds */}
      <div className="shop-odds-box">
        <strong>Club Pack Odds (per base slot):</strong>{" "}
        Common {CLUB_PACK_ODDS.common}% · Uncommon {CLUB_PACK_ODDS.uncommon}% ·
        Rare {CLUB_PACK_ODDS.rare}% · Epic {CLUB_PACK_ODDS.epic}% · Legendary{" "}
        {CLUB_PACK_ODDS.legendary}%. Every card is guaranteed to be a 2027{" "}
        <strong>{sw.name}</strong> player.
      </div>
    </div>
  );
}
