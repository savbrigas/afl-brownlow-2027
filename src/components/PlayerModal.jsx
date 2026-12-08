import { useMemo, useState } from "react";
import { CONFIG, clubName } from "../data/config";
import { calcPlayerDeepStats } from "../lib/analytics";
import { formatCount, formatVotes } from "../lib/consensus";
import { ClubBadge } from "./ClubBadge";

export function PlayerModal({
  playerName,
  predictions,
  ineligible,
  onToggleIneligible,
  onComparePlayer,
  onClose,
}) {
  const [reason, setReason] = useState("Suspended");

  const stats = useMemo(
    () => (playerName ? calcPlayerDeepStats(predictions, playerName) : null),
    [predictions, playerName]
  );

  if (!playerName || !stats) return null;

  const { club } = stats;
  const ineligInfo = ineligible?.[playerName] || null;
  const sources = [...CONFIG.USERS, CONFIG.AFL];
  const maxMateTot = Math.max(
    1,
    ...stats.mateTotals.map((m) => Number(m.tot) || 0)
  );

  return (
    <div
      className="bd"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="mod mod-wide"
        role="dialog"
        aria-modal="true"
        aria-label={`${playerName} vote breakdown`}
      >
        <div className="mod-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ClubBadge code={club} />
            <div>
              <h3
                style={{
                  margin: 0,
                  fontSize: 18,
                  fontWeight: 800,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <span>{playerName}</span>
                {stats.rank && (
                  <span className="pill p-info" style={{ fontSize: 11 }}>
                    #{stats.rank} Overall
                  </span>
                )}
                {ineligInfo && (
                  <span className="inelig-pill">INELIGIBLE</span>
                )}
              </h3>
              <div className="sub">
                {clubName(club)} · Consensus Total:{" "}
                <strong>{formatVotes(stats.tot, true)}</strong> votes
                {stats.lastR > 0
                  ? ` · 24R Pace: ${formatVotes(stats.pace, true)}`
                  : ""}
              </div>
            </div>
          </div>
          <div className="bar-group" style={{ gap: 6 }}>
            {onComparePlayer && (
              <button
                type="button"
                className="btn btn-sm btn-p"
                onClick={() => onComparePlayer(playerName)}
              >
                Compare vs...
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        </div>

        {onToggleIneligible && (
          <div className={`inelig-bar ${ineligInfo ? "is-flagged" : ""}`}>
            {ineligInfo ? (
              <>
                <div className="inelig-bar-text">
                  <strong>Ineligible for Brownlow Medal</strong>
                  <span className="sub" style={{ fontSize: 12 }}>
                    {" "}
                    · {ineligInfo.reason} (flagged by {ineligInfo.flagged_by})
                  </span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onToggleIneligible(playerName, false)}
                >
                  Restore Eligible
                </button>
              </>
            ) : (
              <>
                <input
                  type="text"
                  className="inp inelig-reason-inp"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason (e.g. Suspended R6)"
                  aria-label="Ineligibility reason"
                />
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() =>
                    onToggleIneligible(
                      playerName,
                      true,
                      reason.trim() || "Suspended"
                    )
                  }
                >
                  Flag Ineligible
                </button>
              </>
            )}
          </div>
        )}

        {/* Scout KPI Strip */}
        <div className="pm-scout-grid">
          <div className="pm-kpi">
            <span className="kpi-lbl">Poll Rate</span>
            <strong>{stats.pollRatePct}%</strong>
            <span className="sub" style={{ fontSize: 11 }}>
              {stats.polledRounds}/{stats.playedRounds} rounds
            </span>
          </div>
          <div className="pm-kpi">
            <span className="kpi-lbl">Poll Streak</span>
            <strong>
              {stats.currentStreak > 0
                ? `${stats.currentStreak} straight`
                : "0 active"}
            </strong>
            <span className="sub" style={{ fontSize: 11 }}>
              Best: {stats.longestStreak} in a row
            </span>
          </div>
          <div className="pm-kpi">
            <span className="kpi-lbl">3-Vote Games</span>
            <strong>{formatCount(stats.c3, true)}</strong>
            <span className="sub" style={{ fontSize: 11 }}>
              {stats.conv3vPct}% of polled games
            </span>
          </div>
          <div className="pm-kpi">
            <span className="kpi-lbl">Home / Away</span>
            <strong>
              {formatVotes(stats.homeVotes, true)} /{" "}
              {formatVotes(stats.awayVotes, true)}
            </strong>
            <span className="sub" style={{ fontSize: 11 }}>
              {stats.homeGames}H · {stats.awayGames}A scored
            </span>
          </div>
        </div>

        {/* 24-Round Visual Heatmap */}
        <div className="pm-section">
          <div className="pm-sec-head">
            <strong>24-Round Vote Heatmap</strong>
            <div className="hm-legend">
              <span>
                <i className="hm-dot hm-v3" /> 3v
              </span>
              <span>
                <i className="hm-dot hm-v2" /> 2v
              </span>
              <span>
                <i className="hm-dot hm-v1" /> 1v
              </span>
              <span>
                <i className="hm-dot hm-zero" /> 0v
              </span>
            </div>
          </div>
          <div className="hm-grid" aria-label="24-round vote heatmap">
            {stats.rounds24.map((cell) => {
              const titleText =
                cell.status === "bye"
                  ? `Round ${cell.r}: Bye`
                  : cell.match
                  ? `Round ${cell.r} ${cell.isHome ? "vs" : "@"} ${cell.opponent}${
                      cell.venue ? ` (${cell.venue})` : ""
                    }: ${
                      cell.played
                        ? `${formatVotes(cell.consV, true)} consensus votes`
                        : "Not yet scored"
                    }`
                  : `Round ${cell.r}`;
              return (
                <div
                  key={cell.r}
                  className={`hm-tile hm-${cell.status}`}
                  title={titleText}
                >
                  <span className="hm-r">R{cell.r}</span>
                  <span className="hm-v">
                    {cell.status === "bye"
                      ? "BYE"
                      : cell.status === "future"
                      ? "—"
                      : cell.consV > 0
                      ? formatVotes(cell.consV, true)
                      : "0"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Top Venues Split */}
        {stats.topVenues.length > 0 && (
          <div className="pm-venues">
            <span className="pm-venues-lbl">Top Grounds:</span>
            {stats.topVenues.map((v) => (
              <span key={v.venue} className="pm-venue-pill">
                <strong>{v.venue}</strong>{" "}
                <span>
                  {formatVotes(v.votes, true)}v ({v.games}g)
                </span>
              </span>
            ))}
          </div>
        )}

        {/* Per-Mate Vote Comparison Bars */}
        <div className="pm-section">
          <div className="pm-sec-head">
            <strong>Mate-by-Mate Rating</strong>
            <span className="sub" style={{ fontSize: 11.5 }}>
              Total votes (3s / 2s / 1s)
            </span>
          </div>
          <div className="pm-mate-bars">
            {stats.mateTotals.map((m) => {
              const widthPct =
                m.tot > 0 ? Math.max(6, Math.round((m.tot / maxMateTot) * 100)) : 0;
              return (
                <div key={m.source} className="pm-mate-row">
                  <span className="pm-mate-lbl">{m.label}</span>
                  <div className="pm-mate-track">
                    <div
                      className="pm-mate-fill"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className="pm-mate-val">
                    <strong>{formatVotes(m.tot, false)}</strong>{" "}
                    <span className="sub" style={{ fontSize: 11 }}>
                      ({formatCount(m.c3, false)}/{formatCount(m.c2, false)}/
                      {formatCount(m.c1, false)})
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Round-by-Round Match Table */}
        <div
          style={{
            overflowX: "auto",
            border: "1px solid var(--bd)",
            borderRadius: 10,
          }}
        >
          <table className="tbl">
            <thead>
              <tr>
                <th>Rnd</th>
                <th>Match</th>
                <th className="r">Consensus</th>
                {sources.map((s) => (
                  <th key={s} className="r">
                    {s === CONFIG.AFL ? "AFL" : s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {stats.byRoundTable.length > 0 ? (
                stats.byRoundTable.map((row) => (
                  <tr key={row.m.id}>
                    <td>
                      <strong>R{row.m.r}</strong>
                    </td>
                    <td>
                      <ClubBadge code={row.m.h} /> vs{" "}
                      <ClubBadge code={row.m.a} />
                    </td>
                    <td className="r">
                      <strong>{formatVotes(row.consV, true)}</strong>
                    </td>
                    {sources.map((s) => (
                      <td key={s} className="r">
                        {row.hits[s] ? (
                          <span
                            className={`vc ${
                              row.hits[s] === 3
                                ? "v-hi"
                                : row.hits[s] === 2
                                ? "v-md"
                                : "v-lo"
                            }`}
                          >
                            {row.hits[s]}
                          </span>
                        ) : (
                          <span style={{ color: "var(--bd)" }}>&ndash;</span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))
              ) : (
                <tr>
                  <td
                    colSpan={8}
                    className="sub"
                    style={{ textAlign: "center", padding: 16 }}
                  >
                    No individual confirmed votes recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
