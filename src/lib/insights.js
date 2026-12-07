import { CONFIG, clubName } from "../data/config";
import { FIXTURES, ROUNDS } from "../data/fixtures";
import { PLAYER_TO_CLUB } from "../data/players";
import { calcStandings, formatVotes } from "./consensus";

const TOTAL_ROUNDS = ROUNDS.length || 24;

/**
 * Project a player's 24-round vote total based on votes polled through `lastR`.
 */
export function calcProjectedPace(tot, lastR) {
  if (!tot || !lastR) return 0;
  return (tot / Math.max(1, lastR)) * TOTAL_ROUNDS;
}

/**
 * Compute leaderboard rank movement between `lastR - 1` and `lastR`.
 * Returns a map keyed by player name:
 * { rank, prevRank, delta, isNewTop10, roundGain }
 */
export function calcMovementMap(
  pred,
  view = "Consensus",
  lastR = 0,
  customWeights = null
) {
  const current = calcStandings(
    pred,
    view,
    1,
    lastR || TOTAL_ROUNDS,
    customWeights
  );
  const effectiveLastR = lastR || current.lastR;
  const result = {};

  if (!effectiveLastR || !current.list.length) return result;

  const prev =
    effectiveLastR > 1
      ? calcStandings(pred, view, 1, effectiveLastR - 1, customWeights)
      : { list: [] };

  const prevRankByPlayer = {};
  prev.list.forEach((rec, idx) => {
    prevRankByPlayer[rec.p] = idx + 1;
  });

  const hasPrevData = prev.list.length > 0;

  current.list.forEach((rec, idx) => {
    const rank = idx + 1;
    const prevRank = hasPrevData ? prevRankByPlayer[rec.p] || null : null;
    const delta = hasPrevData
      ? prevRank
        ? prevRank - rank
        : Math.max(1, prev.list.length + 1 - rank)
      : 0;
    const isNewTop10 =
      hasPrevData && rank <= 10 && (!prevRank || prevRank > 10);

    result[rec.p] = {
      rank,
      prevRank,
      delta,
      isNewTop10,
      isNewEntry: hasPrevData && !prevRank,
      roundGain: rec.rnd?.[effectiveLastR] || 0,
    };
  });

  return result;
}

/**
 * Analyze a single match's confirmed votes across all mates + AFL.com.au.
 */
export function getMatchReveal(pred, matchId, viewerMode) {
  const sources = [...CONFIG.USERS, CONFIG.AFL];
  const entries = sources.map((src) => {
    const e = pred?.[src]?.[matchId];
    const ok = Boolean(e && e.ok && e.v3 && e.v2 && e.v1);
    return {
      source: src,
      label: src === CONFIG.AFL ? "AFL.com.au" : src,
      isViewer: src === viewerMode,
      ok,
      v3: ok ? e.v3 : "",
      v2: ok ? e.v2 : "",
      v1: ok ? e.v1 : "",
      note: ok ? (e.note || "").trim() : "",
    };
  });

  const mateEntries = entries.filter(
    (e) => CONFIG.USERS.includes(e.source) && e.ok
  );

  // Agreement badge based on human mates' 3-vote picks
  let agreement = { label: "Awaiting Mates", tone: "neutral" };
  if (mateEntries.length >= 2) {
    const v3Counts = {};
    mateEntries.forEach((e) => {
      v3Counts[e.v3] = (v3Counts[e.v3] || 0) + 1;
    });
    const maxCount = Math.max(...Object.values(v3Counts));
    const uniqueV3 = Object.keys(v3Counts).length;

    if (uniqueV3 === 1) {
      agreement = {
        label:
          mateEntries.length === CONFIG.USERS.length
            ? "Unanimous 3v Lock"
            : `All ${mateEntries.length} Agree on 3v`,
        tone: "ok",
      };
    } else if (maxCount >= Math.ceil(mateEntries.length / 2) && uniqueV3 === 2) {
      agreement = { label: "Mostly Agreed", tone: "info" };
    } else {
      agreement = { label: "Split Decision", tone: "warn" };
    }
  } else if (mateEntries.length === 1) {
    agreement = { label: "1/4 Mates Confirmed", tone: "neutral" };
  }

  return { entries, agreement, confirmedMates: mateEntries.length };
}

/**
 * Dynamic Insights cards for the Season Rundown tab.
 */
export function calcDynamicInsights(pred, lastR, allStandings, movementMap) {
  const list = allStandings?.list || [];
  if (!list.length || !lastR) return [];

  const cards = [];

  // 1. Hot Streak (last 3 rounds)
  const streakStart = Math.max(1, lastR - 2);
  const streakWindow = calcStandings(pred, "Consensus", streakStart, lastR);
  const hotPlayer = streakWindow.list[0];
  if (hotPlayer && hotPlayer.tot > 0) {
    const trail = [];
    for (let r = streakStart; r <= lastR; r += 1) {
      const v = hotPlayer.rnd?.[r] || 0;
      trail.push(`R${r}: ${v ? formatVotes(v, true) : "0"}`);
    }
    const spanLabel =
      streakStart === lastR ? `Round ${lastR}` : `R${streakStart}–R${lastR}`;
    cards.push({
      id: "hot-streak",
      tag: "Hot Streak",
      accent: "hot",
      player: hotPlayer.p,
      club: hotPlayer.c,
      headline: `${formatVotes(hotPlayer.tot, true)} votes in ${spanLabel}`,
      detail: trail.join(" · "),
    });
  }

  // 2. Biggest Climber (largest positive rank jump since lastR - 1)
  let climberPlayer = null;
  if (lastR >= 2) {
    const climbers = list
      .slice(0, 35)
      .map((rec) => ({ rec, mv: movementMap[rec.p] }))
      .filter((x) => x.mv && x.mv.prevRank && x.mv.delta > 0)
      .sort(
        (a, b) =>
          b.mv.delta - a.mv.delta ||
          b.mv.roundGain - a.mv.roundGain ||
          a.mv.rank - b.mv.rank
      );

    if (climbers.length) {
      const top = climbers[0];
      climberPlayer = top.rec.p;
      const debutTag = top.mv.isNewTop10 ? " · ★ New Top 10" : "";
      cards.push({
        id: "biggest-climber",
        tag: "Biggest Climber",
        accent: "up",
        player: top.rec.p,
        club: top.rec.c,
        headline: `Up ${top.mv.delta} spot${top.mv.delta === 1 ? "" : "s"} (#${top.mv.prevRank} → #${top.mv.rank})`,
        detail: `Polled ${formatVotes(top.mv.roundGain, true)} in R${lastR}${debutTag}`,
      });
    }

    // 3. Top 10 Debut(s) (prefer distinct player) OR Biggest Slider (Cooling Off)
    const newTop10 = list
      .slice(0, 10)
      .filter((rec) => movementMap[rec.p]?.isNewTop10);
    const distinctNewTop10 = newTop10.filter((rec) => rec.p !== climberPlayer);

    if (distinctNewTop10.length) {
      const lead = distinctNewTop10[0];
      const mv = movementMap[lead.p];
      const extras =
        newTop10.length > 1 ? ` (${newTop10.length} new in Top 10)` : "";
      cards.push({
        id: "top10-debut",
        tag: "★ New Top 10",
        accent: "new",
        player: lead.p,
        club: lead.c,
        headline: `Entered at #${mv.rank}${extras}`,
        detail: mv.prevRank
          ? `Climbed from #${mv.prevRank} after R${lastR} (${formatVotes(mv.roundGain, true)}v)`
          : `First appearance in the Top 10 (${formatVotes(lead.tot, true)}v)`,
      });
    } else {
      const sliders = list
        .slice(0, 30)
        .map((rec) => ({ rec, mv: movementMap[rec.p] }))
        .filter((x) => x.mv && x.mv.prevRank && x.mv.delta < 0)
        .sort((a, b) => a.mv.delta - b.mv.delta || a.mv.prevRank - b.mv.prevRank);

      if (sliders.length) {
        const drop = sliders[0];
        const abs = Math.abs(drop.mv.delta);
        cards.push({
          id: "biggest-drop",
          tag: "Cooling Off",
          accent: "down",
          player: drop.rec.p,
          club: drop.rec.c,
          headline: `Down ${abs} spot${abs === 1 ? "" : "s"} (#${drop.mv.prevRank} → #${drop.mv.rank})`,
          detail: `Polled ${formatVotes(drop.mv.roundGain, true)} in Round ${lastR}`,
        });
      }
    }
  }

  // 4. Race Watch / Top-10 Bubble OR Latest Round Split Spotlight
  const roundGames = FIXTURES.filter((m) => m.r === lastR);
  let biggestSplit = null;
  let unanimousLock = null;

  roundGames.forEach((m) => {
    const rev = getMatchReveal(pred, m.id, null);
    if (rev.confirmedMates < 2) return;

    const mateV3 = rev.entries
      .filter((e) => CONFIG.USERS.includes(e.source) && e.ok)
      .map((e) => e.v3);
    const uniqueV3 = new Set(mateV3).size;

    if (uniqueV3 === 1 && !unanimousLock) {
      unanimousLock = {
        match: m,
        player: mateV3[0],
        mates: rev.confirmedMates,
      };
    }
    if (
      uniqueV3 >= 2 &&
      (!biggestSplit || uniqueV3 > biggestSplit.uniqueV3)
    ) {
      biggestSplit = {
        match: m,
        uniqueV3,
        mates: rev.confirmedMates,
        picks: [...new Set(mateV3)],
      };
    }
  });

  if (biggestSplit && biggestSplit.uniqueV3 >= 3) {
    cards.push({
      id: "biggest-split",
      tag: `R${lastR} Biggest Split`,
      accent: "warn",
      player: biggestSplit.picks[0],
      club: PLAYER_TO_CLUB[biggestSplit.picks[0]] || biggestSplit.match.h,
      titleOverride: `${biggestSplit.match.h} vs ${biggestSplit.match.a}`,
      headline: `${biggestSplit.uniqueV3} different 3-vote picks`,
      detail: biggestSplit.picks.slice(0, 3).join(", "),
    });
  } else if (unanimousLock) {
    cards.push({
      id: "round-lock",
      tag: `R${lastR} Unanimous 3v`,
      accent: "ok",
      player: unanimousLock.player,
      club: PLAYER_TO_CLUB[unanimousLock.player] || unanimousLock.match.h,
      headline: `All ${unanimousLock.mates} mates locked 3 votes`,
      detail: `${clubName(unanimousLock.match.h)} vs ${clubName(unanimousLock.match.a)}`,
    });
  } else if (list.length >= 2) {
    const gap = list[0].tot - list[1].tot;
    cards.push({
      id: "title-race",
      tag: "Title Race",
      accent: "info",
      player: list[1].p,
      club: list[1].c,
      headline: `${formatVotes(gap, true)} votes behind #1`,
      detail: `Chasing ${list[0].p} (${formatVotes(list[0].tot, true)}v) · Pace: ${formatVotes(calcProjectedPace(list[1].tot, lastR), true)}`,
    });
  }

  return cards.slice(0, 4);
}

/**
 * Per-mate completion counts for a given round ("Who's Done" strip).
 */
export function getRoundCompletionByMate(pred, round) {
  const games = FIXTURES.filter((m) => m.r === round);
  const total = games.length;

  return [...CONFIG.USERS, CONFIG.AFL].map((seat) => {
    const done = games.filter((m) => pred?.[seat]?.[m.id]?.ok).length;
    return {
      seat,
      label: seat === CONFIG.AFL ? "AFL" : seat,
      done,
      total,
      complete: total > 0 && done === total,
    };
  });
}

/**
 * Earliest round where `seat` still has at least one unconfirmed match.
 */
export function getActiveRoundForSeat(pred, seat) {
  const target = seat || CONFIG.USERS[0];
  for (const r of ROUNDS) {
    const games = FIXTURES.filter((m) => m.r === r);
    const hasPending = games.some((m) => !pred?.[target]?.[m.id]?.ok);
    if (hasPending) return r;
  }
  return ROUNDS[ROUNDS.length - 1] || 1;
}

/**
 * Build a WhatsApp / iMessage ready Round Recap string.
 */
export function buildRoundRecapText(allStandings, movementMap, insights, lastR) {
  const list = allStandings?.list || [];
  if (!list.length) return "";

  const lines = [
    `🏆 2027 AFL Brownlow Consensus — After Round ${lastR}`,
    "",
  ];

  list.slice(0, 5).forEach((p, idx) => {
    const mv = movementMap[p.p];
    let tag = "";
    if (mv?.isNewTop10) tag = " ★NEW";
    else if (mv?.delta > 0) tag = ` ▲+${mv.delta}`;
    else if (mv?.delta < 0) tag = ` ▼${mv.delta}`;
    lines.push(
      `${idx + 1}. ${p.p} (${p.c}) — ${formatVotes(p.tot, true)}v${tag}`
    );
  });

  const hot = insights.find((c) => c.id === "hot-streak");
  const climber = insights.find((c) => c.id === "biggest-climber");

  if (hot || climber) {
    lines.push("");
    if (hot) lines.push(`🔥 Hot Streak: ${hot.player} (${hot.headline})`);
    if (climber)
      lines.push(`📈 Biggest Mover: ${climber.player} (${climber.headline})`);
  }

  return lines.join("\n");
}
