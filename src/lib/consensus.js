import { CONFIG } from "../data/config";
import { FIXTURES, ROUNDS } from "../data/fixtures";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";

export function formatVotes(n, dec) {
  if (!n) return "0";
  return dec ? (Math.round(n * 10) / 10).toFixed(1) : String(Math.round(n));
}

export function formatCount(n, dec) {
  if (!n) return "0";
  return dec ? String(Math.round(n * 10) / 10) : String(Math.round(n));
}

export function createEmptyPredictions() {
  const pred = {};
  [...CONFIG.USERS, CONFIG.AFL].forEach((k) => {
    pred[k] = {};
  });
  return pred;
}

/**
 * Consensus engine:
 * Default: 90% split equally across active human predictors (Gunners, Rags, Niko, Jarrod)
 * + 10% AFL.com.au control votes.
 * Optional `customWeights`: e.g. { Gunners: 22.5, Rags: 22.5, Niko: 22.5, Jarrod: 22.5, AFL: 10 }
 */
export function calcStandings(
  pred,
  view = "Consensus",
  minR = 1,
  maxR = 24,
  customWeights = null
) {
  const map = {};
  let lastR = 0;
  let scoredGames = 0;
  const activeUsersSet = new Set();

  const add = (player, fallbackClub, round, pts, tier, weight) => {
    if (!player || weight <= 0) return;
    if (!map[player]) {
      map[player] = {
        p: player,
        c: PLAYER_TO_CLUB[player] || fallbackClub || "",
        tot: 0,
        c3: 0,
        c2: 0,
        c1: 0,
        rnd: {},
      };
    }
    const rec = map[player];
    rec.tot += pts * weight;
    rec[tier] += weight;
    rec.rnd[round] = (rec.rnd[round] || 0) + pts * weight;
  };

  FIXTURES.forEach((m) => {
    if (m.r < minR || m.r > maxR) return;

    if (view === "Consensus") {
      if (customWeights) {
        const sources = [...CONFIG.USERS, CONFIG.AFL].filter((src) => {
          const w = Number(customWeights[src]) || 0;
          if (w <= 0) return false;
          const e = pred?.[src]?.[m.id];
          return Boolean(e && e.ok && e.v3 && e.v2 && e.v1);
        });
        if (!sources.length) return;
        const totalW = sources.reduce(
          (sum, src) => sum + (Number(customWeights[src]) || 0),
          0
        );
        if (totalW <= 0) return;

        scoredGames += 1;
        sources.forEach((src) => {
          if (CONFIG.USERS.includes(src)) activeUsersSet.add(src);
        });
        if (m.r > lastR) lastR = m.r;

        sources.forEach((src) => {
          const w = (Number(customWeights[src]) || 0) / totalW;
          const e = pred[src][m.id];
          add(e.v3, m.h, m.r, 3, "c3", w);
          add(e.v2, m.h, m.r, 2, "c2", w);
          add(e.v1, m.h, m.r, 1, "c1", w);
        });
        return;
      }

      const activeUsers = CONFIG.USERS.filter((u) => {
        const e = pred?.[u]?.[m.id];
        return e && e.ok && e.v3 && e.v2 && e.v1;
      });
      const aflEntry = pred?.[CONFIG.AFL]?.[m.id];
      const hasAfl = Boolean(
        aflEntry && aflEntry.ok && aflEntry.v3 && aflEntry.v2 && aflEntry.v1
      );

      if (!activeUsers.length && !hasAfl) return;
      scoredGames += 1;
      activeUsers.forEach((u) => activeUsersSet.add(u));
      if (m.r > lastR) lastR = m.r;

      const userWeight = activeUsers.length
        ? hasAfl
          ? (1 - CONFIG.AFL_WEIGHT) / activeUsers.length
          : 1 / activeUsers.length
        : 0;
      const aflWeight = hasAfl
        ? activeUsers.length
          ? CONFIG.AFL_WEIGHT
          : 1
        : 0;

      activeUsers.forEach((u) => {
        const e = pred[u][m.id];
        add(e.v3, m.h, m.r, 3, "c3", userWeight);
        add(e.v2, m.h, m.r, 2, "c2", userWeight);
        add(e.v1, m.h, m.r, 1, "c1", userWeight);
      });
      if (hasAfl) {
        add(aflEntry.v3, m.h, m.r, 3, "c3", aflWeight);
        add(aflEntry.v2, m.h, m.r, 2, "c2", aflWeight);
        add(aflEntry.v1, m.h, m.r, 1, "c1", aflWeight);
      }
    } else {
      const e = pred?.[view]?.[m.id];
      if (!e || !e.ok || !e.v3 || !e.v2 || !e.v1) return;
      scoredGames += 1;
      if (m.r > lastR) lastR = m.r;
      add(e.v3, m.h, m.r, 3, "c3", 1);
      add(e.v2, m.h, m.r, 2, "c2", 1);
      add(e.v1, m.h, m.r, 1, "c1", 1);
    }
  });

  const list = Object.values(map).sort(
    (a, b) =>
      b.tot - a.tot || b.c3 - a.c3 || b.c2 - a.c2 || a.p.localeCompare(b.p)
  );

  return { list, lastR, scoredGames, activeUsers: activeUsersSet.size };
}

export function matchConfirmationSummary(pred, matchId) {
  const usersOk = CONFIG.USERS.filter((u) => pred?.[u]?.[matchId]?.ok).length;
  const aflOk = Boolean(pred?.[CONFIG.AFL]?.[matchId]?.ok);
  return `${usersOk}/${CONFIG.USERS.length} mates${aflOk ? " + AFL" : ""}`;
}

export function buildLeaderboardCsv(list, view) {
  const dec = view === "Consensus";
  const headers = [
    "Rank",
    "Player",
    "Club",
    "Total",
    "3s",
    "2s",
    "1s",
    ...ROUNDS.map((r) => `R${r}`),
  ];
  const rows = [headers.join(",")];
  list.forEach((p, idx) => {
    const cols = [
      idx + 1,
      `"${p.p.replace(/"/g, '""')}"`,
      p.c,
      formatVotes(p.tot, dec),
      formatCount(p.c3, dec),
      formatCount(p.c2, dec),
      formatCount(p.c1, dec),
      ...ROUNDS.map((r) => (p.rnd[r] ? formatVotes(p.rnd[r], dec) : "")),
    ];
    rows.push(cols.join(","));
  });
  return rows.join("\n");
}

function hashInt(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const DEMO_STAR_PRIORITY = {
  ADE: ["Jordan Dawson", "Izak Rankine", "Rory Laird", "Ben Keays", "Jake Soligo"],
  BRL: ["Will Ashcroft", "Hugh McCluggage", "Josh Dunkley", "Cam Rayner", "Dayne Zorko"],
  CAR: ["Patrick Cripps", "Sam Walsh", "George Hewett", "Harry McKay", "Adam Cerra"],
  COL: ["Nick Daicos", "Lachie Neale", "Josh Daicos", "Jordan de Goey", "Darcy Cameron"],
  ESS: ["Darcy Parish", "Sam Durham", "Nic Martin", "Jye Caldwell", "Kyle Langford"],
  FRE: ["Caleb Serong", "Andrew Brayshaw", "Hayden Young", "Shai Bolton", "Luke Jackson"],
  GCS: ["Matt Rowell", "Noah Anderson", "Christian Petracca", "Touk Miller", "Jarrod Witts"],
  GEE: ["Max Holmes", "Bailey Smith", "Jeremy Cameron", "Patrick Dangerfield", "Tom Stewart"],
  GWS: ["Tom Green", "Clayton Oliver", "Finn Callaghan", "Josh Kelly", "Brent Daniels"],
  HAW: ["Zach Merrett", "Will Day", "Jai Newcombe", "James Sicily", "Dylan Moore"],
  MEL: ["Max Gawn", "Jack Steele", "Kysaiah Pickett", "Christian Salem", "Bayley Fritsch"],
  NTH: ["Harry Sheezel", "Luke Davies-Uniacke", "Tristan Xerri", "George Wardlaw", "Nick Larkey"],
  PTA: ["Connor Rozee", "Jason Horne-Francis", "Ollie Wines", "Miles Bergman", "Mitch Georgiades"],
  RIC: ["Tim Taranto", "Jacob Hopper", "Dion Prestia", "Toby Nankervis", "Nick Vlastuin"],
  STK: ["Nasiah Wanganeen-Milera", "Jack Sinclair", "Jack Macrae", "Sam Flanders", "Tom De Koning"],
  SYD: ["Isaac Heeney", "Errol Gulden", "Chad Warner", "Brodie Grundy", "Charlie Curnow"],
  WBD: ["Marcus Bontempelli", "Zak Butters", "Ed Richards", "Tom Liberatore", "Tim English"],
  WCE: ["Harley Reid", "Elliot Yeo", "Tim Kelly", "Jack Viney", "Liam Baker"],
};

function getDemoPool(club) {
  const roster = PLAYERS_BY_TEAM[club] || [];
  const stars = (DEMO_STAR_PRIORITY[club] || []).filter((p) =>
    roster.includes(p)
  );
  return stars.length >= 3 ? stars : roster.slice(0, 5);
}

function buildMatchCandidateOrder(match) {
  const hPool = getDemoPool(match.h);
  const aPool = getDemoPool(match.a);
  const seed = hashInt(`${match.id}-${match.r}`);
  const homeWins = seed % 100 < 56;
  const winPool = homeWins ? hPool : aPool;
  const losePool = homeWins ? aPool : hPool;

  // Rotate which star dominates so votes spread realistically across 24 rounds
  const rot = (seed >>> 4) % 3;
  const ordered = [
    winPool[rot % winPool.length],
    winPool[(rot + 1) % winPool.length],
    losePool[rot % losePool.length],
    winPool[(rot + 2) % winPool.length],
    losePool[(rot + 1) % losePool.length],
    losePool[(rot + 2) % losePool.length],
    winPool[(rot + 3) % winPool.length],
    losePool[(rot + 3) % losePool.length],
  ].filter(Boolean);

  return [...new Set(ordered)];
}

function pickThreeFromOrder(order, offset3, offset2, offset1) {
  const n = order.length;
  const v3 = order[offset3 % n];
  let v2 = order[offset2 % n];
  if (v2 === v3) v2 = order.find((p) => p !== v3) || order[1];
  let v1 = order[offset1 % n];
  if (v1 === v3 || v1 === v2) {
    v1 = order.find((p) => p !== v3 && p !== v2) || order[2];
  }
  return { v3, v2, v1, ok: true };
}

export function buildDemoPredictions(maxRound = 5) {
  const pred = createEmptyPredictions();
  const predictors = [...CONFIG.USERS, CONFIG.AFL];

  // Give each mate a distinct realistic tipping style (safe vs bold + slight club lean)
  const riskChance = {
    Gunners: 18, // Consensus Anchor (safe)
    Rags: 42, // Bold Caller
    Niko: 28, // Balanced
    Jarrod: 58, // Contrarian
    AFL: 22,
  };
  const favouriteClub = {
    Gunners: "COL",
    Rags: "SYD",
    Niko: "CAR",
    Jarrod: "WBD",
    AFL: "",
  };

  FIXTURES.filter((m) => m.r <= maxRound).forEach((m) => {
    const baseOrder = buildMatchCandidateOrder(m);
    const matchSeed = hashInt(`lock-${m.id}`);
    const isUnanimousLock = matchSeed % 5 === 0; // ~20% unanimous games

    predictors.forEach((pr, pi) => {
      if (isUnanimousLock) {
        const alt = hashInt(`${m.id}-${pr}`) % 3 === 0 ? 3 : 2;
        pred[pr][m.id] = pickThreeFromOrder(baseOrder, 0, 1, alt);
        return;
      }

      const h = hashInt(`${m.id}-${pr}-${pi}`);
      const order = [...baseOrder];

      // Subtle club bias for each mate so Tipster Profiles show fun club leanings
      const fav = favouriteClub[pr];
      if (fav && (m.h === fav || m.a === fav) && h % 3 === 0) {
        const favStar = getDemoPool(fav)[0];
        if (favStar && order.includes(favStar)) {
          const idx = order.indexOf(favStar);
          order.splice(idx, 1);
          order.unshift(favStar);
        }
      }

      const isContrarian = h % 100 < (riskChance[pr] ?? 30);
      if (!isContrarian) {
        pred[pr][m.id] = pickThreeFromOrder(
          order,
          0,
          1 + ((h >>> 3) % 2),
          2 + ((h >>> 5) % 3)
        );
      } else {
        const o3 = 1 + ((h >>> 2) % 3);
        const o2 = (o3 + 1 + ((h >>> 4) % 2)) % order.length;
        const o1 = (o2 + 1 + ((h >>> 6) % 3)) % order.length;
        pred[pr][m.id] = pickThreeFromOrder(order, o3, o2, o1);
      }
    });
  });

  return pred;
}

export function buildDemoOfficialVotes(maxRound = 24) {
  const official = {};
  FIXTURES.filter((m) => m.r <= maxRound).forEach((m) => {
    const baseOrder = buildMatchCandidateOrder(m);
    const h = hashInt(`umpire-${m.id}`);
    const upset = h % 100 < 28;
    const o3 = upset ? 1 + (h % 2) : 0;
    const o2 = upset ? 0 : 1 + ((h >>> 3) % 2);
    const o1 = 2 + ((h >>> 5) % 3);
    official[m.id] = pickThreeFromOrder(baseOrder, o3, o2, o1);
  });
  return official;
}
