import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clubName } from "../data/config";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";

let cachedPlayerHistory = null;
let playerHistoryPromise = null;

function loadPlayerHistory() {
  if (cachedPlayerHistory) return Promise.resolve(cachedPlayerHistory);
  if (!playerHistoryPromise) {
    playerHistoryPromise = import("../data/playerHistory")
      .then((m) => {
        cachedPlayerHistory = m.PLAYER_HISTORY || {};
        return cachedPlayerHistory;
      })
      .catch(() => ({}));
  }
  return playerHistoryPromise;
}

function getBunnyVotes(player, playerClub, match, historyMap) {
  if (!player || !match || !historyMap) return 0;
  const opp = playerClub === match.h ? match.a : match.h;
  const fav = historyMap?.[player]?.fav;
  if (!Array.isArray(fav)) return 0;
  const hit = fav.find((f) => f[0] === opp);
  return hit && hit[1] >= 4 ? hit[1] : 0;
}

export const PlayerPicker = memo(function PlayerPicker({
  match,
  value,
  other1,
  other2,
  onChange,
  label,
  hotPlayersByClub,
  hotFormByPlayer = {},
  ineligible = {},
  injuries = {},
}) {
  const [open, setOpen] = useState(false);
  const [isMobileSheet, setIsMobileSheet] = useState(false);
  const [query, setQuery] = useState("");
  const [clubTab, setClubTab] = useState("ALL");
  const [historyMap, setHistoryMap] = useState(() => cachedPlayerHistory);
  const rootRef = useRef(null);
  const inputRef = useRef(null);

  const openPicker = () => {
    setIsMobileSheet(typeof window !== "undefined" && window.innerWidth < 768);
    setOpen((o) => {
      const next = !o;
      if (next && !cachedPlayerHistory) {
        loadPlayerHistory().then((map) => setHistoryMap(map));
      }
      return next;
    });
  };

  useEffect(() => {
    if (!open) return undefined;

    const handleKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", handleKey);

    if (isMobileSheet) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prevOverflow;
        document.removeEventListener("keydown", handleKey);
      };
    }

    const handleClickOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, isMobileSheet]);

  useEffect(() => {
    if (open && inputRef.current && !isMobileSheet) {
      inputRef.current.focus();
    }
  }, [open, isMobileSheet]);

  const clubs = useMemo(() => [match.h, match.a], [match.h, match.a]);

  const quickStars = useMemo(() => {
    if (!hotPlayersByClub) return [];
    const hHot = (hotPlayersByClub[match.h] || []).slice(0, 3);
    const aHot = (hotPlayersByClub[match.a] || []).slice(0, 3);
    const merged = [...hHot, ...aHot].sort((a, b) => b.tot - a.tot).slice(0, 6);
    if (clubTab !== "ALL") {
      return merged.filter((p) => p.c === clubTab);
    }
    return merged;
  }, [hotPlayersByClub, match.h, match.a, clubTab]);

  const q = query.trim().toLowerCase();

  const grouped = useMemo(() => {
    const targetClubs = clubTab === "ALL" ? clubs : [clubTab];
    return targetClubs
      .map((club) => {
        const players = (PLAYERS_BY_TEAM[club] || []).filter(
          (p) => !q || p.toLowerCase().includes(q)
        );
        return { club, players };
      })
      .filter((g) => g.players.length > 0);
  }, [clubs, clubTab, q]);

  const selectedClub = value ? PLAYER_TO_CLUB[value] || "" : "";
  const selectedSusp = value ? ineligible?.[value] : null;
  const selectedInj = value ? injuries?.[value] : null;

  const handleSelect = (player) => {
    hapticTap(8);
    onChange(player);
    setOpen(false);
    setQuery("");
    setClubTab("ALL");
  };

  const pickerBody = (
    <>
      <div className="pp-top">
        <input
          ref={inputRef}
          type="search"
          className="inp pp-search"
          placeholder="Search player name..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="pp-clubs">
          <button
            type="button"
            className={clubTab === "ALL" ? "active" : ""}
            onClick={() => setClubTab("ALL")}
          >
            Both
          </button>
          {clubs.map((c) => (
            <button
              key={c}
              type="button"
              className={clubTab === c ? "active" : ""}
              onClick={() => setClubTab(c)}
            >
              {c}
            </button>
          ))}
          {value && (
            <button
              type="button"
              className="pp-clear-btn"
              onClick={() => handleSelect("")}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="pp-list">
        {!q && quickStars.length > 0 && (
          <div className="pp-group">
            <div className="pp-group-lbl">Top Vote-Getters So Far</div>
            <div className="pp-quick-grid">
              {quickStars.map((star) => {
                const used =
                  (star.p === other1 || star.p === other2) && star.p !== value;
                const susp = ineligible?.[star.p];
                const inj = injuries?.[star.p];
                const hotV = hotFormByPlayer?.[star.p] || 0;
                const bunnyV = getBunnyVotes(star.p, star.c, match, historyMap);
                return (
                  <button
                    key={`hot-${star.p}`}
                    type="button"
                    className={`pp-quick-chip ${
                      star.p === value ? "selected" : ""
                    } ${used ? "used" : ""}`}
                    onClick={() => handleSelect(star.p)}
                    title={
                      susp
                        ? `${star.p} — INELIGIBLE (${susp.reason || "Suspended"})`
                        : inj
                        ? `${star.p} — Injured (Out ${inj.gamesOut || 1}g)`
                        : star.p
                    }
                  >
                    <ClubBadge code={star.c} />
                    <span>{star.p}</span>
                    {hotV >= 3 && (
                      <span className="pp-hint-pill pp-hint-hot" title={`${hotV} votes in last 3 rounds`}>
                        &#128293;{hotV}
                      </span>
                    )}
                    {bunnyV >= 4 && (
                      <span className="pp-hint-pill pp-hint-bunny" title={`Bunny club: ${bunnyV} historical votes vs opponent`}>
                        &#127919;{bunnyV}v
                      </span>
                    )}
                    {inj && (
                      <span className="pp-hint-pill pp-hint-inj" title={inj.note || `Out ${inj.gamesOut || 1} games`}>
                        &#129301;{inj.gamesOut || 1}g
                      </span>
                    )}
                    {susp && <span className="inelig-pill">OUT</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {grouped.length === 0 ? (
          <div className="pp-empty">No players match &ldquo;{query}&rdquo;</div>
        ) : (
          grouped.map((g) => (
            <div key={g.club} className="pp-group">
              <div className="pp-group-lbl">
                <ClubBadge code={g.club} /> {clubName(g.club)}
              </div>
              {g.players.map((player) => {
                const used =
                  (player === other1 || player === other2) && player !== value;
                const susp = ineligible?.[player];
                const inj = injuries?.[player];
                const hotV = hotFormByPlayer?.[player] || 0;
                const bunnyV = getBunnyVotes(player, g.club, match, historyMap);
                return (
                  <button
                    key={`${g.club}-${player}`}
                    type="button"
                    className={`pp-opt ${player === value ? "selected" : ""} ${
                      used ? "used" : ""
                    }`}
                    onClick={() => handleSelect(player)}
                  >
                    <span className="pp-opt-who">
                      <span>{player}</span>
                      {hotV >= 3 && (
                        <span className="pp-hint-pill pp-hint-hot" title={`${hotV} consensus votes in last 3 rounds`}>
                          &#128293; {hotV}v L3
                        </span>
                      )}
                      {bunnyV >= 4 && (
                        <span className="pp-hint-pill pp-hint-bunny" title={`${bunnyV} historical Brownlow votes vs this opponent`}>
                          &#127919; {bunnyV}v vs Opp
                        </span>
                      )}
                      {inj && (
                        <span className="pp-hint-pill pp-hint-inj" title={inj.note || `Injured: out ${inj.gamesOut || 1} games`}>
                          &#129301; -{inj.gamesOut || 1}g
                        </span>
                      )}
                      {susp && (
                        <span
                          className="inelig-pill"
                          title={susp.reason || "Suspended"}
                        >
                          INELIGIBLE
                        </span>
                      )}
                    </span>
                    {player === value ? (
                      <span className="pp-tag pp-tag-sel">&#10003;</span>
                    ) : used ? (
                      <span className="pp-tag">picked</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </>
  );

  return (
    <div className="pp" ref={rootRef}>
      <button
        type="button"
        className={`pp-trigger ${open ? "open" : ""} ${value ? "filled" : ""}`}
        onClick={openPicker}
        aria-label={label}
        aria-expanded={open}
      >
        <span className="pp-val">
          {value ? (
            <>
              {selectedClub && <ClubBadge code={selectedClub} />}
              <span className="pp-name">{value}</span>
              {selectedInj && (
                <span
                  className="pp-hint-pill pp-hint-inj"
                  title={selectedInj.note || `Injured: out ${selectedInj.gamesOut || 1} games`}
                >
                  &#129301;
                </span>
              )}
              {selectedSusp && (
                <span
                  className="inelig-pill"
                  title={selectedSusp.reason || "Ineligible"}
                >
                  OUT
                </span>
              )}
            </>
          ) : (
            <span className="pp-placeholder">-- Select player --</span>
          )}
        </span>
        <span className="pp-caret" aria-hidden="true">
          &#9662;
        </span>
      </button>

      {open && !isMobileSheet && (
        <div className="pp-pop" role="listbox" aria-label={label}>
          {pickerBody}
        </div>
      )}

      {open &&
        isMobileSheet &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="bd bd-sheet pp-sheet-bd"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false);
            }}
          >
            <div
              className="mod mod-sheet pp-sheet"
              role="dialog"
              aria-modal="true"
              aria-label={label}
            >
              <div className="sheet-handle" aria-hidden="true" />
              <div className="pp-sheet-head">
                <div>
                  <div className="pp-sheet-title">{label}</div>
                  <div className="pp-sheet-clubs">
                    <ClubBadge code={match.h} />
                    <span>vs</span>
                    <ClubBadge code={match.a} />
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setOpen(false)}
                  aria-label="Close player picker"
                >
                  &times;
                </button>
              </div>
              {pickerBody}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});
