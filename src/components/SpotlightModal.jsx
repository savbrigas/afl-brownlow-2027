import { useEffect, useMemo, useRef, useState } from "react";
import { CONFIG, clubName } from "../data/config";
import { FIXTURES, ROUNDS } from "../data/fixtures";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";
import { calcStandings, formatVotes } from "../lib/consensus";
import { ClubBadge } from "./ClubBadge";

const ALL_PLAYERS = Object.values(PLAYERS_BY_TEAM)
  .flat()
  .sort((a, b) => a.localeCompare(b));

const ALL_CLUBS = Object.keys(CONFIG.CLUBS)
  .map((code) => ({ code, name: clubName(code) }))
  .sort((a, b) => a.name.localeCompare(b.name));

export function SpotlightModal({
  predictions,
  ineligible = {},
  matchStats = {},
  onOpenPlayer,
  onOpenClub,
  onComparePlayer,
  onJumpClubFixtures,
  onJumpClubBoard,
  onJumpRound,
  onOpenMatchStats,
  onClose,
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const standings = useMemo(
    () => calcStandings(predictions, "Consensus", 1, 24),
    [predictions]
  );

  const rankByPlayer = useMemo(() => {
    const map = {};
    standings.list.forEach((rec, idx) => {
      map[rec.p] = { rank: idx + 1, tot: rec.tot };
    });
    return map;
  }, [standings.list]);

  const q = query.trim().toLowerCase();

  const roundMatches = useMemo(() => {
    if (!q) return [];
    const m = q.match(/^(?:round\s*|r)(\d{1,2})$/i);
    if (m) {
      const rn = Number(m[1]);
      return ROUNDS.includes(rn) ? [rn] : [];
    }
    if (/^\d{1,2}$/.test(q)) {
      const rn = Number(q);
      return ROUNDS.includes(rn) ? [rn] : [];
    }
    if (q.startsWith("round")) {
      return ROUNDS.slice(0, 6);
    }
    return [];
  }, [q]);

  const fixtureMatches = useMemo(() => {
    if (!q || q.length < 3) return [];
    const tokens = q
      .replace(/\bvs\.?\b|\bv\b/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2);
    if (!tokens.length) return [];

    return FIXTURES.filter((fix) => {
      const hay = `${fix.id} r${fix.r} round ${fix.r} ${fix.h} ${clubName(fix.h)} ${fix.a} ${clubName(fix.a)} ${fix.v || ""}`.toLowerCase();
      return tokens.every((tok) => hay.includes(tok));
    }).slice(0, 6);
  }, [q]);

  const clubMatches = useMemo(() => {
    if (!q) return [];
    return ALL_CLUBS.filter(
      (c) =>
        c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q)
    ).slice(0, 4);
  }, [q]);

  const playerMatches = useMemo(() => {
    if (!q) {
      if (standings.list.length > 0) {
        return standings.list.slice(0, 6).map((r, idx) => ({
          p: r.p,
          c: r.c,
          tot: r.tot,
          rank: idx + 1,
        }));
      }
      return ALL_PLAYERS.slice(0, 6).map((p) => ({
        p,
        c: PLAYER_TO_CLUB[p] || "",
        tot: 0,
        rank: null,
      }));
    }

    const hits = [];
    for (let i = 0; i < ALL_PLAYERS.length; i += 1) {
      const p = ALL_PLAYERS[i];
      const c = PLAYER_TO_CLUB[p] || "";
      const cName = clubName(c).toLowerCase();
      if (
        p.toLowerCase().includes(q) ||
        c.toLowerCase().includes(q) ||
        cName.includes(q)
      ) {
        const meta = rankByPlayer[p];
        hits.push({
          p,
          c,
          tot: meta?.tot || 0,
          rank: meta?.rank || null,
        });
      }
    }
    return hits
      .sort((a, b) => b.tot - a.tot || a.p.localeCompare(b.p))
      .slice(0, 10);
  }, [q, standings.list, rankByPlayer]);

  return (
    <div
      className="bd"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="mod spot-mod"
        role="dialog"
        aria-modal="true"
        aria-label="Smart global search"
      >
        <div className="spot-search-bar">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            aria-hidden="true"
            style={{ color: "var(--mut)", flexShrink: 0 }}
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            ref={inputRef}
            type="search"
            className="spot-inp"
            placeholder="Search player, club, round (R12), or match (Collingwood vs Carlton)..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (roundMatches.length > 0 && onJumpRound) {
                  onClose();
                  onJumpRound(roundMatches[0]);
                } else if (playerMatches.length > 0) {
                  onClose();
                  onOpenPlayer(playerMatches[0].p);
                } else if (fixtureMatches.length > 0 && onOpenMatchStats) {
                  onClose();
                  onOpenMatchStats(fixtureMatches[0]);
                }
              }
            }}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close search"
          >
            Esc
          </button>
        </div>

        <div className="spot-body">
          {roundMatches.length > 0 && (
            <div className="spot-group">
              <div className="spot-group-lbl">2027 Rounds</div>
              {roundMatches.map((rn) => (
                <div key={`r-${rn}`} className="spot-row">
                  <div className="spot-who">
                    <span className="pill p-info" style={{ fontSize: 11 }}>
                      R{rn}
                    </span>
                    <strong>Round {rn} Fixtures &amp; Tips</strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-p"
                    onClick={() => {
                      onClose();
                      onJumpRound?.(rn);
                    }}
                  >
                    Open R{rn} &rarr;
                  </button>
                </div>
              ))}
            </div>
          )}

          {fixtureMatches.length > 0 && (
            <div className="spot-group">
              <div className="spot-group-lbl">
                2027 Matches ({fixtureMatches.length})
              </div>
              {fixtureMatches.map((fix) => {
                const hasStats = Boolean(matchStats?.[fix.id]);
                return (
                  <div key={fix.id} className="spot-row">
                    <div className="spot-who" style={{ flexWrap: "wrap", gap: 5 }}>
                      <span className="pill p-no" style={{ fontSize: 10, padding: "1px 5px" }}>
                        R{fix.r}
                      </span>
                      <ClubBadge code={fix.h} />
                      <span className="sub" style={{ fontSize: 11 }}>vs</span>
                      <ClubBadge code={fix.a} />
                      {fix.v && (
                        <span className="sub" style={{ fontSize: 11 }}>
                          · {fix.v}
                        </span>
                      )}
                    </div>
                    <div className="bar-group" style={{ gap: 5, flexShrink: 0 }}>
                      {onOpenMatchStats && (
                        <button
                          type="button"
                          className={`btn btn-sm ${hasStats ? "btn-p" : ""}`}
                          onClick={() => {
                            onClose();
                            onOpenMatchStats(fix);
                          }}
                        >
                          &#128202; Stats
                        </button>
                      )}
                      {onJumpRound && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            onClose();
                            onJumpRound(fix.r);
                          }}
                        >
                          R{fix.r}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {clubMatches.length > 0 && (
            <div className="spot-group">
              <div className="spot-group-lbl">AFL Clubs</div>
              {clubMatches.map((club) => (
                <div key={club.code} className="spot-row">
                  <div className="spot-who">
                    <ClubBadge code={club.code} />
                    <strong>{club.name}</strong>
                  </div>
                  <div className="bar-group" style={{ gap: 5 }}>
                    {onOpenClub && (
                      <button
                        type="button"
                        className="btn btn-sm btn-p"
                        onClick={() => {
                          onClose();
                          onOpenClub(club.code);
                        }}
                      >
                        Club Hub
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onClose();
                        onJumpClubFixtures(club.code);
                      }}
                    >
                      Fixtures
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onClose();
                        onJumpClubBoard(club.code);
                      }}
                    >
                      Board
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="spot-group">
            <div className="spot-group-lbl">
              {q ? `Matching Players (${playerMatches.length})` : "Top Contenders"}
            </div>
            {playerMatches.length === 0 ? (
              <div className="sub" style={{ padding: "14px 8px", textAlign: "center" }}>
                No players, clubs, rounds, or matches found for &ldquo;{query}&rdquo;
              </div>
            ) : (
              playerMatches.map((item) => {
                const isSusp = Boolean(ineligible?.[item.p]);
                return (
                  <div key={item.p} className="spot-row">
                    <button
                      type="button"
                      className="link-btn spot-main-btn"
                      onClick={() => {
                        onClose();
                        onOpenPlayer(item.p);
                      }}
                    >
                      <ClubBadge code={item.c} />
                      <div className="spot-player-meta">
                        <span className="spot-player-name">
                          <strong>{item.p}</strong>
                          {isSusp && <span className="inelig-pill">OUT</span>}
                        </span>
                        <span className="sub" style={{ fontSize: 11.5 }}>
                          {clubName(item.c)}
                          {item.rank
                            ? ` · #${item.rank} (${formatVotes(item.tot, true)}v)`
                            : ""}
                        </span>
                      </div>
                    </button>
                    <div className="bar-group" style={{ gap: 5, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          onClose();
                          onComparePlayer(item.p);
                        }}
                      >
                        H2H
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-p"
                        onClick={() => {
                          onClose();
                          onOpenPlayer(item.p);
                        }}
                      >
                        Scout
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
