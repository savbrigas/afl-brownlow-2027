import crypto from "node:crypto";
import {
  normalizeCardProfile,
  variantForTotalPulled,
} from "./_cardsSchema.js";
import {
  SCRAP_TOKEN_VALUES,
  loadRosterIndex,
} from "./_packEngine.js";
import { getMelbourneDateKey } from "./_cardsProgression.js";
import {
  BEST22_ALL_SLOTS,
  DRAFT5_SLOTS,
  evaluateBest22Ratings,
  evaluateDraft5Ratings,
} from "./_cardsChemistry.js";
import { pickDailyHistoricalBest22 } from "./_cardsHistoricalTeams.js";

export const CLUB_MASTER_BONUS_TOKENS = 100;
export const LUCKY_DIP_TOKEN_COST = 150;

export const CLASH_TOKENS_PER_WIN = 15;
export const CLASH_VICTORY_BONUS = 25;
export const CLASH_MIN_TOKENS = 10;

function makeError(message, code, status = 400) {
  const err = new Error(message);
  err.code = code;
  err.status = status;
  return err;
}

function cryptoRandomFloat() {
  return crypto.randomBytes(4).readUInt32BE(0) / 0x100000000;
}

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeSeededRng(seedStr) {
  let a = hashSeed(seedStr) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normPos(pos) {
  const p = String(pos || "MID").trim().toUpperCase();
  if (p.includes("RUC")) return "RUC";
  if (p.includes("DEF")) return "DEF";
  if (p.includes("FWD")) return "FWD";
  return "MID";
}

// ============================================================================
// #8 — Club Completion Master Rewards
// ============================================================================
export function claimClubMasterOnProfile(
  inputProfile,
  { clubId, nowIso = new Date().toISOString(), rosterIndex } = {}
) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const code = String(clubId || "").trim().toUpperCase();

  const clubCards = roster.byClub[code];
  if (!code || !Array.isArray(clubCards) || clubCards.length === 0) {
    throw makeError(`Unknown AFL club: "${clubId}".`, "INVALID_CLUB_ID", 400);
  }

  if (profile.grantLedger?.clubMasters?.[code]) {
    throw makeError(
      `Club Master reward for ${code} has already been claimed.`,
      "CLUB_MASTER_ALREADY_CLAIMED",
      409
    );
  }

  let ownedCount = 0;
  for (const card of clubCards) {
    if (profile.collection[card.id]?.totalPulled >= 1) {
      ownedCount += 1;
    }
  }

  if (ownedCount < clubCards.length) {
    throw makeError(
      `Complete all ${clubCards.length} ${code} cards first (${ownedCount}/${clubCards.length} owned).`,
      "CLUB_NOT_COMPLETE",
      400
    );
  }

  const bonusPack = {
    packId: crypto.randomUUID(),
    tier: "gold",
    size: "large",
    grantedAt: nowIso,
    source: `club_master_${code}`,
  };
  const masterBadge = `club_master_${code}`;
  const badges = Array.from(new Set([...(profile.badges || []), masterBadge]));

  const nextProfile = normalizeCardProfile({
    ...profile,
    draftTokens: profile.draftTokens + CLUB_MASTER_BONUS_TOKENS,
    unopenedPacks: [...profile.unopenedPacks, bonusPack],
    badges,
    grantLedger: {
      ...profile.grantLedger,
      clubMasters: {
        ...(profile.grantLedger?.clubMasters || {}),
        [code]: true,
      },
    },
  });

  return {
    nextProfile,
    clubId: code,
    tokensAwarded: CLUB_MASTER_BONUS_TOKENS,
    bonusPack,
    badge: masterBadge,
  };
}

// ============================================================================
// #9 — Position & Line Set Challenges ("Mini-Binders")
// ============================================================================
export const SET_CHALLENGES = Object.freeze([
  {
    id: "set_all_18_clubs",
    title: "Tour of the League",
    icon: "🗺️",
    description: "Own at least 1 player from all 18 AFL clubs.",
    rewardTokens: 75,
    rewardPack: { tier: "lucky_dip", size: "small" },
    rewardLabel: "+75 🪙 & 1 Lucky Dip Choice Pack",
    kind: "clubs_represented",
    target: 18,
  },
  {
    id: "set_midfield_engine",
    title: "Midfield Engine",
    icon: "⚡",
    description: "Collect 12 Midfielders rated 85+ OVR.",
    rewardTokens: 100,
    rewardPack: { tier: "gold", size: "small" },
    rewardLabel: "+100 🪙 & 1 Small Gold Pack",
    kind: "pos_ovr",
    pos: "MID",
    minOvr: 85,
    target: 12,
  },
  {
    id: "set_forward_firepower",
    title: "Forward Firepower",
    icon: "🎯",
    description: "Collect 8 Forwards rated 82+ OVR.",
    rewardTokens: 90,
    rewardPack: { tier: "gold", size: "small" },
    rewardLabel: "+90 🪙 & 1 Small Gold Pack",
    kind: "pos_ovr",
    pos: "FWD",
    minOvr: 82,
    target: 8,
  },
  {
    id: "set_backline_generals",
    title: "Backline Generals",
    icon: "🛡️",
    description: "Collect 8 Defenders rated 82+ OVR.",
    rewardTokens: 90,
    rewardPack: { tier: "gold", size: "small" },
    rewardLabel: "+90 🪙 & 1 Small Gold Pack",
    kind: "pos_ovr",
    pos: "DEF",
    minOvr: 82,
    target: 8,
  },
  {
    id: "set_ruck_dominance",
    title: "Tap Work Titans",
    icon: "🏔️",
    description: "Collect 5 Ruckmen rated 80+ OVR.",
    rewardTokens: 80,
    rewardPack: { tier: "lucky_dip", size: "small" },
    rewardLabel: "+80 🪙 & 1 Lucky Dip Choice Pack",
    kind: "pos_ovr",
    pos: "RUC",
    minOvr: 80,
    target: 5,
  },
  {
    id: "set_foil_vault",
    title: "Foil & Holo Vault",
    icon: "✨",
    description: "Upgrade 5 different players to Silver Foil or Gold Holo.",
    rewardTokens: 120,
    rewardPack: { tier: "gold", size: "large" },
    rewardLabel: "+120 🪙 & 1 Large Gold Pack",
    kind: "foil_count",
    target: 5,
  },
  {
    id: "set_legendary_pantheon",
    title: "Legendary Pantheon",
    icon: "👑",
    description: "Collect 3 different Legendary players.",
    rewardTokens: 150,
    rewardPack: { tier: "elite", size: "small" },
    rewardLabel: "+150 🪙 & 1 Small Elite Pack",
    kind: "rarity_count",
    rarity: "legendary",
    target: 3,
  },
]);

export function evaluateSetChallenges(inputProfile, rosterIndex) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const collection = profile.collection || {};
  const claimedMap = profile.grantLedger?.setChallenges || {};

  // Precompute owned cards with metadata
  const ownedCards = [];
  const ownedClubs = new Set();
  let foilCount = 0;
  let legendaryCount = 0;

  for (const [cardId, entry] of Object.entries(collection)) {
    if (!entry || entry.totalPulled < 1) continue;
    const card = roster.byId[cardId];
    if (!card) continue;
    ownedCards.push({ card, entry });
    if (card.club) ownedClubs.add(card.club);
    if (entry.variant === "silver_foil" || entry.variant === "gold_holo") {
      foilCount += 1;
    }
    if (card.rarity === "legendary") {
      legendaryCount += 1;
    }
  }

  return SET_CHALLENGES.map((def) => {
    let current = 0;
    let samplePlayerIds = [];

    if (def.kind === "clubs_represented") {
      current = ownedClubs.size;
    } else if (def.kind === "pos_ovr") {
      const matching = ownedCards.filter(
        ({ card }) => normPos(card.pos) === def.pos && Number(card.ovr) >= def.minOvr
      );
      current = matching.length;
      samplePlayerIds = matching.slice(0, 5).map(({ card }) => card.id);
    } else if (def.kind === "foil_count") {
      current = foilCount;
    } else if (def.kind === "rarity_count") {
      current = legendaryCount;
    }

    const clamped = Math.min(def.target, current);
    const completed = current >= def.target;
    const claimed = Boolean(claimedMap[def.id]);

    return {
      id: def.id,
      title: def.title,
      icon: def.icon,
      description: def.description,
      rewardTokens: def.rewardTokens,
      rewardPack: def.rewardPack,
      rewardLabel: def.rewardLabel,
      current: clamped,
      rawCurrent: current,
      target: def.target,
      completed,
      claimed,
      claimable: completed && !claimed,
      samplePlayerIds,
    };
  });
}

export function claimSetChallengeOnProfile(
  inputProfile,
  { setId, nowIso = new Date().toISOString(), rosterIndex } = {}
) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const id = String(setId || "").trim();

  const evaluated = evaluateSetChallenges(profile, roster);
  const target = evaluated.find((s) => s.id === id);
  if (!target) {
    throw makeError(`Unknown set challenge: "${setId}".`, "INVALID_SET_ID", 400);
  }
  if (target.claimed) {
    throw makeError(
      `Set challenge "${target.title}" has already been claimed.`,
      "SET_ALREADY_CLAIMED",
      409
    );
  }
  if (!target.completed) {
    throw makeError(
      `Set "${target.title}" is not yet complete (${target.current}/${target.target}).`,
      "SET_NOT_COMPLETE",
      400
    );
  }

  const bonusPack = target.rewardPack
    ? {
        packId: crypto.randomUUID(),
        tier: target.rewardPack.tier,
        size: target.rewardPack.size || "small",
        grantedAt: nowIso,
        source: `set_challenge_${id}`,
      }
    : null;

  const nextProfile = normalizeCardProfile({
    ...profile,
    draftTokens: profile.draftTokens + (target.rewardTokens || 0),
    unopenedPacks: bonusPack
      ? [...profile.unopenedPacks, bonusPack]
      : profile.unopenedPacks,
    grantLedger: {
      ...profile.grantLedger,
      setChallenges: {
        ...(profile.grantLedger?.setChallenges || {}),
        [id]: true,
      },
    },
  });

  return {
    nextProfile,
    setId: id,
    title: target.title,
    tokensAwarded: target.rewardTokens || 0,
    bonusPack,
  };
}

// ============================================================================
// #4 — Daily 5-Card Clash Mini-Game
// ============================================================================
const CLASH_SLOTS = Object.freeze(["DEF", "MID", "MID", "FWD", "RUC"]);

const CLASH_RIVAL_NAMES = Object.freeze([
  "All-Australian XV",
  "MCG Legends",
  "Finals Powerhouse",
  "Brownlow Contenders",
  "Night Series Stars",
  "Derby Rivals",
  "Premiership Core",
]);

export const CLASH_TWISTS = Object.freeze([
  {
    id: "foil_frenzy",
    icon: "✨",
    title: "Foil Frenzy",
    desc: "Silver Foil +5 PWR · Gold Holo +9 PWR",
  },
  {
    id: "rare_surge",
    icon: "💎",
    title: "Rare Surge",
    desc: "All Rare cards gain +5 PWR",
  },
  {
    id: "epic_charge",
    icon: "⚡",
    title: "Epic Charge",
    desc: "All Epic cards gain +6 PWR",
  },
  {
    id: "underdog_rise",
    icon: "🌱",
    title: "Underdog Uprising",
    desc: "Common & Uncommon cards gain +8 PWR",
  },
  {
    id: "tactical_lock",
    icon: "🛡️",
    title: "Tactical Lock",
    desc: "Exact Position Match gives +5 PWR (instead of +2)",
  },
  {
    id: "superstar_stage",
    icon: "👑",
    title: "Prime Time",
    desc: "85+ OVR players gain +4 PWR",
  },
]);

function foilBonusForVariant(variant, twistId = "") {
  if (twistId === "foil_frenzy") {
    if (variant === "gold_holo") return 9;
    if (variant === "silver_foil") return 5;
    return 0;
  }
  if (variant === "gold_holo") return 4;
  if (variant === "silver_foil") return 2;
  return 0;
}

function twistCardBonus(card, twistId) {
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

export function getDailyClashModifiers(dateKey = getMelbourneDateKey(), rosterIndex) {
  const roster = rosterIndex || loadRosterIndex();
  const key = String(dateKey || getMelbourneDateKey()).trim();
  const rng = makeSeededRng(`daily_card_clash_mods_v2::${key}`);
  const clubs = Array.from(roster.clubs || []).sort();
  const boostedClub = clubs[Math.floor(rng() * clubs.length)] || "RIC";
  const twist = CLASH_TWISTS[Math.floor(rng() * CLASH_TWISTS.length)] || CLASH_TWISTS[0];
  return {
    clubBoost: {
      club: boostedClub,
      bonus: 6,
      label: `${boostedClub} Players +6 PWR`,
    },
    twist,
  };
}

export function getDailyClashOpponent(dateKey = getMelbourneDateKey(), rosterIndex) {
  const roster = rosterIndex || loadRosterIndex();
  const key = String(dateKey || getMelbourneDateKey()).trim();
  const rng = makeSeededRng(`daily_card_clash_v1::${key}`);
  const modifiers = getDailyClashModifiers(key, roster);

  const rivalName =
    CLASH_RIVAL_NAMES[Math.floor(rng() * CLASH_RIVAL_NAMES.length)];

  // Build realistic competitive 5-card lineup (72-89 OVR range so collectors can beat it!)
  const byPos = { DEF: [], MID: [], FWD: [], RUC: [] };
  for (const p of roster.players) {
    const pos = normPos(p.pos);
    if (p.ovr >= 70 && p.ovr <= 89) {
      byPos[pos].push(p);
    }
  }

  const usedIds = new Set();
  const lineup = CLASH_SLOTS.map((slotPos, idx) => {
    const pool = (byPos[slotPos]?.length ? byPos[slotPos] : roster.players).filter(
      (p) => !usedIds.has(p.id)
    );
    const pick = pool[Math.floor(rng() * pool.length)] || roster.players[idx];
    usedIds.add(pick.id);
    // Give 1-2 AI cards a subtle Silver Foil boost on harder days
    const variant = rng() < 0.22 ? "silver_foil" : "base";
    const foilBonus = foilBonusForVariant(variant, "");
    return {
      slotIndex: idx,
      slotPos,
      id: pick.id,
      name: pick.name,
      club: pick.club,
      pos: normPos(pick.pos),
      guernsey: pick.guernsey,
      ovr: pick.ovr,
      rarity: pick.rarity,
      variant,
      foilBonus,
      power: pick.ovr + foilBonus + 2, // AI gets base +2 position match
    };
  });

  return {
    dateKey: key,
    rivalName,
    slots: CLASH_SLOTS,
    modifiers,
    lineup,
  };
}

export function playDailyClashOnProfile(
  inputProfile,
  {
    cardIds,
    captainIndex = -1,
    dateKey = getMelbourneDateKey(),
    nowIso = new Date().toISOString(),
    rosterIndex,
  } = {}
) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const key = String(dateKey || getMelbourneDateKey()).trim();

  if (profile.grantLedger?.dailyClash?.[key]) {
    throw makeError(
      "You have already completed today's 5-Card Clash. Come back tomorrow!",
      "CLASH_ALREADY_PLAYED",
      409
    );
  }

  if (!Array.isArray(cardIds) || cardIds.length !== 5) {
    throw makeError(
      "Select exactly 5 cards from your collection to enter the Daily Clash.",
      "INVALID_CLASH_LINEUP",
      400
    );
  }

  const cleaned = cardIds.map((id) => String(id || "").trim());
  if (new Set(cleaned).size !== 5) {
    throw makeError(
      "All 5 cards in your Clash lineup must be distinct players.",
      "DUPLICATE_CLASH_CARDS",
      400
    );
  }

  const parsedCap = Number(captainIndex);
  const capIdx =
    Number.isInteger(parsedCap) && parsedCap >= 0 && parsedCap < 5
      ? parsedCap
      : -1;

  const opponent = getDailyClashOpponent(key, roster);
  const { clubBoost, twist } = opponent.modifiers;

  // Compute Collection Mastery bonus (+1 PWR per 50 unique owned cards, max +5)
  const uniqueOwnedCount = Object.values(profile.collection || {}).filter(
    (e) => e && Number(e.totalPulled) >= 1
  ).length;
  const collectorBonus = Math.min(5, Math.floor(uniqueOwnedCount / 50));

  // Pre-validate ownership and count club synergy across the 5 chosen cards
  const chosenCards = cleaned.map((cid) => {
    const ownedEntry = profile.collection[cid];
    const card = roster.byId[cid];
    if (!ownedEntry || ownedEntry.totalPulled < 1 || !card) {
      throw makeError(
        `You must own every card in your Clash lineup ("${cid}" is not owned).`,
        "CARD_NOT_OWNED",
        400
      );
    }
    return { cid, ownedEntry, card };
  });

  const clubCounts = {};
  for (const { card } of chosenCards) {
    clubCounts[card.club] = (clubCounts[card.club] || 0) + 1;
  }

  const rounds = [];
  let wins = 0;
  let losses = 0;
  let draws = 0;

  for (let i = 0; i < 5; i += 1) {
    const { ownedEntry, card } = chosenCards[i];
    const opp = opponent.lineup[i];
    const slotPos = CLASH_SLOTS[i];
    const cardPos = normPos(card.pos);
    const posMatchPts = twist.id === "tactical_lock" ? 5 : 2;
    const posBonus = cardPos === slotPos ? posMatchPts : 0;
    const foilBonus = foilBonusForVariant(ownedEntry.variant, twist.id);
    const clubBoostBonus = card.club === clubBoost.club ? clubBoost.bonus : 0;
    const twistBonus = twistCardBonus(card, twist.id);
    const sameClubCnt = clubCounts[card.club] || 1;
    const synergyBonus = sameClubCnt >= 3 ? 4 : sameClubCnt >= 2 ? 2 : 0;
    const captainBonus = i === capIdx ? 4 : 0;

    const userPower =
      card.ovr +
      foilBonus +
      posBonus +
      clubBoostBonus +
      twistBonus +
      synergyBonus +
      collectorBonus +
      captainBonus;

    let outcome = "draw";
    if (userPower > opp.power) {
      outcome = "win";
      wins += 1;
    } else if (userPower < opp.power) {
      outcome = "loss";
      losses += 1;
    } else {
      draws += 1;
    }

    rounds.push({
      round: i + 1,
      slotPos,
      outcome,
      userCard: {
        id: card.id,
        name: card.name,
        club: card.club,
        pos: cardPos,
        guernsey: card.guernsey,
        ovr: card.ovr,
        rarity: card.rarity,
        variant: ownedEntry.variant || "base",
        foilBonus,
        posBonus,
        clubBoostBonus,
        twistBonus,
        synergyBonus,
        collectorBonus,
        captainBonus,
        isCaptain: i === capIdx,
        power: userPower,
      },
      opponentCard: opp,
    });
  }

  const wonMatch = wins > losses;
  const cleanSweep = wins === 5;
  const rawTokens =
    wins * CLASH_TOKENS_PER_WIN +
    (wonMatch ? CLASH_VICTORY_BONUS : 0) +
    (cleanSweep ? 25 : 0);
  const tokensEarned = Math.max(CLASH_MIN_TOKENS, rawTokens);

  const bonusPack = cleanSweep
    ? {
        packId: crypto.randomUUID(),
        tier: "standard",
        size: "small",
        grantedAt: nowIso,
        source: `daily_clash_sweep_${key}`,
      }
    : null;

  const clashRecord = {
    wins,
    losses,
    draws,
    tokensEarned,
    playedAt: nowIso,
  };

  const nextProfile = normalizeCardProfile({
    ...profile,
    draftTokens: profile.draftTokens + tokensEarned,
    unopenedPacks: bonusPack
      ? [...profile.unopenedPacks, bonusPack]
      : profile.unopenedPacks,
    grantLedger: {
      ...profile.grantLedger,
      dailyClash: {
        ...(profile.grantLedger?.dailyClash || {}),
        [key]: clashRecord,
      },
    },
  });

  return {
    nextProfile,
    dateKey: key,
    rivalName: opponent.rivalName,
    modifiers: opponent.modifiers,
    collectorBonus,
    wins,
    losses,
    draws,
    wonMatch,
    cleanSweep,
    tokensEarned,
    bonusPack,
    rounds,
    record: clashRecord,
  };
}

// ============================================================================
// #17 — Lucky Dip "Pick-a-Card" Pack (1-of-3 Choice)
// ============================================================================
function rollLuckyDipRarity(rng) {
  const r = rng();
  // Guaranteed Rare+, with generous Epic & Legendary chance
  if (r < 0.08) return "legendary";
  if (r < 0.34) return "epic";
  return "rare";
}

export function openLuckyDipOnProfile(
  inputProfile,
  {
    packId = "",
    buyWithTokens = false,
    nowIso = new Date().toISOString(),
    rng = cryptoRandomFloat,
    rosterIndex,
  } = {}
) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);

  // If player already has a pending Lucky Dip pick, return it cleanly so they can finish picking!
  if (profile.pendingLuckyDip && profile.pendingLuckyDip.candidates?.length >= 1) {
    const candidates = profile.pendingLuckyDip.candidates
      .map((id) => roster.byId[id])
      .filter(Boolean)
      .map((card) => ({
        ...card,
        alreadyOwned: Boolean(profile.collection[card.id]?.totalPulled >= 1),
      }));
    return {
      nextProfile: profile,
      resumed: true,
      tokensSpent: 0,
      pendingLuckyDip: profile.pendingLuckyDip,
      candidates,
    };
  }

  let nextUnopened = [...profile.unopenedPacks];
  let nextTokens = profile.draftTokens;
  let tokensSpent = 0;
  let usedPackId = "";
  let source = "lucky_dip_shop";

  if (packId) {
    const idx = nextUnopened.findIndex(
      (p) => p.packId === packId && p.tier === "lucky_dip"
    );
    if (idx === -1) {
      throw makeError(
        "Lucky Dip pack not found in your queue.",
        "LUCKY_DIP_NOT_FOUND",
        404
      );
    }
    const consumed = nextUnopened[idx];
    nextUnopened.splice(idx, 1);
    usedPackId = consumed.packId;
    source = consumed.source || "lucky_dip_pack";
  } else if (buyWithTokens) {
    if (profile.draftTokens < LUCKY_DIP_TOKEN_COST) {
      throw makeError(
        `Need ${LUCKY_DIP_TOKEN_COST} Draft Tokens for a Lucky Dip Choice Pack (you have ${profile.draftTokens}).`,
        "INSUFFICIENT_TOKENS",
        400
      );
    }
    nextTokens -= LUCKY_DIP_TOKEN_COST;
    tokensSpent = LUCKY_DIP_TOKEN_COST;
    usedPackId = crypto.randomUUID();
  } else {
    throw makeError(
      "Provide a lucky_dip packId or set buyWithTokens: true.",
      "INVALID_LUCKY_DIP_REQUEST",
      400
    );
  }

  const rarity = rollLuckyDipRarity(rng);
  const fullBucket = roster.byRarity[rarity] || roster.byRarity.rare || roster.players;
  const unownedBucket = fullBucket.filter(
    (c) => !profile.collection[c.id] || profile.collection[c.id].totalPulled < 1
  );

  // Strongly prefer unowned players in the rolled rarity; top up from full bucket if < 3 unowned remain
  const chosen = [];
  const chosenIds = new Set();

  const pickFrom = (pool) => {
    const avail = pool.filter((c) => !chosenIds.has(c.id));
    if (avail.length === 0) return false;
    const item = avail[Math.floor(rng() * avail.length)];
    chosen.push(item);
    chosenIds.add(item.id);
    return true;
  };

  while (chosen.length < 3 && pickFrom(unownedBucket)) {
    // keep pulling unowned first
  }
  while (chosen.length < 3 && pickFrom(fullBucket)) {
    // fallback to owned in same rarity if user owns almost all of that tier
  }

  const pendingLuckyDip = {
    packId: usedPackId,
    source,
    rarity,
    candidates: chosen.map((c) => c.id),
    createdAt: nowIso,
  };

  const nextProfile = normalizeCardProfile({
    ...profile,
    draftTokens: nextTokens,
    unopenedPacks: nextUnopened,
    pendingLuckyDip,
  });

  return {
    nextProfile,
    resumed: false,
    tokensSpent,
    pendingLuckyDip,
    candidates: chosen.map((card) => ({
      ...card,
      alreadyOwned: Boolean(profile.collection[card.id]?.totalPulled >= 1),
    })),
  };
}

export function pickLuckyDipOnProfile(
  inputProfile,
  { cardId, nowIso = new Date().toISOString(), rosterIndex } = {}
) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const pending = profile.pendingLuckyDip;

  if (!pending || !Array.isArray(pending.candidates) || pending.candidates.length === 0) {
    throw makeError(
      "No active Lucky Dip choice to pick from.",
      "NO_PENDING_LUCKY_DIP",
      404
    );
  }

  const chosenId = String(cardId || "").trim();
  if (!pending.candidates.includes(chosenId)) {
    throw makeError(
      "Selected player is not one of your 3 Lucky Dip choices.",
      "INVALID_LUCKY_DIP_CHOICE",
      400
    );
  }

  const card = roster.byId[chosenId];
  if (!card) {
    throw makeError("Selected player was not found in roster.", "PLAYER_NOT_FOUND", 404);
  }

  const existing = profile.collection[chosenId];
  const nextCollection = { ...profile.collection };
  let draftTokens = profile.draftTokens;
  let isNew = false;
  let upgradedVariant = null;
  let autoScrappedTokens = 0;
  let totalPulled = 1;
  let variant = "base";

  if (!existing) {
    isNew = true;
    nextCollection[chosenId] = {
      totalPulled: 1,
      spareCount: 0,
      variant: "base",
      firstPulledAt: nowIso,
    };
  } else {
    totalPulled = existing.totalPulled + 1;
    variant = variantForTotalPulled(totalPulled);
    if (variant !== existing.variant) upgradedVariant = variant;
    autoScrappedTokens = SCRAP_TOKEN_VALUES[card.rarity] || 5;
    draftTokens += autoScrappedTokens;
    nextCollection[chosenId] = {
      totalPulled,
      spareCount: existing.spareCount || 0,
      variant,
      firstPulledAt: existing.firstPulledAt || nowIso,
      ...(existing.founding ? { founding: true } : {}),
    };
  }

  const nextProfile = normalizeCardProfile({
    ...profile,
    draftTokens,
    collection: nextCollection,
    pendingLuckyDip: null,
  });

  return {
    nextProfile,
    pickedCard: {
      ...card,
      isNew,
      isDuplicate: !isNew,
      variant,
      upgradedVariant,
      autoScrappedTokens,
      totalPulled,
    },
    draftTokens: nextProfile.draftTokens,
  };
}

// ============================================================================
// Shared Melbourne Week Key Helper (Monday YYYY-MM-DD of current Melbourne week)
// ============================================================================
export function getMelbourneWeekKey(dateKey = getMelbourneDateKey()) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3 || !parts[0]) return String(dateKey || "2027-01-04");
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  d.setUTCDate(d.getUTCDate() - dow);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// ============================================================================
// #11 — "Best 22" Daily Historical Matchday Sim (1/day vs 2000–2025 AFL Clubs)
// ============================================================================
export const BEST22_SIM_MIN_SQUAD = 18;
export const BEST22_SIM_WIN_TOKENS = 15;
export const BEST22_SIM_DRAW_TOKENS = 15;
export const BEST22_SIM_LOSS_TOKENS = 10;

export function getBest22SimPreview(
  inputProfile,
  { dateKey = "", weekKey = "", rosterIndex } = {}
) {
  // Keep rosterIndex param for call-site compatibility
  void rosterIndex;
  const dayKey = String(dateKey || weekKey || getMelbourneDateKey()).trim();
  const profile = normalizeCardProfile(inputProfile);
  const opponent = pickDailyHistoricalBest22(dayKey);
  const ledgerEntry = profile.grantLedger?.best22Sim?.[dayKey] || null;
  const ownedCount = Object.values(profile.collection).filter(
    (c) => (c?.totalPulled || 0) >= 1
  ).length;

  return {
    dateKey: dayKey,
    weekKey: dayKey,
    opponent,
    ownedCount,
    minSquad: BEST22_SIM_MIN_SQUAD,
    playedToday: Boolean(ledgerEntry),
    playedThisWeek: Boolean(ledgerEntry),
    lastResult: ledgerEntry,
  };
}

function formatAflScore(goals, behinds) {
  return `${goals}.${behinds} (${goals * 6 + behinds})`;
}

export const DRAFT_GAMEPLANS = Object.freeze({
  corridor: {
    id: "corridor",
    icon: "⚡",
    label: "Fast Corridor",
    goalMod: 0.75,
    oppGoalMod: 0.35,
    varianceMod: 1.25,
    q1Note: "⚡ Fast Corridor gameplan opens the game right up!",
  },
  lockdown: {
    id: "lockdown",
    icon: "🛡️",
    label: "Lockdown Defence",
    goalMod: -0.2,
    oppGoalMod: -0.55,
    varianceMod: 0.8,
    q1Note: "🛡️ Lockdown Defence chokes opposition scoring early!",
  },
  contested: {
    id: "contested",
    icon: "💥",
    label: "Contested Bull",
    goalMod: 0.4,
    oppGoalMod: -0.05,
    varianceMod: 0.95,
    q1Note: "💥 Contested Bull wins the clearance battle from the first bounce!",
  },
});

function simulateQuarterByQuarterMatch({
  rng,
  userAvg,
  oppAvg,
  userStars = [],
  oppStars = [],
  userLabel = "Your Side",
  oppLabel = "Opponent",
  gameplan = "",
}) {
  const gp = DRAFT_GAMEPLANS[String(gameplan || "").toLowerCase()] || null;
  const diff = userAvg - oppAvg;
  const quarters = [];
  let uGoals = 0;
  let uBehinds = 0;
  let oGoals = 0;
  let oBehinds = 0;

  for (let q = 1; q <= 4; q += 1) {
    const uEdge = Math.max(-1.8, Math.min(2.4, diff * 0.16));
    const vScale = gp ? gp.varianceMod : 1;
    const uGp = gp ? gp.goalMod : 0;
    const oGp = gp ? gp.oppGoalMod : 0;

    const qUG = Math.max(
      0,
      Math.round(2.5 + uEdge + uGp + (rng() * 3.2 - 1.1) * vScale)
    );
    const qUB = Math.max(0, Math.round(1.8 + rng() * 3.2));
    const qOG = Math.max(
      0,
      Math.round(2.4 - uEdge * 0.65 + oGp + (rng() * 3.2 - 1.1) * vScale)
    );
    const qOB = Math.max(0, Math.round(1.8 + rng() * 3.2));

    uGoals += qUG;
    uBehinds += qUB;
    oGoals += qOG;
    oBehinds += qOB;

    const uQScore = qUG * 6 + qUB;
    const oQScore = qOG * 6 + qOB;
    const uStar = userStars[Math.floor(rng() * Math.max(1, userStars.length))];
    const oStar = oppStars[Math.floor(rng() * Math.max(1, oppStars.length))];
    let highlight = "";
    if (uQScore > oQScore + 6) {
      highlight = `${uStar?.name || userLabel} dominates Q${q} with a surging ${qUG}.${qUB} term.`;
    } else if (oQScore > uQScore + 6) {
      highlight = `${oppLabel} answer back in Q${q} led by ${oStar?.name || "their midfield"} (${qOG}.${qOB}).`;
    } else {
      highlight = `Arm-wrestle in Q${q} — ${uStar?.name || userLabel} and ${oStar?.name || oppLabel} trade blows.`;
    }
    if (q === 1 && gp?.q1Note) {
      highlight = `${gp.q1Note} ${highlight}`;
    }

    quarters.push({
      quarter: q,
      label: q === 4 ? "FT" : `Q${q}`,
      qUserDisplay: `${qUG}.${qUB}`,
      qOppDisplay: `${qOG}.${qOB}`,
      userScore: uGoals * 6 + uBehinds,
      userDisplay: formatAflScore(uGoals, uBehinds),
      oppScore: oGoals * 6 + oBehinds,
      oppDisplay: formatAflScore(oGoals, oBehinds),
      margin: uGoals * 6 + uBehinds - (oGoals * 6 + oBehinds),
      highlight,
    });
  }

  return {
    userTotal: uGoals * 6 + uBehinds,
    userDisplay: formatAflScore(uGoals, uBehinds),
    oppTotal: oGoals * 6 + oBehinds,
    oppDisplay: formatAflScore(oGoals, oBehinds),
    margin: uGoals * 6 + uBehinds - (oGoals * 6 + oBehinds),
    quarters,
  };
}

function buildValidatedBest22SlotMap(profile, roster, { slotMap = null, squadIds = [] } = {}) {
  const validSlotMap = {};
  const used = new Set();

  if (slotMap && typeof slotMap === "object") {
    for (const slot of BEST22_ALL_SLOTS) {
      const id = String(slotMap[slot.id] || "").trim();
      if (!id || used.has(id)) continue;
      const entry = profile.collection[id];
      const card = roster.byId[id];
      if (!entry || entry.totalPulled < 1 || !card) continue;
      used.add(id);
      validSlotMap[slot.id] = { ...card, variant: entry.variant || "base" };
    }
  }

  if (Object.keys(validSlotMap).length < BEST22_SIM_MIN_SQUAD && Array.isArray(squadIds)) {
    let slotIdx = 0;
    for (const rawId of squadIds) {
      const id = String(rawId || "").trim();
      if (!id || used.has(id)) continue;
      const entry = profile.collection[id];
      const card = roster.byId[id];
      if (!entry || entry.totalPulled < 1 || !card) continue;
      while (slotIdx < BEST22_ALL_SLOTS.length && validSlotMap[BEST22_ALL_SLOTS[slotIdx].id]) {
        slotIdx += 1;
      }
      if (slotIdx >= BEST22_ALL_SLOTS.length) break;
      used.add(id);
      validSlotMap[BEST22_ALL_SLOTS[slotIdx].id] = { ...card, variant: entry.variant || "base" };
      slotIdx += 1;
    }
  }

  // Fallback fill from top owned cards if still under 18
  if (Object.keys(validSlotMap).length < BEST22_SIM_MIN_SQUAD) {
    const ownedSorted = Object.entries(profile.collection)
      .filter(([id, c]) => (c?.totalPulled || 0) >= 1 && roster.byId[id] && !used.has(id))
      .map(([id, c]) => ({ ...roster.byId[id], variant: c.variant || "base" }))
      .sort((a, b) => (b.ovr || 0) - (a.ovr || 0));
    let slotIdx = 0;
    for (const card of ownedSorted) {
      while (slotIdx < BEST22_ALL_SLOTS.length && validSlotMap[BEST22_ALL_SLOTS[slotIdx].id]) {
        slotIdx += 1;
      }
      if (slotIdx >= BEST22_ALL_SLOTS.length) break;
      used.add(card.id);
      validSlotMap[BEST22_ALL_SLOTS[slotIdx].id] = card;
      slotIdx += 1;
    }
  }

  return { validSlotMap, usedIds: Array.from(used) };
}

export function playBest22SimOnProfile(
  inputProfile,
  {
    squadIds = [],
    slotMap = null,
    captainId = "",
    viceCaptainId = "",
    dateKey = "",
    weekKey = "",
    nowIso = new Date().toISOString(),
    rosterIndex,
  } = {}
) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const dayKey = String(dateKey || weekKey || getMelbourneDateKey()).trim();

  if (profile.grantLedger?.best22Sim?.[dayKey]) {
    throw makeError(
      "You have already played today's Best 22 Historical Matchday Sim! Come back tomorrow for a new club from 2000–2025.",
      "BEST22_SIM_ALREADY_PLAYED",
      409
    );
  }

  const { validSlotMap, usedIds } = buildValidatedBest22SlotMap(profile, roster, {
    slotMap,
    squadIds,
  });

  if (usedIds.length < BEST22_SIM_MIN_SQUAD) {
    throw makeError(
      `Own at least ${BEST22_SIM_MIN_SQUAD} cards to field a Best 22 Matchday team (${usedIds.length}/${BEST22_SIM_MIN_SQUAD}).`,
      "INSUFFICIENT_SQUAD",
      400
    );
  }

  const cleanCap = usedIds.includes(String(captainId || "").trim())
    ? String(captainId).trim()
    : "";
  const cleanVc =
    usedIds.includes(String(viceCaptainId || "").trim()) &&
    String(viceCaptainId).trim() !== cleanCap
      ? String(viceCaptainId).trim()
      : "";

  const evalRes = evaluateBest22Ratings(validSlotMap, {
    captainId: cleanCap,
    viceCaptainId: cleanVc,
  });
  const squadCards = Object.values(evalRes.bySlot).map((r) => ({
    ...r.player,
    slotCode: r.slot.code,
    effPower: r.effectiveOvr,
    effectiveOvr: r.effectiveOvr,
    totalDelta: r.totalDelta,
  }));

  const opponent = pickDailyHistoricalBest22(dayKey);
  const userAvgPower = evalRes.effectiveAvgOvr;

  const rng = makeSeededRng(
    `best22-sim-daily|${dayKey}|${profile.playerId}|${usedIds.join(",")}`
  );
  const topUserStars = [...squadCards]
    .sort((a, b) => b.effectiveOvr - a.effectiveOvr)
    .slice(0, 6);

  const sim = simulateQuarterByQuarterMatch({
    rng,
    userAvg: userAvgPower,
    oppAvg: opponent.avgOvr,
    userStars: topUserStars,
    oppStars: opponent.topStars,
    userLabel: "Your Best 22",
    oppLabel: opponent.title,
  });

  const outcome =
    sim.userTotal > sim.oppTotal
      ? "win"
      : sim.userTotal < sim.oppTotal
        ? "loss"
        : "draw";

  const bog = [...squadCards]
    .map((c) => ({
      id: c.id,
      name: c.name,
      club: c.club,
      pos: c.pos,
      ovr: c.ovr,
      effectiveOvr: c.effectiveOvr,
      variant: c.variant,
      rating: c.effectiveOvr + rng() * 14,
      disposals: Math.max(12, Math.round(16 + (c.effectiveOvr - 65) * 0.42 + rng() * 10)),
      goals: normPos(c.pos) === "FWD" ? Math.floor(rng() * 4) + 1 : Math.floor(rng() * 2),
    }))
    .sort((a, b) => b.rating - a.rating)
    .slice(0, 3)
    .map((p, idx) => ({
      votes: 3 - idx,
      id: p.id,
      name: p.name,
      club: p.club,
      pos: p.pos,
      ovr: p.ovr,
      effectiveOvr: p.effectiveOvr,
      variant: p.variant,
      statLine:
        p.goals > 0 ? `${p.disposals}D · ${p.goals}G` : `${p.disposals} Disposals`,
    }));

  const tokensEarned =
    outcome === "win"
      ? BEST22_SIM_WIN_TOKENS
      : outcome === "draw"
        ? BEST22_SIM_DRAW_TOKENS
        : BEST22_SIM_LOSS_TOKENS;

  let bonusPack = null;
  const nextPacks = [...profile.unopenedPacks];
  if (outcome === "win") {
    bonusPack = {
      packId: crypto.randomUUID(),
      tier: "standard",
      size: "small",
      grantedAt: nowIso,
      source: `best22_sim_${dayKey}`,
    };
    nextPacks.push(bonusPack);
  }

  const slotIdMap = {};
  for (const [k, v] of Object.entries(validSlotMap)) slotIdMap[k] = v.id;

  const summaryRecord = {
    dateKey: dayKey,
    weekKey: dayKey,
    opponentId: opponent.id,
    opponentYear: opponent.year,
    opponentTitle: opponent.title,
    opponentBlurb: opponent.blurb,
    opponentClub: opponent.club,
    opponentAvgOvr: opponent.avgOvr,
    opponentTopStars: opponent.topStars,
    userTopStars: topUserStars.map((c) => ({
      id: c.id,
      name: c.name,
      club: c.club,
      pos: c.slotCode || c.pos,
      ovr: c.ovr,
      effectiveOvr: c.effectiveOvr,
      totalDelta: c.totalDelta,
    })),
    userAvgPower,
    userScore: sim.userTotal,
    userDisplay: sim.userDisplay,
    oppScore: sim.oppTotal,
    oppDisplay: sim.oppDisplay,
    margin: sim.margin,
    outcome,
    quarters: sim.quarters,
    bog,
    tokensEarned,
    bonusPackGranted: Boolean(bonusPack),
    playedAt: nowIso,
  };

  const nextProfile = normalizeCardProfile({
    ...profile,
    draftTokens: profile.draftTokens + tokensEarned,
    unopenedPacks: nextPacks,
    best22: {
      squadIds: usedIds,
      slotMap: slotIdMap,
      effectiveAvgOvr: userAvgPower,
      ...(cleanCap ? { captainId: cleanCap } : {}),
      ...(cleanVc ? { viceCaptainId: cleanVc } : {}),
      updatedAt: nowIso,
    },
    grantLedger: {
      ...profile.grantLedger,
      best22Sim: {
        ...(profile.grantLedger?.best22Sim || {}),
        [dayKey]: summaryRecord,
      },
    },
  });

  return {
    nextProfile,
    result: summaryRecord,
    bonusPack,
    draftTokens: nextProfile.draftTokens,
    unopenedPacks: nextProfile.unopenedPacks,
  };
}

export function saveBest22SquadOnProfile(
  inputProfile,
  {
    squadIds = [],
    slotMap = null,
    captainId = "",
    viceCaptainId = "",
    nowIso = new Date().toISOString(),
    rosterIndex,
  } = {}
) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const { validSlotMap, usedIds } = buildValidatedBest22SlotMap(profile, roster, {
    slotMap,
    squadIds,
  });

  if (usedIds.length < BEST22_SIM_MIN_SQUAD) {
    throw makeError(
      `Fill at least ${BEST22_SIM_MIN_SQUAD} slots in your Best 22 to publish to the Community Ladder.`,
      "INSUFFICIENT_SQUAD",
      400
    );
  }
  const cleanCap = usedIds.includes(String(captainId || "").trim())
    ? String(captainId).trim()
    : "";
  const cleanVc =
    usedIds.includes(String(viceCaptainId || "").trim()) &&
    String(viceCaptainId).trim() !== cleanCap
      ? String(viceCaptainId).trim()
      : "";

  const evalRes = evaluateBest22Ratings(validSlotMap, {
    captainId: cleanCap,
    viceCaptainId: cleanVc,
  });
  const slotIdMap = {};
  for (const [k, v] of Object.entries(validSlotMap)) slotIdMap[k] = v.id;

  const nextProfile = normalizeCardProfile({
    ...profile,
    best22: {
      squadIds: usedIds,
      slotMap: slotIdMap,
      effectiveAvgOvr: evalRes.effectiveAvgOvr,
      ...(cleanCap ? { captainId: cleanCap } : {}),
      ...(cleanVc ? { viceCaptainId: cleanVc } : {}),
      updatedAt: nowIso,
    },
  });
  return {
    nextProfile,
    best22: nextProfile.best22,
  };
}

// ============================================================================
// #12 — Revamped Weekly "Tournament Draft" (5 Rounds vs 7 Rival AFL Clubs)
// Set positions: DEF, MID, RUC, FWD, UTL (+1 right pos, 0 UTL, -2 wrong pos,
// +1..+3 same club, +1 same state). Quarter-by-quarter 8-team knockout sim!
// Versioned ledger key ("v2") resets all users cleanly for the new format.
// Official 10x rewards: 3-0 = Small Standard Pack + 150 🪙 | 2-1 = 150 🪙 | 1-2 = 100 🪙 | 0-3 = 50 🪙
// Unlimited "Replay for Fun" (practice: true) awards 0 tokens & 0 packs.
// ============================================================================
export const DRAFT_GAUNTLET_LEDGER_VERSION = "v2";

const DRAFT_ROUND_TIERS = [
  { round: 1, label: "Round 1 · Marquee Star", minOvr: 85, maxOvr: 94 },
  { round: 2, label: "Round 2 · Prime Playmaker", minOvr: 80, maxOvr: 88 },
  { round: 3, label: "Round 3 · Spine Pillar", minOvr: 75, maxOvr: 84 },
  { round: 4, label: "Round 4 · Key Role", minOvr: 70, maxOvr: 80 },
  { round: 5, label: "Round 5 · Finals X-Factor", minOvr: 64, maxOvr: 86 },
];

function draftLedgerKeyFor(weekKey) {
  return `${weekKey}:${DRAFT_GAUNTLET_LEDGER_VERSION}`;
}

function buildTournamentDraftData(roster, profile, seedStr) {
  const rng = makeSeededRng(seedStr);
  const allClubs = Object.keys(roster.byClub).sort();
  const shuffledClubs = [...allClubs];
  for (let i = shuffledClubs.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [shuffledClubs[i], shuffledClubs[j]] = [shuffledClubs[j], shuffledClubs[i]];
  }
  const rivalClubs = shuffledClubs.slice(0, 7);

  const usedIds = new Set();
  const pickFromPool = (pool, posPref = null) => {
    let candidates = pool.filter((p) => !usedIds.has(p.id));
    if (posPref) {
      const byPos = candidates.filter((p) => normPos(p.pos) === posPref);
      if (byPos.length > 0) candidates = byPos;
    }
    if (!candidates.length) {
      candidates = roster.players.filter((p) => !usedIds.has(p.id));
    }
    if (!candidates.length) return null;
    const picked = candidates[Math.floor(rng() * candidates.length)];
    usedIds.add(picked.id);
    return picked;
  };

  // Pre-build 7 rival club squads (5 rounds) + user's 6 options per round (covering DEF/MID/RUC/FWD)
  const rivalSquads = rivalClubs.map((clubCode) => ({
    club: clubCode,
    picks: [],
  }));

  const rounds = DRAFT_ROUND_TIERS.map((tier, rIdx) => {
    const tierPool = roster.players.filter(
      (p) =>
        !usedIds.has(p.id) &&
        (p.ovr || 70) >= tier.minOvr &&
        (p.ovr || 70) <= tier.maxOvr
    );

    // Guarantee user sees a balanced 6-player board each round (1 DEF, 1 MID, 1 RUC, 1 FWD + 2 flex)
    const userOptions = [];
    const desiredPositions = ["DEF", "MID", "RUC", "FWD", null, null];
    for (const posPref of desiredPositions) {
      const chosen = pickFromPool(tierPool, posPref);
      if (chosen) {
        userOptions.push({
          id: chosen.id,
          name: chosen.name,
          club: chosen.club,
          pos: chosen.pos,
          guernsey: chosen.guernsey,
          ovr: chosen.ovr,
          rarity: chosen.rarity,
          owned: Boolean(profile.collection[chosen.id]?.totalPulled >= 1),
        });
      }
    }

    // 7 rival clubs make their picks off the board in this round!
    const slotOrder = ["DEF", "MID", "RUC", "FWD", "UTL"];
    const rivalPicksThisRound = rivalSquads.map((rv, rvIdx) => {
      const targetSlot = slotOrder[(rIdx + rvIdx) % 5];
      const posPref = targetSlot === "UTL" ? null : targetSlot;
      const chosen = pickFromPool(tierPool, posPref);
      const entry = chosen
        ? {
            clubPickedBy: rv.club,
            slot: targetSlot,
            id: chosen.id,
            name: chosen.name,
            club: chosen.club,
            pos: chosen.pos,
            guernsey: chosen.guernsey,
            ovr: chosen.ovr,
            rarity: chosen.rarity,
          }
        : null;
      if (entry) rv.picks.push(entry);
      return entry;
    }).filter(Boolean);

    return {
      round: tier.round,
      label: tier.label,
      options: userOptions,
      rivalPicks: rivalPicksThisRound,
    };
  });

  // Rate each rival club's 5-man squad with the exact same Draft 5 chemistry rules
  const ratedRivals = rivalSquads.map((rv) => {
    const rated = evaluateDraft5Ratings(
      rv.picks.map((p) => ({ slot: p.slot, player: p }))
    );
    return {
      club: rv.club,
      players: rated.players,
      avgEffectiveOvr: rated.avgEffectiveOvr,
      totalEffective: rated.totalEffective,
    };
  });

  return { rounds, rivals: ratedRivals };
}

export function getDraftGauntletBoard(
  inputProfile,
  {
    weekKey = getMelbourneWeekKey(),
    practice = false,
    practiceSeed = "",
    rosterIndex,
  } = {}
) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const seedKey = practice
    ? `draft-v2-practice|${practiceSeed || crypto.randomUUID()}`
    : `draft-v2-official|${weekKey}|${profile.playerId}`;
  const { rounds, rivals } = buildTournamentDraftData(roster, profile, seedKey);

  const ledgerEntry =
    profile.grantLedger?.draftGauntlet?.[draftLedgerKeyFor(weekKey)] || null;

  return {
    weekKey,
    practice: Boolean(practice),
    practiceSeed: practice ? seedKey : "",
    slots: DRAFT5_SLOTS,
    rounds,
    rivals,
    playedThisWeek: Boolean(ledgerEntry),
    lastResult: ledgerEntry,
  };
}

export function playDraftGauntletOnProfile(
  inputProfile,
  {
    assignments = null,
    pickIds = [],
    gameplan = "",
    weekKey = getMelbourneWeekKey(),
    practice = false,
    practiceSeed = "",
    nowIso = new Date().toISOString(),
    rosterIndex,
  } = {}
) {
  const roster = rosterIndex || loadRosterIndex();
  const profile = normalizeCardProfile(inputProfile);
  const ledgerKey = draftLedgerKeyFor(weekKey);
  const validGameplan = DRAFT_GAMEPLANS[String(gameplan || "").toLowerCase()]
    ? String(gameplan).toLowerCase()
    : "";

  if (!practice && profile.grantLedger?.draftGauntlet?.[ledgerKey]) {
    throw makeError(
      "You have already completed this week's official Weekly Draft! Use Replay for Fun (No Rewards) to play again.",
      "DRAFT_GAUNTLET_ALREADY_PLAYED",
      409
    );
  }

  const seedKey = practice
    ? practiceSeed || `draft-v2-practice|${crypto.randomUUID()}`
    : `draft-v2-official|${weekKey}|${profile.playerId}`;
  const { rounds, rivals } = buildTournamentDraftData(roster, profile, seedKey);

  // Support both new `assignments: [{ slot, cardId }]` (5 rounds) and legacy `pickIds: [id1..id5]`
  const slotIds = ["DEF", "MID", "RUC", "FWD", "UTL"];
  const normalizedAssignments = [];
  if (Array.isArray(assignments) && assignments.length === 5) {
    const usedSlots = new Set();
    for (let i = 0; i < 5; i += 1) {
      const a = assignments[i] || {};
      const slot = String(a.slot || "").toUpperCase();
      const cid = String(a.cardId || a.id || "").trim();
      if (!slotIds.includes(slot) || usedSlots.has(slot)) {
        throw makeError(
          "Assign 1 drafted player to each of DEF, MID, RUC, FWD, and UTL.",
          "INVALID_DRAFT_SLOTS",
          400
        );
      }
      const roundIdx = Number.isInteger(a.roundIndex) ? a.roundIndex : i;
      const opt =
        rounds[roundIdx]?.options?.find((o) => o.id === cid) ||
        rounds.flatMap((r) => r.options).find((o) => o.id === cid);
      if (!opt) {
        throw makeError(
          `Invalid selection for Round ${i + 1}.`,
          "INVALID_DRAFT_PICK_OPTION",
          400
        );
      }
      usedSlots.add(slot);
      normalizedAssignments.push({ slot, player: opt });
    }
  } else if (Array.isArray(pickIds) && pickIds.length === 5) {
    for (let i = 0; i < 5; i += 1) {
      const cid = String(pickIds[i] || "").trim();
      const opt = rounds[i]?.options?.find((o) => o.id === cid);
      if (!opt) {
        throw makeError(
          `Invalid selection for Round ${i + 1}.`,
          "INVALID_DRAFT_PICK_OPTION",
          400
        );
      }
      normalizedAssignments.push({ slot: slotIds[i], player: opt });
    }
  } else {
    throw makeError(
      "Draft 1 player in each of the 5 rounds and fill DEF, MID, RUC, FWD & UTL.",
      "INVALID_DRAFT_PICKS",
      400
    );
  }

  // Ensure all 5 players come from distinct rounds (1 per round)
  const usedCardIds = new Set(normalizedAssignments.map((a) => a.player.id));
  if (usedCardIds.size !== 5) {
    throw makeError("Cannot draft the same player twice.", "DUPLICATE_DRAFT_PICK", 400);
  }

  const userRated = evaluateDraft5Ratings(normalizedAssignments);

  // Sort 7 rival squads from weakest to strongest for QF -> SF -> GF progression
  const sortedRivals = [...rivals].sort((a, b) => a.avgEffectiveOvr - b.avgEffectiveOvr);
  const qfOpp = sortedRivals[1] || sortedRivals[0];
  const sfOpp = sortedRivals[4] || sortedRivals[1] || sortedRivals[0];
  const gfOpp = sortedRivals[6] || sortedRivals[sortedRivals.length - 1];
  const otherRivals = sortedRivals.filter(
    (r) => r.club !== qfOpp?.club && r.club !== sfOpp?.club && r.club !== gfOpp?.club
  );
  const bracketOpponents = [
    { stage: 1, name: "Quarter-Final", rival: qfOpp },
    { stage: 2, name: "Semi-Final", rival: sfOpp },
    { stage: 3, name: "Grand Final", rival: gfOpp },
  ];

  const rng = makeSeededRng(
    `draft-v2-ko|${seedKey}|${validGameplan}|${normalizedAssignments.map((a) => `${a.slot}:${a.player.id}`).join(",")}`
  );

  const matches = [];
  let wins = 0;
  for (const b of bracketOpponents) {
    const opp = b.rival;
    const sim = simulateQuarterByQuarterMatch({
      rng,
      userAvg: userRated.avgEffectiveOvr,
      oppAvg: opp.avgEffectiveOvr,
      userStars: userRated.players,
      oppStars: opp.players,
      userLabel: "Your Draft V",
      oppLabel: `${opp.club} Draft V`,
      gameplan: validGameplan,
    });
    // Tie-breaker in finals: extra point to higher effective OVR
    let userFinal = sim.userTotal;
    let oppFinal = sim.oppTotal;
    let won = userFinal > oppFinal;
    if (userFinal === oppFinal) {
      if (userRated.avgEffectiveOvr >= opp.avgEffectiveOvr) {
        userFinal += 1;
        won = true;
      } else {
        oppFinal += 1;
        won = false;
      }
    }
    if (won) wins += 1;

    matches.push({
      stage: b.stage,
      name: b.name,
      gameplan: validGameplan,
      oppClub: opp.club,
      oppName: `${opp.club} Tournament V`,
      oppAvgOvr: opp.avgEffectiveOvr,
      oppLineup: opp.players,
      userAvgOvr: userRated.avgEffectiveOvr,
      userLineup: userRated.players,
      userScore: userFinal,
      userDisplay: sim.userDisplay,
      oppScore: oppFinal,
      oppDisplay: sim.oppDisplay,
      margin: userFinal - oppFinal,
      quarters: sim.quarters,
      won,
    });
  }

  // Visual 8-Club Knockout Bracket structure (QF -> SF -> GF)
  const rA = otherRivals[0] || sortedRivals[0];
  const rB = otherRivals[1] || sortedRivals[2] || sortedRivals[0];
  const rC = otherRivals[2] || sortedRivals[3] || sortedRivals[0];
  const rD = otherRivals[3] || sortedRivals[5] || sortedRivals[0];
  const qf4Winner = (rC?.avgEffectiveOvr || 0) >= (rD?.avgEffectiveOvr || 0) ? rC : rD;
  const bracket = {
    qf: [
      {
        id: "qf1",
        home: { club: "YOU", name: "Your Draft V", ovr: userRated.avgEffectiveOvr, isUser: true },
        away: { club: qfOpp.club, name: qfOpp.club, ovr: qfOpp.avgEffectiveOvr },
        winnerClub: matches[0]?.won ? "YOU" : qfOpp.club,
        score: matches[0] ? `${matches[0].userScore}–${matches[0].oppScore}` : "",
      },
      {
        id: "qf2",
        home: { club: sfOpp.club, name: sfOpp.club, ovr: sfOpp.avgEffectiveOvr },
        away: { club: rA.club, name: rA.club, ovr: rA.avgEffectiveOvr },
        winnerClub: sfOpp.club,
      },
      {
        id: "qf3",
        home: { club: gfOpp.club, name: gfOpp.club, ovr: gfOpp.avgEffectiveOvr },
        away: { club: rB.club, name: rB.club, ovr: rB.avgEffectiveOvr },
        winnerClub: gfOpp.club,
      },
      {
        id: "qf4",
        home: { club: rC.club, name: rC.club, ovr: rC.avgEffectiveOvr },
        away: { club: rD.club, name: rD.club, ovr: rD.avgEffectiveOvr },
        winnerClub: qf4Winner.club,
      },
    ],
    sf: [
      {
        id: "sf1",
        home: { club: "YOU", name: "Your Draft V", ovr: userRated.avgEffectiveOvr, isUser: true },
        away: { club: sfOpp.club, name: sfOpp.club, ovr: sfOpp.avgEffectiveOvr },
        winnerClub: matches[1]?.won ? "YOU" : sfOpp.club,
        score: matches[1] ? `${matches[1].userScore}–${matches[1].oppScore}` : "",
      },
      {
        id: "sf2",
        home: { club: gfOpp.club, name: gfOpp.club, ovr: gfOpp.avgEffectiveOvr },
        away: { club: qf4Winner.club, name: qf4Winner.club, ovr: qf4Winner.avgEffectiveOvr },
        winnerClub: gfOpp.club,
      },
    ],
    gf: {
      id: "gf",
      home: { club: "YOU", name: "Your Draft V", ovr: userRated.avgEffectiveOvr, isUser: true },
      away: { club: gfOpp.club, name: gfOpp.club, ovr: gfOpp.avgEffectiveOvr },
      winnerClub: matches[2]?.won ? "YOU" : gfOpp.club,
      score: matches[2] ? `${matches[2].userScore}–${matches[2].oppScore}` : "",
    },
  };

  const isChampion = wins === 3;
  // 10x Official Weekly Rewards; Fun Replay awards 0 tokens & 0 packs
  const tokensEarned = practice
    ? 0
    : isChampion
      ? 150
      : wins === 2
        ? 150
        : wins === 1
          ? 100
          : 50;

  let bonusPack = null;
  const nextPacks = [...profile.unopenedPacks];
  if (!practice && isChampion) {
    bonusPack = {
      packId: crypto.randomUUID(),
      tier: "standard",
      size: "small",
      grantedAt: nowIso,
      source: `draft_gauntlet_${weekKey}`,
    };
    nextPacks.push(bonusPack);
  }

  const summaryRecord = {
    weekKey,
    practice: Boolean(practice),
    gameplan: validGameplan,
    drafted: userRated.players,
    baseTeamPower: userRated.totalBase,
    totalUserPower: userRated.totalEffective,
    avgEffectiveOvr: userRated.avgEffectiveOvr,
    matches,
    bracket,
    wins,
    losses: 3 - wins,
    isChampion,
    tokensEarned,
    bonusPackGranted: Boolean(bonusPack),
    playedAt: nowIso,
  };

  if (practice) {
    return {
      nextProfile: profile,
      result: summaryRecord,
      bonusPack: null,
      draftTokens: profile.draftTokens,
      unopenedPacks: profile.unopenedPacks,
    };
  }

  const nextProfile = normalizeCardProfile({
    ...profile,
    draftTokens: profile.draftTokens + tokensEarned,
    unopenedPacks: nextPacks,
    grantLedger: {
      ...profile.grantLedger,
      draftGauntlet: {
        ...(profile.grantLedger?.draftGauntlet || {}),
        [ledgerKey]: summaryRecord,
      },
    },
  });

  return {
    nextProfile,
    result: summaryRecord,
    bonusPack,
    draftTokens: nextProfile.draftTokens,
    unopenedPacks: nextProfile.unopenedPacks,
  };
}

/**
 * Records a completed Chase 23-0 full-season run onto the player's profile for the
 * Community Mini-Leaderboard (zero tokens, zero packs — purely for fun & bragging rights).
 */
export function recordChase23RunOnProfile(
  inputProfile,
  {
    wins = 0,
    pct = 100,
    wonFlag = false,
    effOvr = 0,
    poolMode = "all",
    brownlowSummary = "",
    colemanSummary = "",
    nowIso = new Date().toISOString(),
  } = {}
) {
  const profile = normalizeCardProfile(inputProfile);
  const w = Math.max(0, Math.min(23, Math.floor(Number(wins) || 0)));
  const p = Math.max(0, Math.min(999.9, Math.round((Number(pct) || 0) * 10) / 10));
  const o = Math.max(0, Math.min(99, Math.round((Number(effOvr) || 0) * 10) / 10));
  const prev = profile.chase23Best || {
    bestWins: 0,
    bestPct: 0,
    flags: 0,
    undefeated: 0,
    runs: 0,
    bestEffOvr: 0,
    poolMode: "all",
  };

  const isBetter =
    w > (prev.bestWins || 0) ||
    (w === (prev.bestWins || 0) && p > (prev.bestPct || 0));

  const nextBest = {
    bestWins: isBetter ? w : prev.bestWins || 0,
    bestPct: isBetter ? p : prev.bestPct || 0,
    flags: (prev.flags || 0) + (wonFlag ? 1 : 0),
    undefeated: (prev.undefeated || 0) + (w === 23 ? 1 : 0),
    runs: (prev.runs || 0) + 1,
    bestEffOvr: Math.max(prev.bestEffOvr || 0, o),
    poolMode: isBetter ? (poolMode === "owned" ? "owned" : "all") : prev.poolMode || "all",
    ...(brownlowSummary
      ? { brownlowSummary: String(brownlowSummary).slice(0, 60) }
      : prev.brownlowSummary
        ? { brownlowSummary: prev.brownlowSummary }
        : {}),
    ...(colemanSummary
      ? { colemanSummary: String(colemanSummary).slice(0, 60) }
      : prev.colemanSummary
        ? { colemanSummary: prev.colemanSummary }
        : {}),
    updatedAt: nowIso,
  };

  const nextProfile = normalizeCardProfile({
    ...profile,
    chase23Best: nextBest,
  });

  return {
    nextProfile,
    chase23Best: nextProfile.chase23Best,
  };
}

