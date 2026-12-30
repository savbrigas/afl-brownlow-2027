import { useEffect, useMemo, useRef, useState } from "react";
import { shareResult } from "../../lib/arcadeShare";
import { clubName } from "../../data/config";
import {
  TM_CLUBS,
  TM_EDGES,
  TM_PLAYERS,
  TM_PUZZLES,
} from "../../data/arcadeTeammateData";
import { mergeCrowdRowsWithSelf } from "../../lib/arcadeCrowdStats";
import {
  getPuzzleNumber,
  matchesPlayerQuery,
  readArcadeDraft,
  saveArcadeDraft,
  seededIndex,
} from "../../lib/arcadeEngine";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { StageDistributionCard } from "./ArcadeCrowdStats";
import { FreeKickPrompt } from "./FreeKickPrompt";

const PARSED_TM = TM_PLAYERS.map((row, idx) => {
  const cStr = row[2] || "";
  const clubs = [];
  for (let i = 0; i < cStr.length; i += 2) {
    const ci = Number(cStr.slice(i, i + 2));
    if (TM_CLUBS[ci]) clubs.push(TM_CLUBS[ci]);
  }
  return {
    idx,
    name: row[0],
    club: TM_CLUBS[row[1]] || clubs[0] || "ADE",
    clubs,
  };
});

// Build symmetric adjacency map once lazily on module import
const ADJ_MAP = (() => {
  const map = new Map();
  TM_EDGES.forEach((line, u) => {
    if (!line) return;
    const parts = line.split(",");
    for (let i = 0; i < parts.length; i += 1) {
      const [vStr, cStr, gStr] = parts[i].split(":");
      const v = Number(vStr);
      const club = TM_CLUBS[Number(cStr)] || "";
      const games = Number(gStr) || 1;
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      map.set(key, { club, games });
    }
  });
  return map;
})();

function getEdge(u, v) {
  if (u === v || u == null || v == null) return null;
  const key = u < v ? `${u}:${v}` : `${v}:${u}`;
  return ADJ_MAP.get(key) || null;
}

function scoreTeammateChain(hops, par, usedHint) {
  const diff = hops - par;
  let base = 40;
  if (diff <= 0) base = 100;
  else if (diff === 1) base = 85;
  else if (diff === 2) base = 70;
  else if (diff === 3) base = 55;
  return Math.max(25, base - (usedHint ? 10 : 0));
}

const MAX_HOPS = 6;

const TEAMMATE_CHAIN_DATE_OVERRIDES = {
  "2026-12-31": 42, // Lachie Neale -> Max Holmes (replaces Jarman Impey -> Ryan Lester)
};

export function TeammateChainGame({
  currentSeat,
  currentPlayerId = "",
  dateKey,
  todayResult,
  todayCrowdRows = [],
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
    const overrideIdx = TEAMMATE_CHAIN_DATE_OVERRIDES[dateKey];
    const baseIdx =
      overrideIdx !== undefined
        ? overrideIdx
        : seededIndex(dateKey, "teammatechain_v1", TM_PUZZLES.length);
    const idx = (baseIdx + practiceOffset) % TM_PUZZLES.length;
    return TM_PUZZLES[idx];
  }, [dateKey, practiceOffset]);

  const startPlayer = PARSED_TM[puzzle.s];
  const endPlayer = PARSED_TM[puzzle.e];

  const [chain, setChain] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "teammatechain", dateKey);
    if (
      Array.isArray(draft?.chain) &&
      draft.chain.length >= 1 &&
      draft.chain[0] === puzzle.s
    ) {
      return draft.chain;
    }
    return [puzzle.s];
  });
  const [usedHint, setUsedHint] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "teammatechain", dateKey);
    return draft?.chain?.[0] === puzzle.s ? Boolean(draft?.usedHint) : false;
  });
  const [gaveUp, setGaveUp] = useState(() => {
    const draft = readArcadeDraft(currentSeat, "teammatechain", dateKey);
    return draft?.chain?.[0] === puzzle.s ? Boolean(draft?.gaveUp) : false;
  });
  const [usedFreeKick, setUsedFreeKick] = useState(() => {
    if (todayResult?.usedFreeKick) return true;
    const draft = readArcadeDraft(currentSeat, "teammatechain", dateKey);
    return draft?.chain?.[0] === puzzle.s ? Boolean(draft?.usedFreeKick) : false;
  });
  const [pendingFreeKick, setPendingFreeKick] = useState(false);
  const [query, setQuery] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [submitted, setSubmitted] = useState(
    () => Boolean(todayResult) && !isPractice
  );
  const inputRef = useRef(null);

  useEffect(() => {
    if (isPractice) return;
    saveArcadeDraft(currentSeat, "teammatechain", dateKey, {
      chain,
      usedHint,
      gaveUp,
      usedFreeKick,
    });
  }, [chain, usedHint, gaveUp, usedFreeKick, currentSeat, dateKey, isPractice]);

  const tailIdx = chain[chain.length - 1];
  const tailPlayer = PARSED_TM[tailIdx];
  const solved = tailIdx === puzzle.e;
  const hops = chain.length - 1;
  const maxHops = MAX_HOPS + (!isPractice && usedFreeKick ? 1 : 0);
  const isDone =
    !pendingFreeKick && (solved || gaveUp || (submitted && !isPractice));
  const finalScore = solved
    ? scoreTeammateChain(hops, puzzle.p, usedHint)
    : 0;

  const usedSet = useMemo(() => new Set(chain), [chain]);

  const searchResults = useMemo(() => {
    const q = query.trim();
    if (q.length < 2) return [];
    const ql = q.toLowerCase();
    return PARSED_TM.filter(
      (p) => !usedSet.has(p.idx) && matchesPlayerQuery(p.name, q)
    )
      .sort((a, b) => {
        const aS = a.name.toLowerCase().startsWith(ql) ? 0 : 1;
        const bS = b.name.toLowerCase().startsWith(ql) ? 0 : 1;
        return aS - bS || a.name.localeCompare(b.name);
      })
      .slice(0, 10);
  }, [query, usedSet]);

  const finishGame = (finalChain, didWin, fkUsed = usedFreeKick) => {
    const totalHops = finalChain.length - 1;
    const score = didWin
      ? scoreTeammateChain(totalHops, puzzle.p, usedHint)
      : 0;
    const heart = fkUsed ? " ❤️" : "";
    const summary = didWin
      ? `${totalHops} hop${totalHops === 1 ? "" : "s"} (Par ${puzzle.p})${heart}`
      : `DNF (Par ${puzzle.p})${heart}`;
    const icons = didWin
      ? "🔗".repeat(totalHops) + (totalHops <= puzzle.p ? " ⭐" : "")
      : "❌";
    const shareText = `AFL Teammate Chain #${puzzleNum}${heart}\n${startPlayer.name} → ${endPlayer.name}\n${icons} ${summary}${usedHint ? " (Hint)" : ""}\nScore: ${score}/100`;

    if (!isPractice && !todayResult) {
      setSubmitted(true);
      onCompleteDaily?.("teammatechain", {
        won: didWin,
        score,
        summary,
        hops: didWin ? totalHops : 0,
        usedFreeKick: Boolean(fkUsed),
        share: shareText,
      });
    }
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      isPractice ||
      !isDone ||
      pendingFreeKick ||
      todayResult ||
      recoveredRef.current ||
      (!solved && !gaveUp)
    ) {
      return;
    }
    recoveredRef.current = true;
    const didWin = Boolean(solved);
    const totalHops = chain.length - 1;
    const score = didWin
      ? scoreTeammateChain(totalHops, puzzle.p, usedHint)
      : 0;
    const heart = usedFreeKick ? " ❤️" : "";
    const summary = didWin
      ? `${totalHops} hop${totalHops === 1 ? "" : "s"} (Par ${puzzle.p})${heart}`
      : `DNF (Par ${puzzle.p})${heart}`;
    const icons = didWin
      ? "🔗".repeat(totalHops) + (totalHops <= puzzle.p ? " ⭐" : "")
      : "❌";
    const shareText = `AFL Teammate Chain #${puzzleNum}${heart}\n${startPlayer.name} → ${endPlayer.name}\n${icons} ${summary}${usedHint ? " (Hint)" : ""}\nScore: ${score}/100`;
    setSubmitted(true);
    onCompleteDaily?.("teammatechain", {
      won: didWin,
      score,
      summary,
      hops: didWin ? totalHops : 0,
      usedFreeKick: Boolean(usedFreeKick),
      share: shareText,
    });
  }, [isPractice, isDone, pendingFreeKick, todayResult, solved, gaveUp, chain.length, puzzle.p, usedHint, usedFreeKick, puzzleNum, startPlayer.name, endPlayer.name, onCompleteDaily]);

  const handlePickPlayer = (cand) => {
    if (isDone || pendingFreeKick) return;
    setErrMsg("");
    const edge = getEdge(tailIdx, cand.idx);
    if (!edge) {
      hapticTap(20);
      setErrMsg(
        `${cand.name} never played an AFL match on the same team as ${tailPlayer.name}.`
      );
      return;
    }

    hapticTap(10);
    setQuery("");

    // Did they pick the target directly?
    if (cand.idx === puzzle.e) {
      const nextChain = [...chain, cand.idx];
      setChain(nextChain);
      finishGame(nextChain, true);
      return;
    }

    // Auto-close! If cand is ALSO a verified teammate of the Goal Star, snap the closing link immediately!
    const closingEdge = getEdge(cand.idx, puzzle.e);
    if (closingEdge) {
      const nextChain = [...chain, cand.idx, puzzle.e];
      setChain(nextChain);
      finishGame(nextChain, true);
      return;
    }

    const nextChain = [...chain, cand.idx];
    setChain(nextChain);

    if (nextChain.length - 1 >= maxHops) {
      if (!isPractice && !todayResult && freeKickAvailable && !usedFreeKick) {
        setPendingFreeKick(true);
      } else {
        setGaveUp(true);
        finishGame(nextChain, false);
      }
    }
  };

  const handleAcceptFreeKick = () => {
    onUseFreeKick?.("teammatechain");
    setUsedFreeKick(true);
    setPendingFreeKick(false);
    setChain((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
    onToast?.("❤️ Free Kick used! Last hop undone & +1 extra hop unlocked.");
  };

  const handleDeclineFreeKick = () => {
    setPendingFreeKick(false);
    setGaveUp(true);
    finishGame(chain, false, usedFreeKick);
  };

  const handleUndo = () => {
    if (isDone || chain.length <= 1) return;
    hapticTap(6);
    setErrMsg("");
    setChain((prev) => prev.slice(0, -1));
  };

  const handleUseHint = () => {
    if (isDone || usedHint) return;
    hapticTap(8);
    setUsedHint(true);
  };

  const handleGiveUp = () => {
    if (isDone) return;
    hapticTap(12);
    setGaveUp(true);
    finishGame(chain, false);
  };

  const handleNewPractice = () => {
    if (!vaultUnlocked) {
      onRequireVault?.("practice");
      return;
    }
    hapticTap(8);
    const nextOff = practiceOffset + 1;
    const baseIdx = seededIndex(dateKey, "teammatechain_v1", TM_PUZZLES.length);
    const nextP = TM_PUZZLES[(baseIdx + nextOff) % TM_PUZZLES.length];
    setPracticeOffset(nextOff);
    setChain([nextP.s]);
    setUsedHint(false);
    setGaveUp(false);
    setQuery("");
    setErrMsg("");
    setSubmitted(false);
  };

  const handleBackToDaily = () => {
    hapticTap(6);
    const baseIdx = seededIndex(dateKey, "teammatechain_v1", TM_PUZZLES.length);
    const dailyP = TM_PUZZLES[baseIdx];
    const draft = readArcadeDraft(currentSeat, "teammatechain", dateKey);
    setPracticeOffset(0);
    setChain(
      Array.isArray(draft?.chain) && draft.chain[0] === dailyP.s
        ? draft.chain
        : [dailyP.s]
    );
    setUsedHint(Boolean(draft?.usedHint));
    setGaveUp(Boolean(draft?.gaveUp));
    setQuery("");
    setErrMsg("");
    setSubmitted(Boolean(todayResult));
  };

  const handleShare = async () => {
    const txt =
      todayResult?.share ||
      `AFL Teammate Chain #${puzzleNum}\n${startPlayer.name} → ${endPlayer.name}\n${solved ? `${hops} hops (Par ${puzzle.p})` : "DNF"} · ${finalScore}/100`;
    await shareResult(txt, {
      gameId: "teammatechain",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Teammate Chain result!",
    });
  };

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head">
        <div>
          <div className="arc-kicker">
            {isPractice
              ? `PRACTICE CHAIN #${practiceOffset}`
              : `DAILY PUZZLE #${puzzleNum} · ${dateKey}`}
          </div>
          <h2 className="arc-game-title">🔗 Teammate Chain — 6 Degrees of Footy</h2>
          <p className="sub" style={{ fontSize: 12.5, margin: "3px 0 0" }}>
            Connect both stars via players who{" "}
            <strong>actually played an AFL match on the same team</strong>{" "}
            (2015–2026). Pick a direct teammate of the target to auto-complete!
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
                onClick={handleNewPractice}
              >
                New Chain 🔗
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-sm" onClick={handleNewPractice}>
              {vaultUnlocked ? "Practice Mode" : "Practice Mode ☕"}
            </button>
          )}
        </div>
      </div>

      {/* Matchup Hero Banner */}
      <div className="card tm-hero-card">
        <div className="tm-end-box">
          <div className="tm-end-label">START</div>
          <div className="tm-end-player">
            <ClubBadge code={startPlayer.club} />
            <strong>{startPlayer.name}</strong>
          </div>
          <div className="sub" style={{ fontSize: 11 }}>
            {startPlayer.clubs.join(" · ")}
          </div>
        </div>

        <div className="tm-par-mid">
          <span className="pill p-info">PAR: {puzzle.p} HOPS</span>
          <div className="sub" style={{ fontSize: 11, marginTop: 4 }}>
            {hops}/{MAX_HOPS} hops used
          </div>
        </div>

        <div className="tm-end-box is-goal">
          <div className="tm-end-label">TARGET</div>
          <div className="tm-end-player">
            <ClubBadge code={endPlayer.club} />
            <strong>{endPlayer.name}</strong>
          </div>
          <div className="sub" style={{ fontSize: 11 }}>
            {endPlayer.clubs.join(" · ")}
          </div>
        </div>
      </div>

      {/* Active Visual Chain */}
      <div className="card tm-chain-card">
        <div className="tm-chain-list">
          {chain.map((pIdx, stepIdx) => {
            const pl = PARSED_TM[pIdx];
            const prevIdx = stepIdx > 0 ? chain[stepIdx - 1] : null;
            const edge = prevIdx !== null ? getEdge(prevIdx, pIdx) : null;
            const isTarget = pIdx === puzzle.e;
            return (
              <div key={`${pIdx}-${stepIdx}`} className="tm-step">
                {edge && (
                  <div className="tm-connector">
                    <span className="tm-conn-line" />
                    <span className="tm-conn-pill">
                      <ClubBadge code={edge.club} showCode={false} />
                      {edge.club} · {edge.games} game{edge.games === 1 ? "" : "s"}{" "}
                      together
                    </span>
                    <span className="tm-conn-line" />
                  </div>
                )}
                <div
                  className={`tm-node ${stepIdx === 0 ? "is-start" : ""} ${isTarget ? "is-goal" : ""}`}
                >
                  <div className="tm-node-left">
                    <ClubBadge code={pl.club} />
                    <div>
                      <strong>{pl.name}</strong>
                      <div className="sub" style={{ fontSize: 11 }}>
                        {pl.clubs.join(" · ")}
                      </div>
                    </div>
                  </div>
                  <span className="tm-node-tag">
                    {stepIdx === 0
                      ? "START"
                      : isTarget
                        ? "CONNECTED ✓"
                        : `Hop ${stepIdx}`}
                  </span>
                </div>
              </div>
            );
          })}

          {!isDone && (
            <div className="tm-step">
              <div className="tm-connector is-pending">
                <span className="tm-conn-line" />
                <span className="tm-conn-pill is-pending">
                  Next teammate of {tailPlayer.name} → ... → {endPlayer.name}
                </span>
                <span className="tm-conn-line" />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Daily Free Kick Last-Chance Saver */}
      {pendingFreeKick && (
        <FreeKickPrompt
          title="Out of hops!"
          description="Use today's 1× Daily Free Kick to undo your last hop and unlock +1 extra hop?"
          acceptLabel="❤️ Undo & +1 Hop"
          declineLabel="Reveal Path"
          onAccept={handleAcceptFreeKick}
          onDecline={handleDeclineFreeKick}
        />
      )}

      {/* Search + Controls */}
      {!isDone && !pendingFreeKick && (
        <div className="card st-picker-card">
          <div className="st-picker-head">
            <strong>
              Add a teammate of {tailPlayer.name}
            </strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {chain.length > 1 && (
                <button type="button" className="btn btn-sm" onClick={handleUndo}>
                  ↩ Undo
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleUseHint}
                disabled={usedHint}
              >
                {usedHint
                  ? `💡 Bridge Club: ${clubName(puzzle.hc)}`
                  : "💡 Hint: Bridge Club (-10pts)"}
              </button>
              <button type="button" className="btn btn-sm" onClick={handleGiveUp}>
                Give Up
              </button>
            </div>
          </div>

          <input
            ref={inputRef}
            type="text"
            className="inp"
            placeholder="Type any 2015–2026 AFL player name (e.g. Adam Cerra, Brodie Grundy)..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (errMsg) setErrMsg("");
            }}
            autoComplete="off"
          />

          {errMsg && (
            <div className="err" style={{ marginTop: 8 }}>
              {errMsg}
            </div>
          )}

          {searchResults.length > 0 && (
            <div className="st-cand-list">
              {searchResults.map((cand) => (
                <button
                  key={cand.idx}
                  type="button"
                  className="st-cand-btn"
                  onClick={() => handlePickPlayer(cand)}
                >
                  <span className="st-cand-name">{cand.name}</span>
                  <span className="st-cand-clubs">
                    {cand.clubs.join(" · ")}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Result Banner + Optimal Shortest Path Reveal */}
      {isDone && (
        <div className={`card arc-result-box ${solved ? "is-win" : "is-loss"}`}>
          <div className="arc-res-top">
            <div>
              <div className="arc-res-title">
                {solved
                  ? hops <= puzzle.p
                    ? `⭐ PAR CRUSHED! Connected in ${hops} hop${hops === 1 ? "" : "s"} (${finalScore} pts)`
                    : `🔗 Connected in ${hops} hops (Par ${puzzle.p} · ${finalScore} pts)`
                  : `Chain Incomplete — Optimal Par was ${puzzle.p} hops`}
              </div>
              <div className="sub" style={{ fontSize: 12.5 }}>
                {startPlayer.name} → {endPlayer.name}
                {usedHint ? " · Bridge Club hint used (-10 pts)" : ""}
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button type="button" className="btn btn-sm btn-p" onClick={handleShare}>
                Copy Share
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleNewPractice}
              >
                Next Chain 🔗
              </button>
            </div>
          </div>

          {Array.isArray(puzzle.opt) && puzzle.opt.length >= 2 && (
            <div className="st-example-box">
              <div className="sub" style={{ fontSize: 11.5, marginBottom: 6 }}>
                Optimal {puzzle.p}-Hop Path:
              </div>
              <div className="tm-opt-flow">
                {puzzle.opt.map((pIdx, idx) => {
                  const pl = PARSED_TM[pIdx];
                  const prev = idx > 0 ? puzzle.opt[idx - 1] : null;
                  const edge = prev !== null ? getEdge(prev, pIdx) : null;
                  return (
                    <span key={`${pIdx}-${idx}`} className="tm-opt-seg">
                      {edge && (
                        <span className="tm-opt-arrow">
                          —{edge.club} ({edge.games}g)→
                        </span>
                      )}
                      <button
                        type="button"
                        className="st-ex-chip"
                        onClick={() => onOpenPlayer?.(pl.name)}
                        disabled={!onOpenPlayer}
                      >
                        <ClubBadge code={pl.club} showCode={false} />
                        <strong>{pl.name}</strong>
                      </button>
                    </span>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Hop Stage Distribution */}
      {!isPractice && isDone && (
        <StageDistributionCard
          rows={mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, {
            won: solved,
            hops: solved ? hops : 0,
            summary: solved
              ? `${hops} hop${hops === 1 ? "" : "s"} (Par ${puzzle.p})`
              : `DNF (Par ${puzzle.p})`,
          })}
          maxStages={MAX_HOPS}
          mode="hops"
          missLabel="DNF"
          myStage={solved ? hops : "miss"}
          title="Solved by Hop Stage"
        />
      )}

      {/* Today's Scores Strip */}
    </div>
  );
}
