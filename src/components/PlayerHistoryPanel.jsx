import { clubColor } from "../data/config";
import { formatVotes } from "../lib/consensus";
import { ClubBadge } from "./ClubBadge";

export function PlayerHistoryPanel({ hist, club }) {
  if (!hist) {
    return (
      <div className="pm-section" style={{ textAlign: "center", padding: 18 }}>
        <p className="sub">
          No official AFL Brownlow Medal history recorded yet (2021–2026).
        </p>
      </div>
    );
  }

  const cHex = clubColor(club);
  const {
    career,
    careerBL,
    seasons,
    maxSeasonVotes,
    favOpps,
    bogeyOpps,
    upcomingBunny,
    homeAway,
    venues,
    winLoss,
    umpireIndex,
    seasonPhase,
    conversion,
  } = hist;

  return (
    <div className="ph-wrap">
      {/* #1 2016–2026 CAREER BROWNLOW MATCH RATING (0–100) SNAPSHOT */}
      {careerBL && (
        <div className="pm-section bl-summary-card">
          <div className="pm-sec-head">
            <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
              <strong>2016–2026 Career Brownlow Rating (0–100)</strong>
              <span className="bl-role-tag">{careerBL.roleLabel}</span>
            </div>
            <span className={`bl-score-pill tier-${careerBL.avgTier}`}>
              Avg {careerBL.avgBL}
            </span>
          </div>

          <div className="bl-mini-kpis">
            <div className="bl-mini-kpi">
              <span className="bl-mini-lbl">Career Avg BL</span>
              <strong className="bl-mini-val">{careerBL.avgBL}</strong>
            </div>
            <div className="bl-mini-kpi">
              <span className="bl-mini-lbl">All-Time Peak</span>
              <strong className="bl-mini-val">{careerBL.peakBL}</strong>
            </div>
            <div className="bl-mini-kpi">
              <span className="bl-mini-lbl">Elite (85+)</span>
              <strong className="bl-mini-val">{careerBL.eliteCount}</strong>
            </div>
            <div className="bl-mini-kpi">
              <span className="bl-mini-lbl">H&amp;A Games</span>
              <strong className="bl-mini-val">{careerBL.games}</strong>
            </div>
          </div>

          <div className="bl-best-strip bl-best-static" style={{ cursor: "default" }}>
            <span className={`bl-score-pill tier-${careerBL.peakTier}`}>
              {careerBL.peakBL}
            </span>
            <span className="bl-best-txt">
              <strong>Career Best:</strong> {careerBL.peakSeason} R
              {careerBL.peakRound} vs {careerBL.peakOpp} &middot;{" "}
              {careerBL.peakStats}
            </span>
            <span
              className={`pill ${
                careerBL.peakVotes === 3
                  ? "p-warn"
                  : careerBL.peakVotes > 0
                  ? "p-ok"
                  : "p-no"
              }`}
              style={{ fontSize: 10.5, padding: "2px 7px" }}
            >
              {careerBL.peakVotes}v
            </span>
          </div>
        </div>
      )}

      {/* #1 CAREER BROWNLOW RESUME & SEASON-BY-SEASON SPARK BARS */}
      {hist.hasHistory && (
        <div className="pm-section">
          <div className="pm-sec-head">
            <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
              <strong>Career Brownlow Resume</strong>
              {career.brownlowWins > 0 && (
                <span className="ph-medal-pill">
                  &#127941; {career.brownlowWins}&times; Brownlow Medallist
                </span>
              )}
            </div>
            <span className="sub" style={{ fontSize: 11 }}>
              Official AFL records through 2026
            </span>
          </div>

          <div className="pm-scout-grid" style={{ marginBottom: seasons.length ? 12 : 0 }}>
            <div className="pm-kpi">
              <span className="kpi-lbl">Career Votes</span>
              <strong>{career.votes}</strong>
              <span className="sub" style={{ fontSize: 11 }}>
                {career.c3}×3v · {career.c2}×2v · {career.c1}×1v
              </span>
            </div>
            <div className="pm-kpi">
              <span className="kpi-lbl">Votes / Game</span>
              <strong>{career.vpg > 0 ? career.vpg.toFixed(2) : "—"}</strong>
              <span className="sub" style={{ fontSize: 11 }}>
                {career.eligibleGames > 0
                  ? `${career.eligibleGames} eligible games`
                  : `${career.c3 + career.c2 + career.c1} polled games`}
              </span>
            </div>
            <div className="pm-kpi">
              <span className="kpi-lbl">Best Finish</span>
              <strong>
                {career.brownlowWins > 0
                  ? "1st"
                  : career.bestFinish
                  ? career.bestFinish.rankLabel
                  : "—"}
              </strong>
              <span className="sub" style={{ fontSize: 11 }}>
                {career.brownlowWins > 0 &&
                (!career.bestFinish || career.bestFinish.rank > 1)
                  ? `Brownlow Medallist${
                      career.bestFinish
                        ? ` · '21–26: ${career.bestFinish.votes}v`
                        : ""
                    }`
                  : career.bestFinish
                  ? `${career.bestFinish.votes}v in ${career.bestFinish.year}`
                  : "2021–2026 counts"}
              </span>
            </div>
            <div className="pm-kpi">
              <span className="kpi-lbl">3-Vote BOGs</span>
              <strong>{career.c3}</strong>
              <span className="sub" style={{ fontSize: 11 }}>
                {conversion ? `${conversion.bogPct}% BOG rate` : "Career total"}
              </span>
            </div>
          </div>

          {seasons.length > 0 && (
            <div className="ph-spark-wrap">
              <div className="sub" style={{ fontSize: 11, marginBottom: 6 }}>
                Official Season-by-Season Votes ({seasons[0].year}&ndash;2026)
              </div>
              <div className="ph-spark-bars">
                {seasons.map((s) => {
                  const hPct =
                    s.votes > 0
                      ? Math.max(14, Math.round((s.votes / maxSeasonVotes) * 100))
                      : 4;
                  const isPeak = s.votes > 0 && s.votes === maxSeasonVotes;
                  return (
                    <div key={s.year} className="ph-spark-col">
                      <span
                        className={`ph-spark-val ${isPeak ? "is-peak" : ""}`}
                      >
                        {s.votes}
                      </span>
                      <div className="ph-spark-track">
                        <div
                          className="ph-spark-fill"
                          style={{
                            height: `${hPct}%`,
                            background: s.votes > 0 ? cHex : "var(--bd)",
                            opacity: isPeak ? 1 : 0.72,
                          }}
                        />
                      </div>
                      <span className="ph-spark-yr">
                        &rsquo;{String(s.year).slice(-2)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* #2 FAVOURITE OPPONENTS ("BUNNY CLUBS") & BOGEY TEAMS + UPCOMING ALERT */}
      {(favOpps.length > 0 || bogeyOpps.length > 0) && (
        <div className="pm-section">
          <div className="pm-sec-head">
            <strong>Favourite Opponents &amp; Bogey Teams</strong>
            <span className="sub" style={{ fontSize: 11 }}>
              2021&ndash;2026 official votes
            </span>
          </div>

          {upcomingBunny && (
            <div className="ph-bunny-alert">
              <span>&#127919;</span>
              <div>
                <strong>Upcoming Bunny Matchup (R{upcomingBunny.round}):</strong>{" "}
                {upcomingBunny.isHome ? "vs" : "@"}{" "}
                <ClubBadge code={upcomingBunny.opponent} />{" "}
                <strong>{upcomingBunny.opponentName}</strong> &mdash; polled{" "}
                <strong>{upcomingBunny.histVotes}v</strong> across their last{" "}
                {upcomingBunny.histMeetings} meetings (2021&ndash;26)
              </div>
            </div>
          )}

          <div className="ph-two-col">
            <div className="ph-subbox">
              <div className="ph-subbox-title" style={{ color: "var(--ok)" }}>
                Loves Playing (Bunny Clubs)
              </div>
              {favOpps.length > 0 ? (
                <div className="ph-opp-list">
                  {favOpps.map((o) => (
                    <div key={o.club} className="ph-opp-row">
                      <span className="ph-opp-club">
                        <ClubBadge code={o.club} /> {o.clubName}
                      </span>
                      <span className="ph-opp-stat">
                        <strong>{o.votes}v</strong>{" "}
                        <span className="sub">
                          ({o.vpg.toFixed(2)}/g · {o.meetings}g)
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="sub" style={{ fontSize: 11.5 }}>
                  Not enough 2021&ndash;26 votes yet.
                </p>
              )}
            </div>

            <div className="ph-subbox">
              <div className="ph-subbox-title" style={{ color: "var(--err)" }}>
                Rarely Polls Against (Bogey)
              </div>
              {bogeyOpps.length > 0 ? (
                <div className="ph-opp-list">
                  {bogeyOpps.map((o) => (
                    <div key={o.club} className="ph-opp-row">
                      <span className="ph-opp-club">
                        <ClubBadge code={o.club} /> {o.clubName}
                      </span>
                      <span className="ph-opp-stat">
                        <strong>{o.votes}v</strong>{" "}
                        <span className="sub">in {o.meetings} meetings</span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="sub" style={{ fontSize: 11.5 }}>
                  Polls consistently against every club faced 3+ times.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* #3 HOME VS AWAY & FORTRESS VENUES + #4 WIN VS LOSS PROFILE */}
      {(homeAway || winLoss) && (
        <div className="ph-two-col">
          {homeAway && (
            <div className="pm-section" style={{ marginBottom: 0 }}>
              <div className="pm-sec-head">
                <strong>Home vs Away</strong>
                <span className="pill p-info" style={{ fontSize: 10.5, padding: "2px 7px" }}>
                  {homeAway.label}
                </span>
              </div>
              <div className="ph-split-bar">
                <div
                  className="ph-split-left"
                  style={{
                    width: `${Math.max(8, homeAway.homePct)}%`,
                    background: cHex,
                  }}
                />
                <div
                  className="ph-split-right"
                  style={{ width: `${Math.max(8, homeAway.awayPct)}%` }}
                />
              </div>
              <div className="ph-split-meta">
                <span>
                  Home: <strong>{homeAway.homeVotes}v</strong> ({homeAway.homePct}%)
                </span>
                <span>
                  Away: <strong>{homeAway.awayVotes}v</strong> ({homeAway.awayPct}%)
                </span>
              </div>
              {venues.length > 0 && (
                <div className="ph-venues-row">
                  {venues.map((v, i) => (
                    <span
                      key={v.venue}
                      className={`pm-venue-pill ${i === 0 ? "ph-fortress" : ""}`}
                    >
                      {i === 0 ? "🏟 " : ""}
                      <strong>{v.venue}</strong>{" "}
                      <span>
                        {v.votes}v ({v.polledGames}g)
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {winLoss && (
            <div className="pm-section" style={{ marginBottom: 0 }}>
              <div className="pm-sec-head">
                <strong>Win vs Loss Profile</strong>
                <span
                  className={`pill ${
                    winLoss.tone === "ok"
                      ? "p-ok"
                      : winLoss.tone === "warn"
                      ? "p-warn"
                      : "p-info"
                  }`}
                  style={{ fontSize: 10.5, padding: "2px 7px" }}
                >
                  {winLoss.tag}
                </span>
              </div>
              <div className="ph-split-bar">
                <div
                  className="ph-split-left"
                  style={{
                    width: `${Math.max(8, winLoss.winPct)}%`,
                    background: "var(--ok)",
                  }}
                />
                <div
                  className="ph-split-right"
                  style={{
                    width: `${Math.max(8, winLoss.lossPct)}%`,
                    background: "rgba(239, 68, 68, 0.55)",
                  }}
                />
              </div>
              <div className="ph-split-meta">
                <span>
                  Wins: <strong>{winLoss.winVotes}v</strong> ({winLoss.winPct}% ·{" "}
                  {winLoss.winGames}g)
                </span>
                <span>
                  Losses: <strong>{winLoss.lossVotes}v</strong> (
                  {winLoss.lossPct}% · {winLoss.lossGames}g)
                </span>
              </div>
              <p className="sub" style={{ fontSize: 11, marginTop: 6 }}>
                {winLoss.isLosingMagnet
                  ? "Umpires still award votes even when their club loses."
                  : winLoss.winPct >= 88
                  ? "Heavily tied to team victories — monitor club form."
                  : "Polls primarily in wins with occasional losing-side votes."}
              </p>
            </div>
          )}
        </div>
      )}

      {/* #5 2026 UMPIRE LOVE INDEX & BEST MATE READER */}
      {umpireIndex && (
        <div className="pm-section">
          <div className="pm-sec-head">
            <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
              <strong>2026 Umpire Love Index</strong>
              <span
                className={`pill ${
                  umpireIndex.tone === "ok"
                    ? "p-ok"
                    : umpireIndex.tone === "warn"
                    ? "p-warn"
                    : "p-info"
                }`}
                style={{ fontSize: 10.5, padding: "2px 7px" }}
              >
                {umpireIndex.tag}
              </span>
            </div>
            <span className="sub" style={{ fontSize: 11 }}>
              2026 Official vs Crew Model
            </span>
          </div>

          <div className="ph-ump-grid">
            <div className="ph-ump-stat">
              <span className="kpi-lbl">2026 Official</span>
              <strong>{umpireIndex.official2026}v</strong>
            </div>
            <div className="ph-ump-stat">
              <span className="kpi-lbl">2026 Crew Model</span>
              <strong>{formatVotes(umpireIndex.consensus2026, true)}v</strong>
            </div>
            <div className="ph-ump-stat">
              <span className="kpi-lbl">Umpire Gap</span>
              <strong
                style={{
                  color:
                    umpireIndex.diff >= 1.5
                      ? "var(--ok)"
                      : umpireIndex.diff <= -1.5
                      ? "var(--err)"
                      : "var(--fg)",
                }}
              >
                {umpireIndex.diff > 0 ? "+" : ""}
                {formatVotes(umpireIndex.diff, true)}v
              </strong>
            </div>
            {umpireIndex.bestReader && (
              <div className="ph-ump-stat">
                <span className="kpi-lbl">Best 2026 Reader</span>
                <strong>{umpireIndex.bestReader.mate}</strong>
                <span className="sub" style={{ fontSize: 10.5 }}>
                  {umpireIndex.bestReader.hitPct}% hit ·{" "}
                  {umpireIndex.bestReader.mateVotes}v tipped
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* #6 SEASON PHASE SPLIT & #7 3-VOTE BOG CONVERSION RATE */}
      {(seasonPhase || conversion) && (
        <div className="ph-two-col">
          {seasonPhase && (
            <div className="pm-section" style={{ marginBottom: 0 }}>
              <div className="pm-sec-head">
                <strong>Season Timing Split</strong>
                <span className="pill p-info" style={{ fontSize: 10.5, padding: "2px 7px" }}>
                  {seasonPhase.tag}
                </span>
              </div>
              <div className="ph-tri-bar">
                <div
                  className="ph-tri-seg ph-tri-1"
                  style={{ width: `${Math.max(8, seasonPhase.earlyPct)}%` }}
                  title={`Early (R0–R8): ${seasonPhase.earlyVotes}v (${seasonPhase.earlyPct}%)`}
                >
                  {seasonPhase.earlyPct >= 18 ? `${seasonPhase.earlyPct}%` : ""}
                </div>
                <div
                  className="ph-tri-seg ph-tri-2"
                  style={{ width: `${Math.max(8, seasonPhase.midPct)}%` }}
                  title={`Mid (R9–R16): ${seasonPhase.midVotes}v (${seasonPhase.midPct}%)`}
                >
                  {seasonPhase.midPct >= 18 ? `${seasonPhase.midPct}%` : ""}
                </div>
                <div
                  className="ph-tri-seg ph-tri-3"
                  style={{ width: `${Math.max(8, seasonPhase.latePct)}%` }}
                  title={`Run Home (R17–R24): ${seasonPhase.lateVotes}v (${seasonPhase.latePct}%)`}
                >
                  {seasonPhase.latePct >= 18 ? `${seasonPhase.latePct}%` : ""}
                </div>
              </div>
              <div className="ph-tri-legend">
                <span>
                  Early R0&ndash;8: <strong>{seasonPhase.earlyVotes}v</strong>
                </span>
                <span>
                  Mid R9&ndash;16: <strong>{seasonPhase.midVotes}v</strong>
                </span>
                <span>
                  Late R17+: <strong>{seasonPhase.lateVotes}v</strong>
                </span>
              </div>
            </div>
          )}

          {conversion && (
            <div className="pm-section" style={{ marginBottom: 0 }}>
              <div className="pm-sec-head">
                <strong>3-Vote Conversion Rate</strong>
                <span
                  className={`pill ${
                    conversion.tone === "ok"
                      ? "p-ok"
                      : conversion.tone === "warn"
                      ? "p-warn"
                      : "p-info"
                  }`}
                  style={{ fontSize: 10.5, padding: "2px 7px" }}
                >
                  {conversion.tag}
                </span>
              </div>
              <div className="ph-tri-bar">
                <div
                  className="ph-tri-seg ph-conv-3"
                  style={{ width: `${Math.max(6, conversion.bogPct)}%` }}
                  title={`3-vote BOGs: ${conversion.c3} (${conversion.bogPct}%)`}
                >
                  {conversion.bogPct >= 18 ? `${conversion.bogPct}%` : ""}
                </div>
                <div
                  className="ph-tri-seg ph-conv-2"
                  style={{ width: `${Math.max(6, conversion.v2Pct)}%` }}
                  title={`2-vote games: ${conversion.c2} (${conversion.v2Pct}%)`}
                >
                  {conversion.v2Pct >= 18 ? `${conversion.v2Pct}%` : ""}
                </div>
                <div
                  className="ph-tri-seg ph-conv-1"
                  style={{ width: `${Math.max(6, conversion.v1Pct)}%` }}
                  title={`1-vote games: ${conversion.c1} (${conversion.v1Pct}%)`}
                >
                  {conversion.v1Pct >= 18 ? `${conversion.v1Pct}%` : ""}
                </div>
              </div>
              <div className="ph-tri-legend">
                <span>
                  3v BOG: <strong>{conversion.c3}</strong> ({conversion.bogPct}%)
                </span>
                <span>
                  2v: <strong>{conversion.c2}</strong>
                </span>
                <span>
                  1v: <strong>{conversion.c1}</strong>
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
