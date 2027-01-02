import { useEffect, useMemo, useRef, useState } from "react";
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
import { MiniGuernseyCard, MiniGuernseyIcon } from "./MiniGuernseyCard";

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
 * Estimates a realistic AFL 18-club ladder finish from wins & percentage.
 */
function estimateLadderRank(wins, pctNum) {
  if (wins >= 20 || (wins >= 18 && pctNum >= 130)) return 1;
  if (wins >= 17) return pctNum >= 122 ? 2 : 3;
  if (wins >= 16) return pctNum >= 118 ? 3 : 4;
  if (wins >= 15) return pctNum >= 112 ? 4 : 5;
  if (wins >= 14) return pctNum >= 108 ? 5 : 6;
  if (wins >= 13) return pctNum >= 104 ? 6 : 7;
  if (wins >= 12) return pctNum >= 100 ? 7 : 8;
  if (wins >= 11) return 9;
  if (wins >= 10) return 11;
  if (wins >= 8) return 13;
  if (wins >= 6) return 15;
  return 17;
}

const FINALS_STAGES = [
  { key: "QF", label: "Qualifying Final", short: "QF", boost: 2.2 },
  { key: "PF", label: "Preliminary Final", short: "PF", boost: 3.4 },
  { key: "GF", label: "AFL Grand Final", short: "GF", boost: 4.5 },
];

/**
 * 🏆 Chase 23–0 — Full-Season Draft Mode (Inspired by 23-0.com).
 * Features:
 * - #2 Decluttered Header + Prominent 2-Mode Selector (All 2027 vs My Cards)
 * - #3 Mini-Guernsey Cards + Live Candidate Chemistry Fit Preview
 * - #12 Snappy ~300ms Club Roulette Spin Animation
 * - #13 Ladder Position Badge, Visual QF → PF → GF Finals Bracket & Season Milestones
 * - #14 Optional Round 11 Mid-Season Draft Swap Twist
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
  const [isSpinning, setIsSpinning] = useState(false);
  const [rerollsLeft, setRerollsLeft] = useState(2);
  const [search, setSearch] = useState("");
  const [swapFromSlot, setSwapFromSlot] = useState("");

  // #14 — Mid-Season Draft Twist (Round 11)
  const [midSeasonEnabled, setMidSeasonEnabled] = useState(true);
  const [midSeasonState, setMidSeasonState] = useState("idle"); // "idle" | "prompt" | "picking" | "choose_slot" | "done"
  const [midSeasonClub, setMidSeasonClub] = useState("");
  const [midSeasonPicked, setMidSeasonPicked] = useState(null);
  const [midSeasonSearch, setMidSeasonSearch] = useState("");

  // Season phase state
  const [phase, setPhase] = useState("draft"); // "draft" | "season" | "finals" | "complete"
  const [fixture, setFixture] = useState([]);
  const [playedRounds, setPlayedRounds] = useState([]);
  const [finalsGames, setFinalsGames] = useState([]);
  const [wonFlag, setWonFlag] = useState(false);
  const [autoSim, setAutoSim] = useState(false);

  const spinTimersRef = useRef([]);
  useEffect(
    () => () => {
      spinTimersRef.current.forEach((t) => window.clearTimeout(t));
      spinTimersRef.current = [];
    },
    []
  );

  const pickRandomClub = (excludeClub = "") => {
    const pool = eligibleClubs.filter((c) => c !== excludeClub);
    const src = pool.length > 0 ? pool : eligibleClubs;
    if (!src.length) return "";
    return src[Math.floor(Math.random() * src.length)];
  };

  // #12 — Snappy ~300ms Club Roulette Spin
  const spinToNewClub = (excludeClub = "", onLand = null) => {
    const finalClub = pickRandomClub(excludeClub);
    if (!finalClub) return;
    spinTimersRef.current.forEach((t) => window.clearTimeout(t));
    spinTimersRef.current = [];

    if (eligibleClubs.length <= 1) {
      if (onLand) onLand(finalClub);
      else setRolledClub(finalClub);
      return;
    }

    setIsSpinning(true);
    const ticks = 5;
    const stepMs = 55;
    for (let i = 0; i < ticks; i += 1) {
      const tid = window.setTimeout(() => {
        const flashClub =
          eligibleClubs[Math.floor(Math.random() * eligibleClubs.length)] || finalClub;
        if (onLand) onLand(flashClub);
        else setRolledClub(flashClub);
      }, i * stepMs);
      spinTimersRef.current.push(tid);
    }
    const doneTid = window.setTimeout(() => {
      if (onLand) onLand(finalClub);
      else setRolledClub(finalClub);
      setIsSpinning(false);
      hapticTap(5);
    }, ticks * stepMs);
    spinTimersRef.current.push(doneTid);
  };

  useEffect(() => {
    if (
      phase === "draft" &&
      !rolledClub &&
      !isSpinning &&
      eligibleClubs.length > 0 &&
      Object.keys(slotMap).length < 5
    ) {
      setRolledClub(pickRandomClub());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, rolledClub, isSpinning, eligibleClubs.length, poolMode]);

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

  const previewCandidateFit = (player) => {
    const natPos = normBasePos(player.pos);
    let targetSlot = "";
    if (!slotMap[natPos] && ["DEF", "MID", "RUC", "FWD"].includes(natPos)) {
      targetSlot = natPos;
    } else if (!slotMap.UTL) {
      targetSlot = "UTL";
    } else {
      targetSlot = DRAFT5_SLOTS.find((s) => !slotMap[s.id])?.id || "UTL";
    }
    const hypo = { ...slotMap, [targetSlot]: player };
    const entries = DRAFT5_SLOTS.map((s) =>
      hypo[s.id] ? { slot: s.id, player: hypo[s.id] } : null
    ).filter(Boolean);
    const ev = evaluateDraft5Ratings(entries);
    const rated = ev.players.find((x) => x.slot === targetSlot);
    return {
      targetSlot,
      effectiveOvr: rated?.effectiveOvr ?? player.ovr,
      totalDelta: rated?.totalDelta ?? 0,
      clubDelta: rated?.clubDelta ?? 0,
    };
  };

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

  const midSeasonCandidates = useMemo(() => {
    if (!midSeasonClub) return [];
    const list = (activeClubPool[midSeasonClub] || []).filter(
      (p) => !pickedIds.has(p.id)
    );
    const q = midSeasonSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) =>
      `${p.name} ${p.pos} ${p.guernsey}`.toLowerCase().includes(q)
    );
  }, [midSeasonClub, activeClubPool, pickedIds, midSeasonSearch]);

  const handleRerollClub = () => {
    if (rerollsLeft <= 0 || ratedSquad.filledCount >= 5 || isSpinning) return;
    hapticTap(7);
    playUiClick();
    setRerollsLeft((n) => n - 1);
    setSearch("");
    spinToNewClub(rolledClub);
  };

  const handleDraftPlayer = (player) => {
    if (ratedSquad.filledCount >= 5 || isSpinning) return;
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
      spinToNewClub();
    } else {
      setRolledClub("");
    }
  };

  const handleSlotTap = (slotId) => {
    // Allow choosing which slot to replace during #14 Mid-Season Draft Swap
    if (midSeasonState === "choose_slot" && midSeasonPicked) {
      hapticTap(9);
      playSquadSlot();
      setSlotMap((prev) => ({ ...prev, [slotId]: midSeasonPicked }));
      onToast?.(
        `🔄 Mid-Season Swap: ${midSeasonPicked.name} slotted into ${slotId}!`,
        "ok"
      );
      setMidSeasonPicked(null);
      setMidSeasonClub("");
      setMidSeasonState("done");
      return;
    }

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
    setFinalsGames([]);
    setWonFlag(false);
    setAutoSim(false);
    setMidSeasonState("idle");
    setMidSeasonClub("");
    setMidSeasonPicked(null);
    setPhase("season");
  };

  const recordRunToPbAndCloud = (totalWins, totalPct, flagWon) => {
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
      submitChase23Run(playerId, {
        wins: totalWins,
        pct: Number(totalPct) || 100,
        wonFlag: flagWon,
        effOvr: ratedSquad.avgEffectiveOvr,
        poolMode,
      })
        .then(() => {
          onRunRecorded?.();
        })
        .catch(() => {});
    }
  };

  const playNextRound = () => {
    if (phase !== "season") return;
    if (midSeasonState === "prompt" || midSeasonState === "picking" || midSeasonState === "choose_slot") {
      return;
    }
    const nextIdx = playedRounds.length;
    if (nextIdx >= fixture.length) return;
    const fx = fixture[nextIdx];
    const res = simSingleAflGame(ratedSquad.avgEffectiveOvr, fx.oppOvr);
    const isUpset = res.won && fx.oppOvr > ratedSquad.avgEffectiveOvr + 1.5;
    const entry = { ...fx, ...res, isUpset };
    const nextPlayed = [...playedRounds, entry];

    setPlayedRounds(nextPlayed);

    if (!autoSim) {
      playClashRound(res.won ? "win" : "loss");
    }

    // #14 — Trigger Round 11 Mid-Season Draft Twist!
    if (nextPlayed.length === 11 && midSeasonEnabled && midSeasonState === "idle") {
      setAutoSim(false);
      setMidSeasonState("prompt");
      return;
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
        recordRunToPbAndCloud(totalWins, finalPct, false);
      }
    }
  };

  const playNextFinal = () => {
    if (phase !== "finals") return;
    const idx = finalsGames.length;
    const st = FINALS_STAGES[idx];
    if (!st) return;
    const topClubs = [...allClubs]
      .sort((a, b) => (clubStrength[b] || 80) - (clubStrength[a] || 80))
      .slice(0, 6);
    const oppClub = topClubs[Math.floor(Math.random() * topClubs.length)] || "COL";
    const oppOvr = (clubStrength[oppClub] || 82) + st.boost;
    const res = simSingleAflGame(ratedSquad.avgEffectiveOvr, oppOvr);
    const nextFinals = [...finalsGames, { key: st.key, label: st.label, club: oppClub, ...res }];
    setFinalsGames(nextFinals);

    const regWins = playedRounds.filter((g) => g.won).length;
    const pFor = playedRounds.reduce((s, g) => s + g.userPts, 0);
    const pAg = playedRounds.reduce((s, g) => s + g.oppPts, 0);
    const finalPct = pAg > 0 ? Number(((pFor / pAg) * 100).toFixed(1)) : 100;

    if (!res.won) {
      setAutoSim(false);
      setPhase("complete");
      playClashVictory(false);
      recordRunToPbAndCloud(regWins, finalPct, false);
    } else if (nextFinals.length === FINALS_STAGES.length) {
      setAutoSim(false);
      setWonFlag(true);
      setPhase("complete");
      playClashVictory(true);
      fireConfetti();
      recordRunToPbAndCloud(regWins, finalPct, true);
    } else if (!autoSim) {
      playClashRound("win");
    }
  };

  useEffect(() => {
    if (!autoSim) return undefined;
    if (phase === "season") {
      if (midSeasonState === "prompt" || midSeasonState === "picking" || midSeasonState === "choose_slot") {
        setAutoSim(false);
        return undefined;
      }
      const tid = window.setTimeout(playNextRound, 115);
      return () => window.clearTimeout(tid);
    }
    if (phase === "finals") {
      const tid = window.setTimeout(playNextFinal, 360);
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
    setFinalsGames([]);
    setWonFlag(false);
    setAutoSim(false);
    setRolledClub("");
    setMidSeasonState("idle");
    setMidSeasonClub("");
    setMidSeasonPicked(null);
    setMidSeasonSearch("");
  };

  const wins = playedRounds.filter((g) => g.won).length;
  const losses = playedRounds.length - wins;
  const ptsFor = playedRounds.reduce((s, g) => s + g.userPts, 0);
  const ptsAgainst = playedRounds.reduce((s, g) => s + g.oppPts, 0);
  const pctNum = ptsAgainst > 0 ? (ptsFor / ptsAgainst) * 100 : 100;
  const pct = pctNum.toFixed(1);

  // #13 — Live Season Milestones (Longest Win Streak, Upsets, Blowouts, Ladder Rank)
  const milestones = useMemo(() => {
    let curStreak = 0;
    let bestStreak = 0;
    let upsets = 0;
    let blowouts = 0;
    for (const g of playedRounds) {
      if (g.won) {
        curStreak += 1;
        if (curStreak > bestStreak) bestStreak = curStreak;
        if (g.isUpset) upsets += 1;
        if (g.margin >= 30) blowouts += 1;
      } else {
        curStreak = 0;
      }
    }
    const ladderRank =
      playedRounds.length === 23 ? estimateLadderRank(wins, pctNum) : null;
    return { curStreak, bestStreak, upsets, blowouts, ladderRank };
  }, [playedRounds, wins, pctNum]);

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

    const text = [
      `🏆 Footy Daily Arcade · Chase 23–0`,
      `Record: ${wins}–${losses} (${pct}%)${milestones.ladderRank ? ` · Ladder #${milestones.ladderRank}` : ""} · ${finalsTxt}`,
      `Eff OVR: ${ratedSquad.avgEffectiveOvr} (${poolMode === "owned" ? "My Collection" : "All 2027"})`,
      grid,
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
  const midSwatch = midSeasonClub ? getClubSwatch(midSeasonClub) : null;

  return (
    <div className="clash-wrap">
      {/* #2 — Sleek Single-Bar Header */}
      <div className="mg-slim-header">
        <div className="mg-slim-title-block">
          <strong className="mg-slim-title">🏆 Chase 23–0 · Full-Season Draft</strong>
          <span className="mg-slim-meta">
            Free Play · PB {pb.bestWins}–{23 - pb.bestWins} · 🏆 {pb.flags} Flag{pb.flags === 1 ? "" : "s"}
            {pb.undefeated > 0 ? ` · 🔥 ${pb.undefeated} Perfect` : ""}
          </span>
        </div>

        <div className="mg-slim-actions">
          <div className="seg" style={{ height: 28 }}>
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
              🏆 Ladder ({communityLeaderboard.length})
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
            ? Rules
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
              ({rosterPlayers.length} players).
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
              across {ownedClubCount}/18 clubs).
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
            <strong>ⓘ Chase 23–0 · Rules &amp; Chemistry Guide</strong>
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
              <strong className="is-pos">Draft &amp; Chemistry</strong>
              <ul>
                <li>Each round spins a random AFL club — pick any player (2 Re-Rolls per run)</li>
                <li>Natural Position (DEF / MID / RUC / FWD): <strong>+1 OVR</strong> · UTL: <strong>0</strong> · Wrong: <strong>−2 OVR</strong></li>
                <li>Same Club: <strong>+1 / +2 / +3 max</strong> · Same State: <strong>+1 max</strong></li>
              </ul>
            </div>
            <div className="chem-guide-item">
              <strong>Season, Mid-Season Twist &amp; Finals</strong>
              <ul>
                <li>Play 23 H&amp;A rounds + Finals (12+ wins qualifies for Top 8 &amp; Finals)</li>
                <li><strong>🔄 Round 11 Mid-Season Swap</strong>: Optional bonus club spin halfway through the season to upgrade your weakest slot!</li>
                <li>Win 3 straight Finals (QF → PF → GF) for the Premiership Flag</li>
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
          {/* Compact Status Ribbon + #14 Mid-Season Draft Twist Toggle */}
          <div className="mg-cond-ribbon">
            <span className="mg-cond-chip is-syn">
              ⭐ Core V Eff OVR: <strong>{ratedSquad.avgEffectiveOvr || "—"}</strong>
            </span>
            {midSeasonState === "choose_slot" && midSeasonPicked ? (
              <span className="mg-cond-chip is-twist">
                🔄 Tap any of your 5 cards below to replace with{" "}
                <strong>{midSeasonPicked.name}</strong>
              </span>
            ) : phase === "draft" ? (
              <>
                <span className="mg-cond-chip">
                  {swapFromSlot
                    ? `🔄 Tap any slot to swap with ${swapFromSlot}`
                    : "💡 Tap any 2 cards to swap slots"}
                </span>
                <button
                  type="button"
                  className={`mg-cond-chip is-btn ${midSeasonEnabled ? "is-syn" : ""}`}
                  onClick={() => {
                    hapticTap(5);
                    playUiClick();
                    setMidSeasonEnabled((v) => !v);
                  }}
                  title="Optional bonus club spin after Round 11 to upgrade 1 slot"
                >
                  🔄 R11 Mid-Season Swap: <strong>{midSeasonEnabled ? "ON" : "OFF"}</strong>
                </button>
              </>
            ) : (
              <span className="mg-cond-chip">
                📊 Record: <strong>{wins}–{losses}</strong> ({pct}%)
              </span>
            )}
          </div>

          {/* #3 — 5 Mini-Guernsey Core V Slots */}
          <div className="clash-lineup-grid is-mg-grid">
            {DRAFT5_SLOTS.map((slot) => {
              const p = slotMap[slot.id] || null;
              const rated = ratedSquad.bySlot[slot.id] || null;
              const canTap = phase === "draft" || midSeasonState === "choose_slot";

              return p && rated ? (
                <MiniGuernseyCard
                  key={slot.id}
                  card={p}
                  slotLabel={slot.id}
                  ovrValue={rated.effectiveOvr}
                  delta={rated.totalDelta}
                  subText={`${p.club} · ${normBasePos(p.pos)}`}
                  selected={
                    swapFromSlot === slot.id || midSeasonState === "choose_slot"
                  }
                  onClick={canTap ? () => handleSlotTap(slot.id) : null}
                  disabled={!canTap}
                  footerSlot={
                    midSeasonState === "choose_slot" ? (
                      <div className="mg-card-cta is-picked">Replace {slot.id}</div>
                    ) : null
                  }
                />
              ) : (
                <button
                  key={slot.id}
                  type="button"
                  className={`clash-slot-card is-empty ${
                    swapFromSlot === slot.id ? "is-boosted" : ""
                  }`}
                  onClick={() => handleSlotTap(slot.id)}
                  disabled={!canTap}
                >
                  <span className="clash-slot-pos">{slot.id}</span>
                  <span className="clash-slot-plus">+</span>
                  <span className="clash-slot-hint">{slot.label}</span>
                </button>
              );
            })}
          </div>

          {/* DRAFT PHASE (#12 Club Roulette Spin + #3 Mini-Guernsey Candidates) */}
          {phase === "draft" &&
            (ratedSquad.filledCount < 5 ? (
              <div className="draft-round-box">
                <div className={`chase23-club-banner ${isSpinning ? "is-spinning" : ""}`}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    {rolledSwatch && (
                      <span
                        className={`chase23-club-pill ${isSpinning ? "is-roulette" : ""}`}
                        style={{
                          background: `linear-gradient(135deg, ${rolledSwatch.primary}, ${rolledSwatch.accent})`,
                        }}
                      >
                        {rolledClub}
                      </span>
                    )}
                    <div>
                      <div className="arc-kicker">
                        {isSpinning
                          ? "🎰 SPINNING CLUB WHEEL..."
                          : `PICK ${ratedSquad.filledCount + 1} OF 5`}
                      </div>
                      <strong style={{ fontSize: 16 }}>
                        {rolledSwatch?.name || rolledClub || "Loading club..."}
                      </strong>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={rerollsLeft <= 0 || isSpinning}
                    onClick={handleRerollClub}
                  >
                    🎲 Re-Roll ({rerollsLeft} left)
                  </button>
                </div>

                <input
                  type="search"
                  className="binder-search"
                  placeholder={`Search ${rolledSwatch?.name || rolledClub} players...`}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ marginBottom: 10, width: "100%" }}
                  disabled={isSpinning}
                />

                <div className="chase23-picker-grid">
                  {!isSpinning &&
                    clubCandidates.slice(0, 18).map((p) => {
                      const pos = normBasePos(p.pos);
                      const pv = previewCandidateFit(p);
                      const dTxt =
                        pv.totalDelta > 0
                          ? `+${pv.totalDelta}`
                          : pv.totalDelta < 0
                            ? `${pv.totalDelta}`
                            : "";
                      return (
                        <button
                          key={p.id}
                          type="button"
                          className="chase23-pick-row"
                          onClick={() => handleDraftPlayer(p)}
                        >
                          <MiniGuernseyIcon club={p.club} guernsey={p.guernsey} size={28} />
                          <span className="chase23-pick-ovr">
                            {pv.effectiveOvr}
                            {dTxt && (
                              <small
                                className={pv.totalDelta > 0 ? "is-pos" : "is-neg"}
                              >
                                {dTxt}
                              </small>
                            )}
                          </span>
                          <span className="chase23-pick-info">
                            <strong>{p.name}</strong>
                            <small>
                              {pos} → {pv.targetSlot}
                              {pv.clubDelta > 0 ? ` · +${pv.clubDelta} Club` : ""}
                            </small>
                          </span>
                          <span className="chase23-pick-cta">Draft</span>
                        </button>
                      );
                    })}
                  {!isSpinning && clubCandidates.length === 0 && (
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
                  Swap any cards above to maximise positional bonuses, then kick off your 23-round season!
                </div>
                <button
                  type="button"
                  className="btn btn-p"
                  style={{ marginTop: 10 }}
                  onClick={startSeason}
                >
                  🏉 Kick Off 23-Round Season
                </button>
              </div>
            ))}

          {/* #14 — Round 11 Mid-Season Draft Twist Card */}
          {phase === "season" &&
            (midSeasonState === "prompt" ||
              midSeasonState === "picking" ||
              midSeasonState === "choose_slot") && (
              <div className="chase23-midseason-card">
                <div className="chase23-midseason-head">
                  <div>
                    <div className="arc-kicker">🔄 ROUND 11 MID-SEASON DRAFT TWIST</div>
                    <strong style={{ fontSize: 15 }}>
                      {midSeasonState === "prompt"
                        ? `Halfway Checkpoint (${wins}–${losses}) — Upgrade 1 Slot?`
                        : midSeasonState === "picking"
                          ? `Pick 1 ${midSwatch?.name || midSeasonClub} Player to Bring In`
                          : `Tap Which Slot Above to Replace with ${midSeasonPicked?.name}`}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      hapticTap(5);
                      setMidSeasonPicked(null);
                      setMidSeasonClub("");
                      setMidSeasonState("done");
                    }}
                  >
                    ✓ Keep Current 5
                  </button>
                </div>

                {midSeasonState === "prompt" && (
                  <div className="chase23-midseason-actions">
                    <div className="sub" style={{ fontSize: 12 }}>
                      Spin 1 bonus AFL club and optionally swap one of your 5 players for the
                      run home to Finals (or pass to preserve chemistry!).
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-p"
                      onClick={() => {
                        hapticTap(8);
                        playUiClick();
                        setMidSeasonState("picking");
                        spinToNewClub("", setMidSeasonClub);
                      }}
                    >
                      🎰 Spin Mid-Season Club
                    </button>
                  </div>
                )}

                {midSeasonState === "picking" && (
                  <div style={{ marginTop: 10 }}>
                    <div className="chase23-club-banner" style={{ marginBottom: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        {midSwatch && (
                          <span
                            className={`chase23-club-pill ${isSpinning ? "is-roulette" : ""}`}
                            style={{
                              background: `linear-gradient(135deg, ${midSwatch.primary}, ${midSwatch.accent})`,
                            }}
                          >
                            {midSeasonClub}
                          </span>
                        )}
                        <strong>{midSwatch?.name || midSeasonClub}</strong>
                      </div>
                    </div>
                    <input
                      type="search"
                      className="binder-search"
                      placeholder={`Search ${midSwatch?.name || midSeasonClub} players...`}
                      value={midSeasonSearch}
                      onChange={(e) => setMidSeasonSearch(e.target.value)}
                      style={{ marginBottom: 8, width: "100%" }}
                    />
                    <div className="chase23-picker-grid">
                      {!isSpinning &&
                        midSeasonCandidates.slice(0, 12).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className="chase23-pick-row"
                            onClick={() => {
                              hapticTap(7);
                              playUiClick();
                              setMidSeasonPicked(p);
                              setMidSeasonState("choose_slot");
                            }}
                          >
                            <MiniGuernseyIcon club={p.club} guernsey={p.guernsey} size={28} />
                            <span className="chase23-pick-ovr">{p.ovr}</span>
                            <span className="chase23-pick-info">
                              <strong>{p.name}</strong>
                              <small>{normBasePos(p.pos)}</small>
                            </span>
                            <span className="chase23-pick-cta">Select</span>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}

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
                  {phase === "season" &&
                    !(
                      midSeasonState === "prompt" ||
                      midSeasonState === "picking" ||
                      midSeasonState === "choose_slot"
                    ) && (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-p"
                          onClick={() => {
                            setAutoSim(false);
                            playNextRound();
                          }}
                        >
                          ▶ Round {playedRounds.length + 1}
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${autoSim ? "btn-p" : ""}`}
                          onClick={() => setAutoSim((v) => !v)}
                        >
                          {autoSim ? "⏸ Pause" : "⚡ Auto-Sim"}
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
                        ▶{" "}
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
                        📤 Share
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setViewMode("leaderboard")}
                      >
                        🏆 Ladder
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

              {/* #13 — Ladder Position Badge & Live Season Milestone Callouts */}
              {playedRounds.length > 0 && (
                <div className="chase23-milestones-row">
                  {milestones.ladderRank != null && (
                    <span
                      className={`chase23-ms-pill ${
                        milestones.ladderRank === 1
                          ? "is-minor"
                          : milestones.ladderRank <= 8
                            ? "is-finals"
                            : "is-missed"
                      }`}
                    >
                      {milestones.ladderRank === 1
                        ? "🥇 Minor Premiers (#1)"
                        : milestones.ladderRank <= 4
                          ? `🔥 Top 4 Finish (#${milestones.ladderRank})`
                          : milestones.ladderRank <= 8
                            ? `✅ Finals Bound (#${milestones.ladderRank})`
                            : `❌ Missed Top 8 (#${milestones.ladderRank})`}
                    </span>
                  )}
                  {milestones.bestStreak >= 3 && (
                    <span className="chase23-ms-pill is-streak">
                      🔥 {milestones.bestStreak}-Game Win Streak
                    </span>
                  )}
                  {milestones.upsets > 0 && (
                    <span className="chase23-ms-pill is-upset">
                      ⚡ Giant Killer ({milestones.upsets} upset{milestones.upsets === 1 ? "" : "s"})
                    </span>
                  )}
                  {milestones.blowouts > 0 && (
                    <span className="chase23-ms-pill">
                      🛡️ {milestones.blowouts} Big Win{milestones.blowouts === 1 ? "" : "s"} (30+)
                    </span>
                  )}
                </div>
              )}

              {/* #13 — Visual QF -> PF -> GF Finals Bracket Tracker */}
              {(phase === "finals" || finalsGames.length > 0) && (
                <div className="chase23-finals-bracket">
                  {FINALS_STAGES.map((st, idx) => {
                    const fg = finalsGames[idx] || null;
                    const sw = fg ? getClubSwatch(fg.club) : null;
                    const isNext = phase === "finals" && finalsGames.length === idx;
                    return (
                      <div
                        key={st.key}
                        className={`chase23-fb-node ${
                          fg ? (fg.won ? "is-win" : "is-loss") : isNext ? "is-next" : "is-locked"
                        }`}
                      >
                        <div className="chase23-fb-stage">
                          <span>{st.label}</span>
                          {fg && <strong>{fg.won ? "WIN" : "OUT"}</strong>}
                          {!fg && isNext && <strong>NEXT</strong>}
                        </div>
                        {fg ? (
                          <div className="chase23-fb-score">
                            <span
                              className="binder-club-dot"
                              style={{ background: sw?.primary }}
                            />
                            <span>vs {fg.club}</span>
                            <strong>
                              {fg.userPts} – {fg.oppPts}
                            </strong>
                          </div>
                        ) : (
                          <div className="chase23-fb-wait">
                            {isNext ? "Ready for bounce" : "Win prior final"}
                          </div>
                        )}
                      </div>
                    );
                  })}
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
                      <span className="chase23-r-num">
                        R{fx.round}
                        {g?.isUpset ? "⚡" : ""}
                      </span>
                      <span className="chase23-r-club">
                        <span
                          className="binder-club-dot"
                          style={{ background: sw.primary, width: 7, height: 7 }}
                        />
                        {fx.club}
                      </span>
                      <span className="chase23-r-score">
                        {g ? `${g.userPts}–${g.oppPts}` : "—"}
                      </span>
                    </div>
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
