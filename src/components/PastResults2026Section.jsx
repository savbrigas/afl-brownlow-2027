import { useMemo, useState } from "react";
import { CONFIG, clubName } from "../data/config";
import { formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { get2026Archive } from "../lib/pastResults2026";
import { ClubBadge } from "./ClubBadge";
import { CollapsibleCard } from "./CollapsibleCard";

const CLUB_CODES = Object.keys(CONFIG.CLUBS).sort((a, b) =>
  clubName(a).localeCompare(clubName(b))
);

export function PastResults2026Section({ onOpenPlayer }) {
  const archive = useMemo(() => get2026Archive(), []);

  // Leaderboard filters
  const [lbMode, setLbMode] = useState("all"); // "all" | "darlings" | "overrated"
  const [lbSearch, setLbSearch] = useState("");
  const [lbClub, setLbClub] = useState("ALL");

  // Round-by-round archive filters
  const [roundKey, setRoundKey] = useState("OR");
  const [matchClub, setMatchClub] = useState("ALL");
  const [showAllSeats, setShowAllSeats] = useState(true);

  const winner2026 = archive.leaderboard[0] || null;
  const topGroupAcc = archive.accuracyBoard[0] || null;
  const topMateAcc =
    archive.accuracyBoard.find((r) => !r.isConsensus) || null;
  const biggestShock = archive.umpireDarlings[0] || null;

  const visibleLeaderboard = useMemo(() => {
    const base =
      lbMode === "darlings"
        ? archive.umpireDarlings
        : lbMode === "overrated"
        ? archive.modelOverrated
        : archive.leaderboard;
    const sq = lbSearch.trim().toLowerCase();
    return base
      .filter((r) => {
        if (lbClub !== "ALL" && r.club26 !== lbClub && r.club27 !== lbClub) {
          return false;
        }
        if (sq && !r.p.toLowerCase().includes(sq)) return false;
        return true;
      })
      .slice(0, 35);
  }, [archive, lbMode, lbSearch, lbClub]);

  const roundIndex = archive.rounds.findIndex((r) => r.key === roundKey);

  const visibleMatches = useMemo(() => {
    return archive.matches.filter((m) => {
      if (matchClub !== "ALL") {
        if (m.h !== matchClub && m.a !== matchClub) return false;
        if (roundKey !== "ALL" && m.roundKey !== roundKey) return false;
        return true;
      }
      return m.roundKey === roundKey;
    });
  }, [archive.matches, roundKey, matchClub]);

  const roundRanking =
    roundKey !== "ALL" ? archive.roundWinners[roundKey] || [] : [];
  const topRoundMate = roundRanking.find((r) => !r.isConsensus) || null;

  return (
    <>
      {/* 2026 Season KPI Hero Strip */}
      <div className="kpi-grid kpi-grid-3">
        <div
          className="kpi clickable-row"
          onClick={() => winner2026 && onOpenPlayer?.(winner2026.p)}
        >
          <div className="kpi-lbl">2026 Brownlow Medallist</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            {winner2026 ? winner2026.p : "—"}
          </div>
          <div className="kpi-sub">
            {winner2026 ? (
              <>
                <ClubBadge code={winner2026.club26} />{" "}
                <strong>{winner2026.offTot}v</strong> official ({winner2026.off3}
                /{winner2026.off2}/{winner2026.off1}) · Model:{" "}
                <strong>{formatVotes(winner2026.consTot, true)}v</strong>
              </>
            ) : (
              "—"
            )}
          </div>
        </div>

        <div className="kpi">
          <div className="kpi-lbl">2026 Accuracy Champion</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            {topMateAcc
              ? `${topMateAcc.label} (${topMateAcc.accuracyPct}%)`
              : "—"}
          </div>
          <div className="kpi-sub">
            {topGroupAcc && topMateAcc ? (
              <>
                <strong>{topMateAcc.exactV3}</strong> exact 3v (
                {topMateAcc.exactV3Pct}%) · Crew{" "}
                <strong>{topGroupAcc.label}</strong>:{" "}
                <strong>{topGroupAcc.accuracyPct}%</strong> ({topGroupAcc.points}
                pts)
              </>
            ) : (
              "—"
            )}
          </div>
        </div>

        <div
          className="kpi clickable-row"
          onClick={() => biggestShock && onOpenPlayer?.(biggestShock.p)}
        >
          <div className="kpi-lbl">Biggest 2026 Umpire Shock</div>
          <div className="kpi-val" style={{ fontSize: 17 }}>
            {biggestShock ? biggestShock.p : "—"}
          </div>
          <div className="kpi-sub">
            {biggestShock ? (
              <>
                <ClubBadge code={biggestShock.club26} />{" "}
                <strong style={{ color: "var(--ok)" }}>
                  +{formatVotes(biggestShock.diff, true)}v
                </strong>{" "}
                above model ({biggestShock.offTot}v vs{" "}
                {formatVotes(biggestShock.consTot, true)}v)
              </>
            ) : (
              "—"
            )}
          </div>
        </div>
      </div>

      {/* 2026 Official Accuracy Scoreboard */}
      <CollapsibleCard
        title="2026 Official Tipster Accuracy Scoreboard"
        subtitle="Real 2026 Excel tips scored against all 207 official AFL Brownlow Medal matches. Exact 3v = 3pts · Exact 2v = 2pts · Exact 1v = 1pt · Right player wrong slot = 1pt (max 6/game)."
        badge={
          topGroupAcc
            ? `#1 ${topGroupAcc.label} (${topGroupAcc.accuracyPct}%)`
            : null
        }
        defaultOpenMobile
        defaultOpenDesktop
        style={{ marginBottom: 16 }}
      >
        <div style={{ overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>Tipster</th>
                <th className="r">Pts</th>
                <th className="r">Acc %</th>
                <th className="r proj-hide-xs">Pts/G</th>
                <th className="r">Exact 3v</th>
                <th className="r proj-hide-xs">Top-3 %</th>
                <th className="r proj-hide-sm">Perfect</th>
              </tr>
            </thead>
            <tbody>
              {archive.accuracyBoard.map((row, idx) => (
                <tr
                  key={row.name}
                  className={row.isConsensus ? "acc-cons-row" : ""}
                >
                  <td>
                    <span
                      className={`rank-badge ${
                        idx === 0
                          ? "rank-1"
                          : idx === 1
                          ? "rank-2"
                          : idx === 2
                          ? "rank-3"
                          : ""
                      }`}
                    >
                      {idx + 1}
                    </span>
                  </td>
                  <td>
                    <strong>{row.label}</strong>
                    <div className="sub" style={{ fontSize: 11 }}>
                      {row.gamesScored}/{archive.totalMatches} games
                      {row.gamesScored < 200 ? " (OR–R17)" : ""}
                    </div>
                  </td>
                  <td className="r">
                    <strong>{row.points}</strong>
                  </td>
                  <td className="r">
                    <strong>{row.accuracyPct}%</strong>
                  </td>
                  <td
                    className="r proj-hide-xs"
                    style={{ color: "var(--mut)" }}
                  >
                    {row.avgPtsPerGame.toFixed(2)}
                  </td>
                  <td className="r">
                    {row.exactV3}{" "}
                    <span className="sub" style={{ fontSize: 11 }}>
                      ({row.exactV3Pct}%)
                    </span>
                  </td>
                  <td className="r proj-hide-xs">{row.top3Pct}%</td>
                  <td className="r proj-hide-sm">{row.exactAll}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CollapsibleCard>

      {/* 2026 Official Brownlow Leaderboard vs Crew Predictions */}
      <CollapsibleCard
        title="2026 Official Brownlow Leaderboard vs Crew Tips"
        subtitle="Compare official 2026 AFL Brownlow votes against Crew Consensus and every individual tipster."
        badge="207 games"
        defaultOpenMobile
        defaultOpenDesktop
        style={{ marginBottom: 16 }}
      >
        <div
          className="bar"
          style={{ marginBottom: 12, padding: 10, gap: 8, flexWrap: "wrap" }}
        >
          <div className="seg" style={{ margin: 0 }}>
            <button
              type="button"
              className={lbMode === "all" ? "active" : ""}
              onClick={() => setLbMode("all")}
            >
              Official Top 35
            </button>
            <button
              type="button"
              className={lbMode === "darlings" ? "active" : ""}
              onClick={() => setLbMode("darlings")}
            >
              Umpire Darlings (+)
            </button>
            <button
              type="button"
              className={lbMode === "overrated" ? "active" : ""}
              onClick={() => setLbMode("overrated")}
            >
              Model Overrated (&minus;)
            </button>
          </div>

          <div className="bar-group" style={{ marginLeft: "auto" }}>
            <select
              className="sel"
              style={{ width: "auto", minWidth: 120 }}
              value={lbClub}
              onChange={(e) => setLbClub(e.target.value)}
              aria-label="Filter 2026 leaderboard by club"
            >
              <option value="ALL">All 18 Clubs</option>
              {CLUB_CODES.map((c) => (
                <option key={c} value={c}>
                  {clubName(c)}
                </option>
              ))}
            </select>
            <input
              type="search"
              className="inp"
              style={{ width: 145 }}
              placeholder="Search player..."
              value={lbSearch}
              onChange={(e) => setLbSearch(e.target.value)}
              aria-label="Search 2026 leaderboard players"
            />
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th className="r">Official</th>
                <th className="r">Model</th>
                <th className="r">Diff</th>
                <th className="r proj-hide-sm">Gun</th>
                <th className="r proj-hide-sm">Rag</th>
                <th className="r proj-hide-sm">Jar</th>
                <th className="r proj-hide-xs">Nik*</th>
                <th className="r proj-hide-xs">AFL</th>
              </tr>
            </thead>
            <tbody>
              {visibleLeaderboard.map((r, idx) => {
                const rankCls =
                  lbMode === "all" && !lbSearch && lbClub === "ALL"
                    ? idx === 0
                      ? "rank-1"
                      : idx === 1
                      ? "rank-2"
                      : idx === 2
                      ? "rank-3"
                      : ""
                    : "";
                const medalCls =
                  lbMode === "all" && !lbSearch && lbClub === "ALL"
                    ? idx === 0
                      ? "row-medal-1"
                      : idx === 1
                      ? "row-medal-2"
                      : idx === 2
                      ? "row-medal-3"
                      : ""
                    : "";
                return (
                  <tr
                    key={r.p}
                    className={`clickable ${medalCls}`.trim()}
                    onClick={() => onOpenPlayer?.(r.p)}
                  >
                    <td>
                      <span className={`rank-badge ${rankCls}`}>
                        {idx + 1}
                      </span>
                    </td>
                    <td>
                      <div className="player-cell">
                        <ClubBadge code={r.club26} />
                        <div>
                          <strong title={r.p}>
                            <span className="name-full">{r.p}</span>
                            <span className="name-short">
                              {shortPlayerName(r.p)}
                            </span>
                          </strong>
                          {r.transferred && (
                            <div className="sub" style={{ fontSize: 10.5 }}>
                              2027: {r.club27}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="r">
                      <strong style={{ fontSize: 14 }}>{r.offTot}</strong>
                      <div className="sub" style={{ fontSize: 10.5 }}>
                        {r.off3}/{r.off2}/{r.off1}
                      </div>
                    </td>
                    <td className="r" style={{ color: "var(--mut)" }}>
                      {formatVotes(r.consTot, true)}
                    </td>
                    <td className="r">
                      <span
                        className={`mv-badge ${
                          r.diff >= 2
                            ? "mv-up"
                            : r.diff <= -2
                            ? "mv-down"
                            : "mv-flat"
                        }`}
                      >
                        {r.diff > 0 ? "+" : ""}
                        {formatVotes(r.diff, true)}
                      </span>
                    </td>
                    <td className="r proj-hide-sm">{r.bySeat.Gunners || 0}</td>
                    <td className="r proj-hide-sm">{r.bySeat.Rags || 0}</td>
                    <td className="r proj-hide-sm">{r.bySeat.Jarrod || 0}</td>
                    <td
                      className="r proj-hide-xs"
                      style={{ color: "var(--mut)" }}
                    >
                      {r.bySeat.Niko || 0}
                    </td>
                    <td
                      className="r proj-hide-xs"
                      style={{ color: "var(--mut)" }}
                    >
                      {r.bySeat[CONFIG.AFL] || 0}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="sub" style={{ marginTop: 8, fontSize: 11.5 }}>
          *Niko submitted 2026 tips from Opening Round through Round 17 (144
          games). Green diff means AFL umpires awarded more votes than the crew
          model predicted.
        </p>
      </CollapsibleCard>

      {/* 2026 Round-by-Round Match Tips & Official Results Archive */}
      <CollapsibleCard
        title="2026 Round-by-Round Tips &amp; Official Results"
        subtitle="Inspect every 2026 match: official AFL umpire 3–2–1 votes vs each mate's picks with exact-slot &amp; top-3 hit highlights."
        badge={`${visibleMatches.length} matches`}
        defaultOpenMobile={false}
        defaultOpenDesktop
      >
        <div className="past-round-bar">
          <div className="bar-group">
            <button
              type="button"
              className="btn btn-sm"
              disabled={roundKey === "ALL" || roundIndex <= 0}
              onClick={() =>
                roundIndex > 0 && setRoundKey(archive.rounds[roundIndex - 1].key)
              }
              aria-label="Previous 2026 round"
            >
              &larr;
            </button>
            <select
              className="sel"
              style={{ width: "auto", minWidth: 145, fontWeight: 700 }}
              value={roundKey}
              onChange={(e) => setRoundKey(e.target.value)}
              aria-label="Select 2026 round"
            >
              {matchClub !== "ALL" && (
                <option value="ALL">All 2026 Rounds</option>
              )}
              {archive.rounds.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-sm"
              disabled={
                roundKey === "ALL" || roundIndex >= archive.rounds.length - 1
              }
              onClick={() =>
                roundIndex >= 0 &&
                roundIndex < archive.rounds.length - 1 &&
                setRoundKey(archive.rounds[roundIndex + 1].key)
              }
              aria-label="Next 2026 round"
            >
              &rarr;
            </button>
          </div>

          <div className="bar-group">
            <select
              className="sel"
              style={{ width: "auto", minWidth: 130 }}
              value={matchClub}
              onChange={(e) => {
                const next = e.target.value;
                setMatchClub(next);
                if (next === "ALL" && roundKey === "ALL") {
                  setRoundKey("OR");
                }
              }}
              aria-label="Filter 2026 matches by club"
            >
              <option value="ALL">All Clubs</option>
              {CLUB_CODES.map((c) => (
                <option key={c} value={c}>
                  {clubName(c)}
                </option>
              ))}
            </select>
            <label className="elig-toggle" style={{ fontSize: 12 }}>
              <input
                type="checkbox"
                checked={showAllSeats}
                onChange={(e) => setShowAllSeats(e.target.checked)}
              />
              <span>All Mates</span>
            </label>
          </div>
        </div>

        {/* Round Winner Summary Strip */}
        {roundRanking.length > 0 && (
          <div className="past-round-summary">
            {topRoundMate && (
              <span className="pill p-ok" style={{ fontSize: 11.5 }}>
                &#127942; Top Mate: {topRoundMate.label} ({topRoundMate.pts}/
                {topRoundMate.maxPts} · {topRoundMate.pct}%)
              </span>
            )}
            <div className="past-round-scores">
              {roundRanking.map((r) => (
                <span
                  key={r.name}
                  className={`pill ${r.isConsensus ? "p-info" : "p-no"}`}
                  style={{ fontSize: 11 }}
                >
                  {r.name === CONFIG.AFL ? "AFL" : r.label}:{" "}
                  <strong>
                    {r.pts}/{r.maxPts}
                  </strong>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="past-legend">
          <span className="past-chip past-chip-exact">Exact slot hit</span>
          <span className="past-chip past-chip-hit">Polled (diff slot)</span>
          <span className="past-chip past-chip-miss">Missed</span>
        </div>

        <div className="past-match-grid">
          {visibleMatches.map((m) => {
            const rowsToShow = showAllSeats
              ? m.seatRows
              : m.seatRows.filter((s) => s.isConsensus);
            return (
              <div key={m.id} className="past-match-card">
                <div className="sim-du-head">
                  <div className="match-title" style={{ fontSize: 13 }}>
                    <span
                      className="pill p-no"
                      style={{ fontSize: 10, padding: "1px 6px" }}
                    >
                      {m.roundKey === "OR" ? "OR" : `R${m.roundKey}`}
                    </span>
                    <ClubBadge code={m.h} /> {clubName(m.h)}
                    <span className="sub">vs</span>
                    <ClubBadge code={m.a} /> {clubName(m.a)}
                  </div>
                  <span className="sub" style={{ fontSize: 11 }}>
                    {m.id}
                  </span>
                </div>

                {/* Official 2026 Umpire Votes */}
                {m.official && (
                  <div className="past-off-row">
                    <span className="past-off-lbl">Official</span>
                    <div className="reveal-picks">
                      {[
                        { pts: 3, name: m.official.v3, cls: "rv-3" },
                        { pts: 2, name: m.official.v2, cls: "rv-2" },
                        { pts: 1, name: m.official.v1, cls: "rv-1" },
                      ].map((pk) => (
                        <button
                          key={`off-${pk.pts}`}
                          type="button"
                          className={`rv-chip ${pk.cls}`}
                          onClick={() => onOpenPlayer?.(pk.name)}
                        >
                          <span className="rv-pts">{pk.pts}</span>
                          <span>{shortPlayerName(pk.name)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Mate / Consensus Tips */}
                <div className="sim-du-rows">
                  {rowsToShow.map((sr) => (
                    <div
                      key={sr.name}
                      className={`past-tip-row ${
                        sr.isConsensus ? "past-tip-cons" : ""
                      }`}
                    >
                      <span className="sim-du-who">{sr.label}</span>
                      {sr.scored ? (
                        <>
                          <div className="reveal-picks">
                            {sr.scored.slots.map((sl) => (
                              <button
                                key={`${sr.name}-${sl.pts}`}
                                type="button"
                                className={`past-chip ${
                                  sl.status === "exact"
                                    ? "past-chip-exact"
                                    : sl.status === "inTop3"
                                    ? "past-chip-hit"
                                    : "past-chip-miss"
                                }`}
                                onClick={() => onOpenPlayer?.(sl.name)}
                              >
                                <span className="past-chip-pts">{sl.pts}</span>
                                <span>{shortPlayerName(sl.name)}</span>
                              </button>
                            ))}
                          </div>
                          <span
                            className={`past-score-pill ${
                              sr.scored.isPerfect
                                ? "past-score-perf"
                                : sr.scored.points >= 4
                                ? "past-score-hi"
                                : ""
                            }`}
                            title={`${sr.scored.points} out of 6 accuracy points`}
                          >
                            {sr.scored.points}/6
                            {sr.scored.isPerfect ? " ★" : ""}
                          </span>
                        </>
                      ) : (
                        <span className="sub" style={{ fontSize: 11 }}>
                          No tip submitted
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </CollapsibleCard>
    </>
  );
}
