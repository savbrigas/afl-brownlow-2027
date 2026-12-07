import { clubName } from "../data/config";
import { formatVotes } from "./consensus";
import { calcProjectedPace } from "./insights";

export const LEG_TYPES = {
  CLUB_TOP: "club_top",
  H2H: "h2h",
  OVER_UNDER: "over_under",
};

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
  if (type === LEG_TYPES.CLUB_TOP) return "Club Leader";
  if (type === LEG_TYPES.H2H) return "Head to Head";
  if (type === LEG_TYPES.OVER_UNDER) return "Over / Under";
  return "Leg";
}

export function describeLeg(leg) {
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
 * Evaluate a single Bet Builder leg against current standings (Consensus or a specific predictor).
 * Returns { state: 'win' | 'tied' | 'lose' | 'pending', badge: string, detail: string }
 */
export function evaluateLeg(leg, standings, dec = true) {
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
export function evaluateMulti(multi, standings, dec = true) {
  const legs = multi.legs || [];
  const evals = legs.map((leg) => ({
    leg,
    eval: evaluateLeg(leg, standings, dec),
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
export function buildMultiShareText(multi, standings, dec = true) {
  const ev = evaluateMulti(multi, standings, dec);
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
