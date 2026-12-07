/**
 * Format full player name into compact mobile format, e.g.:
 * "Patrick Cripps" -> "P. Cripps"
 * "Nasiah Wanganeen-Milera" -> "N. Wanganeen-Milera"
 * "Jordan de Goey" -> "J. de Goey"
 */
export function shortPlayerName(name) {
  if (!name || typeof name !== "string") return "";
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;
  return `${parts[0][0]}. ${parts.slice(1).join(" ")}`;
}
