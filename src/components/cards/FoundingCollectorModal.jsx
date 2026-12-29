import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  PACK_SIZE_META,
  PACK_TIER_META,
  claimFoundingCollector,
} from "../../lib/cardsService";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import "./cards.css";

/**
 * Phase 1 — Founding Collector Loyalty Modal (Day-1 Veteran Celebration).
 * Wired to POST /api/cards/loyalty-claim, handles loading & 409 idempotent state,
 * and transitions directly into the Pack-Opening Theatre.
 */
export function FoundingCollectorModal({
  playerId,
  history = {},
  onClaimed,
  onOpenPacks,
  onClose,
}) {
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !claiming) onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [claiming, onClose]);

  const handleClaim = async () => {
    if (claiming) return;
    setClaiming(true);
    setError("");
    hapticTap(10);
    try {
      const data = await claimFoundingCollector(playerId, history);
      setResult(data);
      fireConfetti();
      onClaimed?.(data);
    } catch (err) {
      if (err?.status === 409 || err?.code === "LOYALTY_ALREADY_CLAIMED") {
        setError("Your Founding Collector bundle has already been claimed.");
        onClaimed?.({ alreadyClaimed: true });
      } else {
        setError(err?.message || "Could not claim loyalty bundle right now.");
      }
    } finally {
      setClaiming(false);
    }
  };

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget && !claiming) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet"
        style={{ width: "min(520px, 95vw)" }}
        role="dialog"
        aria-modal="true"
        aria-label="Founding Collector Loyalty Reward"
      >
        <div className="mod-head">
          <div>
            <div className="arc-kicker">2027 PLAYER CARDS LAUNCH</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>
              Founding Collector Reward
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            disabled={claiming}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div className="loyalty-hero">
          <div className="loyalty-badge-pill">🏅 Founding Collector</div>
          <h3 style={{ margin: "10px 0 4px", fontSize: 20, fontWeight: 900 }}>
            {result
              ? `Bundle Claimed (${result.tierBand})!`
              : "Thanks for playing before launch!"}
          </h3>
          <p style={{ margin: 0, fontSize: 13, opacity: 0.92 }}>
            {result
              ? `${result.grantedPacks.length} packs added to your queue${
                  result.tokensGranted > 0
                    ? ` + ${result.tokensGranted} Draft Tokens`
                    : ""
                }.`
              : "Your pre-launch XP, podiums, and clean sweeps unlock an exclusive Founding Collector starter bundle."}
          </p>
        </div>

        {!result ? (
          <>
            <div className="loyalty-list">
              <div className="loyalty-row">
                <span>
                  <strong>🏅 Founding Collector Badge</strong>
                </span>
                <span className="sub">Permanent profile honour</span>
              </div>
              <div className="loyalty-row">
                <span>
                  <strong>📦 Level-Tiered Pack Bundle</strong>
                </span>
                <span className="sub">
                  {history?.level > 0 ? `Lv ${history.level}` : "Based on XP"}
                </span>
              </div>
              <div className="loyalty-row">
                <span>
                  <strong>🏆 Milestone Kickers</strong>
                </span>
                <span className="sub">Podiums · Clean Sweeps · Trophies</span>
              </div>
            </div>

            {error && (
              <div className="err" style={{ marginBottom: 12 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button
                type="button"
                className="btn"
                onClick={onClose}
                disabled={claiming}
              >
                Later
              </button>
              <button
                type="button"
                className="btn btn-p"
                onClick={handleClaim}
                disabled={claiming}
              >
                {claiming ? "Claiming..." : "🎉 Claim Founding Bundle"}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="loyalty-list">
              {result.grantedPacks.map((p) => {
                const tMeta = PACK_TIER_META[p.tier] || PACK_TIER_META.standard;
                const sMeta = PACK_SIZE_META[p.size] || PACK_SIZE_META.small;
                return (
                  <div className="loyalty-row" key={p.packId}>
                    <span>
                      {tMeta.icon}{" "}
                      <strong>
                        {sMeta.label} {tMeta.label}
                      </strong>
                    </span>
                    <span className="sub">{sMeta.cards} cards</span>
                  </div>
                );
              })}
              {result.tokensGranted > 0 && (
                <div className="loyalty-row">
                  <span>
                    🪙 <strong>Draft Tokens</strong>
                  </span>
                  <strong>+{result.tokensGranted}</strong>
                </div>
              )}
              {(result.kickers?.podiumVeteran ||
                result.kickers?.cleanSweep ||
                result.kickers?.trophyHunter) && (
                <div className="loyalty-row">
                  <span>✨ Kickers Unlocked</span>
                  <span className="sub">
                    {[
                      result.kickers.podiumVeteran ? "Podium Veteran" : "",
                      result.kickers.cleanSweep ? "Clean Sweep" : "",
                      result.kickers.trophyHunter ? "Trophy Hunter (+75🪙)" : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={onClose}>
                Close
              </button>
              <button
                type="button"
                className="btn btn-p"
                onClick={() => {
                  hapticTap(8);
                  onOpenPacks?.();
                }}
              >
                🃏 Rip Your Packs Now →
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
