import { getArcadeShareUrl } from "./arcadeService";

const SIG_SALT = "fda-challenge-v1";

function sigFor(game, beat, from) {
  const s = `${game}|${beat}|${from}|${SIG_SALT}`;
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Per-game share link (serves a game-specific link preview). Optionally a "beat my score" challenge. */
export function buildGameShareUrl(gameId, { score, from } = {}) {
  const base = getArcadeShareUrl().replace(/\/+$/, "");
  if (!gameId) return base;
  const qs = new URLSearchParams();
  const n = Number(score);
  if (Number.isFinite(n) && n > 0 && from) {
    const name = String(from).slice(0, 24);
    qs.set("beat", String(Math.round(n)));
    qs.set("from", name);
    qs.set("s", sigFor(gameId, Math.round(n), name));
  }
  const q = qs.toString();
  return `${base}/g/${encodeURIComponent(gameId)}${q ? `?${q}` : ""}`;
}

/** Reads a challenge from the current URL (?g=&beat=&from=&s=). Returns null if absent/invalid. */
export function readChallengeFromUrl(search = window.location.search) {
  const p = new URLSearchParams(search);
  const game = p.get("g");
  if (!game) return null;
  const beat = Number(p.get("beat"));
  const from = (p.get("from") || "").slice(0, 24);
  const valid =
    Number.isFinite(beat) && beat > 0 && from && p.get("s") === sigFor(game, beat, from);
  return { game, beat: valid ? beat : 0, from: valid ? from : "" };
}

/**
 * Opens the native share sheet when available (mobile), otherwise copies to the clipboard.
 * Returns "shared" | "copied" | "cancelled" | "failed".
 */
export async function shareResult(text, { gameId, score, from, onToast, copiedMsg } = {}) {
  const base = getArcadeShareUrl().replace(/\/+$/, "");
  const url = buildGameShareUrl(gameId, { score, from });
  const body = String(text || "");
  const finalText = body.includes(base)
    ? body.split(base).join(url)
    : `${body}\nPlay: ${url}`;

  const canNativeShare =
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");
  if (canNativeShare) {
    try {
      await navigator.share({ text: finalText });
      onToast?.("Shared! 🎉");
      return "shared";
    } catch (err) {
      if (err?.name === "AbortError") return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(finalText);
    onToast?.(copiedMsg || "Copied result to clipboard!");
    return "copied";
  } catch {
    onToast?.("Could not copy — try again");
    return "failed";
  }
}
