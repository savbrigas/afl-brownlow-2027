import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { CONFIG, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { buildSeasonBrownlowRatings } from "../lib/brownlowRatingCore";
import { formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";

const HistoricalBrownlowScoreView = lazy(() =>
  import("./HistoricalBrownlowScoreView").then((m) => ({
    default: m.HistoricalBrownlowScoreView,
  }))
);

const SORTED_CLUBS = Object.keys(CONFIG.CLUBS).sort((a, b) =>
  clubName(a).localeCompare(clubName(b))
);

export function BrownlowScoreHubSection({
  matchStats = {},
  predictions = {},
  watchlist = [],
  syncingMatchStats = false,
  loadingAllMatchStats = false,
  onEnsureAllMatchStats,
  onSyncMatchStats,
  onOpenPlayer,
  onOpenClub,
  onOpenMatchStats,
  onGoFixtures,
}) {
  const [eraOverride, setEraOverride] = useState(null); // null -> auto ("2027" if synced else "alltime")
  const [hubView, setHubView] = useState("performances"); // "performances" | "players" | "clubs" | "radar"
  const [clubFilter, setClubFilter] = useState("ALL");
  const [roundFilter, setRoundFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL"); // "ALL" | "M" | "K" | "S" | "R" | "D"
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [radarSource, setRadarSource] = useState("Consensus");
  const [votesFilter, setVotesFilter] = useState("all"); // "all" | "polled" | "bog" | "snubs"
  const [contextFilter, setContextFilter] = useState("all"); // "all" | "wins" | "losses" | "close" | "lowscore" | "bags" | "30d"
  const [tierFilter, setTierFilter] = useState("all"); // "all" | "elite" | "strong"
  const [sortBy, setSortBy] = useState("rating"); // "rating" | "di" | "gl" | "tk" | "votes"
  const [search, setSearch] = useState("");
  const [minGames, setMinGames] = useState(1);
  const [limit, setLimit] = useState(40);

  const watchSet = useMemo(() => new Set(watchlist || []), [watchlist]);

  const seasonBL = useMemo(
    () => buildSeasonBrownlowRatings(matchStats, predictions),
    [matchStats, predictions]
  );

  const era = eraOverride || (seasonBL.hasData ? "2027" : "alltime");

  useEffect(() => {
    if (seasonBL.summaryOnlyCount > 0 && onEnsureAllMatchStats) {
      onEnsureAllMatchStats();
    }
  }, [seasonBL.summaryOnlyCount, onEnsureAllMatchStats]);

  const syncedRounds = useMemo(() => {
    const set = new Set();
    seasonBL.performances.forEach((p) => set.add(p.round));
    return [...set].sort((a, b) => a - b);
  }, [seasonBL.performances]);

  const filteredPerformances = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = seasonBL.performances.filter((p) => {
      if (clubFilter !== "ALL" && p.club !== clubFilter) return false;
      if (roundFilter !== "ALL" && p.round !== Number(roundFilter)) return false;
      if (roleFilter !== "ALL" && p.role !== roleFilter) return false;
      if (watchlistOnly && !watchSet.has(p.player)) return false;
      if (votesFilter === "polled" && p.consensusVotes < 0.5) return false;
      if (votesFilter === "bog" && p.consensusVotes < 2.5) return false;
      if (votesFilter === "snubs" && !p.isSnub) return false;
      if (contextFilter === "wins" && !p.isWinner) return false;
      if (contextFilter === "losses" && !p.isLoser) return false;
      if (contextFilter === "close" && (p.margin > 18 || p.totalMatchPts <= 0)) {
        return false;
      }
      if (
        contextFilter === "lowscore" &&
        (p.totalMatchPts <= 0 || p.totalMatchPts >= 145)
      ) {
        return false;
      }
      if (contextFilter === "bags" && p.gl < 4) return false;
      if (contextFilter === "30d" && p.di < 30) return false;
      if (tierFilter === "elite" && p.rating < 85) return false;
      if (tierFilter === "strong" && p.rating < 74) return false;
      if (q && !p.player.toLowerCase().includes(q)) return false;
      return true;
    });

    if (sortBy === "di") {
      return [...list].sort((a, b) => b.di - a.di || b.ratingExact - a.ratingExact);
    }
    if (sortBy === "gl") {
      return [...list].sort(
        (a, b) => b.gl - a.gl || b.bh - a.bh || b.ratingExact - a.ratingExact
      );
    }
    if (sortBy === "tk") {
      return [...list].sort((a, b) => b.tk - a.tk || b.ratingExact - a.ratingExact);
    }
    if (sortBy === "votes") {
      return [...list].sort(
        (a, b) => b.consensusVotes - a.consensusVotes || b.ratingExact - a.ratingExact
      );
    }
    return list;
  }, [
    seasonBL.performances,
    clubFilter,
    roundFilter,
    roleFilter,
    watchlistOnly,
    watchSet,
    votesFilter,
    contextFilter,
    tierFilter,
    sortBy,
    search,
  ]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return seasonBL.playerLeaderboard.filter((pl) => {
      if (clubFilter !== "ALL" && pl.club !== clubFilter) return false;
      if (roleFilter !== "ALL" && pl.role !== roleFilter) return false;
      if (watchlistOnly && !watchSet.has(pl.player)) return false;
      if (pl.games < minGames) return false;
      if (q && !pl.player.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [seasonBL.playerLeaderboard, clubFilter, roleFilter, watchlistOnly, watchSet, minGames, search]);

  const topSingleGame = seasonBL.performances[0] || null;
  const multiGameMin = syncedRounds.length >= 2 ? 2 : 1;
  const topAvgPlayer = useMemo(
    () =>
      seasonBL.playerLeaderboard.find((p) => p.games >= multiGameMin) ||
      seasonBL.playerLeaderboard[0] ||
      null,
    [seasonBL.playerLeaderboard, multiGameMin]
  );
  const mostElitePlayer = useMemo(() => {
    const withElite = seasonBL.playerLeaderboard.filter((p) => p.eliteCount > 0);
    if (!withElite.length) return null;
    return [...withElite].sort(
      (a, b) =>
        b.eliteCount - a.eliteCount ||
        b.avgExact - a.avgExact ||
        b.peakRating - a.peakRating
    )[0];
  }, [seasonBL.playerLeaderboard]);
  const topClub = seasonBL.clubLeaderboard[0] || null;

  const snubCount = useMemo(
    () => seasonBL.performances.filter((p) => p.isSnub).length,
    [seasonBL.performances]
  );
  const eliteTotalCount = useMemo(
    () => seasonBL.performances.filter((p) => p.rating >= 85).length,
    [seasonBL.performances]
  );

  const hasFiltersActive =
    clubFilter !== "ALL" ||
    roundFilter !== "ALL" ||
    roleFilter !== "ALL" ||
    watchlistOnly ||
    votesFilter !== "all" ||
    contextFilter !== "all" ||
    tierFilter !== "all" ||
    Boolean(search.trim());

  const resetFilters = () => {
    hapticTap(6);
    setClubFilter("ALL");
    setRoundFilter("ALL");
    setRoleFilter("ALL");
    setWatchlistOnly(false);
    setVotesFilter("all");
    setContextFilter("all");
    setTierFilter("all");
    setSearch("");
    setSortBy("rating");
  };

  const eraBar = (
    <div className="bl-era-bar">
      <div className="seg" role="tablist" aria-label="Brownlow Score Hub era">
        <button
          type="button"
          role="tab"
          aria-selected={era === "2027"}
          className={era === "2027" ? "active" : ""}
          onClick={() => {
            hapticTap(6);
            setEraOverride("2027");
          }}
        >
          2027 Season
          {seasonBL.syncedMatchesCount > 0 && (
            <span className="pill-cnt">{seasonBL.syncedMatchesCount}g</span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={era === "alltime"}
          className={era === "alltime" ? "active" : ""}
          onClick={() => {
            hapticTap(6);
            setEraOverride("alltime");
          }}
        >
          ★ All-Time (2016–2026)
        </button>
      </div>
      <span className="sub" style={{ fontSize: 11.5 }}>
        {era === "alltime"
          ? "11 AFL seasons · 2,169 H&A matches"
          : seasonBL.hasData
          ? `Live 2027 box scores (${seasonBL.syncedMatchesCount} synced)`
          : "Sync 2027 games or explore All-Time (2016–2026)"}
      </span>
    </div>
  );

  if (era === "alltime") {
    return (
      <div className="bl-hub-wrap">
        {eraBar}
        <Suspense
          fallback={
            <div className="card" style={{ padding: 24, textAlign: "center" }}>
              <span className="sub">Loading 2016–2026 All-Time Brownlow Scores...</span>
            </div>
          }
        >
          <HistoricalBrownlowScoreView
            onOpenPlayer={onOpenPlayer}
            onOpenClub={onOpenClub}
          />
        </Suspense>
      </div>
    );
  }

  if (!seasonBL.hasData) {
    return (
      <div className="bl-hub-wrap">
        {eraBar}
        <div className="card empty-state">
          <div className="bc-kicker" style={{ marginBottom: 4 }}>
            FOTMOB-STYLE 0–100 MATCH RATINGS
          </div>
          <h3>
            {loadingAllMatchStats
              ? "Loading synced match box scores..."
              : "No 2027 match box scores synced yet"}
          </h3>
          <p className="sub" style={{ maxWidth: 520, margin: "6px auto 14px" }}>
            The Brownlow Score Hub ranks every player performance of the 2027
            season out of 100 — weighting disposals, low-scoring goal scarcity,
            clutch margins, team scoring share &amp; winning-team impact. Sync
            any round of match stats or explore the 2016–2026 All-Time archive.
          </p>
          <div className="empty-actions">
            <button
              type="button"
              className="btn btn-p"
              onClick={() => {
                hapticTap(8);
                setEraOverride("alltime");
              }}
            >
              ★ Explore All-Time (2016–2026)
            </button>
            {onSyncMatchStats && (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={syncingMatchStats}
                  onClick={() => {
                    hapticTap(10);
                    onSyncMatchStats(
                      FIXTURES.filter((m) => m.r === 1),
                      "2027",
                      "Round 1"
                    );
                  }}
                >
                  {syncingMatchStats ? "Syncing..." : "↻ Sync Round 1 (2027)"}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={syncingMatchStats}
                  onClick={() => {
                    hapticTap(10);
                    onSyncMatchStats(
                      FIXTURES.filter((m) => m.r <= 2),
                      "preview2026",
                      "Rounds 1–2 Preview"
                    );
                  }}
                >
                  Load 2026 Preview Stats (R1–R2)
                </button>
              </>
            )}
            {onGoFixtures && (
              <button type="button" className="btn" onClick={onGoFixtures}>
                Go to Fixtures
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bl-hub-wrap">
      {eraBar}
      {loadingAllMatchStats && (
        <div className="notice-banner" style={{ marginBottom: 4 }}>
          <span>Hydrating full box scores from cloud sync...</span>
        </div>
      )}

      {/* Top 4 Broadcast KPI Cards */}
      <div className="kpi-grid">
        <div
          className="kpi clickable-row"
          onClick={() =>
            topSingleGame &&
            (onOpenMatchStats
              ? onOpenMatchStats(topSingleGame.match)
              : onOpenPlayer?.(topSingleGame.player))
          }
        >
          <div className="kpi-lbl">Best Game of the Year</div>
          <div className="kpi-val bl-kpi-val">
            {topSingleGame && (
              <span className={`bl-score-pill tier-${topSingleGame.tier}`}>
                {topSingleGame.rating}
              </span>
            )}
            <span className="bl-kpi-name">
              {topSingleGame ? shortPlayerName(topSingleGame.player) : "—"}
            </span>
          </div>
          <div className="kpi-sub">
            {topSingleGame ? (
              <>
                <ClubBadge code={topSingleGame.club} showCode={false} /> R
                {topSingleGame.round} vs {topSingleGame.opp} &middot;{" "}
                {topSingleGame.di}D {topSingleGame.gl}.{topSingleGame.bh}
              </>
            ) : (
              "—"
            )}
          </div>
        </div>

        <div
          className="kpi clickable-row"
          onClick={() => topAvgPlayer && onOpenPlayer?.(topAvgPlayer.player)}
        >
          <div className="kpi-lbl">Season Avg BL Leader</div>
          <div className="kpi-val bl-kpi-val">
            {topAvgPlayer && (
              <span className={`bl-score-pill tier-${topAvgPlayer.avgTier}`}>
                {topAvgPlayer.avgRating}
              </span>
            )}
            <span className="bl-kpi-name">
              {topAvgPlayer ? shortPlayerName(topAvgPlayer.player) : "—"}
            </span>
          </div>
          <div className="kpi-sub">
            {topAvgPlayer ? (
              <>
                <ClubBadge code={topAvgPlayer.club} showCode={false} />{" "}
                {topAvgPlayer.games}g &middot; Peak {topAvgPlayer.peakRating}{" "}
                &middot; {topAvgPlayer.eliteCount} Elite
              </>
            ) : (
              "—"
            )}
          </div>
        </div>

        <div
          className="kpi clickable-row"
          onClick={() =>
            mostElitePlayer && onOpenPlayer?.(mostElitePlayer.player)
          }
        >
          <div className="kpi-lbl">Most Elite (85+) Games</div>
          <div className="kpi-val bl-kpi-val">
            <strong>{mostElitePlayer ? mostElitePlayer.eliteCount : 0}</strong>
            <span className="bl-kpi-name">
              {mostElitePlayer ? shortPlayerName(mostElitePlayer.player) : "—"}
            </span>
          </div>
          <div className="kpi-sub">
            {eliteTotalCount} total Elite (85+) performances across{" "}
            {seasonBL.syncedMatchesCount} synced games
          </div>
        </div>

        <div
          className="kpi clickable-row"
          onClick={() => topClub && onOpenClub?.(topClub.club)}
        >
          <div className="kpi-lbl">#1 Aggregated Club BL</div>
          <div className="kpi-val bl-kpi-val">
            {topClub && (
              <span className={`bl-score-pill tier-${topClub.aggTier}`}>
                {topClub.aggClubRating}
              </span>
            )}
            <span className="bl-kpi-name">
              {topClub ? topClub.name : "—"}
            </span>
          </div>
          <div className="kpi-sub">
            {topClub ? (
              <>
                <ClubBadge code={topClub.club} showCode={false} /> Squad Avg{" "}
                <strong>{topClub.avgPlayerRating}</strong> &middot;{" "}
                {topClub.eliteCount} Elite
              </>
            ) : (
              "—"
            )}
          </div>
        </div>
      </div>

      {/* Hub Sub-View Switcher */}
      <div className="bl-hub-toolbar">
        <div className="seg" aria-label="Brownlow Score Hub views">
          <button
            type="button"
            className={hubView === "performances" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setHubView("performances");
            }}
          >
            Best Performances{" "}
            <span className="pill-cnt">{seasonBL.performances.length}</span>
          </button>
          <button
            type="button"
            className={hubView === "players" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setHubView("players");
            }}
          >
            Player Season Avg{" "}
            <span className="pill-cnt">{seasonBL.playerLeaderboard.length}</span>
          </button>
          <button
            type="button"
            className={hubView === "clubs" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setHubView("clubs");
            }}
          >
            Club BL Ratings{" "}
            <span className="pill-cnt">{seasonBL.clubLeaderboard.length}</span>
          </button>
          <button
            type="button"
            className={hubView === "radar" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setHubView("radar");
            }}
          >
            Snub &amp; Overrated
          </button>
        </div>

        <span className="sub" style={{ fontSize: 11.5 }}>
          {seasonBL.syncedMatchesCount} synced match
          {seasonBL.syncedMatchesCount === 1 ? "" : "es"} (R
          {syncedRounds[0]}
          {syncedRounds.length > 1
            ? `–R${syncedRounds[syncedRounds.length - 1]}`
            : ""}
          )
        </span>
      </div>

      {/* ============================================================
          VIEW 1: BEST SINGLE-GAME PERFORMANCES OF THE YEAR
          ============================================================ */}
      {hubView === "performances" && (
        <div className="card">
          <div className="ch">
            <div>
              <div className="bc-kicker" style={{ marginBottom: 2 }}>
                MATCH RATING LEADERBOARD
              </div>
              <h3>Best Performances of 2027 (0–100)</h3>
              <p className="sub">
                Every synced player performance ranked by Brownlow Match Rating
                &middot; tap a player for profile or match badge for full box
                score.
              </p>
            </div>
            {hasFiltersActive && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={resetFilters}
              >
                Reset Filters
              </button>
            )}
          </div>

          {/* Rich Filter Controls */}
          <div className="bl-filter-panel">
            <div className="bl-filter-row">
              <input
                type="search"
                className="inp"
                style={{ width: 155, fontSize: 12.5 }}
                placeholder="Search player..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search player performances"
              />

              <select
                className="sel"
                style={{ width: "auto", minWidth: 125, fontSize: 12.5 }}
                value={clubFilter}
                onChange={(e) => setClubFilter(e.target.value)}
                aria-label="Filter by club"
              >
                <option value="ALL">All Clubs</option>
                {SORTED_CLUBS.map((c) => (
                  <option key={c} value={c}>
                    {clubName(c)}
                  </option>
                ))}
              </select>

              <select
                className="sel"
                style={{ width: "auto", minWidth: 105, fontSize: 12.5 }}
                value={roundFilter}
                onChange={(e) => setRoundFilter(e.target.value)}
                aria-label="Filter by round"
              >
                <option value="ALL">All Rounds</option>
                {syncedRounds.map((r) => (
                  <option key={r} value={r}>
                    Round {r}
                  </option>
                ))}
              </select>

              <select
                className="sel"
                style={{ width: "auto", minWidth: 115, fontSize: 12.5 }}
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filter by position role"
              >
                <option value="ALL">All Roles</option>
                <option value="M">Midfielders</option>
                <option value="K">Key Forwards</option>
                <option value="S">Small/Med Fwds</option>
                <option value="R">Rucks</option>
                <option value="D">Defenders</option>
              </select>

              <select
                className="sel"
                style={{ width: "auto", minWidth: 120, fontSize: 12.5 }}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label="Sort performances"
              >
                <option value="rating">Sort: BL Score</option>
                <option value="votes">Sort: Brownlow Votes</option>
                <option value="di">Sort: Disposals</option>
                <option value="gl">Sort: Goals</option>
                <option value="tk">Sort: Tackles</option>
              </select>
            </div>

            {/* Dot-Coded Quick Filter Pills: Votes & Game Context */}
            <div className="bl-pill-filters">
              <div className="seg dot-seg" aria-label="Filter by Brownlow votes">
                {[
                  { id: "all", label: "All Games", dot: null },
                  { id: "polled", label: "Polled Votes", dot: "dot-ok" },
                  { id: "bog", label: "3v BOGs", dot: "dot-gold" },
                  {
                    id: "snubs",
                    label: "Snubbed (78+, 0v)",
                    dot: "dot-warn",
                    cnt: snubCount,
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={votesFilter === opt.id ? "active" : ""}
                    onClick={() => {
                      hapticTap(5);
                      setVotesFilter(opt.id);
                    }}
                  >
                    {opt.dot && (
                      <span
                        className={`pill-dot ${opt.dot}`}
                        aria-hidden="true"
                      />
                    )}
                    <span>{opt.label}</span>
                    {opt.cnt != null && (
                      <span className="pill-cnt">{opt.cnt}</span>
                    )}
                  </button>
                ))}
              </div>

              <div className="bl-ctx-chips" aria-label="Filter by game context">
                {[
                  { id: "all", label: "All Contexts" },
                  { id: "wins", label: "Winning Side" },
                  { id: "losses", label: "Losing Gems" },
                  { id: "close", label: "Close ≤18pts" },
                  { id: "lowscore", label: "Low-Scoring Slogs" },
                  { id: "bags", label: "4+ Goals" },
                  { id: "30d", label: "30+ Disposals" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`lb-mob-sort-btn ${
                      contextFilter === opt.id ? "active" : ""
                    }`}
                    onClick={() => {
                      hapticTap(5);
                      setContextFilter(opt.id);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}

                <button
                  type="button"
                  className={`lb-mob-sort-btn ${
                    tierFilter === "elite" ? "active" : ""
                  }`}
                  onClick={() => {
                    hapticTap(5);
                    setTierFilter((t) => (t === "elite" ? "all" : "elite"));
                  }}
                >
                  ★ Elite 85+
                </button>

                {watchSet.size > 0 && (
                  <button
                    type="button"
                    className={`lb-mob-sort-btn watch-pill-btn ${
                      watchlistOnly ? "active" : ""
                    }`}
                    onClick={() => {
                      hapticTap(5);
                      setWatchlistOnly((w) => !w);
                    }}
                  >
                    ★ Watchlist ({watchSet.size})
                  </button>
                )}
              </div>
            </div>
          </div>

          {filteredPerformances.length === 0 ? (
            <p className="sub" style={{ padding: "18px 0", textAlign: "center" }}>
              No performances match these filters.{" "}
              <button
                type="button"
                className="rbr-link-btn"
                onClick={resetFilters}
              >
                Clear filters
              </button>
            </p>
          ) : (
            <>
              <div className="bl-perf-list" role="list">
                {filteredPerformances.slice(0, limit).map((perf, idx) => {
                  const rankCls =
                    idx === 0
                      ? "st-rank-1"
                      : idx <= 4
                      ? "st-rank-top5"
                      : idx <= 9
                      ? "st-rank-top10"
                      : "";
                  const isLowScore =
                    perf.totalMatchPts > 0 && perf.totalMatchPts < 145;
                  const isClose = perf.totalMatchPts > 0 && perf.margin <= 18;
                  return (
                    <div
                      key={perf.id}
                      role="listitem"
                      className={`bl-perf-row ${idx === 0 ? "is-top" : ""}`}
                    >
                      <span className={`st-rank ${rankCls}`}>{idx + 1}</span>
                      <span
                        className={`bl-score-pill tier-${perf.tier}`}
                        title={`Brownlow Match Rating: ${perf.rating}/100 · ${perf.breakdown}`}
                      >
                        {perf.rating}
                      </span>

                      <div className="bl-perf-main">
                        <div className="bl-perf-top">
                          <button
                            type="button"
                            className="bl-perf-player"
                            onClick={() => onOpenPlayer?.(perf.player)}
                          >
                            <ClubBadge code={perf.club} showCode={false} />
                            <strong title={perf.player}>
                              <span className="name-full">{perf.player}</span>
                              <span className="name-short">
                                {shortPlayerName(perf.player)}
                              </span>
                            </strong>
                          </button>

                          <span className="bl-role-tag">{perf.roleLabel}</span>

                          <button
                            type="button"
                            className="bl-perf-match-btn"
                            onClick={() => onOpenMatchStats?.(perf.match)}
                            title={`Open ${perf.scoreText} Match Stats`}
                          >
                            R{perf.round} {perf.isHome ? "vs" : "@"} {perf.opp}
                            {perf.isWinner && (
                              <span className="bl-res-tag is-w">
                                W+{perf.margin}
                              </span>
                            )}
                            {perf.isLoser && (
                              <span className="bl-res-tag is-l">
                                L-{perf.margin}
                              </span>
                            )}
                          </button>
                        </div>

                        <div className="bl-perf-stats">
                          <span>
                            <strong>{perf.di}</strong>D ({perf.ki}K {perf.hb}H)
                          </span>
                          {perf.gl > 0 || perf.bh > 0 ? (
                            <span>
                              <strong>
                                {perf.gl}.{perf.bh}
                              </strong>{" "}
                              G.B
                            </span>
                          ) : null}
                          <span>
                            <strong>{perf.tk}</strong>T
                          </span>
                          {perf.cl > 0 && (
                            <span>
                              <strong>{perf.cl}</strong>CL
                            </span>
                          )}
                          {perf.mk > 0 && (
                            <span className="proj-hide-xs">
                              <strong>{perf.mk}</strong>M
                            </span>
                          )}
                          {isLowScore && (
                            <span className="bl-ctx-pill">Low-Scoring</span>
                          )}
                          {isClose && (
                            <span className="bl-ctx-pill">Clutch</span>
                          )}
                        </div>
                      </div>

                      <div className="bl-perf-right">
                        {perf.matchHasVotes ? (
                          perf.consensusVotes > 0 ? (
                            <span
                              className={`pill ${
                                perf.consensusVotes >= 2.5
                                  ? "p-warn"
                                  : "p-ok"
                              }`}
                              style={{ fontSize: 11, padding: "2px 7px" }}
                              title="Consensus Brownlow votes polled in this match"
                            >
                              {formatVotes(perf.consensusVotes, true)}v
                            </span>
                          ) : perf.isSnub ? (
                            <span
                              className="pill p-err"
                              style={{ fontSize: 10.5, padding: "2px 6px" }}
                              title="Rated 78+ out of 100 but received 0 consensus votes!"
                            >
                              0v Snub
                            </span>
                          ) : (
                            <span className="sub" style={{ fontSize: 11 }}>
                              0v
                            </span>
                          )
                        ) : (
                          <span className="sub" style={{ fontSize: 10.5 }}>
                            Untipped
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredPerformances.length > limit && (
                <div style={{ textAlign: "center", marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setLimit((n) => n + 40)}
                  >
                    Show More ({filteredPerformances.length - limit} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ============================================================
          VIEW 2: PLAYER SEASON AVERAGE BROWNLOW RATING LEADERS
          ============================================================ */}
      {hubView === "players" && (
        <div className="card">
          <div className="ch">
            <div>
              <div className="bc-kicker" style={{ marginBottom: 2 }}>
                CONSISTENCY &amp; CEILING
              </div>
              <h3>Season Average Brownlow Score (0–100)</h3>
              <p className="sub">
                Players ranked by average match rating across all synced games
                &middot; tap any player for full profile.
              </p>
            </div>
            <div className="bar-group" style={{ gap: 6 }}>
              <input
                type="search"
                className="inp"
                style={{ width: 145, fontSize: 12 }}
                placeholder="Search player..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="sel"
                style={{ width: "auto", fontSize: 12 }}
                value={clubFilter}
                onChange={(e) => setClubFilter(e.target.value)}
              >
                <option value="ALL">All Clubs</option>
                {SORTED_CLUBS.map((c) => (
                  <option key={c} value={c}>
                    {clubName(c)}
                  </option>
                ))}
              </select>
              {syncedRounds.length >= 2 && (
                <div className="seg" aria-label="Minimum games played">
                  {[1, 2, 3].map((mg) => (
                    <button
                      key={mg}
                      type="button"
                      className={minGames === mg ? "active" : ""}
                      onClick={() => setMinGames(mg)}
                    >
                      {mg}+g
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="st-ladder" role="list">
            <div className="st-ladder-head" aria-hidden="true">
              <span className="st-lh-rank">#</span>
              <span className="st-lh-player">PLAYER</span>
              <span className="st-lh-right">
                <span className="st-lh-pace">PEAK</span>
                <span className="st-lh-pace">85+</span>
                <span className="st-lh-votes">AVG BL</span>
              </span>
            </div>
            {filteredPlayers.slice(0, 50).map((pl, idx) => {
              const rankCls =
                idx === 0
                  ? "st-rank-1"
                  : idx <= 4
                  ? "st-rank-top5"
                  : idx <= 9
                  ? "st-rank-top10"
                  : "";
              return (
                <div
                  key={pl.player}
                  role="listitem"
                  tabIndex={0}
                  className="st-row"
                  onClick={() => onOpenPlayer?.(pl.player)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenPlayer?.(pl.player);
                    }
                  }}
                >
                  <span className={`st-rank ${rankCls}`}>{idx + 1}</span>
                  <ClubBadge code={pl.club} showCode={false} />
                  <div className="st-who">
                    <div className="st-name-line">
                      <strong className="st-name" title={pl.player}>
                        <span className="name-full">{pl.player}</span>
                        <span className="name-short">
                          {shortPlayerName(pl.player)}
                        </span>
                      </strong>
                      <span className="sub" style={{ fontSize: 11 }}>
                        {pl.games}g &middot; {pl.avgDi}D
                        {pl.totalConsensusVotes > 0
                          ? ` · ${formatVotes(pl.totalConsensusVotes, true)}v`
                          : ""}
                      </span>
                    </div>
                  </div>
                  <div className="st-right">
                    <span className="st-ladder-pace">{pl.peakRating}</span>
                    <span className="st-ladder-pace">{pl.eliteCount}</span>
                    <span
                      className={`bl-score-pill tier-${pl.avgTier}`}
                      title={`Avg ${pl.avgRating}/100 · Peak ${pl.peakRating}/100 · ${pl.eliteCount} Elite games`}
                    >
                      {pl.avgRating}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================
          VIEW 3: CLUB AGGREGATED BROWNLOW RATINGS
          ============================================================ */}
      {hubView === "clubs" && (
        <div className="card">
          <div className="ch">
            <div>
              <div className="bc-kicker" style={{ marginBottom: 2 }}>
                TEAM PERFORMANCE ANALYTICS
              </div>
              <h3>Club Aggregated Brownlow Ratings (0–100)</h3>
              <p className="sub">
                Each club&apos;s aggregated match rating blends Top-5 star
                power (55%), Top-8 core (25%) &amp; full-squad average (20%).
                Tap any club to open its Vote Depth Chart.
              </p>
            </div>
          </div>

          <div className="st-ladder" role="list">
            <div className="st-ladder-head" aria-hidden="true">
              <span className="st-lh-rank">#</span>
              <span className="st-lh-player">CLUB</span>
              <span className="st-lh-right">
                <span className="st-lh-pace">TOP 5</span>
                <span className="st-lh-pace">SQUAD</span>
                <span className="st-lh-pace">85+</span>
                <span className="st-lh-votes">CLUB BL</span>
              </span>
            </div>
            {seasonBL.clubLeaderboard.map((cRec, idx) => {
              const rankCls =
                idx === 0
                  ? "st-rank-1"
                  : idx <= 4
                  ? "st-rank-top5"
                  : idx <= 9
                  ? "st-rank-top10"
                  : "";
              return (
                <div
                  key={cRec.club}
                  role="listitem"
                  tabIndex={0}
                  className="st-row"
                  onClick={() => onOpenClub?.(cRec.club)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onOpenClub?.(cRec.club);
                    }
                  }}
                >
                  <span className={`st-rank ${rankCls}`}>{idx + 1}</span>
                  <ClubBadge code={cRec.club} showCode={false} />
                  <div className="st-who">
                    <div className="st-name-line">
                      <strong className="st-name">{cRec.name}</strong>
                      <span className="sub" style={{ fontSize: 11 }}>
                        {cRec.games}g ({cRec.wins}W–{cRec.games - cRec.wins}L)
                        {cRec.bestPerf
                          ? ` · Peak: ${shortPlayerName(
                              cRec.bestPerf.player
                            )} (${cRec.bestPerf.rating})`
                          : ""}
                      </span>
                    </div>
                  </div>
                  <div className="st-right">
                    <span className="st-ladder-pace">{cRec.top5AvgRating}</span>
                    <span className="st-ladder-pace">
                      {cRec.avgPlayerRating}
                    </span>
                    <span className="st-ladder-pace">{cRec.eliteCount}</span>
                    <span
                      className={`bl-score-pill tier-${cRec.aggTier}`}
                      title={`Club Aggregated BL: ${cRec.aggClubRating}/100 · Top-5 Avg ${cRec.top5AvgRating} · Squad Avg ${cRec.avgPlayerRating}`}
                    >
                      {cRec.aggClubRating}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================
          VIEW 4: #2 CREW VS BL MODEL "SNUB & OVERRATED" RADAR
          ============================================================ */}
      {hubView === "radar" && (() => {
        const activeRadar = seasonBL.snubRadar?.[radarSource] || {
          underVoted: [],
          overVoted: [],
          hasData: false,
        };
        return (
          <div className="card">
            <div className="ch">
              <div>
                <div className="bc-kicker" style={{ marginBottom: 2 }}>
                  CREW VS 0–100 BL MODEL DELTA
                </div>
                <h3>Snub &amp; Overrated Radar</h3>
                <p className="sub">
                  Compares actual votes given against BL-model expected votes
                  (#1=3v, #2=2v, #3=1v) across all synced &amp; tipped 2027 games.
                </p>
              </div>
              <div className="seg" aria-label="Choose tipster for radar">
                {["Consensus", ...CONFIG.USERS].map((src) => (
                  <button
                    key={src}
                    type="button"
                    className={radarSource === src ? "active" : ""}
                    onClick={() => {
                      hapticTap(5);
                      setRadarSource(src);
                    }}
                  >
                    {src}
                  </button>
                ))}
              </div>
            </div>

            {!activeRadar.hasData ? (
              <p className="sub" style={{ padding: "18px 0", textAlign: "center" }}>
                No tipped &amp; synced matches for <strong>{radarSource}</strong> yet.
              </p>
            ) : (
              <div className="radar-split-grid">
                <div className="radar-col">
                  <div className="radar-col-head is-snub">
                    <strong>Most Snubbed (Under-Voted vs BL)</strong>
                    <span className="sub" style={{ fontSize: 11 }}>
                      Stats say more votes
                    </span>
                  </div>
                  {activeRadar.underVoted.length === 0 ? (
                    <p className="sub" style={{ fontSize: 12 }}>
                      No notable snubs recorded yet.
                    </p>
                  ) : (
                    <div className="bl-perf-list">
                      {activeRadar.underVoted.map((r) => (
                        <button
                          key={`snub-${r.player}`}
                          type="button"
                          className="radar-row"
                          onClick={() => onOpenPlayer?.(r.player)}
                        >
                          <span className="radar-who">
                            <ClubBadge code={r.club} showCode={false} />
                            <strong>{shortPlayerName(r.player)}</strong>
                            {r.snubs78 > 0 && (
                              <span className="pill p-err" style={{ fontSize: 10, padding: "1px 5px" }}>
                                {r.snubs78}× 78+ 0v
                              </span>
                            )}
                          </span>
                          <span className="radar-nums">
                            <span className="sub" style={{ fontSize: 11 }}>
                              {r.actualVotes}v vs {r.modelVotes}v BL
                            </span>
                            <span className="pill p-err" style={{ fontSize: 11, padding: "2px 6px" }}>
                              {r.diff}v
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="radar-col">
                  <div className="radar-col-head is-over">
                    <strong>Most Backed (Over-Voted vs BL)</strong>
                    <span className="sub" style={{ fontSize: 11 }}>
                      Eye test beats stats
                    </span>
                  </div>
                  {activeRadar.overVoted.length === 0 ? (
                    <p className="sub" style={{ fontSize: 12 }}>
                      No notable over-votes recorded yet.
                    </p>
                  ) : (
                    <div className="bl-perf-list">
                      {activeRadar.overVoted.map((r) => (
                        <button
                          key={`over-${r.player}`}
                          type="button"
                          className="radar-row"
                          onClick={() => onOpenPlayer?.(r.player)}
                        >
                          <span className="radar-who">
                            <ClubBadge code={r.club} showCode={false} />
                            <strong>{shortPlayerName(r.player)}</strong>
                            <span className="sub" style={{ fontSize: 11 }}>
                              Avg BL {r.avgBL}
                            </span>
                          </span>
                          <span className="radar-nums">
                            <span className="sub" style={{ fontSize: 11 }}>
                              {r.actualVotes}v vs {r.modelVotes}v BL
                            </span>
                            <span className="pill p-ok" style={{ fontSize: 11, padding: "2px 6px" }}>
                              +{r.diff}v
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
