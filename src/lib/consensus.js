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
 * 90% split equally across active human predictors (Gunners, Rags, Niko, Jarrod)
 * + 10% AFL.com.au control votes.
 */
export function calcStandings(pred, view = "Consensus", minR = 1, maxR = 24) {
  const map = {};
  let lastR = 0;
  let scoredGames = 0;
  const activeUsersSet = new Set();

  const add = (player, fallbackClub, round, pts, tier, weight) => {
    if (!player) return;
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

export function buildDemoPredictions(maxRound = 5) {
  const starPriority = {
    ADE: ["Jordan Dawson", "Izak Rankine", "Rory Laird", "Ben Keays", "Jake Soligo"],
    BRL: ["Will Ashcroft", "Hugh McCluggage", "Josh Dunkley", "Cam Rayner", "Dayne Zorko"],
    CAR: ["Patrick Cripps", "Sam Walsh", "George Hewett", "Harry McKay", "Lachie Whitfield"],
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

  const pickPool = (club) => {
    const roster = PLAYERS_BY_TEAM[club] || [];
    const stars = (starPriority[club] || []).filter((p) => roster.includes(p));
    return stars.length >= 3 ? stars : roster.slice(0, 5);
  };

  const pred = createEmptyPredictions();
  const predictors = [...CONFIG.USERS, CONFIG.AFL];

  FIXTURES.filter((m) => m.r <= maxRound).forEach((m, gi) => {
    const hPool = pickPool(m.h);
    const aPool = pickPool(m.a);
    const combined = [
      hPool[0],
      aPool[0],
      hPool[1],
      aPool[1],
      hPool[2],
      aPool[2],
    ].filter(Boolean);

    predictors.forEach((pr, pi) => {
      const shift = (gi + pi) % 3 === 0 ? 0 : pi % 2;
      const v3 = combined[shift % combined.length];
      const v2 = combined[(shift + 1 + (pi % 2)) % combined.length];
      let v1 = combined[(shift + 2 + ((gi + pi) % 2)) % combined.length];
      if (v1 === v3 || v1 === v2) {
        v1 = combined.find((p) => p !== v3 && p !== v2) || combined[3];
      }
      pred[pr][m.id] = { v3, v2, v1, ok: true };
    });
  });

  return pred;
}
