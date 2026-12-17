import { useCallback, useEffect, useMemo, useState } from "react";
import { CONFIG, clubColor, clubName } from "../data/config";
import { calcMatchTeamDominance } from "../lib/brownlowRatingCore";
import { shortPlayerName } from "../lib/format";
import { hapticTap } from "../lib/haptics";
import {
  evaluateThreeWayRank,
  evaluateTossUp,
  rankMatchPlayers,
  suggestTop3ForMatch,
} from "../lib/matchStatsEngine";
import { useSheetDragDismiss } from "../lib/useSheetDragDismiss";
import { getVenueContext } from "../lib/venueIntel";
import { getVoteSanityWarnings } from "../lib/voteSanity";
import { ClubBadge } from "./ClubBadge";

export function MatchStatsModal({
  match,
  matchStat,
  currentSeat,
  currentVoteEntry,
  ineligible = {},
  injuries = {},
  syncing = false,
  loadingDetail = false,
  onSyncMatch,
  onSaveVote,
  onOpenPlayer,
  onClose,
}) {
  const [activeView, setActiveView] = useState("box"); // "box" | "tossup"
  const [teamFilter, setTeamFilter] = useState("ALL"); // "ALL" | home | away
  const [sortBy, setSortBy] = useState("brownlow"); // "brownlow" | "di" | "ki" | "hb" | "tk" | "gl" | "cl" | "mk"
  const [sortDir, setSortDir] = useState("desc"); // "desc" | "asc"
  const [search, setSearch] = useState("");
  const [hoveredPlayer, setHoveredPlayer] = useState(null);
  const [modelDrafted, setModelDrafted] = useState(false);
  const sheetRef = useSheetDragDismiss(onClose);

  const handleColumnSort = (colKey) => {
    hapticTap(6);
    if (sortBy === colKey) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(colKey);
      setSortDir("desc");
    }
  };

  // Local draft for 3-2-1 selection inside the match card
  const [draft, setDraft] = useState(() => ({
    v3: currentVoteEntry?.v3 || "",
    v2: currentVoteEntry?.v2 || "",
    v1: currentVoteEntry?.v1 || "",
  }));
  const [saving, setSaving] = useState(false);

  const rankedPlayers = useMemo(() => rankMatchPlayers(matchStat), [matchStat]);
  const dominance = useMemo(
    () => calcMatchTeamDominance(matchStat),
    [matchStat]
  );

  // Toss-up Decider state (2-way or 3-way order shuffle)
  const [tossMode, setTossMode] = useState("2way"); // "2way" | "3way"
  const [tossSlot, setTossSlot] = useState(3);
  const [tossAName, setTossAName] = useState(() => rankedPlayers[0]?.p || "");
  const [tossBName, setTossBName] = useState(() => rankedPlayers[1]?.p || "");
  const [tossCName, setTossCName] = useState(() => rankedPlayers[2]?.p || "");

  const effectiveTossA =
    rankedPlayers.find((x) => x.p === tossAName) || rankedPlayers[0] || null;
  const effectiveTossB =
    rankedPlayers.find((x) => x.p === tossBName && x.p !== effectiveTossA?.p) ||
    rankedPlayers.find((x) => x.p !== effectiveTossA?.p) ||
    null;
  const effectiveTossC =
    rankedPlayers.find(
      (x) =>
        x.p === tossCName &&
        x.p !== effectiveTossA?.p &&
        x.p !== effectiveTossB?.p
    ) ||
    rankedPlayers.find(
      (x) => x.p !== effectiveTossA?.p && x.p !== effectiveTossB?.p
    ) ||
    null;

  const visiblePlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rankedPlayers.filter((pl) => {
      if (teamFilter !== "ALL" && pl.c !== teamFilter) return false;
      if (q && !pl.p.toLowerCase().includes(q)) return false;
      return true;
    });
    const dir = sortDir === "asc" ? -1 : 1;
    if (sortBy === "brownlow") {
      if (sortDir === "desc") return list;
      return [...list].sort((a, b) => (a.sortScore || 0) - (b.sortScore || 0));
    }
    if (sortBy === "gl") {
      return [...list].sort(
        (a, b) =>
          ((b.gl || 0) - (a.gl || 0)) * dir ||
          ((b.bh || 0) - (a.bh || 0)) * dir ||
          (b.sortScore || 0) - (a.sortScore || 0)
      );
    }
    return [...list].sort(
      (a, b) =>
        ((Number(b[sortBy]) || 0) - (Number(a[sortBy]) || 0)) * dir ||
        (b.sortScore || 0) - (a.sortScore || 0)
    );
  }, [rankedPlayers, teamFilter, sortBy, sortDir, search]);

  const tossVerdict = useMemo(() => {
    if (!effectiveTossA || !effectiveTossB || !matchStat) return null;
    return evaluateTossUp({
      playerA: effectiveTossA,
      playerB: effectiveTossB,
      slot: tossSlot,
      matchStat,
      currentLastR: match?.r || 0,
    });
  }, [effectiveTossA, effectiveTossB, tossSlot, matchStat, match?.r]);

  const threeWayVerdict = useMemo(() => {
    if (
      tossMode !== "3way" ||
      !effectiveTossA ||
      !effectiveTossB ||
      !effectiveTossC ||
      !matchStat
    ) {
      return null;
    }
    return evaluateThreeWayRank({
      playerA: effectiveTossA,
      playerB: effectiveTossB,
      playerC: effectiveTossC,
      matchStat,
      currentLastR: match?.r || 0,
    });
  }, [
    tossMode,
    effectiveTossA,
    effectiveTossB,
    effectiveTossC,
    matchStat,
    match?.r,
  ]);

  const matchId = match?.id || "";
  const matchRound = match?.r || 0;
  const voteNote = currentVoteEntry?.note || "";
  const canVote = Boolean(match && currentSeat && onSaveVote);
  const hasAll3 = Boolean(draft.v3 && draft.v2 && draft.v1);
  const isAlreadySaved =
    Boolean(currentVoteEntry?.ok) &&
    currentVoteEntry.v3 === draft.v3 &&
    currentVoteEntry.v2 === draft.v2 &&
    currentVoteEntry.v1 === draft.v1;

  const assignSlot = useCallback(
    (slotNum, playerName) => {
      if (!canVote) return;
      hapticTap(10);
      setModelDrafted(false);
      const key = slotNum === 3 ? "v3" : slotNum === 2 ? "v2" : "v1";
      setDraft((prev) => {
        if (prev[key] === playerName) {
          return { ...prev, [key]: "" };
        }
        const next = { ...prev };
        if (next.v3 === playerName) next.v3 = "";
        if (next.v2 === playerName) next.v2 = "";
        if (next.v1 === playerName) next.v1 = "";
        next[key] = playerName;
        return next;
      });
    },
    [canVote]
  );

  const handleDraftModel = useCallback(() => {
    if (!canVote || rankedPlayers.length < 3) return;
    const sug = suggestTop3ForMatch(matchStat, matchRound);
    const v3 = sug?.v3 || rankedPlayers[0]?.p || "";
    const v2 = sug?.v2 || rankedPlayers[1]?.p || "";
    const v1 = sug?.v1 || rankedPlayers[2]?.p || "";
    if (!v3 || !v2 || !v1) return;
    hapticTap([8, 16, 10]);
    setDraft({ v3, v2, v1 });
    setModelDrafted(true);
  }, [canVote, rankedPlayers, matchStat, matchRound]);

  const assignPair = (firstSlot, firstName, secondName) => {
    if (!canVote) return;
    hapticTap([10, 20, 12]);
    setModelDrafted(false);
    const k1 = firstSlot === 3 ? "v3" : "v2";
    const k2 = firstSlot === 3 ? "v2" : "v1";
    setDraft((prev) => {
      const next = { ...prev };
      ["v3", "v2", "v1"].forEach((k) => {
        if (next[k] === firstName || next[k] === secondName) next[k] = "";
      });
      next[k1] = firstName;
      next[k2] = secondName;
      return next;
    });
  };

  const toggleTossCandidate = (playerName) => {
    hapticTap(8);
    if (tossAName === playerName) {
      setTossAName(tossBName);
      setTossBName("");
      return;
    }
    if (tossBName === playerName) {
      setTossBName("");
      return;
    }
    if (!tossAName) {
      setTossAName(playerName);
    } else if (!tossBName) {
      setTossBName(playerName);
    } else {
      setTossAName(tossBName);
      setTossBName(playerName);
    }
  };

  const handleConfirmVotes = useCallback(async () => {
    if (!canVote || !hasAll3 || !matchId) return;
    setSaving(true);
    try {
      hapticTap([12, 24, 14]);
      setModelDrafted(false);
      await onSaveVote(
        currentSeat,
        matchId,
        {
          v3: draft.v3,
          v2: draft.v2,
          v1: draft.v1,
          ok: true,
          note: voteNote,
        },
        `${matchId} 3-2-1 votes confirmed`
      );
    } finally {
      setSaving(false);
    }
  }, [canVote, hasAll3, onSaveVote, currentSeat, matchId, draft, voteNote]);

  // #20 Desktop keyboard shortcuts: 3/2/1 on hovered player, D to draft model 3-2-1, Cmd/Ctrl+Enter to confirm
  useEffect(() => {
    if (!canVote) return undefined;
    const onKeyDown = (e) => {
      const tag = e.target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && hasAll3 && !saving) {
        e.preventDefault();
        handleConfirmVotes();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "d" && rankedPlayers.length >= 3) {
        e.preventDefault();
        handleDraftModel();
        return;
      }
      if (activeView === "box" && hoveredPlayer) {
        if (e.key === "3") {
          e.preventDefault();
          assignSlot(3, hoveredPlayer);
        } else if (e.key === "2") {
          e.preventDefault();
          assignSlot(2, hoveredPlayer);
        } else if (e.key === "1") {
          e.preventDefault();
          assignSlot(1, hoveredPlayer);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    canVote,
    hasAll3,
    saving,
    activeView,
    hoveredPlayer,
    rankedPlayers.length,
    assignSlot,
    handleDraftModel,
    handleConfirmVotes,
  ]);

  if (!match) return null;

  const hClub = match.h;
  const aClub = match.a;
  const hPts = Number(matchStat?.home_pts) || 0;
  const aPts = Number(matchStat?.away_pts) || 0;
  const winnerClub = hPts > aPts ? hClub : aPts > hPts ? aClub : null;
  const margin = Math.abs(hPts - aPts);
  const heroColor = clubColor(winnerClub || hClub);

  const seatLabel = currentSeat === CONFIG.AFL ? "AFL.com.au" : currentSeat;

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="mod mod-wide mod-mob-sheet mod-with-hero ms-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${clubName(hClub)} vs ${clubName(aClub)} match stats`}
      >
        {/* Match Scoreboard Hero Banner */}
        <div
          className="pm-hero-banner"
          style={{
            background: `linear-gradient(135deg, ${heroColor} 0%, #0f172a 100%)`,
          }}
        >
          <div className="sheet-handle mob-only-handle" aria-hidden="true" />
          <div className="ms-hero-top">
            <div className="pm-hero-tags">
              <span className="pm-hero-pill">Round {match.r}</span>
              <span className="pm-hero-club">
                {matchStat?.venue || match.v || "AFL Venue"}
              </span>
              {(() => {
                const vc = getVenueContext(match);
                return (
                  <span
                    className="pm-hero-pill"
                    style={{
                      background:
                        vc.kind === "home"
                          ? "rgba(74, 222, 128, 0.24)"
                          : vc.kind === "gather"
                          ? "rgba(41, 182, 255, 0.24)"
                          : "rgba(255, 255, 255, 0.14)",
                    }}
                    title={vc.detail}
                  >
                    {vc.badge}
                  </span>
                );
              })()}
              {matchStat?.is_preview && (
                <span className="pm-hero-pill" style={{ background: "rgba(245,158,11,0.32)" }}>
                  2026 Preview Box Score
                </span>
              )}
            </div>
            <div className="pm-hero-btns">
              {onSyncMatch && (
                <button
                  type="button"
                  className="btn btn-sm pm-hero-btn"
                  disabled={syncing}
                  onClick={() => onSyncMatch(match)}
                  title="Refresh match box score"
                >
                  {syncing ? "Syncing..." : "↻ Refresh"}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm pm-hero-close"
                onClick={onClose}
                aria-label="Close"
              >
                &times;
              </button>
            </div>
          </div>

          <div className="ms-scoreboard">
            <div className={`ms-sb-team ${winnerClub === hClub ? "is-win" : ""}`}>
              <ClubBadge code={hClub} size="lg" showCode={false} />
              <div>
                <div className="ms-sb-club">{clubName(hClub)}</div>
                <div className="ms-sb-score">
                  {matchStat?.home_score || "—"}
                </div>
              </div>
            </div>

            <div className="ms-sb-mid">
              {matchStat ? (
                winnerClub ? (
                  <>
                    <span className="ms-sb-margin">
                      {winnerClub} by {margin}
                    </span>
                    <span className="ms-sb-final">FINAL</span>
                  </>
                ) : (
                  <span className="ms-sb-margin">DRAW</span>
                )
              ) : (
                <span className="ms-sb-final">NO STATS</span>
              )}
            </div>

            <div className={`ms-sb-team ms-sb-away ${winnerClub === aClub ? "is-win" : ""}`}>
              <div style={{ textAlign: "right" }}>
                <div className="ms-sb-club">{clubName(aClub)}</div>
                <div className="ms-sb-score">
                  {matchStat?.away_score || "—"}
                </div>
              </div>
              <ClubBadge code={aClub} size="lg" showCode={false} />
            </div>
          </div>
        </div>

        <div className="mod-hero-body">
          {/* Sticky 3-2-1 Vote Tray */}
          {canVote && (
            <div className="ms-vote-tray">
              <div className="ms-vote-slots">
                {[
                  { pts: 3, key: "v3", cls: "rv-3", swapNext: "v2", swapLbl: "3⇄2" },
                  { pts: 2, key: "v2", cls: "rv-2", swapNext: "v1", swapLbl: "2⇄1" },
                  { pts: 1, key: "v1", cls: "rv-1", swapNext: null, swapLbl: "" },
                ].map((sl) => {
                  const chosen = draft[sl.key];
                  return (
                    <div key={sl.key} className="ms-slot-group">
                      <div
                        className={`ms-slot-pill ${sl.cls} ${chosen ? "has-val" : ""}`}
                      >
                        <span className={`rv-pts ${sl.cls}`}>{sl.pts}</span>
                        <span className="ms-slot-name">
                          {chosen ? shortPlayerName(chosen) : `Pick ${sl.pts}v`}
                        </span>
                        {chosen && (
                          <button
                            type="button"
                            className="ms-slot-x"
                            onClick={() => assignSlot(sl.pts, chosen)}
                            aria-label={`Clear ${sl.pts} vote`}
                          >
                            &times;
                          </button>
                        )}
                      </div>
                      {sl.swapNext && (
                        <button
                          type="button"
                          className="ms-swap-btn"
                          disabled={!draft[sl.key] && !draft[sl.swapNext]}
                          title={`Swap ${sl.swapLbl}`}
                          aria-label={`Swap ${sl.swapLbl}`}
                          onClick={() => {
                            hapticTap(8);
                            setModelDrafted(false);
                            setDraft((prev) => ({
                              ...prev,
                              [sl.key]: prev[sl.swapNext],
                              [sl.swapNext]: prev[sl.key],
                            }));
                          }}
                        >
                          &#8644;
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="bar-group">
                {rankedPlayers.length >= 3 && (
                  <button
                    type="button"
                    className={`btn btn-sm ${modelDrafted ? "btn-ok" : ""}`}
                    onClick={handleDraftModel}
                    title="Auto-draft 3-2-1 from 0–100 Brownlow Match Ratings (shortcut: D)"
                  >
                    &#9889; Draft Model 3-2-1
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-sm ${isAlreadySaved ? "btn-ok" : "btn-p"}`}
                  disabled={!hasAll3 || saving}
                  onClick={handleConfirmVotes}
                >
                  {saving
                    ? "Saving..."
                    : isAlreadySaved
                    ? `✓ ${seatLabel} Confirmed`
                    : `Confirm ${seatLabel} 3-2-1`}
                </button>
              </div>
              {modelDrafted && (
                <div className="ms-draft-note">
                  Drafted from 0–100 BL ratings &amp; win bias — tweak any slot or hit Confirm (⌘/Ctrl+Enter).
                </div>
              )}
              {(() => {
                const sanityWarnings = getVoteSanityWarnings(
                  draft,
                  matchStat,
                  ineligible,
                  injuries
                );
                if (!sanityWarnings.length) return null;
                return (
                  <div className="sanity-warn-box" role="status" style={{ width: "100%", marginTop: 4 }}>
                    <div className="sanity-warn-title">
                      &#9888; Sanity Check ({sanityWarnings.length})
                    </div>
                    {sanityWarnings.map((w) => (
                      <div
                        key={w.key}
                        className={`sanity-warn-item ${w.tone === "danger" ? "is-danger" : ""}`}
                      >
                        {w.text}
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {/* On-demand box score loading shimmer */}
          {loadingDetail && rankedPlayers.length === 0 ? (
            <div className="skel-wrap" style={{ padding: "12px 4px" }} aria-busy="true">
              <div className="skel-bar" style={{ height: 32 }} />
              <div className="skel-line" style={{ height: 18, width: "86%" }} />
              <div className="skel-line" style={{ height: 18, width: "92%" }} />
              <div className="skel-line" style={{ height: 18, width: "78%" }} />
              <div className="skel-line" style={{ height: 18, width: "88%" }} />
            </div>
          ) : !matchStat || rankedPlayers.length === 0 ? (
            <div className="pm-section" style={{ textAlign: "center", padding: 24 }}>
              <h4 style={{ marginBottom: 6 }}>No box score synced for this match yet</h4>
              <p className="sub" style={{ marginBottom: 14 }}>
                Sync completed 2027 AFL match stats (or load real 2026 preview
                box scores) to view Disposals, Kicks, Handballs, Tackles, Goals
                &amp; unlock the 2-Player Toss-Up Decider.
              </p>
              {onSyncMatch && (
                <div className="empty-actions">
                  <button
                    type="button"
                    className="btn btn-p"
                    disabled={syncing}
                    onClick={() => onSyncMatch(match, "2027")}
                  >
                    {syncing ? "Syncing..." : "↻ Sync 2027 Stats"}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={syncing}
                    onClick={() => onSyncMatch(match, "preview2026")}
                  >
                    Load 2026 Preview Stats
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* #4 Match Team BL Dominance & #1 vs #2 Separation Strip */}
              {dominance && (
                <div className="ms-dom-card">
                  <div className="ms-dom-top">
                    <div className="ms-dom-side">
                      <ClubBadge code={hClub} showCode={false} />
                      <span className={`bl-score-pill tier-${dominance.home.tier}`}>
                        {dominance.home.agg}
                      </span>
                      <span className="ms-dom-meta">
                        Top-5: <strong>{dominance.home.top5}</strong>
                      </span>
                    </div>

                    <div className="ms-dom-mid">
                      <span className={`pill p-${dominance.sepTone}`} style={{ fontSize: 10.5 }}>
                        {dominance.sepLabel} (+{dominance.gap12} BL)
                      </span>
                      {dominance.top1 && dominance.top2 && (
                        <span className="sub" style={{ fontSize: 10.5 }}>
                          #1 {shortPlayerName(dominance.top1.p)} ({dominance.top1.bl.rating}) vs #2{" "}
                          {shortPlayerName(dominance.top2.p)} ({dominance.top2.bl.rating})
                        </span>
                      )}
                    </div>

                    <div className="ms-dom-side ms-dom-side-r">
                      <span className="ms-dom-meta">
                        Top-5: <strong>{dominance.away.top5}</strong>
                      </span>
                      <span className={`bl-score-pill tier-${dominance.away.tier}`}>
                        {dominance.away.agg}
                      </span>
                      <ClubBadge code={aClub} showCode={false} />
                    </div>
                  </div>
                  <div className="ms-dom-bar" aria-hidden="true">
                    <div
                      className="ms-dom-fill-h"
                      style={{
                        width: `${Math.round(
                          (dominance.home.agg /
                            Math.max(1, dominance.home.agg + dominance.away.agg)) *
                            100
                        )}%`,
                        background: clubColor(hClub),
                      }}
                    />
                    <div
                      className="ms-dom-fill-a"
                      style={{
                        width: `${
                          100 -
                          Math.round(
                            (dominance.home.agg /
                              Math.max(1, dominance.home.agg + dominance.away.agg)) *
                              100
                          )
                        }%`,
                        background: clubColor(aClub),
                      }}
                    />
                  </div>
                </div>
              )}

              {/* Sub-tab Switcher: Box Score vs Toss-Up Decider */}
              <div className="seg pm-view-seg" aria-label="Match stats view">
                <button
                  type="button"
                  className={activeView === "box" ? "active" : ""}
                  onClick={() => setActiveView("box")}
                >
                  Box Score &amp; Quick Vote ({rankedPlayers.length})
                </button>
                <button
                  type="button"
                  className={activeView === "tossup" ? "active" : ""}
                  onClick={() => setActiveView("tossup")}
                >
                  &#9878; Toss-Up Decider
                  {tossAName && tossBName ? " (2)" : ""}
                </button>
              </div>

              {/* ============================================================
                  VIEW 1: INTERACTIVE BOX SCORE + INLINE 3-2-1 VOTING
                  ============================================================ */}
              {activeView === "box" && (
                <>
                  {tossAName && tossBName && (
                    <button
                      type="button"
                      className="ph-quick-strip"
                      onClick={() => setActiveView("tossup")}
                    >
                      <div className="ph-quick-pills">
                        <span className="pill p-info">
                          &#9878; Toss-Up Queued:{" "}
                          <strong>{shortPlayerName(tossAName)}</strong> vs{" "}
                          <strong>{shortPlayerName(tossBName)}</strong>
                        </span>
                      </div>
                      <span className="ph-quick-link">
                        Get Recommendation &rarr;
                      </span>
                    </button>
                  )}

                  <div className="ms-controls">
                    <div className="seg" style={{ margin: 0 }}>
                      <button
                        type="button"
                        className={teamFilter === "ALL" ? "active" : ""}
                        onClick={() => setTeamFilter("ALL")}
                      >
                        Both
                      </button>
                      <button
                        type="button"
                        className={teamFilter === hClub ? "active" : ""}
                        onClick={() => setTeamFilter(hClub)}
                      >
                        {hClub}
                      </button>
                      <button
                        type="button"
                        className={teamFilter === aClub ? "active" : ""}
                        onClick={() => setTeamFilter(aClub)}
                      >
                        {aClub}
                      </button>
                    </div>

                    <div className="bar-group">
                      <button
                        type="button"
                        className={`btn btn-sm ms-sort-reset-btn ${
                          sortBy === "brownlow" ? "btn-p" : ""
                        }`}
                        onClick={() => handleColumnSort("brownlow")}
                        title="Sort by overall Brownlow Score (tap again to flip order)"
                      >
                        <span>&#9733; Brownlow</span>
                        {sortBy === "brownlow" && (
                          <span aria-hidden="true">
                            {sortDir === "desc" ? "▼" : "▲"}
                          </span>
                        )}
                      </button>
                      <input
                        type="search"
                        className="inp"
                        style={{ width: 125, fontSize: 12 }}
                        placeholder="Find player..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        aria-label="Search players in match"
                      />
                    </div>
                  </div>

                  <div className="ms-table-wrap">
                    <table className="tbl ms-tbl">
                      <thead>
                        <tr>
                          <th>Player</th>
                          {[
                            {
                              key: "brownlow",
                              label: "BL",
                              title: "Sort by Brownlow Match Rating (0–100)",
                            },
                            { key: "di", label: "D", title: "Sort by Disposals" },
                            { key: "ki", label: "K", title: "Sort by Kicks" },
                            { key: "hb", label: "H", title: "Sort by Handballs" },
                            { key: "tk", label: "T", title: "Sort by Tackles" },
                            {
                              key: "gl",
                              label: "G.B",
                              title: "Sort by Goals & Behinds",
                            },
                            {
                              key: "cl",
                              label: "CL",
                              title: "Sort by Clearances",
                              cls: "proj-hide-xs",
                            },
                            {
                              key: "mk",
                              label: "M",
                              title: "Sort by Marks",
                              cls: "proj-hide-xs",
                            },
                          ].map((col) => {
                            const isActive = sortBy === col.key;
                            return (
                              <th
                                key={col.key}
                                className={`ms-stat-col ms-th-sort ${col.cls || ""} ${
                                  isActive ? "is-sort-active" : ""
                                }`.trim()}
                                aria-sort={
                                  isActive
                                    ? sortDir === "desc"
                                      ? "descending"
                                      : "ascending"
                                    : "none"
                                }
                              >
                                <button
                                  type="button"
                                  className="ms-th-btn"
                                  onClick={() => handleColumnSort(col.key)}
                                  title={`${col.title} (${
                                    isActive && sortDir === "desc"
                                      ? "click for lowest first"
                                      : "click for highest first"
                                  })`}
                                  aria-label={col.title}
                                >
                                  <span className="ms-th-lbl">{col.label}</span>
                                  <span
                                    className="ms-th-arrow"
                                    aria-hidden="true"
                                  >
                                    {isActive
                                      ? sortDir === "desc"
                                        ? "▼"
                                        : "▲"
                                      : "▾"}
                                  </span>
                                </button>
                              </th>
                            );
                          })}
                          <th className="r">Vote / &#9878;</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visiblePlayers.map((pl) => {
                          const isV3 = draft.v3 === pl.p;
                          const isV2 = draft.v2 === pl.p;
                          const isV1 = draft.v1 === pl.p;
                          const isToss =
                            tossAName === pl.p || tossBName === pl.p;
                          const isInelig = Boolean(ineligible?.[pl.p]);
                          return (
                            <tr
                              key={`${pl.c}-${pl.p}`}
                              onMouseEnter={() => setHoveredPlayer(pl.p)}
                              onMouseLeave={() =>
                                setHoveredPlayer((cur) =>
                                  cur === pl.p ? null : cur
                                )
                              }
                              className={
                                isV3
                                  ? "row-medal-1"
                                  : isV2
                                  ? "row-medal-2"
                                  : isV1
                                  ? "row-medal-3"
                                  : ""
                              }
                            >
                              <td>
                                <div className="player-cell">
                                  <ClubBadge code={pl.c} />
                                  <button
                                    type="button"
                                    className="ms-player-link"
                                    onClick={() => onOpenPlayer?.(pl.p)}
                                    title={`Inspect ${pl.p} profile`}
                                  >
                                    <span className="name-full">{pl.p}</span>
                                    <span className="name-short">
                                      {shortPlayerName(pl.p)}
                                    </span>
                                  </button>
                                  {isInelig && (
                                    <span className="inelig-dot" title="Ineligible">
                                      !
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td
                                className={`ms-stat-col ${
                                  sortBy === "brownlow" ? "ms-col-active" : ""
                                }`.trim()}
                              >
                                <span
                                  className={`bl-score-pill tier-${pl.ratingTier || "quiet"}`}
                                  title={`Brownlow Match Rating: ${pl.brownlowRating}/100 · ${pl.ratingBreakdown}`}
                                >
                                  {pl.brownlowRating}
                                </span>
                              </td>
                              <td
                                className={`ms-stat-col ${
                                  sortBy === "di" ? "ms-col-active" : ""
                                }`.trim()}
                              >
                                <strong>{pl.di}</strong>
                              </td>
                              <td
                                className={`ms-stat-col ${
                                  sortBy === "ki" ? "ms-col-active" : ""
                                }`.trim()}
                                style={{ color: "var(--mut)" }}
                              >
                                {pl.ki}
                              </td>
                              <td
                                className={`ms-stat-col ${
                                  sortBy === "hb" ? "ms-col-active" : ""
                                }`.trim()}
                                style={{ color: "var(--mut)" }}
                              >
                                {pl.hb}
                              </td>
                              <td
                                className={`ms-stat-col ${
                                  sortBy === "tk" ? "ms-col-active" : ""
                                }`.trim()}
                              >
                                {pl.tk}
                              </td>
                              <td
                                className={`ms-stat-col ${
                                  sortBy === "gl" ? "ms-col-active" : ""
                                }`.trim()}
                              >
                                {pl.gl > 0 || pl.bh > 0 ? (
                                  <strong
                                    style={{
                                      color:
                                        pl.gl >= 3 ? "var(--ok)" : "inherit",
                                    }}
                                  >
                                    {pl.gl}.{pl.bh}
                                  </strong>
                                ) : (
                                  <span style={{ color: "var(--bd)" }}>–</span>
                                )}
                              </td>
                              <td
                                className={`ms-stat-col proj-hide-xs ${
                                  sortBy === "cl" ? "ms-col-active" : ""
                                }`.trim()}
                                style={{ color: "var(--mut)" }}
                              >
                                {pl.cl || "–"}
                              </td>
                              <td
                                className={`ms-stat-col proj-hide-xs ${
                                  sortBy === "mk" ? "ms-col-active" : ""
                                }`.trim()}
                                style={{ color: "var(--mut)" }}
                              >
                                {pl.mk || "–"}
                              </td>
                              <td className="r">
                                <div className="ms-row-actions">
                                  {canVote && (
                                    <>
                                      <button
                                        type="button"
                                        className={`ms-vbtn ${
                                          isV3 ? "is-v3" : ""
                                        }`}
                                        onClick={() => assignSlot(3, pl.p)}
                                        title={`Give 3 votes to ${pl.p}`}
                                      >
                                        3
                                      </button>
                                      <button
                                        type="button"
                                        className={`ms-vbtn ${
                                          isV2 ? "is-v2" : ""
                                        }`}
                                        onClick={() => assignSlot(2, pl.p)}
                                        title={`Give 2 votes to ${pl.p}`}
                                      >
                                        2
                                      </button>
                                      <button
                                        type="button"
                                        className={`ms-vbtn ${
                                          isV1 ? "is-v1" : ""
                                        }`}
                                        onClick={() => assignSlot(1, pl.p)}
                                        title={`Give 1 vote to ${pl.p}`}
                                      >
                                        1
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    className={`ms-tbtn ${
                                      isToss ? "is-on" : ""
                                    }`}
                                    onClick={() => toggleTossCandidate(pl.p)}
                                    title="Add to 2-Player Toss-Up Decider"
                                    aria-label={`Add ${pl.p} to Toss-Up Decider`}
                                  >
                                    &#9878;
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="ms-rating-foot">
                    <span>
                      <strong>BL (0–100)</strong>: Match rating factoring stats,
                      low-scoring goal weight, clutch margin, team goal share
                      &amp; winning side.
                    </span>
                    <span className="ms-rating-scale" aria-hidden="true">
                      <span className="bl-score-pill tier-elite">85+</span>
                      <span>Elite</span>
                      <span className="bl-score-pill tier-strong">74+</span>
                      <span>Strong</span>
                      <span className="bl-score-pill tier-solid">58+</span>
                      <span>Solid</span>
                    </span>
                  </div>
                </>
              )}

              {/* ============================================================
                  VIEW 2: TOSS-UP DECIDER (2-WAY & 3-WAY ORDER SHUFFLE)
                  ============================================================ */}
              {activeView === "tossup" && (
                <div className="ms-toss-wrap">
                  <div className="ms-toss-head">
                    <div className="ms-toss-slot-row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                      <div className="seg" style={{ margin: 0 }}>
                        <button
                          type="button"
                          className={tossMode === "2way" ? "active" : ""}
                          onClick={() => {
                            hapticTap(8);
                            setTossMode("2way");
                          }}
                        >
                          &#9878; 2-Way Toss-Up
                        </button>
                        <button
                          type="button"
                          className={tossMode === "3way" ? "active" : ""}
                          onClick={() => {
                            hapticTap(8);
                            setTossMode("3way");
                          }}
                        >
                          &#128256; 3-Way Order Shuffle
                        </button>
                      </div>

                      {tossMode === "2way" ? (
                        <div className="ms-toss-slot-row" style={{ margin: 0 }}>
                          <span className="sub" style={{ fontSize: 12, fontWeight: 700 }}>
                            For:
                          </span>
                          <div className="seg" style={{ margin: 0 }}>
                            {[3, 2, 1].map((s) => (
                              <button
                                key={s}
                                type="button"
                                className={tossSlot === s ? "active" : ""}
                                onClick={() => {
                                  hapticTap(8);
                                  setTossSlot(s);
                                }}
                              >
                                {s} {s === 1 ? "Vote" : "Votes"}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : (
                        hasAll3 && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              hapticTap(8);
                              setTossAName(draft.v3);
                              setTossBName(draft.v2);
                              setTossCName(draft.v1);
                            }}
                            title="Load your 3 drafted players into the Order Shuffle"
                          >
                            Load My Draft 3
                          </button>
                        )
                      )}
                    </div>

                    {tossMode === "2way" ? (
                      <div className="cmp-pick-bar" style={{ marginBottom: 0 }}>
                        <div className="cmp-pick-side">
                          <label htmlFor="tossPickA">Player A</label>
                          <select
                            id="tossPickA"
                            className="sel"
                            value={effectiveTossA?.p || ""}
                            onChange={(e) => setTossAName(e.target.value)}
                          >
                            {rankedPlayers.map((pl) => (
                              <option key={`a-${pl.c}-${pl.p}`} value={pl.p}>
                                {pl.p} ({pl.c}) · BL {pl.brownlowRating} · {pl.di}D {pl.gl}.{pl.bh}
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          className="btn btn-sm cmp-swap-btn"
                          onClick={() => {
                            if (!effectiveTossA || !effectiveTossB) return;
                            setTossAName(effectiveTossB.p);
                            setTossBName(effectiveTossA.p);
                          }}
                          title="Swap Player A and Player B"
                        >
                          &#8644;
                        </button>

                        <div className="cmp-pick-side">
                          <label htmlFor="tossPickB">Player B</label>
                          <select
                            id="tossPickB"
                            className="sel"
                            value={effectiveTossB?.p || ""}
                            onChange={(e) => setTossBName(e.target.value)}
                          >
                            {rankedPlayers.map((pl) => (
                              <option key={`b-${pl.c}-${pl.p}`} value={pl.p}>
                                {pl.p} ({pl.c}) · BL {pl.brownlowRating} · {pl.di}D {pl.gl}.{pl.bh}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ) : (
                      <div className="ms-three-pick-bar">
                        {[
                          { id: "toss3A", lbl: "Player 1", val: effectiveTossA?.p || "", set: setTossAName },
                          { id: "toss3B", lbl: "Player 2", val: effectiveTossB?.p || "", set: setTossBName },
                          { id: "toss3C", lbl: "Player 3", val: effectiveTossC?.p || "", set: setTossCName },
                        ].map((sel) => (
                          <div key={sel.id} className="cmp-pick-side">
                            <label htmlFor={sel.id}>{sel.lbl}</label>
                            <select
                              id={sel.id}
                              className="sel"
                              value={sel.val}
                              onChange={(e) => sel.set(e.target.value)}
                            >
                              {rankedPlayers.map((pl) => (
                                <option key={`${sel.id}-${pl.c}-${pl.p}`} value={pl.p}>
                                  {pl.p} ({pl.c}) · BL {pl.brownlowRating} · {pl.di}D {pl.gl}.{pl.bh}
                                </option>
                              ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {tossMode === "3way" && threeWayVerdict && (
                    <div className="ms-verdict-card">
                      <div className="ms-verdict-top">
                        <div>
                          <div className="kpi-lbl">
                            Recommended 3-2-1 Order Shuffle
                          </div>
                          <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
                            Ranked by match box score + umpire DNA + team win impact
                          </div>
                        </div>
                        {canVote && (
                          <button
                            type="button"
                            className="btn btn-sm btn-p"
                            onClick={() => {
                              hapticTap([10, 20, 12]);
                              setDraft({
                                v3: threeWayVerdict.order[0].player.p,
                                v2: threeWayVerdict.order[1].player.p,
                                v1: threeWayVerdict.order[2].player.p,
                              });
                            }}
                          >
                            &#9889; Apply 3-2-1 Order
                          </button>
                        )}
                      </div>

                      <div className="ms-3way-list">
                        {threeWayVerdict.order.map((item) => {
                          const pl = item.player;
                          const badgeCls =
                            item.pts === 3
                              ? "vl-3"
                              : item.pts === 2
                              ? "vl-2"
                              : "vl-1";
                          return (
                            <div key={pl.p} className="ms-3way-row">
                              <span className={`vl ${badgeCls}`} style={{ minWidth: 56, textAlign: "center" }}>
                                {item.pts} {item.pts === 1 ? "Vote" : "Votes"}
                              </span>
                              <div className="ms-3way-who">
                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                  <ClubBadge code={pl.c} />
                                  <strong>{pl.p}</strong>
                                  <span className="pill p-info" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                                    Score {item.matchScore}
                                  </span>
                                </div>
                                <div className="sub" style={{ fontSize: 11.5, marginTop: 2 }}>
                                  {pl.di}D ({pl.ki}K, {pl.hb}H) &middot; {pl.tk}T &middot; {pl.gl}.{pl.bh}
                                  {pl.cl ? ` · ${pl.cl} CL` : ""}
                                </div>
                                {item.note && (
                                  <div className="sub" style={{ fontSize: 11, marginTop: 2 }}>
                                    {item.note}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      <div className="ms-3way-margins">
                        {threeWayVerdict.v3VsV2 && (
                          <div className="ms-3way-margin-item">
                            <span className="kpi-lbl">3v vs 2v Edge</span>
                            <strong>
                              {shortPlayerName(threeWayVerdict.order[0].player.p)} ({threeWayVerdict.v3VsV2.winnerProb}%)
                            </strong>
                            <span className="sub" style={{ fontSize: 11 }}>
                              {threeWayVerdict.v3VsV2.verdictLabel}
                            </span>
                          </div>
                        )}
                        {threeWayVerdict.v2VsV1 && (
                          <div className="ms-3way-margin-item">
                            <span className="kpi-lbl">2v vs 1v Edge</span>
                            <strong>
                              {shortPlayerName(threeWayVerdict.order[1].player.p)} ({threeWayVerdict.v2VsV1.winnerProb}%)
                            </strong>
                            <span className="sub" style={{ fontSize: 11 }}>
                              {threeWayVerdict.v2VsV1.verdictLabel}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {tossMode === "2way" && tossVerdict && effectiveTossA && effectiveTossB && (
                    <>
                      {/* System Recommendation Verdict Card */}
                      <div className="ms-verdict-card">
                        <div className="ms-verdict-top">
                          <div>
                            <div className="kpi-lbl">
                              System Recommendation for {tossSlot}{" "}
                              {tossSlot === 1 ? "Vote" : "Votes"}
                            </div>
                            <div className="ms-verdict-winner">
                              <ClubBadge code={tossVerdict.recommended.c} />
                              <strong>{tossVerdict.recommended.p}</strong>
                              <span
                                className={`pill ${
                                  tossVerdict.verdictTone === "ok"
                                    ? "p-ok"
                                    : tossVerdict.verdictTone === "warn"
                                    ? "p-warn"
                                    : "p-info"
                                }`}
                                style={{ fontSize: 11 }}
                              >
                                {tossVerdict.winnerProb}% &middot;{" "}
                                {tossVerdict.verdictLabel}
                              </span>
                            </div>
                          </div>

                          {canVote && (
                            <div className="bar-group">
                              <button
                                type="button"
                                className="btn btn-sm btn-p"
                                onClick={() =>
                                  assignSlot(
                                    tossSlot,
                                    tossVerdict.recommended.p
                                  )
                                }
                              >
                                Assign {shortPlayerName(tossVerdict.recommended.p)}{" "}
                                &rarr; {tossSlot}v
                              </button>
                              {tossSlot >= 2 && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() =>
                                    assignPair(
                                      tossSlot,
                                      tossVerdict.recommended.p,
                                      tossVerdict.runnerUp.p
                                    )
                                  }
                                >
                                  Set {tossSlot}v &amp; {tossSlot - 1}v
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Edge Gauge Bar */}
                        <div className="ms-edge-gauge">
                          <div className="ms-edge-labels">
                            <span>
                              <strong>{shortPlayerName(effectiveTossA.p)}</strong>{" "}
                              ({tossVerdict.probA}%)
                            </span>
                            <span>
                              ({tossVerdict.probB}%){" "}
                              <strong>{shortPlayerName(effectiveTossB.p)}</strong>
                            </span>
                          </div>
                          <div className="ph-split-bar" style={{ height: 14 }}>
                            <div
                              className="ph-split-left"
                              style={{
                                width: `${tossVerdict.probA}%`,
                                background: clubColor(effectiveTossA.c),
                              }}
                            />
                            <div
                              className="ph-split-right"
                              style={{
                                width: `${tossVerdict.probB}%`,
                                background: clubColor(effectiveTossB.c),
                                opacity: 0.85,
                              }}
                            />
                          </div>
                        </div>

                        {/* Plain-English Reasons */}
                        <ul className="ms-reason-list">
                          {tossVerdict.reasons.map((r, i) => (
                            <li key={i}>
                              <span
                                className={`ms-r-dot ${
                                  r.supportsWinner ? "is-pro" : "is-con"
                                }`}
                              />
                              <span>
                                <strong>{r.title}:</strong> {r.text}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Head-to-Head Box Score Comparison */}
                      <div className="pm-section" style={{ marginBottom: 0 }}>
                        <div className="pm-sec-head">
                          <strong>Match Box Score Head-to-Head</strong>
                          <span className="sub" style={{ fontSize: 11 }}>
                            BL Rating:{" "}
                            <strong>{effectiveTossA.brownlowRating}</strong> vs{" "}
                            <strong>{effectiveTossB.brownlowRating}</strong> / 100
                          </span>
                        </div>
                        <div className="ms-h2h-grid">
                          {[
                            {
                              lbl: "Brownlow Score",
                              a: `${effectiveTossA.brownlowRating} / 100`,
                              b: `${effectiveTossB.brownlowRating} / 100`,
                              numA: effectiveTossA.brownlowRatingExact,
                              numB: effectiveTossB.brownlowRatingExact,
                            },
                            { lbl: "Disposals", a: effectiveTossA.di, b: effectiveTossB.di },
                            { lbl: "Kicks", a: effectiveTossA.ki, b: effectiveTossB.ki },
                            { lbl: "Handballs", a: effectiveTossA.hb, b: effectiveTossB.hb },
                            { lbl: "Tackles", a: effectiveTossA.tk, b: effectiveTossB.tk },
                            {
                              lbl: "Goals.Behinds",
                              a: `${effectiveTossA.gl}.${effectiveTossA.bh}`,
                              b: `${effectiveTossB.gl}.${effectiveTossB.bh}`,
                              numA: effectiveTossA.gl * 6 + effectiveTossA.bh,
                              numB: effectiveTossB.gl * 6 + effectiveTossB.bh,
                            },
                            { lbl: "Clearances", a: effectiveTossA.cl, b: effectiveTossB.cl },
                            { lbl: "Contested", a: effectiveTossA.cp, b: effectiveTossB.cp },
                            { lbl: "Marks", a: effectiveTossA.mk, b: effectiveTossB.mk },
                          ].map((row) => {
                            const nA = row.numA != null ? row.numA : Number(row.a) || 0;
                            const nB = row.numB != null ? row.numB : Number(row.b) || 0;
                            return (
                              <div key={row.lbl} className="ms-h2h-row">
                                <span
                                  className={`ms-h2h-val ${
                                    nA > nB ? "is-hi" : ""
                                  }`}
                                >
                                  {row.a}
                                </span>
                                <span className="ms-h2h-lbl">{row.lbl}</span>
                                <span
                                  className={`ms-h2h-val ${
                                    nB > nA ? "is-hi" : ""
                                  }`}
                                >
                                  {row.b}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* 5-Factor Brownlow Edge Breakdown */}
                      <div className="pm-section" style={{ marginBottom: 0 }}>
                        <div className="pm-sec-head">
                          <strong>5-Factor Brownlow Edge Breakdown</strong>
                        </div>
                        <div className="ms-factor-list">
                          {tossVerdict.factors.map((f) => {
                            const edgeWho =
                              f.edgeSide === "A"
                                ? shortPlayerName(effectiveTossA.p)
                                : f.edgeSide === "B"
                                ? shortPlayerName(effectiveTossB.p)
                                : "Even";
                            return (
                              <div key={f.key} className="ms-factor-row">
                                <div className="ms-factor-top">
                                  <strong>{f.title}</strong>
                                  <span
                                    className={`pill ${
                                      f.edgeSide === "even" ? "p-no" : "p-info"
                                    }`}
                                    style={{ fontSize: 10.5, padding: "1px 7px" }}
                                  >
                                    {f.edgeSide === "even"
                                      ? "Even"
                                      : `Edge: ${edgeWho}`}
                                  </span>
                                </div>
                                <div className="sub" style={{ fontSize: 11.5 }}>
                                  {f.detail}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
