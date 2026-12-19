import { hapticTap } from "../../lib/haptics";

const HOWTO_CONTENT = {
  footydle: {
    goal: "Guess today's mystery active player in 7 tries.",
    bullets: [
      "Each guess reveals colour-coded clues across Club, State, Pos, Jumper #, Age, Games, and Goals.",
      "Arrows (↑ / ↓) show whether the target's number is higher or lower.",
      "Solve in fewer guesses for a higher score (100 → 40 pts).",
    ],
    examples: [
      { tone: "green", tile: "VIC", desc: "Exact match (same club, state, position, or number)." },
      { tone: "yellow", tile: "SYD", desc: "Close — former club, shared club colours (e.g. Red/White), or within range." },
      { tone: "gray", tile: "FWD", desc: "No match on this attribute." },
    ],
  },
  top10: {
    goal: "Crack as many names on today's real Top-10 stat leaderboard as you can in 12 guesses.",
    bullets: [
      "Search and pick players who belong in the Top 10 for today's stat prompt.",
      "Each correct name reveals their exact rank (#1–#10) and stat total.",
      "Score 10 pts for every Top-10 player found (up to 100 pts).",
    ],
    examples: [
      { tone: "green", tile: "#1", desc: "Player is in the Top 10 — slot locked in (+10 pts)." },
      { tone: "gray", tile: "✕", desc: "Outside the Top 10 — uses 1 of your 12 guesses." },
    ],
  },
  grid: {
    goal: "Fill all 9 squares of the 3×3 Footy Grid in 9 guesses.",
    bullets: [
      "Daily grids rotate across Club × Club crossovers, tough stat milestones, curveballs (initials, retired era, VIC/interstate), and Wildcard grids.",
      "Tap any square and pick a modern AFL player (2010–2026) matching BOTH row and column criteria.",
      "Every player can only be used once — hit all 9 squares for a perfect 100 pts.",
    ],
    examples: [
      { tone: "green", tile: "✓", desc: "Valid match for both row and column criteria." },
      { tone: "gray", tile: "✕", desc: "Miss — uses 1 guess and leaves the square open." },
    ],
  },
  higherlower: {
    goal: "Win 10 rapid-fire stat head-to-heads.",
    bullets: [
      "Compare two players (or matches) on the shown stat category.",
      "Tap the card you think has the HIGHER real-life number.",
      "Each right call earns 10 pts — go 10/10 for a perfect 100!",
    ],
    examples: [
      { tone: "green", tile: "HIGHER", desc: "Correct pick (+10 pts) — real stats revealed." },
      { tone: "gray", tile: "LOWER", desc: "Wrong pick — keep going through all 10 rounds." },
    ],
  },
  careerpath: {
    goal: "Identify the mystery player in up to 6 progressive clues.",
    bullets: [
      "Clue 1 shows clubs & games played only. Each miss or skip unlocks a richer clue (years, totals, jumpers, career highs, coaches).",
      "Guess right on Clue 1 for 100 pts — score drops slightly with each extra clue unlocked.",
      "You get 6 total guesses to lock in the right player.",
      "Era: the mystery player has played in the modern AFL era (2010–2026 seasons). Pre-2010 retirees aren't in the game.",
    ],
    examples: [
      { tone: "green", tile: "CLUE 1", desc: "Nail it from clubs & games alone = 100 pts." },
      { tone: "yellow", tile: "CLUE 2", desc: "Unlocks year ranges at each club (85 pts)." },
    ],
  },
  blindbox: {
    goal: "Name the player behind 1 iconic match stat line.",
    bullets: [
      "Study the anonymised match box score (disposals, goals, tackles, marks, clearances).",
      "Each wrong guess unlocks a fresh hint (season, venue, opponent, club, jumper #).",
      "Guess early to score up to 100 pts!",
    ],
    examples: [
      { tone: "green", tile: "42 D", desc: "Use the standout stats & match context to ID the star." },
      { tone: "yellow", tile: "HINT", desc: "Wrong guesses unlock extra match clues automatically." },
    ],
  },
  umpireseye: {
    goal: "Tip the real official umpires' 3-2-1 Brownlow votes from a real match.",
    bullets: [
      "Review the match scoreboard and top player stat lines.",
      "Assign your 3, 2, and 1 votes, then lock them in to compare against the real umpire ballot.",
      "Score up to 100 pts for exact vote matches (partial points for right player in a different vote slot).",
    ],
    examples: [
      { tone: "green", tile: "3V", desc: "Exact match with the umpires' official vote!" },
      { tone: "yellow", tile: "2V", desc: "Player polled votes, just in a different slot." },
    ],
  },
  blind3v: {
    goal: "Across 5 real matches, pick which of the 3 stat lines polled 3 Brownlow votes.",
    bullets: [
      "Each round shows 3 anonymised players from the same match (the 3v winner, 2v runner-up, and a 0v decoy).",
      "Use disposals, goals, marks, contested possessions, and match margin to read the umpires.",
      "Score 60+ pts across the 5 matches to win!",
    ],
    examples: [
      { tone: "green", tile: "3 VOTES", desc: "Exact 3-vote winner (+20 pts)." },
      { tone: "yellow", tile: "2 VOTES", desc: "Runner-up polled 2 votes (+10 partial pts)." },
      { tone: "gray", tile: "0 VOTES", desc: "Decoy polled zero votes (0 pts)." },
    ],
  },
  brownlowhilo: {
    goal: "Win 10 official Brownlow vote head-to-heads.",
    bullets: [
      "Pick which star has MORE official career votes, season votes, or 3-vote games.",
      "Strictly official umpire votes — no predictions or estimates.",
      "10 pts per right answer, 100 pts for a clean sweep.",
    ],
    examples: [
      { tone: "green", tile: "MORE BV", desc: "Correct pick (+10 pts)." },
      { tone: "gray", tile: "LESS BV", desc: "Incorrect — move straight to the next matchup." },
    ],
  },
  stattarget: {
    goal: "Pick 1 player from each of 5 clubs to get closest to the target WITHOUT going over.",
    bullets: [
      "Tap any of the 5 club slots and pick a player who played for that club.",
      "Watch the live target meter — pick stars early and role players late to avoid busting!",
      "Land 98–100% of the target for a 100-pt Bullseye. Going over busts!",
    ],
    examples: [
      { tone: "green", tile: "98%", desc: "Under target & right on the money (100 pts)." },
      { tone: "yellow", tile: "85%", desc: "Safe under target (70–90 pts)." },
      { tone: "gray", tile: "BUST", desc: "Over the target number — instant bust!" },
    ],
  },
  teammatechain: {
    goal: "Connect the Start star to the Target star in as few teammate hops as possible.",
    bullets: [
      "Type any player who actually played an AFL match on the same team as your current player.",
      "As soon as you pick a verified teammate of the Target star, the chain auto-completes!",
      "Hit or beat Par for 100 pts. Stuck? Use the Bridge Club hint (-10 pts).",
    ],
    examples: [
      { tone: "green", tile: "PAR 2", desc: "Connect in Par hops for a full 100 pts." },
      { tone: "yellow", tile: "48g", desc: "Every link shows the shared club & exact games played together." },
    ],
  },
  statladder: {
    goal: "Rank 5 stars from #1 Highest to #5 Lowest in 3 tries.",
    bullets: [
      "Tap two players to swap them (or use ▲ / ▼ arrows), then hit Lock In.",
      "Exact green spots lock in place automatically for your next try!",
      "Solve on Try 1 = 100 pts, Try 2 = 80 pts, Try 3 = 60 pts.",
    ],
    examples: [
      { tone: "green", tile: "#1 ✓", desc: "Exact rank — locked in for the next try." },
      { tone: "yellow", tile: "↑ 1", desc: "Off by 1 spot — arrow shows which way to move." },
      { tone: "gray", tile: "↓ 2+", desc: "2 or more spots away — follow the arrow." },
    ],
  },
};

export function HowToPlayModal({ gameMeta, onClose }) {
  if (!gameMeta) return null;
  const info = HOWTO_CONTENT[gameMeta.id] || {
    goal: gameMeta.tagline || "Solve today's daily footy puzzle.",
    bullets: ["New puzzle every day at midnight Melbourne time."],
    examples: [],
  };

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet nyt-howto-mod"
        role="dialog"
        aria-modal="true"
        aria-label={`How to Play ${gameMeta.name}`}
      >
        <div className="nyt-howto-head">
          <div>
            <div className="nyt-howto-kicker">
              {gameMeta.icon} {gameMeta.name}
            </div>
            <h2 className="nyt-howto-title">How To Play</h2>
          </div>
          <button
            type="button"
            className="nyt-howto-close"
            onClick={() => {
              hapticTap(5);
              onClose?.();
            }}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <p className="nyt-howto-goal">{info.goal}</p>

        <ul className="nyt-howto-list">
          {info.bullets.map((b, idx) => (
            <li key={idx}>{b}</li>
          ))}
        </ul>

        {info.examples.length > 0 && (
          <div className="nyt-howto-examples">
            <div className="nyt-howto-ex-label">Examples</div>
            {info.examples.map((ex, idx) => (
              <div key={idx} className="nyt-howto-ex-row">
                <span className={`nyt-howto-tile is-${ex.tone}`}>
                  {ex.tile}
                </span>
                <span className="nyt-howto-ex-desc">{ex.desc}</span>
              </div>
            ))}
          </div>
        )}

        <div className="nyt-howto-foot">
          <div className="sub" style={{ fontSize: 11.5 }}>
            A new puzzle drops daily at midnight Melbourne time.
          </div>
          <button
            type="button"
            className="btn btn-p nyt-howto-play"
            onClick={() => {
              hapticTap(8);
              onClose?.();
            }}
          >
            Play {gameMeta.short}
          </button>
        </div>
      </div>
    </div>
  );
}
