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
  const [step, setStep] = useState("intro"); // intro | bonus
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
        aria-label={
          step === "intro" && !result
            ? "New Mode: 2027 Player Cards"
            : "Founding Collector Loyalty Reward"
        }
      >
        <div className="mod-head">
          <div>
            <div className="arc-kicker">
              {result
                ? "2027 PLAYER CARDS"
                : step === "intro"
                  ? "NEW MODE · 1 OF 2"
                  : "FOUNDING BONUS · 2 OF 2"}
            </div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>
              {result
                ? "Bundle Claimed!"
                : step === "intro"
                  ? "Player Cards & Packs Have Arrived"
                  : "Founding Collector Reward"}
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

        {/* STEP 1: Concise New Mode Intro */}
        {!result && step === "intro" && (
          <>
            <div className="loyalty-hero is-intro">
              <div className="loyalty-badge-pill">🃏 Season 2027 · 897 Players</div>
              <h3 style={{ margin: "9px 0 4px", fontSize: 19, fontWeight: 900 }}>
                Collect all 18 AFL clubs — just by playing.
              </h3>
              <p style={{ margin: 0, fontSize: 12.5, opacity: 0.92 }}>
                Every game you play in Footy Daily Arcade now earns sealed Player
                Card Packs and Draft Tokens.
              </p>
            </div>

            <div className="loyalty-intro-list">
              <div className="loyalty-intro-item">
                <span className="loyalty-intro-ico" aria-hidden="true">📦</span>
                <div>
                  <strong>Play &amp; Earn Packs</strong>
                  <p>
                    Finish 3+ daily games, hit a 12-for-12 sweep, level up, or
                    podium to earn Standard, Gold &amp; Elite packs.
                  </p>
                </div>
              </div>
              <div className="loyalty-intro-item">
                <span className="loyalty-intro-ico" aria-hidden="true">✨</span>
                <div>
                  <strong>Build Your 18-Club Binder</strong>
                  <p>
                    Duplicates upgrade cards to <strong>Silver Foil</strong> (3+)
                    &amp; <strong>Gold Holo</strong> (6+) and auto-convert into{" "}
                    <strong>+🪙 Draft Tokens</strong> for Club Packs &amp;
                    crafting.
                  </p>
                </div>
              </div>
              <div className="loyalty-intro-item">
                <span className="loyalty-intro-ico" aria-hidden="true">⭐</span>
                <div>
                  <strong>Pin Your Showcase</strong>
                  <p>
                    Display your 3 favourite cards right on your player profile.
                  </p>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="btn" onClick={onClose}>
                Later
              </button>
              <button
                type="button"
                className="btn btn-p"
                onClick={() => {
                  hapticTap(8);
                  setStep("bonus");
                }}
              >
                See My Founding Bonus &rarr;
              </button>
            </div>
          </>
        )}

        {/* STEP 2: Founding Collector Bonus Claim */}
        {!result && step === "bonus" && (
          <>
            <div className="loyalty-hero">
              <div className="loyalty-badge-pill">🏅 Founding Collector</div>
              <h3 style={{ margin: "10px 0 4px", fontSize: 19, fontWeight: 900 }}>
                Thanks for playing before launch!
              </h3>
              <p style={{ margin: 0, fontSize: 12.5, opacity: 0.92 }}>
                Your pre-launch XP, podiums, and clean sweeps unlock an exclusive
                Founding Collector starter bundle.
              </p>
            </div>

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

            <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  hapticTap(4);
                  setStep("intro");
                }}
                disabled={claiming}
              >
                &larr; Back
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
        )}

        {/* STEP 3: Claimed Summary -> Open Packs */}
        {result && (
          <>
            <div className="loyalty-hero">
              <div className="loyalty-badge-pill">🏅 Founding Collector</div>
              <h3 style={{ margin: "10px 0 4px", fontSize: 19, fontWeight: 900 }}>
                Bundle Claimed ({result.tierBand})!
              </h3>
              <p style={{ margin: 0, fontSize: 12.5, opacity: 0.92 }}>
                {result.grantedPacks.length} packs added to your queue
                {result.tokensGranted > 0
                  ? ` + ${result.tokensGranted} Draft Tokens`
                  : ""}
                .
              </p>
            </div>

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
