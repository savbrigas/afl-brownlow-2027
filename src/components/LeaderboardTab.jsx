import { memo, useMemo, useState } from "react";
import { CONFIG, clubColor, clubName } from "../data/config";
import { ROUNDS } from "../data/fixtures";
import {
  buildLeaderboardCsv,
  calcStandings,
  formatCount,
  formatVotes,
} from "../lib/consensus";
import { calcMovementMap, calcProjectedPace } from "../lib/insights";
import { shortPlayerName } from "../lib/format";
import { ClubBadge } from "./ClubBadge";
import { MovementBadge } from "./MovementBadge";
import { RecentForm } from "./RecentForm";

const BOARD_DENSITY_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_board_density`;

function readBoardDensity() {
  try {
    return localStorage.getItem(BOARD_DENSITY_KEY) === "compact"
      ? "compact"
      : "comfort";
  } catch {
    return "comfort";
  }
}

const LeaderboardMobileRow = memo(function LeaderboardMobileRow({
  p,
  idx,
  mv,
  isSusp,
  isStar,
  showMedals,
  density,
  dec,
  lastR,
  view,
  isLadder = false,
  onOpenPlayer,
  onToggleWatchlist,
}) {
  const rankCls =
    showMedals && idx === 0
      ? "st-rank-1"
      : showMedals && idx <= 4
      ? "st-rank-top5"
      : showMedals && idx <= 9
      ? "st-rank-top10"
      : "";
  const cardCls =
    showMedals && idx === 0
      ? "st-row-1"
      : showMedals && idx === 1
      ? "st-row-2"
      : showMedals && idx === 2
      ? "st-row-3"
      : "";
  const hasMove = Boolean(mv && mv.delta !== 0);

  return (
    <div
      role="button"
      tabIndex={0}
      className={`st-row ${cardCls} ${isSusp ? "row-inelig" : ""} ${
        density === "compact" ? "is-compact" : ""
      }`.trim()}
      onClick={() => onOpenPlayer(p.p)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpenPlayer(p.p);
        }
      }}
    >
      <span className={`st-rank ${rankCls}`}>{idx + 1}</span>
      <ClubBadge code={p.c} showCode={false} />

      <div className="st-who">
        <div className="st-name-line">
          <strong className="st-name" title={p.p}>
            <span className="name-full">{p.p}</span>
            <span className="name-short">{shortPlayerName(p.p)}</span>
          </strong>
          {isSusp && <span className="inelig-pill">OUT</span>}
          {view === "Consensus" && mv?.isNewTop10 && (
            <span className="st-new-pill">NEW</span>
          )}
        </div>
        {!isLadder && (
          <div className="st-meta-line">
            <span>{clubName(p.c)}</span>
            <span className="st-dot" aria-hidden="true">
              &middot;
            </span>
            <span>
              {formatCount(p.c3, dec)}/{formatCount(p.c2, dec)}/
              {formatCount(p.c1, dec)}
            </span>
            <span className="st-dot" aria-hidden="true">
              &middot;
            </span>
            <span>
              Pace {formatVotes(calcProjectedPace(p.tot, lastR), true)}
            </span>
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
        {!isLadder && lastR >= 2 && (
          <div className="st-form-desktop">
            <RecentForm rnd={p.rnd} lastR={lastR} dec={dec} />
          </div>
        )}
        {onToggleWatchlist && (
          <button
            type="button"
            className={`star-btn ${isStar ? "is-on" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatchlist(p.p);
            }}
            aria-label={
              isStar
                ? `Remove ${p.p} from Watchlist`
                : `Add ${p.p} to Watchlist`
            }
          >
            {isStar ? "★" : "☆"}
          </button>
        )}
        {isLadder && (
          <span className="st-ladder-pace">
            {formatVotes(calcProjectedPace(p.tot, lastR), true)}
          </span>
        )}
        <div className="st-votes">
          <strong>{formatVotes(p.tot, dec)}</strong>
          {!isLadder && <span>v</span>}
        </div>
        {mv && (
          <span
            className={`st-delta ${
              hasMove ? (mv.delta > 0 ? "is-up" : "is-dn") : "is-flat"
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
});

const LeaderboardTableRow = memo(function LeaderboardTableRow({
  p,
  idx,
  mv,
  suspReason,
  isStar,
  showMedals,
  barPct,
  dec,
  lastR,
  view,
  onOpenPlayer,
  onToggleWatchlist,
}) {
  const isSusp = Boolean(suspReason);
  const hasSubBadge = Boolean(
    isSusp || (mv && (mv.delta !== 0 || mv.isNewTop10))
  );
  const medalCls =
    showMedals && idx === 0
      ? "row-medal-1"
      : showMedals && idx === 1
      ? "row-medal-2"
      : showMedals && idx === 2
      ? "row-medal-3"
      : "";

  return (
    <tr
      className={`${medalCls} ${isSusp ? "row-inelig" : ""}`.trim()}
      onClick={() => onOpenPlayer(p.p)}
    >
      <td className="sc1">
        <div className="lb-player-cell">
          <span className="lb-rank-num">{idx + 1}</span>
          <ClubBadge code={p.c} />
          <div className="lb-name-stack">
            <strong className="lb-player-name" title={p.p}>
              <span className="name-full">{p.p}</span>
              <span className="name-short">{shortPlayerName(p.p)}</span>
            </strong>
            {hasSubBadge && (
              <div className="lb-meta-badges">
                {isSusp && (
                  <span className="inelig-pill" title={suspReason}>
                    OUT
                  </span>
                )}
                <MovementBadge
                  movement={mv}
                  showNewTop10={view === "Consensus"}
                  compact
                />
              </div>
            )}
          </div>
        </div>
      </td>
      <td className="sc2">
        <div className="lb-tot-wrap">
          <span>{formatVotes(p.tot, dec)}</span>
          <div className="lb-tot-track" aria-hidden="true">
            <div
              className="lb-tot-fill"
              style={{
                width: `${barPct}%`,
                background:
                  showMedals && idx === 0 ? "var(--acc)" : clubColor(p.c),
              }}
            />
          </div>
        </div>
      </td>
      {onToggleWatchlist && (
        <td className="watch-col">
          <button
            type="button"
            className={`star-btn ${isStar ? "is-on" : ""}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleWatchlist(p.p);
            }}
            aria-label={
              isStar
                ? `Remove ${p.p} from Watchlist`
                : `Add ${p.p} to Watchlist`
            }
            title={isStar ? "Remove from Watchlist" : "Add to ★ Watchlist"}
          >
            {isStar ? "★" : "☆"}
          </button>
        </td>
      )}
      <td style={{ color: "var(--mut)" }}>
        {formatVotes(calcProjectedPace(p.tot, lastR), true)}
      </td>
      {lastR >= 2 && (
        <td>
          <RecentForm rnd={p.rnd} lastR={lastR} dec={dec} />
        </td>
      )}
      <td>{formatCount(p.c3, dec)}</td>
      <td>{formatCount(p.c2, dec)}</td>
      <td>{formatCount(p.c1, dec)}</td>
      {ROUNDS.map((r) => {
        const v = p.rnd[r] || 0;
        if (!v) {
          return (
            <td key={r} style={{ color: "var(--bd)" }}>
              &ndash;
            </td>
          );
        }
        const cls = v >= 2.5 ? "v-hi" : v >= 1.5 ? "v-md" : "v-lo";
        return (
          <td key={r}>
            <span className={`vc ${cls}`}>{formatVotes(v, dec)}</span>
          </td>
        );
      })}
    </tr>
  );
});

export function LeaderboardTab({
  predictions,
  ineligible = {},
  watchlist = [],
  onToggleWatchlist,
  initialClubFilter = "ALL",
  onGoFixtures,
  onSeedDemo,
  onOpenPlayer,
  onOpenCompare,
  onToast,
}) {
  const [view, setView] = useState("Consensus");
  const [search, setSearch] = useState("");
  const [clubFilter, setClubFilter] = useState(initialClubFilter || "ALL");
  const [sortKey, setSortKey] = useState("tot");
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [density, setDensity] = useState(readBoardDensity);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [mobLayout, setMobLayout] = useState("cards"); // mobile-only: "cards" | "grid"

  const watchSet = useMemo(() => new Set(watchlist), [watchlist]);

  const toggleDensity = (next) => {
    setDensity(next);
    try {
      localStorage.setItem(BOARD_DENSITY_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const views = [
    { key: "Consensus", label: "Consensus" },
    ...CONFIG.USERS.map((u) => ({ key: u, label: u })),
    { key: CONFIG.AFL, label: "AFL.com.au" },
  ];

  const dec = view === "Consensus";
  const { list, lastR } = useMemo(
    () => calcStandings(predictions, view, 1, 24),
    [predictions, view]
  );

  const movementMap = useMemo(
    () => (list.length ? calcMovementMap(predictions, view, lastR) : {}),
    [predictions, view, lastR, list.length]
  );

  const query = search.trim().toLowerCase();
  const ineligibleCount = Object.keys(ineligible || {}).length;

  let rows = list.filter(
    (p) =>
      (clubFilter === "ALL" || p.c === clubFilter) &&
      (!eligibleOnly || !ineligible?.[p.p]) &&
      (!watchlistOnly || watchSet.has(p.p)) &&
      (!query || p.p.toLowerCase().includes(query))
  );

  if (sortKey !== "tot") {
    rows = [...rows].sort((a, b) => {
      if (sortKey === "pace") {
        return (
          calcProjectedPace(b.tot, lastR) - calcProjectedPace(a.tot, lastR) ||
          b.tot - a.tot ||
          a.p.localeCompare(b.p)
        );
      }
      return b[sortKey] - a[sortKey] || b.tot - a.tot || a.p.localeCompare(b.p);
    });
  }

  const handleExportCsv = () => {
    if (!list.length) {
      onToast("No confirmed votes to export");
      return;
    }
    const csv = buildLeaderboardCsv(list, view);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `afl_brownlow_2027_${view.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    onToast(`Exported ${view} leaderboard CSV`);
  };

  const sortMark = (k) => (sortKey === k ? " ▾" : "");
  const activeFilterCount =
    (clubFilter !== "ALL" ? 1 : 0) +
    (eligibleOnly ? 1 : 0) +
    (watchlistOnly ? 1 : 0);

  return (
    <section className="tab-pane">
      <div className="head">
        <div>
          <div className="bc-kicker">2027 VOTE TRACKER</div>
          <h2>Leaderboard &amp; Round Tracker</h2>
          <p className="sub">
            Switch between Consensus and individual predictors to inspect
            R1&ndash;R24 votes
            {lastR >= 2 ? ` · Arrows show movement vs R${lastR - 1}` : ""}.
          </p>
        </div>
        <div className="bar-group desktop-only-bar">
          <div className="seg" aria-label="Table density">
            <button
              type="button"
              className={density === "comfort" ? "active" : ""}
              onClick={() => toggleDensity("comfort")}
            >
              Comfort
            </button>
            <button
              type="button"
              className={density === "compact" ? "active" : ""}
              onClick={() => toggleDensity("compact")}
            >
              Compact
            </button>
          </div>
          {onOpenCompare && list.length >= 2 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onOpenCompare(rows[0]?.p || list[0]?.p || "")}
            >
              Compare H2H
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
            Export CSV
          </button>
        </div>
      </div>

      <div className="lb-bar">
        <div className="seg">
          {views.map((v) => (
            <button
              key={v.key}
              type="button"
              className={view === v.key ? "active" : ""}
              onClick={() => setView(v.key)}
            >
              {v.label}
            </button>
          ))}
        </div>

        <div className="lb-search-row">
          <input
            type="search"
            className="inp"
            placeholder="Search player..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search player"
          />
          {(watchlist.length > 0 || watchlistOnly) && (
            <button
              type="button"
              className={`btn btn-sm watch-pill-btn dot-pill ${
                watchlistOnly ? "active" : ""
              }`}
              onClick={() => setWatchlistOnly((w) => !w)}
              title="Filter to your starred watchlist players"
            >
              <span className="pill-dot dot-gold" aria-hidden="true" />
              <span>★ Watchlist</span>
              <span className="pill-cnt">{watchlist.length}</span>
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm mob-filter-toggle ${
              filtersOpen || activeFilterCount > 0 ? "is-active" : ""
            }`}
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((o) => !o)}
          >
            <span>
              Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </span>
            <span className={`chev ${filtersOpen ? "chev-open" : ""}`}>
              &#9662;
            </span>
          </button>
        </div>

        <div className={`lb-f mob-filter-body ${filtersOpen ? "is-open" : ""}`}>
          {ineligibleCount > 0 && (
            <label className="elig-toggle">
              <input
                type="checkbox"
                checked={eligibleOnly}
                onChange={(e) => setEligibleOnly(e.target.checked)}
              />
              <span className="pill-dot dot-ok" aria-hidden="true" />
              <span>Eligible Only</span>
              <span className="pill-cnt">
                {Math.max(0, list.length - ineligibleCount)}
              </span>
            </label>
          )}
          <select
            className="sel"
            value={clubFilter}
            onChange={(e) => setClubFilter(e.target.value)}
            aria-label="Filter by club"
          >
            <option value="ALL">All Clubs ({list.length})</option>
            {Object.keys(CONFIG.CLUBS)
              .sort()
              .map((c) => (
                <option key={c} value={c}>
                  {clubName(c)}
                </option>
              ))}
          </select>

          <div className="mob-tools-row">
            <div className="seg" aria-label="Mobile table density">
              <button
                type="button"
                className={density === "comfort" ? "active" : ""}
                onClick={() => toggleDensity("comfort")}
              >
                Comfort
              </button>
              <button
                type="button"
                className={density === "compact" ? "active" : ""}
                onClick={() => toggleDensity("compact")}
              >
                Compact
              </button>
            </div>
            {onOpenCompare && list.length >= 2 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onOpenCompare(rows[0]?.p || list[0]?.p || "")}
              >
                Compare H2H
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleExportCsv}
            >
              CSV
            </button>
          </div>
        </div>
      </div>

      {!list.length ? (
        <div className="card empty-state">
          <h3>
            No confirmed votes for{" "}
            {(views.find((v) => v.key === view) || {}).label || view}
          </h3>
          <p className="sub">
            Confirm 3-2-1 tips in the Fixtures tab to populate the R1&ndash;R24
            tracker.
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
      ) : !rows.length ? (
        <div className="card empty-state">
          <p className="sub">
            {watchlistOnly
              ? "None of your starred watchlist players have polled votes yet in this view."
              : "No players match your search or club filter."}
          </p>
          {watchlistOnly && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginTop: 8 }}
              onClick={() => setWatchlistOnly(false)}
            >
              Show All Players
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Layout Switcher (Desktop & Mobile): Cards, Compact Ladder, or Full R1-R24 Grid */}
          <div className="lb-view-toolbar">
            <div className="seg lb-view-seg" aria-label="Leaderboard view">
              <button
                type="button"
                className={mobLayout === "cards" ? "active" : ""}
                onClick={() => setMobLayout("cards")}
              >
                Cards <span className="pill-cnt">{rows.length}</span>
              </button>
              <button
                type="button"
                className={mobLayout === "ladder" ? "active" : ""}
                onClick={() => setMobLayout("ladder")}
              >
                Ladder
              </button>
              <button
                type="button"
                className={mobLayout === "grid" ? "active" : ""}
                onClick={() => setMobLayout("grid")}
              >
                R1&ndash;R24 Grid
              </button>
            </div>

            {(mobLayout === "cards" || mobLayout === "ladder") && (
              <div className="lb-view-right">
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
                <div className="lb-view-sorts" aria-label="Sort leaderboard">
                  {[
                    { k: "tot", lbl: "Votes" },
                    { k: "pace", lbl: "Pace" },
                    { k: "c3", lbl: "3s" },
                  ].map((s) => (
                    <button
                      key={s.k}
                      type="button"
                      className={`lb-mob-sort-btn ${
                        sortKey === s.k ? "active" : ""
                      }`}
                      onClick={() => setSortKey(s.k)}
                    >
                      {s.lbl}
                      {sortKey === s.k ? " ▾" : ""}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Stacked Pill-Card or Ultra-Clean Hairline Ladder List */}
          {(mobLayout === "cards" || mobLayout === "ladder") && (
            <div
              className={
                mobLayout === "ladder"
                  ? "card st-ladder-card"
                  : "st-list lb-st-list"
              }
              aria-label="Leaderboard list"
            >
              <div
                className={
                  mobLayout === "ladder" ? "st-ladder" : "st-list lb-st-list"
                }
              >
                {mobLayout === "ladder" && (
                  <div className="st-ladder-head" aria-hidden="true">
                    <span className="st-lh-rank">#</span>
                    <span className="st-lh-player">PLAYER</span>
                    <span className="st-lh-right">
                      <span className="st-lh-pace">PACE</span>
                      <span className="st-lh-votes">VOTES</span>
                      {view === "Consensus" && (
                        <span className="st-lh-delta">Δ</span>
                      )}
                    </span>
                  </div>
                )}
                {(() => {
                  const showMedals =
                    sortKey === "tot" &&
                    !search.trim() &&
                    clubFilter === "ALL" &&
                    !watchlistOnly;
                  return rows.map((p, idx) => (
                    <LeaderboardMobileRow
                      key={`mob-${p.p}`}
                      p={p}
                      idx={idx}
                      mv={movementMap[p.p]}
                      isSusp={Boolean(ineligible?.[p.p])}
                      isStar={watchSet.has(p.p)}
                      showMedals={showMedals}
                      density={density}
                      dec={dec}
                      lastR={lastR}
                      view={view}
                      isLadder={mobLayout === "ladder"}
                      onOpenPlayer={onOpenPlayer}
                      onToggleWatchlist={onToggleWatchlist}
                    />
                  ));
                })()}
              </div>
            </div>
          )}

          {/* Full R1-R24 Round Tracker Table */}
          {mobLayout === "grid" && (
          <div className="lb-table-shell">
            <div className="lb-mob-swipe-hint">
              &larr; Swipe sideways across R1&ndash;R24 &rarr;
            </div>
            <div className="tw">
              <table
                className={`tk ${density === "compact" ? "tk-compact" : ""}`}
              >
                <thead>
                  <tr>
                    <th className="sc1">Player</th>
                    <th
                      className="sc2 sortable"
                      onClick={() => setSortKey("tot")}
                    >
                      Total{sortMark("tot")}
                    </th>
                    {onToggleWatchlist && <th title="Personal Watchlist">★</th>}
                    <th className="sortable" onClick={() => setSortKey("pace")}>
                      24R Pace{sortMark("pace")}
                    </th>
                    {lastR >= 2 && <th>Last 5</th>}
                    <th className="sortable" onClick={() => setSortKey("c3")}>
                      3s{sortMark("c3")}
                    </th>
                    <th className="sortable" onClick={() => setSortKey("c2")}>
                      2s{sortMark("c2")}
                    </th>
                    <th className="sortable" onClick={() => setSortKey("c1")}>
                      1s{sortMark("c1")}
                    </th>
                    {ROUNDS.map((r) => (
                      <th key={r}>R{r}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const maxTot = Math.max(
                      1,
                      list[0]?.tot || rows[0]?.tot || 1
                    );
                    const showMedals =
                      sortKey === "tot" &&
                      !search.trim() &&
                      clubFilter === "ALL" &&
                      !watchlistOnly;
                    return rows.map((p, idx) => (
                      <LeaderboardTableRow
                        key={p.p}
                        p={p}
                        idx={idx}
                        mv={movementMap[p.p]}
                        suspReason={
                          ineligible?.[p.p]
                            ? ineligible[p.p].reason || "Suspended"
                            : ""
                        }
                        isStar={watchSet.has(p.p)}
                        showMedals={showMedals}
                        barPct={Math.max(5, Math.round((p.tot / maxTot) * 100))}
                        dec={dec}
                        lastR={lastR}
                        view={view}
                        onOpenPlayer={onOpenPlayer}
                        onToggleWatchlist={onToggleWatchlist}
                      />
                    ));
                  })()}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </>
      )}
    </section>
  );
}
