import { useEffect, useMemo, useState } from "react";
import {
  DRAFT5_SLOTS,
  evaluateDraft5Ratings,
  normBasePos,
} from "../../lib/cardsChemistry";
import {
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
import { MiniGuernseyCard } from "./MiniGuernseyCard";
import { QuarterMatchSimulator } from "./QuarterMatchSimulator";

const GAMEPLANS = [
  {
    id: "corridor",
    icon: "⚡",
    label: "Fast Corridor",
    desc: "High-scoring shootout (bigger upset swing)",
  },
  {
    id: "lockdown",
    icon: "🛡️",
    label: "Lockdown Defence",
    desc: "Chokes rival goals (protects an OVR edge)",
  },
  {
    id: "contested",
    icon: "💥",
    label: "Contested Bull",
    desc: "Balanced clearance control & steady scoring",
  },
];

function shortInitialName(name = "") {
  const parts = String(name || "").trim().split(/\s+/);
  if (parts.length <= 1) return name;
  return `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}

/**
 * #9 — Visual 8-Club Knockout Bracket (QF -> SF -> GF).
 * Works both pre-match (previewing the 7 rivals + your seed) and post-kickoff (live advancing results).
 */
function VisualKnockoutBracket({
  bracket,
  rivals = [],
  userAvgOvr = 0,
  onSelectRival,
  selectedRivalClub = "",
}) {
  // Build fallback bracket preview from rivals when pre-tournament
  const viewBracket = useMemo(() => {
    if (bracket && Array.isArray(bracket.qf)) return bracket;
    if (!Array.isArray(rivals) || rivals.length < 7) return null;
    const sorted = [...rivals].sort((a, b) => a.avgEffectiveOvr - b.avgEffectiveOvr);
    const qfOpp = sorted[1] || sorted[0];
    const sfOpp = sorted[4] || sorted[1];
    const gfOpp = sorted[6] || sorted[sorted.length - 1];
    const others = sorted.filter(
      (r) => r.club !== qfOpp.club && r.club !== sfOpp.club && r.club !== gfOpp.club
    );
    const [rA, rB, rC, rD] = [
      others[0] || sorted[0],
      others[1] || sorted[2],
      others[2] || sorted[3],
      others[3] || sorted[5],
    ];
    return {
      isPreview: true,
      qf: [
        {
          id: "qf1",
          home: { club: "YOU", name: "Your Draft V", ovr: userAvgOvr || "—", isUser: true },
          away: { club: qfOpp.club, name: qfOpp.club, ovr: qfOpp.avgEffectiveOvr },
        },
        {
          id: "qf2",
          home: { club: sfOpp.club, name: sfOpp.club, ovr: sfOpp.avgEffectiveOvr },
          away: { club: rA.club, name: rA.club, ovr: rA.avgEffectiveOvr },
        },
        {
          id: "qf3",
          home: { club: gfOpp.club, name: gfOpp.club, ovr: gfOpp.avgEffectiveOvr },
          away: { club: rB.club, name: rB.club, ovr: rB.avgEffectiveOvr },
        },
        {
          id: "qf4",
          home: { club: rC.club, name: rC.club, ovr: rC.avgEffectiveOvr },
          away: { club: rD.club, name: rD.club, ovr: rD.avgEffectiveOvr },
        },
      ],
      sf: [
        {
          id: "sf1",
          home: { club: "TBD", name: "QF1 Winner", ovr: "" },
          away: { club: "TBD", name: "QF2 Winner", ovr: "" },
        },
        {
          id: "sf2",
          home: { club: "TBD", name: "QF3 Winner", ovr: "" },
          away: { club: "TBD", name: "QF4 Winner", ovr: "" },
        },
      ],
      gf: {
        id: "gf",
        home: { club: "TBD", name: "SF1 Winner", ovr: "" },
        away: { club: "TBD", name: "SF2 Winner", ovr: "" },
      },
    };
  }, [bracket, rivals, userAvgOvr]);

  if (!viewBracket) return null;

  const renderTeamRow = (team, winnerClub) => {
    const isTbd = !team || team.club === "TBD";
    const sw = !isTbd && !team.isUser ? getClubSwatch(team.club) : null;
    const isWinner = Boolean(winnerClub && team?.club === winnerClub);
    const isLoser = Boolean(winnerClub && !isTbd && team?.club !== winnerClub);
    const clickable = Boolean(!isTbd && !team.isUser && onSelectRival);
    const isPicked = selectedRivalClub && team?.club === selectedRivalClub;
    const Tag = clickable ? "button" : "div";

    return (
      <Tag
        type={clickable ? "button" : undefined}
        className={`ko-team-row ${team?.isUser ? "is-user" : ""} ${
          isWinner ? "is-winner" : isLoser ? "is-loser" : ""
        } ${isPicked ? "is-inspected" : ""}`}
        onClick={clickable ? () => onSelectRival(team.club) : undefined}
      >
        {team?.isUser ? (
          <span className="ko-dot is-user-dot" />
        ) : sw ? (
          <span className="ko-dot" style={{ background: sw.primary }} />
        ) : (
          <span className="ko-dot is-tbd" />
        )}
        <span className="ko-team-name">{team?.name || "TBD"}</span>
        {team?.ovr !== "" && team?.ovr != null && (
          <span className="ko-team-ovr">{team.ovr}</span>
        )}
      </Tag>
    );
  };

  return (
    <div className="ko-bracket-card">
      <div className="ko-bracket-head">
        <strong>🏆 8-Club Knockout Bracket</strong>
        <span className="sub" style={{ fontSize: 11 }}>
          {viewBracket.isPreview
            ? "Tap any rival club to scout their drafted 5"
            : "QF → SF → Grand Final progression"}
        </span>
      </div>

      <div className="ko-bracket-cols">
        <div className="ko-col">
          <div className="ko-col-lbl">QUARTER-FINALS</div>
          {viewBracket.qf.map((m) => (
            <div key={m.id} className="ko-match-box">
              {renderTeamRow(m.home, m.winnerClub)}
              {renderTeamRow(m.away, m.winnerClub)}
              {m.score && <div className="ko-match-score">{m.score}</div>}
            </div>
          ))}
        </div>

        <div className="ko-col is-sf">
          <div className="ko-col-lbl">SEMI-FINALS</div>
          {viewBracket.sf.map((m) => (
            <div key={m.id} className="ko-match-box">
              {renderTeamRow(m.home, m.winnerClub)}
              {renderTeamRow(m.away, m.winnerClub)}
              {m.score && <div className="ko-match-score">{m.score}</div>}
            </div>
          ))}
        </div>

        <div className="ko-col is-gf">
          <div className="ko-col-lbl">🏆 GRAND FINAL</div>
          <div className="ko-match-box is-gf-box">
            {renderTeamRow(viewBracket.gf.home, viewBracket.gf.winnerClub)}
            {renderTeamRow(viewBracket.gf.away, viewBracket.gf.winnerClub)}
            {viewBracket.gf.score && (
              <div className="ko-match-score">{viewBracket.gf.score}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Revamped Weekly Tournament Draft:
 * - #2 Decluttered Header + ? Guide
 * - #3 Mini-Guernsey Cards for drafted slots & 6 options per round
 * - #9 Visual 8-Club Knockout Bracket (with tap-to-scout rivals)
 * - #10 Live Chemistry Preview on Draft Options + Rival Draft Ticker
 * - #11 Pre-Match Tactical Gameplan (Fast Corridor / Lockdown Defence / Contested Bull)
 * - "Kick Off Tournament" wording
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
  const [gameplan, setGameplan] = useState("contested");
  const [showGuide, setShowGuide] = useState(false);
  const [showBracket, setShowBracket] = useState(false);
  const [inspectedRivalClub, setInspectedRivalClub] = useState("");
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
    setInspectedRivalClub("");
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

  const slotByRound = useMemo(() => {
    const m = {};
    for (const [sId, entry] of Object.entries(slotMap)) {
      if (entry) m[entry.roundIndex] = sId;
    }
    return m;
  }, [slotMap]);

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

  // Helper: determine which slot a candidate would land in for a given round
  const resolveTargetSlotForOption = (prevMap, roundIdx, opt) => {
    const existingSlot = Object.keys(prevMap).find(
      (k) => prevMap[k]?.roundIndex === roundIdx
    );
    if (existingSlot) return existingSlot;
    const natPos = normBasePos(opt.pos);
    if (!prevMap[natPos] && ["DEF", "MID", "RUC", "FWD"].includes(natPos)) {
      return natPos;
    }
    if (!prevMap.UTL) return "UTL";
    return DRAFT5_SLOTS.find((s) => !prevMap[s.id])?.id || "UTL";
  };

  // #10 — Live Chemistry Preview for each of the 6 options in the active round!
  const currentRoundObj = board?.rounds?.[activeRound] || null;
  const optionPreviews = useMemo(() => {
    if (!currentRoundObj) return {};
    const out = {};
    for (const opt of currentRoundObj.options || []) {
      const targetSlot = resolveTargetSlotForOption(slotMap, activeRound, opt);
      const hypoMap = { ...slotMap, [targetSlot]: { roundIndex: activeRound, player: opt } };
      const hypoEntries = DRAFT5_SLOTS.map((s) =>
        hypoMap[s.id] ? { slot: s.id, player: hypoMap[s.id].player } : null
      ).filter(Boolean);
      const evalRes = evaluateDraft5Ratings(hypoEntries);
      const ratedOpt = evalRes.players.find((p) => p.slot === targetSlot);
      out[opt.id] = {
        targetSlot,
        effectiveOvr: ratedOpt?.effectiveOvr ?? opt.ovr,
        totalDelta: ratedOpt?.totalDelta ?? 0,
        posDelta: ratedOpt?.posDelta ?? 0,
        clubDelta: ratedOpt?.clubDelta ?? 0,
        stateDelta: ratedOpt?.stateDelta ?? 0,
      };
    }
    return out;
  }, [currentRoundObj, slotMap, activeRound]);

  const handleSelectOption = (roundIdx, opt) => {
    hapticTap(7);
    playSquadSlot();
    setSwapFromSlot("");

    setSlotMap((prev) => {
      const next = { ...prev };
      const targetSlot = resolveTargetSlotForOption(prev, roundIdx, opt);
      next[targetSlot] = { roundIndex: roundIdx, player: opt };
      return next;
    });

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
      if (slotMap[slotId]) setSwapFromSlot(slotId);
      return;
    }
    if (swapFromSlot === slotId) {
      setSwapFromSlot("");
      return;
    }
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
        gameplan,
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

  const rivals = board?.rivals || [];
  const inspectedRival = inspectedRivalClub
    ? rivals.find((r) => r.club === inspectedRivalClub) || null
    : null;

  return (
    <div className="clash-wrap">
      {/* #2 — Sleek Single-Bar Header */}
      <div className="mg-slim-header">
        <div className="mg-slim-title-block">
          <strong className="mg-slim-title">
            {isPractice ? "🔁 Fun Replay Draft" : "📋 Weekly Tournament Draft"}
          </strong>
          <span className="mg-slim-meta">
            {isPractice
              ? "Unlimited Fun Replay · 0 Rewards · Full 8-Club Knockout"
              : "1/Week · 3–0: 150 🪙 + Small Pack · 2–1: 150 🪙 · 1–2: 100 🪙 · 0–3: 50 🪙"}
          </span>
        </div>
        <div className="mg-slim-actions">
          <button
            type="button"
            className={`btn btn-sm ${showGuide ? "btn-p" : ""}`}
            onClick={() => {
              hapticTap(5);
              setShowGuide((v) => !v);
            }}
          >
            ? Rules
          </button>
          {!result && rivals.length > 0 && (
            <button
              type="button"
              className={`btn btn-sm ${showBracket ? "btn-p" : ""}`}
              onClick={() => {
                hapticTap(5);
                setShowBracket((v) => !v);
              }}
            >
              {showBracket ? "▲ Bracket" : "🏆 8-Club Bracket"}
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
              🔁 Replay for Fun
            </button>
          )}
        </div>
      </div>

      {showGuide && (
        <div className="chem-guide-box">
          <div className="chem-guide-head">
            <strong>ⓘ Weekly Draft · Chemistry, Gameplans &amp; Tournament Guide</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowGuide(false)}
            >
              Hide
            </button>
          </div>
          <div className="chem-guide-grid">
            <div className="chem-guide-item">
              <strong className="is-pos">Per-Player OVR Modifiers</strong>
              <ul>
                <li>Natural Position (DEF / MID / RUC / FWD): <strong>+1 OVR</strong> · UTL: <strong>0</strong> · Wrong: <strong>−2 OVR</strong></li>
                <li>Same Club: <strong>+1</strong> (2), <strong>+2</strong> (3), <strong>+3 max</strong> (4+) · Same State: <strong>+1 max</strong></li>
                <li>Tap any 2 drafted slots to swap positions before Kick Off!</li>
              </ul>
            </div>
            <div className="chem-guide-item">
              <strong>Gameplans &amp; Rewards</strong>
              <ul>
                <li>Choose a Pre-Match Gameplan (<strong>Fast Corridor</strong>, <strong>Lockdown</strong>, or <strong>Contested Bull</strong>) to shape Q1–Q4 scoring</li>
                <li>Official 1/week: <strong>3–0</strong> = 150 🪙 + Pack · <strong>2–1</strong> = 150 🪙 · <strong>1–2</strong> = 100 🪙 · <strong>0–3</strong> = 50 🪙</li>
                <li>Unlimited <strong>Replay for Fun</strong> drafts anytime (0 rewards)</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* #9 — Visual 8-Club Bracket Drawer (Pre-Tournament) */}
      {!result && showBracket && rivals.length > 0 && (
        <div>
          <VisualKnockoutBracket
            rivals={rivals}
            userAvgOvr={ratedDraft.avgEffectiveOvr}
            selectedRivalClub={inspectedRivalClub}
            onSelectRival={(club) => {
              hapticTap(5);
              setInspectedRivalClub((prev) => (prev === club ? "" : club));
            }}
          />
          {inspectedRival && (
            <div className="ko-scout-bar">
              <strong>
                👀 {getClubSwatch(inspectedRival.club).name} Draft V (Eff{" "}
                {inspectedRival.avgEffectiveOvr})
              </strong>
              <div className="ko-scout-chips">
                {inspectedRival.players.map((p) => (
                  <span key={p.id} className="b22-hist-star-chip">
                    {p.slot}: {p.name} <strong>({p.effectiveOvr})</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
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
                  Effective Avg OVR <strong>{result.avgEffectiveOvr}</strong>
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

          {/* #9 — Live Visual 8-Club Knockout Bracket */}
          {result.bracket && (
            <VisualKnockoutBracket
              bracket={result.bracket}
              rivals={rivals}
              userAvgOvr={result.avgEffectiveOvr}
            />
          )}

          {/* Interactive Broadcast Quarter-by-Quarter Match Simulator (QF -> SF -> GF) */}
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
          {/* Compact Live Eff OVR & Swap Hint Ribbon */}
          <div className="mg-cond-ribbon">
            <span className="mg-cond-chip is-syn">
              ⭐ Avg Eff OVR: <strong>{ratedDraft.avgEffectiveOvr || "—"}</strong>
            </span>
            <span className="mg-cond-chip">
              {swapFromSlot
                ? `🔄 Tap any slot to swap with ${swapFromSlot}`
                : "💡 Tap any 2 drafted cards to swap positions"}
            </span>
          </div>

          {/* #3 — 5 Mini-Guernsey Positional Slots (DEF / MID / RUC / FWD / UTL) */}
          <div className="clash-lineup-grid is-mg-grid">
            {DRAFT5_SLOTS.map((slot) => {
              const entry = slotMap[slot.id];
              const rated = ratedDraft.bySlot[slot.id] || null;
              const p = entry?.player || null;
              const isSwapSelected = swapFromSlot === slot.id;

              return p && rated ? (
                <MiniGuernseyCard
                  key={slot.id}
                  card={p}
                  slotLabel={`${slot.id} · R${entry.roundIndex + 1}`}
                  ovrValue={rated.effectiveOvr}
                  delta={rated.totalDelta}
                  subText={`${p.club} · ${normBasePos(p.pos)}`}
                  selected={isSwapSelected}
                  onClick={() => handleSlotClick(slot.id)}
                  title={`${p.name} in ${slot.id} · Base ${rated.ovr} → Eff ${rated.effectiveOvr} — tap to swap slot`}
                />
              ) : (
                <button
                  key={slot.id}
                  type="button"
                  className={`clash-slot-card is-empty ${
                    isSwapSelected ? "is-boosted" : ""
                  }`}
                  onClick={() => handleSlotClick(slot.id)}
                >
                  <span className="clash-slot-pos">{slot.id}</span>
                  <span className="clash-slot-plus">+</span>
                  <span className="clash-slot-hint">{slot.label}</span>
                </button>
              );
            })}
          </div>

          {/* #11 — Pre-Match Tactical Gameplan + Kick Off Bar (appears once 5/5 drafted, or visible compactly) */}
          <div className="draft-kickoff-bar">
            <div className="draft-gp-group">
              <span className="draft-gp-lbl">Tactical Gameplan:</span>
              <div className="draft-gp-pills">
                {GAMEPLANS.map((gp) => (
                  <button
                    key={gp.id}
                    type="button"
                    className={`draft-gp-pill ${gameplan === gp.id ? "is-active" : ""}`}
                    onClick={() => {
                      hapticTap(5);
                      playUiClick();
                      setGameplan(gp.id);
                    }}
                    title={gp.desc}
                  >
                    {gp.icon} {gp.label}
                  </button>
                ))}
              </div>
            </div>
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
                  : "🏉 Kick Off Tournament"}
            </button>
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

          {/* Active Round Picker (#3 Mini-Guernsey Cards + #10 Live Chemistry Preview + Rival Ticker) */}
          {currentRoundObj && (
            <div className="draft-round-box">
              <div className="draft-round-head">
                <strong>{currentRoundObj.label}</strong>
                <span className="sub">
                  Shows live Effective OVR &amp; Chemistry preview before you pick
                </span>
              </div>

              {/* #10 — 1-Line Live AI Rival Draft Ticker */}
              {Array.isArray(currentRoundObj.rivalPicks) &&
                currentRoundObj.rivalPicks.length > 0 && (
                  <div className="draft-ticker-strip">
                    <span className="draft-ticker-tag">📣 DRAFT ROOM · R{currentRoundObj.round}</span>
                    <div className="draft-ticker-items">
                      {currentRoundObj.rivalPicks.map((rp) => {
                        const rSw = getClubSwatch(rp.clubPickedBy);
                        return (
                          <span key={`${rp.clubPickedBy}-${rp.id}`} className="draft-ticker-chip">
                            <span
                              className="binder-club-dot"
                              style={{ background: rSw.primary }}
                            />
                            <strong>{rp.clubPickedBy}</strong> {shortInitialName(rp.name)} ({rp.ovr})
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

              <div className="draft-options-grid is-six">
                {currentRoundObj.options.map((opt) => {
                  const assignedSlotForRound = slotByRound[activeRound];
                  const isSelected =
                    assignedSlotForRound &&
                    slotMap[assignedSlotForRound]?.player?.id === opt.id;
                  const pv = optionPreviews[opt.id];
                  const chemHints = [];
                  if (pv?.posDelta > 0) chemHints.push(`+${pv.posDelta} ${pv.targetSlot}`);
                  if (pv?.posDelta < 0) chemHints.push(`${pv.posDelta} OOP`);
                  if (pv?.clubDelta > 0) chemHints.push(`+${pv.clubDelta} Club`);
                  if (pv?.stateDelta > 0) chemHints.push(`+${pv.stateDelta} State`);

                  return (
                    <MiniGuernseyCard
                      key={opt.id}
                      card={opt}
                      slotLabel={`→ ${pv?.targetSlot || normBasePos(opt.pos)}`}
                      ovrValue={pv?.effectiveOvr ?? opt.ovr}
                      delta={pv?.totalDelta ?? 0}
                      subText={
                        chemHints.length > 0
                          ? chemHints.join(" · ")
                          : `${opt.club} · Base ${opt.ovr}`
                      }
                      selected={Boolean(isSelected)}
                      onClick={() => handleSelectOption(activeRound, opt)}
                      footerSlot={
                        <div className={`mg-card-cta ${isSelected ? "is-picked" : ""}`}>
                          {isSelected ? `✓ In ${assignedSlotForRound}` : "Draft"}
                        </div>
                      }
                    />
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
