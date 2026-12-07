import { useMemo, useState } from "react";
import { CONFIG, clubName } from "../data/config";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";
import { calcStandings, formatVotes } from "../lib/consensus";
import {
  LEG_TYPES,
  buildMultiShareText,
  calcMultiOdds,
  describeLeg,
  evaluateLeg,
  evaluateMulti,
  formatMoney,
  formatOdds,
  legTypeLabel,
  makeLegId,
  makeMultiId,
  parseOdds,
} from "../lib/betBuilder";
import { calcProjectedPace } from "../lib/insights";
import { calcOfficialStandings } from "../lib/analytics";
import { ClubBadge } from "./ClubBadge";

const SORTED_CLUBS = Object.keys(CONFIG.CLUBS).sort((a, b) =>
  clubName(a).localeCompare(clubName(b))
);

function ClubPlayerSelect({
  club,
  player,
  onClubChange,
  onPlayerChange,
  votesByPlayer,
  ineligible,
  excludePlayer = "",
  clubLabel = "Club",
  playerLabel = "Player",
  hideIneligible = false,
}) {
  const roster = useMemo(() => {
    const raw = (PLAYERS_BY_TEAM[club] || []).filter(
      (p) => p !== excludePlayer && (!hideIneligible || !ineligible?.[p])
    );
    return [...raw].sort((a, b) => {
      const va = votesByPlayer[a]?.tot || 0;
      const vb = votesByPlayer[b]?.tot || 0;
      if (vb !== va) return vb - va;
      return a.localeCompare(b);
    });
  }, [club, excludePlayer, votesByPlayer, ineligible, hideIneligible]);

  return (
    <div className="bb-pair">
      <div className="fg" style={{ marginBottom: 0 }}>
        <label>{clubLabel}</label>
        <select
          className="sel"
          value={club}
          onChange={(e) => {
            const nextClub = e.target.value;
            onClubChange(nextClub);
            const nextRoster = (PLAYERS_BY_TEAM[nextClub] || []).filter(
              (p) =>
                p !== excludePlayer && (!hideIneligible || !ineligible?.[p])
            );
            const sorted = [...nextRoster].sort(
              (a, b) =>
                (votesByPlayer[b]?.tot || 0) - (votesByPlayer[a]?.tot || 0) ||
                a.localeCompare(b)
            );
            onPlayerChange(sorted[0] || "");
          }}
        >
          {SORTED_CLUBS.map((c) => (
            <option key={c} value={c}>
              {clubName(c)}
            </option>
          ))}
        </select>
      </div>

      <div className="fg" style={{ marginBottom: 0 }}>
        <label>{playerLabel}</label>
        <select
          className="sel"
          value={player}
          onChange={(e) => onPlayerChange(e.target.value)}
        >
          <option value="">-- Select player --</option>
          {roster.map((p) => {
            const v = votesByPlayer[p]?.tot;
            const susp = Boolean(ineligible?.[p]);
            return (
              <option key={p} value={p}>
                {p}
                {v ? ` (${formatVotes(v, true)}v)` : ""}
                {susp ? " [INELIGIBLE]" : ""}
              </option>
            );
          })}
        </select>
      </div>
    </div>
  );
}

export function BetBuilderTab({
  currentSeat,
  predictions,
  officialVotes = {},
  savedMultis,
  ineligible,
  isCloudMode,
  phase2CloudReady,
  onSaveMulti,
  onDeleteMulti,
  onOpenPlayer,
  onToast,
}) {
  const userSeat = currentSeat || CONFIG.USERS[0];
  const [basis, setBasis] = useState("Consensus");
  const [eligibleOnly, setEligibleOnly] = useState(false);

  // Builder state
  const [market, setMarket] = useState(LEG_TYPES.CLUB_TOP);

  const officialStandings = useMemo(
    () => calcOfficialStandings(officialVotes),
    [officialVotes]
  );

  const standings = useMemo(
    () =>
      basis === "Official"
        ? officialStandings
        : calcStandings(predictions, basis, 1, 24),
    [predictions, basis, officialStandings]
  );
  const dec = basis === "Consensus";

  const votesByPlayer = useMemo(() => {
    const map = {};
    standings.list.forEach((rec, idx) => {
      map[rec.p] = { ...rec, rank: idx + 1 };
    });
    return map;
  }, [standings.list]);

  // Helper to get top player for a club as smart default
  const defaultPlayerForClub = (club) => {
    const roster = PLAYERS_BY_TEAM[club] || [];
    const sorted = [...roster].sort(
      (a, b) =>
        (votesByPlayer[b]?.tot || 0) - (votesByPlayer[a]?.tot || 0) ||
        a.localeCompare(b)
    );
    return sorted[0] || "";
  };

  // Leg input states
  const [ctClub, setCtClub] = useState("COL");
  const [ctPlayer, setCtPlayer] = useState(() => defaultPlayerForClub("COL"));

  const [h2hClubA, setH2hClubA] = useState("COL");
  const [h2hPlayerA, setH2hPlayerA] = useState(() =>
    defaultPlayerForClub("COL")
  );
  const [h2hClubB, setH2hClubB] = useState("WBD");
  const [h2hPlayerB, setH2hPlayerB] = useState(() =>
    defaultPlayerForClub("WBD")
  );
  const [h2hPick, setH2hPick] = useState("A");

  const [ouClub, setOuClub] = useState("CAR");
  const [ouPlayer, setOuPlayer] = useState(() => defaultPlayerForClub("CAR"));
  const [ouDir, setOuDir] = useState("over");
  const [ouLine, setOuLine] = useState("24.5");

  const [legOdds, setLegOdds] = useState("2.10");

  // Active slip state
  const [editingId, setEditingId] = useState(null);
  const [multiName, setMultiName] = useState("");
  const [multiNotes, setMultiNotes] = useState("");
  const [stake, setStake] = useState("10");
  const [legs, setLegs] = useState([]);
  const [saving, setSaving] = useState(false);

  // Saved multis filter
  const [ownerFilter, setOwnerFilter] = useState("ALL");

  // Build preview leg object from current inputs
  const draftLeg = useMemo(() => {
    const parsedOdds = parseOdds(legOdds) || 1.01;
    if (market === LEG_TYPES.CLUB_TOP) {
      if (!ctClub || !ctPlayer) return null;
      return {
        id: "preview",
        type: LEG_TYPES.CLUB_TOP,
        club: ctClub,
        player: ctPlayer,
        odds: parsedOdds,
      };
    }
    if (market === LEG_TYPES.H2H) {
      if (!h2hPlayerA || !h2hPlayerB || h2hPlayerA === h2hPlayerB) return null;
      return {
        id: "preview",
        type: LEG_TYPES.H2H,
        clubA: h2hClubA,
        playerA: h2hPlayerA,
        clubB: h2hClubB,
        playerB: h2hPlayerB,
        pick: h2hPick,
        odds: parsedOdds,
      };
    }
    if (market === LEG_TYPES.OVER_UNDER) {
      const lineNum = Number(ouLine);
      if (!ouPlayer || !Number.isFinite(lineNum) || lineNum <= 0) return null;
      return {
        id: "preview",
        type: LEG_TYPES.OVER_UNDER,
        club: ouClub,
        player: ouPlayer,
        direction: ouDir,
        line: lineNum,
        odds: parsedOdds,
      };
    }
    return null;
  }, [
    market,
    ctClub,
    ctPlayer,
    h2hClubA,
    h2hPlayerA,
    h2hClubB,
    h2hPlayerB,
    h2hPick,
    ouClub,
    ouPlayer,
    ouDir,
    ouLine,
    legOdds,
  ]);

  const draftEval = useMemo(
    () => (draftLeg ? evaluateLeg(draftLeg, standings, dec) : null),
    [draftLeg, standings, dec]
  );

  const parsedDraftOdds = parseOdds(legOdds);
  const impliedPct = parsedDraftOdds
    ? Math.round((100 / parsedDraftOdds) * 10) / 10
    : null;

  const ouPace = useMemo(() => {
    if (!ouPlayer || !standings.lastR) return 0;
    const cur = votesByPlayer[ouPlayer]?.tot || 0;
    const pace = calcProjectedPace(cur, standings.lastR);
    return Math.round(pace * 2) / 2; // round to nearest 0.5
  }, [ouPlayer, votesByPlayer, standings.lastR]);

  const handleAddLeg = () => {
    if (!draftLeg) {
      onToast?.("Complete all leg fields before adding");
      return;
    }
    if (!parsedDraftOdds) {
      onToast?.("Enter valid Sportsbet decimal odds above 1.00 (e.g. 2.15)");
      return;
    }

    const newLeg = { ...draftLeg, id: makeLegId(), odds: parsedDraftOdds };
    const sig = describeLeg(newLeg);
    if (legs.some((l) => describeLeg(l) === sig)) {
      onToast?.("That exact leg is already in your multi slip");
      return;
    }

    setLegs((prev) => [...prev, newLeg]);
    onToast?.(`Added leg: ${sig}`);
  };

  const handleRemoveLeg = (id) => {
    setLegs((prev) => prev.filter((l) => l.id !== id));
  };

  const handleUpdateLegOdds = (id, rawVal) => {
    setLegs((prev) =>
      prev.map((l) => (l.id === id ? { ...l, odds: rawVal } : l))
    );
  };

  const validSlipLegs = legs.map((l) => ({
    ...l,
    odds: parseOdds(l.odds) || 1.01,
  }));
  const combinedOdds = calcMultiOdds(validSlipLegs);
  const stakeNum = Math.max(0, Number(stake) || 0);
  const projectedReturn = Math.round(combinedOdds * stakeNum * 100) / 100;
  const projectedProfit = Math.max(
    0,
    Math.round((projectedReturn - stakeNum) * 100) / 100
  );

  const handleSaveMulti = async () => {
    if (!legs.length) {
      onToast?.("Add at least 1 leg before saving your multi");
      return;
    }
    const invalidLeg = legs.find((l) => !parseOdds(l.odds));
    if (invalidLeg) {
      onToast?.("Every leg needs Sportsbet decimal odds greater than 1.00");
      return;
    }

    const finalName =
      multiName.trim() ||
      `${userSeat}'s ${legs.length}-Leg Brownlow Multi`;

    setSaving(true);
    try {
      await onSaveMulti({
        id: editingId || makeMultiId(),
        name: finalName,
        created_by: userSeat,
        bookmaker: "Sportsbet",
        stake: stakeNum,
        legs: validSlipLegs,
        notes: multiNotes.trim(),
      });
      setEditingId(null);
      setMultiName("");
      setMultiNotes("");
      setLegs([]);
      setStake("10");
    } finally {
      setSaving(false);
    }
  };

  const handleLoadIntoBuilder = (multi, asEdit = false) => {
    setEditingId(asEdit ? multi.id : null);
    setMultiName(asEdit ? multi.name : `${multi.name} (Copy)`);
    setMultiNotes(multi.notes || "");
    setStake(String(multi.stake ?? 10));
    setLegs(
      (multi.legs || []).map((l) => ({
        ...l,
        id: asEdit ? l.id : makeLegId(),
      }))
    );
    window.scrollTo({ top: 0, behavior: "smooth" });
    onToast?.(
      asEdit
        ? `Editing "${multi.name}"`
        : `Loaded "${multi.name}" into builder`
    );
  };

  const handleCopySlip = async (multiObj) => {
    const text = buildMultiShareText(multiObj, standings, dec);
    try {
      await navigator.clipboard.writeText(text);
      onToast?.("Copied Sportsbet multi slip to clipboard");
    } catch {
      onToast?.("Could not access clipboard on this browser");
    }
  };

  const filteredMultis = useMemo(() => {
    if (ownerFilter === "ALL") return savedMultis;
    return savedMultis.filter((m) => m.created_by === ownerFilter);
  }, [savedMultis, ownerFilter]);

  const draftIneligibleWarning = useMemo(() => {
    if (!draftLeg) return null;
    if (draftLeg.type === LEG_TYPES.CLUB_TOP && ineligible?.[draftLeg.player]) {
      return `${draftLeg.player} is flagged INELIGIBLE (${ineligible[draftLeg.player].reason}). Check Sportsbet club-market rules.`;
    }
    if (draftLeg.type === LEG_TYPES.H2H) {
      const flagged = [draftLeg.playerA, draftLeg.playerB].filter(
        (p) => ineligible?.[p]
      );
      if (flagged.length) {
        return `Heads up: ${flagged.join(" & ")} flagged INELIGIBLE.`;
      }
    }
    if (
      draftLeg.type === LEG_TYPES.OVER_UNDER &&
      ineligible?.[draftLeg.player]
    ) {
      return `Heads up: ${draftLeg.player} is flagged INELIGIBLE (${ineligible[draftLeg.player].reason}) — missed games affect vote totals.`;
    }
    return null;
  }, [draftLeg, ineligible]);

  return (
    <section>
      <div className="head">
        <div>
          <h2>Sportsbet Bet Builder</h2>
          <p className="sub">
            Build Brownlow multis for Club Top Vote Getters, Head-to-Head
            matchups, and Player Over/Unders with manual Sportsbet odds.
          </p>
        </div>

        <div className="bar-group">
          <div className="seg" aria-label="Evaluation basis">
            <button
              type="button"
              className={basis === "Consensus" ? "active" : ""}
              onClick={() => setBasis("Consensus")}
            >
              Consensus
            </button>
            <button
              type="button"
              className={basis === userSeat ? "active" : ""}
              onClick={() => setBasis(userSeat)}
            >
              {userSeat}&apos;s Votes
            </button>
            {officialStandings.scoredGames > 0 && (
              <button
                type="button"
                className={basis === "Official" ? "active" : ""}
                onClick={() => setBasis("Official")}
              >
                Official Count
              </button>
            )}
          </div>
          <label className="elig-toggle">
            <input
              type="checkbox"
              checked={eligibleOnly}
              onChange={(e) => setEligibleOnly(e.target.checked)}
            />
            <span>Hide Ineligible</span>
          </label>
        </div>
      </div>

      {isCloudMode && !phase2CloudReady && (
        <div className="notice-banner">
          <span>
            Saved Multis are currently stored on this device. Run the updated{" "}
            <code>supabase/schema.sql</code> in Supabase SQL Editor to enable
            live multi-device sync for Bet Builder &amp; Ineligible flags.
          </span>
        </div>
      )}

      <div className="bb-grid">
        {/* LEFT: LEG BUILDER */}
        <div className="card">
          <div className="ch">
            <div>
              <h3>1. Add a Multi Leg</h3>
              <p className="sub">
                Pick a market, select players via club dropdowns, and enter
                Sportsbet odds.
              </p>
            </div>
          </div>

          <div className="seg bb-mkt-seg">
            <button
              type="button"
              className={market === LEG_TYPES.CLUB_TOP ? "active" : ""}
              onClick={() => setMarket(LEG_TYPES.CLUB_TOP)}
            >
              Club Top Vote Getter
            </button>
            <button
              type="button"
              className={market === LEG_TYPES.H2H ? "active" : ""}
              onClick={() => setMarket(LEG_TYPES.H2H)}
            >
              Head to Head
            </button>
            <button
              type="button"
              className={market === LEG_TYPES.OVER_UNDER ? "active" : ""}
              onClick={() => setMarket(LEG_TYPES.OVER_UNDER)}
            >
              Over / Under
            </button>
          </div>

          <div className="bb-form">
            {market === LEG_TYPES.CLUB_TOP && (
              <ClubPlayerSelect
                club={ctClub}
                player={ctPlayer}
                onClubChange={setCtClub}
                onPlayerChange={setCtPlayer}
                votesByPlayer={votesByPlayer}
                ineligible={ineligible}
                hideIneligible={eligibleOnly}
                clubLabel="AFL Club"
                playerLabel="Top Vote Getter"
              />
            )}

            {market === LEG_TYPES.H2H && (
              <div className="bb-h2h">
                <div className="bb-h2h-side">
                  <div className="bb-side-lbl">Player A</div>
                  <ClubPlayerSelect
                    club={h2hClubA}
                    player={h2hPlayerA}
                    onClubChange={setH2hClubA}
                    onPlayerChange={setH2hPlayerA}
                    votesByPlayer={votesByPlayer}
                    ineligible={ineligible}
                    excludePlayer={h2hPlayerB}
                    hideIneligible={eligibleOnly}
                    clubLabel="Club A"
                    playerLabel="Player A"
                  />
                </div>

                <div className="bb-h2h-side">
                  <div className="bb-side-lbl">Player B</div>
                  <ClubPlayerSelect
                    club={h2hClubB}
                    player={h2hPlayerB}
                    onClubChange={setH2hClubB}
                    onPlayerChange={setH2hPlayerB}
                    votesByPlayer={votesByPlayer}
                    ineligible={ineligible}
                    excludePlayer={h2hPlayerA}
                    hideIneligible={eligibleOnly}
                    clubLabel="Club B"
                    playerLabel="Player B"
                  />
                </div>

                <div className="fg" style={{ marginBottom: 0 }}>
                  <label>Pick H2H Winner (Most Brownlow Votes)</label>
                  <div className="bb-h2h-pick">
                    <button
                      type="button"
                      className={`bb-pick-btn ${
                        h2hPick === "A" ? "active" : ""
                      }`}
                      onClick={() => setH2hPick("A")}
                      disabled={!h2hPlayerA}
                    >
                      <ClubBadge code={h2hClubA} />
                      <span>{h2hPlayerA || "Player A"}</span>
                      {h2hPlayerA && votesByPlayer[h2hPlayerA] && (
                        <span className="bb-pick-v">
                          {formatVotes(votesByPlayer[h2hPlayerA].tot, dec)}v
                        </span>
                      )}
                    </button>
                    <span className="bb-vs">vs</span>
                    <button
                      type="button"
                      className={`bb-pick-btn ${
                        h2hPick === "B" ? "active" : ""
                      }`}
                      onClick={() => setH2hPick("B")}
                      disabled={!h2hPlayerB}
                    >
                      <ClubBadge code={h2hClubB} />
                      <span>{h2hPlayerB || "Player B"}</span>
                      {h2hPlayerB && votesByPlayer[h2hPlayerB] && (
                        <span className="bb-pick-v">
                          {formatVotes(votesByPlayer[h2hPlayerB].tot, dec)}v
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {market === LEG_TYPES.OVER_UNDER && (
              <div className="bb-ou">
                <ClubPlayerSelect
                  club={ouClub}
                  player={ouPlayer}
                  onClubChange={setOuClub}
                  onPlayerChange={setOuPlayer}
                  votesByPlayer={votesByPlayer}
                  ineligible={ineligible}
                  hideIneligible={eligibleOnly}
                  clubLabel="AFL Club"
                  playerLabel="Player"
                />

                <div className="bb-ou-row">
                  <div className="fg" style={{ marginBottom: 0 }}>
                    <label>Selection</label>
                    <div className="seg" style={{ width: "100%" }}>
                      <button
                        type="button"
                        style={{ flex: 1 }}
                        className={ouDir === "over" ? "active" : ""}
                        onClick={() => setOuDir("over")}
                      >
                        Over
                      </button>
                      <button
                        type="button"
                        style={{ flex: 1 }}
                        className={ouDir === "under" ? "active" : ""}
                        onClick={() => setOuDir("under")}
                      >
                        Under
                      </button>
                    </div>
                  </div>

                  <div className="fg" style={{ marginBottom: 0 }}>
                    <label htmlFor="ouLineInput">Vote Line</label>
                    <div className="bb-line-wrap">
                      <input
                        id="ouLineInput"
                        type="number"
                        step="0.5"
                        min="0.5"
                        max="60"
                        className="inp"
                        value={ouLine}
                        onChange={(e) => setOuLine(e.target.value)}
                      />
                      {ouPace > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setOuLine(String(ouPace))}
                          title="Set line to current 24-round pace"
                        >
                          Pace ({ouPace})
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Live model preview for the leg being built */}
            {draftLeg && draftEval && (
              <div className={`bb-preview bb-st-${draftEval.state}`}>
                <div className="bb-preview-top">
                  <strong>{describeLeg(draftLeg)}</strong>
                  <span className={`pill bb-pill-${draftEval.state}`}>
                    {draftEval.badge}
                  </span>
                </div>
                <div className="sub" style={{ fontSize: 12 }}>
                  {basis}: {draftEval.detail}
                </div>
              </div>
            )}

            {draftIneligibleWarning && (
              <div className="bb-warn-box">{draftIneligibleWarning}</div>
            )}

            {/* Sportsbet manual odds input */}
            <div className="bb-odds-row">
              <div className="fg" style={{ marginBottom: 0, flex: 1 }}>
                <label htmlFor="sbOddsInput">
                  Sportsbet Odds (Decimal, e.g. 2.40)
                </label>
                <div className="bb-odds-input-wrap">
                  <span className="bb-dollar">$</span>
                  <input
                    id="sbOddsInput"
                    type="number"
                    step="0.01"
                    min="1.01"
                    placeholder="2.40"
                    className="inp bb-odds-inp"
                    value={legOdds}
                    onChange={(e) => setLegOdds(e.target.value)}
                  />
                  {impliedPct && (
                    <span className="bb-implied">{impliedPct}% implied</span>
                  )}
                </div>
              </div>

              <button
                type="button"
                className="btn btn-p bb-add-btn"
                onClick={handleAddLeg}
                disabled={!draftLeg || !parsedDraftOdds}
              >
                + Add Leg to Multi
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT: ACTIVE MULTI SLIP */}
        <div className="card bb-slip">
          <div className="ch">
            <div>
              <h3>
                2. {editingId ? "Edit Multi Slip" : "Sportsbet Multi Slip"}
              </h3>
              <p className="sub">
                {legs.length
                  ? `${legs.length} leg${legs.length === 1 ? "" : "s"} · Combined Sportsbet odds ${formatOdds(combinedOdds)}`
                  : "Add legs on the left to build and save a multi."}
              </p>
            </div>
            {legs.length > 0 && (
              <span className="bb-sb-badge">Sportsbet</span>
            )}
          </div>

          <div className="fg">
            <label htmlFor="multiNameInput">Multi Name</label>
            <input
              id="multiNameInput"
              type="text"
              className="inp"
              placeholder={`${userSeat}'s Brownlow Value Multi`}
              value={multiName}
              onChange={(e) => setMultiName(e.target.value)}
            />
          </div>

          {legs.length === 0 ? (
            <div className="bb-slip-empty">
              <p className="sub">No legs added yet.</p>
              <p className="sub" style={{ fontSize: 12, marginTop: 4 }}>
                Mix Club Leaders, Head-to-Heads, and Over/Unders — odds multiply
                automatically.
              </p>
            </div>
          ) : (
            <div className="bb-leg-list">
              {legs.map((leg, idx) => {
                const ev = evaluateLeg(leg, standings, dec);
                return (
                  <div key={leg.id} className="bb-leg-item">
                    <div className="bb-leg-main">
                      <div className="bb-leg-head">
                        <span className="bb-leg-num">#{idx + 1}</span>
                        <span className="bb-leg-type">
                          {legTypeLabel(leg.type)}
                        </span>
                        <span className={`pill bb-pill-${ev.state}`}>
                          {ev.badge}
                        </span>
                      </div>
                      <div className="bb-leg-desc">{describeLeg(leg)}</div>
                      <div className="sub" style={{ fontSize: 11.5 }}>
                        {ev.detail}
                      </div>
                    </div>

                    <div className="bb-leg-right">
                      <div className="bb-mini-odds">
                        <span>$</span>
                        <input
                          type="number"
                          step="0.01"
                          min="1.01"
                          aria-label={`Sportsbet odds for leg ${idx + 1}`}
                          value={leg.odds}
                          onChange={(e) =>
                            handleUpdateLegOdds(leg.id, e.target.value)
                          }
                        />
                      </div>
                      <button
                        type="button"
                        className="bb-rm-btn"
                        aria-label="Remove leg"
                        onClick={() => handleRemoveLeg(leg.id)}
                      >
                        &times;
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="fg" style={{ marginTop: 12 }}>
            <label htmlFor="multiNotesInput">Notes (optional)</label>
            <input
              id="multiNotesInput"
              type="text"
              className="inp"
              placeholder="e.g. Placed with Sportsbet Same Game Multi boost"
              value={multiNotes}
              onChange={(e) => setMultiNotes(e.target.value)}
            />
          </div>

          <div className="bb-totals">
            <div className="bb-stake-row">
              <label htmlFor="multiStakeInput">Stake ($)</label>
              <div className="bb-stake-controls">
                <input
                  id="multiStakeInput"
                  type="number"
                  min="0"
                  step="1"
                  className="inp bb-stake-inp"
                  value={stake}
                  onChange={(e) => setStake(e.target.value)}
                />
                {[5, 10, 25, 50].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    className={`btn btn-sm ${
                      Number(stake) === amt ? "btn-p" : ""
                    }`}
                    onClick={() => setStake(String(amt))}
                  >
                    ${amt}
                  </button>
                ))}
              </div>
            </div>

            <div className="bb-summary-grid">
              <div>
                <div className="bb-sum-lbl">Multi Odds</div>
                <div className="bb-sum-val">
                  {legs.length ? formatOdds(combinedOdds) : "$0.00"}
                </div>
              </div>
              <div>
                <div className="bb-sum-lbl">Est. Payout</div>
                <div className="bb-sum-val bb-sum-win">
                  {legs.length ? formatMoney(projectedReturn) : "$0.00"}
                </div>
              </div>
              <div>
                <div className="bb-sum-lbl">Est. Profit</div>
                <div className="bb-sum-val">
                  +{legs.length ? formatMoney(projectedProfit) : "$0.00"}
                </div>
              </div>
            </div>
          </div>

          <div className="bb-slip-actions">
            <button
              type="button"
              className="btn btn-sm"
              disabled={!legs.length && !editingId}
              onClick={() => {
                setEditingId(null);
                setMultiName("");
                setMultiNotes("");
                setLegs([]);
              }}
            >
              {editingId ? "Cancel Edit" : "Clear"}
            </button>
            <div className="bar-group">
              <button
                type="button"
                className="btn btn-sm"
                disabled={!legs.length}
                onClick={() =>
                  handleCopySlip({
                    name:
                      multiName.trim() ||
                      `${userSeat}'s ${legs.length}-Leg Multi`,
                    created_by: userSeat,
                    bookmaker: "Sportsbet",
                    stake: stakeNum,
                    legs: validSlipLegs,
                    notes: multiNotes.trim(),
                  })
                }
              >
                Copy Slip
              </button>
              <button
                type="button"
                className="btn btn-p btn-sm"
                disabled={!legs.length || saving}
                onClick={handleSaveMulti}
              >
                {saving
                  ? "Saving..."
                  : editingId
                  ? "Update Multi"
                  : "Save Multi"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SAVED MULTIS TRACKER */}
      <div className="card" style={{ marginTop: 16 }}>
        <div className="ch">
          <div>
            <h3>Saved Multis ({filteredMultis.length})</h3>
            <p className="sub">
              Live-tracked leg-by-leg against{" "}
              <strong>
                {basis === "Consensus" ? "Overall Consensus" : `${basis}'s`}
              </strong>{" "}
              standings.
            </p>
          </div>
          <div className="seg">
            <button
              type="button"
              className={ownerFilter === "ALL" ? "active" : ""}
              onClick={() => setOwnerFilter("ALL")}
            >
              All ({savedMultis.length})
            </button>
            {CONFIG.USERS.map((u) => {
              const cnt = savedMultis.filter((m) => m.created_by === u).length;
              return (
                <button
                  key={u}
                  type="button"
                  className={ownerFilter === u ? "active" : ""}
                  onClick={() => setOwnerFilter(u)}
                >
                  {u}
                  {cnt ? ` (${cnt})` : ""}
                </button>
              );
            })}
          </div>
        </div>

        {filteredMultis.length === 0 ? (
          <div className="empty-state" style={{ padding: "24px 12px" }}>
            <p className="sub">
              No saved multis yet
              {ownerFilter !== "ALL" ? ` for ${ownerFilter}` : ""}. Build one
              above and hit <strong>Save Multi</strong> to track it across the
              season.
            </p>
          </div>
        ) : (
          <div className="bb-saved-grid">
            {filteredMultis.map((multi) => {
              const ev = evaluateMulti(multi, standings, dec);
              const toneCls =
                ev.summary.tone === "ok"
                  ? "p-ok"
                  : ev.summary.tone === "warn"
                  ? "p-warn"
                  : ev.summary.tone === "info"
                  ? "p-info"
                  : "p-no";

              return (
                <article key={multi.id} className="bb-saved-card">
                  <div className="bb-saved-head">
                    <div>
                      <div className="bb-saved-title">{multi.name}</div>
                      <div className="sub" style={{ fontSize: 12 }}>
                        {multi.created_by} · {multi.bookmaker || "Sportsbet"} ·{" "}
                        {ev.evals.length} leg{ev.evals.length === 1 ? "" : "s"}
                      </div>
                    </div>
                    <span className={`pill ${toneCls}`}>{ev.summary.label}</span>
                  </div>

                  <div className="bb-saved-kpi">
                    <div>
                      <span className="sub">Multi Odds</span>
                      <strong>{formatOdds(ev.combinedOdds)}</strong>
                    </div>
                    <div>
                      <span className="sub">Stake</span>
                      <strong>{formatMoney(ev.stake)}</strong>
                    </div>
                    <div>
                      <span className="sub">Est. Return</span>
                      <strong className="bb-sum-win">
                        {formatMoney(ev.payout)}
                      </strong>
                    </div>
                  </div>

                  <div className="bb-saved-legs">
                    {ev.evals.map(({ leg, eval: legEval }, i) => {
                      const mainPlayer =
                        leg.type === LEG_TYPES.H2H
                          ? leg.pick === "B"
                            ? leg.playerB
                            : leg.playerA
                          : leg.player;
                      const club =
                        leg.type === LEG_TYPES.H2H
                          ? PLAYER_TO_CLUB[mainPlayer] || leg.clubA
                          : leg.club || PLAYER_TO_CLUB[mainPlayer];
                      const isSusp = Boolean(ineligible?.[mainPlayer]);

                      return (
                        <div key={leg.id || i} className="bb-saved-leg">
                          <div className="bb-saved-leg-top">
                            <button
                              type="button"
                              className="link-btn bb-leg-link"
                              onClick={() =>
                                mainPlayer && onOpenPlayer?.(mainPlayer)
                              }
                            >
                              {club && <ClubBadge code={club} />}
                              <span>{describeLeg(leg)}</span>
                              {isSusp && (
                                <span className="inelig-pill">INELIGIBLE</span>
                              )}
                            </button>
                            <span className="bb-saved-odds">
                              {formatOdds(leg.odds)}
                            </span>
                          </div>
                          <div className="bb-saved-leg-sub">
                            <span className="sub" style={{ fontSize: 11.5 }}>
                              {legEval.detail}
                            </span>
                            <span
                              className={`pill bb-pill-${legEval.state}`}
                              style={{ fontSize: 11, padding: "2px 7px" }}
                            >
                              {legEval.badge}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {multi.notes && (
                    <div className="bb-saved-notes">{multi.notes}</div>
                  )}

                  <div className="bb-saved-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleCopySlip(multi)}
                    >
                      Copy Slip
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => handleLoadIntoBuilder(multi, true)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      onClick={() => {
                        if (window.confirm(`Delete saved multi "${multi.name}"?`)) {
                          onDeleteMulti(multi.id);
                        }
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
