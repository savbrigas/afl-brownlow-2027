import { useEffect, useMemo, useState } from "react";
import {
  DRAFT5_SLOTS,
  evaluateDraft5Ratings,
  normBasePos,
} from "../../lib/cardsChemistry";
import {
  getClubSwatch,
  submitChase23Run,
} from "../../lib/cardsService";
import {
  playClashRound,
  playClashVictory,
  playSquadSlot,
  playUiClick,
} from "../../lib/cardsSoundEngine";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";

const PB_STORAGE_KEY = "fda_chase23_pb_v1";

function emptyModePb() {
  return { bestWins: 0, flags: 0, undefeated: 0, runs: 0 };
}

function loadPb() {
  if (typeof window === "undefined") {
    return {
      bestWins: 0,
      flags: 0,
      undefeated: 0,
      runs: 0,
      byMode: { all: emptyModePb(), owned: emptyModePb() },
    };
  }
  try {
    const raw = window.localStorage.getItem(PB_STORAGE_KEY);
    const p = raw ? JSON.parse(raw) : {};
    const overall = {
      bestWins: Number(p.bestWins) || 0,
      flags: Number(p.flags) || 0,
      undefeated: Number(p.undefeated) || 0,
      runs: Number(p.runs) || 0,
    };
    const allPb = p.byMode?.all
      ? {
          bestWins: Number(p.byMode.all.bestWins) || 0,
          flags: Number(p.byMode.all.flags) || 0,
          undefeated: Number(p.byMode.all.undefeated) || 0,
          runs: Number(p.byMode.all.runs) || 0,
        }
      : { ...overall };
    const ownedPb = p.byMode?.owned
      ? {
          bestWins: Number(p.byMode.owned.bestWins) || 0,
          flags: Number(p.byMode.owned.flags) || 0,
          undefeated: Number(p.byMode.owned.undefeated) || 0,
          runs: Number(p.byMode.owned.runs) || 0,
        }
      : emptyModePb();
    return {
      ...overall,
      byMode: { all: allPb, owned: ownedPb },
    };
  } catch {
    return {
      bestWins: 0,
      flags: 0,
      undefeated: 0,
      runs: 0,
      byMode: { all: emptyModePb(), owned: emptyModePb() },
    };
  }
}

function savePb(pb) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PB_STORAGE_KEY, JSON.stringify(pb));
  } catch {
    // ignore
  }
}

function simSingleAflGame(userAvgOvr, oppAvgOvr) {
  const diff = userAvgOvr - oppAvgOvr;
  const uEdge = Math.max(-2.6, Math.min(3.4, diff * 0.24));
  const uGoals = Math.max(4, Math.round(12.2 + uEdge + (Math.random() * 8 - 3.6)));
  const uBehinds = Math.max(3, Math.round(8.5 + Math.random() * 7));
  const oGoals = Math.max(4, Math.round(11.6 - uEdge * 0.72 + (Math.random() * 8 - 3.6)));
  const oBehinds = Math.max(3, Math.round(8.5 + Math.random() * 7));

  let userPts = uGoals * 6 + uBehinds;
  let oppPts = oGoals * 6 + oBehinds;
  let uB = uBehinds;
  let oB = oBehinds;
  if (userPts === oppPts) {
    if (diff >= 0) {
      userPts += 1;
      uB += 1;
    } else {
      oppPts += 1;
      oB += 1;
    }
  }
  return {
    won: userPts > oppPts,
    userPts,
    oppPts,
    uGoals,
    userDisplay: `${uGoals}.${uB} (${userPts})`,
    oppDisplay: `${oGoals}.${oB} (${oppPts})`,
    margin: userPts - oppPts,
  };
}

/**
 * Generates realistic round-by-round Brownlow votes, goals & disposals for the drafted Core V.
 */
function simulateRoundAwardsForSquad(players = [], gameRes) {
  const perf = players.map((p) => {
    const pos = normBasePos(p.pos);
    const isMid = p.slot === "MID" || pos === "MID";
    const isFwd = p.slot === "FWD" || pos === "FWD";
    const isRuc = p.slot === "RUC" || pos === "RUC";
    const ovrBoost = (p.effectiveOvr - 75) * 0.45;

    const disp = Math.max(
      10,
      Math.round(
        (isMid ? 24 : isRuc ? 16 : isFwd ? 14 : 19) +
          ovrBoost +
          (Math.random() * 12 - 5)
      )
    );
    const goalBase = isFwd ? 2.55 : p.slot === "UTL" ? 1.15 : isMid ? 0.85 : 0.35;
    const goalScale = Math.max(0.55, (gameRes.uGoals || 12) / 12);
    const goals = Math.max(
      0,
      Math.round((goalBase * goalScale + (p.effectiveOvr - 80) * 0.04) + (Math.random() * 2.4 - 0.9))
    );
    // Brownlow polling bias favours midfielders/stars slightly like real AFL
    const voteRating =
      p.effectiveOvr +
      (isMid ? 4.5 : isRuc ? 2.5 : isFwd ? 1.8 : 0.5) +
      goals * 2.4 +
      disp * 0.35 +
      Math.random() * 14;

    return { id: p.id, disp, goals, voteRating };
  });

  perf.sort((a, b) => b.voteRating - a.voteRating);
  const votesById = {};
  if (gameRes.won) {
    // Winning side typically polls 3 & 2 votes, plus 1 vote on decisive wins
    if (perf[0]) votesById[perf[0].id] = 3;
    if (perf[1] && (gameRes.margin >= 12 || Math.random() < 0.7)) {
      votesById[perf[1].id] = 2;
    }
    if (perf[2] && gameRes.margin >= 28 && Math.random() < 0.65) {
      votesById[perf[2].id] = 1;
    }
  } else if (Math.abs(gameRes.margin) <= 18 && perf[0] && Math.random() < 0.55) {
    votesById[perf[0].id] = Math.random() < 0.35 ? 2 : 1;
  }

  return perf.map((x) => ({
    id: x.id,
    votes: votesById[x.id] || 0,
    goals: x.goals,
    disp: x.disp,
  }));
}

/**
 * 🏆 Chase 23–0 — Full-Season Draft Mode (Inspired by 23-0.com).
 * Zero rewards, unlimited replays! Includes:
 * - All 2027 AFL Players OR My Collection Only
 * - Live Season Brownlow Medal (3-2-1) & Coleman Medal (Goals) Tally
 * - Live Community Mini-Leaderboard
 */
export function Chase23GameView({
  playerId = "",
  rosterPlayers = [],
  collection = {},
  communityLeaderboard = [],
  onRunRecorded,
  onToast,
}) {
  const [viewMode, setViewMode] = useState("play"); // "play" | "leaderboard"
  const [lbFilter, setLbFilter] = useState("all_modes"); // "all_modes" | "all" | "owned"
  const [poolMode, setPoolMode] = useState("all"); // "all" | "owned"
  const [pb, setPb] = useState(loadPb);
  const [showGuide, setShowGuide] = useState(false);

  const {
    allClubs,
    clubPlayersAll,
    clubPlayersOwned,
    clubStrength,
    ownedCardCount,
    ownedClubCount,
  } = useMemo(() => {
    const byAll = {};
    const byOwned = {};
    let ownCnt = 0;
    for (const p of rosterPlayers) {
      if (!p.club) continue;
      const c = String(p.club).toUpperCase();
      if (!byAll[c]) byAll[c] = [];
      byAll[c].push(p);
      if (collection?.[p.id]?.totalPulled >= 1) {
        if (!byOwned[c]) byOwned[c] = [];
        byOwned[c].push(p);
        ownCnt += 1;
      }
    }
    const strength = {};
    for (const [code, list] of Object.entries(byAll)) {
      list.sort((a, b) => (b.ovr || 0) - (a.ovr || 0));
      const top5 = list.slice(0, 5);
      const avg =
        top5.length > 0
          ? top5.reduce((s, p) => s + (p.ovr || 75), 0) / top5.length
          : 78;
      strength[code] = Math.round((avg - 2.5) * 10) / 10;
    }
    for (const list of Object.values(byOwned)) {
      list.sort((a, b) => (b.ovr || 0) - (a.ovr || 0));
    }
    return {
      allClubs: Object.keys(byAll).sort(),
      clubPlayersAll: byAll,
      clubPlayersOwned: byOwned,
      clubStrength: strength,
      ownedCardCount: ownCnt,
      ownedClubCount: Object.keys(byOwned).length,
    };
  }, [rosterPlayers, collection]);

  const activeClubPool = poolMode === "owned" ? clubPlayersOwned : clubPlayersAll;
  const eligibleClubs = useMemo(
    () => allClubs.filter((c) => (activeClubPool[c]?.length || 0) > 0),
    [allClubs, activeClubPool]
  );

  // Draft phase state
  const [slotMap, setSlotMap] = useState({});
  const [rolledClub, setRolledClub] = useState("");
  const [rerollsLeft, setRerollsLeft] = useState(2);
  const [search, setSearch] = useState("");
  const [swapFromSlot, setSwapFromSlot] = useState("");

  // Season phase state
  const [phase, setPhase] = useState("draft"); // "draft" | "season" | "finals" | "complete"
  const [fixture, setFixture] = useState([]);
  const [playedRounds, setPlayedRounds] = useState([]);
  const [playerStats, setPlayerStats] = useState({}); // id -> { votes, goals, dispTotal, games }
  const [finalsGames, setFinalsGames] = useState([]);
  const [wonFlag, setWonFlag] = useState(false);
  const [autoSim, setAutoSim] = useState(false);

  const pickRandomClub = (excludeClub = "") => {
    const pool = eligibleClubs.filter((c) => c !== excludeClub);
    const src = pool.length > 0 ? pool : eligibleClubs;
    if (!src.length) return "";
    return src[Math.floor(Math.random() * src.length)];
  };

  useEffect(() => {
    if (
      phase === "draft" &&
      !rolledClub &&
      eligibleClubs.length > 0 &&
      Object.keys(slotMap).length < 5
    ) {
      setRolledClub(pickRandomClub());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, rolledClub, eligibleClubs.length, poolMode]);

  const ratedSquad = useMemo(() => {
    const entries = DRAFT5_SLOTS.map((s) =>
      slotMap[s.id] ? { slot: s.id, player: slotMap[s.id] } : null
    ).filter(Boolean);
    const evalRes = evaluateDraft5Ratings(entries);
    const bySlot = {};
    for (const p of evalRes.players) bySlot[p.slot] = p;
    return {
      ...evalRes,
      bySlot,
      filledCount: entries.length,
    };
  }, [slotMap]);

  const pickedIds = useMemo(
    () => new Set(Object.values(slotMap).map((p) => p?.id).filter(Boolean)),
    [slotMap]
  );

  const clubCandidates = useMemo(() => {
    if (!rolledClub) return [];
    const list = (activeClubPool[rolledClub] || []).filter(
      (p) => !pickedIds.has(p.id)
    );
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) =>
      `${p.name} ${p.pos} ${p.guernsey}`.toLowerCase().includes(q)
    );
  }, [rolledClub, activeClubPool, pickedIds, search]);

  const handleRerollClub = () => {
    if (rerollsLeft <= 0 || ratedSquad.filledCount >= 5) return;
    hapticTap(7);
    playUiClick();
    setRerollsLeft((n) => n - 1);
    setRolledClub(pickRandomClub(rolledClub));
    setSearch("");
  };

  const handleDraftPlayer = (player) => {
    if (ratedSquad.filledCount >= 5) return;
    hapticTap(8);
    playSquadSlot();
    setSwapFromSlot("");

    const natPos = normBasePos(player.pos);
    let targetSlot = "";
    if (!slotMap[natPos] && ["DEF", "MID", "RUC", "FWD"].includes(natPos)) {
      targetSlot = natPos;
    } else if (!slotMap.UTL) {
      targetSlot = "UTL";
    } else {
      targetSlot = DRAFT5_SLOTS.find((s) => !slotMap[s.id])?.id || "UTL";
    }

    const nextMap = { ...slotMap, [targetSlot]: player };
    setSlotMap(nextMap);
    setSearch("");

    if (Object.keys(nextMap).length < 5) {
      setRolledClub(pickRandomClub());
    } else {
      setRolledClub("");
    }
  };

  const handleSlotTap = (slotId) => {
    if (phase !== "draft") return;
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

  const startSeason = () => {
    if (ratedSquad.filledCount < 5) return;
    hapticTap(10);
    playUiClick();
    const shuffled = [...allClubs].sort(() => Math.random() - 0.5);
    const extras = [...allClubs].sort(() => Math.random() - 0.5).slice(0, 5);
    const oppList = [...shuffled, ...extras].slice(0, 23);
    setFixture(
      oppList.map((club, idx) => ({
        round: idx + 1,
        club,
        oppOvr: clubStrength[club] || 80,
      }))
    );
    setPlayedRounds([]);
    setPlayerStats({});
    setFinalsGames([]);
    setWonFlag(false);
    setAutoSim(false);
    setPhase("season");
  };

  const computeAwardsSummary = (statsMap) => {
    const rows = ratedSquad.players.map((p) => {
      const st = statsMap[p.id] || { votes: 0, goals: 0, dispTotal: 0, games: 0 };
      return {
        ...p,
        votes: st.votes,
        goals: st.goals,
        avgDisp: st.games > 0 ? Math.round((st.dispTotal / st.games) * 10) / 10 : 0,
      };
    });
    const brownlowLeader = [...rows].sort((a, b) => b.votes - a.votes || b.effectiveOvr - a.effectiveOvr)[0] || null;
    const colemanLeader = [...rows].sort((a, b) => b.goals - a.goals || b.effectiveOvr - a.effectiveOvr)[0] || null;
    return {
      rows,
      brownlowLeader,
      colemanLeader,
      wonBrownlow: Boolean(brownlowLeader && brownlowLeader.votes >= 26),
      wonColeman: Boolean(colemanLeader && colemanLeader.goals >= 65),
    };
  };

  const awards = useMemo(
    () => computeAwardsSummary(playerStats),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [playerStats, ratedSquad.players]
  );

  const recordRunToPbAndCloud = (totalWins, totalPct, flagWon, finalStatsMap) => {
    setPb((prev) => {
      const mKey = poolMode === "owned" ? "owned" : "all";
      const prevMode = prev.byMode?.[mKey] || emptyModePb();
      const next = {
        bestWins: Math.max(prev.bestWins, totalWins),
        flags: prev.flags + (flagWon ? 1 : 0),
        undefeated: prev.undefeated + (totalWins === 23 ? 1 : 0),
        runs: prev.runs + 1,
        byMode: {
          ...(prev.byMode || { all: emptyModePb(), owned: emptyModePb() }),
          [mKey]: {
            bestWins: Math.max(prevMode.bestWins, totalWins),
            flags: prevMode.flags + (flagWon ? 1 : 0),
            undefeated: prevMode.undefeated + (totalWins === 23 ? 1 : 0),
            runs: prevMode.runs + 1,
          },
        },
      };
      savePb(next);
      return next;
    });

    if (playerId) {
      const aw = computeAwardsSummary(finalStatsMap);
      const brownlowSummary = aw.brownlowLeader
        ? `${aw.brownlowLeader.name} (${aw.brownlowLeader.votes}v${aw.wonBrownlow ? " 🏅" : ""})`
        : "";
      const colemanSummary = aw.colemanLeader
        ? `${aw.colemanLeader.name} (${aw.colemanLeader.goals}G${aw.wonColeman ? " 🎯" : ""})`
        : "";
      submitChase23Run(playerId, {
        wins: totalWins,
        pct: Number(totalPct) || 100,
        wonFlag: flagWon,
        effOvr: ratedSquad.avgEffectiveOvr,
        poolMode,
        brownlowSummary,
        colemanSummary,
      })
        .then(() => {
          onRunRecorded?.();
        })
        .catch(() => {});
    }
  };

  const playNextRound = () => {
    if (phase !== "season") return;
    const nextIdx = playedRounds.length;
    if (nextIdx >= fixture.length) return;
    const fx = fixture[nextIdx];
    const res = simSingleAflGame(ratedSquad.avgEffectiveOvr, fx.oppOvr);
    const entry = { ...fx, ...res };
    const nextPlayed = [...playedRounds, entry];

    // Accumulate Brownlow votes, goals & disposals
    const roundStats = simulateRoundAwardsForSquad(ratedSquad.players, res);
    const nextStats = { ...playerStats };
    for (const rs of roundStats) {
      const prev = nextStats[rs.id] || { votes: 0, goals: 0, dispTotal: 0, games: 0 };
      nextStats[rs.id] = {
        votes: prev.votes + rs.votes,
        goals: prev.goals + rs.goals,
        dispTotal: prev.dispTotal + rs.disp,
        games: prev.games + 1,
      };
    }

    setPlayedRounds(nextPlayed);
    setPlayerStats(nextStats);

    if (!autoSim) {
      playClashRound(res.won ? "win" : "loss");
    }

    if (nextPlayed.length === 23) {
      const totalWins = nextPlayed.filter((g) => g.won).length;
      const pFor = nextPlayed.reduce((s, g) => s + g.userPts, 0);
      const pAg = nextPlayed.reduce((s, g) => s + g.oppPts, 0);
      const finalPct = pAg > 0 ? Number(((pFor / pAg) * 100).toFixed(1)) : 100;
      if (totalWins === 23) {
        fireConfetti();
      }
      if (totalWins >= 12) {
        setPhase("finals");
      } else {
        setAutoSim(false);
        setPhase("complete");
        playClashVictory(false);
        recordRunToPbAndCloud(totalWins, finalPct, false, nextStats);
      }
    }
  };

  const playNextFinal = () => {
    if (phase !== "finals") return;
    const stages = [
      { label: "Qualifying Final", boost: 2.2 },
      { label: "Preliminary Final", boost: 3.4 },
      { label: "AFL Grand Final", boost: 4.5 },
    ];
    const idx = finalsGames.length;
    const st = stages[idx];
    if (!st) return;
    const topClubs = [...allClubs]
      .sort((a, b) => (clubStrength[b] || 80) - (clubStrength[a] || 80))
      .slice(0, 6);
    const oppClub = topClubs[Math.floor(Math.random() * topClubs.length)] || "COL";
    const oppOvr = (clubStrength[oppClub] || 82) + st.boost;
    const res = simSingleAflGame(ratedSquad.avgEffectiveOvr, oppOvr);
    const nextFinals = [...finalsGames, { label: st.label, club: oppClub, ...res }];
    setFinalsGames(nextFinals);

    const regWins = playedRounds.filter((g) => g.won).length;
    const pFor = playedRounds.reduce((s, g) => s + g.userPts, 0);
    const pAg = playedRounds.reduce((s, g) => s + g.oppPts, 0);
    const finalPct = pAg > 0 ? Number(((pFor / pAg) * 100).toFixed(1)) : 100;

    if (!res.won) {
      setAutoSim(false);
      setPhase("complete");
      playClashVictory(false);
      recordRunToPbAndCloud(regWins, finalPct, false, playerStats);
    } else if (nextFinals.length === stages.length) {
      setAutoSim(false);
      setWonFlag(true);
      setPhase("complete");
      playClashVictory(true);
      fireConfetti();
      recordRunToPbAndCloud(regWins, finalPct, true, playerStats);
    } else if (!autoSim) {
      playClashRound("win");
    }
  };

  useEffect(() => {
    if (!autoSim) return undefined;
    if (phase === "season") {
      const tid = window.setTimeout(playNextRound, 130);
      return () => window.clearTimeout(tid);
    }
    if (phase === "finals") {
      const tid = window.setTimeout(playNextFinal, 420);
      return () => window.clearTimeout(tid);
    }
    return undefined;
  });

  const handleResetRun = (nextPool = poolMode) => {
    hapticTap(7);
    playUiClick();
    setPoolMode(nextPool);
    setViewMode("play");
    setSlotMap({});
    setRerollsLeft(2);
    setSearch("");
    setSwapFromSlot("");
    setPhase("draft");
    setFixture([]);
    setPlayedRounds([]);
    setPlayerStats({});
    setFinalsGames([]);
    setWonFlag(false);
    setAutoSim(false);
    setRolledClub("");
  };

  const wins = playedRounds.filter((g) => g.won).length;
  const losses = playedRounds.length - wins;
  const ptsFor = playedRounds.reduce((s, g) => s + g.userPts, 0);
  const ptsAgainst = playedRounds.reduce((s, g) => s + g.oppPts, 0);
  const pct = ptsAgainst > 0 ? ((ptsFor / ptsAgainst) * 100).toFixed(1) : "100.0";

  const handleShareResult = async () => {
    hapticTap(6);
    const grid = playedRounds.map((g) => (g.won ? "🟩" : "🟥")).join("");
    const lineups = ratedSquad.players
      .map((p) => `${p.slot}: ${p.name} (${p.club}, ${p.effectiveOvr})`)
      .join("\n");
    const finalsTxt = wonFlag
      ? "🏆 PREMIERS!"
      : finalsGames.length > 0
        ? `Eliminated in ${finalsGames[finalsGames.length - 1].label}`
        : "Missed Finals";
    const awardsLines = [];
    if (awards.brownlowLeader) {
      awardsLines.push(
        `🏅 Brownlow: ${awards.brownlowLeader.name} (${awards.brownlowLeader.votes}v${awards.wonBrownlow ? " — WINNER!" : ""})`
      );
    }
    if (awards.colemanLeader) {
      awardsLines.push(
        `🎯 Coleman: ${awards.colemanLeader.name} (${awards.colemanLeader.goals}G${awards.wonColeman ? " — WINNER!" : ""})`
      );
    }

    const text = [
      `🏆 Footy Daily Arcade · Chase 23–0`,
      `Record: ${wins}–${losses} (${pct}%) · ${finalsTxt}`,
      `Eff OVR: ${ratedSquad.avgEffectiveOvr} (${poolMode === "owned" ? "My Collection" : "All 2027"})`,
      grid,
      ...awardsLines,
      "",
      lineups,
    ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      onToast?.("Chase 23–0 result copied to clipboard!", "ok");
    } catch {
      onToast?.("Could not copy automatically.", "err");
    }
  };

  const rolledSwatch = rolledClub ? getClubSwatch(rolledClub) : null;

  return (
    <div className="clash-wrap">
      <div className="clash-header-card">
        <div>
          <div className="arc-kicker">
            🏆 JUST FOR FUN · NO REWARDS · UNLIMITED REPLAYS
          </div>
          <div style={{ fontWeight: 900, fontSize: 17, marginTop: 2 }}>
            🏆 Chase 23–0 · Full-Season Draft
          </div>
          <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
            Spin random AFL clubs across 5 rounds, slot into{" "}
            <strong>DEF · MID · RUC · FWD · UTL</strong>, and chase 23–0, the Flag, Brownlow &amp; Coleman!
          </div>
          <div className="sub" style={{ fontSize: 11.5, marginTop: 4 }}>
            Personal Best: <strong>{pb.bestWins}–{23 - pb.bestWins}</strong> · Flags:{" "}
            <strong>🏆 {pb.flags}</strong>
            {pb.undefeated > 0 && <> · Perfect 23–0s: <strong>🔥 {pb.undefeated}</strong></>}
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <div className="seg" style={{ height: 30 }}>
            <button
              type="button"
              className={viewMode === "play" ? "active" : ""}
              onClick={() => {
                hapticTap(4);
                setViewMode("play");
              }}
              style={{ fontSize: 11.5, padding: "0 9px" }}
            >
              🎮 Play
            </button>
            <button
              type="button"
              className={viewMode === "leaderboard" ? "active" : ""}
              onClick={() => {
                hapticTap(4);
                setViewMode("leaderboard");
              }}
              style={{ fontSize: 11.5, padding: "0 9px" }}
            >
              🏆 Top Runs ({communityLeaderboard.length})
            </button>
          </div>
          <button
            type="button"
            className={`btn btn-sm ${showGuide ? "btn-p" : ""}`}
            onClick={() => {
              hapticTap(5);
              setShowGuide((v) => !v);
            }}
          >
            ⓘ Rules
          </button>
          {viewMode === "play" && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => handleResetRun(poolMode)}
            >
              🔁 New Run
            </button>
          )}
        </div>
      </div>

      {/* Prominent 2-Mode Selector: All 2027 Open Draft vs My Cards Collector Challenge */}
      {viewMode === "play" && (
        <div className="chase23-mode-picker" role="radiogroup" aria-label="Chase 23-0 Game Mode">
          <button
            type="button"
            role="radio"
            aria-checked={poolMode === "all"}
            className={`chase23-mode-card is-all ${poolMode === "all" ? "is-active" : ""}`}
            onClick={() => {
              if (poolMode !== "all") handleResetRun("all");
            }}
          >
            <div className="chase23-mode-top">
              <span className="chase23-mode-title">🏟️ All 2027 AFL League</span>
              <span className={`chase23-mode-badge ${poolMode === "all" ? "is-active" : ""}`}>
                {poolMode === "all" ? "✓ PLAYING" : "SWITCH MODE"}
              </span>
            </div>
            <div className="chase23-mode-desc">
              <strong>Open Draft:</strong> Spin &amp; draft from every 2027 AFL player across all 18 clubs
              ({rosterPlayers.length} players). Pure club-spin &amp; positional strategy!
            </div>
            <div className="chase23-mode-meta">
              <span>
                Mode PB:{" "}
                <strong>
                  {pb.byMode?.all?.runs > 0
                    ? `${pb.byMode.all.bestWins}–${23 - pb.byMode.all.bestWins}`
                    : "No runs yet"}
                </strong>
              </span>
              {pb.byMode?.all?.flags > 0 && (
                <span>🏆 {pb.byMode.all.flags} Flag{pb.byMode.all.flags === 1 ? "" : "s"}</span>
              )}
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={poolMode === "owned"}
            className={`chase23-mode-card is-owned ${poolMode === "owned" ? "is-active" : ""}`}
            disabled={ownedClubCount < 1}
            onClick={() => {
              if (poolMode !== "owned") handleResetRun("owned");
            }}
          >
            <div className="chase23-mode-top">
              <span className="chase23-mode-title">🃏 My Cards Challenge</span>
              <span className={`chase23-mode-badge ${poolMode === "owned" ? "is-active" : ""}`}>
                {ownedClubCount < 1
                  ? "OPEN PACKS FIRST"
                  : poolMode === "owned"
                    ? "✓ PLAYING"
                    : "SWITCH MODE"}
              </span>
            </div>
            <div className="chase23-mode-desc">
              <strong>Binder Draft:</strong> Draft exclusively from cards you own ({ownedCardCount} cards
              across {ownedClubCount}/18 clubs). Bigger Binder = stronger Core V!
            </div>
            <div className="chase23-mode-meta">
              <span>
                Mode PB:{" "}
                <strong>
                  {pb.byMode?.owned?.runs > 0
                    ? `${pb.byMode.owned.bestWins}–${23 - pb.byMode.owned.bestWins}`
                    : "No runs yet"}
                </strong>
              </span>
              {pb.byMode?.owned?.flags > 0 && (
                <span>🏆 {pb.byMode.owned.flags} Flag{pb.byMode.owned.flags === 1 ? "" : "s"}</span>
              )}
            </div>
          </button>
        </div>
      )}

      {showGuide && (
        <div className="chem-guide-box">
          <div className="chem-guide-head">
            <strong>ⓘ Chase 23–0 · Rules, Brownlow &amp; Coleman Guide</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowGuide(false)}
            >
              Hide
            </button>
          </div>
          <p className="chem-guide-intro">
            Inspired by 23-0.com! Purely for fun (0 tokens, 0 packs, unlimited plays) with two
            distinct ways to play: <strong>All 2027 AFL League</strong> or{" "}
            <strong>My Cards Challenge</strong>.
          </p>
          <div className="chem-guide-grid">
            <div className="chem-guide-item">
              <strong className="is-pos">Draft &amp; Chemistry</strong>
              <ul>
                <li>Each round rolls a random AFL club — pick any player (2 Re-Rolls per run)</li>
                <li>Natural Position (DEF / MID / RUC / FWD): <strong>+1 OVR</strong> · UTL: <strong>0</strong> · Wrong pos: <strong>−2 OVR</strong></li>
                <li>Same Club: <strong>+1 / +2 / +3 max</strong> · Same State: <strong>+1 max</strong></li>
              </ul>
            </div>
            <div className="chem-guide-item">
              <strong>Season, Finals &amp; Awards</strong>
              <ul>
                <li>Play 23 rounds + Finals (12+ wins qualifies for Finals)</li>
                <li><strong>🏅 Brownlow Medal</strong>: 3–2–1 votes polled each H&amp;A round (26+ votes wins!)</li>
                <li><strong>🎯 Coleman Medal</strong>: Season goals tally across all 23 rounds (65+ goals wins!)</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* COMMUNITY MINI-LEADERBOARD VIEW */}
      {viewMode === "leaderboard" ? (() => {
        const filteredLb =
          lbFilter === "all_modes"
            ? communityLeaderboard
            : communityLeaderboard.filter((r) => (r.poolMode || "all") === lbFilter);
        return (
          <div className="chase23-season-box">
            <div className="chase23-season-head">
              <div>
                <strong style={{ fontSize: 15 }}>
                  🏆 Chase 23–0 Community Mini-Leaderboard
                </strong>
                <div className="sub" style={{ fontSize: 12 }}>
                  Ranked by Best H&amp;A Wins → Perfect 23–0s → Premiership Flags → Percentage
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <div className="seg" style={{ height: 28 }}>
                  <button
                    type="button"
                    className={lbFilter === "all_modes" ? "active" : ""}
                    onClick={() => setLbFilter("all_modes")}
                    style={{ fontSize: 11, padding: "0 8px" }}
                  >
                    All
                  </button>
                  <button
                    type="button"
                    className={lbFilter === "all" ? "active" : ""}
                    onClick={() => setLbFilter("all")}
                    style={{ fontSize: 11, padding: "0 8px" }}
                  >
                    🏟️ All 2027
                  </button>
                  <button
                    type="button"
                    className={lbFilter === "owned" ? "active" : ""}
                    onClick={() => setLbFilter("owned")}
                    style={{ fontSize: 11, padding: "0 8px" }}
                  >
                    🃏 My Cards
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-p"
                  onClick={() => setViewMode("play")}
                >
                  ← Back to Draft
                </button>
              </div>
            </div>

            {filteredLb.length === 0 ? (
              <div className="sub" style={{ textAlign: "center", padding: "24px 8px" }}>
                No completed runs in this mode yet — finish a 23-round season to claim #1!
              </div>
            ) : (
              <div className="collector-lb-list">
                {filteredLb.map((row, idx) => {
                  const isMe =
                    String(row.playerId || "").toLowerCase() ===
                    String(playerId || "").toLowerCase();
                  const sw = row.club ? getClubSwatch(row.club) : null;
                  const medal =
                    idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `#${idx + 1}`;
                  return (
                    <div
                      key={row.playerId}
                      className={`collector-lb-row ${isMe ? "is-me" : ""}`}
                    >
                      <span className="collector-lb-rank">{medal}</span>
                      <span className="collector-lb-identity">
                        {sw && (
                          <span
                            className="binder-club-dot"
                            style={{ background: sw.primary }}
                          />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <strong>
                            {row.nickname}
                            {isMe ? " (You)" : ""}{" "}
                            <span className="chase23-lb-mode-tag">
                              {row.poolMode === "owned" ? "🃏 My Cards" : "🏟️ All 2027"}
                            </span>
                          </strong>
                          <div className="sub" style={{ fontSize: 10.5 }}>
                            {row.bestPct ? `${row.bestPct}%` : ""}
                            {row.bestEffOvr ? ` · Peak Eff ${row.bestEffOvr}` : ""}
                            {row.runs ? ` · ${row.runs} run${row.runs === 1 ? "" : "s"}` : ""}
                            {row.brownlowSummary ? ` · 🏅 ${row.brownlowSummary}` : ""}
                          </div>
                        </div>
                      </span>
                      <span className="collector-lb-stats">
                        <strong>
                          {row.bestWins === 23 ? "🔥 23–0" : `${row.bestWins}–${23 - row.bestWins}`}
                        </strong>
                        {row.flags > 0 && (
                          <span className="collector-lb-legs">🏆{row.flags}</span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })() : (
        <>
          {/* 5 Positional Slots */}
          <div className="clash-mods-strip">
            <span className="clash-mod-pill is-mastery">
              ⭐ Core V Eff OVR: <strong>{ratedSquad.avgEffectiveOvr || "—"}</strong>
            </span>
            {phase === "draft" ? (
              <span className="clash-mod-pill is-hint">
                {swapFromSlot
                  ? `🔄 Tap any slot to swap with ${swapFromSlot}`
                  : "💡 Tap any 2 slots to swap positions before starting season"}
              </span>
            ) : (
              <span className="clash-mod-pill is-club">
                📊 Season: <strong>{wins}–{losses}</strong> ({pct}%)
              </span>
            )}
          </div>

          <div className="clash-lineup-grid">
            {DRAFT5_SLOTS.map((slot) => {
              const p = slotMap[slot.id] || null;
              const rated = ratedSquad.bySlot[slot.id] || null;
              const sw = p ? getClubSwatch(p.club) : null;
              const delta = rated?.totalDelta || 0;
              const deltaTxt = delta > 0 ? `+${delta}` : delta < 0 ? `${delta}` : "";

              return (
                <button
                  key={slot.id}
                  type="button"
                  className={`clash-slot-card ${p ? "is-filled" : ""} ${
                    swapFromSlot === slot.id ? "is-boosted" : ""
                  }`}
                  onClick={() => handleSlotTap(slot.id)}
                  disabled={phase !== "draft"}
                >
                  <span className="clash-slot-pos">{slot.id}</span>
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

          {/* DRAFT PHASE */}
          {phase === "draft" &&
            (ratedSquad.filledCount < 5 ? (
              <div className="draft-round-box">
                <div className="chase23-club-banner">
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {rolledSwatch && (
                      <span
                        className="chase23-club-pill"
                        style={{
                          background: `linear-gradient(135deg, ${rolledSwatch.primary}, ${rolledSwatch.accent})`,
                        }}
                      >
                        {rolledClub}
                      </span>
                    )}
                    <div>
                      <div className="arc-kicker">
                        PICK {ratedSquad.filledCount + 1} OF 5
                      </div>
                      <strong style={{ fontSize: 16 }}>
                        {rolledSwatch?.name || rolledClub || "Loading club..."}
                      </strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={rerollsLeft <= 0}
                    onClick={handleRerollClub}
                  >
                    🎲 Re-Roll Club ({rerollsLeft} left)
                  </button>
                </div>

                <input
                  type="search"
                  className="binder-search"
                  placeholder={`Search ${rolledSwatch?.name || rolledClub} players...`}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ marginBottom: 10, width: "100%" }}
                />

                <div className="chase23-picker-grid">
                  {clubCandidates.slice(0, 18).map((p) => {
                    const pos = normBasePos(p.pos);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className="chase23-pick-row"
                        onClick={() => handleDraftPlayer(p)}
                      >
                        <span className="chase23-pick-ovr">{p.ovr}</span>
                        <span className="chase23-pick-info">
                          <strong>{p.name}</strong>
                          <small>
                            #{p.guernsey} · {pos}
                          </small>
                        </span>
                        <span className="chase23-pick-cta">Draft</span>
                      </button>
                    );
                  })}
                  {clubCandidates.length === 0 && (
                    <div className="sub" style={{ padding: 12 }}>
                      No available players from this club — try Re-Rolling or switching to All 2027!
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="chase23-ready-box">
                <strong>
                  ✅ Core V Draft Complete · Eff OVR {ratedSquad.avgEffectiveOvr}
                </strong>
                <div className="sub" style={{ fontSize: 12.5, marginTop: 4 }}>
                  Swap any slots above to maximise positional bonuses, then kick off your 23-round season!
                </div>
                <button
                  type="button"
                  className="btn btn-p"
                  style={{ marginTop: 10 }}
                  onClick={startSeason}
                >
                  🏉 Start 23-Round Season
                </button>
              </div>
            ))}

          {/* SEASON / FINALS / COMPLETE PHASE */}
          {phase !== "draft" && (
            <div className="chase23-season-box">
              <div className="chase23-season-head">
                <div>
                  <strong style={{ fontSize: 16 }}>
                    {phase === "complete"
                      ? wonFlag
                        ? `🏆 PREMIERS! (${wins}–${losses} H&A)`
                        : wins === 23
                          ? "🔥 UNDEFEATED 23–0 H&A SEASON!"
                          : `Season Complete: ${wins}–${losses} (${pct}%)`
                      : phase === "finals"
                        ? `🏟️ AFL FINALS SERIES (${wins}–${losses} H&A)`
                        : `Round ${playedRounds.length} / 23 · ${wins}–${losses} (${pct}%)`}
                  </strong>
                  <div className="sub" style={{ fontSize: 12 }}>
                    For: {ptsFor} · Against: {ptsAgainst}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {phase === "season" && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-p"
                        onClick={() => {
                          setAutoSim(false);
                          playNextRound();
                        }}
                      >
                        ▶ Play Round {playedRounds.length + 1}
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${autoSim ? "btn-p" : ""}`}
                        onClick={() => setAutoSim((v) => !v)}
                      >
                        {autoSim ? "⏸ Pause" : "⚡ Auto-Sim Season"}
                      </button>
                    </>
                  )}
                  {phase === "finals" && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-p"
                        onClick={() => {
                          setAutoSim(false);
                          playNextFinal();
                        }}
                      >
                        ▶ Play{" "}
                        {finalsGames.length === 0
                          ? "Qualifying Final"
                          : finalsGames.length === 1
                            ? "Preliminary Final"
                            : "AFL Grand Final"}
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${autoSim ? "btn-p" : ""}`}
                        onClick={() => setAutoSim((v) => !v)}
                      >
                        {autoSim ? "⏸ Pause" : "⚡ Auto-Sim Finals"}
                      </button>
                    </>
                  )}
                  {phase === "complete" && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-p"
                        onClick={handleShareResult}
                      >
                        📤 Share Result
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setViewMode("leaderboard")}
                      >
                        🏆 Leaderboard
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => handleResetRun(poolMode)}
                      >
                        🔁 Play Again
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Live Brownlow & Coleman Medal Tally Card */}
              {playedRounds.length > 0 && (
                <div className="chase23-awards-box">
                  <div className="chase23-awards-top">
                    {awards.brownlowLeader && (
                      <div
                        className={`chase23-award-pill ${
                          playedRounds.length === 23 && awards.wonBrownlow ? "is-winner" : ""
                        }`}
                      >
                        <span>🏅 Brownlow Leader</span>
                        <strong>
                          {awards.brownlowLeader.name} · {awards.brownlowLeader.votes} votes
                        </strong>
                        {playedRounds.length === 23 && awards.wonBrownlow && (
                          <small>🏆 AFL BROWNLOW MEDALLIST!</small>
                        )}
                      </div>
                    )}
                    {awards.colemanLeader && (
                      <div
                        className={`chase23-award-pill ${
                          playedRounds.length === 23 && awards.wonColeman ? "is-winner" : ""
                        }`}
                      >
                        <span>🎯 Coleman Leader</span>
                        <strong>
                          {awards.colemanLeader.name} · {awards.colemanLeader.goals} goals
                        </strong>
                        {playedRounds.length === 23 && awards.wonColeman && (
                          <small>🏆 AFL COLEMAN MEDALLIST!</small>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="chase23-stats-table">
                    {awards.rows.map((r) => (
                      <div key={r.id} className="chase23-stat-row">
                        <span className="qsim-slot-tag">{r.slot}</span>
                        <span className="chase23-stat-name">{r.name}</span>
                        <span className="chase23-stat-val">🏅 {r.votes}v</span>
                        <span className="chase23-stat-val">🎯 {r.goals}G</span>
                        <span className="chase23-stat-val">{r.avgDisp}D</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 23-Round Result Grid */}
              <div className="chase23-rounds-grid">
                {fixture.map((fx, idx) => {
                  const g = playedRounds[idx];
                  const sw = getClubSwatch(fx.club);
                  return (
                    <div
                      key={fx.round}
                      className={`chase23-r-cell ${
                        g ? (g.won ? "is-win" : "is-loss") : "is-pending"
                      }`}
                      title={
                        g
                          ? `R${fx.round} vs ${sw.name}: ${g.userDisplay} – ${g.oppDisplay}`
                          : `Round ${fx.round} vs ${sw.name}`
                      }
                    >
                      <span className="chase23-r-num">R{fx.round}</span>
                      <span className="chase23-r-club">
                        <span
                          className="binder-club-dot"
                          style={{ background: sw.primary, width: 7, height: 7 }}
                        />
                        {fx.club}
                      </span>
                      <span className="chase23-r-score">
                        {g ? `${g.won ? "W" : "L"} ${g.userPts}–${g.oppPts}` : "—"}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Finals Games */}
              {finalsGames.length > 0 && (
                <div className="chase23-finals-strip">
                  {finalsGames.map((fg) => {
                    const sw = getClubSwatch(fg.club);
                    return (
                      <div
                        key={fg.label}
                        className={`chase23-final-card ${fg.won ? "is-win" : "is-loss"}`}
                      >
                        <div className="chase23-final-lbl">{fg.label}</div>
                        <div>
                          <strong>{fg.won ? "WIN" : "LOSS"}</strong> vs {sw.name}
                        </div>
                        <small>
                          {fg.userDisplay} — {fg.oppDisplay}
                        </small>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
