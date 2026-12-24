import { useEffect, useMemo, useRef, useState } from "react";
import { clubName } from "../../data/config";
import { mergeCrowdRowsWithSelf } from "../../lib/arcadeCrowdStats";
import {
  getPuzzleNumber,
  readArcadeDraft,
  saveArcadeDraft,
  seededIndex,
} from "../../lib/arcadeEngine";
import { shortPlayerName } from "../../lib/format";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareResult } from "../../lib/arcadeShare";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { UmpiresConsensusCard } from "./ArcadeCrowdStats";

let cachedData = null;
let dataPromise = null;
function loadUmpiresEyeData() {
  if (cachedData) return Promise.resolve(cachedData);
  if (!dataPromise) {
    dataPromise = import("../../data/arcadeUmpiresEyeData").then((m) => {
      cachedData = m.UMPIRES_EYE_MATCHES || [];
      return cachedData;
    });
  }
  return dataPromise;
}

function scorePicks(picks, players) {
  const bvMap = {};
  players.forEach((p) => {
    bvMap[p[0]] = p[11];
  });
  let pts = 0;
  let exact = 0;
  let onPodium = 0;
  [
    { key: "v3", target: 3, exactPts: 40 },
    { key: "v2", target: 2, exactPts: 30 },
    { key: "v1", target: 1, exactPts: 20 },
  ].forEach(({ key, target, exactPts }) => {
    const name = picks[key];
    const actual = bvMap[name] || 0;
    if (actual === target) {
      pts += exactPts;
      exact += 1;
      onPodium += 1;
    } else if (actual > 0) {
      pts += 10;
      onPodium += 1;
    }
  });
  if (exact === 3) pts = 100;
  return { pts, exact, onPodium };
}

export function UmpiresEyeGame({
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
  const [matches, setMatches] = useState(() => cachedData);
  const [mode, setMode] = useState("daily");
  const [practiceIdx, setPracticeIdx] = useState(0);

  const [dailyState, setDailyState] = useState(() => {
    if (todayResult?.picks) {
      return { picks: todayResult.picks, locked: true };
    }
    if (Array.isArray(todayResult?.votes) && todayResult.votes.length === 3) {
      return {
        picks: {
          v3: todayResult.votes[0] || "",
          v2: todayResult.votes[1] || "",
          v1: todayResult.votes[2] || "",
        },
        locked: true,
      };
    }
    const draft = readArcadeDraft(currentSeat, "umpireseye", dateKey);
    return {
      picks: draft?.picks || { v3: "", v2: "", v1: "" },
      locked: Boolean(draft?.locked),
    };
  });
  const [practiceState, setPracticeState] = useState({
    picks: { v3: "", v2: "", v1: "" },
    locked: false,
  });

  useEffect(() => {
    if (cachedData) return;
    let active = true;
    loadUmpiresEyeData().then((list) => {
      if (active) setMatches(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const match = useMemo(() => {
    if (!matches?.length) return null;
    if (mode === "practice") {
      return matches[practiceIdx % matches.length];
    }
    const idx = seededIndex(dateKey, "umpireseye_v1", matches.length);
    return matches[idx];
  }, [matches, mode, practiceIdx, dateKey]);

  const active = mode === "daily" ? dailyState : practiceState;
  const isDone = active.locked || (mode === "daily" && Boolean(todayResult));
  const picks = active.picks;
  const ready = Boolean(picks.v3 && picks.v2 && picks.v1);

  const setSlot = (slotNum, playerName) => {
    if (isDone) return;
    hapticTap(8);
    const key = slotNum === 3 ? "v3" : slotNum === 2 ? "v2" : "v1";
    const nextPicks = { ...picks };
    if (nextPicks[key] === playerName) {
      nextPicks[key] = "";
    } else {
      if (nextPicks.v3 === playerName) nextPicks.v3 = "";
      if (nextPicks.v2 === playerName) nextPicks.v2 = "";
      if (nextPicks.v1 === playerName) nextPicks.v1 = "";
      nextPicks[key] = playerName;
    }
    if (mode === "practice") {
      setPracticeState({ picks: nextPicks, locked: false });
      return;
    }
    const nextState = { picks: nextPicks, locked: false };
    setDailyState(nextState);
    saveArcadeDraft(currentSeat, "umpireseye", dateKey, nextState);
  };

  const handleLock = () => {
    if (!match || !ready || isDone) return;
    hapticTap([12, 24, 14]);
    const scored = scorePicks(picks, match[7]);
    if (mode === "practice") {
      setPracticeState({ picks, locked: true });
      return;
    }
    const nextState = { picks, locked: true };
    setDailyState(nextState);
    saveArcadeDraft(currentSeat, "umpireseye", dateKey, nextState);
    onCompleteDaily?.("umpireseye", {
      won: scored.pts >= 50,
      score: scored.pts,
      exact: scored.exact,
      onPodium: scored.onPodium,
      summary: `${scored.exact}/3 exact (${scored.pts}pts)`,
      picks,
      votes: [picks.v3, picks.v2, picks.v1],
    });
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      mode !== "daily" ||
      !match ||
      !isDone ||
      todayResult ||
      recoveredRef.current ||
      !dailyState.locked
    ) {
      return;
    }
    recoveredRef.current = true;
    const savedPicks = dailyState.picks || { v3: "", v2: "", v1: "" };
    const scored = scorePicks(savedPicks, match[7]);
    onCompleteDaily?.("umpireseye", {
      won: scored.pts >= 50,
      score: scored.pts,
      exact: scored.exact,
      onPodium: scored.onPodium,
      summary: `${scored.exact}/3 exact (${scored.pts}pts)`,
      picks: savedPicks,
      votes: [savedPicks.v3, savedPicks.v2, savedPicks.v1],
    });
  }, [mode, match, isDone, todayResult, dailyState, onCompleteDaily]);

  const handleShare = async () => {
    if (!match) return;
    const num = getPuzzleNumber(dateKey);
    const bvMap = {};
    match[7].forEach((p) => {
      bvMap[p[0]] = p[11];
    });
    const tiles = [
      { k: "v3", t: 3 },
      { k: "v2", t: 2 },
      { k: "v1", t: 1 },
    ]
      .map(({ k, t }) => {
        const a = bvMap[picks[k]] || 0;
        return a === t ? "🟩" : a > 0 ? "🟨" : "⬛";
      })
      .join("");
    const scored = scorePicks(picks, match[7]);
    const text = `🏅 Umpire's Eye #${num} (${currentSeat}) — ${scored.pts}/100\n${match[0]} ${match[1]} ${match[2]} v ${match[3]}\n3v 2v 1v: ${tiles}\nPlay: ${getArcadeShareUrl()}`;
    await shareResult(text, {
      gameId: "umpireseye",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Umpire's Eye result for WhatsApp!",
    });
  };

  const startPractice = () => {
    if (!vaultUnlocked) {
      onRequireVault?.("practice");
      return;
    }
    if (!matches?.length) return;
    hapticTap(6);
    setPracticeIdx(Math.floor(Math.random() * matches.length));
    setPracticeState({ picks: { v3: "", v2: "", v1: "" }, locked: false });
    setMode("practice");
  };

  if (!matches || !match) {
    return (
      <div className="card" style={{ padding: 18 }}>
        <span className="sub">Loading official Brownlow throwback matches...</span>
      </div>
    );
  }

  const [year, round, hc, ac, hs, as_, venue, players] = match;
  const scored = isDone ? scorePicks(picks, players) : null;

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head card">
        <div>
          <div className="arc-kicker">
            GAME 7 · OFFICIAL BROWNLOW VOTES ·{" "}
            {mode === "daily" ? `DAILY #${getPuzzleNumber(dateKey)}` : "PRACTICE"}
          </div>
          <h3 style={{ margin: "2px 0 4px" }}>🏅 Umpire&apos;s Eye: Official 3-2-1</h3>
          <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
            Real {year} {round} box score with official Brownlow votes hidden. Pick who the umpires gave 3, 2, and 1 to.
          </p>
        </div>
        <div className="bar-group">
          <div className="seg">
            <button
              type="button"
              className={mode === "daily" ? "active" : ""}
              onClick={() => setMode("daily")}
            >
              Daily
            </button>
            <button
              type="button"
              className={mode === "practice" ? "active" : ""}
              onClick={startPractice}
            >
              {vaultUnlocked ? "Practice" : "Practice ☕"}
            </button>
          </div>
        </div>
      </div>

      {/* Match Scoreboard Strip */}
      <div className="card ue-scoreboard">
        <div className="ue-sb-side">
          <ClubBadge code={hc} size="lg" showCode={false} />
          <div>
            <strong>{clubName(hc)}</strong>
            <div className="ue-sb-pts">{hs}</div>
          </div>
        </div>
        <div className="ue-sb-mid">
          <span className="pill p-info">
            {year} {round}
          </span>
          <span className="sub" style={{ fontSize: 11 }}>
            {venue}
          </span>
        </div>
        <div className="ue-sb-side is-away">
          <div style={{ textAlign: "right" }}>
            <strong>{clubName(ac)}</strong>
            <div className="ue-sb-pts">{as_}</div>
          </div>
          <ClubBadge code={ac} size="lg" showCode={false} />
        </div>
      </div>

      {/* Vote Selection Tray */}
      <div className="card ue-tray">
        <div className="ms-vote-slots">
          {[
            { pts: 3, key: "v3", cls: "rv-3" },
            { pts: 2, key: "v2", cls: "rv-2" },
            { pts: 1, key: "v1", cls: "rv-1" },
          ].map((sl) => (
            <div
              key={sl.key}
              className={`ms-slot-pill ${sl.cls} ${picks[sl.key] ? "has-val" : ""}`}
            >
              <span className={`rv-pts ${sl.cls}`}>{sl.pts}</span>
              <span className="ms-slot-name">
                {picks[sl.key] ? shortPlayerName(picks[sl.key]) : `Pick ${sl.pts}v`}
              </span>
            </div>
          ))}
        </div>
        {!isDone && (
          <button
            type="button"
            className="btn btn-p btn-sm"
            disabled={!ready}
            onClick={handleLock}
          >
            Lock In Official 3-2-1
          </button>
        )}
      </div>

      {/* Top 8 Box Score Table */}
      <div className="card arc-board-card">
        <div style={{ overflowX: "auto" }}>
          <table className="tbl ue-tbl">
            <thead>
              <tr>
                <th>Player</th>
                <th className="r">DI</th>
                <th className="r">KI</th>
                <th className="r">HB</th>
                <th className="r">G.B</th>
                <th className="r">TK</th>
                <th className="r">CL</th>
                <th className="r">MK</th>
                <th className="r">{isDone ? "Official" : "Your Pick"}</th>
              </tr>
            </thead>
            <tbody>
              {players.map((pl) => {
                const [name, club, di, ki, hb, mk, gl, bh, tk, cl, ho, bv] = pl;
                const myPts =
                  picks.v3 === name ? 3 : picks.v2 === name ? 2 : picks.v1 === name ? 1 : 0;
                const exactHit = isDone && myPts > 0 && myPts === bv;
                const partialHit = isDone && myPts > 0 && bv > 0 && myPts !== bv;
                return (
                  <tr
                    key={name}
                    className={
                      isDone && bv > 0
                        ? exactHit
                          ? "ue-row-exact"
                          : "ue-row-official"
                        : ""
                    }
                  >
                    <td>
                      <button
                        type="button"
                        className="player-cell club-link-btn"
                        onClick={() => onOpenPlayer?.(name)}
                      >
                        <ClubBadge code={club} showCode={false} />
                        <strong>{shortPlayerName(name)}</strong>
                        {ho >= 20 && (
                          <span className="sub" style={{ fontSize: 10 }}>
                            ({ho} HO)
                          </span>
                        )}
                      </button>
                    </td>
                    <td className="r">
                      <strong>{di}</strong>
                    </td>
                    <td className="r num">{ki}</td>
                    <td className="r num">{hb}</td>
                    <td className="r num">
                      {gl}.{bh}
                    </td>
                    <td className="r num">{tk}</td>
                    <td className="r num">{cl}</td>
                    <td className="r num">{mk}</td>
                    <td className="r">
                      {isDone ? (
                        <div className="ue-rev-badges">
                          {bv > 0 ? (
                            <span className={`rv-pts rv-${bv}`}>{bv}v</span>
                          ) : (
                            <span className="sub">—</span>
                          )}
                          {myPts > 0 && (
                            <span
                              className={`pill ${
                                exactHit
                                  ? "p-ok"
                                  : partialHit
                                  ? "p-warn"
                                  : "p-err"
                              }`}
                              style={{ fontSize: 10, padding: "1px 5px" }}
                            >
                              You: {myPts}v
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="ue-pick-btns">
                          {[3, 2, 1].map((n) => (
                            <button
                              key={n}
                              type="button"
                              className={`ue-vbtn ${myPts === n ? `is-on rv-${n}` : ""}`}
                              onClick={() => setSlot(n, name)}
                            >
                              {n}
                            </button>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Result Banner */}
      {isDone && scored && (
        <div className={`card arc-result-card ${scored.pts >= 50 ? "is-won" : "is-lost"}`}>
          <div className="arc-res-top">
            <div>
              <div className="arc-kicker">
                {scored.exact === 3
                  ? "PERFECT 3-2-1 UMPIRE BRAIN!"
                  : scored.pts >= 50
                  ? "SOLID READ OF THE UMPIRES"
                  : "UMPIRE CURVEBALL!"}
              </div>
              <strong style={{ fontSize: 18 }}>
                {scored.pts}/100 pts · {scored.exact}/3 Exact · {scored.onPodium}/3 On Podium
              </strong>
            </div>
            <div className="bar-group">
              {mode === "daily" && (
                <button type="button" className="btn btn-p btn-sm" onClick={handleShare}>
                  &#128203; Share Result
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={startPractice}>
                Next Throwback Match &rarr;
              </button>
            </div>
          </div>

        </div>
      )}

      {isDone && mode === "daily" && (
        <UmpiresConsensusCard
          rows={mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, {
            votes: [picks.v3, picks.v2, picks.v1],
          })}
          officialByPts={players.reduce((acc, pl) => {
            if (pl[11] > 0) acc[pl[11]] = pl[0];
            return acc;
          }, {})}
          myPicks={picks}
        />
      )}
    </div>
  );
}
