import { useEffect, useMemo, useRef, useState } from "react";
import { shareResult } from "../../lib/arcadeShare";
import { clubName } from "../../data/config";
import {
  ST_CLUBS,
  ST_MODES,
  ST_PLAYERS,
  ST_PUZZLES,
} from "../../data/arcadeStatTargetData";
import {
  getPuzzleNumber,
  matchesPlayerQuery,
  readArcadeDraft,
  saveArcadeDraft,
  seededIndex,
} from "../../lib/arcadeEngine";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { FreeKickPrompt } from "./FreeKickPrompt";

const MODE_COL_IDX = {
  gm: 3,
  gl: 4,
  ds: 5,
  mk: 6,
  tk: 7,
  bv: 8,
  d26: 9,
  gl26: 10,
};

const PARSED_PLAYERS = ST_PLAYERS.map((row, idx) => {
  const clubStr = row[2] || "";
  const clubs = [];
  for (let i = 0; i < clubStr.length; i += 2) {
    const ci = Number(clubStr.slice(i, i + 2));
    if (ST_CLUBS[ci]) clubs.push(ST_CLUBS[ci]);
  }
  return {
    idx,
    name: row[0],
    club: row[1],
    club2026: row[11] || "",
    clubs,
    stats: {
      gm: row[3],
      gl: row[4],
      ds: row[5],
      mk: row[6],
      tk: row[7],
      bv: row[8],
      d26: row[9],
      gl26: row[10],
    },
  };
});

function scoreStatTarget(total, target) {
  if (total <= target) {
    const pct = (total / target) * 100;
    if (pct >= 98) return { score: 100, won: true, tag: "BULLSEYE!" };
    if (pct >= 94) return { score: 90, won: true, tag: "On the Money!" };
    if (pct >= 88) return { score: 80, won: true, tag: "Clutch Lineup!" };
    if (pct >= 80) return { score: 70, won: true, tag: "Solid Total" };
    if (pct >= 70) return { score: 60, won: true, tag: "Safe Play" };
    return { score: 40, won: false, tag: "Too Conservative" };
  }
  const overPct = ((total - target) / target) * 100;
  if (overPct <= 5) return { score: 45, won: false, tag: "Busted by a Whisker!" };
  if (overPct <= 15) return { score: 25, won: false, tag: "Busted!" };
  return { score: 10, won: false, tag: "Way Over!" };
}

export function StatTargetGame({
  currentSeat,
  dateKey,
  todayResult,
  onCompleteDaily,
  onOpenPlayer,
  vaultUnlocked = true,
  onRequireVault,
  freeKickAvailable = false,
  onUseFreeKick,
  onToast,
}) {
  const [practiceOffset, setPracticeOffset] = useState(0);
  const isPractice = practiceOffset > 0;
  const puzzleNum = getPuzzleNumber(dateKey);

  const puzzle = useMemo(() => {
    const baseIdx = seededIndex(dateKey, "stattarget_v1", ST_PUZZLES.length);
    const idx = (baseIdx + practiceOffset) % ST_PUZZLES.length;
    return ST_PUZZLES[idx];
  }, [dateKey, practiceOffset]);

  const modeMeta = useMemo(
    () => ST_MODES.find((m) => m.id === puzzle.m) || ST_MODES[0],
    [puzzle.m]
  );

  // picks: array of 5 player indices (or null)
  const [picks, setPicks] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "stattarget", dateKey);
    if (Array.isArray(draft?.picks) && draft.picks.length === 5) {
      return draft.picks;
    }
    return [null, null, null, null, null];
  });
  const [activeSlot, setActiveSlot] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "stattarget", dateKey);
    if (Array.isArray(draft?.picks)) {
      const firstEmpty = draft.picks.findIndex((x) => x === null);
      return firstEmpty >= 0 ? firstEmpty : 0;
    }
    return 0;
  });
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState(
    () => Boolean(todayResult) && !isPractice
  );
  const [usedFreeKick, setUsedFreeKick] = useState(() => {
    if (todayResult?.usedFreeKick) return true;
    const draft = readArcadeDraft(currentSeat, "stattarget", dateKey);
    return Boolean(draft?.usedFreeKick);
  });
  const [pendingBustSlot, setPendingBustSlot] = useState(null);
  const inputRef = useRef(null);

  // Sync draft in daily mode
  useEffect(() => {
    if (isPractice) return;
    saveArcadeDraft(currentSeat, "stattarget", dateKey, {
      picks,
      usedFreeKick,
    });
  }, [picks, usedFreeKick, currentSeat, dateKey, isPractice]);

  const filledCount = picks.filter((x) => x !== null).length;
  const runningTotal = useMemo(
    () =>
      picks.reduce((sum, pIdx) => {
        if (pIdx === null) return sum;
        return sum + (PARSED_PLAYERS[pIdx]?.stats?.[puzzle.m] || 0);
      }, 0),
    [picks, puzzle.m]
  );

  const isBusted = runningTotal > puzzle.t;
  const isDone =
    (filledCount === 5 && pendingBustSlot === null) ||
    (submitted && !isPractice);
  const pct = puzzle.t > 0 ? (runningTotal / puzzle.t) * 100 : 0;
  const outcome = isDone ? scoreStatTarget(runningTotal, puzzle.t) : null;

  const activeClub = puzzle.clubs[activeSlot] || puzzle.clubs[0];
  const isSeason2026 = modeMeta?.season === 2026;
  const pickedSet = useMemo(() => new Set(picks.filter((x) => x !== null)), [picks]);

  const eligibleForActiveClub = useMemo(() => {
    const colOk = Boolean(MODE_COL_IDX[puzzle.m]);
    if (!colOk) return [];
    return PARSED_PLAYERS.filter((p) => {
      if (pickedSet.has(p.idx)) return false;
      const matchesClub = isSeason2026
        ? p.club2026 === activeClub
        : p.clubs.includes(activeClub);
      if (!matchesClub) return false;
      if (isSeason2026) {
        return p.stats[puzzle.m] > 0 || puzzle.m === "gl26";
      }
      return p.stats[puzzle.m] > 0 || puzzle.m === "bv";
    });
  }, [activeClub, isSeason2026, pickedSet, puzzle.m]);

  const searchResults = useMemo(() => {
    const q = query.trim();
    if (!q) {
      // Show ALL eligible players at this club alphabetically in a scrollable list
      return eligibleForActiveClub
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name));
    }
    const ql = q.toLowerCase();
    return eligibleForActiveClub
      .filter((p) => matchesPlayerQuery(p.name, q))
      .sort((a, b) => {
        const aStarts = a.name.toLowerCase().startsWith(ql) ? 0 : 1;
        const bStarts = b.name.toLowerCase().startsWith(ql) ? 0 : 1;
        return aStarts - bStarts || a.name.localeCompare(b.name);
      });
  }, [eligibleForActiveClub, query]);

  const finalizeStatTarget = (finalPicks, fkUsed) => {
    const finalTotal = finalPicks.reduce(
      (s, pIdx) => s + (PARSED_PLAYERS[pIdx]?.stats?.[puzzle.m] || 0),
      0
    );
    const res = scoreStatTarget(finalTotal, puzzle.t);
    const pctStr = ((finalTotal / puzzle.t) * 100).toFixed(1);
    const summary =
      finalTotal > puzzle.t
        ? `BUST (${finalTotal.toLocaleString()}/${puzzle.t.toLocaleString()})`
        : `${pctStr}% (${finalTotal.toLocaleString()}/${puzzle.t.toLocaleString()})`;
    const bars = finalPicks
      .map((pIdx) => {
        const v = PARSED_PLAYERS[pIdx]?.stats?.[puzzle.m] || 0;
        const share = v / puzzle.t;
        return share >= 0.28 ? "🟧" : share >= 0.16 ? "🟩" : "🟦";
      })
      .join("");
    const heart = fkUsed ? " ❤️" : "";
    const shareText = `AFL Stat Target #${puzzleNum}${heart}\n${modeMeta.label} — Target ${puzzle.t.toLocaleString()}\n${bars} ${summary}\nScore: ${res.score}/100`;

    if (!isPractice && !todayResult) {
      setSubmitted(true);
      onCompleteDaily?.("stattarget", {
        won: res.won,
        score: res.score,
        summary: fkUsed ? `${summary} ❤️` : summary,
        total: finalTotal,
        target: puzzle.t,
        usedFreeKick: Boolean(fkUsed),
        share: shareText,
      });
    }
  };

  const handleSelectPlayer = (playerObj) => {
    if (isDone || pendingBustSlot !== null) return;
    hapticTap(10);
    const slotPicked = activeSlot;
    const next = [...picks];
    next[slotPicked] = playerObj.idx;
    setPicks(next);
    setQuery("");

    const nextEmpty = next.findIndex((x) => x === null);
    if (nextEmpty >= 0) {
      setActiveSlot(nextEmpty);
    } else {
      const finalTotal = next.reduce(
        (s, pIdx) => s + (PARSED_PLAYERS[pIdx]?.stats?.[puzzle.m] || 0),
        0
      );
      if (
        !isPractice &&
        !todayResult &&
        finalTotal > puzzle.t &&
        freeKickAvailable &&
        !usedFreeKick
      ) {
        setPendingBustSlot(slotPicked);
        return;
      }
      finalizeStatTarget(next, usedFreeKick);
    }
  };

  const handleAcceptFreeKick = () => {
    if (pendingBustSlot === null) return;
    const slotToClear = pendingBustSlot;
    onUseFreeKick?.("stattarget");
    setUsedFreeKick(true);
    setPendingBustSlot(null);
    const next = [...picks];
    next[slotToClear] = null;
    setPicks(next);
    setActiveSlot(slotToClear);
    onToast?.("❤️ Free Kick used! Re-pick your 5th club player.");
  };

  const handleDeclineFreeKick = () => {
    setPendingBustSlot(null);
    finalizeStatTarget(picks, usedFreeKick);
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      isPractice ||
      !isDone ||
      todayResult ||
      recoveredRef.current ||
      filledCount < 5 ||
      pendingBustSlot !== null
    ) {
      return;
    }
    recoveredRef.current = true;
    const finalTotal = picks.reduce(
      (s, pIdx) => s + (PARSED_PLAYERS[pIdx]?.stats?.[puzzle.m] || 0),
      0
    );
    const res = scoreStatTarget(finalTotal, puzzle.t);
    const pctStr = ((finalTotal / puzzle.t) * 100).toFixed(1);
    const summary =
      finalTotal > puzzle.t
        ? `BUST (${finalTotal.toLocaleString()}/${puzzle.t.toLocaleString()})`
        : `${pctStr}% (${finalTotal.toLocaleString()}/${puzzle.t.toLocaleString()})`;
    const bars = picks
      .map((pIdx) => {
        const v = PARSED_PLAYERS[pIdx]?.stats?.[puzzle.m] || 0;
        const share = v / puzzle.t;
        return share >= 0.28 ? "🟧" : share >= 0.16 ? "🟩" : "🟦";
      })
      .join("");
    const heart = usedFreeKick ? " ❤️" : "";
    const shareText = `AFL Stat Target #${puzzleNum}${heart}\n${modeMeta.label} — Target ${puzzle.t.toLocaleString()}\n${bars} ${summary}\nScore: ${res.score}/100`;
    setSubmitted(true);
    onCompleteDaily?.("stattarget", {
      won: res.won,
      score: res.score,
      summary: usedFreeKick ? `${summary} ❤️` : summary,
      total: finalTotal,
      target: puzzle.t,
      usedFreeKick: Boolean(usedFreeKick),
      share: shareText,
    });
  }, [
    isPractice,
    isDone,
    todayResult,
    filledCount,
    pendingBustSlot,
    picks,
    usedFreeKick,
    puzzle,
    puzzleNum,
    modeMeta.label,
    onCompleteDaily,
  ]);

  const handleStartPractice = () => {
    if (!vaultUnlocked) {
      onRequireVault?.("practice");
      return;
    }
    hapticTap(8);
    setPracticeOffset((n) => n + 1);
    setPicks([null, null, null, null, null]);
    setActiveSlot(0);
    setQuery("");
    setSubmitted(false);
  };

  const handleBackToDaily = () => {
    hapticTap(6);
    setPracticeOffset(0);
    const draft = readArcadeDraft(currentSeat, "stattarget", dateKey);
    const dPicks =
      Array.isArray(draft?.picks) && draft.picks.length === 5
        ? draft.picks
        : [null, null, null, null, null];
    setPicks(dPicks);
    const fe = dPicks.findIndex((x) => x === null);
    setActiveSlot(fe >= 0 ? fe : 0);
    setQuery("");
    setSubmitted(Boolean(todayResult));
  };

  const handleShare = async () => {
    const pctStr = ((runningTotal / puzzle.t) * 100).toFixed(1);
    const summary =
      runningTotal > puzzle.t
        ? `BUST (${runningTotal.toLocaleString()}/${puzzle.t.toLocaleString()})`
        : `${pctStr}% (${runningTotal.toLocaleString()}/${puzzle.t.toLocaleString()})`;
    const txt =
      todayResult?.share ||
      `AFL Stat Target #${puzzleNum}\n${modeMeta.label} — Target ${puzzle.t.toLocaleString()}\n${summary} · ${outcome?.score || 0}/100`;
    await shareResult(txt, {
      gameId: "stattarget",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Stat Target result!",
    });
  };

  const remaining = puzzle.t - runningTotal;
  const slotsLeft = 5 - filledCount;
  const meterClass = isBusted
    ? "is-bust"
    : pct >= 94
      ? "is-bullseye"
      : pct >= 80
        ? "is-close"
        : "";

  const examplePlayers = useMemo(
    () => (puzzle.ex || []).map((idx) => PARSED_PLAYERS[idx]).filter(Boolean),
    [puzzle.ex]
  );
  const exampleTotal = useMemo(
    () =>
      examplePlayers.reduce(
        (s, p) => s + (p.stats?.[puzzle.m] || 0),
        0
      ),
    [examplePlayers, puzzle.m]
  );

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head">
        <div>
          <div className="arc-kicker">
            {isPractice
              ? `PRACTICE ROLL #${practiceOffset}`
              : `DAILY PUZZLE #${puzzleNum} · ${dateKey}`}
          </div>
          <h2 className="arc-game-title">🎲 Stat Target — Hit the Number</h2>
          <p className="sub" style={{ fontSize: 12.5, margin: "3px 0 0" }}>
            Pick 1 player from each of the 5 clubs to land as close to the target
            as possible <strong>without going over</strong>!
          </p>
        </div>
        <div className="arc-mode-btns">
          {isPractice ? (
            <>
              <button type="button" className="btn btn-sm" onClick={handleBackToDaily}>
                Today&apos;s Daily
              </button>
              <button
                type="button"
                className="btn btn-sm btn-p"
                onClick={handleStartPractice}
              >
                New Roll 🎲
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-sm" onClick={handleStartPractice}>
              {vaultUnlocked ? "Practice Mode" : "Practice Mode ☕"}
            </button>
          )}
        </div>
      </div>

      {/* Hero Target Meter */}
      <div className={`card st-meter-card ${meterClass}`}>
        <div className="st-meter-top">
          <div>
            <span className="pill p-info">{modeMeta.label}</span>
            <div className="st-target-line">
              Target: <strong>{puzzle.t.toLocaleString()}</strong>{" "}
              <span className="sub">{modeMeta.unit}</span>
            </div>
          </div>
          <div className="st-current-box">
            <div className="st-current-val">
              {runningTotal.toLocaleString()}
              <span> / {puzzle.t.toLocaleString()}</span>
            </div>
            <div className="st-current-sub">
              {isBusted ? (
                <span className="st-bust-txt">
                  BUST by +{(runningTotal - puzzle.t).toLocaleString()}
                </span>
              ) : slotsLeft > 0 ? (
                <span>
                  {remaining.toLocaleString()} left · avg{" "}
                  <strong>{Math.max(0, Math.round(remaining / slotsLeft)).toLocaleString()}</strong>
                  /club
                </span>
              ) : (
                <span>{pct.toFixed(1)}% of target</span>
              )}
            </div>
          </div>
        </div>
        <div className="st-bar-track" aria-hidden="true">
          <div
            className={`st-bar-fill ${meterClass}`}
            style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
          />
        </div>
      </div>

      {/* 5 Club Slots */}
      <div className="st-slots-grid">
        {puzzle.clubs.map((clubCode, slotIdx) => {
          const pIdx = picks[slotIdx];
          const pl = pIdx !== null ? PARSED_PLAYERS[pIdx] : null;
          const val = pl ? pl.stats[puzzle.m] : null;
          const isActive = !isDone && activeSlot === slotIdx;
          return (
            <button
              key={`${clubCode}-${slotIdx}`}
              type="button"
              className={`st-slot-card ${isActive ? "is-active" : ""} ${pl ? "is-filled" : ""}`}
              onClick={() => {
                if (isDone || pl) return;
                hapticTap(5);
                setActiveSlot(slotIdx);
                setQuery("");
                inputRef.current?.focus();
              }}
              disabled={isDone && !pl}
            >
              <div className="st-slot-head">
                <ClubBadge code={clubCode} />
                <span className="st-slot-num">Club {slotIdx + 1}</span>
              </div>
              {pl ? (
                <div className="st-slot-picked">
                  <div className="st-slot-name">{pl.name}</div>
                  <div className="st-slot-stat">
                    +{val.toLocaleString()} {modeMeta.unit}
                  </div>
                </div>
              ) : (
                <div className="st-slot-empty">
                  {isActive ? "Picking now..." : `Pick ${clubName(clubCode)}`}
                </div>
              )}
            </button>
          );
        })}
      </div>

      {/* Daily Free Kick Bust Saver */}
      {pendingBustSlot !== null && (
        <FreeKickPrompt
          title={`BUST! (${runningTotal.toLocaleString()} / ${puzzle.t.toLocaleString()})`}
          description="Use today's 1× Daily Free Kick to undo your 5th pick and choose a safer player?"
          acceptLabel="❤️ Undo 5th Pick"
          declineLabel="Accept Bust"
          onAccept={handleAcceptFreeKick}
          onDecline={handleDeclineFreeKick}
        />
      )}

      {/* Club-Filtered Player Picker */}
      {!isDone && pendingBustSlot === null && (
        <div className="card st-picker-card">
          <div className="st-picker-head">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ClubBadge code={activeClub} />
              <strong>
                Pick a {isSeason2026 ? "2026 " : ""}
                {clubName(activeClub)} player (Slot {activeSlot + 1}/5)
              </strong>
            </div>
            <span className="sub" style={{ fontSize: 11.5 }}>
              {eligibleForActiveClub.length} players eligible
            </span>
          </div>
          <input
            ref={inputRef}
            type="text"
            className="inp"
            placeholder={
              isSeason2026
                ? `Search 2026 ${clubName(activeClub)} players...`
                : `Search ${clubName(activeClub)} players (incl. former players)...`
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
          />
          <div className="st-cand-list">
            {searchResults.length === 0 ? (
              <div className="sub" style={{ padding: 10, fontSize: 12.5 }}>
                No matching {isSeason2026 ? "2026 " : ""}
                {clubName(activeClub)} players found.
              </div>
            ) : (
              searchResults.map((pl) => (
                <button
                  key={pl.idx}
                  type="button"
                  className="st-cand-btn"
                  onClick={() => handleSelectPlayer(pl)}
                >
                  <span className="st-cand-name">{pl.name}</span>
                  <span className="st-cand-clubs">
                    {isSeason2026 ? pl.club2026 : pl.clubs.join(" · ")}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* Finished Result Banner */}
      {isDone && outcome && (
        <div className={`card arc-result-box ${outcome.won ? "is-win" : "is-loss"}`}>
          <div className="arc-res-top">
            <div>
              <div className="arc-res-title">
                {outcome.won ? "🎯 " : "💥 "}
                {outcome.tag} ({outcome.score} pts)
              </div>
              <div className="sub" style={{ fontSize: 12.5 }}>
                Final Total: <strong>{runningTotal.toLocaleString()}</strong> vs{" "}
                <strong>{puzzle.t.toLocaleString()}</strong> {modeMeta.unit} (
                {pct.toFixed(1)}%)
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className="btn btn-sm btn-p" onClick={handleShare}>
                Copy Share
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleStartPractice}
              >
                Play Another 🎲
              </button>
            </div>
          </div>

          {examplePlayers.length === 5 && (
            <div className="st-example-box">
              <div className="sub" style={{ fontSize: 11.5, marginBottom: 6 }}>
                Example Bullseye Lineup ({exampleTotal.toLocaleString()} /{" "}
                {puzzle.t.toLocaleString()} ·{" "}
                {((exampleTotal / puzzle.t) * 100).toFixed(1)}%):
              </div>
              <div className="st-example-chips">
                {examplePlayers.map((pl, idx) => (
                  <button
                    key={pl.idx}
                    type="button"
                    className="st-ex-chip"
                    onClick={() => onOpenPlayer?.(pl.name)}
                    disabled={!onOpenPlayer}
                  >
                    <ClubBadge code={puzzle.clubs[idx]} showCode={false} />
                    <span>{pl.name}</span>
                    <strong>{pl.stats[puzzle.m].toLocaleString()}</strong>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Today's Crew / Public Scores Strip */}
    </div>
  );
}
