// Per-game link preview + redirect: /g/:game -> /api/og?game=:game
// Crawlers (WhatsApp, iMessage, Facebook, X) read the OG tags; humans are redirected into the game.
const GAMES = {
  footydle: ["Footydle", "Guess the mystery AFL player in 8 tries — clues for club, age, height & more."],
  top10: ["Top 10 Blitz", "Name the top 10 for a footy stat before the clock runs out."],
  grid: ["Footy Grid", "Fill the 3x3 grid with players who fit both the row and column."],
  higherlower: ["Higher or Lower", "Is the next AFL stat higher or lower? 10 rounds, one mistake at a time."],
  careerpath: ["Career Path", "6 clues to name the AFL player from their career."],
  blindbox: ["Blind Box Score", "Name the player behind one iconic stat line."],
  umpireseye: ["Umpire's Eye", "Give out the 3-2-1 Brownlow votes like the umpires did."],
  blind3v: ["Who Polled the 3?", "Pick who polled the 3 votes in a real match."],
  brownlowhilo: ["Brownlow Votes Hi/Lo", "Did he poll more or fewer votes? 10 rapid-fire rounds."],
  stattarget: ["Stat Target", "Get as close as you can to the target without busting."],
  teammatechain: ["Teammate Chain", "Link two players through shared teammates in as few hops as possible."],
  statladder: ["Stat Ladder", "Rank the players from highest to lowest for the stat."],
};

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export default function handler(req, res) {
  const game = String(req.query.game || "").toLowerCase();
  const meta = GAMES[game];
  const host = req.headers["x-forwarded-host"] || req.headers.host || "footy-daily-arcade.vercel.app";
  const origin = `https://${host}`;
  const beat = Number(req.query.beat) || 0;
  const from = String(req.query.from || "").slice(0, 24);
  const qs = new URLSearchParams({ g: meta ? game : "" });
  for (const k of ["beat", "from", "s"]) if (req.query[k]) qs.set(k, String(req.query[k]));
  const target = `${origin}/?${qs.toString()}`;

  const title = meta
    ? beat && from
      ? `${from} scored ${beat} in ${meta[0]} — can you beat it?`
      : `${meta[0]} · Footy Daily Arcade`
    : "Footy Daily Arcade — 12 Daily Footy Stat Games";
  const desc = meta ? meta[1] : "12 fresh Aussie Rules footy puzzles every day. Free to play with live leaderboards.";
  const image = meta ? `${origin}/og/${game}.jpg` : `${origin}/arcade-og.png?v=2`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Footy Daily Arcade">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:url" content="${esc(target)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}"><meta name="twitter:image" content="${esc(image)}">
<meta http-equiv="refresh" content="0;url=${esc(target)}"></head>
<body><script>location.replace(${JSON.stringify(target)});</script>
<p><a href="${esc(target)}">Play ${esc(meta ? meta[0] : "Footy Daily Arcade")}</a></p></body></html>`);
}
