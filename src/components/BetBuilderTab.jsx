import { useMemo, useState } from "react";
import { CONFIG, clubName } from "../data/config";
import { PLAYERS_BY_TEAM, PLAYER_TO_CLUB } from "../data/players";
import { calcStandings, formatVotes } from "../lib/consensus";
import {
  FINISH_MARKETS,
  LEG_TYPES,
  buildMultiShareText,
  calcMultiOdds,
  describeLeg,
  evaluateLeg,
  evaluateMulti,
  formatMoney,
  formatOdds,
  generateQuickMulti,
  generateValueMulti,
  legTypeLabel,
  makeLegId,
  makeMultiId,
  parseOdds,
} from "../lib/betBuilder";
import { calcProjectedPace } from "../lib/insights";
import { calcOfficialStandings } from "../lib/analytics";
import {
  buildOddsModel,
  calcLegModelOdds,
  calcQuarterKellyStake,
  calcValueEdgePct,
} from "../lib/oddsModel";
import { dataService } from "../lib/dataService";
import { shortPlayerName } from "../lib/format";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";
import { CollapsibleCard } from "./CollapsibleCard";

const SORTED_CLUBS = Object.keys(CONFIG.CLUBS).sort((a, b) =>
  clubName(a).localeCompare(clubName(b))
);

const QUICK_MARKET_OPTIONS = [
  { id: "mix", label: "Mix All Markets" },
  { id: "value_ev", label: "Pure +EV Value Bets" },
  { id: "h2h", label: "Only Head to Head" },
  { id: "club_top", label: "Only Club Votes" },
  { id: "over_under", label: "Only Over / Unders" },
  { id: "top_5_10", label: "Only Top 5 / Top 10" },
  { id: "medal_top3", label: "Winner / Top 2 / Top 3" },
];

const VALUE_MARKET_OPTIONS = [
  { id: LEG_TYPES.WINNER, label: "Winner" },
  { id: LEG_TYPES.TOP_2, label: "Top 2" },
  { id: LEG_TYPES.TOP_3, label: "Top 3" },
  { id: LEG_TYPES.TOP_5, label: "Top 5" },
  { id: LEG_TYPES.TOP_10, label: "Top 10" },
  { id: LEG_TYPES.CLUB_TOP, label: "Club Leaders" },
];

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
  marketOdds = {},
  slipLegs,
  onChangeSlipLegs,
  isCloudMode,
  phase2CloudReady,
  onSaveMulti,
  onDeleteMulti,
  onSaveMarketOdds,
  onDeleteMarketOdds,
  onOpenPlayer,
  onToast,
}) {
  const userSeat = currentSeat || CONFIG.USERS[0];
  const [subView, setSubView] = useState("builder"); // "builder" | "value"
  const [basis, setBasis] = useState("Consensus");
  const [eligibleOnly, setEligibleOnly] = useState(false);

  // Builder market group ("finish" | "club_top" | "h2h" | "over_under")
  const [marketTab, setMarketTab] = useState("finish");
  const [finishType, setFinishType] = useState(LEG_TYPES.TOP_5);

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

  const model = useMemo(
    () =>
      buildOddsModel(
        predictions,
        basis === "Official" ? "Consensus" : basis,
        ineligible
      ),
    [predictions, basis, ineligible]
  );

  const votesByPlayer = useMemo(() => {
    const map = {};
    standings.list.forEach((rec, idx) => {
      map[rec.p] = { ...rec, rank: idx + 1 };
    });
    return map;
  }, [standings.list]);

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
  const [finClub, setFinClub] = useState("COL");
  const [finPlayer, setFinPlayer] = useState(() => defaultPlayerForClub("COL"));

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

  // Quick Multi state
  const [quickRisk, setQuickRisk] = useState("medium");
  const [quickLegs, setQuickLegs] = useState(4);
  const [quickMarket, setQuickMarket] = useState("mix");
  const [quickRoll, setQuickRoll] = useState(0);

  // Value Finder state (persisted marketOdds + local typing drafts)
  const [valMarket, setValMarket] = useState(LEG_TYPES.WINNER);
  const [draftOddsInputs, setDraftOddsInputs] = useState({});
  const [onlyPositiveEdge, setOnlyPositiveEdge] = useState(false);

  // Per-seat bankroll for Quarter-Kelly staking & exposure tracking
  const [bankrollMap, setBankrollMap] = useState({});
  const bankroll =
    bankrollMap[userSeat] ?? String(dataService.getBankroll(userSeat));
  const bankrollNum = Math.max(0, Number(bankroll) || 0);

  const handleBankrollChange = (rawVal) => {
    setBankrollMap((prev) => ({ ...prev, [userSeat]: rawVal }));
    const parsed = Number(rawVal);
    if (Number.isFinite(parsed) && parsed >= 0) {
      dataService.setBankroll(userSeat, parsed);
    }
  };

  // Merge persisted Sportsbet odds with in-progress typed inputs
  const effectiveBookPrices = useMemo(() => {
    const merged = {};
    Object.entries(marketOdds || {}).forEach(([k, rec]) => {
      if (rec && Number(rec.odds) > 1) {
        merged[k] = String(rec.odds);
      }
    });
    Object.entries(draftOddsInputs).forEach(([k, raw]) => {
      if (raw === "") {
        delete merged[k];
      } else {
        merged[k] = raw;
      }
    });
    return merged;
  }, [marketOdds, draftOddsInputs]);

  const savedOddsCount = useMemo(
    () => Object.keys(marketOdds || {}).length,
    [marketOdds]
  );

  // Active slip state
  const [editingId, setEditingId] = useState(null);
  const [multiName, setMultiName] = useState("");
  const [multiNotes, setMultiNotes] = useState("");
  const [multiStatus, setMultiStatus] = useState("watchlist");
  const [stake, setStake] = useState("10");
  const [localLegs, setLocalLegs] = useState([]);
  const legs = slipLegs ?? localLegs;
  const setLegs = onChangeSlipLegs ?? setLocalLegs;
  const [saving, setSaving] = useState(false);

  // Saved multis filters & collapsible leg state
  const [ownerFilter, setOwnerFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [slipDrawerOpen, setSlipDrawerOpen] = useState(false);
  const [openSavedLegs, setOpenSavedLegs] = useState({});
  const defaultSavedLegsOpen =
    typeof window === "undefined" || window.innerWidth >= 768;

  // Build preview leg object from current inputs
  const draftLeg = useMemo(() => {
    const parsedOdds = parseOdds(legOdds) || 1.01;
    if (marketTab === "finish") {
      if (!finClub || !finPlayer) return null;
      return {
        id: "preview",
        type: finishType,
        club: finClub,
        player: finPlayer,
        odds: parsedOdds,
      };
    }
    if (marketTab === LEG_TYPES.CLUB_TOP) {
      if (!ctClub || !ctPlayer) return null;
      return {
        id: "preview",
        type: LEG_TYPES.CLUB_TOP,
        club: ctClub,
        player: ctPlayer,
        odds: parsedOdds,
      };
    }
    if (marketTab === LEG_TYPES.H2H) {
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
    if (marketTab === LEG_TYPES.OVER_UNDER) {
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
    marketTab,
    finishType,
    finClub,
    finPlayer,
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
    () => (draftLeg ? evaluateLeg(draftLeg, standings, dec, ineligible) : null),
    [draftLeg, standings, dec, ineligible]
  );

  const draftModelOdds = useMemo(
    () => (draftLeg ? calcLegModelOdds(draftLeg, model) : null),
    [draftLeg, model]
  );

  const parsedDraftOdds = parseOdds(legOdds);
  const impliedPct = parsedDraftOdds
    ? Math.round((100 / parsedDraftOdds) * 10) / 10
    : null;
  const draftEdgePct =
    parsedDraftOdds && draftModelOdds?.fairOdds
      ? calcValueEdgePct(parsedDraftOdds, draftModelOdds.fairOdds)
      : null;

  const ouPace = useMemo(() => {
    if (!ouPlayer || !standings.lastR) return 0;
    const cur = votesByPlayer[ouPlayer]?.tot || 0;
    const pace = calcProjectedPace(cur, standings.lastR);
    return Math.round(pace * 2) / 2;
  }, [ouPlayer, votesByPlayer, standings.lastR]);

  const addLegObject = (legObj) => {
    const sig = describeLeg(legObj);
    if (legs.some((l) => describeLeg(l) === sig)) {
      onToast?.("That exact leg is already in your multi slip");
      return false;
    }
    hapticTap(10);
    setLegs((prev) => [...prev, { ...legObj, id: makeLegId() }]);
    onToast?.(`Added leg: ${sig}`);
    return true;
  };

  const handleAddLeg = () => {
    if (!draftLeg) {
      onToast?.("Complete all leg fields before adding");
      return;
    }
    if (!parsedDraftOdds) {
      onToast?.("Enter valid Sportsbet decimal odds above 1.00 (e.g. 2.15)");
      return;
    }
    addLegObject({ ...draftLeg, odds: parsedDraftOdds });
  };

  const handleGenerateQuickMulti = (nextRoll) => {
    if (!model.ready) {
      onToast?.("Confirm at least 1 round of tips (or load sample data) first");
      return;
    }
    if (quickMarket === "value_ev") {
      const generated = generateValueMulti({
        model,
        bookPrices: effectiveBookPrices,
        legCount: quickLegs,
        minEdgePct: 5,
      });
      if (!generated.length) {
        onToast?.(
          "No +5% Sportsbet value bets yet — enter Sportsbet odds in Odds & Value Finder first"
        );
        return;
      }
      hapticTap([10, 20, 12]);
      setEditingId(null);
      setLegs(generated);
      setMultiStatus("watchlist");
      setMultiName(`${userSeat}'s +EV Value ${generated.length}-Leg Multi`);
      setQuickRoll(nextRoll);
      onToast?.(
        `Built ${generated.length}-leg Pure +EV Value Multi @ ${formatOdds(
          calcMultiOdds(generated)
        )}`
      );
      return;
    }

    const generated = generateQuickMulti({
      model,
      risk: quickRisk,
      legCount: quickLegs,
      marketFilter: quickMarket,
      rollIndex: nextRoll,
    });
    if (!generated.length) {
      onToast?.("Not enough polled players for that filter yet");
      return;
    }
    hapticTap([10, 20, 12]);
    const riskTitle =
      quickRisk === "safe"
        ? "Safe"
        : quickRisk === "risky"
        ? "Risky"
        : "Medium";
    setEditingId(null);
    setLegs(generated);
    setMultiStatus("watchlist");
    setMultiName(
      `${userSeat}'s ${riskTitle} ${generated.length}-Leg Multi`
    );
    setQuickRoll(nextRoll);
    onToast?.(
      `Generated ${generated.length}-leg ${riskTitle} multi (${formatOdds(calcMultiOdds(generated))} model odds)`
    );
  };

  const handleBuildValueMulti = (desiredLegs = 4) => {
    if (!model.ready) return;
    const targetLegs = Math.min(6, Math.max(2, desiredLegs));
    const generated = generateValueMulti({
      model,
      bookPrices: effectiveBookPrices,
      legCount: targetLegs,
      minEdgePct: 5,
    });
    if (!generated.length) {
      onToast?.("Enter Sportsbet odds with +5% edge to build a value multi");
      return;
    }
    setEditingId(null);
    setLegs(generated);
    setMultiStatus("watchlist");
    setMultiName(`${userSeat}'s +EV Value ${generated.length}-Leg Multi`);
    setSubView("builder");
    window.scrollTo({ top: 0, behavior: "smooth" });
    onToast?.(
      `Loaded ${generated.length}-leg +EV Value Multi @ ${formatOdds(
        calcMultiOdds(generated)
      )} into slip`
    );
  };

  const handleOddsBlur = (priceKey, rawVal) => {
    const trimmed = String(rawVal ?? "").trim();
    setDraftOddsInputs((prev) => {
      if (!(priceKey in prev)) return prev;
      const copy = { ...prev };
      delete copy[priceKey];
      return copy;
    });

    if (!trimmed) {
      if (marketOdds?.[priceKey]) {
        onDeleteMarketOdds?.(priceKey);
      }
      return;
    }

    const parsed = parseOdds(trimmed);
    if (!parsed) {
      onToast?.("Enter valid Sportsbet decimal odds above 1.00");
      return;
    }
    if (marketOdds?.[priceKey]?.odds !== parsed) {
      onSaveMarketOdds?.(priceKey, parsed);
    }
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
      multiName.trim() || `${userSeat}'s ${legs.length}-Leg Brownlow Multi`;

    setSaving(true);
    try {
      await onSaveMulti({
        id: editingId || makeMultiId(),
        name: finalName,
        created_by: userSeat,
        bookmaker: "Sportsbet",
        stake: stakeNum,
        status: multiStatus,
        legs: validSlipLegs,
        notes: multiNotes.trim(),
      });
      setEditingId(null);
      setMultiName("");
      setMultiNotes("");
      setMultiStatus("watchlist");
      setLegs([]);
      setStake("10");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleMultiStatus = async (multi) => {
    const nextStatus = multi.status === "placed" ? "watchlist" : "placed";
    await onSaveMulti({
      ...multi,
      status: nextStatus,
    });
  };

  const handleLoadIntoBuilder = (multi, asEdit = false) => {
    setSubView("builder");
    setEditingId(asEdit ? multi.id : null);
    setMultiName(asEdit ? multi.name : `${multi.name} (Copy)`);
    setMultiNotes(multi.notes || "");
    setMultiStatus(multi.status === "placed" ? "placed" : "watchlist");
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
    const text = buildMultiShareText(multiObj, standings, dec, ineligible);
    try {
      await navigator.clipboard.writeText(text);
      onToast?.("Copied Sportsbet multi slip to clipboard");
    } catch {
      onToast?.("Could not access clipboard on this browser");
    }
  };

  const ownerScopedMultis = useMemo(() => {
    if (ownerFilter === "ALL") return savedMultis;
    return savedMultis.filter((m) => m.created_by === ownerFilter);
  }, [savedMultis, ownerFilter]);

  const filteredMultis = useMemo(() => {
    if (statusFilter === "ALL") return ownerScopedMultis;
    return ownerScopedMultis.filter(
      (m) => (m.status === "placed" ? "placed" : "watchlist") === statusFilter
    );
  }, [ownerScopedMultis, statusFilter]);

  const ledger = useMemo(() => {
    let placedCount = 0;
    let watchCount = 0;
    let placedStake = 0;
    let watchStake = 0;
    let placedPotential = 0;
    let placedOnTrack = 0;
    let settledStake = 0;
    let settledReturn = 0;
    let settledCount = 0;

    const hasOfficial = officialStandings.scoredGames > 0;

    ownerScopedMultis.forEach((m) => {
      const ev = evaluateMulti(m, standings, dec, ineligible);
      const isPlaced = m.status === "placed";
      if (isPlaced) {
        placedCount += 1;
        placedStake += ev.stake;
        placedPotential += ev.payout;
        if (ev.evals.length > 0 && ev.loses === 0 && ev.wins > 0) {
          placedOnTrack += 1;
        }
        if (hasOfficial) {
          const offEv = evaluateMulti(m, officialStandings, false, ineligible);
          if (offEv.evals.length > 0) {
            if (offEv.wins === offEv.evals.length) {
              settledCount += 1;
              settledStake += offEv.stake;
              settledReturn += offEv.payout;
            } else if (offEv.loses > 0) {
              settledCount += 1;
              settledStake += offEv.stake;
            }
          }
        }
      } else {
        watchCount += 1;
        watchStake += ev.stake;
      }
    });

    const exposurePct =
      bankrollNum > 0
        ? Math.round((placedStake / bankrollNum) * 1000) / 10
        : 0;
    const netPnl = Math.round((settledReturn - settledStake) * 100) / 100;
    const roiPct =
      settledStake > 0
        ? Math.round(((settledReturn - settledStake) / settledStake) * 1000) /
          10
        : null;

    return {
      placedCount,
      watchCount,
      placedStake: Math.round(placedStake * 100) / 100,
      watchStake: Math.round(watchStake * 100) / 100,
      placedPotential: Math.round(placedPotential * 100) / 100,
      placedOnTrack,
      exposurePct,
      hasOfficial,
      settledCount,
      netPnl,
      roiPct,
    };
  }, [ownerScopedMultis, standings, dec, ineligible, officialStandings, bankrollNum]);

  const draftIneligibleWarning = useMemo(() => {
    if (!draftLeg) return null;
    const isFinish = FINISH_MARKETS.some((f) => f.type === draftLeg.type);
    if (isFinish && ineligible?.[draftLeg.player]) {
      return `${draftLeg.player} is INELIGIBLE (${ineligible[draftLeg.player].reason}) and cannot place in Winner / Top 2–10 Brownlow markets!`;
    }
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

  // Build Value Finder rows for selected market
  const valueRows = useMemo(() => {
    if (!model.ready) return [];

    let list = [];
    if (valMarket === LEG_TYPES.CLUB_TOP) {
      SORTED_CLUBS.forEach((club) => {
        (model.byClub[club] || []).slice(0, 2).forEach((rec) => {
          list.push(rec);
        });
      });
    } else {
      list = model.ranked
        .filter((r) => !r.ineligible)
        .slice(0, valMarket === LEG_TYPES.TOP_10 ? 25 : 18);
    }

    const mapped = list.map((rec) => {
      const prob = rec.probs[valMarket] || 0;
      const fairOdds = rec.fairOdds[valMarket];
      const priceKey = `${valMarket}:${rec.p}`;
      const rawBook = effectiveBookPrices[priceKey] ?? "";
      const bookOdds = parseOdds(rawBook);
      const edgePct =
        bookOdds && fairOdds ? calcValueEdgePct(bookOdds, fairOdds) : null;
      const kellyStake =
        bookOdds && prob > 0
          ? calcQuarterKellyStake(prob, bookOdds, bankrollNum)
          : 0;
      const meta = marketOdds?.[priceKey] || null;
      return {
        rec,
        prob,
        fairOdds,
        priceKey,
        rawBook,
        bookOdds,
        edgePct,
        kellyStake,
        updatedBy: meta?.updated_by || null,
      };
    });

    const filtered = onlyPositiveEdge
      ? mapped.filter((x) => x.edgePct != null && x.edgePct >= 5)
      : mapped;

    return filtered.sort((a, b) => {
      if (valMarket === LEG_TYPES.CLUB_TOP) {
        return (
          clubName(a.rec.c).localeCompare(clubName(b.rec.c)) ||
          b.prob - a.prob
        );
      }
      if (onlyPositiveEdge) {
        return (b.edgePct ?? -999) - (a.edgePct ?? -999);
      }
      return b.prob - a.prob || b.rec.tot - a.rec.tot;
    });
  }, [
    model,
    valMarket,
    effectiveBookPrices,
    onlyPositiveEdge,
    bankrollNum,
    marketOdds,
  ]);

  // Summarize all entered positive-edge value bets across EVERY market
  const bestValueBets = useMemo(() => {
    if (!model.ready) return [];
    const hits = [];
    Object.entries(effectiveBookPrices).forEach(([key, raw]) => {
      const bookOdds = parseOdds(raw);
      if (!bookOdds) return;
      const [mkt, ...rest] = key.split(":");
      const player = rest.join(":");
      const rec = model.players[player];
      if (!rec) return;
      const fairOdds = rec.fairOdds[mkt];
      const prob = rec.probs[mkt] || 0;
      if (!fairOdds) return;
      const edgePct = calcValueEdgePct(bookOdds, fairOdds);
      if (edgePct != null && edgePct >= 5) {
        hits.push({
          mkt,
          rec,
          prob,
          bookOdds,
          fairOdds,
          edgePct,
          kellyStake: calcQuarterKellyStake(prob, bookOdds, bankrollNum),
        });
      }
    });
    return hits.sort((a, b) => b.edgePct - a.edgePct).slice(0, 6);
  }, [model, effectiveBookPrices, bankrollNum]);

  return (
    <section>
      <div className="head" style={{ marginBottom: 8 }}>
        <div>
          <h2>Sportsbet Bet Builder</h2>
          <p className="sub">
            Build multis across Winner, Top 2/3/5/10, Club Leaders, Head-to-Head
            &amp; Over/Unders — or scan for value vs Sportsbet odds.
          </p>
        </div>
      </div>

      <div className="sticky-subtabs">
        <div className="seg" aria-label="Bet Builder view">
          <button
            type="button"
            className={subView === "builder" ? "active" : ""}
            onClick={() => {
              setSubView("builder");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            Multi Builder{legs.length ? ` (${legs.length})` : ""}
          </button>
          <button
            type="button"
            className={subView === "value" ? "active" : ""}
            onClick={() => {
              setSubView("value");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            Odds &amp; Value Finder
            {bestValueBets.length ? ` (${bestValueBets.length})` : ""}
          </button>
        </div>
      </div>

      <div className="bar">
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

      {isCloudMode && !phase2CloudReady && (
        <div className="notice-banner">
          <span>
            Saved Multis are currently stored on this device. Run the updated{" "}
            <code>supabase/schema.sql</code> in Supabase SQL Editor to enable
            live multi-device sync.
          </span>
        </div>
      )}

      {/* ============================================================
          VIEW 1: MULTI BUILDER (QUICK MULTI + MANUAL LEG + SLIP + SAVED)
          ============================================================ */}
      {subView === "builder" && (
        <>
          {/* QUICK MULTI GENERATOR */}
          <CollapsibleCard
            title="Quick Multi Generator"
            subtitle="Pick risk, legs, and market focus to auto-build a model-backed multi."
            badge={`${quickLegs} legs`}
            defaultOpenMobile={false}
            defaultOpenDesktop
            className="qm-card"
            headerRight={
              <div className="bar-group">
                <button
                  type="button"
                  className="btn btn-p btn-sm"
                  disabled={!model.ready}
                  onClick={() => handleGenerateQuickMulti(0)}
                >
                  Generate Multi
                </button>
                {legs.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!model.ready}
                    onClick={() => handleGenerateQuickMulti(quickRoll + 1)}
                  >
                    Re-Roll
                  </button>
                )}
              </div>
            }
          >
            <div className="qm-controls">
              <div className="fg" style={{ marginBottom: 0 }}>
                <label>Risk Level</label>
                <div className="seg" style={{ width: "100%" }}>
                  {[
                    { id: "safe", label: "Safe" },
                    { id: "medium", label: "Medium" },
                    { id: "risky", label: "Risky" },
                  ].map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      style={{ flex: 1 }}
                      className={quickRisk === r.id ? "active" : ""}
                      onClick={() => setQuickRisk(r.id)}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="fg" style={{ marginBottom: 0 }}>
                <label>Number of Legs</label>
                <div className="qm-legs-row">
                  {[2, 3, 4, 5, 6, 8].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`btn btn-sm ${
                        quickLegs === n ? "btn-p" : ""
                      }`}
                      onClick={() => setQuickLegs(n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="fg" style={{ marginBottom: 0 }}>
                <label htmlFor="qmMarketSel">Market Focus</label>
                <select
                  id="qmMarketSel"
                  className="sel"
                  value={quickMarket}
                  onChange={(e) => setQuickMarket(e.target.value)}
                >
                  {QUICK_MARKET_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </CollapsibleCard>

          <div className="bb-grid">
            {/* LEFT: MANUAL LEG BUILDER */}
            <div className="card">
              <div className="ch">
                <div>
                  <h3>1. Add a Multi Leg</h3>
                  <p className="sub">
                    Select any Brownlow market, compare vs model fair odds, and
                    enter Sportsbet odds.
                  </p>
                </div>
              </div>

              <div className="seg bb-mkt-seg">
                <button
                  type="button"
                  className={marketTab === "finish" ? "active" : ""}
                  onClick={() => setMarketTab("finish")}
                >
                  Winner / Top 2–10
                </button>
                <button
                  type="button"
                  className={marketTab === LEG_TYPES.CLUB_TOP ? "active" : ""}
                  onClick={() => setMarketTab(LEG_TYPES.CLUB_TOP)}
                >
                  Club Leader
                </button>
                <button
                  type="button"
                  className={marketTab === LEG_TYPES.H2H ? "active" : ""}
                  onClick={() => setMarketTab(LEG_TYPES.H2H)}
                >
                  Head to Head
                </button>
                <button
                  type="button"
                  className={marketTab === LEG_TYPES.OVER_UNDER ? "active" : ""}
                  onClick={() => setMarketTab(LEG_TYPES.OVER_UNDER)}
                >
                  Over / Under
                </button>
              </div>

              <div className="bb-form">
                {marketTab === "finish" && (
                  <>
                    <div className="fg" style={{ marginBottom: 0 }}>
                      <label>Finishing Position Market</label>
                      <div className="seg" style={{ width: "100%" }}>
                        {FINISH_MARKETS.map((fm) => (
                          <button
                            key={fm.type}
                            type="button"
                            style={{ flex: 1 }}
                            className={finishType === fm.type ? "active" : ""}
                            onClick={() => setFinishType(fm.type)}
                          >
                            {fm.short}
                          </button>
                        ))}
                      </div>
                    </div>
                    <ClubPlayerSelect
                      club={finClub}
                      player={finPlayer}
                      onClubChange={setFinClub}
                      onPlayerChange={setFinPlayer}
                      votesByPlayer={votesByPlayer}
                      ineligible={ineligible}
                      hideIneligible={eligibleOnly}
                      clubLabel="AFL Club"
                      playerLabel="Player"
                    />
                  </>
                )}

                {marketTab === LEG_TYPES.CLUB_TOP && (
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

                {marketTab === LEG_TYPES.H2H && (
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

                {marketTab === LEG_TYPES.OVER_UNDER && (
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

                {/* Live model preview & Fair Odds edge */}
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
                    {draftModelOdds && (
                      <div className="bb-model-row">
                        <span>
                          Model Fair Odds:{" "}
                          <strong>{formatOdds(draftModelOdds.fairOdds)}</strong>{" "}
                          ({Math.round(draftModelOdds.prob * 100)}%)
                        </span>
                        <div className="bar-group" style={{ gap: 6 }}>
                          {draftEdgePct != null && (
                            <span
                              className={`pill ${
                                draftEdgePct >= 5
                                  ? "p-ok"
                                  : draftEdgePct <= -5
                                  ? "p-err"
                                  : "p-no"
                              }`}
                              style={{ fontSize: 11, padding: "2px 7px" }}
                            >
                              {draftEdgePct > 0 ? "+" : ""}
                              {draftEdgePct}% {draftEdgePct >= 5 ? "VALUE" : "Edge"}
                            </span>
                          )}
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: "2px 7px", fontSize: 11 }}
                            onClick={() =>
                              setLegOdds(String(draftModelOdds.fairOdds))
                            }
                          >
                            Use Model Odds
                          </button>
                        </div>
                      </div>
                    )}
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
                        <span className="bb-implied">
                          {impliedPct}% implied
                        </span>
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
                      ? `${legs.length} leg${legs.length === 1 ? "" : "s"} · Combined odds ${formatOdds(combinedOdds)}`
                      : "Add legs on the left or use Quick Multi above."}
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
                    Mix Winner, Top 2/3/5/10, Club Leaders, H2H, and Over/Unders
                    — odds multiply automatically.
                  </p>
                </div>
              ) : (
                <div className="bb-leg-list">
                  {legs.map((leg, idx) => {
                    const ev = evaluateLeg(leg, standings, dec, ineligible);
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
                  <label>Ticket Status</label>
                  <div className="seg" aria-label="Multi ticket status">
                    <button
                      type="button"
                      className={multiStatus === "watchlist" ? "active" : ""}
                      onClick={() => setMultiStatus("watchlist")}
                    >
                      Watchlist
                    </button>
                    <button
                      type="button"
                      className={multiStatus === "placed" ? "active" : ""}
                      onClick={() => setMultiStatus("placed")}
                    >
                      Placed Bet
                    </button>
                  </div>
                </div>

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
                    setMultiStatus("watchlist");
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
                        status: multiStatus,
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
                      : multiStatus === "placed"
                      ? "Save Placed Bet"
                      : "Save to Watchlist"}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* SAVED MULTIS & BANKROLL LEDGER */}
          <div className="card" style={{ marginTop: 16 }}>
            <div className="ch">
              <div>
                <h3>Saved Multis &amp; Bankroll Ledger ({filteredMultis.length})</h3>
                <p className="sub">
                  Live-tracked leg-by-leg against{" "}
                  <strong>
                    {basis === "Consensus"
                      ? "Overall Consensus"
                      : basis === "Official"
                      ? "Official Brownlow Count"
                      : `${basis}'s`}
                  </strong>{" "}
                  standings.
                </p>
              </div>
              <div className="bar-group">
                <div className="seg" aria-label="Filter by ticket status">
                  {[
                    { id: "ALL", label: "All" },
                    { id: "placed", label: `Placed (${ledger.placedCount})` },
                    { id: "watchlist", label: `Watchlist (${ledger.watchCount})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={statusFilter === f.id ? "active" : ""}
                      onClick={() => setStatusFilter(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <div className="seg" aria-label="Filter by mate">
                  <button
                    type="button"
                    className={ownerFilter === "ALL" ? "active" : ""}
                    onClick={() => setOwnerFilter("ALL")}
                  >
                    All ({savedMultis.length})
                  </button>
                  {CONFIG.USERS.map((u) => {
                    const cnt = savedMultis.filter(
                      (m) => m.created_by === u
                    ).length;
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
            </div>

            {/* Bankroll & Exposure Ledger Bar */}
            <div className="bankroll-bar">
              <div className="bankroll-input-box">
                <label htmlFor="seatBankrollInput">
                  {userSeat}&apos;s Brownlow Bankroll ($)
                </label>
                <div className="bb-stake-controls">
                  <input
                    id="seatBankrollInput"
                    type="number"
                    min="0"
                    step="10"
                    className="inp bb-stake-inp"
                    value={bankroll}
                    onChange={(e) => handleBankrollChange(e.target.value)}
                  />
                  {[100, 200, 500].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      className={`btn btn-sm ${
                        bankrollNum === amt ? "btn-p" : ""
                      }`}
                      onClick={() => handleBankrollChange(String(amt))}
                    >
                      ${amt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ledger-grid">
                <div className="ledger-stat">
                  <span className="sub">Placed Exposure</span>
                  <strong>{formatMoney(ledger.placedStake)}</strong>
                  <span className="sub" style={{ fontSize: 11 }}>
                    {ledger.placedCount} ticket
                    {ledger.placedCount === 1 ? "" : "s"}
                    {bankrollNum > 0 ? ` · ${ledger.exposurePct}% of roll` : ""}
                  </span>
                </div>
                <div className="ledger-stat">
                  <span className="sub">Est. Placed Return</span>
                  <strong className="bb-sum-win">
                    {formatMoney(ledger.placedPotential)}
                  </strong>
                  <span className="sub" style={{ fontSize: 11 }}>
                    {ledger.placedOnTrack}/{ledger.placedCount} on track
                  </span>
                </div>
                <div className="ledger-stat">
                  <span className="sub">Watchlist</span>
                  <strong>{ledger.watchCount} drafts</strong>
                  <span className="sub" style={{ fontSize: 11 }}>
                    {formatMoney(ledger.watchStake)} planned
                  </span>
                </div>
                <div className="ledger-stat">
                  <span className="sub">
                    {ledger.hasOfficial ? "Official P&L / ROI" : "Brownlow Night"}
                  </span>
                  {ledger.hasOfficial && ledger.settledCount > 0 ? (
                    <>
                      <strong
                        style={{
                          color:
                            ledger.netPnl >= 0 ? "var(--ok)" : "var(--err)",
                        }}
                      >
                        {ledger.netPnl >= 0 ? "+" : "-"}
                        {formatMoney(Math.abs(ledger.netPnl))}
                      </strong>
                      <span className="sub" style={{ fontSize: 11 }}>
                        ROI{" "}
                        {ledger.roiPct != null
                          ? `${ledger.roiPct > 0 ? "+" : ""}${ledger.roiPct}%`
                          : "—"}
                      </span>
                    </>
                  ) : (
                    <>
                      <strong>Awaiting Count</strong>
                      <span className="sub" style={{ fontSize: 11 }}>
                        Auto-settles on Official Count
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {filteredMultis.length === 0 ? (
              <div className="empty-state" style={{ padding: "24px 12px" }}>
                <p className="sub">
                  No{" "}
                  {statusFilter === "placed"
                    ? "placed "
                    : statusFilter === "watchlist"
                    ? "watchlist "
                    : "saved "}
                  multis yet
                  {ownerFilter !== "ALL" ? ` for ${ownerFilter}` : ""}. Build
                  one above and hit <strong>Save</strong> to track it across the
                  season.
                </p>
              </div>
            ) : (
              <div className="bb-saved-grid">
                {filteredMultis.map((multi) => {
                  const ev = evaluateMulti(multi, standings, dec, ineligible);
                  const isPlaced = multi.status === "placed";
                  const toneCls =
                    ev.summary.tone === "ok"
                      ? "p-ok"
                      : ev.summary.tone === "warn"
                      ? "p-warn"
                      : ev.summary.tone === "info"
                      ? "p-info"
                      : "p-no";

                  return (
                    <article
                      key={multi.id}
                      className={`bb-saved-card ${
                        isPlaced ? "bb-saved-placed" : ""
                      }`}
                    >
                      <div className="bb-saved-head">
                        <div>
                          <div className="bb-saved-title-row">
                            <span className="bb-saved-title">{multi.name}</span>
                            <span
                              className={
                                isPlaced
                                  ? "status-pill-placed"
                                  : "status-pill-watch"
                              }
                            >
                              {isPlaced ? "Placed" : "Watchlist"}
                            </span>
                          </div>
                          <div className="sub" style={{ fontSize: 12 }}>
                            {multi.created_by} ·{" "}
                            {multi.bookmaker || "Sportsbet"} · {ev.evals.length}{" "}
                            leg{ev.evals.length === 1 ? "" : "s"}
                          </div>
                        </div>
                        <span className={`pill ${toneCls}`}>
                          {ev.summary.label}
                        </span>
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

                      {(() => {
                        const legsOpen =
                          openSavedLegs[multi.id] ?? defaultSavedLegsOpen;
                        return (
                          <>
                            <button
                              type="button"
                              className="cl-expand-btn"
                              aria-expanded={legsOpen}
                              onClick={() =>
                                setOpenSavedLegs((prev) => ({
                                  ...prev,
                                  [multi.id]: !legsOpen,
                                }))
                              }
                            >
                              <span>
                                {legsOpen
                                  ? `Hide ${ev.evals.length} leg${
                                      ev.evals.length === 1 ? "" : "s"
                                    }`
                                  : `Show ${ev.evals.length} leg${
                                      ev.evals.length === 1 ? "" : "s"
                                    }`}
                              </span>
                              <span
                                className={`chev ${legsOpen ? "chev-open" : ""}`}
                              >
                                &#9662;
                              </span>
                            </button>

                            {legsOpen && (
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
                                  const isSusp = Boolean(
                                    ineligible?.[mainPlayer]
                                  );

                                  return (
                                    <div
                                      key={leg.id || i}
                                      className="bb-saved-leg"
                                    >
                                      <div className="bb-saved-leg-top">
                                        <button
                                          type="button"
                                          className="link-btn bb-leg-link"
                                          onClick={() =>
                                            mainPlayer &&
                                            onOpenPlayer?.(mainPlayer)
                                          }
                                        >
                                          {club && <ClubBadge code={club} />}
                                          <span>{describeLeg(leg)}</span>
                                          {isSusp && (
                                            <span className="inelig-pill">
                                              INELIGIBLE
                                            </span>
                                          )}
                                        </button>
                                        <span className="bb-saved-odds">
                                          {formatOdds(leg.odds)}
                                        </span>
                                      </div>
                                      <div className="bb-saved-leg-sub">
                                        <span
                                          className="sub"
                                          style={{ fontSize: 11.5 }}
                                        >
                                          {legEval.detail}
                                        </span>
                                        <span
                                          className={`pill bb-pill-${legEval.state}`}
                                          style={{
                                            fontSize: 11,
                                            padding: "2px 7px",
                                          }}
                                        >
                                          {legEval.badge}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </>
                        );
                      })()}

                      {multi.notes && (
                        <div className="bb-saved-notes">{multi.notes}</div>
                      )}

                      <div className="bb-saved-actions">
                        <button
                          type="button"
                          className={`btn btn-sm ${isPlaced ? "" : "btn-ok"}`}
                          onClick={() => handleToggleMultiStatus(multi)}
                        >
                          {isPlaced ? "Move to Watchlist" : "Mark Placed"}
                        </button>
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
                            if (
                              window.confirm(
                                `Delete saved multi "${multi.name}"?`
                              )
                            ) {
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
        </>
      )}

      {/* ============================================================
          VIEW 2: MODEL ODDS & SPORTSBET VALUE FINDER
          ============================================================ */}
      {subView === "value" && (
        <>
          {!model.ready ? (
            <div className="card empty-state">
              <h3>No confirmed votes yet</h3>
              <p className="sub">
                Confirm votes in Fixtures (or load Full Season sample data in
                Admin) to generate 1,500-trial Brownlow fair odds and scan for
                Sportsbet value.
              </p>
            </div>
          ) : (
            <>
              {bestValueBets.length > 0 && (
                <div className="card" style={{ marginBottom: 16 }}>
                  <div className="ch">
                    <div>
                      <h3>Top Value Bets Found (+5% Edge vs Model)</h3>
                      <p className="sub">
                        Where Sportsbet is paying more than our Consensus model
                        fair odds (¼-Kelly sized to {formatMoney(bankrollNum)}{" "}
                        bankroll).
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-p btn-sm"
                      onClick={() => handleBuildValueMulti(bestValueBets.length)}
                    >
                      Auto-Build +EV Value Multi
                    </button>
                  </div>
                  <div className="val-hits-grid">
                    {bestValueBets.map((hit) => (
                      <div
                        key={`${hit.mkt}-${hit.rec.p}`}
                        className="val-hit-card"
                      >
                        <div className="val-hit-top">
                          <span className="bb-leg-type">
                            {legTypeLabel(hit.mkt)}
                          </span>
                          <span className="pill p-ok">
                            +{hit.edgePct}% VALUE
                          </span>
                        </div>
                        <div className="val-hit-who">
                          <ClubBadge code={hit.rec.c} />
                          <strong>{hit.rec.p}</strong>
                        </div>
                        <div className="sub" style={{ fontSize: 12 }}>
                          Sportsbet <strong>{formatOdds(hit.bookOdds)}</strong>{" "}
                          vs Model <strong>{formatOdds(hit.fairOdds)}</strong>
                          {hit.kellyStake > 0 && (
                            <>
                              {" "}
                              ·{" "}
                              <span className="kelly-val">
                                ¼-Kelly {formatMoney(hit.kellyStake)}
                              </span>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-p btn-sm"
                          style={{ marginTop: 6 }}
                          onClick={() => {
                            addLegObject({
                              type: hit.mkt,
                              club: hit.rec.c,
                              player: hit.rec.p,
                              odds: hit.bookOdds,
                            });
                          }}
                        >
                          + Add to Multi
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="card">
                <div className="ch">
                  <div>
                    <h3>Model Fair Odds vs Sportsbet</h3>
                    <p className="sub">
                      Simulated from 1,500 Monte Carlo trials through Round{" "}
                      {model.lastR}. Enter Sportsbet&apos;s live price — saved
                      automatically for all 4 mates ({savedOddsCount} price
                      {savedOddsCount === 1 ? "" : "s"} synced).
                    </p>
                  </div>
                  <div className="bar-group">
                    <div className="val-bankroll-mini">
                      <label htmlFor="valBankrollInput">Bankroll $</label>
                      <input
                        id="valBankrollInput"
                        type="number"
                        min="0"
                        step="10"
                        className="inp val-odds-inp"
                        value={bankroll}
                        onChange={(e) => handleBankrollChange(e.target.value)}
                      />
                    </div>
                    <label className="elig-toggle">
                      <input
                        type="checkbox"
                        checked={onlyPositiveEdge}
                        onChange={(e) => setOnlyPositiveEdge(e.target.checked)}
                      />
                      <span>Value Only (+5%)</span>
                    </label>
                  </div>
                </div>

                <div className="seg bb-mkt-seg">
                  {VALUE_MARKET_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={valMarket === opt.id ? "active" : ""}
                      onClick={() => setValMarket(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div style={{ overflowX: "auto" }}>
                  <table className="tbl val-tbl">
                    <thead>
                      <tr>
                        <th>Player</th>
                        <th className="r">Votes / Pace</th>
                        <th className="r">Model %</th>
                        <th className="r">Fair Odds</th>
                        <th className="r">Sportsbet ($)</th>
                        <th className="r">Edge</th>
                        <th className="r" title="Quarter-Kelly suggested stake">
                          ¼-Kelly
                        </th>
                        <th className="r">Multi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {valueRows.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="sub"
                            style={{ textAlign: "center", padding: 18 }}
                          >
                            {onlyPositiveEdge
                              ? "Enter Sportsbet odds in the column above to surface +5% value bets."
                              : "No contenders available for this market yet."}
                          </td>
                        </tr>
                      ) : (
                        valueRows.map((row) => {
                          const edgeCls =
                            row.edgePct == null
                              ? "p-no"
                              : row.edgePct >= 5
                              ? "p-ok"
                              : row.edgePct <= -5
                              ? "p-err"
                              : "p-warn";
                          return (
                            <tr key={row.priceKey}>
                              <td>
                                <button
                                  type="button"
                                  className="link-btn"
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 6,
                                    fontWeight: 700,
                                  }}
                                  onClick={() => onOpenPlayer?.(row.rec.p)}
                                >
                                  <ClubBadge code={row.rec.c} />
                                  <span className="name-full">{row.rec.p}</span>
                                  <span className="name-short">
                                    {shortPlayerName(row.rec.p)}
                                  </span>
                                </button>
                              </td>
                              <td className="r" style={{ color: "var(--mut)" }}>
                                <strong>{formatVotes(row.rec.tot, dec)}</strong>{" "}
                                / {formatVotes(row.rec.pace, true)}
                              </td>
                              <td className="r">
                                {(row.prob * 100).toFixed(1)}%
                              </td>
                              <td className="r">
                                <strong>
                                  {row.fairOdds
                                    ? formatOdds(row.fairOdds)
                                    : "—"}
                                </strong>
                              </td>
                              <td className="r">
                                <div className="val-odds-cell">
                                  <input
                                    type="number"
                                    step="0.05"
                                    min="1.01"
                                    className="inp val-odds-inp"
                                    placeholder={
                                      row.fairOdds
                                        ? row.fairOdds.toFixed(2)
                                        : "—"
                                    }
                                    value={row.rawBook}
                                    aria-label={`Sportsbet odds for ${row.rec.p}`}
                                    onChange={(e) =>
                                      setDraftOddsInputs((prev) => ({
                                        ...prev,
                                        [row.priceKey]: e.target.value,
                                      }))
                                    }
                                    onBlur={(e) =>
                                      handleOddsBlur(
                                        row.priceKey,
                                        e.target.value
                                      )
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.currentTarget.blur();
                                      }
                                    }}
                                  />
                                  {row.updatedBy && (
                                    <span className="val-by">
                                      by {row.updatedBy}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="r">
                                {row.edgePct != null ? (
                                  <span
                                    className={`pill ${edgeCls}`}
                                    style={{ fontSize: 11, padding: "2px 7px" }}
                                  >
                                    {row.edgePct > 0 ? "+" : ""}
                                    {row.edgePct}%
                                  </span>
                                ) : (
                                  <span style={{ color: "var(--mut)" }}>—</span>
                                )}
                              </td>
                              <td className="r">
                                {row.kellyStake > 0 ? (
                                  <span className="kelly-val">
                                    {formatMoney(row.kellyStake)}
                                  </span>
                                ) : (
                                  <span style={{ color: "var(--mut)" }}>—</span>
                                )}
                              </td>
                              <td className="r">
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => {
                                    const useOdds =
                                      row.bookOdds || row.fairOdds || 2.0;
                                    addLegObject({
                                      type: valMarket,
                                      club: row.rec.c,
                                      player: row.rec.p,
                                      odds: useOdds,
                                    });
                                  }}
                                >
                                  + Multi
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {/* Sportsbet-Style Floating Multi Slip Bar */}
      {legs.length > 0 && !slipDrawerOpen && (
        <div className="fab-bar">
          <button
            type="button"
            className="fab-pill fab-slip"
            onClick={() => setSlipDrawerOpen(true)}
          >
            <span className="fab-slip-count">{legs.length}</span>
            <span>
              Leg{legs.length === 1 ? "" : "s"} ·{" "}
              <strong>{formatOdds(combinedOdds)}</strong>
            </span>
            <span className="fab-slip-cta">View Slip &#9650;</span>
          </button>
        </div>
      )}

      {/* Quick Multi Slip Drawer */}
      {slipDrawerOpen && (
        <div
          className="bd bd-sheet"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSlipDrawerOpen(false);
          }}
        >
          <div
            className="mod mod-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Active Sportsbet Multi Slip"
          >
            <div className="sheet-handle" aria-hidden="true" />
            <div className="mod-head">
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                  Sportsbet Multi Slip ({legs.length})
                </h3>
                <div className="sub" style={{ fontSize: 12 }}>
                  Combined {formatOdds(combinedOdds)} · Est. Return{" "}
                  <strong className="bb-sum-win">
                    {formatMoney(projectedReturn)}
                  </strong>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setSlipDrawerOpen(false)}
                aria-label="Close slip drawer"
              >
                &times;
              </button>
            </div>

            {legs.length === 0 ? (
              <p className="sub" style={{ padding: "16px 0", textAlign: "center" }}>
                Your multi slip is empty.
              </p>
            ) : (
              <>
                <div className="fg" style={{ marginBottom: 10 }}>
                  <label htmlFor="drawerMultiName">Multi Name</label>
                  <input
                    id="drawerMultiName"
                    type="text"
                    className="inp"
                    placeholder={`${userSeat}'s ${legs.length}-Leg Multi`}
                    value={multiName}
                    onChange={(e) => setMultiName(e.target.value)}
                  />
                </div>

                <div className="bb-leg-list" style={{ marginBottom: 10 }}>
                  {legs.map((leg, idx) => {
                    const ev = evaluateLeg(leg, standings, dec, ineligible);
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
                        </div>
                        <div className="bb-leg-right">
                          <div className="bb-mini-odds">
                            <span>$</span>
                            <input
                              type="number"
                              step="0.01"
                              min="1.01"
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

                <div className="bb-totals" style={{ marginTop: 0 }}>
                  <div className="bb-stake-row">
                    <label>Status</label>
                    <div className="seg">
                      <button
                        type="button"
                        className={multiStatus === "watchlist" ? "active" : ""}
                        onClick={() => setMultiStatus("watchlist")}
                      >
                        Watchlist
                      </button>
                      <button
                        type="button"
                        className={multiStatus === "placed" ? "active" : ""}
                        onClick={() => setMultiStatus("placed")}
                      >
                        Placed
                      </button>
                    </div>
                  </div>
                  <div className="bb-stake-row" style={{ marginBottom: 0 }}>
                    <label htmlFor="drawerStake">Stake ($)</label>
                    <div className="bb-stake-controls">
                      <input
                        id="drawerStake"
                        type="number"
                        min="0"
                        step="1"
                        className="inp bb-stake-inp"
                        value={stake}
                        onChange={(e) => setStake(e.target.value)}
                      />
                      {[10, 25, 50].map((amt) => (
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
                </div>

                <div className="bb-slip-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setLegs([]);
                      setSlipDrawerOpen(false);
                    }}
                  >
                    Clear
                  </button>
                  <div className="bar-group">
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        handleCopySlip({
                          name:
                            multiName.trim() ||
                            `${userSeat}'s ${legs.length}-Leg Multi`,
                          created_by: userSeat,
                          bookmaker: "Sportsbet",
                          stake: stakeNum,
                          status: multiStatus,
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
                      disabled={saving}
                      onClick={async () => {
                        await handleSaveMulti();
                        setSlipDrawerOpen(false);
                      }}
                    >
                      {saving
                        ? "Saving..."
                        : multiStatus === "placed"
                        ? "Save Placed"
                        : "Save Multi"}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
