import { CONFIG } from "../data/config";

const HAPTICS_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_haptics`;

export function isHapticsEnabled() {
  try {
    return localStorage.getItem(HAPTICS_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setHapticsEnabled(enabled) {
  try {
    localStorage.setItem(HAPTICS_KEY, enabled ? "on" : "off");
  } catch {
    // ignore storage errors
  }
}

/**
 * Lightweight, safe haptic feedback helper for mobile taps & confirmations.
 * Respects the user's Haptic Feedback preference and silently no-ops when unsupported.
 */
export function hapticTap(pattern = 10) {
  if (!isHapticsEnabled()) return;
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported browsers
  }
}
