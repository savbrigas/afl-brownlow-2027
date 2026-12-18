import { MidnightCountdown } from "./ArcadeDailyWidgets";

const GAME_PASTELS = {
  top10: { bg: "#9ed59c", accent: "#2e7d32", themeClass: "arena-pastel-top10" },
  grid: { bg: "#c5b4e3", accent: "#5e35b1", themeClass: "arena-pastel-grid" },
  higherlower: { bg: "#a3d5f0", accent: "#0277bd", themeClass: "arena-pastel-hl" },
  stattarget: { bg: "#f7da21", accent: "#a16207", themeClass: "arena-pastel-target" },
  statladder: { bg: "#f6b888", accent: "#c2410c", themeClass: "arena-pastel-ladder" },
  footydle: { bg: "#8bc98a", accent: "#2e7d32", themeClass: "arena-pastel-footydle" },
  careerpath: { bg: "#9adbe2", accent: "#0e7490", themeClass: "arena-pastel-career" },
  blindbox: { bg: "#f7cb7b", accent: "#b45309", themeClass: "arena-pastel-box" },
  teammatechain: { bg: "#f4aeb6", accent: "#be123c", themeClass: "arena-pastel-chain" },
  umpireseye: { bg: "#ebd27d", accent: "#92620a", themeClass: "arena-pastel-brownlow" },
  blind3v: { bg: "#e3c567", accent: "#92620a", themeClass: "arena-pastel-brownlow" },
  brownlowhilo: { bg: "#f0db93", accent: "#92620a", themeClass: "arena-pastel-brownlow" },
};

function getGamePastel(gameId) {
  return (
    GAME_PASTELS[gameId] || {
      bg: "#d8dee9",
      accent: "#334155",
      themeClass: "arena-pastel-default",
    }
  );
}

export function GameMinimalIcon({ gameId, size = 44 }) {
  const stroke = "#121212";
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 48 48",
    fill: "none",
    xmlns: "http://www.w3.org/2000/svg",
    "aria-hidden": true,
    className: "nyt-min-icon",
  };

  switch (gameId) {
    case "footydle":
      return (
        <svg {...common}>
          <rect x="6" y="6" width="10" height="10" rx="2" stroke={stroke} strokeWidth="2.2" fill="#ffffff" />
          <rect x="19" y="6" width="10" height="10" rx="2" stroke={stroke} strokeWidth="2.2" fill="#ffffff" />
          <rect x="32" y="6" width="10" height="10" rx="2" stroke={stroke} strokeWidth="2.2" fill="#121212" />
          <rect x="6" y="19" width="10" height="10" rx="2" stroke={stroke} strokeWidth="2.2" fill="#ffffff" />
          <rect x="19" y="19" width="10" height="10" rx="2" stroke={stroke} strokeWidth="2.2" fill="#121212" />
          <rect x="32" y="19" width="10" height="10" rx="2" stroke={stroke} strokeWidth="2.2" fill="#ffffff" />
          <rect x="6" y="32" width="10" height="10" rx="2" stroke={stroke} strokeWidth="2.2" fill="#121212" />
          <rect x="19" y="32" width="10" height="10" rx="2" stroke={stroke} strokeWidth="2.2" fill="#121212" />
          <rect x="32" y="32" width="10" height="10" rx="2" stroke={stroke} strokeWidth="2.2" fill="#121212" />
        </svg>
      );

    case "top10":
      return (
        <svg {...common}>
          <rect x="7" y="9" width="34" height="7" rx="2" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <rect x="7" y="20.5" width="27" height="7" rx="2" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <rect x="7" y="32" width="20" height="7" rx="2" fill="#121212" stroke={stroke} strokeWidth="2.2" />
          <circle cx="37" cy="35.5" r="3.5" stroke={stroke} strokeWidth="2.2" fill="#ffffff" />
        </svg>
      );

    case "grid":
      return (
        <svg {...common}>
          <rect x="7" y="7" width="34" height="34" rx="4" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <line x1="18.3" y1="7" x2="18.3" y2="41" stroke={stroke} strokeWidth="2.2" />
          <line x1="29.6" y1="7" x2="29.6" y2="41" stroke={stroke} strokeWidth="2.2" />
          <line x1="7" y1="18.3" x2="41" y2="18.3" stroke={stroke} strokeWidth="2.2" />
          <line x1="7" y1="29.6" x2="41" y2="29.6" stroke={stroke} strokeWidth="2.2" />
          <rect x="18.3" y="18.3" width="11.3" height="11.3" fill="#121212" />
        </svg>
      );

    case "higherlower":
      return (
        <svg {...common}>
          <rect x="6" y="10" width="16" height="28" rx="3" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <rect x="26" y="10" width="16" height="28" rx="3" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <path d="M11 26 L14 21 L17 26" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M31 22 L34 27 L37 22" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case "stattarget":
      return (
        <svg {...common}>
          <circle cx="24" cy="24" r="17" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <circle cx="24" cy="24" r="10.5" stroke={stroke} strokeWidth="2.2" />
          <circle cx="24" cy="24" r="4" fill="#121212" />
          <line x1="24" y1="3" x2="24" y2="9" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="24" y1="39" x2="24" y2="45" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="3" y1="24" x2="9" y2="24" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="39" y1="24" x2="45" y2="24" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );

    case "statladder":
      return (
        <svg {...common}>
          <rect x="8" y="29" width="8" height="12" rx="2" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <rect x="20" y="19" width="8" height="22" rx="2" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <rect x="32" y="9" width="8" height="32" rx="2" fill="#121212" stroke={stroke} strokeWidth="2.2" />
        </svg>
      );

    case "careerpath":
      return (
        <svg {...common}>
          <path d="M10 36 C10 24 24 30 24 20 C24 12 36 16 38 10" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeDasharray="3 3" />
          <circle cx="10" cy="36" r="4.5" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <circle cx="24" cy="22" r="4.5" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <circle cx="38" cy="10" r="5" fill="#121212" stroke={stroke} strokeWidth="2.2" />
        </svg>
      );

    case "blindbox":
      return (
        <svg {...common}>
          <rect x="9" y="7" width="30" height="34" rx="4" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <line x1="15" y1="16" x2="33" y2="16" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
          <line x1="15" y1="24" x2="28" y2="24" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <line x1="15" y1="32" x2="23" y2="32" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="32" cy="31" r="3" fill="#121212" />
        </svg>
      );

    case "teammatechain":
      return (
        <svg {...common}>
          <line x1="14" y1="34" x2="24" y2="14" stroke={stroke} strokeWidth="2.4" />
          <line x1="24" y1="14" x2="36" y2="32" stroke={stroke} strokeWidth="2.4" />
          <line x1="14" y1="34" x2="36" y2="32" stroke={stroke} strokeWidth="1.8" strokeDasharray="3 3" />
          <circle cx="14" cy="34" r="5" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <circle cx="24" cy="14" r="5" fill="#121212" stroke={stroke} strokeWidth="2.2" />
          <circle cx="36" cy="32" r="5" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
        </svg>
      );

    case "umpireseye":
      return (
        <svg {...common}>
          <path d="M16 6 L24 19 L32 6" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="24" cy="29" r="12" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <polygon
            points="24,21.5 26.2,26.3 31.4,26.9 27.5,30.4 28.6,35.5 24,32.9 19.4,35.5 20.5,30.4 16.6,26.9 21.8,26.3"
            fill="#121212"
          />
        </svg>
      );

    case "blind3v":
      return (
        <svg {...common}>
          <rect x="6" y="16" width="10" height="22" rx="2.5" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <rect x="19" y="9" width="10" height="29" rx="2.5" fill="#121212" stroke={stroke} strokeWidth="2.2" />
          <rect x="32" y="21" width="10" height="17" rx="2.5" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <circle cx="24" cy="15.5" r="2.2" fill="#ffffff" />
        </svg>
      );

    case "brownlowhilo":
    default:
      return (
        <svg {...common}>
          <circle cx="18" cy="26" r="11" fill="#ffffff" stroke={stroke} strokeWidth="2.2" />
          <polygon
            points="18,19.5 19.8,23.5 24,24 20.9,26.9 21.8,31 18,28.9 14.2,31 15.1,26.9 12,24 16.2,23.5"
            fill="#121212"
          />
          <path d="M35 12 L35 34 M30 17 L35 12 L40 17 M30 29 L35 34 L40 29" stroke={stroke} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
}

export function ArcadeCardBanner({ game, doneToday }) {
  const pastel = getGamePastel(game.id);
  return (
    <div
      className={`nyt-tile-top ${pastel.themeClass}`}
      style={{ "--nyt-pastel": pastel.bg, "--nyt-accent": pastel.accent }}
    >
      <GameMinimalIcon gameId={game.id} size={46} />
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
  onToggleFavorite,
  onSelect,
}) {
  const pastel = getGamePastel(game.id);
  return (
    <div
      className={`nyt-game-tile ${pastel.themeClass} ${doneToday ? "is-done" : ""} ${
        isFavorite ? "is-fav" : ""
      }`}
      style={{ "--nyt-pastel": pastel.bg, "--nyt-accent": pastel.accent }}
    >
      {onToggleFavorite && (
        <button
          type="button"
          className={`nyt-tile-fav ${isFavorite ? "active" : ""}`}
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
        className="nyt-tile-main"
        onClick={() => onSelect?.(game.id)}
      >
        <ArcadeCardBanner game={game} doneToday={doneToday} />
        <div className="nyt-tile-body">
          <h4 className="nyt-tile-title">{game.name}</h4>
          <p className="nyt-tile-desc">{game.shortDesc || game.tagline}</p>
          <span className={`nyt-tile-cta ${doneToday ? "is-done" : ""}`}>
            {doneToday
              ? `Admire · ${todayResult?.score ?? 0} pts`
              : isArchiveDay
                ? "Play Archive"
                : "Play"}
          </span>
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
  const pastel = getGamePastel(game.id);

  return (
    <div
      className="nyt-hero-card"
      style={{ "--nyt-pastel": pastel.bg, "--nyt-accent": pastel.accent }}
    >
      <div className="nyt-hero-visual">
        <span className="nyt-hero-kicker-pill">
          {kickerLabel} · #{puzzleNum}
        </span>
        <GameMinimalIcon gameId={game.id} size={68} />
      </div>

      <div className="nyt-hero-content">
        <div className="nyt-hero-meta-row">
          <span className="nyt-hero-cat">{game.cat}</span>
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
              ? `Admire Puzzle (${todayResult?.score ?? 0} pts)`
              : isArchiveDay
                ? "Play Archive Puzzle"
                : "Play Now"}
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
  const pastel = getGamePastel(gameMeta?.id);
  return (
    <div
      className={`arc-stage nyt-focus-stage ${pastel.themeClass}`}
      style={{ "--nyt-pastel": pastel.bg, "--nyt-accent": pastel.accent }}
    >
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
          <span
            className="nyt-focus-dot"
            style={{ background: pastel.bg }}
            aria-hidden="true"
          />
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
