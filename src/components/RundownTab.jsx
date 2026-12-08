import { useEffect, useMemo, useState } from "react";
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
import { calcVoteStealers } from "../lib/analytics";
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

const DEFAULT_WEIGHTS = {
  Gunners: 22.5,
  Rags: 22.5,
  Niko: 22.5,
  Jarrod: 22.5,
  AFL: 10,
};

export function RundownTab({
  predictions,
  ineligible = {},
  onGoFixtures,
  onSeedDemo,
  onOpenPlayer,
  onOpenCompare,
  onToast,
}) {
  const [firstW, setFirstW] = useState(5);
  const [lastW, setLastW] = useState(5);
  const [openClubs, setOpenClubs] = useState({});
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [weightsOpen, setWeightsOpen] = useState(false);
  const [weights, setWeights] = useState(() => ({ ...DEFAULT_WEIGHTS }));
  const [stealerFilter, setStealerFilter] = useState("all");
  const [replayRound, setReplayRound] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);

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

  const lastR = all.lastR || 1;
  const displayRound =
    replayRound != null ? Math.min(Math.max(1, replayRound), lastR) : lastR;
  const isTimeMachine = displayRound < lastR;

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

  const voteStealers = useMemo(
    () => calcVoteStealers(all.list),
    [all.list]
  );

  const filteredStealers = useMemo(() => {
    if (stealerFilter === "crowded") {
      return voteStealers.filter(
        (c) => c.category === "crowded" || c.category === "duo"
      );
    }
    if (stealerFilter === "solo") {
      return voteStealers
        .filter((c) => c.category === "solo")
        .sort((a, b) => b.topShare - a.topShare);
    }
    return voteStealers;
  }, [voteStealers, stealerFilter]);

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
  const replayVisibleList = eligibleOnly
    ? replayStandings.list.filter((p) => !ineligible?.[p.p])
    : replayStandings.list;

  const leader = visibleList[0] || all.list[0];
  const runner = visibleList[1];
  const margin = runner
    ? formatVotes(leader.tot - runner.tot, true)
    : formatVotes(leader.tot, true);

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
      <div className="head">
        <div>
          <h2>Season Rundown</h2>
          <p className="sub">
            {isCustomWeights
              ? "What-If Sandbox active — temporary custom weights applied."
              : "Consensus model: 90% Gunners, Rags, Niko & Jarrod + 10% AFL.com.au Control."}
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
            { rec: replayVisibleList[1], place: 2, medal: "🥈", cls: "pod-2" },
            { rec: replayVisibleList[0], place: 1, medal: "🥇", cls: "pod-1" },
            { rec: replayVisibleList[2], place: 3, medal: "🥉", cls: "pod-3" },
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
                  : `-${formatVotes(p1.tot - p.tot, true)}v behind #1`;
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
                      {slot.medal} #{slot.place}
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
                      <div className="pod-name">{p.p}</div>
                      <div className="sub" style={{ fontSize: 11.5 }}>
                        {clubName(p.c)}
                      </div>
                    </div>
                  </div>

                  <div className="pod-metrics">
                    <div className="pod-votes">
                      <strong>{formatVotes(p.tot, true)}</strong>
                      <span>votes</span>
                    </div>
                    <div className="pod-meta">
                      <span className="pod-gap">{gapText}</span>
                      <span className="sub" style={{ fontSize: 11 }}>
                        Pace {formatVotes(calcProjectedPace(p.tot, displayRound), true)}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
        </div>
      )}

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

      {lastR >= 2 && (
        <div
          className={`card tm-bar ${isTimeMachine || isPlaying ? "tm-active" : ""}`}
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

      <div className="rd-top">
        <div className="card">
          <div className="ch">
            <div>
              <h3>
                {eligibleOnly
                  ? "Eligible Consensus Top 10"
                  : "Overall Consensus Top 10"}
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
            {isTimeMachine && (
              <span className="pill p-warn">Replay Mode</span>
            )}
          </div>
          <RundownTable
            rows={replayVisibleList.slice(0, 10)}
            emptyMsg="No votes yet."
            maxTot={replayVisibleList[0]?.tot}
            onOpenPlayer={onOpenPlayer}
            movementMap={replayMovement}
            showNewTop10
            paceLastR={displayRound}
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

      {voteStealers.length > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="ch">
            <div>
              <h3>Vote Stealers — Teammate Cannibalisation Radar</h3>
              <p className="sub">
                Spot Solo Stars hoovering club votes vs Crowded Midfields
                splitting 3-2-1 votes among teammates.
              </p>
            </div>
            <div className="seg">
              {[
                { id: "all", label: "All Clubs" },
                { id: "crowded", label: "High Risk" },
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
          </div>

          <div className="vs-grid">
            {filteredStealers.map((item) => {
              const toneCls =
                item.tone === "ok"
                  ? "p-ok"
                  : item.tone === "err"
                  ? "p-err"
                  : item.tone === "warn"
                  ? "p-warn"
                  : "p-info";
              const baseColor = clubColor(item.club);
              return (
                <div key={item.club} className="vs-card">
                  <div className="vs-head">
                    <div className="vs-club">
                      <ClubBadge code={item.club} />
                      <strong>{item.name}</strong>
                    </div>
                    <span
                      className={`pill ${toneCls}`}
                      style={{ fontSize: 10.5, padding: "2px 7px" }}
                    >
                      {item.tag}
                    </span>
                  </div>

                  <div
                    className="vs-bar"
                    title={item.top3
                      .map((x) => `${x.p}: ${x.pct}%`)
                      .join(" · ")}
                  >
                    {item.top3.map((p, idx) => (
                      <div
                        key={p.p}
                        className={`vs-seg vs-seg-${idx + 1}`}
                        style={{
                          width: `${Math.max(4, p.pct)}%`,
                          background: baseColor,
                          opacity: idx === 0 ? 1 : idx === 1 ? 0.62 : 0.34,
                        }}
                      />
                    ))}
                    {item.restPct > 0 && (
                      <div
                        className="vs-seg-rest"
                        style={{ width: `${item.restPct}%` }}
                      />
                    )}
                  </div>

                  <div className="vs-players">
                    {item.top3.map((p, idx) => (
                      <button
                        key={p.p}
                        type="button"
                        className="link-btn vs-p-row"
                        onClick={() => onOpenPlayer?.(p.p)}
                      >
                        <span className="vs-p-left">
                          <span
                            className="vs-dot"
                            style={{
                              background: baseColor,
                              opacity: idx === 0 ? 1 : idx === 1 ? 0.62 : 0.34,
                            }}
                          />
                          <span className="name-full">{p.p}</span>
                          <span className="name-short">
                            {shortPlayerName(p.p)}
                          </span>
                        </span>
                        <span className="vs-p-val">
                          <strong>{p.pct}%</strong> ({formatVotes(p.tot, true)}v)
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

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
