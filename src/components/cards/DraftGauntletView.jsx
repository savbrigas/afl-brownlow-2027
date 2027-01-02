import { useEffect, useMemo, useState } from "react";
import {
  RARITY_META,
  fetchDraftGauntletBoard,
  getClubSwatch,
  playDraftGauntlet,
} from "../../lib/cardsService";
import {
  playClashVictory,
  playSquadSlot,
} from "../../lib/cardsSoundEngine";
import { hapticTap } from "../../lib/haptics";

function normPos(pos) {
  const p = String(pos || "MID").toUpperCase();
  if (p.includes("RUC")) return "RUC";
  if (p.includes("DEF")) return "DEF";
  if (p.includes("FWD")) return "FWD";
  return "MID";
}

/**
 * #12 — Weekly "Draft Gauntlet" Mini-Mode.
 * 5 rounds of Pick 1-of-3 random 2027 AFL players → 3-match Knockout Gauntlet.
 * Low economy-safe rewards: 3-0 = Small Standard Pack + 10 🪙 | 2-1 = 15 🪙 | 1-2 = 10 🪙 | 0-3 = 5 🪙.
 */
export function DraftGauntletView({
  playerId,
  onComplete,
  onOpenPacks,
  onToast,
}) {
  const [board, setBoard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [retrySeq, setRetrySeq] = useState(0);
  const [picks, setPicks] = useState([null, null, null, null, null]);
  const [activeRound, setActiveRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    if (!playerId) {
      setLoading(false);
      return undefined;
    }
    setLoading(true);
    setLoadError("");
    fetchDraftGauntletBoard(playerId)
      .then((res) => {
        if (!active) return;
        setBoard(res);
        if (res?.lastResult) setResult(res.lastResult);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err?.message || "Could not load Draft Gauntlet.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [playerId, retrySeq]);

  const draftStats = useMemo(() => {
    const chosen = picks.filter(Boolean);
    const clubCounts = {};
    const posSet = new Set();
    let basePower = 0;
    for (const c of chosen) {
      basePower += c.ovr || 70;
      clubCounts[c.club] = (clubCounts[c.club] || 0) + 1;
      posSet.add(normPos(c.pos));
    }
    const maxClub = chosen.length ? Math.max(...Object.values(clubCounts)) : 0;
    const synergyBonus = maxClub >= 3 ? 12 : maxClub === 2 ? 6 : 0;
    const balanceBonus = posSet.size >= 4 ? 8 : posSet.size === 3 ? 4 : 0;
    return {
      count: chosen.length,
      basePower,
      synergyBonus,
      balanceBonus,
      totalPower: basePower + synergyBonus + balanceBonus,
    };
  }, [picks]);

  const handleSelectOption = (roundIdx, opt) => {
    hapticTap(7);
    playSquadSlot();
    setPicks((prev) => {
      const next = [...prev];
      next[roundIdx] = opt;
      return next;
    });
    if (roundIdx < 4) {
      setActiveRound(roundIdx + 1);
    }
  };

  const handleRunGauntlet = async () => {
    if (busy || draftStats.count < 5) return;
    setBusy(true);
    hapticTap(10);
    try {
      const res = await playDraftGauntlet(
        playerId,
        picks.map((p) => p.id)
      );
      setResult(res.result);
      setBoard((prev) => ({
        ...(prev || {}),
        playedThisWeek: true,
        lastResult: res.result,
      }));
      if (res.result?.isChampion) {
        playClashVictory();
        onToast?.(
          `🏆 Draft Gauntlet Champion (3-0)! +${res.result.tokensEarned} 🪙 & 1 Small Standard Pack!`,
          "ok"
        );
      } else {
        playClashVictory(false);
        onToast?.(
          `📋 Draft Gauntlet complete (${res.result?.wins}-${res.result?.losses})! +${res.result?.tokensEarned || 5} 🪙 earned.`,
          "info"
        );
      }
      await onComplete?.();
    } catch (err) {
      onToast?.(err?.message || "Could not run Draft Gauntlet.", "err");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="clash-empty-card">
        <div className="sub">Loading this week&apos;s Draft Gauntlet...</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="clash-empty-card">
        <div style={{ fontWeight: 800, marginBottom: 6 }}>
          Could not load Weekly Draft Gauntlet
        </div>
        <div className="sub" style={{ fontSize: 12, marginBottom: 10 }}>
          {loadError}
        </div>
        <button
          type="button"
          className="btn btn-sm btn-p"
          onClick={() => setRetrySeq((n) => n + 1)}
        >
          Retry
        </button>
      </div>
    );
  }

  const currentRoundObj = board?.rounds?.[activeRound] || null;

  return (
    <div className="clash-wrap">
      <div className="clash-header-card">
        <div>
          <div style={{ fontWeight: 900, fontSize: 16 }}>
            📋 Weekly Draft Gauntlet
          </div>
          <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
            Draft 5 players (1-of-3 each round) from the full 2027 AFL pool — even cards you
            don&apos;t own yet — then battle a 3-match Knockout Gauntlet!
          </div>
          <div className="sub" style={{ fontSize: 11.5, marginTop: 4, opacity: 0.85 }}>
            Rewards (1/week): <strong>3–0</strong> = Small Standard Pack + 10 🪙 ·{" "}
            <strong>2–1</strong> = 15 🪙 · <strong>1–2</strong> = 10 🪙 ·{" "}
            <strong>0–3</strong> = 5 🪙
          </div>
        </div>
        {!result && (
          <button
            type="button"
            className="btn btn-sm btn-p"
            disabled={draftStats.count < 5 || busy}
            onClick={handleRunGauntlet}
          >
            {busy
              ? "Battling..."
              : draftStats.count < 5
                ? `Draft ${5 - draftStats.count} More`
                : "⚔️ Enter 3-Match Gauntlet"}
          </button>
        )}
      </div>

      {/* Live Synergy & Power Strip */}
      {!result && (
        <div className="clash-mods-strip">
          <span className="clash-mod-pill is-mastery">
            ⚡ Team Power: <strong>{draftStats.totalPower}</strong>
          </span>
          <span
            className={`clash-mod-pill ${draftStats.synergyBonus > 0 ? "is-synergy" : "is-hint"}`}
          >
            🤝 Club Synergy:{" "}
            {draftStats.synergyBonus > 0
              ? `+${draftStats.synergyBonus}`
              : "2 same club = +6 · 3+ = +12"}
          </span>
          <span
            className={`clash-mod-pill ${draftStats.balanceBonus > 0 ? "is-club" : "is-hint"}`}
          >
            🧭 Pos Balance:{" "}
            {draftStats.balanceBonus > 0
              ? `+${draftStats.balanceBonus}`
              : "3 pos = +4 · 4 pos = +8"}
          </span>
        </div>
      )}

      {/* Results View */}
      {result ? (
        <div className="draft-results-wrap">
          <div
            className={`clash-final-banner ${result.isChampion ? "is-win" : ""}`}
            style={{ marginTop: 0 }}
          >
            <div>
              <strong style={{ fontSize: 16 }}>
                {result.isChampion
                  ? "🏆 3–0 DRAFT GAUNTLET CHAMPION!"
                  : `📋 Finished ${result.wins}–${result.losses} this week`}
              </strong>
              <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
                Team Power {result.totalUserPower} (Base {result.baseTeamPower}
                {result.synergyBonus > 0 ? ` + ${result.synergyBonus} Synergy` : ""}
                {result.balanceBonus > 0 ? ` + ${result.balanceBonus} Balance` : ""}) · Earned{" "}
                <strong>+{result.tokensEarned} 🪙</strong>
                {result.bonusPackGranted ? " + 1 Small Standard Pack" : ""}
              </div>
            </div>
            {result.bonusPackGranted && onOpenPacks && (
              <button
                type="button"
                className="btn btn-sm btn-p"
                onClick={onOpenPacks}
              >
                🃏 Open Pack
              </button>
            )}
          </div>

          <div className="clash-rounds-grid">
            {(result.matches || []).map((m) => (
              <div
                key={m.stage}
                className={`clash-round-card ${m.won ? "is-win" : "is-loss"}`}
              >
                <div className="clash-round-head">
                  <span>{m.name}</span>
                  <span className={`clash-outcome-pill ${m.won ? "is-win" : "is-loss"}`}>
                    {m.won ? "WIN" : "LOSS"}
                  </span>
                </div>
                <div className="clash-duel-row">
                  <div className="clash-duel-side">
                    <div className="clash-duel-name">Your Draft 5</div>
                    <div className="clash-duel-power">{m.userScore}</div>
                  </div>
                  <span className="clash-vs-tag">VS</span>
                  <div className="clash-duel-side">
                    <div className="clash-duel-name">{m.oppName}</div>
                    <div className="clash-duel-power">{m.oppScore}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {Array.isArray(result.drafted) && result.drafted.length > 0 && (
            <div className="draft-picked-strip">
              {result.drafted.map((c, idx) => {
                const sw = getClubSwatch(c.club);
                return (
                  <div key={c.id} className="draft-picked-chip">
                    <span
                      className="draft-picked-bar"
                      style={{
                        background: `linear-gradient(90deg, ${sw.primary}, ${sw.accent})`,
                      }}
                    />
                    <span className="draft-picked-rnd">R{idx + 1}</span>
                    <strong>{c.name}</strong>
                    <small>
                      {c.club} · {c.pos} · {c.ovr}
                    </small>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* 5 Round Stepper / Drafted Slots */}
          <div className="clash-lineup-grid">
            {[0, 1, 2, 3, 4].map((idx) => {
              const p = picks[idx];
              const sw = p ? getClubSwatch(p.club) : null;
              return (
                <button
                  key={idx}
                  type="button"
                  className={`clash-slot-card ${p ? "is-filled" : ""} ${
                    activeRound === idx ? "is-boosted" : ""
                  }`}
                  onClick={() => {
                    hapticTap(5);
                    setActiveRound(idx);
                  }}
                >
                  <span className="clash-slot-pos">R{idx + 1}</span>
                  {p ? (
                    <>
                      <span
                        className="clash-slot-bar"
                        style={{
                          background: `linear-gradient(90deg, ${sw.primary}, ${sw.accent})`,
                        }}
                      />
                      <span className="clash-slot-pwr">{p.ovr}</span>
                      <span className="clash-slot-name">{p.name}</span>
                      <span className="clash-slot-meta">
                        {p.club} · {p.pos}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="clash-slot-plus">+</span>
                      <span className="clash-slot-hint">Pick R{idx + 1}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Round 1-of-3 Picker */}
          {currentRoundObj && (
            <div className="draft-round-box">
              <div className="draft-round-head">
                <strong>{currentRoundObj.label}</strong>
                <span className="sub">Choose 1 of 3 players</span>
              </div>
              <div className="draft-options-grid">
                {currentRoundObj.options.map((opt) => {
                  const sw = getClubSwatch(opt.club);
                  const rar = RARITY_META[opt.rarity] || RARITY_META.common;
                  const isSelected = picks[activeRound]?.id === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={`draft-opt-card ${isSelected ? "is-selected" : ""}`}
                      onClick={() => handleSelectOption(activeRound, opt)}
                    >
                      <span
                        className="draft-opt-bar"
                        style={{
                          background: `linear-gradient(90deg, ${sw.primary}, ${sw.accent})`,
                        }}
                      />
                      <div className="draft-opt-top">
                        <span className="draft-opt-ovr">{opt.ovr}</span>
                        <span className="draft-opt-pos">{opt.pos}</span>
                      </div>
                      <div className="draft-opt-name">{opt.name}</div>
                      <div className="draft-opt-meta">
                        {opt.club} · #{opt.guernsey} · {rar.label}
                      </div>
                      <div className="draft-opt-cta">
                        {isSelected ? "✓ Drafted" : "Draft Player"}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
