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
  { cardIds, dateKey = getMelbourneDateKey(), nowIso = new Date().toISOString(), rosterIndex } = {}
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

    const userPower =
      card.ovr +
      foilBonus +
      posBonus +
      clubBoostBonus +
      twistBonus +
      synergyBonus +
      collectorBonus;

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
