import { useMemo } from "react";
import { clubColor } from "../data/config";
import { calcClubDeepDive } from "../lib/analytics";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";

export function ClubModal({
  clubCode,
  predictions,
  injuries = {},
  ineligible = {},
  onOpenPlayer,
  onSelectClub,
  onJumpFixtures,
  onClose,
}) {
  const data = useMemo(() => {
    if (!clubCode) return null;
    return calcClubDeepDive(predictions, clubCode, injuries, ineligible);
  }, [clubCode, predictions, injuries, ineligible]);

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

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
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
                <span className="pm-hero-pill">Club Deep-Dive</span>
                {data.lastR > 0 && (
                  <span className="pm-hero-club">Through R{data.lastR}</span>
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
              <span className="pm-hstat-val">{data.clubTotal2027}</span>
              <span className="pm-hstat-lbl">2027 Votes</span>
            </div>
            <div className="pm-hstat">
              <span className="pm-hstat-val">
                {data.lastR > 0 ? data.pace2027 : "—"}
              </span>
              <span className="pm-hstat-lbl">2027 24R Pace</span>
            </div>
            <div className="pm-hstat">
              <span className="pm-hstat-val">{data.clubTotal2026}</span>
              <span className="pm-hstat-lbl">2026 Official</span>
            </div>
            <div className="pm-hstat">
              <span className="pm-hstat-val">
                {data.top1 ? `+${data.gap12}` : "—"}
              </span>
              <span className="pm-hstat-lbl">#1 vs #2 Gap</span>
            </div>
          </div>
        </div>

        <div className="mod-body-pad">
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

          {/* 2027 Club Vote-Getters with % Share Bar */}
          <div className="pm-section">
            <div className="pm-sec-head">
              <strong>2027 Club Vote-Getters ({data.players.length})</strong>
              <span className="sub" style={{ fontSize: 11.5 }}>
                Share of club total ({data.clubTotal2027}v)
              </span>
            </div>
            {data.players.length === 0 ? (
              <p className="sub" style={{ margin: "8px 0 0" }}>
                No confirmed 2027 consensus votes for {data.clubName} yet.
              </p>
            ) : (
              <div className="club-vote-list">
                {data.players.slice(0, 12).map((pl, idx) => (
                  <button
                    key={pl.p}
                    type="button"
                    className="club-vote-row"
                    onClick={() => {
                      hapticTap(6);
                      onOpenPlayer?.(pl.p);
                    }}
                  >
                    <div className="club-vote-top">
                      <span className="club-vote-who">
                        <span className="club-vote-rank">#{idx + 1}</span>
                        <strong>{pl.p}</strong>
                        {pl.ineligible && <span className="inelig-pill">OUT</span>}
                        {pl.injured && (
                          <span className="pp-hint-pill pp-hint-inj">
                            &#129301; -{pl.injured.gamesOut}g
                          </span>
                        )}
                      </span>
                      <span className="club-vote-nums">
                        <strong>{pl.tot}v</strong>
                        <span className="sub" style={{ fontSize: 11 }}>
                          {pl.sharePct}%
                        </span>
                      </span>
                    </div>
                    <div className="club-share-track">
                      <div
                        className="club-share-fill"
                        style={{
                          width: `${Math.max(2, pl.sharePct)}%`,
                          background: heroColor,
                        }}
                      />
                    </div>
                  </button>
                ))}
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
