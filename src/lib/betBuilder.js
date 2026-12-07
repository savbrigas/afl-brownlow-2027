import { CONFIG, clubName } from "../data/config";
import { formatVotes } from "./consensus";
import { calcProjectedPace } from "./insights";
import { calcLegModelOdds, probToFairOdds } from "./oddsModel";

export const LEG_TYPES = {
  WINNER: "winner",
  TOP_2: "top_2",
  TOP_3: "top_3",
  TOP_5: "top_5",
  TOP_10: "top_10",
  CLUB_TOP: "club_top",
  H2H: "h2h",
  OVER_UNDER: "over_under",
};

export const FINISH_MARKETS = [
  { type: LEG_TYPES.WINNER, label: "Winner", short: "Winner", cutoff: 1 },
  { type: LEG_TYPES.TOP_2, label: "Top 2 Finish", short: "Top 2", cutoff: 2 },
  { type: LEG_TYPES.TOP_3, label: "Top 3 Finish", short: "Top 3", cutoff: 3 },
  { type: LEG_TYPES.TOP_5, label: "Top 5 Finish", short: "Top 5", cutoff: 5 },
  { type: LEG_TYPES.TOP_10, label: "Top 10 Finish", short: "Top 10", cutoff: 10 },
];

export function getFinishCutoff(type) {
  return FINISH_MARKETS.find((m) => m.type === type)?.cutoff || 0;
}

export function makeLegId() {
  return `leg_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

export function makeMultiId() {
  return `multi_${Date.now().toString(36)}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}

export function parseOdds(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 1) return null;
  return Math.round(n * 100) / 100;
}

export function calcMultiOdds(legs = []) {
  if (!legs.length) return 0;
  const prod = legs.reduce((acc, leg) => {
    const o = Number(leg.odds);
    return acc * (Number.isFinite(o) && o > 1 ? o : 1);
  }, 1);
  return Math.round(prod * 100) / 100;
}

export function formatOdds(odds) {
  const n = Number(odds);
  if (!Number.isFinite(n) || n <= 0) return "$0.00";
  return `$${n.toFixed(2)}`;
}

export function formatMoney(amount) {
  const n = Number(amount);
  if (!Number.isFinite(n)) return "$0.00";
  return `$${n.toFixed(2)}`;
}

export function legTypeLabel(type) {
  if (type === LEG_TYPES.WINNER) return "Winner";
  if (type === LEG_TYPES.TOP_2) return "Top 2";
  if (type === LEG_TYPES.TOP_3) return "Top 3";
  if (type === LEG_TYPES.TOP_5) return "Top 5";
  if (type === LEG_TYPES.TOP_10) return "Top 10";
  if (type === LEG_TYPES.CLUB_TOP) return "Club Leader";
  if (type === LEG_TYPES.H2H) return "Head to Head";
  if (type === LEG_TYPES.OVER_UNDER) return "Over / Under";
  return "Leg";
}

export function describeLeg(leg) {
  if (leg.type === LEG_TYPES.WINNER) {
    return `${leg.player} — Brownlow Winner`;
  }
  if (getFinishCutoff(leg.type) > 1) {
    const cutoff = getFinishCutoff(leg.type);
    return `${leg.player} — Top ${cutoff} Finish`;
  }
  if (leg.type === LEG_TYPES.CLUB_TOP) {
    return `${leg.player} — ${clubName(leg.club)} Most Votes`;
  }
  if (leg.type === LEG_TYPES.H2H) {
    const winner = leg.pick === "B" ? leg.playerB : leg.playerA;
    const loser = leg.pick === "B" ? leg.playerA : leg.playerB;
    return `${winner} to beat ${loser}`;
  }
  if (leg.type === LEG_TYPES.OVER_UNDER) {
    const dir = leg.direction === "under" ? "Under" : "Over";
    return `${leg.player} ${dir} ${leg.line} Votes`;
  }
  return "Custom Leg";
}

/**
 * Evaluate a single Bet Builder leg against current standings (Consensus, a mate, or Official).
 * Returns { state: 'win' | 'tied' | 'lose' | 'pending', badge: string, detail: string }
 */
export function evaluateLeg(leg, standings, dec = true, ineligible = {}) {
  const list = standings?.list || [];
  const lastR = standings?.lastR || 0;

  if (!list.length || !lastR) {
    return {
      state: "pending",
      badge: "Awaiting Votes",
      detail: "No confirmed rounds yet",
    };
  }

  const byPlayer = {};
  list.forEach((rec, idx) => {
    byPlayer[rec.p] = { ...rec, rank: idx + 1 };
  });

  // Medal / Finish markets (Winner, Top 2, Top 3, Top 5, Top 10) — eligible players only
  const cutoff = getFinishCutoff(leg.type);
  if (cutoff > 0) {
    if (ineligible?.[leg.player]) {
      return {
        state: "lose",
        badge: "Ineligible",
        detail: `${leg.player} is suspended / ineligible for Brownlow finish markets`,
      };
    }

    const eligibleList = list.filter((r) => !ineligible?.[r.p]);
    const idx = eligibleList.findIndex((r) => r.p === leg.player);
    const rank = idx >= 0 ? idx + 1 : null;
    const targetTot = idx >= 0 ? eligibleList[idx].tot : 0;
    const bubbleRec = eligibleList[cutoff - 1];
    const nextOutside = eligibleList[cutoff];

    if (rank && rank <= cutoff) {
      if (nextOutside && Math.abs(targetTot - nextOutside.tot) < 0.05) {
        return {
          state: "tied",
          badge: `Tied #${rank}`,
          detail: `${formatVotes(targetTot, dec)}v · Level with #${cutoff + 1} ${nextOutside.p}`,
        };
      }
      const buffer = nextOutside ? targetTot - nextOutside.tot : targetTot;
      return {
        state: "win",
        badge: `#${rank} (+${formatVotes(buffer, dec)}v)`,
        detail: nextOutside
          ? `${formatVotes(targetTot, dec)}v · +${formatVotes(buffer, dec)}v clear of #${cutoff + 1} ${nextOutside.p}`
          : `${formatVotes(targetTot, dec)}v · Inside Top ${cutoff}`,
      };
    }

    const gap = bubbleRec ? bubbleRec.tot - targetTot : 0;
    return {
      state: "lose",
      badge: rank ? `#${rank} (-${formatVotes(gap, dec)}v)` : `Unpolled`,
      detail: bubbleRec
        ? `${formatVotes(targetTot, dec)}v · ${formatVotes(gap, dec)}v behind #${cutoff} ${bubbleRec.p}`
        : `No votes recorded yet`,
    };
  }

  if (leg.type === LEG_TYPES.CLUB_TOP) {
    const clubList = list.filter((r) => r.c === leg.club);
    if (!clubList.length) {
      return {
        state: "pending",
        badge: "No Club Votes",
        detail: `No ${clubName(leg.club)} players polled yet`,
      };
    }
    const target = byPlayer[leg.player];
    const targetTot = target ? target.tot : 0;
    const top = clubList[0];
    const second = clubList[1];

    if (top.p === leg.player) {
      if (second && Math.abs(top.tot - second.tot) < 0.05) {
        return {
          state: "tied",
          badge: "Tied #1",
          detail: `${formatVotes(targetTot, dec)}v · Tied with ${second.p}`,
        };
      }
      const margin = second ? top.tot - second.tot : top.tot;
      return {
        state: "win",
        badge: `#1 (+${formatVotes(margin, dec)}v)`,
        detail: second
          ? `${formatVotes(targetTot, dec)}v · Ahead of ${second.p} (${formatVotes(second.tot, dec)}v)`
          : `${formatVotes(targetTot, dec)}v · Sole club leader`,
      };
    }

    const clubRank = clubList.findIndex((r) => r.p === leg.player) + 1;
    const gap = top.tot - targetTot;
    if (Math.abs(gap) < 0.05) {
      return {
        state: "tied",
        badge: "Tied #1",
        detail: `${formatVotes(targetTot, dec)}v · Level with ${top.p}`,
      };
    }
    return {
      state: "lose",
      badge: clubRank ? `#${clubRank} (-${formatVotes(gap, dec)}v)` : `-${formatVotes(gap, dec)}v`,
      detail: `${formatVotes(targetTot, dec)}v · Behind ${top.p} (${formatVotes(top.tot, dec)}v)`,
    };
  }

  if (leg.type === LEG_TYPES.H2H) {
    const pickPlayer = leg.pick === "B" ? leg.playerB : leg.playerA;
    const oppPlayer = leg.pick === "B" ? leg.playerA : leg.playerB;
    const pickTot = byPlayer[pickPlayer]?.tot || 0;
    const oppTot = byPlayer[oppPlayer]?.tot || 0;
    const diff = pickTot - oppTot;

    if (Math.abs(diff) < 0.05) {
      return {
        state: "tied",
        badge: "Tied",
        detail: `${formatVotes(pickTot, dec)}v vs ${formatVotes(oppTot, dec)}v`,
      };
    }
    if (diff > 0) {
      return {
        state: "win",
        badge: `Leading +${formatVotes(diff, dec)}v`,
        detail: `${pickPlayer} ${formatVotes(pickTot, dec)}v vs ${oppPlayer} ${formatVotes(oppTot, dec)}v`,
      };
    }
    return {
      state: "lose",
      badge: `Trailing ${formatVotes(diff, dec)}v`,
      detail: `${pickPlayer} ${formatVotes(pickTot, dec)}v vs ${oppPlayer} ${formatVotes(oppTot, dec)}v`,
    };
  }

  if (leg.type === LEG_TYPES.OVER_UNDER) {
    const line = Number(leg.line);
    const cur = byPlayer[leg.player]?.tot || 0;
    const pace = calcProjectedPace(cur, lastR);
    const isOver = leg.direction !== "under";

    if (isOver) {
      if (cur > line) {
        return {
          state: "win",
          badge: "Cleared!",
          detail: `${formatVotes(cur, dec)}v already over ${line} (Pace ${formatVotes(pace, true)})`,
        };
      }
      if (pace > line) {
        return {
          state: "win",
          badge: `On Pace (${formatVotes(pace, true)})`,
          detail: `${formatVotes(cur, dec)}v through R${lastR} · Need ${formatVotes(line - cur, true)} more`,
        };
      }
      if (Math.abs(pace - line) < 0.25) {
        return {
          state: "tied",
          badge: `Right on Line`,
          detail: `${formatVotes(cur, dec)}v through R${lastR} · Pace ${formatVotes(pace, true)} vs ${line}`,
        };
      }
      return {
        state: "lose",
        badge: `Off Pace (${formatVotes(pace, true)})`,
        detail: `${formatVotes(cur, dec)}v through R${lastR} · Need ${formatVotes(line - cur, true)} more`,
      };
    }

    // Under
    if (cur > line) {
      return {
        state: "lose",
        badge: "Busted",
        detail: `${formatVotes(cur, dec)}v already passed ${line}`,
      };
    }
    if (pace < line) {
      return {
        state: "win",
        badge: `On Pace (${formatVotes(pace, true)})`,
        detail: `${formatVotes(cur, dec)}v through R${lastR} · Buffer ${formatVotes(line - cur, true)}v`,
      };
    }
    if (Math.abs(pace - line) < 0.25) {
      return {
        state: "tied",
        badge: "Right on Line",
        detail: `${formatVotes(cur, dec)}v through R${lastR} · Pace ${formatVotes(pace, true)} vs ${line}`,
      };
    }
    return {
      state: "lose",
      badge: `Over Pace (${formatVotes(pace, true)})`,
      detail: `${formatVotes(cur, dec)}v through R${lastR} · Pace ${formatVotes(pace, true)} vs ${line}`,
    };
  }

  return { state: "pending", badge: "Pending", detail: "" };
}

/**
 * Summarize overall health of a multi across all its legs.
 */
export function evaluateMulti(multi, standings, dec = true, ineligible = {}) {
  const legs = multi.legs || [];
  const evals = legs.map((leg) => ({
    leg,
    eval: evaluateLeg(leg, standings, dec, ineligible),
  }));
  const wins = evals.filter((x) => x.eval.state === "win").length;
  const tied = evals.filter((x) => x.eval.state === "tied").length;
  const loses = evals.filter((x) => x.eval.state === "lose").length;

  let summary = { label: `${wins}/${legs.length} On Track`, tone: "neutral" };
  if (legs.length > 0) {
    if (wins === legs.length) {
      summary = { label: `All ${legs.length}/${legs.length} On Track`, tone: "ok" };
    } else if (loses === 0 && wins + tied === legs.length) {
      summary = { label: `${wins} Leading · ${tied} Tied`, tone: "info" };
    } else if (loses > 0) {
      summary = { label: `${wins}/${legs.length} On Track`, tone: "warn" };
    }
  }

  const combinedOdds = calcMultiOdds(legs);
  const stake = Number(multi.stake) || 0;
  const payout = Math.round(combinedOdds * stake * 100) / 100;

  return { evals, wins, tied, loses, summary, combinedOdds, stake, payout };
}

/**
 * Format a Sportsbet multi slip for WhatsApp / iMessage sharing.
 */
export function buildMultiShareText(multi, standings, dec = true, ineligible = {}) {
  const ev = evaluateMulti(multi, standings, dec, ineligible);
  const lines = [
    `🎟️ ${multi.name || "2027 Brownlow Multi"} (${multi.bookmaker || "Sportsbet"})`,
    `Built by ${multi.created_by || "Mate"} · ${ev.evals.length} Legs @ ${formatOdds(ev.combinedOdds)}`,
    ev.stake > 0
      ? `Stake: ${formatMoney(ev.stake)} → Est. Return: ${formatMoney(ev.payout)}`
      : "",
    "",
  ].filter((x, idx) => idx !== 2 || x !== "");

  ev.evals.forEach(({ leg, eval: legEval }, idx) => {
    const icon =
      legEval.state === "win"
        ? "✅"
        : legEval.state === "lose"
        ? "❌"
        : legEval.state === "tied"
        ? "➖"
        : "•";
    lines.push(
      `${idx + 1}. ${icon} ${describeLeg(leg)} (${formatOdds(leg.odds)}) — ${legEval.badge}`
    );
  });

  if (multi.notes) {
    lines.push("", `📝 ${multi.notes}`);
  }

  return lines.join("\n");
}

/**
 * Quick Multi Generator:
 * Builds a tailored multi of `legCount` legs for risk level ("safe" | "medium" | "risky")
 * and market filter ("mix" | "h2h" | "club_top" | "over_under" | "top_5_10" | "medal_top3").
 */
export function generateQuickMulti({
  model,
  risk = "medium",
  legCount = 4,
  marketFilter = "mix",
  rollIndex = 0,
}) {
  if (!model?.ready || !model.ranked?.length) return [];

  const probBand =
    risk === "safe"
      ? { min: 0.62, max: 0.94, target: 0.78 }
      : risk === "risky"
      ? { min: 0.14, max: 0.45, target: 0.28 }
      : { min: 0.42, max: 0.68, target: 0.55 };

  const candidates = [];

  const allow = (group) => marketFilter === "mix" || marketFilter === group;

  // 1. Club Top Vote Getter candidates
  if (allow("club_top")) {
    Object.keys(CONFIG.CLUBS).forEach((club) => {
      const clubPlayers = model.byClub[club] || [];
      clubPlayers.slice(0, 2).forEach((rec) => {
        const prob = rec.probs.club_top || 0;
        if (prob >= 0.12) {
          candidates.push({
            group: "club_top",
            key: `club:${club}`,
            playerKey: rec.p,
            prob,
            leg: {
              type: LEG_TYPES.CLUB_TOP,
              club,
              player: rec.p,
              odds: probToFairOdds(prob),
            },
          });
        }
      });
    });
  }

  // 2. Head-to-Head candidates (pair top 24 players across distinct clubs)
  if (allow("h2h")) {
    const pool = model.ranked.slice(0, 22);
    for (let i = 0; i < pool.length; i += 1) {
      for (let j = i + 1; j < Math.min(pool.length, i + 7); j += 1) {
        const a = pool[i];
        const b = pool[j];
        if (a.c === b.c) continue;
        // Generate both favourite and underdog options
        ["A", "B"].forEach((pick) => {
          const leg = {
            type: LEG_TYPES.H2H,
            clubA: a.c,
            playerA: a.p,
            clubB: b.c,
            playerB: b.p,
            pick,
          };
          const mOdds = calcLegModelOdds(leg, model);
          if (mOdds && mOdds.prob >= 0.16 && mOdds.prob <= 0.9) {
            candidates.push({
              group: "h2h",
              key: `h2h:${[a.p, b.p].sort().join("|")}`,
              playerKey: pick === "A" ? a.p : b.p,
              oppKey: pick === "A" ? b.p : a.p,
              prob: mOdds.prob,
              leg: { ...leg, odds: mOdds.fairOdds },
            });
          }
        });
      }
    }
  }

  // 3. Over / Under candidates
  if (allow("over_under")) {
    model.ranked.slice(0, 24).forEach((rec) => {
      const baseLine = Math.max(5.5, Math.floor(rec.pace) + 0.5);
      const offsets =
        risk === "safe"
          ? [
              { dir: "over", line: Math.max(4.5, baseLine - 3) },
              { dir: "under", line: baseLine + 3 },
            ]
          : risk === "risky"
          ? [
              { dir: "over", line: baseLine + 3 },
              { dir: "under", line: Math.max(4.5, baseLine - 2) },
            ]
          : [
              { dir: "over", line: Math.max(4.5, baseLine - 1) },
              { dir: "under", line: baseLine + 1 },
            ];

      offsets.forEach((opt) => {
        const leg = {
          type: LEG_TYPES.OVER_UNDER,
          club: rec.c,
          player: rec.p,
          direction: opt.dir,
          line: opt.line,
        };
        const mOdds = calcLegModelOdds(leg, model);
        if (mOdds && mOdds.prob >= 0.14 && mOdds.prob <= 0.92) {
          candidates.push({
            group: "over_under",
            key: `ou:${rec.p}`,
            playerKey: rec.p,
            prob: mOdds.prob,
            leg: { ...leg, odds: mOdds.fairOdds },
          });
        }
      });
    });
  }

  // 4. Top 5 / Top 10 Finish candidates (eligible players only)
  if (allow("top_5_10")) {
    model.ranked
      .filter((r) => !r.ineligible)
      .slice(0, 20)
      .forEach((rec) => {
        [LEG_TYPES.TOP_5, LEG_TYPES.TOP_10].forEach((type) => {
          const prob = rec.probs[type] || 0;
          if (prob >= 0.14) {
            candidates.push({
              group: "top_5_10",
              key: `fin:${rec.p}`,
              playerKey: rec.p,
              prob,
              leg: {
                type,
                club: rec.c,
                player: rec.p,
                odds: probToFairOdds(prob),
              },
            });
          }
        });
      });
  }

  // 5. Winner / Top 2 / Top 3 Finish candidates (eligible players only)
  if (allow("medal_top3")) {
    model.ranked
      .filter((r) => !r.ineligible)
      .slice(0, 12)
      .forEach((rec) => {
        [LEG_TYPES.WINNER, LEG_TYPES.TOP_2, LEG_TYPES.TOP_3].forEach((type) => {
          const prob = rec.probs[type] || 0;
          if (prob >= 0.08) {
            candidates.push({
              group: "medal_top3",
              key: `fin:${rec.p}`,
              playerKey: rec.p,
              prob,
              leg: {
                type,
                club: rec.c,
                player: rec.p,
                odds: probToFairOdds(prob),
              },
            });
          }
        });
      });
  }

  if (!candidates.length) return [];

  // Prefer candidates inside the requested risk probability band, ranked by closeness to target
  const inBand = candidates.filter(
    (c) => c.prob >= probBand.min && c.prob <= probBand.max
  );
  const working = inBand.length >= legCount ? inBand : candidates;

  const sorted = [...working].sort((a, b) => {
    const da = Math.abs(a.prob - probBand.target);
    const db = Math.abs(b.prob - probBand.target);
    if (Math.abs(da - db) > 0.015) return da - db;
    return a.playerKey.localeCompare(b.playerKey);
  });

  // Deterministic offset for Re-Roll button so users can cycle combos smoothly
  const shift = sorted.length > 1 ? (rollIndex * 3) % Math.min(sorted.length, 15) : 0;
  const rotated = [...sorted.slice(shift), ...sorted.slice(0, shift)];

  const picked = [];
  const usedKeys = new Set();
  const usedPlayers = new Set();
  const groupCounts = {};

  const tryPick = (respectMixBalance) => {
    for (const c of rotated) {
      if (picked.length >= legCount) break;
      if (usedKeys.has(c.key)) continue;
      if (usedPlayers.has(c.playerKey)) continue;
      if (c.oppKey && usedPlayers.has(c.oppKey)) continue;
      if (
        respectMixBalance &&
        marketFilter === "mix" &&
        (groupCounts[c.group] || 0) >= Math.max(1, Math.ceil(legCount / 3))
      ) {
        continue;
      }

      picked.push({ ...c.leg, id: makeLegId() });
      usedKeys.add(c.key);
      usedPlayers.add(c.playerKey);
      if (c.oppKey) usedPlayers.add(c.oppKey);
      groupCounts[c.group] = (groupCounts[c.group] || 0) + 1;
    }
  };

  tryPick(true);
  if (picked.length < legCount) tryPick(false);

  return picked;
}

/**
 * Pure +EV Value Multi Generator:
 * Builds a multi strictly from legs where entered Sportsbet odds beat our Model Fair Odds.
 */
export function generateValueMulti({
  model,
  bookPrices = {},
  legCount = 4,
  minEdgePct = 5,
}) {
  if (!model?.ready) return [];

  const candidates = [];
  Object.entries(bookPrices).forEach(([key, raw]) => {
    const bookOdds = parseOdds(raw);
    if (!bookOdds) return;
    const [mkt, ...rest] = key.split(":");
    const player = rest.join(":");
    const rec = model.players[player];
    if (!rec) return;
    const fairOdds = rec.fairOdds[mkt];
    if (!fairOdds) return;
    const edgePct = Math.round(((bookOdds / fairOdds) - 1) * 1000) / 10;
    if (edgePct >= minEdgePct) {
      candidates.push({
        mkt,
        rec,
        bookOdds,
        fairOdds,
        edgePct,
        key: mkt === LEG_TYPES.CLUB_TOP ? `club:${rec.c}` : `fin:${rec.p}`,
      });
    }
  });

  candidates.sort((a, b) => b.edgePct - a.edgePct);

  const picked = [];
  const usedKeys = new Set();
  const usedPlayers = new Set();

  for (const c of candidates) {
    if (picked.length >= legCount) break;
    if (usedKeys.has(c.key) || usedPlayers.has(c.rec.p)) continue;
    picked.push({
      id: makeLegId(),
      type: c.mkt,
      club: c.rec.c,
      player: c.rec.p,
      odds: c.bookOdds,
    });
    usedKeys.add(c.key);
    usedPlayers.add(c.rec.p);
  }

  return picked;
}
