import { useEffect, useState } from "react";
import { clubColor, clubName } from "../data/config";
import { getBrownlowRatingTier } from "../lib/brownlowRatingCore";
import { formatVotes } from "../lib/consensus";
import { shortPlayerName } from "../lib/format";
import { useSheetDragDismiss } from "../lib/useSheetDragDismiss";
import { getVenueContext } from "../lib/venueIntel";
import { ClubBadge } from "./ClubBadge";

let cachedMatchups = null;
let matchupPromise = null;

function loadMatchupHistory() {
  if (cachedMatchups) return Promise.resolve(cachedMatchups);
  if (!matchupPromise) {
    matchupPromise = import("../data/matchupHistory")
      .then((m) => {
        cachedMatchups = m.MATCHUP_HISTORY || {};
        return cachedMatchups;
      })
      .catch(() => ({}));
  }
  return matchupPromise;
}

export function MatchupPreviewModal({
  match,
  hotPlayersByClub = {},
  onOpenPlayer,
  onOpenClub,
  onClose,
}) {
  const sheetRef = useSheetDragDismiss(onClose);
  const [matchupMap, setMatchupMap] = useState(() => cachedMatchups);

  useEffect(() => {
    if (cachedMatchups) return;
    let active = true;
    loadMatchupHistory().then((map) => {
      if (active) setMatchupMap(map);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!match) return null;

  const pairKey = [match.h, match.a].sort().join("|");
  const hist = matchupMap?.[pairKey] || null;
  const last = hist?.l || null;
  const topHist = hist?.t || [];
  const venueCtx = getVenueContext(match);
  const homeHot = (hotPlayersByClub?.[match.h] || []).slice(0, 3);
  const awayHot = (hotPlayersByClub?.[match.a] || []).slice(0, 3);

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
        aria-label={`${clubName(match.h)} vs ${clubName(match.a)} Matchup Cheat Sheet`}
      >
        <div
          className="cmp-hero-banner"
          style={{
            background: `linear-gradient(112deg, ${clubColor(match.h)} 0%, ${clubColor(match.h)} 42%, #0f172a 50%, ${clubColor(match.a)} 58%, ${clubColor(match.a)} 100%)`,
          }}
        >
          <div className="sheet-handle mob-only-handle" aria-hidden="true" />
          <div className="cmp-hero-top">
            <span className="pm-hero-pill">
              R{match.r} Matchup Cheat Sheet · {venueCtx.venue || match.v || "TBA"}
            </span>
            <button
              type="button"
              className="btn btn-sm pm-hero-close"
              onClick={onClose}
              aria-label="Close"
            >
              &times;
            </button>
          </div>
          <div className="cmp-hero-vs">
            <button
              type="button"
              className="cmp-hero-side mp-club-btn"
              onClick={() => {
                onClose();
                onOpenClub?.(match.h);
              }}
            >
              <div className="pm-hero-guernsey">
                <ClubBadge code={match.h} size="lg" showCode={false} />
              </div>
              <div style={{ minWidth: 0, textAlign: "left" }}>
                <div className="cmp-hero-pname">{clubName(match.h)}</div>
                <div className="cmp-hero-pvotes">Home</div>
              </div>
            </button>
            <span className="cmp-hero-badge">VS</span>
            <button
              type="button"
              className="cmp-hero-side cmp-hero-side-r mp-club-btn"
              onClick={() => {
                onClose();
                onOpenClub?.(match.a);
              }}
            >
              <div style={{ minWidth: 0, textAlign: "right" }}>
                <div className="cmp-hero-pname">{clubName(match.a)}</div>
                <div className="cmp-hero-pvotes">Away</div>
              </div>
              <div className="pm-hero-guernsey">
                <ClubBadge code={match.a} size="lg" showCode={false} />
              </div>
            </button>
          </div>
        </div>

        <div className="mod-hero-body">
          {!matchupMap ? (
            <p className="sub" style={{ padding: 18, textAlign: "center" }}>
              Loading 2016–2026 matchup history...
            </p>
          ) : (
            <>
              {/* Last Meeting Official Brownlow 3-2-1 */}
              {last && (
                <div className="pm-section">
                  <div className="pm-sec-head">
                    <strong>
                      Last Meeting ({last[0]} R{last[1]})
                    </strong>
                    <span className="pill p-info" style={{ fontSize: 11 }}>
                      {last[2]} {last[4]}–{last[5]} {last[3]}
                    </span>
                  </div>
                  <div className="mp-last-votes">
                    {(last[6] || []).map((vg) => {
                      const [pName, pClub, pts, bl] = vg;
                      const tier = getBrownlowRatingTier(bl);
                      return (
                        <button
                          key={`${pName}-${pts}`}
                          type="button"
                          className="mp-vote-chip"
                          onClick={() => {
                            onClose();
                            onOpenPlayer?.(pName);
                          }}
                        >
                          <span className={`rv-pts rv-${pts}`}>{pts}</span>
                          <ClubBadge code={pClub} showCode={false} />
                          <strong>{shortPlayerName(pName)}</strong>
                          <span className={`bl-score-pill tier-${tier}`}>
                            {bl}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Historical Matchup Kings (2016-2026) */}
              {topHist.length > 0 && (
                <div className="pm-section">
                  <div className="pm-sec-head">
                    <strong>Historical Matchup Kings (2016–2026)</strong>
                    <span className="sub" style={{ fontSize: 11 }}>
                      Official Brownlow votes in this fixture
                    </span>
                  </div>
                  <div className="bl-perf-list">
                    {topHist.map((row) => {
                      const [pName, pClub, votes, games, avgBL, isActive] = row;
                      const tier = getBrownlowRatingTier(Math.round(avgBL));
                      return (
                        <button
                          key={`mh-${pName}`}
                          type="button"
                          className="radar-row"
                          onClick={() => {
                            if (isActive && onOpenPlayer) {
                              onClose();
                              onOpenPlayer(pName);
                            }
                          }}
                          style={{ cursor: isActive ? "pointer" : "default" }}
                        >
                          <span className="radar-who">
                            <ClubBadge code={pClub} showCode={false} />
                            <strong>{pName}</strong>
                            {!isActive && (
                              <span className="bl-role-tag">2016–26</span>
                            )}
                          </span>
                          <span className="radar-nums">
                            <span className="sub" style={{ fontSize: 11 }}>
                              {games}g
                            </span>
                            <span className={`bl-score-pill tier-${tier}`}>
                              BL {avgBL}
                            </span>
                            <span
                              className="pill p-warn"
                              style={{ fontSize: 11, padding: "2px 7px" }}
                            >
                              {votes}v
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 2027 Form Leaders from Both Clubs */}
              {(homeHot.length > 0 || awayHot.length > 0) && (
                <div className="pm-section" style={{ marginBottom: 0 }}>
                  <div className="pm-sec-head">
                    <strong>2027 Current Form Leaders</strong>
                    <span className="sub" style={{ fontSize: 11 }}>
                      Top consensus vote-getters on each side
                    </span>
                  </div>
                  <div className="cmp-run-grid">
                    {[
                      { club: match.h, list: homeHot },
                      { club: match.a, list: awayHot },
                    ].map((side) => (
                      <div key={side.club} className="cmp-run-col">
                        <div className="cmp-run-head">
                          <ClubBadge code={side.club} />
                          <span className="sub" style={{ fontSize: 11 }}>
                            {clubName(side.club)}
                          </span>
                        </div>
                        {side.list.length === 0 ? (
                          <span className="sub" style={{ fontSize: 11.5 }}>
                            No votes polled yet
                          </span>
                        ) : (
                          side.list.map((pl) => (
                            <button
                              key={pl.p}
                              type="button"
                              className="radar-row"
                              style={{ padding: "5px 8px" }}
                              onClick={() => {
                                onClose();
                                onOpenPlayer?.(pl.p);
                              }}
                            >
                              <strong>{shortPlayerName(pl.p)}</strong>
                              <span className="pill p-ok" style={{ fontSize: 10.5 }}>
                                {formatVotes(pl.tot, true)}v
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
