import { useEffect, useMemo, useState } from "react";
import {
  DRAFT5_SLOTS,
  evaluateDraft5Ratings,
  normBasePos,
} from "../../lib/cardsChemistry";
import {
  RARITY_META,
  fetchDraftGauntletBoard,
  getClubSwatch,
  playDraftGauntlet,
} from "../../lib/cardsService";
import {
  playClashVictory,
  playSquadSlot,
  playUiClick,
} from "../../lib/cardsSoundEngine";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import { QuarterMatchSimulator } from "./QuarterMatchSimulator";

/**
 * Revamped Weekly Tournament Draft:
 * - 5 rounds drafting 5 players against 7 AI rival AFL clubs (8-team tournament)
 * - Set positions: DEF, MID, RUC, FWD, UTL (+1 natural pos, 0 UTL, -2 wrong pos,
 *   +1..+3 same club, +1 same state)
 * - Interactive quarter-by-quarter match sim (QF -> SF -> GF) with Play Next Quarter,
 *   Play Next Game & Auto-Progress
 * - 10x Official Weekly Rewards (3-0: 150 🪙 + Small Standard Pack | 2-1: 150 🪙 | 1-2: 100 🪙 | 0-3: 50 🪙)
 * - Unlimited "Replay for Fun (No Rewards)" mode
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
  const [isPractice, setIsPractice] = useState(false);

  // Map of slotId ("DEF"|"MID"|"RUC"|"FWD"|"UTL") -> { roundIndex, player }
  const [slotMap, setSlotMap] = useState({});
  const [activeRound, setActiveRound] = useState(0);
  const [swapFromSlot, setSwapFromSlot] = useState("");
  const [showGuide, setShowGuide] = useState(false);
  const [showRivals, setShowRivals] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [simJustPlayed, setSimJustPlayed] = useState(false);
  const [simDoneRevealed, setSimDoneRevealed] = useState(false);

  const loadBoard = (practiceMode = false) => {
    setLoading(true);
    setLoadError("");
    setIsPractice(practiceMode);
    setSlotMap({});
    setActiveRound(0);
    setSwapFromSlot("");
    setResult(null);
    setSimJustPlayed(false);
    setSimDoneRevealed(false);

    fetchDraftGauntletBoard(playerId, { practice: practiceMode })
      .then((res) => {
        setBoard(res);
        if (!practiceMode && res?.lastResult) {
          setResult(res.lastResult);
          setSimJustPlayed(false);
          setSimDoneRevealed(true);
        }
      })
      .catch((err) => {
        setLoadError(err?.message || "Could not load Weekly Tournament Draft.");
      })
      .finally(() => {
        setLoading(false);
      });
  };

  useEffect(() => {
    if (!playerId) {
      setLoading(false);
      return;
    }
    loadBoard(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playerId, retrySeq]);

  // Reverse lookup: roundIndex -> slotId
  const slotByRound = useMemo(() => {
    const m = {};
    for (const [sId, entry] of Object.entries(slotMap)) {
      if (entry) m[entry.roundIndex] = sId;
    }
    return m;
  }, [slotMap]);

  // Live per-player Draft 5 ratings
  const ratedDraft = useMemo(() => {
    const entries = DRAFT5_SLOTS.map((s) => {
      const entry = slotMap[s.id];
      return entry ? { slot: s.id, player: entry.player } : null;
    }).filter(Boolean);
    const evalRes = evaluateDraft5Ratings(entries);
    const bySlot = {};
    for (const p of evalRes.players) bySlot[p.slot] = p;
    return {
      ...evalRes,
      bySlot,
      filledCount: entries.length,
    };
  }, [slotMap]);

  const handleSelectOption = (roundIdx, opt) => {
    hapticTap(7);
    playSquadSlot();
    setSwapFromSlot("");

    setSlotMap((prev) => {
      const next = { ...prev };
      // If this round already had a player assigned, replace in-place
      const existingSlot = Object.keys(next).find(
        (k) => next[k]?.roundIndex === roundIdx
      );
      if (existingSlot) {
        next[existingSlot] = { roundIndex: roundIdx, player: opt };
        return next;
      }

      // Auto-pick best open slot: natural position -> UTL -> any open slot
      const natPos = normBasePos(opt.pos);
      let targetSlot = "";
      if (!next[natPos] && ["DEF", "MID", "RUC", "FWD"].includes(natPos)) {
        targetSlot = natPos;
      } else if (!next.UTL) {
        targetSlot = "UTL";
      } else {
        targetSlot = DRAFT5_SLOTS.find((s) => !next[s.id])?.id || "UTL";
      }
      next[targetSlot] = { roundIndex: roundIdx, player: opt };
      return next;
    });

    // Advance to next unfilled round
    setActiveRound((prevRound) => {
      const filledRounds = new Set(
        Object.values(slotMap).map((e) => e?.roundIndex)
      );
      filledRounds.add(roundIdx);
      for (let i = 0; i < 5; i += 1) {
        const candidate = (prevRound + 1 + i) % 5;
        if (!filledRounds.has(candidate)) return candidate;
      }
      return roundIdx;
    });
  };

  const handleSlotClick = (slotId) => {
    hapticTap(5);
    playUiClick();
    if (!swapFromSlot) {
      if (slotMap[slotId]) {
        setSwapFromSlot(slotId);
      }
      return;
    }
    if (swapFromSlot === slotId) {
      setSwapFromSlot("");
      return;
    }
    // Swap players between swapFromSlot and slotId
    playSquadSlot();
    setSlotMap((prev) => {
      const next = { ...prev };
      const a = next[swapFromSlot];
      const b = next[slotId];
      if (b) next[swapFromSlot] = b;
      else delete next[swapFromSlot];
      if (a) next[slotId] = a;
      else delete next[slotId];
      return next;
    });
    setSwapFromSlot("");
  };

  const handleStartTournament = async () => {
    if (busy || ratedDraft.filledCount < 5) return;
    setBusy(true);
    hapticTap(10);
    try {
      const assignments = DRAFT5_SLOTS.map((s) => ({
        slot: s.id,
        cardId: slotMap[s.id]?.player?.id,
        roundIndex: slotMap[s.id]?.roundIndex,
      }));
      const res = await playDraftGauntlet(playerId, {
        assignments,
        practice: isPractice,
        practiceSeed: board?.practiceSeed || "",
      });
      setResult(res.result);
      setSimJustPlayed(true);
      setSimDoneRevealed(false);
      if (!isPractice) {
        setBoard((prev) => ({
          ...(prev || {}),
          playedThisWeek: true,
          lastResult: res.result,
        }));
        await onComplete?.();
      }
    } catch (err) {
      onToast?.(err?.message || "Could not start Weekly Tournament.", "err");
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="clash-empty-card">
        <div className="sub">
          {isPractice
            ? "Setting up fresh Fun Replay 8-club draft..."
            : "Loading this week's 8-Club Tournament Draft..."}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="clash-empty-card">
        <div style={{ fontWeight: 800, marginBottom: 6 }}>
          Could not load Weekly Draft Tournament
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
  const rivals = board?.rivals || [];

  return (
    <div className="clash-wrap">
      <div className="clash-header-card">
        <div>
          <div className="arc-kicker">
            {isPractice
              ? "🎮 FUN REPLAY MODE · NO REWARDS · UNLIMITED PLAYS"
              : "📋 8-CLUB TOURNAMENT DRAFT · 1 OFFICIAL RUN / WEEK"}
          </div>
          <div style={{ fontWeight: 900, fontSize: 17, marginTop: 2 }}>
            {isPractice
              ? "🔁 Fun Replay Tournament Draft"
              : "📋 Weekly Tournament Draft"}
          </div>
          <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
            Draft 5 players into <strong>DEF · MID · RUC · FWD · UTL</strong> against 7 rival AFL
            clubs, then coach quarter-by-quarter through the QF, SF &amp; Grand Final!
          </div>
          {!isPractice && (
            <div className="sub" style={{ fontSize: 11.5, marginTop: 4, opacity: 0.9 }}>
              Official Rewards (10×): <strong>3–0</strong> = 150 🪙 + 1 Small Standard Pack ·{" "}
              <strong>2–1</strong> = 150 🪙 · <strong>1–2</strong> = 100 🪙 ·{" "}
              <strong>0–3</strong> = 50 🪙
            </div>
          )}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className={`btn btn-sm ${showGuide ? "btn-p" : ""}`}
            onClick={() => {
              hapticTap(5);
              setShowGuide((v) => !v);
            }}
          >
            ⓘ Chemistry Guide
          </button>
          {!result && rivals.length > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${showRivals ? "btn-p" : ""}`}
              onClick={() => {
                hapticTap(5);
                setShowRivals((v) => !v);
              }}
            >
              👀 7 Rival Clubs
            </button>
          )}
          {!result && (
            <button
              type="button"
              className="btn btn-sm btn-p"
              disabled={ratedDraft.filledCount < 5 || busy}
              onClick={handleStartTournament}
            >
              {busy
                ? "Starting..."
                : ratedDraft.filledCount < 5
                  ? `Draft ${5 - ratedDraft.filledCount} More`
                  : "🏉 Tip Off Tournament"}
            </button>
          )}
          {result && (
            <button
              type="button"
              className="btn btn-sm btn-p"
              onClick={() => {
                hapticTap(8);
                loadBoard(true);
              }}
            >
              🔁 Replay for Fun (No Rewards)
            </button>
          )}
        </div>
      </div>

      {/* Expandable Weekly Draft Chemistry & Rules Guide */}
      {showGuide && (
        <div className="chem-guide-box">
          <div className="chem-guide-head">
            <strong>ⓘ Weekly Draft · Chemistry &amp; Tournament Guide</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowGuide(false)}
            >
              Hide
            </button>
          </div>
          <p className="chem-guide-intro">
            You draft 1 player per round alongside 7 AI rival AFL clubs. Each player&apos;s
            live <strong>Effective OVR</strong> determines your quarter-by-quarter performance!
          </p>
          <div className="chem-guide-grid">
            <div className="chem-guide-item">
              <strong className="is-pos">Per-Player OVR Modifiers</strong>
              <ul>
                <li>Natural Position (DEF / MID / RUC / FWD): <strong>+1 OVR</strong></li>
                <li>Utility Slot (UTL): <strong>0 OVR</strong> (any position fits cleanly)</li>
                <li>Wrong Position: <strong>−2 OVR</strong> (tap any 2 slots to swap!)</li>
                <li>Same Club: <strong>+1</strong> (2), <strong>+2</strong> (3), <strong>+3 max</strong> (4+)</li>
                <li>Same Home State (VIC/SA/WA/NSW/QLD): <strong>+1 OVR max</strong></li>
              </ul>
            </div>
            <div className="chem-guide-item">
              <strong>Tournament &amp; Replays</strong>
              <ul>
                <li>8-Club Knockout: Quarter-Final → Semi-Final → Grand Final</li>
                <li>Pauses every quarter &amp; between games (or toggle <strong>Auto-Progress</strong>)</li>
                <li>Official 1/week rewards: <strong>3–0</strong> = 150 🪙 + Small Pack · <strong>2–1</strong> = 150 🪙 · <strong>1–2</strong> = 100 🪙 · <strong>0–3</strong> = 50 🪙</li>
                <li>Unlimited <strong>Replay for Fun</strong> drafts anytime (0 rewards)</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Optional Rival Clubs Scout Panel */}
      {showRivals && !result && rivals.length > 0 && (
        <div className="draft-rivals-drawer">
          <div className="draft-rivals-head">
            <strong>🏟️ 7 Rival AFL Clubs in This Tournament</strong>
            <span className="sub" style={{ fontSize: 11.5 }}>
              Rivals draft off the same 2027 pool using identical OVR chemistry
            </span>
          </div>
          <div className="draft-rivals-grid">
            {rivals.map((rv) => {
              const sw = getClubSwatch(rv.club);
              return (
                <div key={rv.club} className="draft-rival-mini">
                  <div className="draft-rival-mini-top">
                    <span
                      className="binder-club-dot"
                      style={{ background: sw.primary }}
                    />
                    <strong>{sw.name}</strong>
                    <span className="draft-rival-ovr">
                      Eff {rv.avgEffectiveOvr}
                    </span>
                  </div>
                  <div className="draft-rival-mini-list">
                    {rv.players.map((p) => (
                      <div key={p.id} className="draft-rival-mini-row">
                        <span>{p.slot}</span>
                        <strong>{p.name}</strong>
                        <small>{p.effectiveOvr}</small>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Tournament Simulation & Final Results View */}
      {result ? (
        <div className="draft-results-wrap">
          {simDoneRevealed && (
            <div
              className={`clash-final-banner ${result.isChampion ? "is-win" : ""}`}
              style={{ marginTop: 0 }}
            >
              <div>
                <strong style={{ fontSize: 16 }}>
                  {result.isChampion
                    ? result.practice
                      ? "🏆 3–0 FUN REPLAY CHAMPION!"
                      : "🏆 3–0 WEEKLY DRAFT CHAMPION!"
                    : `📋 Finished ${result.wins}–${result.losses}${result.practice ? " (Fun Replay)" : " this week"}`}
                </strong>
                <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
                  Effective Avg OVR <strong>{result.avgEffectiveOvr}</strong> (Total{" "}
                  {result.totalUserPower})
                  {result.practice ? (
                    <> · Practice run — no rewards granted</>
                  ) : (
                    <>
                      {" "}· Earned <strong>+{result.tokensEarned} 🪙</strong>
                      {result.bonusPackGranted ? " + 1 Small Standard Pack" : ""}
                    </>
                  )}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {result.bonusPackGranted && !result.practice && onOpenPacks && (
                  <button
                    type="button"
                    className="btn btn-sm btn-p"
                    onClick={onOpenPacks}
                  >
                    🃏 Open Pack
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    hapticTap(8);
                    loadBoard(true);
                  }}
                >
                  🔁 Replay for Fun
                </button>
              </div>
            </div>
          )}

          {/* Interactive Quarter-by-Quarter Match Simulator (QF -> SF -> GF) */}
          <QuarterMatchSimulator
            matches={(result.matches || []).map((m) => ({
              ...m,
              userLabel: "Your Draft V",
            }))}
            startCompleted={!simJustPlayed}
            allowTacticalShift={Boolean(result.practice)}
            onAllFinished={() => {
              setSimDoneRevealed(true);
              if (!simJustPlayed) return;
              setSimJustPlayed(false);
              if (result.isChampion) {
                playClashVictory(true);
                fireConfetti();
                onToast?.(
                  result.practice
                    ? "🏆 3–0 Fun Replay Champion!"
                    : `🏆 Weekly Draft Champion (3–0)! +${result.tokensEarned} 🪙 & 1 Small Standard Pack!`,
                  "ok"
                );
              } else {
                playClashVictory(false);
                onToast?.(
                  result.practice
                    ? `🔁 Fun Replay finished (${result.wins}–${result.losses})!`
                    : `📋 Weekly Draft complete (${result.wins}–${result.losses})! +${result.tokensEarned} 🪙 earned.`,
                  "info"
                );
              }
            }}
          />
        </div>
      ) : (
        <>
          {/* Live Effective OVR Strip */}
          <div className="clash-mods-strip">
            <span className="clash-mod-pill is-mastery">
              ⭐ Avg Effective OVR:{" "}
              <strong>{ratedDraft.avgEffectiveOvr || "—"}</strong>
            </span>
            <span className="clash-mod-pill is-club">
              🧭 Pos Fit: <strong>+1</strong> match · <strong>0</strong> UTL ·{" "}
              <strong>−2</strong> wrong
            </span>
            <span className="clash-mod-pill is-hint">
              {swapFromSlot
                ? `🔄 Tap any slot to swap with ${swapFromSlot}`
                : "💡 Tip: Tap any 2 slots below to swap positions"}
            </span>
          </div>

          {/* 5 Positional Slots (DEF / MID / RUC / FWD / UTL) */}
          <div className="clash-lineup-grid">
            {DRAFT5_SLOTS.map((slot) => {
              const entry = slotMap[slot.id];
              const rated = ratedDraft.bySlot[slot.id] || null;
              const p = entry?.player || null;
              const sw = p ? getClubSwatch(p.club) : null;
              const delta = rated?.totalDelta || 0;
              const deltaTxt = delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : "";
              const isSwapSelected = swapFromSlot === slot.id;

              return (
                <button
                  key={slot.id}
                  type="button"
                  className={`clash-slot-card ${p ? "is-filled" : ""} ${
                    isSwapSelected ? "is-boosted" : ""
                  }`}
                  onClick={() => handleSlotClick(slot.id)}
                  title={
                    p
                      ? `${p.name} in ${slot.id} · Base ${rated.ovr} → Eff ${rated.effectiveOvr} (Pos ${rated.posDelta >= 0 ? "+" : ""}${rated.posDelta}, Club +${rated.clubDelta}, State +${rated.stateDelta}) — tap to swap slot`
                      : `${slot.label} slot (${slot.id})`
                  }
                >
                  <span className="clash-slot-pos">
                    {slot.id}
                    {entry ? ` · R${entry.roundIndex + 1}` : ""}
                  </span>
                  {p && rated ? (
                    <>
                      <span
                        className="clash-slot-bar"
                        style={{
                          background: `linear-gradient(90deg, ${sw.primary}, ${sw.accent})`,
                        }}
                      />
                      <span className="clash-slot-pwr">
                        {rated.effectiveOvr}
                        {deltaTxt && (
                          <small
                            className={`b22-slot-delta ${delta > 0 ? "is-pos" : "is-neg"}`}
                            style={{ marginLeft: 4 }}
                          >
                            {deltaTxt}
                          </small>
                        )}
                      </span>
                      <span className="clash-slot-name">{p.name}</span>
                      <span className="clash-slot-meta">
                        {p.club} · {normBasePos(p.pos)}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="clash-slot-plus">+</span>
                      <span className="clash-slot-hint">{slot.label}</span>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          {/* Round Stepper Tabs (R1–R5) */}
          <div className="draft-round-tabs">
            {(board?.rounds || []).map((r, idx) => {
              const assignedSlot = slotByRound[idx];
              return (
                <button
                  key={r.round}
                  type="button"
                  className={`draft-round-tab ${activeRound === idx ? "is-active" : ""} ${
                    assignedSlot ? "is-picked" : ""
                  }`}
                  onClick={() => {
                    hapticTap(4);
                    setActiveRound(idx);
                  }}
                >
                  <span>R{r.round}</span>
                  <strong>{assignedSlot || "Open"}</strong>
                </button>
              );
            })}
          </div>

          {/* Active Round Picker (6 Balanced Choices + Rival Draft Feed) */}
          {currentRoundObj && (
            <div className="draft-round-box">
              <div className="draft-round-head">
                <strong>{currentRoundObj.label}</strong>
                <span className="sub">
                  Pick 1 of {currentRoundObj.options.length} players
                </span>
              </div>
              <div className="draft-options-grid is-six">
                {currentRoundObj.options.map((opt) => {
                  const sw = getClubSwatch(opt.club);
                  const rar = RARITY_META[opt.rarity] || RARITY_META.common;
                  const assignedSlotForRound = slotByRound[activeRound];
                  const isSelected =
                    assignedSlotForRound &&
                    slotMap[assignedSlotForRound]?.player?.id === opt.id;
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
                        <span className="draft-opt-pos">{normBasePos(opt.pos)}</span>
                      </div>
                      <div className="draft-opt-name">{opt.name}</div>
                      <div className="draft-opt-meta">
                        {opt.club} · #{opt.guernsey} · {rar.label}
                      </div>
                      <div className="draft-opt-cta">
                        {isSelected ? `✓ In ${assignedSlotForRound}` : "Draft Player"}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Live Rival Club Picks in this Round */}
              {Array.isArray(currentRoundObj.rivalPicks) &&
                currentRoundObj.rivalPicks.length > 0 && (
                  <div className="draft-rivals-feed">
                    <div className="draft-rivals-feed-title">
                      📣 Round {currentRoundObj.round} Rival Club Picks
                    </div>
                    <div className="draft-rivals-feed-chips">
                      {currentRoundObj.rivalPicks.map((rp) => {
                        const rSw = getClubSwatch(rp.clubPickedBy);
                        return (
                          <span key={`${rp.clubPickedBy}-${rp.id}`} className="draft-rival-pick-chip">
                            <span
                              className="binder-club-dot"
                              style={{ background: rSw.primary }}
                            />
                            <strong>{rp.clubPickedBy}</strong> took {rp.name} ({rp.ovr} {rp.slot})
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
