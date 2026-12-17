import { useEffect, useMemo, useState } from "react";
import { PLAYER_TO_CLUB } from "../data/players";
import { getBrownlowRatingTier } from "../lib/brownlowRatingCore";
import { formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { ClubBadge } from "./ClubBadge";
import { CollapsibleCard } from "./CollapsibleCard";

let cachedBaseline = null;
let baselinePromise = null;

function loadBaseline() {
  if (cachedBaseline) return Promise.resolve(cachedBaseline);
  if (!baselinePromise) {
    baselinePromise = import("../data/breakoutBaseline")
      .then((m) => {
        cachedBaseline = m.BREAKOUT_BASELINE || {};
        return cachedBaseline;
      })
      .catch(() => ({}));
  }
  return baselinePromise;
}

export function LabBreakoutAndRoleSection({
  consensusList = [],
  lastR = 1,
  seasonBL,
  matchStats = {},
  onOpenPlayer,
}) {
  const [baseline, setBaseline] = useState(() => cachedBaseline);
  const [u24Only, setU24Only] = useState(true);

  useEffect(() => {
    if (cachedBaseline) return;
    let active = true;
    loadBaseline().then((map) => {
      if (active) setBaseline(map);
    });
    return () => {
      active = false;
    };
  }, []);

  // Build 2027 per-player stat averages from synced matchStats
  const stats2027 = useMemo(() => {
    const map = {};
    Object.values(matchStats || {}).forEach((ms) => {
      const players = Array.isArray(ms?.players) ? ms.players : [];
      const r = Number(ms?.round) || 0;
      players.forEach((pl) => {
        if (!pl?.p) return;
        const di = Number(pl.di) || (Number(pl.ki) || 0) + (Number(pl.hb) || 0);
        const cl = Number(pl.cl) || 0;
        const gl = Number(pl.gl) || 0;
        if (!map[pl.p]) {
          map[pl.p] = {
            p: pl.p,
            c: pl.c || PLAYER_TO_CLUB[pl.p] || "",
            g: 0,
            di: 0,
            cl: 0,
            gl: 0,
            rounds: [],
          };
        }
        const rec = map[pl.p];
        rec.g += 1;
        rec.di += di;
        rec.cl += cl;
        rec.gl += gl;
        rec.rounds.push({ r, di, cl, gl });
      });
    });
    Object.values(map).forEach((rec) => {
      rec.avgDi = rec.g > 0 ? rec.di / rec.g : 0;
      rec.avgCl = rec.g > 0 ? rec.cl / rec.g : 0;
      rec.avgGl = rec.g > 0 ? rec.gl / rec.g : 0;
      rec.rounds.sort((a, b) => a.r - b.r);
    });
    return map;
  }, [matchStats]);

  // #7 Breakout Young Gun Surge Radar
  const breakoutList = useMemo(() => {
    if (!baseline) return { mode: "loading", rows: [] };
    const consByPlayer = {};
    consensusList.forEach((r) => {
      consByPlayer[r.p] = r;
    });

    const blMap = seasonBL?.byPlayer || {};
    const hasSynced = Object.keys(blMap).length > 0;
    const rows = [];

    Object.entries(baseline).forEach(([p, tuple]) => {
      const [g2526, avgBL2526, vpg2526, age2027, careerGames] = tuple;
      const isYoung = age2027 <= 24.6 || careerGames <= 85;
      if (u24Only && !isYoung) return;

      const bl27 = blMap[p] || null;
      const cons = consByPlayer[p] || null;
      const c = bl27?.c || cons?.c || PLAYER_TO_CLUB[p] || "";
      if (!c) return;

      const games27 = bl27?.games || 0;
      const votes27 = cons?.tot || 0;
      const vpg27 =
        games27 > 0
          ? votes27 / games27
          : lastR > 0 && votes27 > 0
          ? votes27 / lastR
          : 0;

      if (hasSynced && bl27 && games27 >= 1 && g2526 >= 3) {
        const blDelta = Number((bl27.avgRating - avgBL2526).toFixed(1));
        const vpgDelta = Number((vpg27 - vpg2526).toFixed(2));
        const surgeScore = blDelta + vpgDelta * 14;
        if (blDelta >= 3.5 || (vpgDelta >= 0.25 && votes27 >= 2)) {
          rows.push({
            p,
            c,
            age: Math.floor(age2027),
            careerGames,
            games27,
            avgBL27: bl27.avgRating,
            avgBL2526: Math.round(avgBL2526),
            blDelta,
            votes27,
            vpg27: Number(vpg27.toFixed(2)),
            vpg2526,
            surgeScore,
          });
        }
      } else if (!hasSynced && votes27 >= 2 && g2526 >= 3) {
        const vpgDelta = Number((vpg27 - vpg2526).toFixed(2));
        if (vpgDelta >= 0.15) {
          rows.push({
            p,
            c,
            age: Math.floor(age2027),
            careerGames,
            games27: lastR,
            avgBL27: null,
            avgBL2526: Math.round(avgBL2526),
            blDelta: null,
            votes27,
            vpg27: Number(vpg27.toFixed(2)),
            vpg2526,
            surgeScore: vpgDelta * 20 + votes27 * 0.4,
          });
        }
      }
    });

    rows.sort((a, b) => b.surgeScore - a.surgeScore);

    if (rows.length > 0) {
      return { mode: hasSynced ? "bl" : "votes", rows: rows.slice(0, 12) };
    }

    // Fallback pre-season / early watchlist of highest-ceiling U24s from 2025–26
    const watch = Object.entries(baseline)
      .filter(([, t]) => t[0] >= 10 && t[3] <= 24.6 && t[1] >= 54)
      .map(([p, t]) => ({
        p,
        c: PLAYER_TO_CLUB[p] || "",
        age: Math.floor(t[3]),
        careerGames: t[4],
        avgBL2526: Math.round(t[1]),
        vpg2526: t[2],
      }))
      .filter((x) => Boolean(x.c))
      .sort((a, b) => b.avgBL2526 - a.avgBL2526)
      .slice(0, 10);

    return { mode: "watchlist", rows: watch };
  }, [baseline, consensusList, lastR, seasonBL, u24Only]);

  // #10 Mid-Season Role Shift Detector
  const roleShifts = useMemo(() => {
    if (!baseline) return [];
    const shifts = [];
    Object.values(stats2027).forEach((s) => {
      const base = baseline[s.p];
      if (!base || base[0] < 6 || s.g < 2) return;
      const [, , , , , baseDi, baseCl, baseGl] = base;
      const dDi = Number((s.avgDi - baseDi).toFixed(1));
      const dCl = Number((s.avgCl - baseCl).toFixed(1));
      const dGl = Number((s.avgGl - baseGl).toFixed(2));

      let tag = null;
      let tone = "info";
      let mag = 0;

      if (dDi >= 3.5 && dCl >= 1.2) {
        tag = "Midfield Promotion";
        tone = "ok";
        mag = dDi + dCl * 2.2;
      } else if (dCl >= 1.8 && dDi >= 1.5) {
        tag = "Inside Bull Surge";
        tone = "ok";
        mag = dCl * 2.8 + dDi * 0.7;
      } else if (dGl >= 0.75) {
        tag = "Forward / Goal Shift";
        tone = "warn";
        mag = dGl * 7 + Math.max(0, dDi * 0.4);
      } else if (dDi >= 4.2 && dCl < 1.0) {
        tag = "Outside Accumulator";
        tone = "info";
        mag = dDi * 1.2;
      } else if (dDi <= -4.5 && baseDi >= 18) {
        tag = "Reduced / Tag Role";
        tone = "err";
        mag = Math.abs(dDi) * 1.1;
      }

      if (tag) {
        // Also note if mid-season split (last 3 vs first 3) intensified the shift
        let midSeasonBoost = false;
        if (s.rounds.length >= 6) {
          const first3 = s.rounds.slice(0, 3);
          const last3 = s.rounds.slice(-3);
          const fDi = first3.reduce((acc, x) => acc + x.di, 0) / 3;
          const lDi = last3.reduce((acc, x) => acc + x.di, 0) / 3;
          if (lDi - fDi >= 4.0) midSeasonBoost = true;
        }
        shifts.push({
          p: s.p,
          c: s.c,
          g: s.g,
          avgDi: Number(s.avgDi.toFixed(1)),
          avgCl: Number(s.avgCl.toFixed(1)),
          avgGl: Number(s.avgGl.toFixed(1)),
          dDi,
          dCl,
          dGl,
          tag,
          tone,
          mag,
          midSeasonBoost,
        });
      }
    });
    return shifts.sort((a, b) => b.mag - a.mag).slice(0, 12);
  }, [baseline, stats2027]);

  return (
    <div className="prof-grid" style={{ marginTop: 14 }}>
      {/* #7 Breakout Young Gun Surge Radar */}
      <CollapsibleCard
        title="Breakout Young Gun Surge Radar"
        subtitle={
          breakoutList.mode === "watchlist"
            ? "Top U24 Brownlow breakout candidates based on 2025–2026 baseline"
            : "Biggest 2027 BL rating & vote-rate leaps above 2025–2026 baseline"
        }
        badge={u24Only ? "U24 / ≤85g" : "All Ages"}
        defaultOpenMobile={false}
        defaultOpenDesktop
        headerRight={
          <div className="seg" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className={u24Only ? "active" : ""}
              onClick={() => setU24Only(true)}
            >
              U24 Stars
            </button>
            <button
              type="button"
              className={!u24Only ? "active" : ""}
              onClick={() => setU24Only(false)}
            >
              All
            </button>
          </div>
        }
      >
        {!baseline ? (
          <p className="sub" style={{ padding: "8px 0" }}>
            Loading 2025–2026 baseline...
          </p>
        ) : breakoutList.rows.length === 0 ? (
          <p className="sub" style={{ padding: "8px 0" }}>
            Sync 2027 match box scores or confirm votes to track breakout surges.
          </p>
        ) : (
          <div className="bl-perf-list">
            {breakoutList.rows.map((r) => {
              const tier = getBrownlowRatingTier(r.avgBL27 ?? r.avgBL2526);
              return (
                <button
                  key={r.p}
                  type="button"
                  className="radar-row"
                  onClick={() => onOpenPlayer?.(r.p)}
                >
                  <span className="radar-who">
                    <ClubBadge code={r.c} showCode={false} />
                    <span>
                      <strong>{shortPlayerName(r.p)}</strong>
                      <span className="sub" style={{ fontSize: 10.5, marginLeft: 5 }}>
                        Age {r.age} · {r.careerGames}g
                      </span>
                    </span>
                  </span>
                  <span className="radar-nums">
                    {breakoutList.mode === "bl" ? (
                      <>
                        <span className={`bl-score-pill tier-${tier}`}>
                          {r.avgBL27}
                        </span>
                        <span className="mv-badge mv-up">
                          +{r.blDelta} BL
                        </span>
                        {r.votes27 > 0 && (
                          <span className="sub" style={{ fontSize: 11 }}>
                            {formatVotes(r.votes27, true)}v
                          </span>
                        )}
                      </>
                    ) : breakoutList.mode === "votes" ? (
                      <>
                        <span className="mv-badge mv-up">
                          {r.vpg27} v/g
                        </span>
                        <span className="sub" style={{ fontSize: 11 }}>
                          was {r.vpg2526}
                        </span>
                        <span className="pill p-ok" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                          {formatVotes(r.votes27, true)}v
                        </span>
                      </>
                    ) : (
                      <>
                        <span className={`bl-score-pill tier-${tier}`}>
                          25–26 BL {r.avgBL2526}
                        </span>
                        <span className="sub" style={{ fontSize: 11 }}>
                          {r.vpg2526} v/g
                        </span>
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </CollapsibleCard>

      {/* #10 Mid-Season Role Shift Detector */}
      <CollapsibleCard
        title="Mid-Season Role Shift Detector"
        subtitle="Players whose 2027 disposal, clearance or goal profile shifted sharply vs 2025–2026"
        badge={roleShifts.length ? `${roleShifts.length} shifts` : "Sync Stats"}
        defaultOpenMobile={false}
        defaultOpenDesktop
      >
        {!baseline ? (
          <p className="sub" style={{ padding: "8px 0" }}>
            Loading 2025–2026 stat baselines...
          </p>
        ) : roleShifts.length === 0 ? (
          <p className="sub" style={{ padding: "8px 0" }}>
            Sync at least 2 rounds of 2027 box scores in Fixtures to automatically
            detect midfield promotions, forward shifts &amp; reduced roles.
          </p>
        ) : (
          <div className="bl-perf-list">
            {roleShifts.map((s) => (
              <button
                key={s.p}
                type="button"
                className="radar-row"
                onClick={() => onOpenPlayer?.(s.p)}
              >
                <span className="radar-who">
                  <ClubBadge code={s.c} showCode={false} />
                  <span>
                    <strong>{shortPlayerName(s.p)}</strong>
                    <span className="sub" style={{ fontSize: 10.5, marginLeft: 5 }}>
                      {s.avgDi}D · {s.avgCl}CL · {s.avgGl}G ({s.g}g)
                    </span>
                  </span>
                </span>
                <span className="radar-nums">
                  <span
                    className={`pill p-${s.tone}`}
                    style={{ fontSize: 10.5, padding: "2px 7px" }}
                  >
                    {s.tag}
                    {s.midSeasonBoost ? " ↑" : ""}
                  </span>
                  <span className="sub" style={{ fontSize: 10.5 }}>
                    {s.dDi >= 0 ? `+${s.dDi}` : s.dDi}D
                    {Math.abs(s.dCl) >= 1.2
                      ? ` ${s.dCl >= 0 ? `+${s.dCl}` : s.dCl}CL`
                      : Math.abs(s.dGl) >= 0.7
                      ? ` ${s.dGl >= 0 ? `+${s.dGl}` : s.dGl}G`
                      : ""}
                  </span>
                </span>
              </button>
            ))}
          </div>
        )}
      </CollapsibleCard>
    </div>
  );
}
