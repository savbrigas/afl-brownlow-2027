import { useMemo, useState } from "react";
import { CONFIG } from "../data/config";
import { FIXTURES } from "../data/fixtures";
import { PLAYER_TO_CLUB } from "../data/players";
import { calcStandings, formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { ClubBadge } from "./ClubBadge";
import { CollapsibleCard } from "./CollapsibleCard";

const FIXTURE_MAP = {};
FIXTURES.forEach((m) => {
  FIXTURE_MAP[m.id] = m;
});

export function CrewRivalrySection({
  predictions,
  defaultMateA,
  onOpenPlayer,
  onOpenMatchStats,
}) {
  const initA = CONFIG.USERS.includes(defaultMateA)
    ? defaultMateA
    : CONFIG.USERS[0];
  const initB = CONFIG.USERS.find((u) => u !== initA) || CONFIG.USERS[1];

  const [mateA, setMateA] = useState(initA);
  const [mateB, setMateB] = useState(initB);
  const [showAllSplits, setShowAllSplits] = useState(false);

  const effectiveB =
    mateB === mateA
      ? CONFIG.USERS.find((u) => u !== mateA) || CONFIG.USERS[0]
      : mateB;

  const h2h = useMemo(() => {
    const mapA = predictions?.[mateA] || {};
    const mapB = predictions?.[effectiveB] || {};

    let shared = 0;
    let exactV3 = 0;
    const splits = [];

    FIXTURES.forEach((m) => {
      const a = mapA[m.id];
      const b = mapB[m.id];
      if (!a?.ok || !b?.ok || !a.v3 || !b.v3) return;
      shared += 1;
      if (a.v3 === b.v3) {
        exactV3 += 1;
      } else {
        splits.push({
          match: m,
          aV3: a.v3,
          aC: PLAYER_TO_CLUB[a.v3] || m.h,
          bV3: b.v3,
          bC: PLAYER_TO_CLUB[b.v3] || m.a,
          // Did the other mate still have that player in 2v/1v or completely off podium?
          aInB: b.v2 === a.v3 ? "2v" : b.v1 === a.v3 ? "1v" : "0v",
          bInA: a.v2 === b.v3 ? "2v" : a.v1 === b.v3 ? "1v" : "0v",
        });
      }
    });

    // Reverse chronological so latest rounds show first
    splits.sort((x, y) => y.match.r - x.match.r);

    const standA = calcStandings(predictions, mateA, 1, 24);
    const standB = calcStandings(predictions, effectiveB, 1, 24);

    const votesA = {};
    const votesB = {};
    standA.list.forEach((r) => {
      votesA[r.p] = r.tot;
    });
    standB.list.forEach((r) => {
      votesB[r.p] = r.tot;
    });

    // Biggest single-player divergence across the whole season
    const allPlayers = new Set([...Object.keys(votesA), ...Object.keys(votesB)]);
    let biggestGap = null;
    allPlayers.forEach((p) => {
      const va = votesA[p] || 0;
      const vb = votesB[p] || 0;
      const diff = Math.abs(va - vb);
      if (!biggestGap || diff > biggestGap.diff) {
        biggestGap = {
          p,
          c: PLAYER_TO_CLUB[p] || "",
          va,
          vb,
          diff,
          favour: va > vb ? mateA : effectiveB,
        };
      }
    });

    return {
      shared,
      exactV3,
      agreePct: shared > 0 ? Math.round((exactV3 / shared) * 100) : 0,
      splits,
      top10A: standA.list.slice(0, 10),
      top10B: standB.list.slice(0, 10),
      votesA,
      votesB,
      biggestGap,
    };
  }, [predictions, mateA, effectiveB]);

  const visibleSplits = showAllSplits ? h2h.splits : h2h.splits.slice(0, 10);

  return (
    <CollapsibleCard
      title="Crew Rivalry Head-to-Head"
      subtitle="Pick any two mates to compare Top-10 ladders side-by-side & inspect every 3-vote BOG split"
      badge={`${mateA} vs ${effectiveB}`}
      defaultOpenMobile={false}
      defaultOpenDesktop
      style={{ marginTop: 14 }}
    >
      <div className="rivalry-picker-bar">
        <div className="rivalry-sel-group">
          <span className="sub" style={{ fontSize: 11, fontWeight: 700 }}>
            Mate A
          </span>
          <div className="seg">
            {CONFIG.USERS.map((u) => (
              <button
                key={`a-${u}`}
                type="button"
                className={mateA === u ? "active" : ""}
                onClick={() => setMateA(u)}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
        <span className="rivalry-vs-pill">VS</span>
        <div className="rivalry-sel-group">
          <span className="sub" style={{ fontSize: 11, fontWeight: 700 }}>
            Mate B
          </span>
          <div className="seg">
            {CONFIG.USERS.map((u) => (
              <button
                key={`b-${u}`}
                type="button"
                disabled={u === mateA}
                className={effectiveB === u ? "active" : ""}
                onClick={() => setMateB(u)}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
      </div>

      {h2h.shared === 0 ? (
        <p className="sub" style={{ padding: "12px 0" }}>
          {mateA} and {effectiveB} don&apos;t have any shared confirmed matches yet.
        </p>
      ) : (
        <>
          <div className="kpis" style={{ marginTop: 12, marginBottom: 14 }}>
            <div className="kpi">
              <div className="kpi-lbl">Shared Matches</div>
              <div className="kpi-val">{h2h.shared}</div>
            </div>
            <div className="kpi">
              <div className="kpi-lbl">Exact 3v Agreement</div>
              <div className="kpi-val">{h2h.agreePct}%</div>
              <div className="kpi-sub">
                {h2h.exactV3} of {h2h.shared} games
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-lbl">3v BOG Splits</div>
              <div className="kpi-val">{h2h.splits.length}</div>
              <div className="kpi-sub">Disagreed on Best on Ground</div>
            </div>
            {h2h.biggestGap && h2h.biggestGap.diff > 0 && (
              <div
                className="kpi clickable-row"
                onClick={() => onOpenPlayer?.(h2h.biggestGap.p)}
                title="Open player profile"
              >
                <div className="kpi-lbl">Biggest Split Player</div>
                <div className="kpi-val" style={{ fontSize: 16 }}>
                  {shortPlayerName(h2h.biggestGap.p)}
                </div>
                <div className="kpi-sub">
                  {mateA} {h2h.biggestGap.va}v vs {effectiveB}{" "}
                  {h2h.biggestGap.vb}v ({h2h.biggestGap.favour} +
                  {h2h.biggestGap.diff}v)
                </div>
              </div>
            )}
          </div>

          {/* Side-by-Side Top 10 Ladders */}
          <div className="rivalry-ladders">
            {[
              { seat: mateA, rows: h2h.top10A, otherVotes: h2h.votesB, otherSeat: effectiveB },
              { seat: effectiveB, rows: h2h.top10B, otherVotes: h2h.votesA, otherSeat: mateA },
            ].map((side) => (
              <div key={side.seat} className="rivalry-ladder-col">
                <div className="rivalry-col-head">
                  <strong>{side.seat}&apos;s Top 10</strong>
                  <span className="sub" style={{ fontSize: 11 }}>
                    vs {side.otherSeat}
                  </span>
                </div>
                <div className="bl-perf-list">
                  {side.rows.map((r, idx) => {
                    const otherV = side.otherVotes[r.p] || 0;
                    const diff = Math.round((r.tot - otherV) * 10) / 10;
                    return (
                      <button
                        key={`${side.seat}-${r.p}`}
                        type="button"
                        className="radar-row"
                        style={{ padding: "5px 8px" }}
                        onClick={() => onOpenPlayer?.(r.p)}
                      >
                        <span className="radar-who">
                          <span className="st-rank" style={{ minWidth: 18 }}>
                            {idx + 1}
                          </span>
                          <ClubBadge code={r.c} showCode={false} />
                          <strong>{shortPlayerName(r.p)}</strong>
                        </span>
                        <span className="radar-nums">
                          <strong>{formatVotes(r.tot, false)}v</strong>
                          {Math.abs(diff) >= 2 && (
                            <span
                              className={`mv-badge ${
                                diff > 0 ? "mv-up" : "mv-down"
                              }`}
                              title={`${side.otherSeat} has ${otherV}v`}
                            >
                              {diff > 0 ? `+${diff}` : diff}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Every Match Where They Split on 3v BOG */}
          <div style={{ marginTop: 14 }}>
            <div className="pm-sec-head" style={{ marginBottom: 8 }}>
              <strong>
                3-Vote BOG Splits ({h2h.splits.length} match
                {h2h.splits.length === 1 ? "" : "es"})
              </strong>
              {h2h.splits.length > 10 && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowAllSplits((v) => !v)}
                >
                  {showAllSplits
                    ? "Show Latest 10"
                    : `Show All ${h2h.splits.length}`}
                </button>
              )}
            </div>
            {h2h.splits.length === 0 ? (
              <p className="sub">
                100% agreement! {mateA} and {effectiveB} picked the same 3-vote
                BOG in every shared match.
              </p>
            ) : (
              <div className="rivalry-splits-list">
                {visibleSplits.map((sp) => (
                  <div key={sp.match.id} className="rivalry-split-row">
                    <button
                      type="button"
                      className="rivalry-match-pill"
                      onClick={() => onOpenMatchStats?.(sp.match, mateA)}
                      title="Open Match Stats"
                    >
                      R{sp.match.r} · {sp.match.h} v {sp.match.a}
                    </button>
                    <div className="rivalry-split-picks">
                      <button
                        type="button"
                        className="rivalry-pick-btn"
                        onClick={() => onOpenPlayer?.(sp.aV3)}
                      >
                        <span className="sub" style={{ fontSize: 10.5 }}>
                          {mateA}:
                        </span>
                        <ClubBadge code={sp.aC} showCode={false} />
                        <strong>{shortPlayerName(sp.aV3)}</strong>
                        <span className="sub" style={{ fontSize: 10 }}>
                          ({effectiveB}: {sp.aInB})
                        </span>
                      </button>
                      <button
                        type="button"
                        className="rivalry-pick-btn"
                        onClick={() => onOpenPlayer?.(sp.bV3)}
                      >
                        <span className="sub" style={{ fontSize: 10.5 }}>
                          {effectiveB}:
                        </span>
                        <ClubBadge code={sp.bC} showCode={false} />
                        <strong>{shortPlayerName(sp.bV3)}</strong>
                        <span className="sub" style={{ fontSize: 10 }}>
                          ({mateA}: {sp.bInA})
                        </span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </CollapsibleCard>
  );
}
