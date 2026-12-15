import { useMemo, useState } from "react";
import { CONFIG, clubName } from "../data/config";
import {
  HISTORICAL_BL_CAREERS,
  HISTORICAL_BL_CLUB_SEASONS,
  HISTORICAL_BL_GAMES,
  HISTORICAL_BL_META,
  HISTORICAL_BL_SEASONS,
  HISTORICAL_BL_UMPIRE_RADAR,
  HISTORICAL_BL_YEAR_RECORDS,
} from "../data/historicalBrownlowScores";
import { PLAYER_TO_CLUB } from "../data/players";
import { ROLE_LABELS, getBrownlowRatingTier } from "../lib/brownlowRatingCore";
import { shortPlayerName } from "../lib/format";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";

const SORTED_CLUBS = Object.keys(CONFIG.CLUBS).sort((a, b) =>
  clubName(a).localeCompare(clubName(b))
);

const YEARS_DESC = Array.from(
  { length: HISTORICAL_BL_META.toYear - HISTORICAL_BL_META.fromYear + 1 },
  (_, i) => HISTORICAL_BL_META.toYear - i
);

const ALL_GAMES = HISTORICAL_BL_GAMES.map((g, idx) => ({
  id: `${g[2]}_${g[3]}_${g[5]}_${g[6]}_${g[4]}_${idx}`,
  exact: g[0],
  rating: g[1],
  tier: getBrownlowRatingTier(g[1]),
  season: g[2],
  round: g[3],
  player: g[4],
  club: g[5],
  opp: g[6],
  isHome: g[7] === 1,
  isWinner: g[8] === 1,
  isLoser: g[8] === -1,
  margin: g[9],
  totalPts: g[10],
  di: g[11],
  ki: g[12],
  hb: g[13],
  gl: g[14],
  bh: g[15],
  tk: g[16],
  cl: g[17],
  mk: g[18],
  votes: g[19],
  scoreText: g[20],
  role: g[21] || "M",
  roleLabel: ROLE_LABELS[g[21]] || "Midfielder",
  isSnub: g[19] === 0 && g[1] >= 78,
  isActive2027: Boolean(PLAYER_TO_CLUB[g[4]]),
}));

const UMPIRE_SNUBS = (HISTORICAL_BL_UMPIRE_RADAR?.snubs || []).map((r) => ({
  player: r[0],
  club: r[1],
  games: r[2],
  officialVotes: r[3],
  modelVotes: r[4],
  diff: r[5],
  snubs78: r[6],
  isActive2027: Boolean(PLAYER_TO_CLUB[r[0]]),
}));

const UMPIRE_FAVS = (HISTORICAL_BL_UMPIRE_RADAR?.favs || []).map((r) => ({
  player: r[0],
  club: r[1],
  games: r[2],
  officialVotes: r[3],
  modelVotes: r[4],
  diff: r[5],
  snubs78: r[6],
  isActive2027: Boolean(PLAYER_TO_CLUB[r[0]]),
}));

const ALL_SEASONS = HISTORICAL_BL_SEASONS.map((s) => ({
  id: `${s[0]}_${s[1]}`,
  season: s[0],
  player: s[1],
  club: s[2],
  games: s[3],
  avgRating: s[4],
  avgTier: getBrownlowRatingTier(Math.round(s[4])),
  peakRating: s[5],
  eliteCount: s[6],
  strongCount: s[7],
  votes: s[8],
  avgDi: s[9],
  totalGoals: s[10],
  isActive2027: Boolean(PLAYER_TO_CLUB[s[1]]),
}));

const ALL_CAREERS = HISTORICAL_BL_CAREERS.map((c) => ({
  player: c[0],
  club: c[1],
  games: c[2],
  avgRating: c[3],
  avgTier: getBrownlowRatingTier(Math.round(c[3])),
  peakRating: c[4],
  eliteCount: c[5],
  strongCount: c[6],
  votes: c[7],
  firstYr: c[8],
  lastYr: c[9],
  isActive2027: Boolean(PLAYER_TO_CLUB[c[0]]),
}));

const ALL_CLUB_SEASONS = HISTORICAL_BL_CLUB_SEASONS.map((c) => ({
  id: `${c[0]}_${c[1]}`,
  season: c[0],
  club: c[1],
  name: clubName(c[1]),
  aggClubRating: c[2],
  aggTier: getBrownlowRatingTier(Math.round(c[2])),
  top5AvgRating: c[3],
  avgPlayerRating: c[4],
  eliteCount: c[5],
  wins: c[6],
  losses: c[7],
  bestPlayer: c[8],
  bestRating: c[9],
}));

const ALL_YEAR_RECORDS = HISTORICAL_BL_YEAR_RECORDS.map((y) => ({
  season: y[0],
  eliteCount: y[1],
  topGamePlayer: y[2],
  topGameClub: y[3],
  topGameRating: y[4],
  topGameTier: getBrownlowRatingTier(y[4]),
  topGameRound: y[5],
  topGameOpp: y[6],
  topGameStats: y[7],
  topGameVotes: y[8],
  topSeasonPlayer: y[9],
  topSeasonClub: y[10],
  topSeasonAvg: y[11],
  topSeasonTier: getBrownlowRatingTier(Math.round(y[11])),
  topSeasonVotes: y[12],
  topClub: y[13],
  topClubAgg: y[14],
  topClubTier: getBrownlowRatingTier(Math.round(y[14])),
}));

export function HistoricalBrownlowScoreView({ onOpenPlayer, onOpenClub }) {
  const [subView, setSubView] = useState("games"); // "games" | "seasons" | "careers" | "radar" | "records"
  const [yearFilter, setYearFilter] = useState("ALL");
  const [clubFilter, setClubFilter] = useState("ALL");
  const [roleFilter, setRoleFilter] = useState("ALL"); // "ALL" | "M" | "K" | "S" | "R" | "D"
  const [votesFilter, setVotesFilter] = useState("all"); // "all" | "bog" | "minor" | "snubs"
  const [contextFilter, setContextFilter] = useState("all"); // "all" | "wins" | "losses" | "close" | "lowscore" | "bags" | "40d" | "90plus"
  const [sortBy, setSortBy] = useState("rating"); // "rating" | "di" | "gl" | "tk" | "cl" | "recent"
  const [careerSort, setCareerSort] = useState("avg"); // "avg" | "elite" | "votes"
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(40);

  const topGame = ALL_GAMES[0];
  const topSeason = ALL_SEASONS[0];
  const topEliteCareer = useMemo(
    () =>
      [...ALL_CAREERS].sort(
        (a, b) => b.eliteCount - a.eliteCount || b.avgRating - a.avgRating
      )[0],
    []
  );
  const topClubSeason = ALL_CLUB_SEASONS[0];

  const snubTotal = useMemo(
    () => ALL_GAMES.filter((g) => g.votes === 0).length,
    []
  );

  const handlePlayerClick = (playerName) => {
    hapticTap(6);
    if (PLAYER_TO_CLUB[playerName] && onOpenPlayer) {
      onOpenPlayer(playerName);
    } else {
      setSearch(playerName);
      setSubView("games");
    }
  };

  const filteredGames = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = ALL_GAMES.filter((g) => {
      if (yearFilter !== "ALL" && g.season !== Number(yearFilter)) return false;
      if (clubFilter !== "ALL" && g.club !== clubFilter) return false;
      if (roleFilter !== "ALL" && g.role !== roleFilter) return false;
      if (votesFilter === "bog" && g.votes !== 3) return false;
      if (votesFilter === "minor" && g.votes !== 2 && g.votes !== 1) return false;
      if (votesFilter === "snubs" && g.votes !== 0) return false;
      if (contextFilter === "wins" && !g.isWinner) return false;
      if (contextFilter === "losses" && !g.isLoser) return false;
      if (contextFilter === "close" && g.margin > 18) return false;
      if (contextFilter === "lowscore" && g.totalPts >= 145) return false;
      if (contextFilter === "bags" && g.gl < 5) return false;
      if (contextFilter === "40d" && g.di < 40) return false;
      if (contextFilter === "90plus" && g.rating < 90) return false;
      if (q && !g.player.toLowerCase().includes(q)) return false;
      return true;
    });

    if (sortBy === "di") {
      return [...list].sort((a, b) => b.di - a.di || b.exact - a.exact);
    }
    if (sortBy === "gl") {
      return [...list].sort(
        (a, b) => b.gl - a.gl || b.bh - a.bh || b.exact - a.exact
      );
    }
    if (sortBy === "tk") {
      return [...list].sort((a, b) => b.tk - a.tk || b.exact - a.exact);
    }
    if (sortBy === "cl") {
      return [...list].sort((a, b) => b.cl - a.cl || b.exact - a.exact);
    }
    if (sortBy === "recent") {
      return [...list].sort(
        (a, b) => b.season - a.season || b.round - a.round || b.exact - a.exact
      );
    }
    return list;
  }, [yearFilter, clubFilter, roleFilter, votesFilter, contextFilter, sortBy, search]);

  const filteredSeasons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_SEASONS.filter((s) => {
      if (yearFilter !== "ALL" && s.season !== Number(yearFilter)) return false;
      if (clubFilter !== "ALL" && s.club !== clubFilter) return false;
      if (q && !s.player.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [yearFilter, clubFilter, search]);

  const filteredCareers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = ALL_CAREERS.filter((c) => {
      if (clubFilter !== "ALL" && c.club !== clubFilter) return false;
      if (q && !c.player.toLowerCase().includes(q)) return false;
      return true;
    });
    if (careerSort === "elite") {
      return [...list].sort(
        (a, b) => b.eliteCount - a.eliteCount || b.avgRating - a.avgRating
      );
    }
    if (careerSort === "votes") {
      return [...list].sort(
        (a, b) => b.votes - a.votes || b.avgRating - a.avgRating
      );
    }
    return list;
  }, [clubFilter, search, careerSort]);

  const hasFiltersActive =
    yearFilter !== "ALL" ||
    clubFilter !== "ALL" ||
    votesFilter !== "all" ||
    contextFilter !== "all" ||
    Boolean(search.trim());

  const resetFilters = () => {
    hapticTap(6);
    setYearFilter("ALL");
    setClubFilter("ALL");
    setVotesFilter("all");
    setContextFilter("all");
    setSearch("");
    setSortBy("rating");
  };

  return (
    <div className="bl-hub-wrap">
      {/* Broadcast Era Callout Strip */}
      <div className="bl-hist-banner">
        <div>
          <div className="bc-kicker" style={{ marginBottom: 2 }}>
            ALL-TIME MODERN ERA ARCHIVE ({HISTORICAL_BL_META.fromYear}–
            {HISTORICAL_BL_META.toYear})
          </div>
          <div className="bl-hist-sub">
            Scored across{" "}
            <strong>
              {HISTORICAL_BL_META.totalMatches.toLocaleString()}
            </strong>{" "}
            Home &amp; Away AFL matches (
            <strong>
              {HISTORICAL_BL_META.totalPlayerGames.toLocaleString()}
            </strong>{" "}
            player-games) with official Brownlow votes &middot;{" "}
            <strong>{HISTORICAL_BL_META.totalLegends90}</strong> games rated 90+
            &middot;{" "}
            <strong>
              {HISTORICAL_BL_META.totalElite85.toLocaleString()}
            </strong>{" "}
            Elite (85+) performances.
          </div>
        </div>
      </div>

      {/* Top 4 All-Time Broadcast KPIs */}
      <div className="kpi-grid">
        <div
          className="kpi clickable-row"
          onClick={() => handlePlayerClick(topGame.player)}
        >
          <div className="kpi-lbl">All-Time #1 Game (2016–26)</div>
          <div className="kpi-val bl-kpi-val">
            <span className={`bl-score-pill tier-${topGame.tier}`}>
              {topGame.rating}
            </span>
            <span className="bl-kpi-name">
              {shortPlayerName(topGame.player)}
            </span>
          </div>
          <div className="kpi-sub">
            <ClubBadge code={topGame.club} showCode={false} /> {topGame.season}{" "}
            R{topGame.round} vs {topGame.opp} &middot; {topGame.di}D{" "}
            {topGame.gl}.{topGame.bh} {topGame.cl}CL
          </div>
        </div>

        <div
          className="kpi clickable-row"
          onClick={() => handlePlayerClick(topSeason.player)}
        >
          <div className="kpi-lbl">Best Single Season Avg</div>
          <div className="kpi-val bl-kpi-val">
            <span className={`bl-score-pill tier-${topSeason.avgTier}`}>
              {topSeason.avgRating}
            </span>
            <span className="bl-kpi-name">
              {shortPlayerName(topSeason.player)}
            </span>
          </div>
          <div className="kpi-sub">
            <ClubBadge code={topSeason.club} showCode={false} />{" "}
            {topSeason.season} &middot; {topSeason.games}g &middot;{" "}
            {topSeason.eliteCount} Elite &middot; {topSeason.votes}v
          </div>
        </div>

        <div
          className="kpi clickable-row"
          onClick={() => handlePlayerClick(topEliteCareer.player)}
        >
          <div className="kpi-lbl">Most Elite (85+) Games</div>
          <div className="kpi-val bl-kpi-val">
            <strong>{topEliteCareer.eliteCount}</strong>
            <span className="bl-kpi-name">
              {shortPlayerName(topEliteCareer.player)}
            </span>
          </div>
          <div className="kpi-sub">
            <ClubBadge code={topEliteCareer.club} showCode={false} /> Avg{" "}
            <strong>{topEliteCareer.avgRating}</strong> ({topEliteCareer.games}
            g) &middot; {topEliteCareer.votes}v
          </div>
        </div>

        <div
          className="kpi clickable-row"
          onClick={() => onOpenClub?.(topClubSeason.club)}
        >
          <div className="kpi-lbl">#1 Club Season (2016–26)</div>
          <div className="kpi-val bl-kpi-val">
            <span className={`bl-score-pill tier-${topClubSeason.aggTier}`}>
              {topClubSeason.aggClubRating}
            </span>
            <span className="bl-kpi-name">
              {topClubSeason.season} {topClubSeason.name}
            </span>
          </div>
          <div className="kpi-sub">
            <ClubBadge code={topClubSeason.club} showCode={false} />{" "}
            {topClubSeason.wins}W–{topClubSeason.losses}L &middot; Top-5{" "}
            <strong>{topClubSeason.top5AvgRating}</strong> &middot;{" "}
            {topClubSeason.eliteCount} Elite
          </div>
        </div>
      </div>

      {/* Sub-View Switcher */}
      <div className="bl-hub-toolbar">
        <div className="seg" aria-label="Historical Brownlow Score views">
          <button
            type="button"
            className={subView === "games" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSubView("games");
            }}
          >
            Best Games <span className="pill-cnt">{ALL_GAMES.length}</span>
          </button>
          <button
            type="button"
            className={subView === "seasons" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSubView("seasons");
            }}
          >
            Best Seasons <span className="pill-cnt">{ALL_SEASONS.length}</span>
          </button>
          <button
            type="button"
            className={subView === "careers" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSubView("careers");
            }}
          >
            Era Leaders <span className="pill-cnt">{ALL_CAREERS.length}</span>
          </button>
          <button
            type="button"
            className={subView === "radar" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSubView("radar");
            }}
          >
            Umpire Radar
          </button>
          <button
            type="button"
            className={subView === "records" ? "active" : ""}
            onClick={() => {
              hapticTap(5);
              setSubView("records");
            }}
          >
            By Year &amp; Clubs{" "}
            <span className="pill-cnt">{ALL_YEAR_RECORDS.length}</span>
          </button>
        </div>

        <span className="sub" style={{ fontSize: 11.5 }}>
          2016–2026 Home &amp; Away &middot; Exact 0–100 BL Model
        </span>
      </div>

      {/* ============================================================
          SUB-VIEW 1: ALL-TIME BEST SINGLE-GAME PERFORMANCES (2016-2026)
          ============================================================ */}
      {subView === "games" && (
        <div className="card">
          <div className="ch">
            <div>
              <div className="bc-kicker" style={{ marginBottom: 2 }}>
                HALL OF FAME PERFORMANCES
              </div>
              <h3>Best Brownlow Score Games (2016–2026)</h3>
              <p className="sub">
                Highest-rated individual AFL games since 2016 &middot; includes
                all 90+ legends, role leaders, losing gems &amp; 0-vote snubs.
              </p>
            </div>
            {(hasFiltersActive || roleFilter !== "ALL") && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setRoleFilter("ALL");
                  resetFilters();
                }}
              >
                Reset Filters
              </button>
            )}
          </div>

          <div className="bl-filter-panel">
            <div className="bl-filter-row">
              <input
                type="search"
                className="inp"
                style={{ width: 150, fontSize: 12.5 }}
                placeholder="Search player..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search historical player performances"
              />

              <select
                className="sel"
                style={{ width: "auto", minWidth: 110, fontSize: 12.5 }}
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                aria-label="Filter by season year"
              >
                <option value="ALL">All (2016–26)</option>
                {YEARS_DESC.map((y) => (
                  <option key={y} value={y}>
                    {y} Season
                  </option>
                ))}
              </select>

              <select
                className="sel"
                style={{ width: "auto", minWidth: 120, fontSize: 12.5 }}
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
                aria-label="Sort historical performances"
              >
                <option value="rating">Sort: BL Score</option>
                <option value="di">Sort: Disposals</option>
                <option value="gl">Sort: Goals</option>
                <option value="tk">Sort: Tackles</option>
                <option value="cl">Sort: Clearances</option>
                <option value="recent">Sort: Most Recent</option>
              </select>
            </div>

            <div className="bl-pill-filters">
              <div
                className="seg dot-seg"
                aria-label="Filter by official Brownlow votes"
              >
                {[
                  { id: "all", label: "All Votes", dot: null },
                  { id: "bog", label: "3v BOGs", dot: "dot-gold" },
                  { id: "minor", label: "2v / 1v", dot: "dot-ok" },
                  {
                    id: "snubs",
                    label: "0v All-Time Snubs",
                    dot: "dot-warn",
                    cnt: snubTotal,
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
                  { id: "90plus", label: "★ 90+ Legends" },
                  { id: "wins", label: "Winning Side" },
                  { id: "losses", label: "Losing Gems" },
                  { id: "close", label: "Close ≤18pts" },
                  { id: "lowscore", label: "Low-Scoring Slogs" },
                  { id: "bags", label: "5+ Goals" },
                  { id: "40d", label: "40+ Disposals" },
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
              </div>
            </div>
          </div>

          {filteredGames.length === 0 ? (
            <p className="sub" style={{ padding: "18px 0", textAlign: "center" }}>
              No historical performances match these filters.{" "}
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
                {filteredGames.slice(0, limit).map((perf, idx) => {
                  const rankCls =
                    idx === 0
                      ? "st-rank-1"
                      : idx <= 4
                      ? "st-rank-top5"
                      : idx <= 9
                      ? "st-rank-top10"
                      : "";
                  const isLowScore = perf.totalPts > 0 && perf.totalPts < 145;
                  const isClose = perf.totalPts > 0 && perf.margin <= 18;
                  return (
                    <div
                      key={perf.id}
                      role="listitem"
                      className={`bl-perf-row ${idx === 0 ? "is-top" : ""}`}
                    >
                      <span className={`st-rank ${rankCls}`}>{idx + 1}</span>
                      <span
                        className={`bl-score-pill tier-${perf.tier}`}
                        title={`Exact Brownlow Match Rating: ${perf.exact}/100 · ${perf.scoreText}`}
                      >
                        {perf.rating}
                      </span>

                      <div className="bl-perf-main">
                        <div className="bl-perf-top">
                          <button
                            type="button"
                            className="bl-perf-player"
                            onClick={() => handlePlayerClick(perf.player)}
                            title={
                              perf.isActive2027
                                ? `Open ${perf.player} profile`
                                : `Filter all-time games by ${perf.player}`
                            }
                          >
                            <ClubBadge code={perf.club} showCode={false} />
                            <strong>
                              <span className="name-full">{perf.player}</span>
                              <span className="name-short">
                                {shortPlayerName(perf.player)}
                              </span>
                            </strong>
                          </button>

                          <span className="bl-role-tag">{perf.roleLabel}</span>

                          <span
                            className="bl-year-badge"
                            title={perf.scoreText}
                          >
                            <strong>{perf.season}</strong> R{perf.round}{" "}
                            {perf.isHome ? "vs" : "@"} {perf.opp}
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
                          </span>
                        </div>

                        <div className="bl-perf-stats">
                          <span>
                            <strong>{perf.di}</strong>D ({perf.ki}K {perf.hb}H)
                          </span>
                          {(perf.gl > 0 || perf.bh > 0) && (
                            <span>
                              <strong>
                                {perf.gl}.{perf.bh}
                              </strong>{" "}
                              G.B
                            </span>
                          )}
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
                        {perf.votes === 3 ? (
                          <span
                            className="pill p-warn"
                            style={{ fontSize: 11, padding: "2px 7px" }}
                            title="Official AFL Brownlow 3 Votes"
                          >
                            3v
                          </span>
                        ) : perf.votes > 0 ? (
                          <span
                            className="pill p-ok"
                            style={{ fontSize: 11, padding: "2px 7px" }}
                            title={`Official AFL Brownlow ${perf.votes} Vote${
                              perf.votes === 1 ? "" : "s"
                            }`}
                          >
                            {perf.votes}v
                          </span>
                        ) : (
                          <span
                            className="pill p-err"
                            style={{ fontSize: 10.5, padding: "2px 6px" }}
                            title="Rated elite by match impact but received 0 official Brownlow votes!"
                          >
                            0v Snub
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredGames.length > limit && (
                <div style={{ textAlign: "center", marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setLimit((n) => n + 40)}
                  >
                    Show More ({filteredGames.length - limit} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ============================================================
          SUB-VIEW 2: BEST INDIVIDUAL SEASONS (2016-2026)
          ============================================================ */}
      {subView === "seasons" && (
        <div className="card">
          <div className="ch">
            <div>
              <div className="bc-kicker" style={{ marginBottom: 2 }}>
                DOMINANT CAMPAIGNS (MIN 15 GAMES)
              </div>
              <h3>Best Individual Seasons (2016–2026)</h3>
              <p className="sub">
                Highest season-average Brownlow Match Ratings from 2016 to 2026,
                paired with actual official Brownlow votes polled that year.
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
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
              >
                <option value="ALL">All Years</option>
                {YEARS_DESC.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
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
            </div>
          </div>

          <div className="st-ladder" role="list">
            <div className="st-ladder-head" aria-hidden="true">
              <span className="st-lh-rank">#</span>
              <span className="st-lh-player">PLAYER &amp; SEASON</span>
              <span className="st-lh-right">
                <span className="st-lh-pace">VOTES</span>
                <span className="st-lh-pace">85+</span>
                <span className="st-lh-votes">AVG BL</span>
              </span>
            </div>
            {filteredSeasons.map((s, idx) => {
              const rankCls =
                idx === 0
                  ? "st-rank-1"
                  : idx <= 4
                  ? "st-rank-top5"
                  : idx <= 9
                  ? "st-rank-top10"
                  : "";
              return (
                <button
                  key={s.id}
                  type="button"
                  role="listitem"
                  className="st-row"
                  onClick={() => handlePlayerClick(s.player)}
                >
                  <span className={`st-rank ${rankCls}`}>{idx + 1}</span>
                  <span className="st-player">
                    <ClubBadge code={s.club} showCode={false} />
                    <span className="st-name-block">
                      <span className="st-name-line">
                        <strong className="st-name">
                          <span className="name-full">{s.player}</span>
                          <span className="name-short">
                            {shortPlayerName(s.player)}
                          </span>
                        </strong>
                        <span className="bl-yr-pill">{s.season}</span>
                      </span>
                      <span className="st-meta">
                        {s.games}g &middot; Peak {s.peakRating} &middot;{" "}
                        {s.avgDi}D avg
                        {s.totalGoals > 0 ? ` · ${s.totalGoals}G` : ""}
                      </span>
                    </span>
                  </span>
                  <span className="st-right">
                    <span className="st-pace">
                      <strong>{s.votes}v</strong>
                    </span>
                    <span className="st-pace">{s.eliteCount}</span>
                    <span className={`bl-score-pill tier-${s.avgTier}`}>
                      {s.avgRating}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================
          SUB-VIEW 3: ALL-TIME ERA LEADERS (2016-2026 CAREER)
          ============================================================ */}
      {subView === "careers" && (
        <div className="card">
          <div className="ch">
            <div>
              <div className="bc-kicker" style={{ marginBottom: 2 }}>
                MODERN ERA GREATEST (MIN 40 GAMES)
              </div>
              <h3>2016–2026 Era Brownlow Rating Leaders</h3>
              <p className="sub">
                Sustained brilliance across the last 11 seasons &middot; toggle
                between Career Avg BL, Most Elite (85+) Games, or Total Votes.
              </p>
            </div>
            <div className="bar-group" style={{ gap: 6 }}>
              <input
                type="search"
                className="inp"
                style={{ width: 140, fontSize: 12 }}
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
              <div className="seg" aria-label="Sort era leaders">
                {[
                  { id: "avg", label: "Avg BL" },
                  { id: "elite", label: "85+ Games" },
                  { id: "votes", label: "Votes" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={careerSort === opt.id ? "active" : ""}
                    onClick={() => {
                      hapticTap(5);
                      setCareerSort(opt.id);
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="st-ladder" role="list">
            <div className="st-ladder-head" aria-hidden="true">
              <span className="st-lh-rank">#</span>
              <span className="st-lh-player">PLAYER (2016–26)</span>
              <span className="st-lh-right">
                <span className="st-lh-pace">VOTES</span>
                <span className="st-lh-pace">85+</span>
                <span className="st-lh-votes">AVG BL</span>
              </span>
            </div>
            {filteredCareers.map((c, idx) => {
              const rankCls =
                idx === 0
                  ? "st-rank-1"
                  : idx <= 4
                  ? "st-rank-top5"
                  : idx <= 9
                  ? "st-rank-top10"
                  : "";
              return (
                <button
                  key={c.player}
                  type="button"
                  role="listitem"
                  className="st-row"
                  onClick={() => handlePlayerClick(c.player)}
                >
                  <span className={`st-rank ${rankCls}`}>{idx + 1}</span>
                  <span className="st-player">
                    <ClubBadge code={c.club} showCode={false} />
                    <span className="st-name-block">
                      <span className="st-name-line">
                        <strong className="st-name">
                          <span className="name-full">{c.player}</span>
                          <span className="name-short">
                            {shortPlayerName(c.player)}
                          </span>
                        </strong>
                        <span className="bl-yr-pill">
                          {String(c.firstYr).slice(2)}–{String(c.lastYr).slice(2)}
                        </span>
                      </span>
                      <span className="st-meta">
                        {c.games}g &middot; Peak {c.peakRating} &middot;{" "}
                        {c.strongCount} Strong (74+)
                      </span>
                    </span>
                  </span>
                  <span className="st-right">
                    <span className="st-pace">{c.votes}v</span>
                    <span className="st-pace">
                      <strong>{c.eliteCount}</strong>
                    </span>
                    <span className={`bl-score-pill tier-${c.avgTier}`}>
                      {c.avgRating}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ============================================================
          SUB-VIEW 4: YEAR-BY-YEAR CHAMPIONS & BEST CLUB SEASONS
          ============================================================ */}
      {subView === "records" && (
        <>
          <div className="card">
            <div className="ch">
              <div>
                <div className="bc-kicker" style={{ marginBottom: 2 }}>
                  SEASON-BY-SEASON TIMELINE
                </div>
                <h3>Annual Brownlow Score Champions (2016–2026)</h3>
                <p className="sub">
                  Tap any year to jump straight to that season&apos;s best
                  single-game performances.
                </p>
              </div>
            </div>

            <div className="bl-year-grid" role="list">
              {ALL_YEAR_RECORDS.map((yr) => (
                <button
                  key={yr.season}
                  type="button"
                  role="listitem"
                  className="bl-year-card"
                  onClick={() => {
                    hapticTap(6);
                    setYearFilter(String(yr.season));
                    setClubFilter("ALL");
                    setVotesFilter("all");
                    setContextFilter("all");
                    setSearch("");
                    setSubView("games");
                  }}
                >
                  <div className="bl-yc-head">
                    <strong className="bl-yc-year">{yr.season}</strong>
                    <span className="pill p-info" style={{ fontSize: 10.5 }}>
                      {yr.eliteCount} Elite (85+)
                    </span>
                  </div>

                  <div className="bl-yc-row">
                    <span className="bl-yc-lbl">Best Game</span>
                    <div className="bl-yc-val">
                      <span className={`bl-score-pill tier-${yr.topGameTier}`}>
                        {yr.topGameRating}
                      </span>
                      <ClubBadge code={yr.topGameClub} showCode={false} />
                      <strong className="bl-yc-name">
                        {shortPlayerName(yr.topGamePlayer)}
                      </strong>
                      <span className="sub" style={{ fontSize: 11 }}>
                        R{yr.topGameRound} v {yr.topGameOpp} ({yr.topGameStats})
                      </span>
                    </div>
                  </div>

                  <div className="bl-yc-row">
                    <span className="bl-yc-lbl">Season Avg</span>
                    <div className="bl-yc-val">
                      <span
                        className={`bl-score-pill tier-${yr.topSeasonTier}`}
                      >
                        {yr.topSeasonAvg}
                      </span>
                      <ClubBadge code={yr.topSeasonClub} showCode={false} />
                      <strong className="bl-yc-name">
                        {shortPlayerName(yr.topSeasonPlayer)}
                      </strong>
                      <span className="sub" style={{ fontSize: 11 }}>
                        ({yr.topSeasonVotes}v)
                      </span>
                    </div>
                  </div>

                  <div className="bl-yc-row">
                    <span className="bl-yc-lbl">#1 Club BL</span>
                    <div className="bl-yc-val">
                      <span className={`bl-score-pill tier-${yr.topClubTier}`}>
                        {yr.topClubAgg}
                      </span>
                      <ClubBadge code={yr.topClub} />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="ch">
              <div>
                <div className="bc-kicker" style={{ marginBottom: 2 }}>
                  GREATEST TEAM SEASONS (2016–2026)
                </div>
                <h3>Top Aggregated Club BL Seasons</h3>
                <p className="sub">
                  Weighted 55% Top-5 star power + 25% Top-8 core + 20% full
                  squad average across all H&amp;A games.
                </p>
              </div>
            </div>

            <div className="tbl-wrap">
              <table className="tbl">
                <thead>
                  <tr>
                    <th style={{ width: 32 }}>#</th>
                    <th>Club &amp; Year</th>
                    <th className="r">Club BL</th>
                    <th className="r">Top-5</th>
                    <th className="r">Squad</th>
                    <th className="r">85+</th>
                    <th className="r">W–L</th>
                    <th className="proj-hide-xs">Best Game</th>
                  </tr>
                </thead>
                <tbody>
                  {ALL_CLUB_SEASONS.map((cl, idx) => (
                    <tr
                      key={cl.id}
                      className="clickable-row"
                      onClick={() => onOpenClub?.(cl.club)}
                    >
                      <td className="num">{idx + 1}</td>
                      <td>
                        <div className="pcell">
                          <ClubBadge code={cl.club} showCode={false} />
                          <strong>
                            {cl.season} {cl.name}
                          </strong>
                        </div>
                      </td>
                      <td className="r">
                        <span className={`bl-score-pill tier-${cl.aggTier}`}>
                          {cl.aggClubRating}
                        </span>
                      </td>
                      <td className="r num">{cl.top5AvgRating}</td>
                      <td className="r num">{cl.avgPlayerRating}</td>
                      <td className="r num">{cl.eliteCount}</td>
                      <td className="r num">
                        {cl.wins}–{cl.losses}
                      </td>
                      <td className="proj-hide-xs" style={{ fontSize: 11.5 }}>
                        <strong>{cl.bestRating}</strong>{" "}
                        {shortPlayerName(cl.bestPlayer)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ============================================================
          SUB-VIEW 4: #2 ALL-TIME (2016-2026) UMPIRE SNUBS VS FAVOURITES
          ============================================================ */}
      {subView === "radar" && (
        <div className="card">
          <div className="ch">
            <div>
              <div className="bc-kicker" style={{ marginBottom: 2 }}>
                OFFICIAL BROWNLOW VOTES VS 0–100 MODEL (2016–2026)
              </div>
              <h3>All-Time Umpire Snubs vs Umpire Favourites</h3>
              <p className="sub">
                Who AFL umpires systematically under-polled vs rewarded above
                their 0–100 BL match impact across 2,169 Home &amp; Away games
                (min 40 games).
              </p>
            </div>
          </div>

          <div className="radar-split-grid">
            <div className="radar-col">
              <div className="radar-col-head is-snub">
                <strong>Biggest Umpire Snubs (2016–26)</strong>
                <span className="sub" style={{ fontSize: 11 }}>
                  Official votes &lt; Model BL votes
                </span>
              </div>
              <div className="bl-perf-list">
                {UMPIRE_SNUBS.map((r, idx) => (
                  <button
                    key={`us-${r.player}`}
                    type="button"
                    className="radar-row"
                    onClick={() => handlePlayerClick(r.player)}
                  >
                    <span className="radar-who">
                      <span className="st-rank" style={{ minWidth: 18 }}>
                        {idx + 1}
                      </span>
                      <ClubBadge code={r.club} showCode={false} />
                      <strong>{shortPlayerName(r.player)}</strong>
                      {r.snubs78 > 0 && (
                        <span
                          className="pill p-err"
                          style={{ fontSize: 10, padding: "1px 5px" }}
                          title="Games rated 78+ out of 100 with 0 official Brownlow votes"
                        >
                          {r.snubs78}× 0v
                        </span>
                      )}
                    </span>
                    <span className="radar-nums">
                      <span className="sub" style={{ fontSize: 11 }}>
                        {r.officialVotes}v vs {r.modelVotes}v BL
                      </span>
                      <span
                        className="pill p-err"
                        style={{ fontSize: 11, padding: "2px 6px" }}
                      >
                        {r.diff}v
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="radar-col">
              <div className="radar-col-head is-over">
                <strong>Biggest Umpire Favourites (2016–26)</strong>
                <span className="sub" style={{ fontSize: 11 }}>
                  Official votes &gt; Model BL votes
                </span>
              </div>
              <div className="bl-perf-list">
                {UMPIRE_FAVS.map((r, idx) => (
                  <button
                    key={`uf-${r.player}`}
                    type="button"
                    className="radar-row"
                    onClick={() => handlePlayerClick(r.player)}
                  >
                    <span className="radar-who">
                      <span className="st-rank" style={{ minWidth: 18 }}>
                        {idx + 1}
                      </span>
                      <ClubBadge code={r.club} showCode={false} />
                      <strong>{shortPlayerName(r.player)}</strong>
                      <span className="sub" style={{ fontSize: 11 }}>
                        {r.games}g
                      </span>
                    </span>
                    <span className="radar-nums">
                      <span className="sub" style={{ fontSize: 11 }}>
                        {r.officialVotes}v vs {r.modelVotes}v BL
                      </span>
                      <span
                        className="pill p-ok"
                        style={{ fontSize: 11, padding: "2px 6px" }}
                      >
                        +{r.diff}v
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
