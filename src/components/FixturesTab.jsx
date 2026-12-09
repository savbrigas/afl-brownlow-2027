import { useMemo, useRef, useState } from "react";
import { CONFIG, clubColor, clubName } from "../data/config";
import { FIXTURES, ROUNDS } from "../data/fixtures";
import { PLAYER_TO_CLUB } from "../data/players";
import { calcStandings, matchConfirmationSummary } from "../lib/consensus";
import {
  getActiveRoundForSeat,
  getMatchReveal,
  getRoundCompletionByMate,
} from "../lib/insights";
import { shortPlayerName } from "../lib/format";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";
import { PlayerPicker } from "./PlayerPicker";

const DENSITY_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_density`;

function readDensity() {
  try {
    return localStorage.getItem(DENSITY_KEY) === "compact"
      ? "compact"
      : "comfort";
  } catch {
    return "comfort";
  }
}

function MatchRevealPanel({
  predictions,
  matchId,
  activeMode,
  userEntry,
  onOpenPlayer,
}) {
  const [expanded, setExpanded] = useState(false);
  const reveal = getMatchReveal(predictions, matchId, activeMode);

  const toneCls =
    reveal.agreement.tone === "ok"
      ? "p-ok"
      : reveal.agreement.tone === "warn"
      ? "p-warn"
      : reveal.agreement.tone === "info"
      ? "p-info"
      : "p-no";

  return (
    <div className="reveal-box">
      <button
        type="button"
        className="reveal-head"
        onClick={() => setExpanded((e) => !e)}
        aria-expanded={expanded}
      >
        <div className="reveal-head-left">
          <span className="reveal-title">Mates&apos; Picks</span>
          <span className={`pill ${toneCls}`}>{reveal.agreement.label}</span>
        </div>
        <span className={`chev ${expanded ? "chev-open" : ""}`}>&#9662;</span>
      </button>

      {expanded && (
        <div className="reveal-body">
          {reveal.entries.map((row) => (
            <div
              key={row.source}
              className={`reveal-row ${row.isViewer ? "is-me" : ""}`}
            >
              <div className="reveal-who">
                <span>{row.label}</span>
                {row.isViewer && <span className="reveal-me-tag">You</span>}
              </div>
              {row.ok ? (
                <div className="reveal-picks">
                  {[
                    { pts: 3, name: row.v3, cls: "rv-3", mine: userEntry.v3 },
                    { pts: 2, name: row.v2, cls: "rv-2", mine: userEntry.v2 },
                    { pts: 1, name: row.v1, cls: "rv-1", mine: userEntry.v1 },
                  ].map((pick) => {
                    const matched = !row.isViewer && pick.name === pick.mine;
                    const club = PLAYER_TO_CLUB[pick.name];
                    return (
                      <button
                        key={`${row.source}-${pick.pts}`}
                        type="button"
                        className={`rv-chip ${pick.cls} ${
                          matched ? "rv-match" : ""
                        }`}
                        title={
                          matched
                            ? `Exact ${pick.pts}-vote match with your tip!`
                            : `${row.label}: ${pick.pts} votes — ${pick.name}`
                        }
                        onClick={() => onOpenPlayer?.(pick.name)}
                      >
                        <span className="rv-pts">{pick.pts}</span>
                        <span className="rv-name">
                          {pick.name.split(" ").slice(-1)[0]}
                        </span>
                        {club && <span className="rv-club">{club}</span>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <span className="reveal-pending">Pending</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function FixturesTab({
  currentSeat,
  predictions,
  ineligible = {},
  matchStats = {},
  syncingMatchStats = false,
  initialClubFilter = "ALL",
  onSaveVote,
  onDeleteVote,
  onBulkConfirm,
  onSyncMatchStats,
  onOpenMatchStats,
  onOpenPlayer,
}) {
  const userSeat = currentSeat || CONFIG.USERS[0];
  const [mode, setMode] = useState(userSeat);
  const [round, setRound] = useState(() =>
    getActiveRoundForSeat(predictions, userSeat)
  );
  const [filter, setFilter] = useState("all");
  const [clubFilter, setClubFilter] = useState(initialClubFilter || "ALL");
  const [density, setDensity] = useState(readDensity);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [roundGridOpen, setRoundGridOpen] = useState(false);
  const [editingMatches, setEditingMatches] = useState({});
  const [jumpMatchId, setJumpMatchId] = useState(null);
  const touchStartRef = useRef(null);

  const jumpToMatch = (matchId) => {
    const el = document.getElementById(`match-${matchId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setJumpMatchId(matchId);
    window.setTimeout(() => {
      setJumpMatchId((cur) => (cur === matchId ? null : cur));
    }, 950);
  };

  const toggleDensity = (next) => {
    setDensity(next);
    try {
      localStorage.setItem(DENSITY_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const activeMode = mode === CONFIG.AFL ? CONFIG.AFL : userSeat;
  const predMap = predictions[activeMode] || {};
  const isClubMode = clubFilter !== "ALL";
  const games = isClubMode
    ? FIXTURES.filter((m) => m.h === clubFilter || m.a === clubFilter)
    : FIXTURES.filter((m) => m.r === round);
  const confirmedCount = games.filter((m) => predMap[m.id]?.ok).length;
  const pct = games.length ? Math.round((confirmedCount / games.length) * 100) : 0;
  const activeFilterCount = (isClubMode ? 1 : 0) + (filter !== "all" ? 1 : 0);

  const seasonProgress = useMemo(() => {
    const map = predictions[activeMode] || {};
    const byRound = ROUNDS.map((r) => {
      const rGames = FIXTURES.filter((m) => m.r === r);
      const rOk = rGames.filter((m) => map[m.id]?.ok).length;
      return {
        r,
        done: rOk,
        total: rGames.length,
        complete: rGames.length > 0 && rOk === rGames.length,
        partial: rOk > 0 && rOk < rGames.length,
      };
    });
    const doneTotal = byRound.reduce((acc, item) => acc + item.done, 0);
    return { doneTotal, totalGames: FIXTURES.length, byRound };
  }, [predictions, activeMode]);

  const activeRound = useMemo(
    () => getActiveRoundForSeat(predictions, activeMode),
    [predictions, activeMode]
  );

  const mateProgress = useMemo(
    () => getRoundCompletionByMate(predictions, round),
    [predictions, round]
  );

  // Build club-indexed top consensus vote-getters so PlayerPicker can pin them at the top
  const hotPlayersByClub = useMemo(() => {
    const standings = calcStandings(predictions, "Consensus", 1, 24).list;
    const byClub = {};
    standings.forEach((rec) => {
      if (!byClub[rec.c]) byClub[rec.c] = [];
      byClub[rec.c].push(rec);
    });
    return byClub;
  }, [predictions]);

  const readyRows = games
    .filter((m) => {
      const e = predMap[m.id];
      return (
        e &&
        !e.ok &&
        e.v3 &&
        e.v2 &&
        e.v1 &&
        e.v3 !== e.v2 &&
        e.v3 !== e.v1 &&
        e.v2 !== e.v1
      );
    })
    .map((m) => ({
      predictor: activeMode,
      match_id: m.id,
      ...predMap[m.id],
      ok: true,
    }));

  const filteredGames = games.filter((m) => {
    const isOk = Boolean(predMap[m.id]?.ok);
    if (filter === "done") return isOk;
    if (filter === "open") return !isOk;
    return true;
  });

  const roundIndex = ROUNDS.indexOf(round);

  const handleTouchStart = (e) => {
    if (isClubMode || e.touches.length !== 1) return;
    const tag = e.target?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      t: Date.now(),
    };
  };

  const handleTouchEnd = (e) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || isClubMode || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    const dt = Date.now() - start.t;
    if (dt > 700 || Math.abs(dx) < 65 || Math.abs(dy) * 1.4 > Math.abs(dx)) {
      return;
    }
    if (dx < 0 && roundIndex < ROUNDS.length - 1) {
      hapticTap(8);
      setRound(ROUNDS[roundIndex + 1]);
    } else if (dx > 0 && roundIndex > 0) {
      hapticTap(8);
      setRound(ROUNDS[roundIndex - 1]);
    }
  };

  return (
    <section
      className="tab-pane"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <div className="head">
        <div>
          <h2>Round Fixtures &amp; Vote Input</h2>
          <p className="sub">
            Assign 3, 2, and 1 Brownlow votes per match. Confirm to lock in and
            reveal what the boys picked.{" "}
            <span className="swipe-hint">Swipe ⇄ to change rounds.</span>
          </p>
        </div>
        <div className="seg">
          <button
            type="button"
            className={activeMode === userSeat ? "active" : ""}
            onClick={() => setMode(userSeat)}
          >
            {userSeat}&apos;s Tips
          </button>
          <button
            type="button"
            className={activeMode === CONFIG.AFL ? "active" : ""}
            onClick={() => setMode(CONFIG.AFL)}
          >
            AFL.com.au (10% Control)
          </button>
        </div>
      </div>

      <div className="bar">
        <div className="bar-group fix-primary-row">
          {!isClubMode ? (
            <>
              <button
                type="button"
                className="btn"
                disabled={roundIndex <= 0}
                onClick={() =>
                  roundIndex > 0 && setRound(ROUNDS[roundIndex - 1])
                }
                aria-label="Previous round"
              >
                &larr;
              </button>
              <button
                type="button"
                className="btn fix-round-btn"
                onClick={() => {
                  hapticTap(6);
                  setRoundGridOpen(true);
                }}
                aria-label="Open visual R1 to R24 round grid"
              >
                <span>
                  Round {round} ({confirmedCount}/{games.length})
                </span>
                <span className="chev" aria-hidden="true">
                  &#9662;
                </span>
              </button>
              <button
                type="button"
                className="btn"
                disabled={roundIndex >= ROUNDS.length - 1}
                onClick={() =>
                  roundIndex < ROUNDS.length - 1 &&
                  setRound(ROUNDS[roundIndex + 1])
                }
                aria-label="Next round"
              >
                &rarr;
              </button>

              {activeRound !== round && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setRound(activeRound)}
                  title={`Jump to Round ${activeRound} (next round with pending tips)`}
                >
                  R{activeRound}
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setClubFilter("ALL")}
            >
              &larr; Back to R{round}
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

          <div
            className={`bar-group mob-filter-body ${
              filtersOpen ? "is-open" : ""
            }`}
          >
            <select
              className="sel"
              style={{ width: "auto", minWidth: 136 }}
              value={clubFilter}
              onChange={(e) => setClubFilter(e.target.value)}
              aria-label="Filter fixtures by club"
            >
              <option value="ALL">All Clubs (By Round)</option>
              {Object.keys(CONFIG.CLUBS)
                .sort((a, b) => clubName(a).localeCompare(clubName(b)))
                .map((c) => (
                  <option key={c} value={c}>
                    {clubName(c)} (Season)
                  </option>
                ))}
            </select>

            <div className="seg">
              {[
                { id: "all", label: "All" },
                { id: "open", label: "Pending" },
                { id: "done", label: "Confirmed" },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={filter === item.id ? "active" : ""}
                  onClick={() => setFilter(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="seg" aria-label="Card density">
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
          </div>
        </div>

        <div className="bar-group fix-progress-group">
          <div style={{ minWidth: 155, flex: 1 }}>
            <div
              className="sub"
              style={{ fontWeight: 600, marginBottom: 4, textAlign: "right" }}
            >
              {isClubMode
                ? `${clubName(clubFilter)}: `
                : `${activeMode === CONFIG.AFL ? "AFL.com.au" : activeMode}: `}
              {confirmedCount}/{games.length} confirmed
            </div>
            <div className="progress-track">
              <div
                className={`progress-fill ${
                  confirmedCount === games.length && games.length > 0
                    ? "complete"
                    : ""
                }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {readyRows.length > 0 && (
            <button
              type="button"
              className="btn btn-p btn-sm"
              onClick={() => {
                hapticTap([12, 24, 14]);
                onBulkConfirm(readyRows, round);
              }}
            >
              Confirm Ready ({readyRows.length})
            </button>
          )}
        </div>
      </div>

      {/* All-User Match Stats Sync Strip */}
      {onSyncMatchStats && (
        <div className="ms-sync-bar" aria-label="AFL Match Stats Sync">
          <div className="ms-sync-left">
            <span className="pill p-info" style={{ fontSize: 11 }}>
              &#128202;{" "}
              {games.filter((g) => Boolean(matchStats?.[g.id])).length}/
              {games.length}{" "}
              {isClubMode ? `${clubFilter}` : `R${round}`} Stats Ready
            </span>
            <span className="sub" style={{ fontSize: 11.5 }}>
              Sync box scores for quick 3-2-1 voting &amp; 2-player Toss-Up
              recommendations
            </span>
          </div>
          <div className="bar-group">
            <button
              type="button"
              className="btn btn-sm btn-p"
              disabled={syncingMatchStats}
              onClick={() => {
                hapticTap(10);
                onSyncMatchStats(games, "2027", isClubMode ? clubName(clubFilter) : `Round ${round}`);
              }}
            >
              {syncingMatchStats
                ? "Syncing..."
                : `↻ Sync ${isClubMode ? clubFilter : `R${round}`} Stats`}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={syncingMatchStats}
              onClick={() => {
                hapticTap(8);
                onSyncMatchStats(
                  games,
                  "preview2026",
                  isClubMode ? clubName(clubFilter) : `Round ${round}`
                );
              }}
              title="Load real 2026 AFL match box scores for these club matchups (great for pre-season testing)"
            >
              2026 Preview
            </button>
          </div>
        </div>
      )}

      {/* Round Completion "Who's Done" Strip */}
      {!isClubMode && (
        <div className="done-strip" aria-label={`Round ${round} mate completion`}>
          <span className="done-strip-lbl">R{round} Status:</span>
          <div className="done-strip-pills">
            {mateProgress.map((m) => {
              const cls = m.complete
                ? "done-pill done-ok"
                : m.done > 0
                ? "done-pill done-part"
                : "done-pill done-none";
              return (
                <span
                  key={m.seat}
                  className={`${cls} ${m.seat === activeMode ? "done-me" : ""}`}
                  title={`${m.label}: ${m.done} of ${m.total} confirmed in Round ${round}`}
                >
                  <span className="done-name">{m.label}</span>
                  <span className="done-count">
                    {m.complete ? "✓" : `${m.done}/${m.total}`}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      {/* Mini Match-Dot Strip for 1-Tap Jump */}
      {!isClubMode && games.length > 0 && (
        <div
          className="match-dots-strip"
          aria-label={`Jump to any Round ${round} match`}
        >
          <span className="match-dots-lbl">Games:</span>
          <div className="match-dots-row">
            {games.map((m) => {
              const e = predMap[m.id];
              const isOk = Boolean(e?.ok && e.v3 && e.v2 && e.v1);
              const isDraft = !isOk && Boolean(e?.v3 || e?.v2 || e?.v1);
              const stateCls = isOk
                ? "dot-ok"
                : isDraft
                ? "dot-draft"
                : "dot-open";
              return (
                <button
                  key={m.id}
                  type="button"
                  className={`match-dot-btn ${stateCls}`}
                  onClick={() => {
                    hapticTap(6);
                    if (filter === "done" && !isOk) setFilter("all");
                    if (filter === "open" && isOk) setFilter("all");
                    window.setTimeout(() => jumpToMatch(m.id), 30);
                  }}
                  title={`${m.h} vs ${m.a} — ${
                    isOk ? "Confirmed" : isDraft ? "Draft" : "Pending"
                  }`}
                >
                  <span className="match-dot-pip" aria-hidden="true" />
                  <span>
                    {m.h}-{m.a}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {filteredGames.length === 0 ? (
        <div className="card empty-state">
          <p className="sub">
            No {filter === "done" ? "confirmed" : "pending"} matches
            {isClubMode ? ` for ${clubName(clubFilter)}` : ` in Round ${round}`}.
          </p>
        </div>
      ) : (
        <div className={`grid ${density === "compact" ? "grid-compact" : ""}`}>
          {filteredGames.map((match) => {
            const entry = predMap[match.id] || {
              v3: "",
              v2: "",
              v1: "",
              ok: false,
            };
            const any = Boolean(entry.v3 || entry.v2 || entry.v1);
            const all = Boolean(entry.v3 && entry.v2 && entry.v1);
            const dup =
              all &&
              (entry.v3 === entry.v2 ||
                entry.v3 === entry.v1 ||
                entry.v2 === entry.v1);
            const isConfirmed = Boolean(entry.ok && all && !dup);
            const isEditing = Boolean(editingMatches[match.id]);
            const collapsedOnMobile = isConfirmed && !isEditing;

            const updateField = (field, val) => {
              onSaveVote(activeMode, match.id, {
                ...entry,
                [field]: val,
                ok: false,
              });
            };

            const swapFields = (fA, fB) => {
              if (!entry[fA] && !entry[fB]) return;
              hapticTap(8);
              onSaveVote(activeMode, match.id, {
                ...entry,
                [fA]: entry[fB],
                [fB]: entry[fA],
                ok: false,
              });
            };

            const otherMatesConfirmed = CONFIG.USERS.filter(
              (u) => u !== activeMode && predictions[u]?.[match.id]?.ok
            ).length;

            const flaggedInPicks = [entry.v3, entry.v2, entry.v1].filter(
              (p) => p && ineligible?.[p]
            );

            return (
              <article
                id={`match-${match.id}`}
                key={match.id}
                className={`card match-card ${isConfirmed ? "match-ok" : ""} ${
                  collapsedOnMobile ? "match-collapsed-mobile" : ""
                } ${jumpMatchId === match.id ? "match-flash" : ""}`.trim()}
              >
                <div
                  className="match-accent"
                  style={{
                    background: `linear-gradient(90deg, ${clubColor(
                      match.h
                    )} 0%, ${clubColor(match.h)} 48%, ${clubColor(
                      match.a
                    )} 52%, ${clubColor(match.a)} 100%)`,
                  }}
                />
                <div className="mh">
                  <div>
                    <div className="match-title">
                      {isClubMode && (
                        <span
                          className="pill p-info"
                          style={{ fontSize: 10.5, padding: "1px 6px" }}
                        >
                          R{match.r}
                        </span>
                      )}
                      <span>
                        <ClubBadge code={match.h} /> {clubName(match.h)}
                      </span>
                      <span
                        style={{
                          color: "var(--mut)",
                          fontWeight: 600,
                          fontSize: 12,
                        }}
                      >
                        vs
                      </span>
                      <span>
                        <ClubBadge code={match.a} /> {clubName(match.a)}
                      </span>
                    </div>
                    <div className="match-meta">
                      {match.id}
                      {match.v ? ` · ${match.v}` : ""} ·{" "}
                      <strong style={{ color: "var(--ink)" }}>
                        {matchConfirmationSummary(predictions, match.id)}
                      </strong>
                    </div>
                  </div>
                  {isConfirmed ? (
                    <span className="pill p-ok">&#10003; Confirmed</span>
                  ) : (
                    <span className={`pill ${any ? "p-warn" : "p-no"}`}>
                      {any ? "Draft" : "Pending"}
                    </span>
                  )}
                </div>

                {/* Match Stats Score Pill & Quick Open Button */}
                {onOpenMatchStats && (() => {
                  const ms = matchStats?.[match.id] || null;
                  const hP = Number(ms?.home_pts) || 0;
                  const aP = Number(ms?.away_pts) || 0;
                  const winC = hP > aP ? match.h : aP > hP ? match.a : null;
                  const margin = Math.abs(hP - aP);
                  return (
                    <div className="ms-card-strip">
                      <div className="ms-card-score">
                        {ms ? (
                          <>
                            <strong>
                              {match.h} {hP} &ndash; {aP} {match.a}
                            </strong>
                            {winC && (
                              <span className="sub" style={{ fontSize: 11 }}>
                                ({winC} +{margin})
                              </span>
                            )}
                            {ms.is_preview && (
                              <span
                                className="pill p-warn"
                                style={{ fontSize: 9.5, padding: "1px 5px" }}
                              >
                                2026 Preview
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="sub" style={{ fontSize: 11.5 }}>
                            Box score not synced yet
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className={`btn btn-sm ${ms ? "btn-p" : ""}`}
                        onClick={() => {
                          hapticTap(8);
                          onOpenMatchStats(match, activeMode);
                        }}
                      >
                        &#128202; {ms ? "Match Stats & Toss-Up" : "Match Stats"}
                      </button>
                    </div>
                  );
                })()}

                {/* Compact confirmed 1-row summary on mobile */}
                {collapsedOnMobile && (
                  <div className="match-summary-strip">
                    <div className="match-sum-picks">
                      {[
                        { pts: 3, name: entry.v3, cls: "rv-3" },
                        { pts: 2, name: entry.v2, cls: "rv-2" },
                        { pts: 1, name: entry.v1, cls: "rv-1" },
                      ].map((pk) => (
                        <button
                          key={pk.pts}
                          type="button"
                          className={`rv-chip ${pk.cls}`}
                          onClick={() => onOpenPlayer?.(pk.name)}
                          title={`${pk.pts} votes: ${pk.name}`}
                        >
                          <span className="rv-pts">{pk.pts}</span>
                          <span>{shortPlayerName(pk.name)}</span>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm match-sum-edit"
                      onClick={() =>
                        setEditingMatches((prev) => ({
                          ...prev,
                          [match.id]: true,
                        }))
                      }
                    >
                      Edit
                    </button>
                  </div>
                )}

                <div className="match-vote-editors">
                  <div className="vr vr-swap">
                    <span className="vl vl-3">3 Votes</span>
                    <PlayerPicker
                      match={match}
                      value={entry.v3}
                      other1={entry.v2}
                      other2={entry.v1}
                      label={`3 votes for ${match.id}`}
                      hotPlayersByClub={hotPlayersByClub}
                      ineligible={ineligible}
                      onChange={(v) => updateField("v3", v)}
                    />
                    <button
                      type="button"
                      className="swap-btn"
                      title="Swap 3-vote and 2-vote players"
                      aria-label="Swap 3-vote and 2-vote players"
                      disabled={!entry.v3 && !entry.v2}
                      onClick={() => swapFields("v3", "v2")}
                    >
                      &#8645;
                    </button>
                  </div>

                  <div className="vr vr-swap">
                    <span className="vl vl-2">2 Votes</span>
                    <PlayerPicker
                      match={match}
                      value={entry.v2}
                      other1={entry.v3}
                      other2={entry.v1}
                      label={`2 votes for ${match.id}`}
                      hotPlayersByClub={hotPlayersByClub}
                      ineligible={ineligible}
                      onChange={(v) => updateField("v2", v)}
                    />
                    <button
                      type="button"
                      className="swap-btn"
                      title="Swap 2-vote and 1-vote players"
                      aria-label="Swap 2-vote and 1-vote players"
                      disabled={!entry.v2 && !entry.v1}
                      onClick={() => swapFields("v2", "v1")}
                    >
                      &#8645;
                    </button>
                  </div>

                  <div className="vr vr-swap">
                    <span className="vl vl-1">1 Vote</span>
                    <PlayerPicker
                      match={match}
                      value={entry.v1}
                      other1={entry.v3}
                      other2={entry.v2}
                      label={`1 vote for ${match.id}`}
                      hotPlayersByClub={hotPlayersByClub}
                      ineligible={ineligible}
                      onChange={(v) => updateField("v1", v)}
                    />
                    <span className="swap-spacer" aria-hidden="true" />
                  </div>

                  {dup && (
                    <div className="err">
                      Pick 3 different players before confirming.
                    </div>
                  )}

                  {flaggedInPicks.length > 0 && (
                    <div className="bb-warn-box" style={{ marginTop: 6 }}>
                      Heads up: {flaggedInPicks.join(" & ")} flagged INELIGIBLE
                      (still eligible to poll votes, cannot win medal).
                    </div>
                  )}

                  <div className="card-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={!any}
                      onClick={() => onDeleteVote(activeMode, match.id)}
                    >
                      Clear
                    </button>
                    <div className="bar-group">
                      {isConfirmed && isEditing && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setEditingMatches((prev) => {
                              const next = { ...prev };
                              delete next[match.id];
                              return next;
                            })
                          }
                        >
                          Done
                        </button>
                      )}
                      <button
                        type="button"
                        className={`btn btn-sm ${
                          isConfirmed ? "btn-ok" : "btn-p"
                        }`}
                        disabled={!all || dup}
                        onClick={() => {
                          const wasConfirmed = isConfirmed;
                          hapticTap([12, 24, 14]);
                          setEditingMatches((prev) => {
                            if (!prev[match.id]) return prev;
                            const next = { ...prev };
                            delete next[match.id];
                            return next;
                          });
                          onSaveVote(
                            activeMode,
                            match.id,
                            { ...entry, ok: true },
                            `${match.id} tips confirmed`
                          );
                          if (!wasConfirmed) {
                            const nextPending = filteredGames.find(
                              (g) => g.id !== match.id && !predMap[g.id]?.ok
                            );
                            if (nextPending) {
                              window.setTimeout(
                                () => jumpToMatch(nextPending.id),
                                200
                              );
                            }
                          }
                        }}
                      >
                        {isConfirmed ? "✓ Confirmed" : "Confirm Tips"}
                      </button>
                    </div>
                  </div>
                </div>

                {isConfirmed ? (
                  <MatchRevealPanel
                    predictions={predictions}
                    matchId={match.id}
                    activeMode={activeMode}
                    userEntry={entry}
                    onOpenPlayer={onOpenPlayer}
                  />
                ) : (
                  <div className="reveal-locked">
                    <span aria-hidden="true">&#128274;</span>{" "}
                    {otherMatesConfirmed > 0
                      ? `${otherMatesConfirmed} mate${
                          otherMatesConfirmed === 1 ? "" : "s"
                        } locked in — confirm your tips to reveal their picks`
                      : "Confirm your tips to unlock mates' picks for this game"}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {readyRows.length > 0 && (
        <div className="fab-bar">
          <button
            type="button"
            className="fab-pill fab-confirm"
            onClick={() => {
              hapticTap([12, 24, 14]);
              onBulkConfirm(readyRows, round);
            }}
          >
            <span>&#10003;</span>
            <span>
              Confirm {readyRows.length} Ready{" "}
              {readyRows.length === 1 ? "Match" : "Matches"}
            </span>
          </button>
        </div>
      )}

      {roundGridOpen && (
        <div
          className="bd bd-mob-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRoundGridOpen(false);
          }}
        >
          <div
            className="mod mod-mob-sheet rg-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Select AFL Round"
          >
            <div className="sheet-handle mob-only-handle" aria-hidden="true" />
            <div className="mod-head">
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                  2027 Season Rounds
                </h3>
                <div className="sub" style={{ marginTop: 2 }}>
                  {activeMode === CONFIG.AFL ? "AFL.com.au" : activeMode}:{" "}
                  <strong>
                    {seasonProgress.doneTotal}/{seasonProgress.totalGames}
                  </strong>{" "}
                  matches confirmed
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setRoundGridOpen(false)}
                aria-label="Close round picker"
              >
                &times;
              </button>
            </div>

            <div className="rg-grid">
              {seasonProgress.byRound.map((item) => {
                const stateCls = item.complete
                  ? "rg-ok"
                  : item.partial
                  ? "rg-part"
                  : "rg-open";
                const isCur = item.r === round;
                return (
                  <button
                    key={item.r}
                    type="button"
                    className={`rg-tile ${stateCls} ${isCur ? "is-cur" : ""}`}
                    onClick={() => {
                      hapticTap(6);
                      setRound(item.r);
                      setRoundGridOpen(false);
                    }}
                  >
                    <span className="rg-num">R{item.r}</span>
                    <span className="rg-cnt">
                      {item.complete ? "✓" : `${item.done}/${item.total}`}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rg-foot">
              <div className="rg-legend">
                <span className="rg-leg-item">
                  <i className="rg-leg-dot rg-ok" /> Complete
                </span>
                <span className="rg-leg-item">
                  <i className="rg-leg-dot rg-part" /> In Progress
                </span>
                <span className="rg-leg-item">
                  <i className="rg-leg-dot rg-open" /> Pending
                </span>
              </div>
              {activeRound !== round && (
                <button
                  type="button"
                  className="btn btn-sm btn-p"
                  onClick={() => {
                    hapticTap(8);
                    setRound(activeRound);
                    setRoundGridOpen(false);
                  }}
                >
                  Next Pending (R{activeRound})
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
