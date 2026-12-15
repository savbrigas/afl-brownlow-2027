import { CONFIG, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { MATCHES_2026, PLAYERS_2026 } from "../data/history2026";
import { PLAYER_CAREER_BL } from "../data/playerCareerBL";
import { PLAYER_HISTORY } from "../data/playerHistory";
import { PLAYER_TO_CLUB } from "../data/players";
import { getBrownlowRatingTier } from "./brownlowRatingCore";

export const ROLE_LABELS = {
  M: "Midfielder",
  K: "Key Forward",
  S: "Small/Med Fwd",
  R: "Ruck",
  D: "Defender",
};

function round1(n) {
  return Math.round(n * 10) / 10;
}

function ordinal(n) {
  if (!n) return "";
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

let cached2026Calibration = null;

/**
 * Compute per-player 2026 Official vs Crew Consensus calibration ("Umpire Love Index")
 * and identify which mate in the crew read each player most accurately in 2026.
 */
function get2026UmpireCalibration() {
  if (cached2026Calibration) return cached2026Calibration;

  const map = {};
  const ensure = (p) => {
    if (!map[p]) {
      map[p] = {
        official2026: 0,
        consensus2026: 0,
        offGames: 0,
        byMate: {
          Gunners: { votes: 0, hits: 0, exact: 0, oppGames: 0 },
          Rags: { votes: 0, hits: 0, exact: 0, oppGames: 0 },
          Jarrod: { votes: 0, hits: 0, exact: 0, oppGames: 0 },
          Niko: { votes: 0, hits: 0, exact: 0, oppGames: 0 },
        },
      };
    }
    return map[p];
  };

  MATCHES_2026.forEach((m) => {
    const offArr = Array.isArray(m.o) ? m.o.map((i) => PLAYERS_2026[i]) : [];
    const offMap = {};
    offArr.forEach((p, idx) => {
      if (!p) return;
      const pts = 3 - idx;
      offMap[p] = pts;
      const rec = ensure(p);
      rec.official2026 += pts;
      rec.offGames += 1;
    });

    const activeUsers = CONFIG.USERS.filter((u) => Array.isArray(m.p?.[u]));
    const hasAfl = Array.isArray(m.p?.[CONFIG.AFL]);
    const uW = activeUsers.length
      ? hasAfl
        ? (1 - CONFIG.AFL_WEIGHT) / activeUsers.length
        : 1 / activeUsers.length
      : 0;
    const aW = hasAfl ? (activeUsers.length ? CONFIG.AFL_WEIGHT : 1) : 0;

    // Track consensus
    activeUsers.forEach((u) => {
      const picks = m.p[u].map((i) => PLAYERS_2026[i]);
      const matePickMap = {};
      picks.forEach((p, idx) => {
        if (!p) return;
        const pts = 3 - idx;
        matePickMap[p] = pts;
        const rec = ensure(p);
        rec.consensus2026 += pts * uW;
        rec.byMate[u].votes += pts;
      });
      // Score mate reading accuracy on games where player polled official votes
      Object.entries(offMap).forEach(([p, offPts]) => {
        const rec = ensure(p);
        rec.byMate[u].oppGames += 1;
        const mp = matePickMap[p] || 0;
        if (mp > 0) rec.byMate[u].hits += 1;
        if (mp === offPts) rec.byMate[u].exact += 1;
      });
    });

    if (hasAfl) {
      m.p[CONFIG.AFL].map((i) => PLAYERS_2026[i]).forEach((p, idx) => {
        if (!p) return;
        ensure(p).consensus2026 += (3 - idx) * aW;
      });
    }
  });

  const result = {};
  Object.entries(map).forEach(([p, r]) => {
    const cons = round1(r.consensus2026);
    const diff = round1(r.official2026 - cons);
    let tag = "Fairly Rated";
    let tone = "info";
    if (diff >= 3.5) {
      tag = "Umpire Darling";
      tone = "ok";
    } else if (diff >= 1.5) {
      tag = "Umpire Friendly";
      tone = "ok";
    } else if (diff <= -3.5) {
      tag = "Model Overrated";
      tone = "warn";
    } else if (diff <= -1.5) {
      tag = "Slight Model Bias";
      tone = "warn";
    }

    // Best mate reader (requires player to have polled >= 2 official games or >= 4 consensus votes)
    let bestReader = null;
    if (r.offGames >= 2 || cons >= 4) {
      const rankedMates = CONFIG.USERS.map((u) => {
        const m = r.byMate[u];
        const hitRate = m.oppGames > 0 ? m.hits / m.oppGames : 0;
        const exactRate = m.oppGames > 0 ? m.exact / m.oppGames : 0;
        // Scale Niko's partial-season votes when comparing total closeness
        const expectedOff =
          u === "Niko" && r.offGames > 0
            ? r.official2026 * (m.oppGames / r.offGames)
            : r.official2026;
        const diffAbs = Math.abs(m.votes - expectedOff);
        const score = hitRate * 50 + exactRate * 35 - diffAbs * 2.2;
        return {
          mate: u,
          mateVotes: m.votes,
          hits: m.hits,
          exact: m.exact,
          oppGames: m.oppGames,
          hitPct: m.oppGames > 0 ? Math.round(hitRate * 100) : 0,
          diffAbs: round1(diffAbs),
          score,
        };
      }).sort((a, b) => b.score - a.score);
      bestReader = rankedMates[0] || null;
    }

    result[p] = {
      official2026: r.official2026,
      consensus2026: cons,
      diff,
      tag,
      tone,
      bestReader,
    };
  });

  cached2026Calibration = result;
  return result;
}

/**
 * Build the complete 7-part Historical Brownlow Profile for a player card.
 */
export function getPlayerHistoricalProfile(playerName, currentLastR = 0) {
  if (!playerName) return null;
  const raw = PLAYER_HISTORY[playerName] || null;
  const cal2026 = get2026UmpireCalibration()[playerName] || null;
  const rawBL = PLAYER_CAREER_BL[playerName] || null;

  if (!raw && !cal2026 && !rawBL) return null;

  const careerBL = rawBL
    ? {
        games: rawBL[0],
        avgBL: rawBL[1],
        avgTier: getBrownlowRatingTier(Math.round(rawBL[1])),
        peakBL: rawBL[2],
        peakTier: getBrownlowRatingTier(rawBL[2]),
        eliteCount: rawBL[3],
        strongCount: rawBL[4],
        peakSeason: rawBL[5],
        peakRound: rawBL[6],
        peakOpp: rawBL[7],
        peakStats: rawBL[8],
        peakVotes: rawBL[9],
        role: rawBL[10] || "M",
        roleLabel: ROLE_LABELS[rawBL[10]] || "Midfielder",
      }
    : null;

  const club27 = PLAYER_TO_CLUB[playerName] || "";

  // #1 Career Resume & Season-by-Season Spark Bars
  const cArr = raw?.c || [0, 0, 0, 0, 0, 0, 0];
  const [careerVotes, c3, c2, c1, eligibleGames, vpg, brownlowWins] = cArr;
  const bestFinish = raw?.bf
    ? {
        rank: raw.bf[0],
        rankLabel: ordinal(raw.bf[0]),
        votes: raw.bf[1],
        year: raw.bf[2],
      }
    : null;

  // Build continuous year bars from earliest season in 2021–2026 to 2026
  const yrMap = Object.fromEntries(raw?.yr || []);
  const yrKeys = (raw?.yr || []).map(([y]) => y);
  const startYr = yrKeys.length ? Math.min(2022, Math.min(...yrKeys)) : 2022;
  const seasons = [];
  if (yrKeys.length > 0) {
    for (let y = startYr; y <= 2026; y += 1) {
      seasons.push({ year: y, votes: yrMap[y] || 0 });
    }
  }
  const maxSeasonVotes = Math.max(1, ...seasons.map((s) => s.votes));

  // #2 Favourite Opponents ("Bunny Clubs") & Bogey Teams + Upcoming 2027 Alert
  const favOpps = (raw?.fav || []).map(([opp, votes, meetings, polledG]) => ({
    club: opp,
    clubName: clubName(opp),
    votes,
    meetings,
    polledGames: polledG,
    vpg: meetings > 0 ? Number((votes / meetings).toFixed(2)) : 0,
  }));

  const bogeyOpps = (raw?.bog || []).map(([opp, votes, meetings]) => ({
    club: opp,
    clubName: clubName(opp),
    votes,
    meetings,
    vpg: meetings > 0 ? Number((votes / meetings).toFixed(2)) : 0,
  }));

  let upcomingBunny = null;
  if (club27 && favOpps.length > 0) {
    const favMap = Object.fromEntries(favOpps.map((f) => [f.club, f]));
    const next3 = FIXTURES.filter(
      (m) => m.r > currentLastR && (m.h === club27 || m.a === club27)
    ).slice(0, 4);
    for (let i = 0; i < next3.length; i += 1) {
      const m = next3[i];
      const opp = m.h === club27 ? m.a : m.h;
      if (favMap[opp]) {
        upcomingBunny = {
          round: m.r,
          opponent: opp,
          opponentName: clubName(opp),
          isHome: m.h === club27,
          venue: m.v || "",
          histVotes: favMap[opp].votes,
          histMeetings: favMap[opp].meetings,
        };
        break;
      }
    }
  }

  // #3 Home vs Away & Fortress Venue
  let homeAway = null;
  if (raw?.ha) {
    const [hV, hG, aV, aG] = raw.ha;
    const totHA = hV + aV;
    if (totHA > 0) {
      const homePct = Math.round((hV / totHA) * 100);
      const awayPct = 100 - homePct;
      let label = "Balanced Home/Away";
      if (totHA >= 10 && homePct >= 66) label = "Home Ground Dominant";
      else if (totHA >= 10 && awayPct >= 62) label = "Road Warrior";
      homeAway = {
        homeVotes: hV,
        homeGames: hG,
        awayVotes: aV,
        awayGames: aG,
        homePct,
        awayPct,
        label,
      };
    }
  }
  const venues = (raw?.vn || []).map(([venue, votes, polledGames]) => ({
    venue,
    votes,
    polledGames,
  }));

  // #4 Win vs Loss Polling Profile ("Losing-Team Magnet")
  let winLoss = null;
  if (raw?.wl) {
    const [wV, wG, lV, lG, dV = 0] = raw.wl;
    const totWL = wV + lV + dV;
    if (totWL > 0) {
      const winPct = Math.round((wV / totWL) * 100);
      const lossPct = Math.round((lV / totWL) * 100);
      const isLosingMagnet =
        (lV >= 10 && lossPct >= 24) || (lV >= 6 && lossPct >= 38);
      let tag = "Balanced";
      let tone = "info";
      if (isLosingMagnet) {
        tag = "Losing-Side Magnet";
        tone = "ok";
      } else if (totWL >= 12 && winPct >= 88) {
        tag = "Win-Dependent";
        tone = "warn";
      }
      winLoss = {
        winVotes: wV,
        winGames: wG,
        lossVotes: lV,
        lossGames: lG,
        drawVotes: dV,
        winPct,
        lossPct,
        isLosingMagnet,
        tag,
        tone,
      };
    }
  }

  // #6 Early vs Mid vs Run-Home Split
  let seasonPhase = null;
  if (raw?.sp) {
    const [eV, mV, lV] = raw.sp;
    const totP = eV + mV + lV;
    if (totP >= 6) {
      const earlyPct = Math.round((eV / totP) * 100);
      const midPct = Math.round((mV / totP) * 100);
      const latePct = Math.max(0, 100 - earlyPct - midPct);
      let tag = "All-Season Engine";
      if (earlyPct >= 43) tag = "Fast Starter";
      else if (latePct >= 43) tag = "Strong Finisher";
      else if (midPct >= 45) tag = "Mid-Season Peak";
      seasonPhase = {
        earlyVotes: eV,
        midVotes: mV,
        lateVotes: lV,
        earlyPct,
        midPct,
        latePct,
        tag,
      };
    }
  }

  // #7 3-Vote Conversion Rate ("Ceiling vs Accumulator")
  const totalPolledGames = c3 + c2 + c1;
  let conversion = null;
  if (totalPolledGames > 0) {
    const bogPct = Math.round((c3 / totalPolledGames) * 100);
    const v2Pct = Math.round((c2 / totalPolledGames) * 100);
    const v1Pct = Math.max(0, 100 - bogPct - v2Pct);
    let tag = "Balanced Poller";
    let tone = "info";
    if (totalPolledGames >= 5 && bogPct >= 50) {
      tag = "Explosive BOG Threat";
      tone = "ok";
    } else if (totalPolledGames >= 5 && bogPct < 33) {
      tag = "Steady Accumulator";
      tone = "warn";
    }
    conversion = {
      totalPolledGames,
      c3,
      c2,
      c1,
      bogPct,
      v2Pct,
      v1Pct,
      tag,
      tone,
    };
  }

  return {
    hasHistory: Boolean(raw),
    careerBL,
    career: {
      votes: careerVotes,
      c3,
      c2,
      c1,
      eligibleGames,
      vpg,
      brownlowWins,
      bestFinish,
    },
    seasons,
    maxSeasonVotes,
    favOpps,
    bogeyOpps,
    upcomingBunny,
    homeAway,
    venues,
    winLoss,
    umpireIndex: cal2026,
    seasonPhase,
    conversion,
  };
}
