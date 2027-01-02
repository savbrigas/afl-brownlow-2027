import { MidnightCountdown } from "./ArcadeDailyWidgets";

const GAME_ARENAS = {
  footydle: {
    themeClass: "arena-turf-mcg",
    venueTag: "MCG MOWED TURF · LOCKER ROOM",
    shortTag: "MCG Turf",
  },
  top10: {
    themeClass: "arena-scoreboard",
    venueTag: "HERITAGE SCOREBOARD · MCG",
    shortTag: "Scoreboard",
  },
  grid: {
    themeClass: "arena-tactics",
    venueTag: "COACH'S WHITEBOARD · TACTICS",
    shortTag: "Tactics Board",
  },
  higherlower: {
    themeClass: "arena-floodlights",
    venueTag: "FRIDAY NIGHT FLOODLIGHTS",
    shortTag: "Night Lights",
  },
  careerpath: {
    themeClass: "arena-sherrin",
    venueTag: "DRAFT & TRADE TRACKER · SHERRIN",
    shortTag: "Sherrin Track",
  },
  blindbox: {
    themeClass: "arena-pressbox",
    venueTag: "PRESS BOX · MATCH STAT SHEET",
    shortTag: "Press Box",
  },
  stattarget: {
    themeClass: "arena-bullseye",
    venueTag: "CENTRE SQUARE · BULLSEYE TURF",
    shortTag: "Centre Square",
  },
  teammatechain: {
    themeClass: "arena-network",
    venueTag: "FOOTY NETWORK · TACTICAL PITCH",
    shortTag: "Pitch Network",
  },
  statladder: {
    themeClass: "arena-ladder",
    venueTag: "PREMIERSHIP LADDER BOARD",
    shortTag: "Premiership",
  },
  umpireseye: {
    themeClass: "arena-brownlow-gala",
    venueTag: "CROWN PALLADIUM · BROWNLOW NIGHT",
    shortTag: "Brownlow Gala",
  },
  blind3v: {
    themeClass: "arena-brownlow-gala",
    venueTag: "UMPIRE'S BOX · 3-VOTE CALL",
    shortTag: "Umpire's Box",
  },
  brownlowhilo: {
    themeClass: "arena-brownlow-gala",
    venueTag: "BROWNLOW MEDAL COUNT · LIVE",
    shortTag: "Medal Count",
  },
};

function getGameArena(gameId) {
  return (
    GAME_ARENAS[gameId] || {
      themeClass: "arena-turf-mcg",
      venueTag: "AFL STADIUM ARENA",
      shortTag: "AFL Arena",
    }
  );
}

export function ArenaWatermark({ gameId, className = "arc-arena-svg" }) {
  switch (gameId) {
    case "footydle":
      // AFL Oval 50m arc + centre square + centre bounce circle
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <ellipse cx="160" cy="48" rx="146" ry="42" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <rect x="128" y="22" width="64" height="52" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="160" cy="48" r="11" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="160" cy="48" r="3" fill="currentColor" />
          <path d="M58 14 A 46 46 0 0 1 58 82" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="4 3" />
          <path d="M262 14 A 46 46 0 0 0 262 82" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="4 3" />
        </svg>
      );

    case "top10":
      // Classic MCG Goal Posts + vintage scoreboard matrix lines
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <line x1="234" y1="90" x2="234" y2="28" stroke="currentColor" strokeWidth="2.2" />
          <line x1="252" y1="90" x2="252" y2="10" stroke="currentColor" strokeWidth="3" />
          <line x1="274" y1="90" x2="274" y2="10" stroke="currentColor" strokeWidth="3" />
          <line x1="292" y1="90" x2="292" y2="28" stroke="currentColor" strokeWidth="2.2" />
          <rect x="18" y="16" width="142" height="62" rx="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <line x1="18" y1="36" x2="160" y2="36" stroke="currentColor" strokeWidth="1.2" />
          <line x1="88" y1="36" x2="88" y2="78" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="42" cy="56" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="118" cy="56" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );

    case "grid":
      // Coach's Whiteboard Tactics (oval + X/O markers + play arrows)
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <ellipse cx="160" cy="48" rx="135" ry="38" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="5 4" />
          <path d="M90 66 Q 150 20 220 44" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="4 3" />
          <polygon points="224,45 215,40 217,49" fill="currentColor" />
          <g stroke="currentColor" strokeWidth="2">
            <line x1="78" y1="60" x2="88" y2="70" />
            <line x1="88" y1="60" x2="78" y2="70" />
            <line x1="242" y1="30" x2="252" y2="40" />
            <line x1="252" y1="30" x2="242" y2="40" />
          </g>
          <circle cx="148" cy="36" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
          <circle cx="188" cy="64" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
      );

    case "higherlower":
      // Twin Stadium Floodlight Towers & Converging Beams
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <polygon points="26,8 175,96 95,96" fill="currentColor" opacity="0.35" />
          <polygon points="294,8 225,96 145,96" fill="currentColor" opacity="0.35" />
          <rect x="16" y="4" width="22" height="10" rx="2" fill="currentColor" />
          <rect x="282" y="4" width="22" height="10" rx="2" fill="currentColor" />
          <line x1="160" y1="14" x2="160" y2="82" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 4" />
        </svg>
      );

    case "careerpath":
      // Sherrin Footy Oval & Stitched Laces
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M180 48 Q 235 6 296 48 Q 235 90 180 48 Z" fill="none" stroke="currentColor" strokeWidth="2" />
          <line x1="214" y1="48" x2="262" y2="48" stroke="currentColor" strokeWidth="1.8" />
          <line x1="224" y1="41" x2="224" y2="55" stroke="currentColor" strokeWidth="1.8" />
          <line x1="234" y1="40" x2="234" y2="56" stroke="currentColor" strokeWidth="1.8" />
          <line x1="244" y1="40" x2="244" y2="56" stroke="currentColor" strokeWidth="1.8" />
          <line x1="254" y1="41" x2="254" y2="55" stroke="currentColor" strokeWidth="1.8" />
          <path d="M24 68 L74 42 L124 58 L166 26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeDasharray="4 3" />
          <circle cx="24" cy="68" r="4" fill="currentColor" />
          <circle cx="74" cy="42" r="4" fill="currentColor" />
          <circle cx="124" cy="58" r="4" fill="currentColor" />
          <circle cx="166" cy="26" r="4" fill="currentColor" />
        </svg>
      );

    case "blindbox":
      // Press Box Stat Bars & Broadcast Lower-Third Grid
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect x="202" y="54" width="14" height="30" rx="2" fill="currentColor" />
          <rect x="224" y="34" width="14" height="50" rx="2" fill="currentColor" />
          <rect x="246" y="18" width="14" height="66" rx="2" fill="currentColor" />
          <rect x="268" y="42" width="14" height="42" rx="2" fill="currentColor" />
          <rect x="290" y="26" width="14" height="58" rx="2" fill="currentColor" />
          <line x1="16" y1="26" x2="180" y2="26" stroke="currentColor" strokeWidth="1.4" />
          <line x1="16" y1="48" x2="160" y2="48" stroke="currentColor" strokeWidth="1.4" />
          <line x1="16" y1="70" x2="140" y2="70" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );

    case "stattarget":
      // Centre Square Concentric Bullseye Rings & Crosshair
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <circle cx="248" cy="48" r="42" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="248" cy="48" r="28" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="248" cy="48" r="14" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="248" cy="48" r="4" fill="currentColor" />
          <line x1="196" y1="48" x2="300" y2="48" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 3" />
          <line x1="248" y1="4" x2="248" y2="92" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3 3" />
        </svg>
      );

    case "teammatechain":
      // Tactical Pitch Passing Network Nodes & Gold Connectors
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <path d="M40 66 L112 28 L192 60 L276 24" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M112 28 L196 22 L276 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="4 3" />
          <path d="M40 66 L124 72 L192 60" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="4 3" />
          <circle cx="40" cy="66" r="6" fill="currentColor" />
          <circle cx="112" cy="28" r="6" fill="currentColor" />
          <circle cx="192" cy="60" r="6" fill="currentColor" />
          <circle cx="276" cy="24" r="7" fill="currentColor" />
          <circle cx="196" cy="22" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="124" cy="72" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" />
        </svg>
      );

    case "statladder":
      // Premiership Ladder Podium & Ascending Rungs
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <rect x="206" y="46" width="26" height="42" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <rect x="236" y="20" width="28" height="68" rx="3" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <rect x="268" y="58" width="26" height="30" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
          <line x1="20" y1="22" x2="165" y2="22" stroke="currentColor" strokeWidth="2.2" />
          <line x1="20" y1="38" x2="145" y2="38" stroke="currentColor" strokeWidth="1.8" />
          <line x1="20" y1="54" x2="125" y2="54" stroke="currentColor" strokeWidth="1.6" />
          <line x1="20" y1="70" x2="105" y2="70" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );

    case "umpireseye":
    case "blind3v":
    case "brownlowhilo":
    default:
      // Crown Palladium Brownlow Night Gala — Medal Ribbon, Starburst & Spotlight Rays
      return (
        <svg className={className} viewBox="0 0 320 96" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <polygon points="160,0 70,96 250,96" fill="currentColor" opacity="0.22" />
          <path d="M236 6 L252 38 L268 6" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="252" cy="56" r="20" fill="none" stroke="currentColor" strokeWidth="2.2" />
          <circle cx="252" cy="56" r="13" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="3 2" />
          <polygon
            points="252,45 255,52 262,53 257,58 258,65 252,61 246,65 247,58 242,53 249,52"
            fill="currentColor"
          />
          <circle cx="52" cy="48" r="16" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.55" />
          <text x="52" y="53" textAnchor="middle" fill="currentColor" fontSize="13" fontWeight="900" opacity="0.7">
            3·2·1
          </text>
        </svg>
      );
  }
}

const TILE_ART_IDS = new Set([
  "top10",
  "higherlower",
  "stattarget",
  "statladder",
  "grid",
  "footydle",
  "careerpath",
  "blindbox",
  "teammatechain",
  "umpireseye",
  "blind3v",
  "brownlowhilo",
]);

function getTileArtSrc(gameId) {
  return TILE_ART_IDS.has(gameId) ? `/tiles/${gameId}.webp?v=1` : null;
}

export function FootyDailyLogo({ size = 34 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="fd-sherrin-logo"
    >
      <g transform="rotate(-24 24 24)">
        <ellipse
          cx="24"
          cy="24"
          rx="20.5"
          ry="13.2"
          fill="#C92A2A"
          stroke="#18181B"
          strokeWidth="2.4"
        />
        <path
          d="M9.5 16.5 C17 12.2, 31 12.2, 38.5 16.5"
          stroke="#F87171"
          strokeWidth="1.6"
          strokeLinecap="round"
          opacity="0.7"
        />
        <path
          d="M17 15.2 L31 15.2"
          stroke="#FEF3C7"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M19.5 13.2 L19.5 17.2 M22.5 12.9 L22.5 17.5 M25.5 12.9 L25.5 17.5 M28.5 13.2 L28.5 17.2"
          stroke="#FFFFFF"
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <text
          x="24"
          y="30.5"
          textAnchor="middle"
          fontFamily="Inter, system-ui, sans-serif"
          fontWeight="900"
          fontSize="13.5"
          letterSpacing="-0.5"
          fill="#FFFFFF"
          stroke="#7F1D1D"
          strokeWidth="0.6"
        >
          FD
        </text>
      </g>
    </svg>
  );
}

export function ArcadeCardBanner({ game, doneToday }) {
  const arena = getGameArena(game.id);
  const artSrc = getTileArtSrc(game.id);
  if (artSrc) {
    return (
      <div className={`nf-tile-art ${arena.themeClass}`}>
        <img src={artSrc} alt={game.name} className="nf-tile-img" loading="lazy" decoding="async" width="640" height="360" />
      </div>
    );
  }
  return (
    <div className={`nyt-tile-top ${arena.themeClass}`}>
      <ArenaWatermark gameId={game.id} className="nyt-tile-svg" />
      <span className="nyt-tile-ico" aria-hidden="true">
        {game.icon}
      </span>
      {doneToday && (
        <span className="nyt-tile-check" title="Completed">
          ✓
        </span>
      )}
    </div>
  );
}

export function ArcadeThemedCard({
  game,
  doneToday,
  todayResult,
  isArchiveDay = false,
  isFavorite = false,
  crowdDiff = null,
  onToggleFavorite,
  onSelect,
}) {
  const arena = getGameArena(game.id);
  const artSrc = getTileArtSrc(game.id);
  const badgeText = doneToday
    ? `✓ ${todayResult?.score ?? 0} pts`
    : isArchiveDay
      ? "ARCHIVE"
      : "PLAY";

  return (
    <div
      className={`nyt-game-tile nf-tile-card ${arena.themeClass} ${
        doneToday ? "is-done" : ""
      } ${isFavorite ? "is-fav" : ""}`}
    >
      {onToggleFavorite && (
        <button
          type="button"
          className={`nf-tile-fav ${isFavorite ? "active" : ""}`}
          onClick={() => onToggleFavorite(game.id)}
          aria-label={
            isFavorite
              ? `Remove ${game.name} from Favourites`
              : `Add ${game.name} to Favourites`
          }
          title={isFavorite ? "Remove from Favourites" : "Add to Favourites"}
        >
          {isFavorite ? "★" : "☆"}
        </button>
      )}
      <button
        type="button"
        className="nyt-tile-main nf-tile-main"
        onClick={() => onSelect?.(game.id)}
        aria-label={`Play ${game.name}: ${game.shortDesc || game.tagline}`}
      >
        <div className={`nf-tile-art ${arena.themeClass}`}>
          {artSrc ? (
            <img src={artSrc} alt={game.name} className="nf-tile-img" loading="lazy" decoding="async" width="640" height="360" />
          ) : (
            <>
              <ArenaWatermark gameId={game.id} className="nyt-tile-svg" />
              <span className="nyt-tile-ico" aria-hidden="true">
                {game.icon}
              </span>
            </>
          )}
          <span
            className={`nf-tile-badge ${doneToday ? "is-done" : ""} ${
              onToggleFavorite ? "has-fav" : ""
            }`}
          >
            {badgeText}
          </span>
        </div>
        <div className="nf-tile-caption">
          <span className="nf-tile-desc">{game.shortDesc || game.tagline}</span>
          {crowdDiff && (
            <span
              className={`nf-tile-diff is-${crowdDiff.level}`}
              title={`Today's crowd (${crowdDiff.count} players): ${crowdDiff.solvePct}% solved · avg ${crowdDiff.avgScore} pts`}
            >
              {crowdDiff.icon}
              <span className="nf-tile-diff-lbl"> {crowdDiff.label} ·</span>{" "}
              {crowdDiff.solvePct}%
            </span>
          )}
        </div>
      </button>
    </div>
  );
}

export function ArcadeFeaturedHero({
  game,
  puzzleNum,
  doneToday = false,
  todayResult = null,
  kickerLabel = "Featured Daily",
  isArchiveDay = false,
  onSelect,
}) {
  if (!game) return null;
  const arena = getGameArena(game.id);
  const artSrc = getTileArtSrc(game.id);

  return (
    <div className={`nyt-hero-card ${arena.themeClass}`}>
      <button
        type="button"
        className={`nyt-hero-visual nf-hero-visual ${arena.themeClass}`}
        onClick={() => onSelect?.(game.id)}
        aria-label={`Play ${game.name}`}
      >
        {artSrc ? (
          <img
            src={artSrc}
            alt={game.name}
            className="nf-hero-img"
            fetchPriority="high"
            decoding="async"
          />
        ) : (
          <>
            <ArenaWatermark gameId={game.id} className="nyt-tile-svg" />
            <span className="nyt-hero-ico" aria-hidden="true">
              {game.icon}
            </span>
          </>
        )}
        <span className="nyt-hero-kicker-pill">
          {kickerLabel} · #{puzzleNum}
        </span>
      </button>

      <div className="nyt-hero-content">
        <div className="nyt-hero-meta-row">
          <span className="nyt-hero-cat">
            {arena.shortTag} · {game.cat}
          </span>
          {!isArchiveDay && <MidnightCountdown prefix="Resets in" compact />}
        </div>
        <h3 className="nyt-hero-title">{game.name}</h3>
        <p className="nyt-hero-desc">{game.tagline || game.shortDesc}</p>
        <div className="nyt-hero-foot">
          <button
            type="button"
            className="btn nyt-pill-dark"
            onClick={() => onSelect?.(game.id)}
          >
            {doneToday
              ? `View Puzzle (${todayResult?.score ?? 0} pts)`
              : isArchiveDay
                ? "Play Archive Puzzle"
                : "Play Now →"}
          </button>
          {doneToday && (
            <span className="nyt-hero-done-badge">✓ Completed</span>
          )}
        </div>
      </div>
    </div>
  );
}

export function ArcadeArenaStage({
  gameMeta,
  puzzleNum,
  dateLabel = "",
  isArchiveDay = false,
  canPrevDate = false,
  canNextDate = false,
  hasVault = true,
  onBack,
  onPrevDate,
  onNextDate,
  onTodayDate,
  onOpenStats,
  onOpenHelp,
  children,
}) {
  const arena = getGameArena(gameMeta?.id);
  return (
    <div className={`arc-stage nyt-focus-stage ${arena.themeClass}`}>
      <div className="nyt-focus-bar">
        <div className="nyt-focus-left">
          {onBack && (
            <button
              type="button"
              className="nyt-focus-ico-btn"
              onClick={onBack}
              aria-label="Back to all games"
              title="Back to Hub"
            >
              &larr;
            </button>
          )}
          <div className="nyt-focus-date">
            {onPrevDate && (
              <button
                type="button"
                className="nyt-focus-darrow"
                disabled={!canPrevDate}
                onClick={onPrevDate}
                title={
                  hasVault
                    ? "Previous day's puzzle"
                    : "Unlock Archive Pass ($5)"
                }
                aria-label="Previous day"
              >
                &#8249;
              </button>
            )}
            <span className={`nyt-focus-dlbl ${isArchiveDay ? "is-archive" : ""}`}>
              {dateLabel || `#${puzzleNum}`}
            </span>
            {canNextDate && onNextDate && (
              <button
                type="button"
                className="nyt-focus-darrow"
                onClick={onNextDate}
                aria-label="Next day"
                title="Next day's puzzle"
              >
                &#8250;
              </button>
            )}
            {isArchiveDay && onTodayDate && (
              <button
                type="button"
                className="nyt-focus-today"
                onClick={onTodayDate}
              >
                Today
              </button>
            )}
          </div>
        </div>

        <div className="nyt-focus-center">
          <span aria-hidden="true">{gameMeta?.icon}</span>
          <strong className="nyt-focus-title">{gameMeta?.name}</strong>
          <span className="nyt-focus-num">#{puzzleNum}</span>
        </div>

        <div className="nyt-focus-right">
          {onOpenStats && (
            <button
              type="button"
              className="nyt-focus-ico-btn"
              onClick={onOpenStats}
              aria-label={`View your ${gameMeta?.name || "game"} statistics`}
              title="Your Stats"
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="3" y="12" width="4" height="9" rx="1" />
                <rect x="10" y="5" width="4" height="16" rx="1" />
                <rect x="17" y="9" width="4" height="12" rx="1" />
              </svg>
            </button>
          )}
          {onOpenHelp && (
            <button
              type="button"
              className="nyt-focus-ico-btn"
              onClick={onOpenHelp}
              aria-label={`How to play ${gameMeta?.name || "this game"}`}
              title="How to Play"
            >
              ?
            </button>
          )}
        </div>
      </div>

      <div className="arc-stage-body nyt-focus-body">{children}</div>
    </div>
  );
}
