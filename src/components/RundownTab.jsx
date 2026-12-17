import { useEffect, useMemo, useState } from "react";
import { CONFIG, clubColor, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { PLAYER_TO_CLUB } from "../data/players";
import { buildSeasonBrownlowRatings } from "../lib/brownlowRatingCore";
import { calcStandings, formatCount, formatVotes } from "../lib/consensus";
import {
  buildRoundRecapText,
  calcDynamicInsights,
  calcMovementMap,
  calcProjectedPace,
} from "../lib/insights";
import { shortPlayerName } from "../lib/format";
import { buildRoundRecap, calcVoteStealers } from "../lib/analytics";
import {
  calcClubStrengths,
  calcMatchVoteEdge,
  calcProjectionMovers,
  getVenueContext,
} from "../lib/venueIntel";
import { BarChartRace } from "./BarChartRace";
import { ClubBadge } from "./ClubBadge";
import { CollapsibleCard } from "./CollapsibleCard";
import { ModelExplainerStrip } from "./ModelExplainerStrip";
import { MovementBadge } from "./MovementBadge";
import { RecentForm } from "./RecentForm";
import { VoteRaceChart } from "./VoteRaceChart";

function RundownTable({
  rows,
  emptyMsg,
  onOpenPlayer,
  movementMap = null,
  showNewTop10 = false,
  paceLastR = 0,
  showRecentForm = false,
  ineligible = {},
  viewStyle = "cards",
}) {
  if (!rows.length) {
    return (
      <p className="sub" style={{ padding: "12px 0" }}>
        {emptyMsg}
      </p>
    );
  }
  const hasForm = showRecentForm && paceLastR >= 2;
  const isLadder = viewStyle === "ladder";

  return (
    <div
      className={isLadder ? "st-ladder" : "st-list"}
      role="list"
    >
      {isLadder && (
        <div className="st-ladder-head" aria-hidden="true">
          <span className="st-lh-rank">#</span>
          <span className="st-lh-player">PLAYER</span>
          <span className="st-lh-right">
            {paceLastR > 0 && <span className="st-lh-pace">PACE</span>}
            <span className="st-lh-votes">VOTES</span>
            {movementMap && <span className="st-lh-delta">Δ</span>}
          </span>
        </div>
      )}
      {rows.map((r, i) => {
        const rankCls =
          i === 0
            ? "st-rank-1"
            : i <= 4
            ? "st-rank-top5"
            : i <= 9
            ? "st-rank-top10"
            : "";
        const cardCls =
          i === 0
            ? "st-row-1"
            : i === 1
            ? "st-row-2"
            : i === 2
            ? "st-row-3"
            : "";
        const mv = movementMap ? movementMap[r.p] : null;
        const isSusp = Boolean(ineligible?.[r.p]);
        const hasMove = Boolean(mv && mv.delta !== 0);

        return (
          <div
            key={r.p}
            role="listitem"
            tabIndex={0}
            className={`st-row ${cardCls} ${isSusp ? "row-inelig" : ""}`.trim()}
            onClick={() => onOpenPlayer(r.p)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpenPlayer(r.p);
              }
            }}
          >
            <span className={`st-rank ${rankCls}`}>{i + 1}</span>
            <ClubBadge code={r.c} showCode={false} />
            <div className="st-who">
              <div className="st-name-line">
                <strong className="st-name" title={r.p}>
                  <span className="name-full">{r.p}</span>
                  <span className="name-short">{shortPlayerName(r.p)}</span>
                </strong>
                {isSusp && (
                  <span
                    className="inelig-pill"
                    title={ineligible[r.p].reason || "Suspended"}
                  >
                    OUT
                  </span>
                )}
                {showNewTop10 && mv?.isNewTop10 && (
                  <span className="st-new-pill">NEW</span>
                )}
              </div>
              {!isLadder && (
                <div className="st-meta-line">
                  <span>{clubName(r.c)}</span>
                  <span className="st-dot" aria-hidden="true">
                    &middot;
                  </span>
                  <span>
                    {formatCount(r.c3, true)}/{formatCount(r.c2, true)}/
                    {formatCount(r.c1, true)}
                  </span>
                  {paceLastR > 0 && (
                    <>
                      <span className="st-dot" aria-hidden="true">
                        &middot;
                      </span>
                      <span>
                        Pace {formatVotes(calcProjectedPace(r.tot, paceLastR), true)}
                      </span>
                    </>
                  )}
                  {mv?.prevRank && mv.delta !== 0 && (
                    <>
                      <span className="st-dot" aria-hidden="true">
                        &middot;
                      </span>
                      <span className="st-was">was #{mv.prevRank}</span>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="st-right">
              {!isLadder && hasForm && (
                <div className="st-form-desktop">
                  <RecentForm rnd={r.rnd} lastR={paceLastR} dec />
                </div>
              )}
              {isLadder && paceLastR > 0 && (
                <span className="st-ladder-pace">
                  {formatVotes(calcProjectedPace(r.tot, paceLastR), true)}
                </span>
              )}
              <div className="st-votes">
                <strong>{formatVotes(r.tot, true)}</strong>
                {!isLadder && <span>v</span>}
              </div>
              {mv && (
                <span
                  className={`st-delta ${
                    hasMove
                      ? mv.delta > 0
                        ? "is-up"
                        : "is-dn"
                      : "is-flat"
                  }`}
                  title={
                    mv.prevRank
                      ? `Was #${mv.prevRank} last round`
                      : "New entry in standings"
                  }
                >
                  {hasMove
                    ? mv.delta > 0
                      ? `▲ ${mv.delta}`
                      : `▼ ${Math.abs(mv.delta)}`
                    : "–"}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const DEFAULT_WEIGHTS = {
  Gunners: 22.5,
  Rags: 22.5,
  Niko: 22.5,
  Jarrod: 22.5,
  AFL: 10,
};

export function RundownTab({
  predictions,
  matchStats = {},
  ineligible = {},
  injuries = {},
  watchlist = [],
  onGoFixtures,
  onSeedDemo,
  onOpenPlayer,
  onOpenClub,
  onOpenCompare,
  onOpenMatchStats,
  onJumpToMatch,
  onToast,
}) {
  const [firstW, setFirstW] = useState(5);
  const [lastW, setLastW] = useState(5);
  const [openClubs, setOpenClubs] = useState({});
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [watchlistOpen, setWatchlistOpen] = useState(true);
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [weights, setWeights] = useState(() => ({ ...DEFAULT_WEIGHTS }));
  const [stealerFilter, setStealerFilter] = useState("all");
  const [replayRound, setReplayRound] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [workbenchRound, setWorkbenchRound] = useState(null);
  const [standingsStyle, setStandingsStyle] = useState("cards");

  const isCustomWeights = useMemo(
    () =>
      Object.keys(DEFAULT_WEIGHTS).some(
        (k) => Math.abs((Number(weights[k]) || 0) - DEFAULT_WEIGHTS[k]) > 0.01
      ),
    [weights]
  );

  const activeWeights = isCustomWeights ? weights : null;

  const all = useMemo(
    () => calcStandings(predictions, "Consensus", 1, 24, activeWeights),
    [predictions, activeWeights]
  );

  const seasonBL = useMemo(
    () => buildSeasonBrownlowRatings(matchStats, predictions),
    [matchStats, predictions]
  );

  const lastR = all.lastR || 1;

  const watchlistCards = useMemo(() => {
    if (!watchlist?.length) return [];
    const byPlayer = {};
    all.list.forEach((r, idx) => {
      byPlayer[r.p] = { ...r, rank: idx + 1 };
    });
    return watchlist
      .map((p) => {
        const rec = byPlayer[p] || null;
        const club = rec?.c || PLAYER_TO_CLUB[p] || "";
        const bl = seasonBL.byPlayer[p] || null;
        const nextMatch = club
          ? FIXTURES.find((m) => m.r > (all.lastR || 0) && (m.h === club || m.a === club))
          : null;
        const nextOpp = nextMatch
          ? nextMatch.h === club
            ? `vs ${nextMatch.a}`
            : `@ ${nextMatch.a === club ? nextMatch.h : nextMatch.h}`
          : null;
        return {
          p,
          club,
          tot: rec?.tot || 0,
          rank: rec?.rank || null,
          pace: rec ? calcProjectedPace(rec.tot, lastR) : 0,
          avgBL: bl?.avgRating ?? null,
          avgBLTier: bl?.avgTier || "quiet",
          nextText: nextMatch ? `R${nextMatch.r} ${nextOpp}` : null,
          isSusp: Boolean(ineligible?.[p]),
          injOut: Number(injuries?.[p]?.gamesOut) || 0,
        };
      })
      .sort((a, b) => b.tot - a.tot || (b.avgBL || 0) - (a.avgBL || 0));
  }, [watchlist, all.list, all.lastR, lastR, seasonBL.byPlayer, ineligible, injuries]);

  // #5 Live Record & Milestone Watch vs 2016–2026 AFL Benchmarks
  const recordWatch = useMemo(() => {
    const items = [];
    const leader = all.list[0] || null;
    if (leader && lastR >= 1) {
      const pace = calcProjectedPace(leader.tot, lastR);
      const target = 47; // Nick Daicos 2026 record (47v) / Cripps 2024 (45v)
      const pct = Math.min(100, Math.round((pace / target) * 100));
      items.push({
        id: "votes-pace",
        kicker: "All-Time Votes Pace",
        player: leader.p,
        club: leader.c,
        value: `${formatVotes(pace, true)}v`,
        sub:
          pace >= target
            ? `ON RECORD PACE vs 47v (N. Daicos '26)`
            : `${formatVotes(target - pace, true)}v off 47v record (Cripps '24: 45v)`,
        pct,
        hot: pace >= 42,
      });
    }

    const perfs = seasonBL.performances || [];
    if (perfs.length > 0) {
      const topGame = perfs[0];
      const topBL = Number(topGame.rating) || 0;
      items.push({
        id: "single-game-bl",
        kicker: "Single-Game BL Record",
        player: topGame.p,
        club: topGame.c,
        value: `${topBL}/100`,
        sub:
          topBL >= 96
            ? `TIED/BROKE 2016–26 record (96 · Heeney/Rowell/Dusty)`
            : `R${topGame.r} vs ${topGame.opp} · Chase vs 96 (Heeney '25)`,
        pct: Math.min(100, Math.round((topBL / 96) * 100)),
        hot: topBL >= 92,
      });

      const byPlayerArr = Object.values(seasonBL.byPlayer || {});
      const mostElite = [...byPlayerArr].sort(
        (a, b) => b.eliteCount - a.eliteCount || b.avgRating - a.avgRating
      )[0];
      if (mostElite && mostElite.eliteCount > 0) {
        const eliteRec = 12; // Dangerfield '17 / T. Mitchell '18
        items.push({
          id: "elite-games",
          kicker: "Most 85+ BL Games",
          player: mostElite.p,
          club: mostElite.c,
          value: `${mostElite.eliteCount}`,
          sub: `in ${mostElite.games}g · Chase vs ${eliteRec} (Dangerfield '17)`,
          pct: Math.min(100, Math.round((mostElite.eliteCount / eliteRec) * 100)),
          hot: mostElite.eliteCount >= 8,
        });
      }

      const minNonMidGames = lastR >= 4 ? 2 : 1;
      const bestNonMid = [...byPlayerArr]
        .filter((x) => x.role && x.role !== "M" && x.games >= minNonMidGames)
        .sort((a, b) => b.avgRating - a.avgRating)[0];
      if (bestNonMid) {
        const roleName =
          bestNonMid.role === "R"
            ? "Ruck"
            : bestNonMid.role === "D"
            ? "Defender"
            : bestNonMid.role === "K"
            ? "Key Fwd"
            : "Small Fwd";
        items.push({
          id: "non-mid-bl",
          kicker: `Top ${roleName} Season BL`,
          player: bestNonMid.p,
          club: bestNonMid.c,
          value: `${bestNonMid.avgRating}`,
          sub: `${bestNonMid.games}g avg · vs 75+ historic non-mid ceiling`,
          pct: Math.min(100, Math.round((bestNonMid.avgRating / 78) * 100)),
          hot: bestNonMid.avgRating >= 75,
        });
      }
    }
    return items;
  }, [all.list, lastR, seasonBL]);

  const displayRound =
    replayRound != null ? Math.min(Math.max(1, replayRound), lastR) : lastR;
  const isTimeMachine = displayRound < lastR;
  const activeWbRound =
    workbenchRound != null
      ? Math.min(Math.max(1, workbenchRound), lastR)
      : displayRound;

  useEffect(() => {
    if (!isPlaying) return undefined;
    const id = window.setInterval(() => {
      setReplayRound((prev) => {
        const cur = prev == null ? 1 : prev;
        if (cur >= lastR) {
          setIsPlaying(false);
          return lastR;
        }
        return cur + 1;
      });
    }, 650);
    return () => window.clearInterval(id);
  }, [isPlaying, lastR]);

  const movementMap = useMemo(
    () =>
      all.list.length
        ? calcMovementMap(predictions, "Consensus", lastR, activeWeights)
        : {},
    [predictions, all.list.length, lastR, activeWeights]
  );

  const replayStandings = useMemo(
    () =>
      isTimeMachine
        ? calcStandings(predictions, "Consensus", 1, displayRound, activeWeights)
        : all,
    [isTimeMachine, predictions, displayRound, activeWeights, all]
  );

  const replayMovement = useMemo(
    () =>
      isTimeMachine
        ? calcMovementMap(predictions, "Consensus", displayRound, activeWeights)
        : movementMap,
    [isTimeMachine, predictions, displayRound, activeWeights, movementMap]
  );

  const insights = useMemo(
    () =>
      all.list.length
        ? calcDynamicInsights(predictions, lastR, all, movementMap)
        : [],
    [predictions, lastR, all, movementMap]
  );

  const roundRecap = useMemo(
    () => (all.list.length ? buildRoundRecap(predictions, displayRound) : null),
    [predictions, all.list.length, displayRound]
  );

  const roundMatchConsensus = useMemo(() => {
    const games = FIXTURES.filter((m) => m.r === activeWbRound);
    return games.map((m) => {
      const playerVotes = {};
      let mateCount = 0;

      const addVote = (player, pts, w) => {
        if (!player || w <= 0) return;
        playerVotes[player] = (playerVotes[player] || 0) + pts * w;
      };

      if (activeWeights) {
        const sources = [...CONFIG.USERS, CONFIG.AFL].filter((src) => {
          const w = Number(activeWeights[src]) || 0;
          if (w <= 0) return false;
          const e = predictions?.[src]?.[m.id];
          return Boolean(e && e.ok && e.v3 && e.v2 && e.v1);
        });
        const totalW = sources.reduce(
          (sum, src) => sum + (Number(activeWeights[src]) || 0),
          0
        );
        mateCount = sources.filter((s) => CONFIG.USERS.includes(s)).length;
        if (totalW > 0) {
          sources.forEach((src) => {
            const w = (Number(activeWeights[src]) || 0) / totalW;
            const e = predictions[src][m.id];
            addVote(e.v3, 3, w);
            addVote(e.v2, 2, w);
            addVote(e.v1, 1, w);
          });
        }
      } else {
        const activeUsers = CONFIG.USERS.filter((u) => {
          const e = predictions?.[u]?.[m.id];
          return e && e.ok && e.v3 && e.v2 && e.v1;
        });
        const aflEntry = predictions?.[CONFIG.AFL]?.[m.id];
        const hasAfl = Boolean(
          aflEntry && aflEntry.ok && aflEntry.v3 && aflEntry.v2 && aflEntry.v1
        );
        mateCount = activeUsers.length;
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
          const e = predictions[u][m.id];
          addVote(e.v3, 3, userWeight);
          addVote(e.v2, 2, userWeight);
          addVote(e.v1, 1, userWeight);
        });
        if (hasAfl) {
          addVote(aflEntry.v3, 3, aflWeight);
          addVote(aflEntry.v2, 2, aflWeight);
          addVote(aflEntry.v1, 1, aflWeight);
        }
      }

      const ranked = Object.entries(playerVotes)
        .map(([p, v]) => ({ p, v, c: PLAYER_TO_CLUB[p] || m.h }))
        .sort((a, b) => b.v - a.v);

      let homeVotes = 0;
      let awayVotes = 0;
      ranked.forEach((row) => {
        if (row.c === m.a) awayVotes += row.v;
        else homeVotes += row.v;
      });
      const totVotes = homeVotes + awayVotes;
      const hasVotes = totVotes > 0;
      const homePct = hasVotes ? Math.round((homeVotes / totVotes) * 100) : 50;
      const awayPct = hasVotes ? 100 - homePct : 50;

      const venueCtx = getVenueContext(m);

      return {
        match: m,
        hasVotes,
        mateCount,
        homeVotes,
        awayVotes,
        homePct,
        awayPct,
        venueCtx,
        topPlayers: ranked.slice(0, 3),
      };
    });
  }, [predictions, activeWbRound, activeWeights]);

  const clubStrengths = useMemo(
    () => calcClubStrengths(predictions, activeWeights),
    [predictions, activeWeights]
  );

  const movers = useMemo(
    () =>
      all.list.length
        ? calcProjectionMovers(predictions, displayRound, activeWeights, ineligible)
        : { ready: false, topRisers: [], topFallers: [], fromRound: 1, toRound: 1 },
    [predictions, all.list.length, displayRound, activeWeights, ineligible]
  );

  const stealerByClub = useMemo(() => {
    const map = {};
    calcVoteStealers(all.list).forEach((c) => {
      map[c.club] = c;
    });
    return map;
  }, [all.list]);

  if (!all.list.length) {
    return (
      <section className="tab-pane">
        <div className="head">
          <div>
            <div className="bc-kicker">2027 CONSENSUS COUNT</div>
            <h2>Season Rundown</h2>
            <p className="sub">
              Consensus model: 90% Gunners, Rags, Niko &amp; Jarrod + 10%
              AFL.com.au Control.
            </p>
          </div>
        </div>
        <div className="card empty-state">
          <h3>No confirmed votes yet</h3>
          <p className="sub">
            Confirm 3-2-1 tips in the Fixtures tab or load sample Rounds
            1&ndash;5 data to preview the Consensus Rundown.
          </p>
          <div className="empty-actions">
            <button type="button" className="btn btn-p" onClick={onGoFixtures}>
              Go to Fixtures
            </button>
            <button type="button" className="btn" onClick={() => onSeedDemo(5)}>
              Load Sample (R1&ndash;R5)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => onSeedDemo(24)}
            >
              Load Full Season (R1&ndash;R24)
            </button>
          </div>
        </div>
      </section>
    );
  }

  const ineligibleCount = Object.keys(ineligible || {}).length;
  const visibleList = eligibleOnly
    ? all.list.filter((p) => !ineligible?.[p.p])
    : all.list;
  const replayVisibleList = eligibleOnly
    ? replayStandings.list.filter((p) => !ineligible?.[p.p])
    : replayStandings.list;

  const firstN = calcStandings(
    predictions,
    "Consensus",
    1,
    firstW,
    activeWeights
  );
  const lastStart = Math.max(1, lastR - lastW + 1);
  const lastN = calcStandings(
    predictions,
    "Consensus",
    lastStart,
    lastR,
    activeWeights
  );

  const byClub = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    byClub[c] = [];
  });
  all.list.forEach((p) => {
    if (byClub[p.c]) byClub[p.c].push(p);
  });

  const unifiedClubs = Object.keys(CONFIG.CLUBS)
    .map((club) => {
      const list = byClub[club] || [];
      const top = list[0] || null;
      const second = list[1] || null;
      const gap = top ? (second ? Math.max(0, top.tot - second.tot) : top.tot) : 0;
      const stealer = stealerByClub[club] || null;
      return {
        club,
        name: clubName(club),
        list,
        top,
        second,
        next2: list.slice(1, 3),
        gap,
        stealer,
      };
    })
    .filter((item) => {
      if (stealerFilter === "crowded") {
        return (
          item.top &&
          (item.stealer?.category === "crowded" ||
            item.stealer?.category === "duo" ||
            (item.second && item.gap < 3))
        );
      }
      if (stealerFilter === "solo") {
        return (
          item.top &&
          (item.stealer?.category === "solo" ||
            (item.second && item.gap >= 4) ||
            !item.second)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (stealerFilter === "crowded") {
        return a.gap - b.gap || b.top.tot - a.top.tot;
      }
      if (stealerFilter === "solo") {
        return b.gap - a.gap || b.top.tot - a.top.tot;
      }
      return a.name.localeCompare(b.name);
    });

  const clubsWithVotes = Object.keys(byClub).filter(
    (c) => byClub[c].length > 0
  ).length;

  const totalSliderW = Object.values(weights).reduce(
    (s, v) => s + (Number(v) || 0),
    0
  );

  const handleCopyRecap = async () => {
    const text = buildRoundRecapText(
      { ...all, list: visibleList },
      movementMap,
      insights,
      lastR
    );
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      onToast?.(`Copied Round ${lastR} recap to clipboard`);
    } catch {
      onToast?.("Could not access clipboard on this browser");
    }
  };

  return (
    <section>
      {/* #6 Broadcast Hero Strip */}
      <div className="bc-hero">
        <div className="bc-hero-main">
          <div className="bc-kicker">2027 CONSENSUS COUNT</div>
          <h2 className="bc-hero-title">
            2027 BROWNLOW <span>RUNDOWN</span>
          </h2>
          <p className="bc-hero-sub">
            {isCustomWeights
              ? "What-If Sandbox active — temporary custom weights applied."
              : "Consensus model: 90% Gunners, Rags, Niko & Jarrod + 10% AFL.com.au Control."}
          </p>
          <div className="bc-hero-stats">
            <span className="bc-stat is-gold">
              <strong>R{lastR}</strong>/24 Active
            </span>
            <span className="bc-stat">
              <strong>{all.scoredGames}</strong>/{FIXTURES.length} Games
            </span>
            <span className="bc-stat">
              <strong>{all.activeUsers}</strong>/{CONFIG.USERS.length} Crew
            </span>
            <span className="bc-stat">
              <strong>{all.list.length}</strong> Polled ({clubsWithVotes} Clubs)
            </span>
          </div>
        </div>
        <div className="bc-hero-actions">
          {ineligibleCount > 0 && (
            <label className="elig-toggle dot-pill">
              <input
                type="checkbox"
                checked={eligibleOnly}
                onChange={(e) => setEligibleOnly(e.target.checked)}
              />
              <span className="pill-dot dot-ok" aria-hidden="true" />
              <span>Eligible Only</span>
              <span className="pill-cnt">{ineligibleCount} out</span>
            </label>
          )}
          {onOpenCompare && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenCompare(visibleList[0]?.p || "")}
            >
              Compare H2H
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${
              weightsOpen || isCustomWeights ? "btn-p" : ""
            }`}
            onClick={() => setWeightsOpen((o) => !o)}
          >
            {isCustomWeights ? "What-If Active" : "What-If Weights"}
          </button>
          {watchlistCards.length > 0 && (
            <button
              type="button"
              className={`btn btn-sm watch-pill-btn ${
                watchlistOpen ? "active" : ""
              }`}
              onClick={() => setWatchlistOpen((o) => !o)}
              title="Toggle your ★ Watchlist shortlist"
            >
              ★ Watchlist ({watchlistCards.length})
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleCopyRecap}
            title="Copy formatted Round Recap for WhatsApp or iMessage"
          >
            Copy R{lastR} Recap
          </button>
        </div>
      </div>

      {/* #4 Warm-Gold Collapsible Model Explainer Strip */}
      <ModelExplainerStrip
        id="rundown"
        lead={
          isCustomWeights
            ? "What-If Sandbox active — custom crew weights."
            : "A live consensus, not a final count."
        }
        body={
          isCustomWeights
            ? "Standings below reflect your temporary predictor sliders and do not alter saved votes. Hit Reset Default anytime to return to 90% Crew + 10% AFL.com.au."
            : "Standings blend 90% Gunners, Rags, Niko & Jarrod with 10% AFL.com.au Control. As each 2027 round is tipped, projected pace, club vote edges, and form movers update automatically."
        }
      />

      {/* #19 My ★ Watchlist Mini-Dashboard Strip */}
      {watchlistOpen && watchlistCards.length > 0 && (
        <div className="card wl-strip-card">
          <div className="ch" style={{ marginBottom: 8 }}>
            <div>
              <div className="bc-kicker" style={{ marginBottom: 2 }}>
                PERSONAL SHORTLIST
              </div>
              <h3 style={{ fontSize: 15 }}>★ My Watchlist ({watchlistCards.length})</h3>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setWatchlistOpen(false)}
            >
              Hide
            </button>
          </div>
          <div className="wl-strip-grid" role="list">
            {watchlistCards.map((w) => (
              <button
                key={w.p}
                type="button"
                role="listitem"
                className="wl-mini-card"
                onClick={() => onOpenPlayer?.(w.p)}
              >
                <div className="wl-mini-top">
                  <span className="wl-mini-who">
                    <ClubBadge code={w.club} showCode={false} />
                    <strong>{shortPlayerName(w.p)}</strong>
                  </span>
                  {w.avgBL != null ? (
                    <span className={`bl-score-pill tier-${w.avgBLTier}`}>
                      {w.avgBL}
                    </span>
                  ) : (
                    w.rank && (
                      <span className="sub" style={{ fontSize: 11, fontWeight: 800 }}>
                        #{w.rank}
                      </span>
                    )
                  )}
                </div>
                <div className="wl-mini-nums">
                  <span>
                    <strong>{formatVotes(w.tot, true)}v</strong> (Pace{" "}
                    {formatVotes(w.pace, true)})
                  </span>
                  {w.isSusp ? (
                    <span className="inelig-pill">OUT</span>
                  ) : w.injOut > 0 ? (
                    <span className="pp-hint-pill pp-hint-inj">-{w.injOut}g</span>
                  ) : w.nextText ? (
                    <span style={{ fontSize: 10.5 }}>{w.nextText}</span>
                  ) : null}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {weightsOpen && (
        <div className="card wi-card">
          <div className="ch">
            <div>
              <h3>What-If Consensus Weighting Sandbox</h3>
              <p className="sub">
                Slide or mute any predictor to see how the leaderboard shifts
                (temporary sandbox — does not change saved votes).
              </p>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!isCustomWeights}
              onClick={() => setWeights({ ...DEFAULT_WEIGHTS })}
            >
              Reset 90/10 Default
            </button>
          </div>
          <div className="wi-grid">
            {[...CONFIG.USERS, CONFIG.AFL].map((src) => {
              const raw = Number(weights[src]) || 0;
              const share =
                totalSliderW > 0 ? Math.round((raw / totalSliderW) * 100) : 0;
              return (
                <div key={src} className="wi-item">
                  <div className="wi-top">
                    <strong>{src === CONFIG.AFL ? "AFL.com.au" : src}</strong>
                    <div className="bar-group" style={{ gap: 6 }}>
                      <span className="wi-pct">{share}%</span>
                      <button
                        type="button"
                        className={`btn btn-sm ${raw === 0 ? "btn-danger" : ""}`}
                        style={{ padding: "2px 7px", fontSize: 11 }}
                        onClick={() =>
                          setWeights((prev) => ({
                            ...prev,
                            [src]: raw === 0 ? DEFAULT_WEIGHTS[src] : 0,
                          }))
                        }
                      >
                        {raw === 0 ? "Unmute" : "Mute"}
                      </button>
                    </div>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="60"
                    step="2.5"
                    value={raw}
                    aria-label={`${src} consensus weight`}
                    onChange={(e) =>
                      setWeights((prev) => ({
                        ...prev,
                        [src]: Number(e.target.value),
                      }))
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      {isCustomWeights && !weightsOpen && (
        <div className="notice-banner">
          <span>
            What-If Sandbox active — showing temporary custom predictor weights.
          </span>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setWeights({ ...DEFAULT_WEIGHTS })}
          >
            Reset Default
          </button>
        </div>
      )}

      {/* Brownlow Medal Top 3 Podium Hero */}
      {replayVisibleList.length >= 2 && (
        <div
          className="podium-grid"
          aria-label="Brownlow Medal Top 3 Podium"
        >
          {[
            {
              rec: replayVisibleList[1],
              place: 2,
              medal: "🥈",
              label: "#2",
              cls: "pod-2",
            },
            {
              rec: replayVisibleList[0],
              place: 1,
              medal: "🥇",
              label: "#1 Leader",
              cls: "pod-1",
            },
            {
              rec: replayVisibleList[2],
              place: 3,
              medal: "🥉",
              label: "#3",
              cls: "pod-3",
            },
          ]
            .filter((slot) => Boolean(slot.rec))
            .map((slot) => {
              const p = slot.rec;
              const p1 = replayVisibleList[0];
              const p2 = replayVisibleList[1];
              const gapText =
                slot.place === 1
                  ? p2
                    ? `+${formatVotes(p.tot - p2.tot, true)}v clear`
                    : "Leader"
                  : `-${formatVotes(p1.tot - p.tot, true)}v off #1`;
              const mv = replayMovement[p.p];
              const isSusp = Boolean(ineligible?.[p.p]);
              return (
                <button
                  key={`${slot.place}-${p.p}`}
                  type="button"
                  className={`podium-card ${slot.cls}`}
                  style={{ "--pod-club": clubColor(p.c) }}
                  onClick={() => onOpenPlayer(p.p)}
                >
                  <div className="pod-top">
                    <span className="pod-rank">
                      <span className="pod-medal" aria-hidden="true">
                        {slot.medal}
                      </span>
                      <span>{slot.label}</span>
                    </span>
                    <div className="bar-group" style={{ gap: 4 }}>
                      {isSusp && <span className="inelig-pill">OUT</span>}
                      {mv && (
                        <MovementBadge movement={mv} showNewTop10 compact />
                      )}
                    </div>
                  </div>

                  <div className="pod-who">
                    <ClubBadge code={p.c} size="lg" showCode={false} />
                    <div className="pod-id">
                      <div className="pod-name" title={p.p}>
                        {slot.place === 1 ? (
                          p.p
                        ) : (
                          <>
                            <span className="name-full">{p.p}</span>
                            <span className="name-short">
                              {shortPlayerName(p.p)}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="pod-club-sub">{clubName(p.c)}</div>
                    </div>
                  </div>

                  <div className="pod-metrics">
                    <div className="pod-votes">
                      <strong>{formatVotes(p.tot, true)}</strong>
                      <span>votes</span>
                    </div>
                    <div className="pod-meta">
                      <span className="pod-gap">{gapText}</span>
                      <span className="pod-pace">
                        Pace{" "}
                        {formatVotes(
                          calcProjectedPace(p.tot, displayRound),
                          true
                        )}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
        </div>
      )}

      {/* #5 Live Record & Milestone Watch Strip vs 2016–2026 AFL Benchmarks */}
      {recordWatch.length > 0 && (
        <CollapsibleCard
          title="Live Record & Milestone Watch"
          subtitle="Tracking 2027 chases against 2016–2026 AFL Brownlow benchmarks"
          badge={`${recordWatch.length} live chases`}
          defaultOpenMobile={false}
          defaultOpenDesktop
          style={{ marginBottom: 16 }}
        >
          <div className="rec-watch-grid">
            {recordWatch.map((rc) => (
              <button
                key={rc.id}
                type="button"
                className={`rec-watch-card ${rc.hot ? "is-hot" : ""}`}
                onClick={() => onOpenPlayer?.(rc.player)}
              >
                <div className="rec-watch-top">
                  <span className="rec-watch-kicker">{rc.kicker}</span>
                  <strong className="rec-watch-val">{rc.value}</strong>
                </div>
                <div className="rec-watch-who">
                  <ClubBadge code={rc.club} showCode={false} />
                  <strong>{shortPlayerName(rc.player)}</strong>
                </div>
                <div className="rec-watch-bar">
                  <div
                    className="rec-watch-fill"
                    style={{
                      width: `${rc.pct}%`,
                      background: rc.hot
                        ? "linear-gradient(90deg, #b88917 0%, #f5d36c 100%)"
                        : clubColor(rc.club),
                    }}
                  />
                </div>
                <div className="rec-watch-sub">{rc.sub}</div>
              </button>
            ))}
          </div>
        </CollapsibleCard>
      )}

      {roundRecap?.hasData && (
        <CollapsibleCard
          title={`Round ${roundRecap.round} Recap Card`}
          subtitle="Shareable crew summary for WhatsApp / iMessage"
          badge={
            roundRecap.unanimousBogs.length
              ? `${roundRecap.unanimousBogs.length} Unanimous BOG${roundRecap.unanimousBogs.length === 1 ? "" : "s"}`
              : `R${roundRecap.round}`
          }
          defaultOpenMobile={false}
          defaultOpenDesktop
          style={{ marginBottom: 16 }}
          headerRight={
            <button
              type="button"
              className="btn btn-sm btn-p"
              onClick={async (e) => {
                e.stopPropagation();
                try {
                  await navigator.clipboard.writeText(roundRecap.shareText);
                  onToast?.(`Copied Round ${roundRecap.round} Recap for WhatsApp!`);
                } catch {
                  onToast?.("Could not access clipboard");
                }
              }}
            >
              &#128203; Copy Recap
            </button>
          }
        >
          <div className="recap-grid">
            <div className="recap-box">
              <div className="kpi-lbl">Round {roundRecap.round} Top 3</div>
              <div className="recap-list">
                {roundRecap.top3Round.map((pl, idx) => (
                  <button
                    key={pl.p}
                    type="button"
                    className="recap-item-btn"
                    onClick={() => onOpenPlayer?.(pl.p)}
                  >
                    <span className="sub" style={{ fontWeight: 700 }}>
                      {idx === 0 ? "🥇" : idx === 1 ? "🥈" : "🥉"}
                    </span>
                    <ClubBadge code={pl.c} />
                    <strong>{shortPlayerName(pl.p)}</strong>
                    <span className="pill p-ok" style={{ fontSize: 10.5, padding: "1px 6px", marginLeft: "auto" }}>
                      {pl.v}v
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="recap-box">
              <div className="kpi-lbl">Biggest Leaderboard Mover</div>
              {roundRecap.biggestMover ? (
                <button
                  type="button"
                  className="recap-mover-card"
                  onClick={() => onOpenPlayer?.(roundRecap.biggestMover.p)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <ClubBadge code={roundRecap.biggestMover.c} />
                    <strong>{roundRecap.biggestMover.p}</strong>
                  </div>
                  <div className="sub" style={{ fontSize: 12, marginTop: 4 }}>
                    <span className="mv-badge mv-up">
                      &#8593; {roundRecap.biggestMover.gain} spots
                    </span>{" "}
                    #{roundRecap.biggestMover.fromRank} &rarr; #
                    {roundRecap.biggestMover.toRank} (+
                    {roundRecap.biggestMover.addedV}v)
                  </div>
                </button>
              ) : (
                <p className="sub" style={{ fontSize: 12, margin: "6px 0 0" }}>
                  Available from Round 2 onwards.
                </p>
              )}
            </div>

            <div className="recap-box">
              <div className="kpi-lbl">
                Unanimous BOGs ({roundRecap.unanimousBogs.length})
              </div>
              {roundRecap.unanimousBogs.length > 0 ? (
                <div className="qg-watch-chips" style={{ marginTop: 6 }}>
                  {roundRecap.unanimousBogs.slice(0, 5).map((u) => (
                    <button
                      key={u.matchId}
                      type="button"
                      className="qg-watch-chip"
                      onClick={() => onOpenPlayer?.(u.player)}
                    >
                      <ClubBadge code={u.club} />
                      <span>{shortPlayerName(u.player)}</span>
                      <span className="sub" style={{ fontSize: 10 }}>
                        ({u.h}v{u.a})
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="sub" style={{ fontSize: 12, margin: "6px 0 0" }}>
                  No unanimous 3-vote calls in Round {roundRecap.round}.
                </p>
              )}
            </div>

            <div className="recap-box">
              <div className="kpi-lbl">Biggest Crew Disagreement</div>
              {roundRecap.biggestDebate ? (
                <div style={{ marginTop: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <ClubBadge code={roundRecap.biggestDebate.match.h} />
                    <span className="sub" style={{ fontSize: 11 }}>vs</span>
                    <ClubBadge code={roundRecap.biggestDebate.match.a} />
                    <span className="pill p-err" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                      {roundRecap.biggestDebate.agreementPct}% agree
                    </span>
                  </div>
                  <div className="sub" style={{ fontSize: 11.5, marginTop: 4 }}>
                    {roundRecap.biggestDebate.uniqueV3} different 3-vote picks
                    across {roundRecap.biggestDebate.matePicks.length} mates.
                  </div>
                </div>
              ) : (
                <p className="sub" style={{ fontSize: 12, margin: "6px 0 0" }}>
                  Need 2+ mates to compare splits.
                </p>
              )}
            </div>
          </div>
        </CollapsibleCard>
      )}

      {insights.length > 0 && (
        <CollapsibleCard
          title="Round Insights"
          subtitle="Hot streaks, biggest climbers & breakout rounds"
          badge={`${insights.length} highlights`}
          defaultOpenMobile={false}
          defaultOpenDesktop
          style={{ marginBottom: 16 }}
        >
          <div
            className="ins-grid"
            style={{ marginBottom: 0 }}
            aria-label="Dynamic round insights"
          >
            {insights.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`ins-card ins-${item.accent}`}
                onClick={() => item.player && onOpenPlayer(item.player)}
              >
                <div className="ins-top">
                  <span className={`ins-tag ins-tag-${item.accent}`}>
                    {item.tag}
                  </span>
                  {item.club && <ClubBadge code={item.club} />}
                </div>
                <div className="ins-player">
                  {item.titleOverride || item.player}
                </div>
                <div className="ins-head">{item.headline}</div>
                <div className="ins-sub">{item.detail}</div>
              </button>
            ))}
          </div>
        </CollapsibleCard>
      )}

      <CollapsibleCard
        title="Vote Race Chart & Time Machine"
        subtitle={`Cumulative Top 5 vote progression · Round 1–${lastR}`}
        badge={isTimeMachine ? `Replay R${displayRound}` : `R1–R${lastR}`}
        defaultOpenMobile={false}
        defaultOpenDesktop
        style={{ marginBottom: 16 }}
      >
        {lastR >= 2 && (
          <div
            className={`tm-bar tm-inline ${
              isTimeMachine || isPlaying ? "tm-active" : ""
            }`}
          >
            <div className="tm-left">
              <button
                type="button"
                className={`btn btn-sm ${isPlaying ? "btn-p" : ""}`}
                onClick={() => {
                  if (isPlaying) {
                    setIsPlaying(false);
                  } else {
                    if (displayRound >= lastR) setReplayRound(1);
                    setIsPlaying(true);
                  }
                }}
              >
                {isPlaying ? "❚❚ Pause" : "▶ Replay Season"}
              </button>
              <span className="tm-lbl">
                Time Machine:{" "}
                <strong>
                  Round {displayRound} / {lastR}
                </strong>
              </span>
            </div>

            <input
              type="range"
              className="tm-range"
              min="1"
              max={lastR}
              step="1"
              value={displayRound}
              aria-label="Season Time Machine round scrubber"
              onChange={(e) => {
                setIsPlaying(false);
                const val = Number(e.target.value);
                setReplayRound(val >= lastR ? null : val);
              }}
            />

            {isTimeMachine && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setIsPlaying(false);
                  setReplayRound(null);
                }}
              >
                Back to Live (R{lastR})
              </button>
            )}
          </div>
        )}

        <VoteRaceChart
          topPlayers={replayVisibleList}
          lastRound={displayRound}
          onOpenPlayer={onOpenPlayer}
        />
      </CollapsibleCard>

      {/* #8 Risers & Fallers Live Form Movers Strip */}
      {movers.ready && (
        <div
          className="movers-strip"
          aria-label={`Projected vote risers and fallers from Round ${movers.fromRound} to Round ${movers.toRound}`}
        >
          <div className="movers-col is-risers">
            <div className="movers-head">
              <span className="movers-kicker is-up">
                ▲ TOP RISERS · R{movers.fromRound}–R{movers.toRound}
              </span>
              <span className="movers-sub">Projected 24R Pace</span>
            </div>
            <div className="movers-list">
              {movers.topRisers.length === 0 ? (
                <div className="sub" style={{ fontSize: 12 }}>
                  No major risers yet.
                </div>
              ) : (
                movers.topRisers.map((m) => (
                  <button
                    key={m.p}
                    type="button"
                    className="mover-row"
                    onClick={() => onOpenPlayer?.(m.p)}
                  >
                    <ClubBadge code={m.c} showCode={false} />
                    <span className="mover-name">
                      <span className="name-full">{m.p}</span>
                      <span className="name-short">
                        {shortPlayerName(m.p)}
                      </span>
                    </span>
                    <span className="mover-pace">{m.curPace}v</span>
                    <span className="mover-delta is-up">+{m.deltaPace}</span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="movers-col is-fallers">
            <div className="movers-head">
              <span className="movers-kicker is-dn">
                ▼ COOLING OFF · R{movers.fromRound}–R{movers.toRound}
              </span>
              <span className="movers-sub">Projected 24R Pace</span>
            </div>
            <div className="movers-list">
              {movers.topFallers.length === 0 ? (
                <div className="sub" style={{ fontSize: 12 }}>
                  No major fallers yet.
                </div>
              ) : (
                movers.topFallers.map((m) => (
                  <button
                    key={m.p}
                    type="button"
                    className="mover-row"
                    onClick={() => onOpenPlayer?.(m.p)}
                  >
                    <ClubBadge code={m.c} showCode={false} />
                    <span className="mover-name">
                      <span className="name-full">{m.p}</span>
                      <span className="name-short">
                        {shortPlayerName(m.p)}
                      </span>
                    </span>
                    <span className="mover-pace">{m.curPace}v</span>
                    <span className="mover-delta is-dn">{m.deltaPace}</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* #10 Desktop Split-Screen Workbench: Top 15 Standings Left + Round-by-Round Match Consensus Right */}
      <div className="rd-top rd-workbench">
        <div className="card">
          <div className="ch">
            <div>
              <div className="bc-kicker" style={{ marginBottom: 2 }}>
                LEADERBOARD STANDINGS
              </div>
              <h3>
                {eligibleOnly
                  ? "Eligible Consensus Top 15"
                  : "Overall Consensus Top 15"}
                {isTimeMachine ? ` — After R${displayRound}` : ""}
              </h3>
              <p className="sub">
                Through Round {displayRound}
                {displayRound >= 2
                  ? ` · Movement vs Round ${displayRound - 1}`
                  : ""}{" "}
                · Click any player for breakdown
              </p>
            </div>
            <div className="bar-group" style={{ gap: 8 }}>
              <div className="st-zone-legend" aria-hidden="true">
                <span>
                  <i className="pill-dot dot-gold" /> #1
                </span>
                <span>
                  <i className="pill-dot dot-ok" /> Top 5
                </span>
                <span>
                  <i className="pill-dot dot-warn" /> Top 10
                </span>
              </div>
              {/* #2 Compact Ladder vs Cards View Toggle */}
              <div className="seg" aria-label="Standings density view">
                <button
                  type="button"
                  className={standingsStyle === "cards" ? "active" : ""}
                  onClick={() => setStandingsStyle("cards")}
                >
                  Cards
                </button>
                <button
                  type="button"
                  className={standingsStyle === "ladder" ? "active" : ""}
                  onClick={() => setStandingsStyle("ladder")}
                >
                  Ladder
                </button>
              </div>
              {isTimeMachine && (
                <span className="pill p-warn">Replay Mode</span>
              )}
            </div>
          </div>
          <RundownTable
            rows={replayVisibleList.slice(0, standingsStyle === "ladder" ? 20 : 15)}
            emptyMsg="No votes yet."
            maxTot={replayVisibleList[0]?.tot}
            onOpenPlayer={onOpenPlayer}
            movementMap={replayMovement}
            showNewTop10
            paceLastR={displayRound}
            showRecentForm
            ineligible={ineligible}
            viewStyle={standingsStyle}
          />
        </div>

        <div className="rd-col">
          <CollapsibleCard
            title="Round by Round"
            subtitle={`Round ${activeWbRound} club vote share · tap any match for stats or tips`}
            badge={`R${activeWbRound}`}
            defaultOpenMobile={false}
            defaultOpenDesktop
            headerRight={
              <select
                className="sel rbr-round-sel"
                aria-label="Select round for Round by Round match consensus"
                value={activeWbRound}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setWorkbenchRound(Number(e.target.value))}
              >
                {Array.from({ length: lastR }, (_, i) => i + 1).map((rNum) => (
                  <option key={rNum} value={rNum}>
                    Round {rNum}
                  </option>
                ))}
              </select>
            }
          >
            <div className="rbr-list">
              {roundMatchConsensus.map((item) => {
                const { match: m, venueCtx } = item;
                const preEdge = !item.hasVotes
                  ? calcMatchVoteEdge(m, clubStrengths)
                  : null;
                const barHomePct = item.hasVotes
                  ? item.homePct
                  : preEdge?.homeWinPct ?? 50;
                const barAwayPct = item.hasVotes
                  ? item.awayPct
                  : preEdge?.awayWinPct ?? 50;
                const venueToneCls =
                  venueCtx.kind === "home"
                    ? "is-home"
                    : venueCtx.kind === "gather"
                    ? "is-gather"
                    : "is-neutral";
                return (
                  <div
                    key={m.id}
                    className={`rbr-card ${item.hasVotes ? "" : "is-pending"}`}
                  >
                    <div className="rbr-teams">
                      <button
                        type="button"
                        className="rbr-team is-home"
                        onClick={() => onOpenClub?.(m.h)}
                        title={`Open ${clubName(m.h)} depth chart`}
                      >
                        <ClubBadge code={m.h} showCode={false} />
                        <span className="rbr-team-name">{clubName(m.h)}</span>
                      </button>
                      <span className="rbr-vs">V</span>
                      <button
                        type="button"
                        className="rbr-team is-away"
                        onClick={() => onOpenClub?.(m.a)}
                        title={`Open ${clubName(m.a)} depth chart`}
                      >
                        <span className="rbr-team-name">{clubName(m.a)}</span>
                        <ClubBadge code={m.a} showCode={false} />
                      </button>
                    </div>

                    {/* #3 TrueFooty-Style Full-Bar Embedded Percentage Fill (clickable -> Match Stats / Fixture) */}
                    <button
                      type="button"
                      className={`rbr-bar-embed ${item.hasVotes ? "" : "is-proj"}`}
                      onClick={() => {
                        if (onOpenMatchStats) onOpenMatchStats(m);
                        else if (onJumpToMatch) onJumpToMatch(m);
                      }}
                      title={
                        item.hasVotes
                          ? `Open ${clubName(m.h)} vs ${clubName(m.a)} Match Stats & Toss-Up`
                          : `Jump to ${clubName(m.h)} vs ${clubName(m.a)} in Fixtures`
                      }
                      aria-label={`${clubName(m.h)} ${barHomePct}% vs ${clubName(m.a)} ${barAwayPct}% ${
                        item.hasVotes ? "of consensus votes" : "projected club edge"
                      }`}
                    >
                      <div
                        className="rbr-embed-home"
                        style={{ width: `${Math.max(12, Math.min(88, barHomePct))}%` }}
                      />
                      <span className="rbr-embed-lbl is-left">
                        {barHomePct}%
                        {!item.hasVotes && <small> proj</small>}
                      </span>
                      <span className="rbr-embed-lbl is-right">
                        {barAwayPct}%
                      </span>
                    </button>

                    <div className="rbr-meta-row">
                      <span className="rbr-venue">
                        R{m.r} &middot; {m.v}
                      </span>
                      <div className="rbr-meta-right">
                        <span
                          className={`rbr-venue-badge ${venueToneCls}`}
                          title={venueCtx.detail}
                        >
                          {venueCtx.badge}
                        </span>
                        {onJumpToMatch && (
                          <button
                            type="button"
                            className="rbr-link-btn"
                            onClick={() => onJumpToMatch(m)}
                            title={`Jump to Round ${m.r} fixture card`}
                          >
                            Tip &rarr;
                          </button>
                        )}
                      </div>
                    </div>

                    {item.topPlayers.length > 0 && (
                      <div className="rbr-chips">
                        {item.topPlayers.map((tp, idx) => (
                          <button
                            key={tp.p}
                            type="button"
                            className={`rbr-chip ${idx === 0 ? "is-bog" : ""}`}
                            onClick={() => onOpenPlayer?.(tp.p)}
                          >
                            <span className="rbr-chip-club">{tp.c}</span>
                            <span className="rbr-chip-name">
                              {shortPlayerName(tp.p)}
                            </span>
                            <strong className="rbr-chip-v">
                              {formatVotes(tp.v, true)}v
                            </strong>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </CollapsibleCard>
        </div>
      </div>

      {/* Symmetrical 2-Column Row: First N Rounds (Left) & Best in Last N Rounds (Right) */}
      <div className="rd-splits-grid">
        <CollapsibleCard
          title={`Leaders After First ${firstW} Rounds`}
          subtitle={`Rounds 1–${firstW}`}
          defaultOpenMobile={false}
          defaultOpenDesktop
          headerRight={
            <div className="seg">
              <button
                type="button"
                className={firstW === 5 ? "active" : ""}
                onClick={() => setFirstW(5)}
              >
                First 5
              </button>
              <button
                type="button"
                className={firstW === 10 ? "active" : ""}
                onClick={() => setFirstW(10)}
              >
                First 10
              </button>
            </div>
          }
        >
          <RundownTable
            rows={firstN.list.slice(0, 5)}
            emptyMsg={`No confirmed votes in Rounds 1–${firstW}.`}
            maxTot={firstN.list[0]?.tot}
            onOpenPlayer={onOpenPlayer}
            ineligible={ineligible}
            viewStyle={standingsStyle}
          />
        </CollapsibleCard>

        <CollapsibleCard
          title={`Best in Last ${lastW} Rounds`}
          subtitle={`Rounds ${lastStart}–${lastR}`}
          defaultOpenMobile={false}
          defaultOpenDesktop
          headerRight={
            <div className="seg">
              <button
                type="button"
                className={lastW === 5 ? "active" : ""}
                onClick={() => setLastW(5)}
              >
                Last 5
              </button>
              <button
                type="button"
                className={lastW === 10 ? "active" : ""}
                onClick={() => setLastW(10)}
              >
                Last 10
              </button>
            </div>
          }
        >
          <RundownTable
            rows={lastN.list.slice(0, 5)}
            emptyMsg={`No confirmed votes in Rounds ${lastStart}–${lastR}.`}
            maxTot={lastN.list[0]?.tot}
            onOpenPlayer={onOpenPlayer}
            ineligible={ineligible}
            viewStyle={standingsStyle}
          />
        </CollapsibleCard>
      </div>

      {/* #9 Animated Bar-Chart Race Leaderboard (R1 -> Current Round) */}
      {lastR >= 2 && all.list.length > 0 && (
        <CollapsibleCard
          title="Animated Brownlow Bar-Chart Race"
          subtitle="Hit Play to watch Top 10 contenders overtake each other round-by-round"
          badge={`R1→R${lastR}`}
          defaultOpenMobile={false}
          defaultOpenDesktop
          style={{ marginBottom: 16 }}
        >
          <BarChartRace
            list={all.list}
            lastR={lastR}
            ineligible={ineligible}
            onOpenPlayer={onOpenPlayer}
          />
        </CollapsibleCard>
      )}

      {/* Unified Leaders per Club, Teammate Gap & Cannibalisation Radar */}
      <CollapsibleCard
        title="Leaders per Club & Teammate Gap"
        subtitle="Each club's #1 vote-getter and margin over #2, with teammate cannibalisation tags."
        badge={`${clubsWithVotes} clubs`}
        defaultOpenMobile={false}
        defaultOpenDesktop
        headerRight={
          <div className="seg" aria-label="Filter club leaders">
            {[
              { id: "all", label: "All Clubs" },
              { id: "crowded", label: "Close / Crowded" },
              { id: "solo", label: "Solo Stars" },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={stealerFilter === f.id ? "active" : ""}
                onClick={() => setStealerFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        }
      >

        {unifiedClubs.length === 0 ? (
          <p className="sub" style={{ padding: "12px 0" }}>
            No clubs match this filter yet.
          </p>
        ) : (
          <div className="cl-grid">
            {unifiedClubs.map((item) => {
              const { club, name, top, second, next2, gap, stealer } = item;
              const isOpen = Boolean(openClubs[club]);
              const baseColor = clubColor(club);
              const toneCls =
                stealer?.tone === "ok"
                  ? "p-ok"
                  : stealer?.tone === "err"
                  ? "p-err"
                  : stealer?.tone === "warn"
                  ? "p-warn"
                  : "p-info";

              const isTied = Boolean(top && second && gap < 0.05);
              const gapCls = !top
                ? "cl-gap-none"
                : isTied
                ? "cl-gap-err"
                : second && gap < 3
                ? "cl-gap-warn"
                : "cl-gap-ok";

              const gapLabel = !top
                ? "No votes yet"
                : !second
                ? "Sole club poller"
                : isTied
                ? `Tied #1 w/ ${shortPlayerName(second.p)}`
                : `+${formatVotes(gap, true)}v over ${shortPlayerName(
                    second.p
                  )}`;

              return (
                <div
                  key={club}
                  className={`cl-card ${isOpen ? "open" : ""}`}
                  style={{ "--cl-color": baseColor }}
                >
                  <div className="cl-head">
                    <button
                      type="button"
                      className="cl-club club-link-btn"
                      onClick={() => onOpenClub?.(club)}
                      title={`Open ${name} Club Deep-Dive`}
                    >
                      <ClubBadge code={club} />
                      <strong>{name}</strong>
                    </button>
                    {stealer && (
                      <span
                        className={`pill ${toneCls}`}
                        style={{ fontSize: 10, padding: "1.5px 6px" }}
                        title={`${stealer.tag}: #1 holds ${stealer.topShare}% of club votes across ${stealer.playerCount} players`}
                      >
                        {stealer.tag === "Crowded Midfield"
                          ? "Crowded"
                          : stealer.tag}
                      </span>
                    )}
                  </div>

                  {/* Primary Callout: Team Leader + Gap to #2 Teammate */}
                  <div className="cl-leader-row">
                    <div className="cl-leader-left">
                      {top ? (
                        <button
                          type="button"
                          className="link-btn cl-leader-name"
                          onClick={() => onOpenPlayer(top.p)}
                        >
                          <span className="name-full">{top.p}</span>
                          <span className="name-short">
                            {shortPlayerName(top.p)}
                          </span>
                          {ineligible?.[top.p] && (
                            <span className="inelig-pill">OUT</span>
                          )}
                        </button>
                      ) : (
                        <span className="sub">No votes yet</span>
                      )}
                      <span className={`cl-gap ${gapCls}`}>{gapLabel}</span>
                    </div>

                    <div className="cl-leader-right">
                      <strong className="cl-leader-votes">
                        {top ? formatVotes(top.tot, true) : "0"}
                      </strong>
                      {stealer && (
                        <span className="sub" style={{ fontSize: 10.5 }}>
                          {stealer.topShare}% share
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Compact Cannibalisation Share Bar */}
                  {stealer && (
                    <div
                      className="vs-bar cl-bar"
                      title={stealer.top3
                        .map((x) => `${x.p}: ${x.pct}%`)
                        .join(" · ")}
                    >
                      {stealer.top3.map((p, idx) => (
                        <div
                          key={p.p}
                          className={`vs-seg vs-seg-${idx + 1}`}
                          style={{
                            width: `${Math.max(4, p.pct)}%`,
                            background: baseColor,
                            opacity: idx === 0 ? 1 : idx === 1 ? 0.58 : 0.3,
                          }}
                        />
                      ))}
                      {stealer.restPct > 0 && (
                        <div
                          className="vs-seg-rest"
                          style={{ width: `${stealer.restPct}%` }}
                        />
                      )}
                    </div>
                  )}

                  {/* Expand Toggle for #2 & #3 Teammates */}
                  {top && (
                    <button
                      type="button"
                      className="cl-expand-btn"
                      aria-expanded={isOpen}
                      onClick={() =>
                        setOpenClubs((prev) => ({
                          ...prev,
                          [club]: !prev[club],
                        }))
                      }
                    >
                      <span>
                        {next2.length
                          ? isOpen
                            ? "Hide teammates"
                            : `Teammates (${stealer?.playerCount || item.list.length} polled)`
                          : "1 player polled"}
                      </span>
                      <span className="chev">&#9662;</span>
                    </button>
                  )}

                  {isOpen && top && (
                    <div className="cl-body">
                      {[top, ...next2].map((p, idx) => {
                        const shareRec = stealer?.top3?.[idx];
                        const behind = idx === 0 ? 0 : Math.max(0, top.tot - p.tot);
                        return (
                          <div key={p.p} className="cl-mate-row">
                            <button
                              type="button"
                              className="link-btn cl-mate-who"
                              onClick={() => onOpenPlayer(p.p)}
                            >
                              <span
                                className="vs-dot"
                                style={{
                                  background: baseColor,
                                  opacity: idx === 0 ? 1 : idx === 1 ? 0.58 : 0.3,
                                }}
                              />
                              <strong
                                style={{
                                  color: idx === 0 ? "var(--gold)" : "var(--mut)",
                                  fontSize: 11,
                                }}
                              >
                                #{idx + 1}
                              </strong>
                              <span className="name-full">{p.p}</span>
                              <span className="name-short">
                                {shortPlayerName(p.p)}
                              </span>
                            </button>
                            <span className="cl-mate-nums">
                              <strong>{formatVotes(p.tot, true)}v</strong>
                              {idx > 0 && (
                                <span className="cl-mate-diff">
                                  {behind < 0.05
                                    ? "tied"
                                    : `-${formatVotes(behind, true)}`}
                                </span>
                              )}
                              {shareRec && (
                                <span className="sub" style={{ fontSize: 10.5 }}>
                                  ({shareRec.pct}%)
                                </span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleCard>
    </section>
  );
}
