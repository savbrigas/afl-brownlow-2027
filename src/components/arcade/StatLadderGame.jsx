import { useEffect, useMemo, useRef, useState } from "react";
import { shareResult } from "../../lib/arcadeShare";
import { LADDER_PUZZLES } from "../../data/arcadeStatLadderData";
import {
  calcHitMaskStats,
  mergeCrowdRowsWithSelf,
} from "../../lib/arcadeCrowdStats";
import {
  getPuzzleNumber,
  readArcadeDraft,
  saveArcadeDraft,
  seededIndex,
  seededRandom,
} from "../../lib/arcadeEngine";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";

const MAX_TRIES = 3;

function buildInitialOrder(seedKey) {
  const rng = seededRandom(`${seedKey}::shuffle`);
  const arr = [0, 1, 2, 3, 4];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // Never start already in exact sorted order [0,1,2,3,4]
  if (arr.every((v, idx) => v === idx)) {
    [arr[0], arr[4]] = [arr[4], arr[0]];
    [arr[1], arr[3]] = [arr[3], arr[1]];
  }
  return arr;
}

function evaluateOrder(order) {
  return order.map((trueRank, slotIdx) => {
    const diff = trueRank - slotIdx;
    if (diff === 0) return { status: "exact", dir: "" };
    // trueRank < slotIdx means the player actually belongs HIGHER (#1 is top, index 0)
    const dir = trueRank < slotIdx ? "up" : "down";
    return {
      status: Math.abs(diff) === 1 ? "close" : "far",
      dir,
    };
  });
}

function emojiForRow(evalRow) {
  return evalRow
    .map((e) => (e.status === "exact" ? "🟩" : e.status === "close" ? "🟨" : "⬜"))
    .join("");
}

export function StatLadderGame({
  currentSeat,
  currentPlayerId = "",
  dateKey,
  todayResult,
  todayCrowdRows = [],
  onCompleteDaily,
  onOpenPlayer,
  vaultUnlocked = true,
  onRequireVault,
  onToast,
}) {
  const [practiceOffset, setPracticeOffset] = useState(0);
  const isPractice = practiceOffset > 0;
  const puzzleNum = getPuzzleNumber(dateKey);

  const puzzleIdx = useMemo(() => {
    const base = seededIndex(dateKey, "statladder_v1", LADDER_PUZZLES.length);
    return (base + practiceOffset) % LADDER_PUZZLES.length;
  }, [dateKey, practiceOffset]);

  const puzzle = LADDER_PUZZLES[puzzleIdx];
  const seedId = isPractice ? `prac_${practiceOffset}_${puzzleIdx}` : dateKey;

  const [order, setOrder] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "statladder", dateKey);
    if (Array.isArray(draft?.order) && draft.order.length === 5) {
      return draft.order;
    }
    return buildInitialOrder(dateKey);
  });
  const [attempts, setAttempts] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "statladder", dateKey);
    return Array.isArray(draft?.attempts) ? draft.attempts : [];
  });
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [dragFrom, setDragFrom] = useState(null);
  const [submitted, setSubmitted] = useState(
    () => Boolean(todayResult) && !isPractice
  );

  useEffect(() => {
    if (isPractice) return;
    saveArcadeDraft(currentSeat, "statladder", dateKey, { order, attempts });
  }, [order, attempts, currentSeat, dateKey, isPractice]);

  const lastAttempt = attempts.length > 0 ? attempts[attempts.length - 1] : null;
  const lockedSlots = useMemo(() => {
    const set = new Set();
    if (lastAttempt) {
      lastAttempt.evals.forEach((ev, idx) => {
        if (ev.status === "exact") set.add(idx);
      });
    }
    return set;
  }, [lastAttempt]);

  const solved = Boolean(
    lastAttempt && lastAttempt.evals.every((e) => e.status === "exact")
  );
  const outOfTries = attempts.length >= MAX_TRIES && !solved;
  const isDone = solved || outOfTries || (submitted && !isPractice);

  const finalScore = useMemo(() => {
    if (solved) {
      return attempts.length === 1 ? 100 : attempts.length === 2 ? 80 : 60;
    }
    if (outOfTries && lastAttempt) {
      const greens = lastAttempt.evals.filter((e) => e.status === "exact").length;
      return greens * 10;
    }
    return 0;
  }, [solved, outOfTries, attempts.length, lastAttempt]);

  const swapSlots = (a, b) => {
    if (isDone || a === b) return;
    if (lockedSlots.has(a) || lockedSlots.has(b)) return;
    hapticTap(7);
    setOrder((prev) => {
      const next = [...prev];
      [next[a], next[b]] = [next[b], next[a]];
      return next;
    });
    setSelectedSlot(null);
  };

  const nudgeSlot = (slotIdx, delta) => {
    if (isDone || lockedSlots.has(slotIdx)) return;
    let target = slotIdx + delta;
    while (target >= 0 && target < 5 && lockedSlots.has(target)) {
      target += delta;
    }
    if (target < 0 || target >= 5) return;
    swapSlots(slotIdx, target);
  };

  const handleCardTap = (slotIdx) => {
    if (isDone || lockedSlots.has(slotIdx)) return;
    if (selectedSlot === null) {
      hapticTap(5);
      setSelectedSlot(slotIdx);
    } else if (selectedSlot === slotIdx) {
      setSelectedSlot(null);
    } else {
      swapSlots(selectedSlot, slotIdx);
    }
  };

  const handleLockIn = () => {
    if (isDone) return;
    hapticTap(12);
    const evals = evaluateOrder(order);
    const nextAttempts = [...attempts, { order: [...order], evals }];
    setAttempts(nextAttempts);
    setSelectedSlot(null);

    const isWin = evals.every((e) => e.status === "exact");
    const isEnd = isWin || nextAttempts.length >= MAX_TRIES;
    if (isEnd) {
      const greens = evals.filter((e) => e.status === "exact").length;
      const score = isWin
        ? nextAttempts.length === 1
          ? 100
          : nextAttempts.length === 2
            ? 80
            : 60
        : greens * 10;
      const summary = isWin
        ? `5/5 in ${nextAttempts.length}/${MAX_TRIES}`
        : `${greens}/5`;
      const grid = nextAttempts.map((a) => emojiForRow(a.evals)).join("\n");
      const shareText = `AFL Stat Ladder #${puzzleNum}\n${puzzle.cat} (${summary})\n${grid}\nScore: ${score}/100`;

      if (!isPractice && !todayResult) {
        const hm = [0, 1, 2, 3, 4].map((rank) =>
          order[rank] === rank ? 1 : 0
        );
        setSubmitted(true);
        onCompleteDaily?.("statladder", {
          won: isWin,
          score,
          summary,
          guesses: nextAttempts.length,
          share: shareText,
          hm,
        });
      }
    }
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      isPractice ||
      !isDone ||
      todayResult ||
      recoveredRef.current ||
      attempts.length === 0
    ) {
      return;
    }
    recoveredRef.current = true;
    const last = attempts[attempts.length - 1];
    const evals = last?.evals || [];
    const lastOrder = last?.order || order;
    const isWin = evals.length === 5 && evals.every((e) => e.status === "exact");
    const greens = evals.filter((e) => e.status === "exact").length;
    const score = isWin
      ? attempts.length === 1
        ? 100
        : attempts.length === 2
          ? 80
          : 60
      : greens * 10;
    const summary = isWin
      ? `5/5 in ${attempts.length}/${MAX_TRIES}`
      : `${greens}/5`;
    const grid = attempts.map((a) => emojiForRow(a.evals)).join("\n");
    const shareText = `AFL Stat Ladder #${puzzleNum}\n${puzzle.cat} (${summary})\n${grid}\nScore: ${score}/100`;
    const hm = [0, 1, 2, 3, 4].map((rank) =>
      lastOrder[rank] === rank ? 1 : 0
    );
    setSubmitted(true);
    onCompleteDaily?.("statladder", {
      won: isWin,
      score,
      summary,
      guesses: attempts.length,
      share: shareText,
      hm,
    });
  }, [isPractice, isDone, todayResult, attempts, order, puzzle.cat, puzzleNum, onCompleteDaily]);

  const crowdHitStats = useMemo(() => {
    if (!isDone || isPractice) {
      return { sampleSize: 0, slotCounts: [], slotPcts: [] };
    }
    const selfHm =
      Array.isArray(todayResult?.hm) && todayResult.hm.length >= 5
        ? todayResult.hm
        : lastAttempt?.order
          ? [0, 1, 2, 3, 4].map((rank) =>
              lastAttempt.order[rank] === rank ? 1 : 0
            )
          : solved
            ? [1, 1, 1, 1, 1]
            : null;
    const merged = selfHm
      ? mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, { hm: selfHm })
      : todayCrowdRows;
    return calcHitMaskStats(merged, 5);
  }, [isDone, isPractice, todayResult, lastAttempt, solved, todayCrowdRows, currentPlayerId]);

  const handleStartPractice = () => {
    if (!vaultUnlocked) {
      onRequireVault?.("practice");
      return;
    }
    hapticTap(8);
    const nextOff = practiceOffset + 1;
    const base = seededIndex(dateKey, "statladder_v1", LADDER_PUZZLES.length);
    const nextIdx = (base + nextOff) % LADDER_PUZZLES.length;
    setPracticeOffset(nextOff);
    setOrder(buildInitialOrder(`prac_${nextOff}_${nextIdx}`));
    setAttempts([]);
    setSelectedSlot(null);
    setSubmitted(false);
  };

  const handleBackToDaily = () => {
    hapticTap(6);
    const draft = readArcadeDraft(currentSeat, "statladder", dateKey);
    setPracticeOffset(0);
    setOrder(
      Array.isArray(draft?.order) && draft.order.length === 5
        ? draft.order
        : buildInitialOrder(dateKey)
    );
    setAttempts(Array.isArray(draft?.attempts) ? draft.attempts : []);
    setSelectedSlot(null);
    setSubmitted(Boolean(todayResult));
  };

  const handleShare = async () => {
    const grid = attempts.map((a) => emojiForRow(a.evals)).join("\n");
    const txt =
      todayResult?.share ||
      `AFL Stat Ladder #${puzzleNum}\n${puzzle.cat}\n${grid}\nScore: ${finalScore}/100`;
    await shareResult(txt, {
      gameId: "statladder",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Stat Ladder result!",
    });
  };

  // When done, display players in their TRUE #1 -> #5 order with real stat numbers!
  const displayOrder = isDone ? [0, 1, 2, 3, 4] : order;

  return (
    <div className="arc-game-wrap" data-seed={seedId}>
      <div className="arc-game-head">
        <div>
          <div className="arc-kicker">
            {isPractice
              ? `PRACTICE LADDER #${practiceOffset}`
              : `DAILY PUZZLE #${puzzleNum} · ${dateKey}`}
          </div>
          <h2 className="arc-game-title">🪜 Stat Ladder — Rank 5</h2>
          <p className="sub" style={{ fontSize: 12.5, margin: "3px 0 0" }}>
            Tap two players to swap (or use ▲ / ▼) to rank them{" "}
            <strong>#1 Highest → #5 Lowest</strong>. Exact green spots lock in
            for your next try!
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
                New Ladder 🪜
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-sm" onClick={handleStartPractice}>
              {vaultUnlocked ? "Practice Mode" : "Practice Mode ☕"}
            </button>
          )}
        </div>
      </div>

      {/* Prompt Card */}
      <div className="card sl-prompt-card">
        <div className="sl-prompt-left">
          <span className="pill p-info">{puzzle.cat}</span>
          <strong className="sl-prompt-title">{puzzle.pr}</strong>
        </div>
        <div className="sl-tries-pill">
          Try <strong>{Math.min(MAX_TRIES, attempts.length + (isDone ? 0 : 1))}</strong> /{" "}
          {MAX_TRIES}
        </div>
      </div>

      {/* Attempt History Dots */}
      {attempts.length > 0 && (
        <div className="sl-history-bar">
          {attempts.map((a, idx) => (
            <span key={idx} className="sl-hist-chip">
              Try {idx + 1}: {emojiForRow(a.evals)}
            </span>
          ))}
        </div>
      )}

      {/* 5-Slot Interactive Ladder */}
      <div className="sl-ladder-list">
        {displayOrder.map((trueRank, slotIdx) => {
          const [name, club, val] = puzzle.it[trueRank];
          const isLocked = !isDone && lockedSlots.has(slotIdx);
          const isSelected = !isDone && selectedSlot === slotIdx;
          // Show last feedback badge for this player if still playing
          let feedback = null;
          if (!isDone && lastAttempt) {
            const prevPos = lastAttempt.order.indexOf(trueRank);
            if (prevPos === slotIdx) {
              feedback = lastAttempt.evals[prevPos];
            }
          }
          const cardStateClass = isDone
            ? "is-exact"
            : isLocked
              ? "is-exact"
              : feedback?.status === "close"
                ? "is-close"
                : feedback?.status === "far"
                  ? "is-far"
                  : "";

          return (
            <div
              key={`${name}-${trueRank}`}
              className={`sl-row-card ${cardStateClass} ${isSelected ? "is-selected" : ""}`}
              draggable={!isDone && !isLocked}
              onDragStart={() => setDragFrom(slotIdx)}
              onDragOver={(e) => {
                if (!isDone && !isLocked) e.preventDefault();
              }}
              onDrop={() => {
                if (dragFrom !== null && dragFrom !== slotIdx) {
                  swapSlots(dragFrom, slotIdx);
                }
                setDragFrom(null);
              }}
              onClick={() => handleCardTap(slotIdx)}
            >
              <div className="sl-rank-num">
                #{slotIdx + 1}
                <span className="sl-rank-sub">
                  {slotIdx === 0 ? "MOST" : slotIdx === 4 ? "LEAST" : ""}
                </span>
              </div>

              <div className="sl-player-main">
                <ClubBadge code={club} />
                <div style={{ minWidth: 0 }}>
                  {isDone && onOpenPlayer ? (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPlayer(name);
                      }}
                    >
                      <strong>{name}</strong>
                    </button>
                  ) : (
                    <strong className="sl-player-name">{name}</strong>
                  )}
                  {isSelected && (
                    <div className="sl-swap-hint">Tap another player to swap</div>
                  )}
                  {!isDone && feedback && (
                    <div className="sl-fb-line">
                      {feedback.status === "exact"
                        ? "🟩 Exact Rank (Locked)"
                        : feedback.status === "close"
                          ? `🟨 Off by 1 (${feedback.dir === "up" ? "Move ↑ Higher" : "Move ↓ Lower"})`
                          : `⬜ ${feedback.dir === "up" ? "Move ↑ Higher" : "Move ↓ Lower"}`}
                    </div>
                  )}
                </div>
              </div>

              {isDone ? (
                <div className="sl-stat-reveal">
                  <strong>{val.toLocaleString()}</strong>
                  <span>{puzzle.u}</span>
                  {!isPractice &&
                    crowdHitStats.sampleSize > 0 &&
                    crowdHitStats.slotPcts[trueRank] !== null && (
                      <span
                        className="arc-slot-pct"
                        title={`${crowdHitStats.slotCounts[trueRank]} of ${crowdHitStats.sampleSize} players placed #${slotIdx + 1} right`}
                      >
                        {crowdHitStats.slotPcts[trueRank]}% right
                      </span>
                    )}
                </div>
              ) : isLocked ? (
                <span className="sl-lock-badge" title="Locked in exact rank">
                  🔒 ✓
                </span>
              ) : (
                <div
                  className="sl-nudge-btns"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    className="sl-nudge-btn"
                    onClick={() => nudgeSlot(slotIdx, -1)}
                    disabled={slotIdx === 0}
                    aria-label={`Move ${name} up`}
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    className="sl-nudge-btn"
                    onClick={() => nudgeSlot(slotIdx, 1)}
                    disabled={slotIdx === 4}
                    aria-label={`Move ${name} down`}
                  >
                    ▼
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Lock-in Button */}
      {!isDone && (
        <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
          <button
            type="button"
            className="btn btn-p"
            style={{ width: "100%" }}
            onClick={handleLockIn}
          >
            Lock In Ranking (Try {attempts.length + 1} of {MAX_TRIES})
          </button>
        </div>
      )}

      {/* Result Banner */}
      {isDone && (
        <div
          className={`card arc-result-box ${solved ? "is-win" : "is-loss"}`}
          style={{ marginTop: 12 }}
        >
          <div className="arc-res-top">
            <div>
              <div className="arc-res-title">
                {solved
                  ? `🪜 Nailed It in ${attempts.length}/${MAX_TRIES}! (${finalScore} pts)`
                  : `Out of Tries — True #1 → #5 Order Revealed (${finalScore} pts)`}
              </div>
              <div className="sub" style={{ fontSize: 12.5 }}>
                {puzzle.cat} · {puzzle.it[0][0]} led with{" "}
                <strong>
                  {puzzle.it[0][2].toLocaleString()} {puzzle.u}
                </strong>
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
                Next Ladder 🪜
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Today's Scores Strip */}
    </div>
  );
}
