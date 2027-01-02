import { useEffect, useMemo, useRef, useState } from "react";
import roster2027 from "../../data/afl_roster_2027.json";
import { getClubSwatch, playDailyCardClash } from "../../lib/cardsService";
import {
  playClashRound,
  playClashVictory,
  playErrorBuzz,
  playRewardFanfare,
  playSquadSlot,
  playUiClick,
} from "../../lib/cardsSoundEngine";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import { MiniGuernseyCard, MiniGuernseyIcon } from "./MiniGuernseyCard";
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

const CAPTAIN_BONUS = 4;

function normPos(pos) {
  const p = String(pos || "MID").trim().toUpperCase();
  if (p.includes("RUC")) return "RUC";
  if (p.includes("DEF")) return "DEF";
  if (p.includes("FWD")) return "FWD";
  return "MID";
}

function foilBonus(variant, twistId = "") {
  if (twistId === "foil_frenzy") {
    if (variant === "gold_holo") return 9;
    if (variant === "silver_foil") return 5;
    return 0;
  }
  if (variant === "gold_holo") return 4;
  if (variant === "silver_foil") return 2;
  return 0;
}

function twistCardBonus(card, twistId = "") {
  if (!card || !twistId) return 0;
  if (twistId === "rare_surge" && card.rarity === "rare") return 5;
  if (twistId === "epic_charge" && card.rarity === "epic") return 6;
  if (
    twistId === "underdog_rise" &&
    (card.rarity === "common" || card.rarity === "uncommon")
  ) {
    return 8;
  }
  if (twistId === "superstar_stage" && Number(card.ovr) >= 85) return 4;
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
  const modifiers = opponent?.modifiers || null;
  const boostedClub = modifiers?.clubBoost?.club || "";
  const boostedClubBonus = modifiers?.clubBoost?.bonus || 0;
  const twist = modifiers?.twist || null;
  const twistId = twist?.id || "";
  const posMatchPts = twistId === "tactical_lock" ? 5 : 2;

  const ownedPlayers = useMemo(() => {
    const out = [];
    for (const p of ROSTER_PLAYERS) {
      const entry = collection[p.id];
      if (!entry || entry.totalPulled < 1) continue;
      const variant = entry.variant || "base";
      const fBonus = foilBonus(variant, twistId);
      const cBonus = boostedClub && p.club === boostedClub ? boostedClubBonus : 0;
      const tBonus = twistCardBonus(p, twistId);
      out.push({
        ...p,
        posNorm: normPos(p.pos),
        variant,
        foilBonus: fBonus,
        clubBoostBonus: cBonus,
        twistBonus: tBonus,
        basePower: p.ovr + fBonus + cBonus + tBonus,
      });
    }
    out.sort((a, b) => b.basePower - a.basePower || b.ovr - a.ovr);
    return out;
  }, [collection, boostedClub, boostedClubBonus, twistId]);

  const collectorBonus = Math.min(5, Math.floor(ownedPlayers.length / 50));

  const ownedById = useMemo(() => {
    const m = new Map();
    for (const p of ownedPlayers) m.set(p.id, p);
    return m;
  }, [ownedPlayers]);

  const [lineup, setLineup] = useState([null, null, null, null, null]);
  // #7 — Tactical Captain (+4 PWR) + 1-tap Slot Swap
  const [captainIdx, setCaptainIdx] = useState(0);
  const [swapFromIdx, setSwapFromIdx] = useState(null);
  const [pickingSlotIdx, setPickingSlotIdx] = useState(null);
  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [battleResult, setBattleResult] = useState(null);
  const [revealedRounds, setRevealedRounds] = useState(0);
  const [showGuide, setShowGuide] = useState(false);
  const timersRef = useRef([]);

  useEffect(
    () => () => {
      for (const t of timersRef.current) window.clearTimeout(t);
      timersRef.current = [];
    },
    []
  );

  const usedSet = useMemo(() => new Set(lineup.filter(Boolean)), [lineup]);

  const clubCounts = useMemo(() => {
    const counts = {};
    for (const cid of lineup) {
      const p = cid ? ownedById.get(cid) : null;
      if (p?.club) counts[p.club] = (counts[p.club] || 0) + 1;
    }
    return counts;
  }, [lineup, ownedById]);

  const activeSynergies = useMemo(
    () =>
      Object.entries(clubCounts)
        .filter(([, cnt]) => cnt >= 2)
        .map(([club, cnt]) => ({
          club,
          cnt,
          bonus: cnt >= 3 ? 4 : 2,
          name: getClubSwatch(club).name,
        })),
    [clubCounts]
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

    for (const slot of CLASH_SLOTS) {
      let best = null;
      let bestScore = -1;
      for (const p of ownedPlayers) {
        if (used.has(p.id)) continue;
        const posPts = p.posNorm === slot.pos ? posMatchPts : 0;
        const score = p.basePower + posPts;
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
      if (best) {
        picked[slot.idx] = best.id;
        used.add(best.id);
      }
    }

    // Smart Captain default: place +4 PWR on the tightest losing/drawn matchup that it flips into a win!
    let bestCapIdx = 0;
    if (Array.isArray(opponent?.lineup) && opponent.lineup.length === 5) {
      const cCounts = {};
      picked.forEach((cid) => {
        const card = cid ? ownedById.get(cid) : null;
        if (card?.club) cCounts[card.club] = (cCounts[card.club] || 0) + 1;
      });
      let bestSwingGap = -999;
      CLASH_SLOTS.forEach((slot) => {
        const card = picked[slot.idx] ? ownedById.get(picked[slot.idx]) : null;
        const opp = opponent.lineup[slot.idx];
        if (!card || !opp) return;
        const posPts = card.posNorm === slot.pos ? posMatchPts : 0;
        const syn = (cCounts[card.club] || 1) >= 3 ? 4 : (cCounts[card.club] || 1) >= 2 ? 2 : 0;
        const rawGap = card.basePower + posPts + syn + collectorBonus - opp.power;
        if (rawGap <= 0 && rawGap + CAPTAIN_BONUS > 0 && rawGap > bestSwingGap) {
          bestSwingGap = rawGap;
          bestCapIdx = slot.idx;
        }
      });
    }

    setLineup(picked);
    setCaptainIdx(bestCapIdx);
    setSwapFromIdx(null);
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
    setSwapFromIdx(null);
    setSearch("");
  };

  const handleSwapClick = (slotIdx, e) => {
    e?.stopPropagation?.();
    hapticTap(6);
    playUiClick();
    if (swapFromIdx == null) {
      setSwapFromIdx(slotIdx);
      return;
    }
    if (swapFromIdx === slotIdx) {
      setSwapFromIdx(null);
      return;
    }
    playSquadSlot();
    setLineup((prev) => {
      const next = [...prev];
      const tmp = next[swapFromIdx];
      next[swapFromIdx] = next[slotIdx];
      next[slotIdx] = tmp;
      return next;
    });
    setSwapFromIdx(null);
  };

  const handleClash = async () => {
    if (submitting || lineup.some((id) => !id)) return;
    setSubmitting(true);
    setError("");
    setSwapFromIdx(null);
    hapticTap([10, 18, 12]);
    try {
      const res = await playDailyCardClash(
        playerId,
        lineup,
        opponent?.dateKey || "",
        captainIdx
      );
      setBattleResult(res);
      setRevealedRounds(0);
      for (const t of timersRef.current) window.clearTimeout(t);
      timersRef.current = [];

      (res.rounds || []).forEach((rd, idx) => {
        const tid = window.setTimeout(() => {
          setRevealedRounds(idx + 1);
          playClashRound(rd.outcome);
          hapticTap(rd.outcome === "win" ? 10 : 5);
        }, (idx + 1) * 320);
        timersRef.current.push(tid);
      });

      const finalTid = window.setTimeout(() => {
        if (res.cleanSweep) {
          playRewardFanfare();
          fireConfetti();
        } else {
          playClashVictory(Boolean(res.wonMatch));
          if (res.wonMatch) fireConfetti();
        }
        onClashComplete?.(res);
      }, 5 * 320 + 220);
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
        return `${p.name} ${p.club} ${p.posNorm} ${p.rarity}`.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        const aMatch = a.posNorm === slotPos ? posMatchPts : 0;
        const bMatch = b.posNorm === slotPos ? posMatchPts : 0;
        return b.basePower + bMatch - (a.basePower + aMatch);
      });
  }, [pickingSlotIdx, ownedPlayers, search, posMatchPts]);

  const lineupReady = lineup.every(Boolean);
  const showCompletedBanner = Boolean(dailyClashToday && !battleResult);
  const boostedSwatch = boostedClub ? getClubSwatch(boostedClub) : null;

  return (
    <div className="clash-wrap">
      {/* #2 — Sleek Single-Bar Header */}
      <div className="mg-slim-header">
        <div className="mg-slim-title-block">
          <strong className="mg-slim-title">
            ⚔️ 5-Card Clash{" "}
            <span className="mg-slim-vs">vs {opponent?.rivalName || "AFL Rivals"}</span>
          </strong>
          <span className="mg-slim-meta">
            1/Day · Up to 125 🪙 + Sweep Pack · Pick 1 Captain (+{CAPTAIN_BONUS} PWR)
          </span>
        </div>
        <div className="mg-slim-actions">
          <button
            type="button"
            className={`btn btn-sm ${showGuide ? "btn-p" : ""}`}
            onClick={() => {
              hapticTap(5);
              setShowGuide((v) => !v);
            }}
            title="Rules, Boosts & Rewards"
          >
            ? Rules
          </button>
          {!showCompletedBanner && !battleResult && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleAutoPick}
                disabled={ownedPlayers.length < 5}
              >
                ⚡ Auto-Pick
              </button>
              <button
                type="button"
                className="btn btn-p btn-sm"
                onClick={handleClash}
                disabled={!lineupReady || submitting}
              >
                {submitting ? "Clashing…" : "⚔️ Clash Now!"}
              </button>
            </>
          )}
        </div>
      </div>

      {showGuide && (
        <div className="chem-guide-box">
          <div className="chem-guide-head">
            <strong>ⓘ Daily 5-Card Clash · Rules &amp; Boosts</strong>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowGuide(false)}
            >
              Hide
            </button>
          </div>
          <p className="chem-guide-intro">
            Each card duels 1-on-1 in its slot (DEF, MID, MID, FWD, RUC). Assign your{" "}
            <strong>👑 Captain (+{CAPTAIN_BONUS} PWR)</strong> and swap slots to flip tight matchups!
          </p>
          <div className="chem-guide-grid">
            <div className="chem-guide-item">
              <strong className="is-pos">Per-Card Power Modifiers</strong>
              <ul>
                <li><strong>👑 Tactical Captain</strong>: <strong>+{CAPTAIN_BONUS} PWR</strong> to 1 chosen card</li>
                <li>Position Match: <strong>+2 PWR</strong> (<strong>+5</strong> in Tactical Lock)</li>
                <li>Daily Club Boost: <strong>+6 PWR</strong> · Same-Club Synergy: <strong>+2 / +4</strong></li>
                <li>Foil &amp; Holo: <strong>+2 / +4</strong> · Collector Mastery: <strong>+1 per 50 cards (max +5)</strong></li>
              </ul>
            </div>
            <div className="chem-guide-item">
              <strong>Rewards (1/Day)</strong>
              <ul>
                <li><strong>+15 🪙</strong> per round won (min <strong>10 🪙</strong>)</li>
                <li>Match Victory (3+ wins): <strong>+25 🪙</strong> bonus</li>
                <li>5–0 Clean Sweep: extra <strong>+25 🪙</strong> + <strong>1 Small Standard Pack</strong></li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Compact Today's Conditions Ribbon */}
      {modifiers && (
        <div className="mg-cond-ribbon">
          {boostedSwatch && (
            <span
              className="mg-cond-chip"
              style={{
                borderColor: boostedSwatch.primary,
                background: `color-mix(in srgb, ${boostedSwatch.primary} 14%, transparent)`,
              }}
            >
              <span
                className="binder-club-dot"
                style={{ background: boostedSwatch.primary }}
              />
              <strong>{boostedSwatch.name}</strong> +{boostedClubBonus}
            </span>
          )}
          {twist && (
            <span className="mg-cond-chip is-twist">
              {twist.icon} <strong>{twist.title}:</strong> {twist.desc}
            </span>
          )}
          <span
            className="mg-cond-chip"
            title="Every 50 unique 2027 cards owned grants +1 PWR to your entire squad (up to +5 PWR)"
          >
            📚 Mastery <strong>+{collectorBonus}</strong>
          </span>
          {activeSynergies.map((syn) => (
            <span key={syn.club} className="mg-cond-chip is-syn">
              🔗 {syn.name} ({syn.cnt}) <strong>+{syn.bonus}</strong>
            </span>
          ))}
        </div>
      )}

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
            {dailyClashToday.wins === 5
              ? "👑"
              : dailyClashToday.wins > dailyClashToday.losses
                ? "🏆"
                : "⚔️"}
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
            New Club Boost, Arena Twist &amp; AI Rival Lineup arrive tomorrow at midnight (Melbourne time).
          </div>
        </div>
      ) : battleResult ? (
        /* #8 — Broadcast Head-to-Head Duel Arena with Mini-Guernsey Cards & Tug-of-War Power Bar */
        <div className="clash-results-wrap">
          <div className="clash-arena-grid">
            {(battleResult.rounds || []).map((rd, idx) => {
              const isRevealed = idx < revealedRounds;
              const uPwr = Number(rd.userCard.power) || 0;
              const oPwr = Number(rd.opponentCard.power) || 0;
              const diff = uPwr - oPwr;
              // Tug-of-war percentage (clamped 16%..84% so both sides remain legible)
              const userPct = isRevealed
                ? Math.max(16, Math.min(84, 50 + diff * 2.6))
                : 50;

              const bonusTags = [];
              if (rd.userCard.captainBonus > 0) bonusTags.push(`👑+${rd.userCard.captainBonus}`);
              if (rd.userCard.clubBoostBonus > 0) bonusTags.push(`+${rd.userCard.clubBoostBonus}Club`);
              if (rd.userCard.twistBonus > 0) bonusTags.push(`+${rd.userCard.twistBonus}Twist`);
              if (rd.userCard.synergyBonus > 0) bonusTags.push(`+${rd.userCard.synergyBonus}Syn`);
              if (rd.userCard.foilBonus > 0) bonusTags.push(`+${rd.userCard.foilBonus}✨`);

              return (
                <div
                  key={rd.round}
                  className={`clash-arena-card ${
                    isRevealed ? `is-revealed is-${rd.outcome}` : "is-pending"
                  }`}
                >
                  <div className="clash-round-head">
                    <span>R{rd.round} · {rd.slotPos}</span>
                    {isRevealed ? (
                      <span className={`clash-outcome-pill is-${rd.outcome}`}>
                        {rd.outcome === "win"
                          ? "WIN +15🪙"
                          : rd.outcome === "draw"
                            ? "DRAW"
                            : "LOSS"}
                      </span>
                    ) : (
                      <span className="sub" style={{ fontSize: 10.5 }}>Clashing…</span>
                    )}
                  </div>

                  <div className="clash-arena-faceoff">
                    <MiniGuernseyCard
                      card={rd.userCard}
                      ovrValue={uPwr}
                      ovrSuffix="PWR"
                      isCaptain={Boolean(rd.userCard.isCaptain)}
                      subText={bonusTags.length > 0 ? bonusTags.slice(0, 2).join(" ") : `${rd.userCard.club} · ${rd.userCard.ovr}`}
                      size="duel"
                      dimmed={isRevealed && rd.outcome === "loss"}
                    />
                    <div className="clash-arena-vs">
                      <span>VS</span>
                      {isRevealed && (
                        <small className={`clash-arena-diff is-${rd.outcome}`}>
                          {diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : "0"}
                        </small>
                      )}
                    </div>
                    <MiniGuernseyCard
                      card={rd.opponentCard}
                      ovrValue={oPwr}
                      ovrSuffix="PWR"
                      subText={`${rd.opponentCard.club} · ${rd.opponentCard.ovr}`}
                      size="duel"
                      hidden={!isRevealed}
                      dimmed={isRevealed && rd.outcome === "win"}
                    />
                  </div>

                  {/* Animated Tug-of-War Power Bar */}
                  <div className="clash-tug-track" aria-hidden="true">
                    <div
                      className={`clash-tug-fill ${
                        isRevealed ? `is-${rd.outcome}` : ""
                      }`}
                      style={{ width: `${userPct}%` }}
                    />
                    <span className="clash-tug-mid" />
                  </div>
                </div>
              );
            })}
          </div>

          {revealedRounds >= 5 && (
            <div className={`clash-final-banner ${battleResult.wonMatch ? "is-win" : ""}`}>
              <div>
                <strong>
                  {battleResult.cleanSweep
                    ? "👑 5–0 CLEAN SWEEP!"
                    : battleResult.wonMatch
                      ? "🏆 VICTORY!"
                      : "⚔️ FULL TIME"}{" "}
                  · {battleResult.wins}W – {battleResult.losses}L
                  {battleResult.draws > 0 ? ` – ${battleResult.draws}D` : ""}
                </strong>
                <div className="sub" style={{ fontSize: 12.5 }}>
                  {battleResult.cleanSweep
                    ? "Includes +25 🪙 Victory + +25 🪙 Sweep Bonus & +1 Small Standard Pack!"
                    : battleResult.wonMatch
                      ? "Includes +25 🪙 Match Victory Bonus!"
                      : "Earned tokens for every round won (min 10 🪙)."}
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <div className="cards-token-pill">
                  +{battleResult.tokensEarned} 🪙 Draft Tokens
                </div>
                {battleResult.bonusPack && onOpenPacks && (
                  <button
                    type="button"
                    className="btn btn-p btn-sm"
                    onClick={onOpenPacks}
                  >
                    📦 Open Sweep Pack →
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Pre-Match Scout & Projected Score Bar */}
          {Array.isArray(opponent?.lineup) && opponent.lineup.length === 5 && (() => {
            let projW = 0;
            let projL = 0;
            let projD = 0;
            let pickedCount = 0;
            CLASH_SLOTS.forEach((slot) => {
              const cid = lineup[slot.idx];
              const card = cid ? ownedById.get(cid) : null;
              const opp = opponent.lineup[slot.idx];
              if (!card || !opp) return;
              pickedCount += 1;
              const posMatch = card.posNorm === slot.pos;
              const sameClub = clubCounts[card.club] || 1;
              const synBonus = sameClub >= 3 ? 4 : sameClub >= 2 ? 2 : 0;
              const capBonus = captainIdx === slot.idx ? CAPTAIN_BONUS : 0;
              const totalPower =
                card.basePower + (posMatch ? posMatchPts : 0) + synBonus + collectorBonus + capBonus;
              if (totalPower > opp.power) projW += 1;
              else if (totalPower < opp.power) projL += 1;
              else projD += 1;
            });
            return (
              <div className="clash-scout-bar">
                <span>
                  {swapFromIdx != null ? (
                    <>🔄 <strong>Swap Mode:</strong> Tap another slot&apos;s Swap button to trade matchups</>
                  ) : (
                    <>
                      🔎 <strong>Scout vs {opponent.rivalName}:</strong>{" "}
                      {pickedCount === 0
                        ? "Tap any slot to pick cards, then place your 👑 Captain (+4 PWR)."
                        : `Projected ${projW}W – ${projL}L${projD ? ` – ${projD}D` : ""} (${pickedCount}/5)`}
                    </>
                  )}
                </span>
                {pickedCount === 5 && (
                  <span
                    className={`clash-scout-verdict ${
                      projW === 5
                        ? "is-sweep"
                        : projW > projL
                          ? "is-fav"
                          : projW < projL
                            ? "is-dog"
                            : "is-even"
                    }`}
                  >
                    {projW === 5
                      ? "👑 5–0 Sweep Projected!"
                      : projW > projL
                        ? "🟢 Favoured"
                        : projW < projL
                          ? "🔴 Underdog"
                          : "🟡 Coin Flip"}
                  </span>
                )}
              </div>
            );
          })()}

          {/* #3 + #7 — 5-Card Mini-Guernsey Lineup Grid with Captain (+4) & Swap Controls */}
          <div className="clash-lineup-grid is-mg-grid">
            {CLASH_SLOTS.map((slot) => {
              const cid = lineup[slot.idx];
              const card = cid ? ownedById.get(cid) : null;
              const posMatch = card && card.posNorm === slot.pos;
              const sameClub = card ? clubCounts[card.club] || 1 : 0;
              const synBonus = sameClub >= 3 ? 4 : sameClub >= 2 ? 2 : 0;
              const isCap = captainIdx === slot.idx;
              const capBonus = isCap && card ? CAPTAIN_BONUS : 0;
              const totalPower = card
                ? card.basePower + (posMatch ? posMatchPts : 0) + synBonus + collectorBonus + capBonus
                : 0;
              const isBoosted = Boolean(card && (card.clubBoostBonus > 0 || card.twistBonus > 0));
              const opp = opponent?.lineup?.[slot.idx] || null;
              const edge = card && opp ? totalPower - opp.power : null;

              return (
                <div key={slot.idx} className="clash-slot-col">
                  {card ? (
                    <MiniGuernseyCard
                      card={card}
                      slotLabel={slot.pos}
                      ovrValue={totalPower}
                      ovrSuffix="PWR"
                      isCaptain={isCap}
                      badgeText={isBoosted ? "🔥 BOOST" : ""}
                      subText={`${card.club} · ${card.ovr}${
                        capBonus ? ` +${capBonus}C` : ""
                      }${card.clubBoostBonus ? ` +${card.clubBoostBonus}Club` : ""}${
                        synBonus ? ` +${synBonus}Syn` : ""
                      }`}
                      selected={swapFromIdx === slot.idx}
                      onClick={() => {
                        if (swapFromIdx != null) {
                          handleSwapClick(slot.idx);
                          return;
                        }
                        playUiClick();
                        setPickingSlotIdx(slot.idx);
                        setSearch("");
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className={`clash-slot-card is-empty ${
                        swapFromIdx === slot.idx ? "is-boosted" : ""
                      }`}
                      onClick={() => {
                        if (swapFromIdx != null) {
                          handleSwapClick(slot.idx);
                          return;
                        }
                        playUiClick();
                        setPickingSlotIdx(slot.idx);
                        setSearch("");
                      }}
                    >
                      <div className="clash-slot-pos">{slot.pos}</div>
                      <div className="clash-slot-plus">+</div>
                      <div className="clash-slot-hint">Pick {slot.label}</div>
                    </button>
                  )}

                  {/* Quick Captain & Swap micro-actions */}
                  {card && (
                    <div className="clash-slot-tools">
                      <button
                        type="button"
                        className={`clash-tool-btn ${isCap ? "is-cap-on" : ""}`}
                        onClick={() => {
                          hapticTap(7);
                          playUiClick();
                          setCaptainIdx(slot.idx);
                        }}
                        title={`Assign Captain (+${CAPTAIN_BONUS} PWR)`}
                      >
                        {isCap ? `👑 C (+${CAPTAIN_BONUS})` : "Set C"}
                      </button>
                      <button
                        type="button"
                        className={`clash-tool-btn ${
                          swapFromIdx === slot.idx ? "is-swap-on" : ""
                        }`}
                        onClick={(e) => handleSwapClick(slot.idx, e)}
                        title="Swap with another slot to hunt matchups"
                      >
                        {swapFromIdx === slot.idx ? "Cancel" : "⇄ Swap"}
                      </button>
                    </div>
                  )}

                  {opp && (
                    <div
                      className={`clash-slot-opp-preview ${
                        edge == null
                          ? ""
                          : edge > 0
                            ? "is-win"
                            : edge < 0
                              ? "is-loss"
                              : "is-draw"
                      }`}
                    >
                      <span>
                        vs {shortSurname(opp.name)} ({opp.power})
                      </span>
                      {edge != null && (
                        <strong>
                          {edge > 0 ? `+${edge}` : edge < 0 ? `${edge}` : "EVEN"}
                        </strong>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {pickingSlotIdx != null && (() => {
        const slotOpp = opponent?.lineup?.[pickingSlotIdx] || null;
        return (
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
                    Pick {CLASH_SLOTS[pickingSlotIdx].label} ({CLASH_SLOTS[pickingSlotIdx].pos} = +{posMatchPts} PWR)
                  </h3>
                  <div className="sub" style={{ fontSize: 12 }}>
                    {slotOpp
                      ? `Facing ${slotOpp.name} (${slotOpp.club}) · Target to beat: ${slotOpp.power} PWR`
                      : "Sorted by total Clash Power with today's Club Boost & Twist"}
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
                  placeholder="Search owned players, club, or rarity…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="b22-picker-list">
                {pickerCandidates.slice(0, 60).map((p) => {
                  const posMatch = p.posNorm === CLASH_SLOTS[pickingSlotIdx].pos;
                  const capAdd = captainIdx === pickingSlotIdx ? CAPTAIN_BONUS : 0;
                  const pwr = p.basePower + (posMatch ? posMatchPts : 0) + collectorBonus + capAdd;
                  const inUse = usedSet.has(p.id);
                  const diffVsOpp = slotOpp ? pwr - slotOpp.power : null;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`b22-picker-row ${inUse ? "is-assigned" : ""}`}
                      onClick={() => handleSelectCard(pickingSlotIdx, p.id)}
                    >
                      <MiniGuernseyIcon club={p.club} guernsey={p.guernsey} size={30} />
                      <span className="b22-picker-ovr">{pwr}</span>
                      <span className="b22-picker-info">
                        <strong>
                          {p.name}
                          {p.clubBoostBonus > 0 ? " 🔥" : ""}
                        </strong>
                        <span className="sub">
                          {p.club} · {p.posNorm} · {p.ovr} OVR
                          {p.clubBoostBonus > 0 ? ` (+${p.clubBoostBonus} Club)` : ""}
                          {p.twistBonus > 0 ? ` (+${p.twistBonus} Twist)` : ""}
                          {p.foilBonus > 0 ? ` (+${p.foilBonus} Foil)` : ""}
                          {posMatch ? ` (+${posMatchPts} Pos)` : ""}
                        </span>
                      </span>
                      {inUse ? (
                        <span className="b22-picker-tag">In Lineup</span>
                      ) : diffVsOpp != null ? (
                        <span
                          className={`b22-slot-delta ${
                            diffVsOpp > 0 ? "is-pos" : diffVsOpp < 0 ? "is-neg" : ""
                          }`}
                        >
                          {diffVsOpp > 0 ? `+${diffVsOpp} ✓` : diffVsOpp < 0 ? `${diffVsOpp}` : "EVEN"}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
