import { useEffect, useMemo, useRef, useState } from "react";
import { clubName } from "../../data/config";
import { mergeCrowdRowsWithSelf } from "../../lib/arcadeCrowdStats";
import {
  getPuzzleNumber,
  readArcadeDraft,
  saveArcadeDraft,
  seededIndex,
} from "../../lib/arcadeEngine";
import { getArcadeShareUrl } from "../../lib/arcadeService";
import { shareResult } from "../../lib/arcadeShare";
import { FESTIVE_FOOTYDLE_BY_DATE } from "../../lib/festiveTheme";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { StageDistributionCard } from "./ArcadeCrowdStats";
import { FreeKickPrompt } from "./FreeKickPrompt";

const MAX_GUESSES = 7;
const SCORE_BY_TRY = [100, 90, 80, 70, 60, 50, 40];

const CLUB_STATE = {
  ADE: "SA",
  PTA: "SA",
  BRL: "QLD",
  GCS: "QLD",
  SYD: "NSW",
  GWS: "NSW",
  FRE: "WA",
  WCE: "WA",
  CAR: "VIC",
  COL: "VIC",
  ESS: "VIC",
  GEE: "VIC",
  HAW: "VIC",
  MEL: "VIC",
  NTH: "VIC",
  RIC: "VIC",
  STK: "VIC",
  WBD: "VIC",
};

const CLUB_COLORS = {
  ADE: ["Navy", "Red", "Gold"],
  BRL: ["Maroon", "Blue", "Gold"],
  CAR: ["Navy", "White"],
  COL: ["Black", "White"],
  ESS: ["Red", "Black"],
  FRE: ["Purple", "White"],
  GEE: ["Navy", "White"],
  GCS: ["Red", "Gold", "Blue"],
  GWS: ["Orange", "Charcoal", "White"],
  HAW: ["Brown", "Gold"],
  MEL: ["Navy", "Red"],
  NTH: ["Blue", "White"],
  PTA: ["Black", "White", "Teal"],
  RIC: ["Black", "Yellow"],
  STK: ["Red", "White", "Black"],
  SYD: ["Red", "White"],
  WCE: ["Blue", "Gold"],
  WBD: ["Red", "White", "Blue"],
};

let cachedData = null;
let dataPromise = null;
function loadFootydleData() {
  if (cachedData) return Promise.resolve(cachedData);
  if (!dataPromise) {
    dataPromise = import("../../data/arcadeFootydleData").then((m) => {
      cachedData = m.FOOTYDLE_PLAYERS || [];
      return cachedData;
    });
  }
  return dataPromise;
}

function getAgeOnDate(player, refDateKey) {
  const dob = player?.[10];
  if (typeof dob === "string" && dob.length >= 10) {
    const [by, bm, bd] = dob.slice(0, 10).split("-").map(Number);
    const refStr =
      typeof refDateKey === "string" && refDateKey.length >= 10
        ? refDateKey.slice(0, 10)
        : new Date().toISOString().slice(0, 10);
    const [ry, rm, rd] = refStr.split("-").map(Number);
    if (by && ry) {
      return ry - by - (rm < bm || (rm === bm && rd < bd) ? 1 : 0);
    }
  }
  return player?.[4] ?? 0;
}

function compareGuess(guess, target, refDateKey) {
  const [, gClub, gPrev, gNum, , gGames, gGoals, gDebut, gRole] = guess;
  const [, tClub, tPrev, tNum, , tGames, tGoals, tDebut, tRole] = target;
  const gAge = getAgeOnDate(guess, refDateKey);
  const tAge = getAgeOnDate(target, refDateKey);

  const gState = CLUB_STATE[gClub] || "VIC";
  const tState = CLUB_STATE[tClub] || "VIC";

  // Club: green if exact; yellow if former club OR shares official jumper colour(s)
  let clubTone = "miss";
  let clubHint = "";
  if (gClub === tClub) {
    clubTone = "exact";
  } else if ((gPrev || []).includes(tClub) || (tPrev || []).includes(gClub)) {
    clubTone = "close";
    clubHint = "Ex-club";
  } else {
    const gCols = CLUB_COLORS[gClub] || [];
    const tCols = CLUB_COLORS[tClub] || [];
    const shared = gCols.filter((c) => tCols.includes(c));
    if (shared.length > 0) {
      clubTone = "close";
      clubHint = shared.slice(0, 2).join("/");
    }
  }

  const cmpNum = (val, tgt, closeTol) => {
    if (val === tgt) return { tone: "exact", dir: "" };
    const diff = tgt - val;
    return {
      tone: Math.abs(diff) <= closeTol ? "close" : "miss",
      dir: diff > 0 ? "↑" : "↓",
    };
  };

  return {
    club: { val: gClub, tone: clubTone, hint: clubHint },
    state: { val: gState, tone: gState === tState ? "exact" : "miss" },
    role: { val: gRole, tone: gRole === tRole ? "exact" : "miss" },
    num: { val: gNum ? `#${gNum}` : "—", ...cmpNum(gNum, tNum, 3) },
    age: { val: gAge, ...cmpNum(gAge, tAge, 2) },
    games: { val: gGames, ...cmpNum(gGames, tGames, 25) },
    goals: { val: gGoals, ...cmpNum(gGoals, tGoals, 25) },
    debut: { val: gDebut, ...cmpNum(gDebut, tDebut, 2) },
  };
}

function emojiForTone(t) {
  if (t === "exact") return "🟩";
  if (t === "close") return "🟨";
  return "⬛";
}

export function FootydleGame({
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
  const [players, setPlayers] = useState(() => cachedData);
  const [mode, setMode] = useState("daily");
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [query, setQuery] = useState("");
  const [pendingFreeKick, setPendingFreeKick] = useState(false);

  const [dailyGuesses, setDailyGuesses] = useState(() => {
    if (todayResult?.guesses?.length) return todayResult.guesses;
    const draft = readArcadeDraft(currentSeat, "footydle", dateKey);
    if (!Array.isArray(draft?.guesses)) return [];
    // If today's challenge was refreshed (2026-12-22 club-mover exclusion), ignore pre-refresh drafts lacking matching target
    if (String(dateKey || "") === "2026-12-22" && !draft.target) return [];
    return draft.guesses;
  });
  const [usedFreeKick, setUsedFreeKick] = useState(() => {
    if (todayResult?.usedFreeKick) return true;
    const draft = readArcadeDraft(currentSeat, "footydle", dateKey);
    return Boolean(draft?.usedFreeKick);
  });
  const [practiceGuesses, setPracticeGuesses] = useState([]);

  useEffect(() => {
    if (cachedData) return;
    let active = true;
    loadFootydleData().then((list) => {
      if (active) setPlayers(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const { byName, mysteryPoolV1, mysteryPoolV2, mysteryPoolOneClub } = useMemo(() => {
    if (!players) {
      return {
        byName: {},
        mysteryPoolV1: [],
        mysteryPoolV2: [],
        mysteryPoolOneClub: [],
      };
    }
    const map = {};
    const pool1 = [];
    const pool2 = [];
    const poolOneClub = [];
    players.forEach((p) => {
      map[p[0]] = p;
      if (p[9] === 1) pool1.push(p);
      if (p[9] >= 1) {
        pool2.push(p);
        // Exclude players who moved clubs (prevClubs non-empty) until March 2027
        // while 2027 jumper numbers for newly traded/recruited players are unconfirmed.
        if ((!p[2] || p[2].length === 0) && p[3] > 0) {
          poolOneClub.push(p);
        }
      }
    });
    return {
      byName: map,
      mysteryPoolV1: pool1,
      mysteryPoolV2: pool2,
      mysteryPoolOneClub: poolOneClub,
    };
  }, [players]);

  const dkStr = String(dateKey || "");
  const excludeMovedClubs = dkStr >= "2026-12-22" && dkStr < "2027-03-01";
  const mysteryPool =
    mode === "practice"
      ? dkStr < "2027-03-01"
        ? mysteryPoolOneClub
        : mysteryPoolV2
      : excludeMovedClubs
        ? mysteryPoolOneClub
        : dkStr >= "2027-03-01"
          ? mysteryPoolV2
          : mysteryPoolV1;

  const target = useMemo(() => {
    if (!mysteryPool.length) return null;
    if (mode === "practice") {
      return mysteryPool[practiceIdx % mysteryPool.length];
    }
    const festivePick = FESTIVE_FOOTYDLE_BY_DATE[String(dateKey || "")];
    if (festivePick && byName[festivePick.name]) {
      return byName[festivePick.name];
    }
    const idx = seededIndex(dateKey, "footydle_v1", mysteryPool.length);
    return mysteryPool[idx];
  }, [mysteryPool, byName, mode, practiceIdx, dateKey]);

  const activeGuesses = mode === "daily" ? dailyGuesses : practiceGuesses;
  const maxGuesses = MAX_GUESSES + (mode === "daily" && usedFreeKick ? 1 : 0);
  const guessObjs = activeGuesses.map((n) => byName[n]).filter(Boolean);
  const isWon = Boolean(target && activeGuesses.includes(target[0]));
  const isLost = Boolean(
    target && !isWon && !pendingFreeKick && activeGuesses.length >= maxGuesses
  );
  const isDone =
    !pendingFreeKick &&
    (isWon || isLost || (mode === "daily" && Boolean(todayResult)));

  const suggestions = useMemo(() => {
    if (!players || !query.trim() || isDone || pendingFreeKick) return [];
    const qRaw = query.trim().toLowerCase();
    const qClean = qRaw.replace(/['’.()-]/g, "");
    const used = new Set(activeGuesses);

    const qTokens = qClean.split(/\s+/).filter(Boolean);
    const matches = players.filter((p) => {
      if (used.has(p[0])) return false;
      const nLow = p[0].toLowerCase();
      if (nLow.includes(qRaw)) return true;
      const nClean = nLow.replace(/['’.()-]/g, "");
      if (qClean.length >= 2 && nClean.includes(qClean)) return true;
      return qTokens.length > 1 && qTokens.every((tk) => nClean.includes(tk));
    });

    matches.sort((a, b) => {
      const aLow = a[0].toLowerCase();
      const bLow = b[0].toLowerCase();
      const aStarts = aLow.startsWith(qRaw) ? 1 : 0;
      const bStarts = bLow.startsWith(qRaw) ? 1 : 0;
      if (aStarts !== bStarts) return bStarts - aStarts;
      const aWord = aLow.split(/\s+/).some((w) => w.replace(/['’.]/g, "").startsWith(qClean)) ? 1 : 0;
      const bWord = bLow.split(/\s+/).some((w) => w.replace(/['’.]/g, "").startsWith(qClean)) ? 1 : 0;
      if (aWord !== bWord) return bWord - aWord;
      return (b[5] || 0) - (a[5] || 0) || aLow.localeCompare(bLow);
    });

    return matches.slice(0, 8);
  }, [players, query, activeGuesses, isDone, pendingFreeKick]);

  const finalizeFootydle = (guessesArr, fkUsed) => {
    if (!target) return;
    const solvedNow = guessesArr.includes(target[0]);
    const score = solvedNow ? SCORE_BY_TRY[guessesArr.length - 1] || 30 : 0;
    const rows = guessesArr
      .map((n) => byName[n])
      .filter(Boolean)
      .map((g) => {
        const c = compareGuess(g, target, dateKey);
        return [
          c.club.tone,
          c.state.tone,
          c.role.tone,
          c.num.tone,
          c.age.tone,
          c.games.tone,
          c.goals.tone,
          c.debut.tone,
        ]
          .map(emojiForTone)
          .join("");
      });
    const baseSummary = solvedNow
      ? `${guessesArr.length}/${MAX_GUESSES}`
      : `X/${MAX_GUESSES}`;
    onCompleteDaily?.("footydle", {
      won: solvedNow,
      score,
      tries: guessesArr.length,
      summary: fkUsed ? `${baseSummary} ❤️` : baseSummary,
      usedFreeKick: Boolean(fkUsed),
      guesses: guessesArr,
      grid: rows,
    });
  };

  const submitGuess = (playerName) => {
    if (!target || isDone || pendingFreeKick || !byName[playerName]) return;
    if (activeGuesses.includes(playerName)) return;
    hapticTap(8);
    const next = [...activeGuesses, playerName];
    setQuery("");

    if (mode === "practice") {
      setPracticeGuesses(next);
      return;
    }

    setDailyGuesses(next);
    saveArcadeDraft(currentSeat, "footydle", dateKey, {
      target: target[0],
      guesses: next,
      usedFreeKick,
    });

    const solvedNow = playerName === target[0];
    const failedNow = !solvedNow && next.length >= maxGuesses;
    if (solvedNow) {
      finalizeFootydle(next, usedFreeKick);
    } else if (failedNow) {
      if (freeKickAvailable && !usedFreeKick && !todayResult) {
        setPendingFreeKick(true);
      } else {
        finalizeFootydle(next, usedFreeKick);
      }
    }
  };

  const handleAcceptFreeKick = () => {
    onUseFreeKick?.("footydle");
    setUsedFreeKick(true);
    saveArcadeDraft(currentSeat, "footydle", dateKey, {
      target: target?.[0] || "",
      guesses: dailyGuesses,
      usedFreeKick: true,
    });
    setPendingFreeKick(false);
    onToast?.("❤️ Free Kick used! +1 Bonus Guess unlocked.");
  };

  const handleDeclineFreeKick = () => {
    setPendingFreeKick(false);
    finalizeFootydle(dailyGuesses, usedFreeKick);
  };

  const recoveredRef = useRef(false);
  useEffect(() => {
    if (
      mode !== "daily" ||
      !target ||
      !isDone ||
      pendingFreeKick ||
      todayResult ||
      recoveredRef.current ||
      dailyGuesses.length === 0
    ) {
      return;
    }
    recoveredRef.current = true;
    const solvedNow = dailyGuesses.includes(target[0]);
    const score = solvedNow ? SCORE_BY_TRY[dailyGuesses.length - 1] || 30 : 0;
    const rows = dailyGuesses
      .map((n) => byName[n])
      .filter(Boolean)
      .map((g) => {
        const c = compareGuess(g, target, dateKey);
        return [
          c.club.tone,
          c.state.tone,
          c.role.tone,
          c.num.tone,
          c.age.tone,
          c.games.tone,
          c.goals.tone,
          c.debut.tone,
        ]
          .map(emojiForTone)
          .join("");
      });
    const baseSummary = solvedNow
      ? `${dailyGuesses.length}/${MAX_GUESSES}`
      : `X/${MAX_GUESSES}`;
    onCompleteDaily?.("footydle", {
      won: solvedNow,
      score,
      tries: dailyGuesses.length,
      summary: usedFreeKick ? `${baseSummary} ❤️` : baseSummary,
      usedFreeKick: Boolean(usedFreeKick),
      guesses: dailyGuesses,
      grid: rows,
    });
  }, [mode, target, isDone, pendingFreeKick, todayResult, dailyGuesses, usedFreeKick, byName, dateKey, onCompleteDaily]);

  const handleShare = async () => {
    if (!target) return;
    const num = getPuzzleNumber(dateKey);
    const rows = guessObjs.map((g) => {
      const c = compareGuess(g, target, dateKey);
      return [
        c.club.tone,
        c.state.tone,
        c.role.tone,
        c.num.tone,
        c.age.tone,
        c.games.tone,
        c.goals.tone,
        c.debut.tone,
      ]
        .map(emojiForTone)
        .join("");
    });
    const heart = usedFreeKick ? " ❤️" : "";
    const scoreStr = isWon ? `${activeGuesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
    const text = `🎯 Footydle #${num} (${currentSeat}) — ${scoreStr}${heart}\n${rows.join("\n")}\nPlay: ${getArcadeShareUrl()}`;
    await shareResult(text, {
      gameId: "footydle",
      score: todayResult?.score,
      from: currentSeat,
      onToast,
      copiedMsg: "Copied Footydle result for WhatsApp!",
    });
  };

  const startPractice = () => {
    if (!vaultUnlocked) {
      onRequireVault?.("practice");
      return;
    }
    hapticTap(6);
    const nextIdx = Math.floor(Math.random() * Math.max(1, mysteryPool.length));
    setPracticeIdx(nextIdx);
    setPracticeGuesses([]);
    setQuery("");
    setMode("practice");
  };

  if (!players || !target) {
    return (
      <div className="card" style={{ padding: 18 }}>
        <span className="sub">Loading Footydle player database...</span>
      </div>
    );
  }

  return (
    <div className="arc-game-wrap">
      <div className="arc-game-head card">
        <div>
          <div className="arc-kicker">
            {mode === "daily" ? `DAILY #${getPuzzleNumber(dateKey)}` : "PRACTICE MODE"}
          </div>
          <h3 style={{ margin: "2px 0 4px" }}>🎯 Footydle</h3>
          <p className="sub" style={{ margin: 0, fontSize: 12.5 }}>
            Guess the mystery active AFL player in {MAX_GUESSES} tries.{" "}
            <span className="arc-legend-inline">
              <i className="arc-dot is-exact" /> Exact
              <i className="arc-dot is-close" /> Close / Shared Club Colours / Ex-Club
            </span>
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
          <span className="pill p-info">
            {activeGuesses.length}/{maxGuesses}
          </span>
        </div>
      </div>

      {/* Daily Free Kick Last-Chance Saver */}
      {pendingFreeKick && (
        <FreeKickPrompt
          title="Out of guesses!"
          description="Use today's 1× Daily Free Kick for an 8th Bonus Guess?"
          acceptLabel="❤️ +1 Bonus Guess"
          declineLabel="Reveal Answer"
          onAccept={handleAcceptFreeKick}
          onDecline={handleDeclineFreeKick}
        />
      )}

      {/* Search Input */}
      {!isDone && !pendingFreeKick && (
        <div className="arc-search-box card">
          <input
            type="search"
            className="inp"
            placeholder={`Guess ${activeGuesses.length + 1} of ${maxGuesses} — type an active AFL player...`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && suggestions.length > 0) {
                e.preventDefault();
                submitGuess(suggestions[0][0]);
              }
            }}
          />
          {suggestions.length > 0 && (
            <div className="arc-sugg-list" role="listbox">
              {suggestions.map((pl) => (
                <button
                  key={pl[0]}
                  type="button"
                  className="arc-sugg-item"
                  onClick={() => submitGuess(pl[0])}
                >
                  <span className="arc-sugg-who">
                    <ClubBadge code={pl[1]} showCode={false} />
                    <strong>{pl[0]}</strong>
                  </span>
                  <span className="sub" style={{ fontSize: 11.5 }}>
                    {pl[1]} ({CLUB_STATE[pl[1]] || "VIC"}) · {pl[8]} · #{pl[3] || "—"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Clue Grid */}
      <div className="card arc-board-card">
        <div className="fd-scroll">
          <div className="fd-grid fd-grid-9 fd-head">
            <span>Player</span>
            <span>Club</span>
            <span>State</span>
            <span>Role</span>
            <span>#</span>
            <span>Age</span>
            <span>Games</span>
            <span>Goals</span>
            <span>Debut</span>
          </div>

          {guessObjs.map((g) => {
            const cmp = compareGuess(g, target, dateKey);
            const isHit = g[0] === target[0];
            return (
              <div key={g[0]} className={`fd-grid fd-grid-9 fd-row ${isHit ? "is-hit" : ""}`}>
                <span className="fd-player" title={g[0]}>
                  <strong>{g[0]}</strong>
                </span>
                <span
                  className={`fd-cell fd-cell-club is-${cmp.club.tone}`}
                  title={
                    cmp.club.hint
                      ? `${clubName(cmp.club.val)} — ${cmp.club.hint}`
                      : clubName(cmp.club.val)
                  }
                >
                  <span className="fd-club-main">
                    <ClubBadge code={cmp.club.val} showCode={false} />
                    <span>{cmp.club.val}</span>
                  </span>
                  {cmp.club.hint && (
                    <span className="fd-club-sub">{cmp.club.hint}</span>
                  )}
                </span>
                <span className={`fd-cell is-${cmp.state.tone}`}>
                  {cmp.state.val}
                </span>
                <span className={`fd-cell is-${cmp.role.tone}`}>{cmp.role.val}</span>
                <span className={`fd-cell is-${cmp.num.tone}`}>
                  {cmp.num.val} {cmp.num.dir}
                </span>
                <span className={`fd-cell is-${cmp.age.tone}`}>
                  {cmp.age.val} {cmp.age.dir}
                </span>
                <span className={`fd-cell is-${cmp.games.tone}`}>
                  {cmp.games.val} {cmp.games.dir}
                </span>
                <span className={`fd-cell is-${cmp.goals.tone}`}>
                  {cmp.goals.val} {cmp.goals.dir}
                </span>
                <span className={`fd-cell is-${cmp.debut.tone}`}>
                  {cmp.debut.val} {cmp.debut.dir}
                </span>
              </div>
            );
          })}

          {guessObjs.length === 0 && (
            <div className="sub" style={{ textAlign: "center", padding: "18px 8px" }}>
              Make your first guess above — Club highlights yellow if colours are shared (e.g. Red/White) or former club, and State lights up green on exact match!
            </div>
          )}
        </div>
      </div>

      {/* End-of-Game Banner */}
      {isDone && (
        <div className={`card arc-result-card ${isWon ? "is-won" : "is-lost"}`}>
          <div className="arc-res-top">
            <div>
              <div className="arc-kicker">
                {isWon ? "NAILED IT!" : "BETTER LUCK TOMORROW"}
              </div>
              <div className="arc-answer-row">
                <ClubBadge code={target[1]} />
                {onOpenPlayer ? (
                  <button
                    type="button"
                    className="club-link-btn"
                    style={{ fontSize: 18, fontWeight: 900 }}
                    onClick={() => onOpenPlayer(target[0])}
                  >
                    {target[0]}
                  </button>
                ) : (
                  <strong style={{ fontSize: 18, fontWeight: 900 }}>
                    {target[0]}
                  </strong>
                )}
              </div>
              <div className="sub" style={{ fontSize: 12, marginTop: 3 }}>
                {clubName(target[1])} ({CLUB_STATE[target[1]] || "VIC"}) · #{target[3]} ·{" "}
                {target[8]} · Age {getAgeOnDate(target, dateKey)} · {target[5]} games · {target[6]} goals ·
                Debut {target[7]}
                {target[2]?.length ? ` · Former: ${target[2].join(", ")}` : ""}
              </div>
            </div>
            <div className="bar-group">
              {mode === "daily" && (
                <button type="button" className="btn btn-p btn-sm" onClick={handleShare}>
                  &#128203; Share Result
                </button>
              )}
              <button type="button" className="btn btn-sm" onClick={startPractice}>
                Play Practice &rarr;
              </button>
            </div>
          </div>

        </div>
      )}

      {isDone && mode === "daily" && (
        <StageDistributionCard
          rows={mergeCrowdRowsWithSelf(todayCrowdRows, currentPlayerId, {
            won: isWon,
            tries: activeGuesses.length,
            summary: isWon
              ? `${activeGuesses.length}/${MAX_GUESSES}`
              : `X/${MAX_GUESSES}`,
          })}
          maxStages={MAX_GUESSES}
          mode="tries"
          labelPrefix="Guess"
          missLabel="Missed"
          myStage={isWon ? activeGuesses.length : "miss"}
          title="Solved by Guess Stage"
        />
      )}
    </div>
  );
}
