import { useMemo, useState } from "react";
import { CONFIG, clubColor, clubName } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { calcStandings, formatCount, formatVotes } from "../lib/consensus";
import {
  buildRoundRecapText,
  calcDynamicInsights,
  calcMovementMap,
  calcProjectedPace,
} from "../lib/insights";
import { shortPlayerName } from "../lib/format";
import { ClubBadge } from "./ClubBadge";
import { MovementBadge } from "./MovementBadge";
import { VoteRaceChart } from "./VoteRaceChart";

function RundownTable({
  rows,
  emptyMsg,
  maxTot,
  onOpenPlayer,
  movementMap = null,
  showNewTop10 = false,
  paceLastR = 0,
  ineligible = {},
}) {
  if (!rows.length) {
    return (
      <p className="sub" style={{ padding: "12px 0" }}>
        {emptyMsg}
      </p>
    );
  }
  const top = maxTot || rows[0]?.tot || 1;

  return (
    <div style={{ overflowX: "auto" }}>
      <table className="tbl">
        <thead>
          <tr>
            <th>#</th>
            <th>Player</th>
            <th className="r">3-2-1</th>
            {paceLastR > 0 && <th className="r">24R Pace</th>}
            <th className="r">Votes</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const pct = Math.max(4, Math.round((r.tot / top) * 100));
            const rankCls =
              i === 0 ? "rank-1" : i === 1 ? "rank-2" : i === 2 ? "rank-3" : "";
            const mv = movementMap ? movementMap[r.p] : null;
            const isSusp = Boolean(ineligible?.[r.p]);
            return (
              <tr
                key={r.p}
                className={`clickable ${isSusp ? "row-inelig" : ""}`}
                onClick={() => onOpenPlayer(r.p)}
              >
                <td>
                  <div className="rank-cell">
                    <span className={`rank-badge ${rankCls}`}>{i + 1}</span>
                    {mv && (
                      <MovementBadge
                        movement={mv}
                        showNewTop10={showNewTop10}
                      />
                    )}
                  </div>
                </td>
                <td>
                  <div className="player-cell">
                    <ClubBadge code={r.c} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="player-name-line">
                        <span style={{ fontWeight: 700 }} title={r.p}>
                          <span className="name-full">{r.p}</span>
                          <span className="name-short">
                            {shortPlayerName(r.p)}
                          </span>
                        </span>
                        {isSusp && (
                          <span
                            className="inelig-pill"
                            title={ineligible[r.p].reason || "Suspended"}
                          >
                            INELIGIBLE
                          </span>
                        )}
                      </div>
                      <div className="player-bar-track">
                        <div
                          className="player-bar-fill"
                          style={{
                            width: `${pct}%`,
                            background: i === 0 ? "var(--acc)" : clubColor(r.c),
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </td>
                <td className="r" style={{ color: "var(--mut)" }}>
                  {formatCount(r.c3, true)}/{formatCount(r.c2, true)}/
                  {formatCount(r.c1, true)}
                </td>
                {paceLastR > 0 && (
                  <td className="r" style={{ color: "var(--mut)" }}>
                    {formatVotes(calcProjectedPace(r.tot, paceLastR), true)}
                  </td>
                )}
                <td className="r">
                  <strong style={{ fontSize: 14 }}>
                    {formatVotes(r.tot, true)}
                  </strong>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function RundownTab({
  predictions,
  ineligible = {},
  onGoFixtures,
  onSeedDemo,
  onOpenPlayer,
  onToast,
}) {
  const [firstW, setFirstW] = useState(5);
  const [lastW, setLastW] = useState(5);
  const [openClubs, setOpenClubs] = useState({});
  const [eligibleOnly, setEligibleOnly] = useState(false);

  const all = useMemo(
    () => calcStandings(predictions, "Consensus", 1, 24),
    [predictions]
  );

  const lastR = all.lastR || 1;

  const movementMap = useMemo(
    () =>
      all.list.length
        ? calcMovementMap(predictions, "Consensus", lastR)
        : {},
    [predictions, all.list.length, lastR]
  );

  const insights = useMemo(
    () =>
      all.list.length
        ? calcDynamicInsights(predictions, lastR, all, movementMap)
        : [],
    [predictions, lastR, all, movementMap]
  );

  if (!all.list.length) {
    return (
      <section>
        <div className="head">
          <div>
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

  const leader = visibleList[0] || all.list[0];
  const runner = visibleList[1];
  const margin = runner
    ? formatVotes(leader.tot - runner.tot, true)
    : formatVotes(leader.tot, true);

  const firstN = calcStandings(predictions, "Consensus", 1, firstW);
  const lastStart = Math.max(1, lastR - lastW + 1);
  const lastN = calcStandings(predictions, "Consensus", lastStart, lastR);

  const byClub = {};
  Object.keys(CONFIG.CLUBS).forEach((c) => {
    byClub[c] = [];
  });
  all.list.forEach((p) => {
    if (byClub[p.c]) byClub[p.c].push(p);
  });

  const clubsWithVotes = Object.keys(byClub).filter(
    (c) => byClub[c].length > 0
  ).length;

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
      <div className="head">
        <div>
          <h2>Season Rundown</h2>
          <p className="sub">
            Consensus model: 90% Gunners, Rags, Niko &amp; Jarrod + 10%
            AFL.com.au Control.
          </p>
        </div>
        <div className="bar-group">
          {ineligibleCount > 0 && (
            <label className="elig-toggle">
              <input
                type="checkbox"
                checked={eligibleOnly}
                onChange={(e) => setEligibleOnly(e.target.checked)}
              />
              <span>Eligible Only ({ineligibleCount} out)</span>
            </label>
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

      <div className="kpi-grid">
        <div className="kpi">
          <div className="kpi-lbl">
            {eligibleOnly ? "Eligible Medal Leader" : "Brownlow Leader"}
          </div>
          <div
            className="kpi-val"
            style={{
              fontSize: 17,
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexWrap: "wrap",
            }}
          >
            <span>{leader.p}</span>
            {ineligible?.[leader.p] && (
              <span className="inelig-pill">INELIGIBLE</span>
            )}
          </div>
          <div className="kpi-sub">
            <ClubBadge code={leader.c} />{" "}
            <strong>{formatVotes(leader.tot, true)}</strong> votes (+{margin}) ·
            Pace {formatVotes(calcProjectedPace(leader.tot, lastR), true)}
          </div>
        </div>

        <div className="kpi">
          <div className="kpi-lbl">Season Progress</div>
          <div className="kpi-val">
            Round {lastR}{" "}
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--mut)" }}>
              / 24
            </span>
          </div>
          <div className="kpi-sub">
            {all.scoredGames} of {FIXTURES.length} matches scored
          </div>
        </div>

        <div className="kpi">
          <div className="kpi-lbl">Active Predictors</div>
          <div className="kpi-val">
            {all.activeUsers}{" "}
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--mut)" }}>
              / {CONFIG.USERS.length}
            </span>
          </div>
          <div className="kpi-sub">90% Group + 10% AFL.com.au</div>
        </div>

        <div className="kpi">
          <div className="kpi-lbl">Players Polled</div>
          <div className="kpi-val">{all.list.length}</div>
          <div className="kpi-sub">Across {clubsWithVotes} AFL clubs</div>
        </div>
      </div>

      {insights.length > 0 && (
        <div className="ins-grid" aria-label="Dynamic round insights">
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
      )}

      <VoteRaceChart
        topPlayers={visibleList}
        lastRound={lastR}
        onOpenPlayer={onOpenPlayer}
      />

      <div className="rd-top">
        <div className="card">
          <div className="ch">
            <div>
              <h3>
                {eligibleOnly
                  ? "Eligible Consensus Top 10"
                  : "Overall Consensus Top 10"}
              </h3>
              <p className="sub">
                Through Round {lastR}
                {lastR >= 2 ? ` · Movement vs Round ${lastR - 1}` : ""} · Click
                any player for breakdown
              </p>
            </div>
          </div>
          <RundownTable
            rows={visibleList.slice(0, 10)}
            emptyMsg="No votes yet."
            maxTot={visibleList[0]?.tot}
            onOpenPlayer={onOpenPlayer}
            movementMap={movementMap}
            showNewTop10
            paceLastR={lastR}
            ineligible={ineligible}
          />
        </div>

        <div className="rd-col">
          <div className="card">
            <div className="ch">
              <div>
                <h3>Leaders After First {firstW} Rounds</h3>
                <p className="sub">Rounds 1&ndash;{firstW}</p>
              </div>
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
            </div>
            <RundownTable
              rows={firstN.list.slice(0, 5)}
              emptyMsg={`No confirmed votes in Rounds 1–${firstW}.`}
              maxTot={firstN.list[0]?.tot}
              onOpenPlayer={onOpenPlayer}
              ineligible={ineligible}
            />
          </div>

          <div className="card">
            <div className="ch">
              <div>
                <h3>Best in Last {lastW} Rounds</h3>
                <p className="sub">
                  Rounds {lastStart}&ndash;{lastR}
                </p>
              </div>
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
            </div>
            <RundownTable
              rows={lastN.list.slice(0, 5)}
              emptyMsg={`No confirmed votes in Rounds ${lastStart}–${lastR}.`}
              maxTot={lastN.list[0]?.tot}
              onOpenPlayer={onOpenPlayer}
              ineligible={ineligible}
            />
          </div>
        </div>
      </div>

      <div className="card">
        <div className="ch">
          <div>
            <h3>Leaders per Club</h3>
            <p className="sub">
              Click any club card to expand the #2 and #3 vote-getters from that
              club.
            </p>
          </div>
        </div>
        <div className="cg">
          {Object.keys(CONFIG.CLUBS)
            .sort()
            .map((club) => {
              const list = byClub[club] || [];
              const top = list[0];
              const next2 = list.slice(1, 3);
              const isOpen = Boolean(openClubs[club]);

              return (
                <div key={club} className={`cc ${isOpen ? "open" : ""}`}>
                  <button
                    type="button"
                    className="cc-h"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenClubs((prev) => ({ ...prev, [club]: !prev[club] }))
                    }
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        minWidth: 0,
                      }}
                    >
                      <ClubBadge code={club} />
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: 13,
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {top ? top.p : "No votes yet"}
                        </div>
                        <div className="sub" style={{ fontSize: 12 }}>
                          {clubName(club)}
                        </div>
                      </div>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexShrink: 0,
                      }}
                    >
                      <strong>{top ? formatVotes(top.tot, true) : "0"}</strong>
                      <span className="chev">&#9662;</span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="cc-b">
                      {top && (
                        <div className="rn">
                          <button
                            type="button"
                            className="link-btn"
                            onClick={() => onOpenPlayer(top.p)}
                          >
                            <strong style={{ color: "var(--gold)" }}>#1</strong>{" "}
                            {top.p}
                          </button>
                          <strong>{formatVotes(top.tot, true)}</strong>
                        </div>
                      )}
                      {next2.length ? (
                        next2.map((x, idx) => (
                          <div key={x.p} className="rn">
                            <button
                              type="button"
                              className="link-btn"
                              onClick={() => onOpenPlayer(x.p)}
                            >
                              <strong style={{ color: "var(--mut)" }}>
                                #{idx + 2}
                              </strong>{" "}
                              {x.p}
                            </button>
                            <strong>{formatVotes(x.tot, true)}</strong>
                          </div>
                        ))
                      ) : (
                        <div className="rn" style={{ color: "var(--mut)" }}>
                          No additional vote-getters yet.
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </div>
    </section>
  );
}
