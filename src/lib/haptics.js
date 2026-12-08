/**
 * Lightweight, safe haptic feedback helper for mobile taps & confirmations.
 * Silently no-ops on desktop or browsers without Vibration API support.
 */
export function hapticTap(pattern = 10) {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported browsers
  }
}
