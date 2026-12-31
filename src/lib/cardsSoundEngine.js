// Optional synthesized Web Audio API sound effects for My Collection (#19).
// Zero external audio assets; respects 1-tap mute toggle persisted in localStorage.

const MUTE_STORAGE_KEY = "fda_cards_sfx_muted_v1";

let audioCtx = null;
const listeners = new Set();

function readMuted() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

let mutedState = readMuted();

export function isCardsSfxMuted() {
  return mutedState;
}

export function setCardsSfxMuted(nextMuted) {
  mutedState = Boolean(nextMuted);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, mutedState ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }
  listeners.forEach((fn) => {
    try {
      fn(mutedState);
    } catch {
      // ignore
    }
  });
}

export function toggleCardsSfxMuted() {
  const next = !mutedState;
  setCardsSfxMuted(next);
  if (!next) {
    playUiClick();
  }
  return next;
}

export function subscribeCardsSfxMuted(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function getContext() {
  if (mutedState || typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(ctx, freq, startOffset, duration, type = "sine", peakGain = 0.08, endFreq = null) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peakGain, now + Math.min(0.02, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playUiClick() {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 520, 0, 0.055, "triangle", 0.05, 680);
}

// Crisp filtered foil tear + rising shimmer whoosh
export function playPackRip() {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const duration = 0.24;
    const sampleRate = ctx.sampleRate;
    const bufferSize = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      // Crinkly foil envelope
      const progress = i / bufferSize;
      const env = Math.sin(progress * Math.PI) * (0.65 + 0.35 * Math.sin(progress * 42));
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(4200, ctx.currentTime + duration);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0.11, ctx.currentTime + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
    noise.stop(ctx.currentTime + duration + 0.02);

    // Subtle rising shimmer undertone
    playTone(ctx, 320, 0.04, 0.18, "sine", 0.04, 740);
  } catch {
    // ignore Web Audio errors
  }
}

// Card flip sound scaled to rarity tier
export function playCardFlip(rarity = "common") {
  const ctx = getContext();
  if (!ctx) return;
  const r = String(rarity || "common").toLowerCase();
  if (r === "legendary") {
    // Celebratory major-9th arpeggio fanfare
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66];
    notes.forEach((n, idx) => {
      playTone(ctx, n, idx * 0.065, 0.36, idx === notes.length - 1 ? "triangle" : "sine", 0.085);
    });
    playTone(ctx, 261.63, 0, 0.42, "triangle", 0.06);
  } else if (r === "epic") {
    // Dramatic 3-note purple swell
    playTone(ctx, 440, 0, 0.22, "triangle", 0.075);
    playTone(ctx, 554.37, 0.06, 0.24, "sine", 0.075);
    playTone(ctx, 659.25, 0.12, 0.3, "triangle", 0.085);
  } else if (r === "rare") {
    // Bright two-note crystalline pluck
    playTone(ctx, 493.88, 0, 0.12, "triangle", 0.065);
    playTone(ctx, 739.99, 0.055, 0.16, "sine", 0.07);
  } else if (r === "uncommon") {
    // Clean upward pop
    playTone(ctx, 420, 0, 0.1, "triangle", 0.055, 560);
  } else {
    // Snappy soft card flick
    playTone(ctx, 310, 0, 0.075, "triangle", 0.05, 430);
  }
}

// Metallic sparkle chime when Silver Foil or Gold Holo upgrades
export function playFoilShimmer(variant = "silver_foil") {
  const ctx = getContext();
  if (!ctx) return;
  const isGold = variant === "gold_holo";
  const base = isGold ? [1046.5, 1318.5, 1567.98, 2093] : [880, 1174.66, 1567.98];
  base.forEach((freq, i) => {
    playTone(ctx, freq, 0.08 + i * 0.05, 0.24, "sine", isGold ? 0.065 : 0.05);
  });
}

// Crisp turf/slot lock-in sound for Best 22 squad builder
export function playSquadSlot() {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 220, 0, 0.06, "sine", 0.06, 140);
  playTone(ctx, 620, 0.025, 0.085, "triangle", 0.05, 760);
}

// Warm chord for crafting a player
export function playCraftSuccess() {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 392, 0, 0.2, "triangle", 0.065);
  playTone(ctx, 493.88, 0.05, 0.22, "sine", 0.065);
  playTone(ctx, 587.33, 0.1, 0.26, "triangle", 0.075);
}

// Soft tactile tick for tab switches & filter clicks
export function playTabSwitch() {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 460, 0, 0.04, "sine", 0.038, 580);
}

// Rarity-scaled radial burst swell when a ripped pack opens
export function playPackBurst(rarity = "common") {
  const ctx = getContext();
  if (!ctx) return;
  const r = String(rarity || "common").toLowerCase();
  if (r === "legendary") {
    playTone(ctx, 220, 0, 0.28, "triangle", 0.07, 880);
    playTone(ctx, 523.25, 0.06, 0.26, "sine", 0.075, 1046.5);
  } else if (r === "epic") {
    playTone(ctx, 260, 0, 0.24, "triangle", 0.065, 660);
    playTone(ctx, 440, 0.05, 0.22, "sine", 0.065, 880);
  } else if (r === "rare") {
    playTone(ctx, 300, 0, 0.18, "triangle", 0.055, 600);
  } else {
    playTone(ctx, 280, 0, 0.14, "sine", 0.045, 480);
  }
}

// Metallic coin ka-ching for Token Shop purchases
export function playShopPurchase() {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 987.77, 0, 0.09, "sine", 0.065);
  playTone(ctx, 1318.51, 0.065, 0.22, "triangle", 0.075);
}

// Triumphant 4-note fanfare for Club Master & Mini-Binder Set rewards
export function playRewardFanfare() {
  const ctx = getContext();
  if (!ctx) return;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((n, i) => {
    playTone(ctx, n, i * 0.07, i === 3 ? 0.4 : 0.18, i === 3 ? "triangle" : "sine", 0.08);
  });
}

// 5-Card Clash round outcome audio ("win" | "draw" | "loss")
export function playClashRound(outcome = "win") {
  const ctx = getContext();
  if (!ctx) return;
  if (outcome === "win") {
    playTone(ctx, 440, 0, 0.09, "triangle", 0.065, 587.33);
    playTone(ctx, 659.25, 0.065, 0.16, "sine", 0.075);
  } else if (outcome === "draw") {
    playTone(ctx, 360, 0, 0.09, "triangle", 0.05);
    playTone(ctx, 360, 0.09, 0.09, "triangle", 0.045);
  } else {
    playTone(ctx, 260, 0, 0.14, "sawtooth", 0.045, 165);
  }
}

// Final 5-Card Clash match result fanfare
export function playClashVictory(won = true) {
  const ctx = getContext();
  if (!ctx) return;
  if (won) {
    const chord = [440, 554.37, 659.25, 880];
    chord.forEach((n, i) => {
      playTone(ctx, n, i * 0.06, 0.34, "triangle", 0.075);
    });
  } else {
    playTone(ctx, 349.23, 0, 0.18, "triangle", 0.055, 293.66);
    playTone(ctx, 261.63, 0.14, 0.24, "sine", 0.05);
  }
}

// Rapid 3-card fan whoosh for Lucky Dip choice reveal
export function playLuckyDipDeal() {
  const ctx = getContext();
  if (!ctx) return;
  [0, 0.08, 0.16].forEach((offset, i) => {
    playTone(ctx, 340 + i * 90, offset, 0.1, "triangle", 0.055, 520 + i * 110);
  });
}

// Shimmering lock-in chime when picking 1-of-3 Lucky Dip card
export function playLuckyDipPick() {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 587.33, 0, 0.14, "triangle", 0.075);
  playTone(ctx, 880, 0.06, 0.22, "sine", 0.08);
  playTone(ctx, 1174.66, 0.12, 0.3, "triangle", 0.075);
}

// Subtle pin/unpin click for Showcase
export function playPinToggle(pinned = true) {
  const ctx = getContext();
  if (!ctx) return;
  playTone(
    ctx,
    pinned ? 520 : 480,
    0,
    0.07,
    "triangle",
    0.05,
    pinned ? 780 : 340
  );
}

// Gentle low buzz for invalid action / insufficient tokens
export function playErrorBuzz() {
  const ctx = getContext();
  if (!ctx) return;
  playTone(ctx, 190, 0, 0.12, "sawtooth", 0.04, 150);
}

