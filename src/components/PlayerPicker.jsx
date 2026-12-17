import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clubName } from "../data/config";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";
import { shortPlayerName } from "../lib/format";
import { hapticTap } from "../lib/haptics";
import { useSheetDragDismiss } from "../lib/useSheetDragDismiss";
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

/**
 * Lightweight zero-dependency match box-score ranker so PlayerPicker never
 * statically pulls the 79 kB playerHistory chunk into the initial bundle.
 */
function getTopMatchPerformers(matchStat, clubTab = "ALL") {
  const list = matchStat?.players;
  if (!Array.isArray(list) || list.length === 0) return [];
  return list
    .filter((pl) => pl?.p && (clubTab === "ALL" || pl.c === clubTab))
    .map((pl) => {
      const di = Number(pl.di) || (Number(pl.ki) || 0) + (Number(pl.hb) || 0);
      const gl = Number(pl.gl) || 0;
      const tk = Number(pl.tk) || 0;
      const cl = Number(pl.cl) || 0;
      const score = di * 1.0 + gl * 4.5 + tk * 1.35 + cl * 1.5;
      const statParts = [];
      if (di > 0) statParts.push(`${di}d`);
      if (gl > 0) statParts.push(`${gl}g`);
      else if (tk >= 5) statParts.push(`${tk}t`);
      return {
        p: pl.p,
        c: pl.c || PLAYER_TO_CLUB[pl.p] || "",
        score,
        statText: statParts.join(" "),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}

const SLOTS = [
  { key: "v3", pts: 3, label: "3v", cls: "rv-3" },
  { key: "v2", pts: 2, label: "2v", cls: "rv-2" },
  { key: "v1", pts: 1, label: "1v", cls: "rv-1" },
];

export const PlayerPicker = memo(function PlayerPicker({
  match,
  value,
  other1,
  other2,
  onChange,
  label,
  slotKey = null, // "v3" | "v2" | "v1" — enables mobile single-sheet 3->2->1 mode
  quickEntry = null, // { v3, v2, v1, ok }
  onQuickUpdate = null, // (nextEntry) => void
  onQuickConfirm = null, // (nextEntry) => void
  matchStat = null,
  onEnsureMatchStat = null,
  hotPlayersByClub,
  hotFormByPlayer = {},
  ineligible = {},
  injuries = {},
}) {
  const [open, setOpen] = useState(false);
  const [isMobileSheet, setIsMobileSheet] = useState(false);
  const [showFullSquad, setShowFullSquad] = useState(false);
  const [popPos, setPopPos] = useState(null);
  const [activeSlot, setActiveSlot] = useState(slotKey || "v3");
  const [sheetDraft, setSheetDraft] = useState(null);
  const [query, setQuery] = useState("");
  const [clubTab, setClubTab] = useState("ALL");
  const [historyMap, setHistoryMap] = useState(() => cachedPlayerHistory);
  const rootRef = useRef(null);
  const popRef = useRef(null);
  const inputRef = useRef(null);

  const isMultiSheet = Boolean(
    isMobileSheet && slotKey && quickEntry && onQuickUpdate
  );

  const computeDesktopPos = () => {
    if (!rootRef.current || typeof window === "undefined") return null;
    const rect = rootRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(Math.max(rect.width, 430), vw - 24);
    let left = rect.left;
    if (left + width > vw - 12) {
      left = Math.max(12, vw - width - 12);
    }
    const spaceBelow = vh - rect.bottom - 14;
    const spaceAbove = rect.top - 14;
    const openUp = spaceBelow < 320 && spaceAbove > spaceBelow;
    const maxH = Math.min(520, Math.max(260, openUp ? spaceAbove : spaceBelow));
    return openUp
      ? { left, width, bottom: vh - rect.top + 6, maxHeight: maxH }
      : { left, width, top: rect.bottom + 6, maxHeight: maxH };
  };

  const openPicker = () => {
    const mobile = typeof window !== "undefined" && window.innerWidth < 768;
    setIsMobileSheet(mobile);
    setOpen((o) => {
      const next = !o;
      if (next) {
        setShowFullSquad(false);
        if (!mobile) {
          setPopPos(computeDesktopPos());
        }
        if (mobile && slotKey && quickEntry) {
          setActiveSlot(slotKey);
          setSheetDraft({
            v3: quickEntry.v3 || "",
            v2: quickEntry.v2 || "",
            v1: quickEntry.v1 || "",
          });
        }
        if (!cachedPlayerHistory) {
          loadPlayerHistory().then((map) => setHistoryMap(map));
        }
        if (
          matchStat &&
          (matchStat._summaryOnly ||
            !Array.isArray(matchStat.players) ||
            matchStat.players.length === 0)
        ) {
          onEnsureMatchStat?.(match.id);
        }
      }
      return next;
    });
  };

  const sheetRef = useSheetDragDismiss(
    () => setOpen(false),
    open && isMobileSheet
  );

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
      const inRoot = rootRef.current && rootRef.current.contains(e.target);
      const inPop = popRef.current && popRef.current.contains(e.target);
      if (!inRoot && !inPop) {
        setOpen(false);
      }
    };
    const handleReposition = () => {
      const pos = computeDesktopPos();
      if (pos) setPopPos(pos);
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("resize", handleReposition, { passive: true });
    window.addEventListener("scroll", handleReposition, { passive: true, capture: true });
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("resize", handleReposition);
      window.removeEventListener("scroll", handleReposition, { capture: true });
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, isMobileSheet]);

  useEffect(() => {
    if (open && inputRef.current && !isMobileSheet) {
      inputRef.current.focus();
    }
  }, [open, isMobileSheet]);

  const clubs = useMemo(() => [match.h, match.a], [match.h, match.a]);

  // Build map of players who actually played in this match (from synced matchStat)
  const playedRoster = useMemo(() => {
    const list = Array.isArray(matchStat?.players) ? matchStat.players : [];
    if (!list.length) return { hasPlayed: false, byClub: {}, statsByPlayer: {}, count: 0 };
    const byClub = { [match.h]: [], [match.a]: [] };
    const statsByPlayer = {};
    list.forEach((pl) => {
      if (!pl?.p) return;
      const club = pl.c || PLAYER_TO_CLUB[pl.p] || match.h;
      const di = Number(pl.di) || (Number(pl.ki) || 0) + (Number(pl.hb) || 0);
      const gl = Number(pl.gl) || 0;
      const tk = Number(pl.tk) || 0;
      const cl = Number(pl.cl) || 0;
      const impact = di + gl * 4.5 + tk * 1.35 + cl * 1.5;
      const parts = [];
      if (di > 0) parts.push(`${di}D`);
      if (gl > 0) parts.push(`${gl}G`);
      if (tk >= 5) parts.push(`${tk}T`);
      statsByPlayer[pl.p] = {
        di,
        gl,
        tk,
        impact,
        statText: parts.join(" "),
      };
      if (!byClub[club]) byClub[club] = [];
      byClub[club].push(pl.p);
    });
    Object.keys(byClub).forEach((c) => {
      byClub[c].sort(
        (a, b) =>
          (statsByPlayer[b]?.impact || 0) - (statsByPlayer[a]?.impact || 0) ||
          a.localeCompare(b)
      );
    });
    return {
      hasPlayed: Object.keys(statsByPlayer).length > 0,
      byClub,
      statsByPlayer,
      count: Object.keys(statsByPlayer).length,
    };
  }, [matchStat, match.h, match.a]);

  const matchTopPerformers = useMemo(
    () => getTopMatchPerformers(matchStat, clubTab),
    [matchStat, clubTab]
  );

  const quickStars = useMemo(() => {
    if (matchTopPerformers.length > 0) return [];
    if (!hotPlayersByClub) return [];
    const hHot = (hotPlayersByClub[match.h] || []).slice(0, 3);
    const aHot = (hotPlayersByClub[match.a] || []).slice(0, 3);
    const merged = [...hHot, ...aHot].sort((a, b) => b.tot - a.tot).slice(0, 6);
    if (clubTab !== "ALL") {
      return merged.filter((p) => p.c === clubTab);
    }
    return merged;
  }, [matchTopPerformers.length, hotPlayersByClub, match.h, match.a, clubTab]);

  const q = query.trim().toLowerCase();
  const usingPlayedOnly = playedRoster.hasPlayed && !showFullSquad;

  const grouped = useMemo(() => {
    const targetClubs = clubTab === "ALL" ? clubs : [clubTab];
    return targetClubs
      .map((club) => {
        const baseList = usingPlayedOnly
          ? playedRoster.byClub[club] || []
          : PLAYERS_BY_TEAM[club] || [];
        const players = baseList.filter(
          (p) => !q || p.toLowerCase().includes(q)
        );
        return { club, players };
      })
      .filter((g) => g.players.length > 0);
  }, [clubs, clubTab, q, usingPlayedOnly, playedRoster.byClub]);

  const activeDraft =
    isMultiSheet && sheetDraft
      ? sheetDraft
      : {
          v3: quickEntry?.v3 || "",
          v2: quickEntry?.v2 || "",
          v1: quickEntry?.v1 || "",
        };

  const currentVal = isMultiSheet ? activeDraft[activeSlot] || "" : value;
  const currentOther1 = isMultiSheet
    ? activeDraft[activeSlot === "v3" ? "v2" : "v3"] || ""
    : other1;
  const currentOther2 = isMultiSheet
    ? activeDraft[activeSlot === "v1" ? "v2" : "v1"] || ""
    : other2;

  const selectedClub = value ? PLAYER_TO_CLUB[value] || "" : "";
  const selectedSusp = value ? ineligible?.[value] : null;
  const selectedInj = value ? injuries?.[value] : null;

  const handleSelect = (player) => {
    hapticTap(8);
    if (!isMultiSheet) {
      onChange(player);
      setOpen(false);
      setQuery("");
      setClubTab("ALL");
      return;
    }

    const next = { ...activeDraft };
    if (!player) {
      next[activeSlot] = "";
    } else {
      // If player was already in another slot, swap cleanly so there are never dupes
      const existingSlot = ["v3", "v2", "v1"].find(
        (k) => k !== activeSlot && next[k] === player
      );
      if (existingSlot) {
        next[existingSlot] = next[activeSlot] || "";
      }
      next[activeSlot] = player;
    }

    setSheetDraft(next);
    onQuickUpdate({ ...quickEntry, ...next, ok: false });
    setQuery("");

    // Auto-advance 3v -> 2v -> 1v to the next empty slot
    if (player) {
      const order = ["v3", "v2", "v1"];
      const curIdx = order.indexOf(activeSlot);
      const nextEmptyAfter = order.find(
        (k, idx) => idx > curIdx && !next[k]
      );
      const anyEmpty = order.find((k) => !next[k]);
      if (nextEmptyAfter) {
        setActiveSlot(nextEmptyAfter);
      } else if (anyEmpty) {
        setActiveSlot(anyEmpty);
      }
    }
  };

  const sheetAllFilled = Boolean(
    activeDraft.v3 &&
      activeDraft.v2 &&
      activeDraft.v1 &&
      activeDraft.v3 !== activeDraft.v2 &&
      activeDraft.v3 !== activeDraft.v1 &&
      activeDraft.v2 !== activeDraft.v1
  );

  const getPlayerSlotTag = (player) => {
    if (!isMultiSheet) return null;
    if (activeDraft.v3 === player) return { pts: 3, cls: "rv-3" };
    if (activeDraft.v2 === player) return { pts: 2, cls: "rv-2" };
    if (activeDraft.v1 === player) return { pts: 1, cls: "rv-1" };
    return null;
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
          {currentVal && (
            <button
              type="button"
              className="pp-clear-btn"
              onClick={() => handleSelect("")}
            >
              Clear
            </button>
          )}
        </div>
        {playedRoster.hasPlayed && (
          <div className="pp-played-bar">
            <span className="pp-played-note">
              {usingPlayedOnly
                ? `✓ Match Team Selection (${playedRoster.count} played)`
                : `Showing Full Squad Lists`}
            </span>
            <button
              type="button"
              className="pp-played-toggle"
              onClick={() => {
                hapticTap(6);
                setShowFullSquad((v) => !v);
              }}
            >
              {usingPlayedOnly ? "Show Full Squad" : "Played Only"}
            </button>
          </div>
        )}
      </div>

      <div className="pp-list">
        {/* #2 Match-Stats Top Performers right inside PlayerPicker */}
        {!q && matchTopPerformers.length > 0 && (
          <div className="pp-group">
            <div className="pp-group-lbl">
              &#128202; Top Performers in This Match
            </div>
            <div className="pp-quick-grid">
              {matchTopPerformers.map((perf) => {
                const slotTag = getPlayerSlotTag(perf.p);
                const used =
                  !isMultiSheet &&
                  (perf.p === currentOther1 || perf.p === currentOther2) &&
                  perf.p !== currentVal;
                const susp = ineligible?.[perf.p];
                return (
                  <button
                    key={`ms-${perf.p}`}
                    type="button"
                    className={`pp-quick-chip pp-ms-chip ${
                      perf.p === currentVal || slotTag ? "selected" : ""
                    } ${used ? "used" : ""}`}
                    onClick={() => handleSelect(perf.p)}
                    title={`${perf.p} (${perf.statText || "Box score leader"})`}
                  >
                    {slotTag && (
                      <span className={`rv-pts ${slotTag.cls}`}>
                        {slotTag.pts}
                      </span>
                    )}
                    {perf.c && <ClubBadge code={perf.c} showCode={false} />}
                    <span>{shortPlayerName(perf.p)}</span>
                    {perf.statText && (
                      <span className="pp-ms-stat">{perf.statText}</span>
                    )}
                    {susp && <span className="inelig-pill">OUT</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!q && quickStars.length > 0 && (
          <div className="pp-group">
            <div className="pp-group-lbl">Top Vote-Getters So Far</div>
            <div className="pp-quick-grid">
              {quickStars.map((star) => {
                const slotTag = getPlayerSlotTag(star.p);
                const used =
                  !isMultiSheet &&
                  (star.p === currentOther1 || star.p === currentOther2) &&
                  star.p !== currentVal;
                const susp = ineligible?.[star.p];
                const inj = injuries?.[star.p];
                const hotV = hotFormByPlayer?.[star.p] || 0;
                const bunnyV = getBunnyVotes(star.p, star.c, match, historyMap);
                return (
                  <button
                    key={`hot-${star.p}`}
                    type="button"
                    className={`pp-quick-chip ${
                      star.p === currentVal || slotTag ? "selected" : ""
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
                    {slotTag && (
                      <span className={`rv-pts ${slotTag.cls}`}>
                        {slotTag.pts}
                      </span>
                    )}
                    <ClubBadge code={star.c} />
                    <span>{star.p}</span>
                    {hotV >= 3 && (
                      <span
                        className="pp-hint-pill pp-hint-hot"
                        title={`${hotV} votes in last 3 rounds`}
                      >
                        &#128293;{hotV}
                      </span>
                    )}
                    {bunnyV >= 4 && (
                      <span
                        className="pp-hint-pill pp-hint-bunny"
                        title={`Bunny club: ${bunnyV} historical votes vs opponent`}
                      >
                        &#127919;{bunnyV}v
                      </span>
                    )}
                    {inj && (
                      <span
                        className="pp-hint-pill pp-hint-inj"
                        title={inj.note || `Out ${inj.gamesOut || 1} games`}
                      >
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
          <div className="pp-empty">
            No {usingPlayedOnly ? "match " : ""}players match &ldquo;{query}&rdquo;
            {usingPlayedOnly && (
              <button
                type="button"
                className="pp-played-toggle"
                style={{ marginLeft: 8 }}
                onClick={() => setShowFullSquad(true)}
              >
                Search Full Squad
              </button>
            )}
          </div>
        ) : (
          grouped.map((g) => (
            <div key={g.club} className="pp-group">
              <div className="pp-group-lbl">
                <ClubBadge code={g.club} /> {clubName(g.club)}
                <span className="sub" style={{ fontSize: 10.5, marginLeft: "auto" }}>
                  {g.players.length} {usingPlayedOnly ? "played" : "listed"}
                </span>
              </div>
              {g.players.map((player) => {
                const slotTag = getPlayerSlotTag(player);
                const used =
                  !isMultiSheet &&
                  (player === currentOther1 || player === currentOther2) &&
                  player !== currentVal;
                const susp = ineligible?.[player];
                const inj = injuries?.[player];
                const hotV = hotFormByPlayer?.[player] || 0;
                const bunnyV = getBunnyVotes(player, g.club, match, historyMap);
                const liveStat = playedRoster.statsByPlayer[player]?.statText || "";
                return (
                  <button
                    key={`${g.club}-${player}`}
                    type="button"
                    className={`pp-opt ${
                      player === currentVal || slotTag ? "selected" : ""
                    } ${used ? "used" : ""}`}
                    onClick={() => handleSelect(player)}
                  >
                    <span className="pp-opt-who">
                      <span>{player}</span>
                      {liveStat && (
                        <span className="pp-ms-stat">{liveStat}</span>
                      )}
                      {hotV >= 3 && (
                        <span
                          className="pp-hint-pill pp-hint-hot"
                          title={`${hotV} consensus votes in last 3 rounds`}
                        >
                          &#128293; {hotV}v L3
                        </span>
                      )}
                      {bunnyV >= 4 && (
                        <span
                          className="pp-hint-pill pp-hint-bunny"
                          title={`${bunnyV} historical Brownlow votes vs this opponent`}
                        >
                          &#127919; {bunnyV}v vs Opp
                        </span>
                      )}
                      {inj && (
                        <span
                          className="pp-hint-pill pp-hint-inj"
                          title={
                            inj.note || `Injured: out ${inj.gamesOut || 1} games`
                          }
                        >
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
                    {slotTag ? (
                      <span className={`rv-pts ${slotTag.cls}`}>
                        {slotTag.pts}
                      </span>
                    ) : player === currentVal ? (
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
                  title={
                    selectedInj.note ||
                    `Injured: out ${selectedInj.gamesOut || 1} games`
                  }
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

      {open &&
        !isMobileSheet &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popRef}
            className="pp-pop pp-pop-desktop"
            style={popPos || undefined}
            role="listbox"
            aria-label={label}
          >
            {pickerBody}
          </div>,
          document.body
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
              ref={sheetRef}
              className="mod mod-sheet pp-sheet"
              role="dialog"
              aria-modal="true"
              aria-label={isMultiSheet ? `Pick 3-2-1 for ${match.h} vs ${match.a}` : label}
            >
              <div className="sheet-handle" aria-hidden="true" />
              <div className="pp-sheet-head">
                <div>
                  <div className="pp-sheet-title">
                    {isMultiSheet ? "Quick Pick 3-2-1" : label}
                  </div>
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

              {/* #1 Single-Sheet 3 -> 2 -> 1 Slot Stepper */}
              {isMultiSheet && (
                <div className="pp-slot-bar" role="tablist" aria-label="Vote slots">
                  {SLOTS.map((sl) => {
                    const picked = activeDraft[sl.key];
                    const isAct = activeSlot === sl.key;
                    return (
                      <button
                        key={sl.key}
                        type="button"
                        role="tab"
                        aria-selected={isAct}
                        className={`pp-slot-tab ${sl.cls} ${
                          isAct ? "is-active" : ""
                        } ${picked ? "is-filled" : ""}`}
                        onClick={() => {
                          hapticTap(6);
                          setActiveSlot(sl.key);
                        }}
                      >
                        <span className={`rv-pts ${sl.cls}`}>{sl.pts}</span>
                        <span className="pp-slot-tab-name">
                          {picked ? shortPlayerName(picked) : `Pick ${sl.label}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {pickerBody}

              {isMultiSheet && onQuickConfirm && (
                <div className="pp-sheet-foot">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setOpen(false)}
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    className="btn btn-p btn-sm pp-sheet-confirm"
                    disabled={!sheetAllFilled}
                    onClick={() => {
                      hapticTap([12, 24, 14]);
                      onQuickConfirm({ ...quickEntry, ...activeDraft, ok: true });
                      setOpen(false);
                      setQuery("");
                      setClubTab("ALL");
                    }}
                  >
                    {sheetAllFilled
                      ? "✓ Confirm 3-2-1 Tips"
                      : "Pick 3 Players to Confirm"}
                  </button>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});
