import { useEffect, useMemo, useRef, useState } from "react";
import roster2027 from "../../data/afl_roster_2027.json";
import { getClubSwatch, playDailyCardClash } from "../../lib/cardsService";
import {
  playClashRound,
  playClashVictory,
  playErrorBuzz,
  playSquadSlot,
  playUiClick,
} from "../../lib/cardsSoundEngine";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import "./cards.css";

const ROSTER_PLAYERS = Array.isArray(roster2027?.players)
  ? roster2027.players
  : [];

const CLASH_SLOTS = [
  { idx: 0, pos: "DEF", label: "Defender" },
  { idx: 1, pos: "MID", label: "Midfielder 1" },
  { idx: 2, pos: "MID", label: "Midfielder 2" },
  { idx: 3, pos: "FWD", label: "Forward" },
  { idx: 4, pos: "RUC", label: "Ruck" },
];

function normPos(pos) {
  const p = String(pos || "MID").trim().toUpperCase();
  if (p.includes("RUC")) return "RUC";
  if (p.includes("DEF")) return "DEF";
  if (p.includes("FWD")) return "FWD";
  return "MID";
}

function foilBonus(variant) {
  if (variant === "gold_holo") return 4;
  if (variant === "silver_foil") return 2;
  return 0;
}

function shortSurname(fullName) {
  const parts = String(fullName || "").trim().split(/\s+/);
  return parts.length <= 1 ? fullName : parts[parts.length - 1];
}

export function DailyCardClashView({
  playerId,
  summary,
  onClashComplete,
  onOpenPacks,
  onToast,
}) {
  const collection = useMemo(
    () => summary?.collection || {},
    [summary?.collection]
  );
  const dailyClashToday = summary?.dailyClashToday || null;
  const opponent = summary?.dailyClashOpponent || null;

  const ownedPlayers = useMemo(() => {
    const out = [];
    for (const p of ROSTER_PLAYERS) {
      const entry = collection[p.id];
      if (!entry || entry.totalPulled < 1) continue;
      const variant = entry.variant || "base";
      out.push({
        ...p,
        posNorm: normPos(p.pos),
        variant,
        foilBonus: foilBonus(variant),
        basePower: p.ovr + foilBonus(variant),
      });
    }
    out.sort((a, b) => b.basePower - a.basePower || b.ovr - a.ovr);
    return out;
  }, [collection]);

  const ownedById = useMemo(() => {
    const m = new Map();
    for (const p of ownedPlayers) m.set(p.id, p);
    return m;
  }, [ownedPlayers]);

  const [lineup, setLineup] = useState([null, null, null, null, null]);
  const [pickingSlotIdx, setPickingSlotIdx] = useState(null);
  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [battleResult, setBattleResult] = useState(null);
  const [revealedRounds, setRevealedRounds] = useState(0);
  const timersRef = useRef([]);

  useEffect(
    () => () => {
      for (const t of timersRef.current) window.clearTimeout(t);
      timersRef.current = [];
    },
    []
  );

  const usedSet = useMemo(
    () => new Set(lineup.filter(Boolean)),
    [lineup]
  );

  const handleAutoPick = () => {
    if (ownedPlayers.length < 5) {
      playErrorBuzz();
      onToast?.("You need at least 5 owned cards to play Daily Clash!", "info");
      return;
    }
    hapticTap(8);
    playSquadSlot();
    const picked = [null, null, null, null, null];
    const used = new Set();

    // First pass: best position-matched card for each slot
    for (const slot of CLASH_SLOTS) {
      const match = ownedPlayers.find(
        (p) => !used.has(p.id) && p.posNorm === slot.pos
      );
      if (match) {
        picked[slot.idx] = match.id;
        used.add(match.id);
      }
    }
    // Second pass: highest power remaining
    for (const slot of CLASH_SLOTS) {
      if (picked[slot.idx]) continue;
      const fallback = ownedPlayers.find((p) => !used.has(p.id));
      if (fallback) {
        picked[slot.idx] = fallback.id;
        used.add(fallback.id);
      }
    }
    setLineup(picked);
  };

  const handleSelectCard = (slotIdx, cardId) => {
    hapticTap(6);
    playSquadSlot();
    setLineup((prev) => {
      const next = [...prev];
      const existingIdx = next.indexOf(cardId);
      if (existingIdx !== -1 && existingIdx !== slotIdx) {
        next[existingIdx] = next[slotIdx];
      }
      next[slotIdx] = cardId;
      return next;
    });
    setPickingSlotIdx(null);
    setSearch("");
  };

  const handleClash = async () => {
    if (submitting || lineup.some((id) => !id)) return;
    setSubmitting(true);
    setError("");
    hapticTap([10, 18, 12]);
    try {
      const res = await playDailyCardClash(playerId, lineup, opponent?.dateKey || "");
      setBattleResult(res);
      setRevealedRounds(0);
      for (const t of timersRef.current) window.clearTimeout(t);
      timersRef.current = [];

      // Staggered 5-round clash reveal with audio
      (res.rounds || []).forEach((rd, idx) => {
        const tid = window.setTimeout(() => {
          setRevealedRounds(idx + 1);
          playClashRound(rd.outcome);
          hapticTap(rd.outcome === "win" ? 10 : 5);
        }, (idx + 1) * 340);
        timersRef.current.push(tid);
      });

      const finalTid = window.setTimeout(() => {
        playClashVictory(Boolean(res.wonMatch));
        if (res.wonMatch) fireConfetti();
        onClashComplete?.(res);
      }, 5 * 340 + 220);
      timersRef.current.push(finalTid);
    } catch (err) {
      playErrorBuzz();
      setError(err?.message || "Could not start Daily 5-Card Clash.");
    } finally {
      setSubmitting(false);
    }
  };

  const pickerCandidates = useMemo(() => {
    if (pickingSlotIdx == null) return [];
    const slotPos = CLASH_SLOTS[pickingSlotIdx]?.pos;
    const q = search.trim().toLowerCase();
    return ownedPlayers
      .filter((p) => {
        if (!q) return true;
        return `${p.name} ${p.club} ${p.posNorm}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aMatch = a.posNorm === slotPos ? 2 : 0;
        const bMatch = b.posNorm === slotPos ? 2 : 0;
        return b.basePower + bMatch - (a.basePower + aMatch);
      });
  }, [pickingSlotIdx, ownedPlayers, search]);

  const lineupReady = lineup.every(Boolean);
  const showCompletedBanner = Boolean(dailyClashToday && !battleResult);

  return (
    <div className="clash-wrap">
      <div className="clash-header-card">
        <div>
          <div className="arc-kicker">DAILY MINI-GAME · 1 PER DAY</div>
          <h3 style={{ margin: "2px 0 4px", fontSize: 18, fontWeight: 900 }}>
            ⚔️ 5-Card Clash vs {opponent?.rivalName || "AFL Rivals"}
          </h3>
          <div className="sub" style={{ fontSize: 12.5 }}>
            Pick 5 owned cards · OVR + Foil (+2 Silver / +4 Gold) + Position Match (+2) · Earn up to{" "}
            <strong>100 🪙 Draft Tokens</strong> daily!
          </div>
        </div>
        {!showCompletedBanner && !battleResult && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={handleAutoPick}
              disabled={ownedPlayers.length < 5}
            >
              ⚡ Auto-Pick Best 5
            </button>
            <button
              type="button"
              className="btn btn-p btn-sm"
              onClick={handleClash}
              disabled={!lineupReady || submitting}
            >
              {submitting ? "Clashing…" : "⚔️ Clash Now!"}
            </button>
          </div>
        )}
      </div>

      {error && <div className="err">{error}</div>}

      {ownedPlayers.length < 5 && !showCompletedBanner && !battleResult ? (
        <div className="clash-empty-card">
          <div style={{ fontSize: 32, marginBottom: 6 }}>🃏</div>
          <strong>Need 5 Owned Cards to Enter</strong>
          <p className="sub" style={{ fontSize: 13, margin: "6px auto 12px", maxWidth: 380 }}>
            You currently own {ownedPlayers.length}/5 cards. Open a couple of packs to build your 5-card clash squad!
          </p>
          {onOpenPacks && (
            <button type="button" className="btn btn-p btn-sm" onClick={onOpenPacks}>
              📦 Open Packs
            </button>
          )}
        </div>
      ) : showCompletedBanner ? (
        <div className="clash-done-card">
          <div style={{ fontSize: 34 }}>
            {dailyClashToday.wins > dailyClashToday.losses ? "🏆" : "⚔️"}
          </div>
          <h4 style={{ margin: "6px 0 4px", fontSize: 17, fontWeight: 900 }}>
            Today&apos;s Clash Complete!
          </h4>
          <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4 }}>
            {dailyClashToday.wins}W – {dailyClashToday.losses}L
            {dailyClashToday.draws > 0 ? ` – ${dailyClashToday.draws}D` : ""} ·{" "}
            <span style={{ color: "#d97706" }}>
              +{dailyClashToday.tokensEarned} 🪙 Earned
            </span>
          </div>
          <div className="sub" style={{ fontSize: 12.5 }}>
            A fresh AI Rival Lineup arrives tomorrow at midnight (Melbourne time).
          </div>
        </div>
      ) : battleResult ? (
        <div className="clash-results-wrap">
          <div className="clash-rounds-grid">
            {(battleResult.rounds || []).map((rd, idx) => {
              const isRevealed = idx < revealedRounds;
              const uSwatch = getClubSwatch(rd.userCard.club);
              const oSwatch = getClubSwatch(rd.opponentCard.club);
              return (
                <div
                  key={rd.round}
                  className={`clash-round-card ${
                    isRevealed ? `is-revealed is-${rd.outcome}` : "is-pending"
                  }`}
                >
                  <div className="clash-round-head">
                    <span>R{rd.round} · {rd.slotPos}</span>
                    {isRevealed && (
                      <span className={`clash-outcome-pill is-${rd.outcome}`}>
                        {rd.outcome === "win"
                          ? "WIN +15🪙"
                          : rd.outcome === "draw"
                            ? "DRAW"
                            : "LOSS"}
                      </span>
                    )}
                  </div>

                  <div className="clash-duel-row">
                    <div className="clash-duel-side">
                      <span
                        className="clash-duel-bar"
                        style={{ background: uSwatch.primary }}
                      />
                      <div className="clash-duel-name">
                        {shortSurname(rd.userCard.name)}
                      </div>
                      <div className="clash-duel-power">
                        {rd.userCard.power} PWR
                      </div>
                      <div className="clash-duel-sub">
                        {rd.userCard.ovr}
                        {rd.userCard.foilBonus > 0 ? `+${rd.userCard.foilBonus}✨` : ""}
                        {rd.userCard.posBonus > 0 ? `+2pos` : ""}
                      </div>
                    </div>

                    <div className="clash-vs-tag">VS</div>

                    <div className="clash-duel-side is-opp">
                      <span
                        className="clash-duel-bar"
                        style={{ background: oSwatch.primary }}
                      />
                      <div className="clash-duel-name">
                        {isRevealed ? shortSurname(rd.opponentCard.name) : "???"}
                      </div>
                      <div className="clash-duel-power">
                        {isRevealed ? `${rd.opponentCard.power} PWR` : "—"}
                      </div>
                      <div className="clash-duel-sub">
                        {isRevealed ? `${rd.opponentCard.club} · ${rd.opponentCard.ovr}` : "Rival"}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {revealedRounds >= 5 && (
            <div className={`clash-final-banner ${battleResult.wonMatch ? "is-win" : ""}`}>
              <div>
                <strong>
                  {battleResult.wonMatch ? "🏆 VICTORY!" : "⚔️ FULL TIME"} ·{" "}
                  {battleResult.wins}W – {battleResult.losses}L
                  {battleResult.draws > 0 ? ` – ${battleResult.draws}D` : ""}
                </strong>
                <div className="sub" style={{ fontSize: 12.5 }}>
                  {battleResult.wonMatch
                    ? "Includes +25 🪙 Match Victory Bonus!"
                    : "Earned tokens for every round won (min 10 🪙)."}
                </div>
              </div>
              <div className="cards-token-pill">
                +{battleResult.tokensEarned} 🪙 Draft Tokens
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="clash-lineup-grid">
          {CLASH_SLOTS.map((slot) => {
            const cid = lineup[slot.idx];
            const card = cid ? ownedById.get(cid) : null;
            const swatch = card ? getClubSwatch(card.club) : null;
            const posMatch = card && card.posNorm === slot.pos;
            const totalPower = card ? card.basePower + (posMatch ? 2 : 0) : 0;

            return (
              <button
                key={slot.idx}
                type="button"
                className={`clash-slot-card ${card ? "is-filled" : "is-empty"}`}
                onClick={() => {
                  playUiClick();
                  setPickingSlotIdx(slot.idx);
                  setSearch("");
                }}
              >
                <div className="clash-slot-pos">{slot.pos}</div>
                {card ? (
                  <>
                    <div
                      className="clash-slot-bar"
                      style={{
                        background: `linear-gradient(90deg, ${swatch.primary}, ${swatch.accent})`,
                      }}
                    />
                    <div className="clash-slot-pwr">{totalPower} PWR</div>
                    <div className="clash-slot-name">{card.name}</div>
                    <div className="clash-slot-meta">
                      {card.club} · {card.ovr} OVR
                      {card.foilBonus > 0 ? ` · +${card.foilBonus}✨` : ""}
                      {posMatch ? " · +2 Pos" : ""}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="clash-slot-plus">+</div>
                    <div className="clash-slot-hint">Pick {slot.label}</div>
                  </>
                )}
              </button>
            );
          })}
        </div>
      )}

      {pickingSlotIdx != null && (
        <div
          className="cards-modal-backdrop"
          style={{ zIndex: 1450 }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPickingSlotIdx(null);
          }}
        >
          <div className="cards-modal-card b22-picker-modal" role="dialog" aria-modal="true">
            <div className="cards-modal-head">
              <div>
                <h3 style={{ margin: 0, fontSize: 16 }}>
                  Pick {CLASH_SLOTS[pickingSlotIdx].label} ({CLASH_SLOTS[pickingSlotIdx].pos} = +2 PWR)
                </h3>
                <div className="sub" style={{ fontSize: 12 }}>
                  Sorted by total Clash Power for this slot
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setPickingSlotIdx(null)}
              >
                &times;
              </button>
            </div>
            <div className="b22-picker-controls">
              <input
                type="search"
                className="binder-search"
                placeholder="Search owned players…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="b22-picker-list">
              {pickerCandidates.slice(0, 60).map((p) => {
                const posMatch = p.posNorm === CLASH_SLOTS[pickingSlotIdx].pos;
                const pwr = p.basePower + (posMatch ? 2 : 0);
                const inUse = usedSet.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`b22-picker-row ${inUse ? "is-assigned" : ""}`}
                    onClick={() => handleSelectCard(pickingSlotIdx, p.id)}
                  >
                    <span className="b22-picker-ovr">{pwr}</span>
                    <span className="b22-picker-info">
                      <strong>{p.name}</strong>
                      <span className="sub">
                        {p.club} · {p.posNorm} · {p.ovr} OVR
                        {p.foilBonus > 0 ? ` (+${p.foilBonus} Foil)` : ""}
                        {posMatch ? " (+2 Pos)" : ""}
                      </span>
                    </span>
                    {inUse && <span className="b22-picker-tag">In Lineup</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
