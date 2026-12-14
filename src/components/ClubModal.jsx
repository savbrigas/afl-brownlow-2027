import { useEffect, useMemo, useState } from "react";
import { clubColor } from "../data/config";
import { PLAYERS_BY_TEAM } from "../data/players";
import { calcClubDeepDive } from "../lib/analytics";
import { buildSeasonBrownlowRatings } from "../lib/brownlowRatingCore";
import { formatCount } from "../lib/consensus";
import { hapticTap } from "../lib/haptics";
import { useSheetDragDismiss } from "../lib/useSheetDragDismiss";
import { calcClubStrengths } from "../lib/venueIntel";
import { ClubBadge } from "./ClubBadge";

export function ClubModal({
  clubCode,
  predictions,
  matchStats = {},
  injuries = {},
  ineligible = {},
  onOpenPlayer,
  onOpenMatchStats,
  onEnsureAllMatchStats,
  onSelectClub,
  onJumpFixtures,
  onClose,
}) {
  const [careerMap, setCareerMap] = useState(null);
  const [rosterView, setRosterView] = useState("depth");
  const sheetRef = useSheetDragDismiss(onClose);

  const seasonBL = useMemo(
    () => buildSeasonBrownlowRatings(matchStats, predictions),
    [matchStats, predictions]
  );
  const clubBL = clubCode ? seasonBL.byClub[clubCode] || null : null;

  useEffect(() => {
    if (clubCode && seasonBL.summaryOnlyCount > 0 && onEnsureAllMatchStats) {
      onEnsureAllMatchStats();
    }
  }, [clubCode, seasonBL.summaryOnlyCount, onEnsureAllMatchStats]);

  useEffect(() => {
    if (!clubCode) return undefined;
    let alive = true;
    import("../data/playerHistory")
      .then((mod) => {
        if (!alive) return;
        const map = {};
        const hist = mod.PLAYER_HISTORY || {};
        Object.entries(hist).forEach(([name, rec]) => {
          map[name] = Number(rec?.careerVotes) || 0;
        });
        setCareerMap(map);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      alive = false;
    };
  }, [clubCode]);

  const data = useMemo(() => {
    if (!clubCode) return null;
    return calcClubDeepDive(predictions, clubCode, injuries, ineligible);
  }, [clubCode, predictions, injuries, ineligible]);

  const clubStrength = useMemo(() => {
    if (!clubCode) return null;
    const all = calcClubStrengths(predictions);
    return all.byClub[clubCode] || null;
  }, [clubCode, predictions]);

  const depthTiers = useMemo(() => {
    if (!data || !clubCode) return { primary: [], stealers: [], smokies: [] };
    const polledNames = new Set(data.players.map((p) => p.p));
    const top1Tot = data.top1?.tot || 0;

    const primary = [];
    const stealers = [];
    const smokies = [];

    data.players.forEach((pl, idx) => {
      const pBl = seasonBL.byPlayer[pl.p] || null;
      const enriched = {
        ...pl,
        rank: idx + 1,
        careerVotes: careerMap ? careerMap[pl.p] || 0 : null,
        avgBL: pBl ? pBl.avgRating : null,
        avgBLTier: pBl ? pBl.avgTier : null,
      };
      if (
        idx === 0 ||
        pl.sharePct >= 18 ||
        (top1Tot > 0 && pl.tot >= top1Tot * 0.55 && pl.tot >= 4)
      ) {
        primary.push(enriched);
      } else if (pl.tot >= 2 || pl.sharePct >= 6) {
        stealers.push(enriched);
      } else {
        smokies.push(enriched);
      }
    });

    // Add unpolled 2027 squad members who have proven career Brownlow votes or strong match BL scores
    const squad = PLAYERS_BY_TEAM[clubCode] || [];
    const unpolledProven = squad
      .filter((name) => {
        if (polledNames.has(name)) return false;
        const pBl = seasonBL.byPlayer[name];
        return (careerMap?.[name] || 0) >= 5 || (pBl && pBl.avgRating >= 62);
      })
      .map((name) => {
        const pBl = seasonBL.byPlayer[name] || null;
        return {
          p: name,
          c: clubCode,
          tot: 0,
          c3: 0,
          c2: 0,
          c1: 0,
          sharePct: 0,
          rank: null,
          careerVotes: careerMap ? careerMap[name] || 0 : null,
          avgBL: pBl ? pBl.avgRating : null,
          avgBLTier: pBl ? pBl.avgTier : null,
          injured: injuries?.[name] || null,
          ineligible: Boolean(ineligible?.[name]),
        };
      })
      .sort(
        (a, b) =>
          (b.avgBL || 0) - (a.avgBL || 0) ||
          (b.careerVotes || 0) - (a.careerVotes || 0)
      )
      .slice(0, 6);
    smokies.push(...unpolledProven);

    return { primary, stealers, smokies };
  }, [data, clubCode, careerMap, injuries, ineligible, seasonBL.byPlayer]);

  if (!clubCode || !data) return null;

  const heroColor = clubColor(clubCode);
  const cannibToneCls =
    data.cannibLevel.tone === "err"
      ? "p-err"
      : data.cannibLevel.tone === "warn"
      ? "p-warn"
      : "p-ok";
  const cannibBarColor =
    data.cannibLevel.tone === "err"
      ? "#ef4444"
      : data.cannibLevel.tone === "warn"
      ? "#f59e0b"
      : "#10b981";

  const renderDepthPlayer = (pl) => (
    <button
      key={pl.p}
      type="button"
      className="club-vote-row club-depth-row"
      onClick={() => {
        hapticTap(6);
        onOpenPlayer?.(pl.p);
      }}
    >
      <div className="club-vote-top">
        <span className="club-vote-who">
          {pl.rank ? (
            <span className="club-vote-rank">#{pl.rank}</span>
          ) : (
            <span className="club-vote-rank">–</span>
          )}
          <strong>{pl.p}</strong>
          {pl.ineligible && <span className="inelig-pill">OUT</span>}
          {pl.injured && (
            <span className="pp-hint-pill pp-hint-inj">
              &#129301; -{pl.injured.gamesOut}g
            </span>
          )}
        </span>
        <span className="club-vote-nums">
          {pl.avgBL != null && (
            <span
              className={`bl-score-pill tier-${pl.avgBLTier || "quiet"}`}
              style={{ height: 20, minWidth: 26, fontSize: 10.5 }}
              title={`2027 Season Avg Brownlow Match Rating: ${pl.avgBL}/100`}
            >
              {pl.avgBL}
            </span>
          )}
          {pl.tot > 0 && (
            <span className="club-depth-split" title="3 / 2 / 1 vote split">
              {formatCount(pl.c3, true)}/{formatCount(pl.c2, true)}/
              {formatCount(pl.c1, true)}
            </span>
          )}
          {pl.careerVotes != null && pl.careerVotes > 0 && (
            <span className="club-depth-career" title="Career AFL Brownlow votes">
              {pl.careerVotes} car.
            </span>
          )}
          <strong>{pl.tot}v</strong>
          <span
            className="sub"
            style={{ fontSize: 11, minWidth: 28, textAlign: "right" }}
          >
            {pl.sharePct}%
          </span>
        </span>
      </div>
      {pl.tot > 0 && (
        <div className="club-share-track">
          <div
            className="club-share-fill"
            style={{
              width: `${Math.max(2, pl.sharePct)}%`,
              background: heroColor,
            }}
          />
        </div>
      )}
    </button>
  );

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="mod mod-wide mod-mob-sheet mod-with-hero"
        role="dialog"
        aria-modal="true"
        aria-label={`${data.clubName} Club Deep-Dive`}
      >
        {/* Club Hero Banner */}
        <div
          className="pm-hero-banner"
          style={{
            background: `linear-gradient(135deg, ${heroColor} 0%, #0f172a 100%)`,
          }}
        >
          <div className="sheet-handle mob-only-handle" aria-hidden="true" />
          <div className="pm-hero-top">
            <div className="pm-hero-id">
              <div className="pm-hero-tags">
                <ClubBadge code={clubCode} />
                <span className="pm-hero-pill">Club Vote Depth Chart</span>
                {clubBL && (
                  <span
                    className={`bl-score-pill tier-${clubBL.aggTier}`}
                    title={`Aggregated Club Brownlow Rating: ${clubBL.aggClubRating}/100 across ${clubBL.games} synced games`}
                  >
                    BL {clubBL.aggClubRating}
                  </span>
                )}
                {clubStrength && (
                  <span className="pm-hero-club">
                    {clubStrength.expWins} Exp Wins &middot; {clubStrength.tier}
                  </span>
                )}
              </div>
              <h3 className="pm-hero-name">{data.clubName}</h3>
            </div>
            <div className="pm-hero-btns">
              {onJumpFixtures && (
                <button
                  type="button"
                  className="pm-hero-btn"
                  onClick={() => {
                    hapticTap(8);
                    onJumpFixtures(clubCode);
                    onClose();
                  }}
                >
                  View Season Fixtures
                </button>
              )}
              <button
                type="button"
                className="pm-hero-close"
                onClick={onClose}
                aria-label="Close club modal"
              >
                &times;
              </button>
            </div>
          </div>

          <div className="pm-hero-stats">
            <div className="pm-hstat">
              <span className="pm-hstat-val">
                {clubBL ? `${clubBL.aggClubRating}` : data.clubTotal2027}
              </span>
              <span className="pm-hstat-lbl">
                {clubBL ? "Club BL / 100" : "2027 Votes"}
              </span>
            </div>
            <div className="pm-hstat">
              <span className="pm-hstat-val">
                {clubBL
                  ? `${clubBL.avgPlayerRating}`
                  : clubStrength
                  ? clubStrength.expWins
                  : "—"}
              </span>
              <span className="pm-hstat-lbl">
                {clubBL ? "Avg Player BL" : "Pred. Wins"}
              </span>
            </div>
            <div className="pm-hstat">
              <span className="pm-hstat-val">{data.clubTotal2027}</span>
              <span className="pm-hstat-lbl">2027 Votes</span>
            </div>
            <div className="pm-hstat">
              <span className="pm-hstat-val">
                {data.top1 ? `+${data.gap12}` : "—"}
              </span>
              <span className="pm-hstat-lbl">#1 vs #2 Gap</span>
            </div>
          </div>
        </div>

        <div className="mod-hero-body">
          {/* Club Aggregated Brownlow Score Profile (when match box scores are synced) */}
          {clubBL && (
            <div className="pm-section bl-summary-card">
              <div className="pm-sec-head">
                <div>
                  <strong>Club Brownlow Match Rating (0–100)</strong>
                  <div className="sub" style={{ fontSize: 11.5 }}>
                    Aggregated across {clubBL.games} synced match
                    {clubBL.games === 1 ? "" : "es"} ({clubBL.wins}W–
                    {clubBL.games - clubBL.wins}L)
                  </div>
                </div>
                <span className={`bl-score-pill tier-${clubBL.aggTier}`}>
                  {clubBL.aggClubRating} / 100
                </span>
              </div>
              <div className="bl-mini-kpis">
                <div className="bl-mini-kpi">
                  <span className="bl-mini-lbl">Top-5 Stars Avg</span>
                  <strong className="bl-mini-val">{clubBL.top5AvgRating}</strong>
                </div>
                <div className="bl-mini-kpi">
                  <span className="bl-mini-lbl">Squad Avg BL</span>
                  <strong className="bl-mini-val">{clubBL.avgPlayerRating}</strong>
                </div>
                <div className="bl-mini-kpi">
                  <span className="bl-mini-lbl">Elite (85+) Games</span>
                  <strong className="bl-mini-val">{clubBL.eliteCount}</strong>
                </div>
                <div className="bl-mini-kpi">
                  <span className="bl-mini-lbl">Strong (74+) Games</span>
                  <strong className="bl-mini-val">{clubBL.strongCount}</strong>
                </div>
              </div>
              {clubBL.bestPerf && (
                <button
                  type="button"
                  className="bl-best-strip"
                  onClick={() => {
                    hapticTap(6);
                    if (onOpenMatchStats) {
                      onClose();
                      onOpenMatchStats(clubBL.bestPerf.match);
                    } else {
                      onOpenPlayer?.(clubBL.bestPerf.player);
                    }
                  }}
                >
                  <span className={`bl-score-pill tier-${clubBL.bestPerf.tier}`}>
                    {clubBL.bestPerf.rating}
                  </span>
                  <span className="bl-best-txt">
                    <strong>Best Game:</strong> {clubBL.bestPerf.player} (R
                    {clubBL.bestPerf.round} vs {clubBL.bestPerf.opp} &middot;{" "}
                    {clubBL.bestPerf.di}D {clubBL.bestPerf.gl}.
                    {clubBL.bestPerf.bh})
                  </span>
                  <span className="bl-best-cta">Stats &rarr;</span>
                </button>
              )}
            </div>
          )}
          {/* Cannibalisation Risk Meter */}
          <div className="pm-section">
            <div className="pm-sec-head">
              <strong>Vote Cannibalisation Risk Meter</strong>
              <span className={`pill ${cannibToneCls}`}>
                {data.cannibLevel.label} ({data.cannibScore}/100)
              </span>
            </div>
            <div className="progress-track" style={{ height: 10, marginTop: 6 }}>
              <div
                className="progress-fill"
                style={{
                  width: `${Math.max(4, data.cannibScore)}%`,
                  background: cannibBarColor,
                }}
              />
            </div>
            <div className="sub" style={{ fontSize: 12, marginTop: 6 }}>
              {data.cannibLevel.desc}
              {data.top1 && data.top2
                ? ` ${data.top1.p} (${data.top1.tot}v, ${data.top1.sharePct}%) leads ${data.top2.p} (${data.top2.tot}v, ${data.top2.sharePct}%) by ${data.gap12} votes.`
                : ""}
            </div>
          </div>

          {/* #6 Club Vote Depth Chart ("The List Manager" for Brownlow) */}
          <div className="pm-section">
            <div className="pm-sec-head">
              <div>
                <strong>2027 Club Vote Depth Chart</strong>
                <div className="sub" style={{ fontSize: 11.5 }}>
                  Grouped by vote-winning role &middot; 3/2/1 split &amp; career votes
                </div>
              </div>
              <div className="seg" aria-label="Club depth chart view">
                <button
                  type="button"
                  className={rosterView === "depth" ? "active" : ""}
                  onClick={() => setRosterView("depth")}
                >
                  Depth Tiers
                </button>
                <button
                  type="button"
                  className={rosterView === "all" ? "active" : ""}
                  onClick={() => setRosterView("all")}
                >
                  All ({data.players.length})
                </button>
              </div>
            </div>

            {data.players.length === 0 && depthTiers.smokies.length === 0 ? (
              <p className="sub" style={{ margin: "8px 0 0" }}>
                No confirmed 2027 consensus votes for {data.clubName} yet.
              </p>
            ) : rosterView === "depth" ? (
              <div className="depth-tiers-wrap">
                {depthTiers.primary.length > 0 && (
                  <div className="depth-tier is-primary">
                    <div className="depth-tier-head">
                      <span className="depth-tier-lbl is-gold">
                        ★ PRIMARY VOTE-GETTERS
                      </span>
                      <span className="sub" style={{ fontSize: 11 }}>
                        {depthTiers.primary.reduce((s, p) => s + p.sharePct, 0)}% of club votes
                      </span>
                    </div>
                    <div className="club-vote-list">
                      {depthTiers.primary.map(renderDepthPlayer)}
                    </div>
                  </div>
                )}

                {depthTiers.stealers.length > 0 && (
                  <div className="depth-tier is-stealers">
                    <div className="depth-tier-head">
                      <span className="depth-tier-lbl is-warn">
                        ⚡ VOTE STEALERS
                      </span>
                      <span className="sub" style={{ fontSize: 11 }}>
                        {depthTiers.stealers.length} regular pollers
                      </span>
                    </div>
                    <div className="club-vote-list">
                      {depthTiers.stealers.map(renderDepthPlayer)}
                    </div>
                  </div>
                )}

                {depthTiers.smokies.length > 0 && (
                  <div className="depth-tier is-smokies">
                    <div className="depth-tier-head">
                      <span className="depth-tier-lbl is-cyan">
                        🎯 SMOKIES &amp; PROVEN CAREER POLLERS
                      </span>
                      <span className="sub" style={{ fontSize: 11 }}>
                        {depthTiers.smokies.length} squad options
                      </span>
                    </div>
                    <div className="club-vote-list">
                      {depthTiers.smokies.slice(0, 8).map(renderDepthPlayer)}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="club-vote-list">
                {data.players.slice(0, 14).map((pl, idx) =>
                  renderDepthPlayer({
                    ...pl,
                    rank: idx + 1,
                    careerVotes: careerMap ? careerMap[pl.p] || 0 : null,
                  })
                )}
              </div>
            )}
          </div>

          {/* 2026 vs 2027 Comparison */}
          {data.top2026Players.length > 0 && (
            <div className="pm-section">
              <div className="pm-sec-head">
                <strong>2026 Official Club Benchmark</strong>
                <span className="pill p-info" style={{ fontSize: 11 }}>
                  {data.clubTotal2026} total votes in 2026
                </span>
              </div>
              <div className="qg-watch-chips" style={{ marginTop: 8 }}>
                {data.top2026Players.map((p26, i) => (
                  <button
                    key={p26.p}
                    type="button"
                    className="qg-watch-chip"
                    onClick={() => onOpenPlayer?.(p26.p)}
                  >
                    <span className="sub" style={{ fontSize: 11 }}>#{i + 1}</span>
                    <span>{p26.p}</span>
                    <strong>{p26.v}v</strong>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Remaining 2027 Schedule */}
          <div className="pm-section" style={{ marginBottom: 0 }}>
            <div className="pm-sec-head">
              <strong>
                Remaining 2027 Fixtures ({data.remainingFixtures.length})
              </strong>
              <span className="sub" style={{ fontSize: 11 }}>
                Tap any opponent to inspect their club
              </span>
            </div>
            {data.remainingFixtures.length === 0 ? (
              <p className="sub" style={{ margin: "6px 0 0" }}>
                All 24 rounds completed.
              </p>
            ) : (
              <div className="club-rem-grid">
                {data.remainingFixtures.slice(0, 12).map((fix) => (
                  <button
                    key={fix.id}
                    type="button"
                    className="club-rem-chip"
                    onClick={() => {
                      hapticTap(6);
                      onSelectClub?.(fix.opp);
                    }}
                    title={`R${fix.r}: ${fix.isHome ? "vs" : "@"} ${fix.oppName} (${fix.venue})`}
                  >
                    <span className="sub" style={{ fontSize: 10.5, fontWeight: 700 }}>
                      R{fix.r}
                    </span>
                    <span className={`pill ${fix.isHome ? "p-ok" : "p-no"}`} style={{ fontSize: 9.5, padding: "0 4px" }}>
                      {fix.isHome ? "H" : "A"}
                    </span>
                    <ClubBadge code={fix.opp} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
