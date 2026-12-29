import { useEffect, useRef, useState } from "react";
import { hapticTap } from "../../lib/haptics";

export function ArcadeNavBar({
  categories = [],
  games = [],
  activeGameId = null,
  boardGameFilter = "all",
  completedIds = null,
  variant = "bar",
  mobOnly = false,
  onHome,
  onOpenGame,
  onOpenLeaderboard,
  onOpenArchive,
  onOpenCards,
  isCollectionActive = false,
}) {
  const [openMenu, setOpenMenu] = useState(null); // "games" | "leaderboard" | category.id | null
  const navRef = useRef(null);

  useEffect(() => {
    if (!openMenu) return undefined;
    const handlePointerDown = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenu]);

  const activeGame = activeGameId
    ? games.find((g) => g.id === activeGameId) || null
    : null;

  const toggleMenu = (id) => {
    hapticTap(5);
    setOpenMenu((prev) => (prev === id ? null : id));
  };

  const handleSelectGame = (gid) => {
    hapticTap(6);
    setOpenMenu(null);
    onOpenGame?.(gid);
  };

  const handleSelectLeaderboard = (filterId) => {
    hapticTap(6);
    setOpenMenu(null);
    onOpenLeaderboard?.(filterId);
  };

  const openCategory =
    openMenu && openMenu !== "leaderboard" && openMenu !== "games"
      ? categories.find((c) => c.id === openMenu) || null
      : null;

  const isHeader = variant === "header";

  return (
    <nav
      className={`arc-nav ${isHeader ? "is-header" : ""} ${
        mobOnly ? "is-mob-only" : ""
      }`}
      ref={navRef}
      aria-label="Arcade navigation"
    >
      <div className="arc-nav-row">
        {isHeader ? (
          <>
            <button
              type="button"
              className={`arc-nav-btn arc-nav-link ${openMenu === "games" ? "is-open" : ""} ${
                activeGameId ? "is-current" : ""
              }`}
              aria-expanded={openMenu === "games"}
              aria-haspopup="menu"
              onClick={() => toggleMenu("games")}
            >
              <span>Games</span>
              <span className="arc-nav-chev" aria-hidden="true">
                {openMenu === "games" ? "▴" : "▾"}
              </span>
            </button>

            <button
              type="button"
              className={`arc-nav-btn arc-nav-link ${
                openMenu === "leaderboard" ? "is-open" : ""
              }`}
              aria-expanded={openMenu === "leaderboard"}
              aria-haspopup="menu"
              onClick={() => toggleMenu("leaderboard")}
            >
              <span>Leaderboard</span>
              <span className="arc-nav-chev" aria-hidden="true">
                {openMenu === "leaderboard" ? "▴" : "▾"}
              </span>
            </button>

            {onOpenArchive && (
              <button
                type="button"
                className="arc-nav-btn arc-nav-link"
                onClick={() => {
                  hapticTap(5);
                  setOpenMenu(null);
                  onOpenArchive();
                }}
              >
                <span>Archive</span>
              </button>
            )}

            {onOpenCards && (
              <button
                type="button"
                className={`arc-nav-btn arc-nav-link ${isCollectionActive ? "is-current" : ""}`}
                onClick={() => {
                  hapticTap(5);
                  setOpenMenu(null);
                  onOpenCards();
                }}
              >
                <span>🃏 My Collection</span>
              </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              className={`arc-nav-btn arc-nav-btn-home ${!activeGameId && !openMenu ? "is-current" : ""}`}
              onClick={() => {
                hapticTap(5);
                setOpenMenu(null);
                onHome?.();
              }}
            >
              <span aria-hidden="true">🏟️</span>
              <span>Hub</span>
            </button>

            <button
              type="button"
              className={`arc-nav-btn arc-nav-btn-lb ${openMenu === "leaderboard" ? "is-open" : ""}`}
              aria-expanded={openMenu === "leaderboard"}
              aria-haspopup="menu"
              onClick={() => toggleMenu("leaderboard")}
            >
              <span aria-hidden="true">🏆</span>
              <span>Leaderboard</span>
              <span className="arc-nav-chev" aria-hidden="true">
                {openMenu === "leaderboard" ? "▴" : "▾"}
              </span>
            </button>

            {categories.map((cat) => {
              const isOpen = openMenu === cat.id;
              const isActiveCat = activeGame?.subCat === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  className={`arc-nav-btn arc-nav-btn-cat ${isOpen ? "is-open" : ""} ${
                    isActiveCat ? "is-current" : ""
                  }`}
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  onClick={() => toggleMenu(cat.id)}
                >
                  <span aria-hidden="true">{cat.icon}</span>
                  <span className="arc-nav-lbl-full">{cat.label}</span>
                  <span className="arc-nav-lbl-short">{cat.short}</span>
                  <span className="arc-nav-chev" aria-hidden="true">
                    {isOpen ? "▴" : "▾"}
                  </span>
                </button>
              );
            })}
          </>
        )}
      </div>

      {openMenu === "games" && (
        <div
          className="arc-nav-panel is-games-panel"
          role="menu"
          aria-label="All arcade games by category"
        >
          <div className="arc-nav-panel-head">
            <strong>All {games.length} Daily Games</strong>
            <button
              type="button"
              className="arc-nav-close"
              aria-label="Close menu"
              onClick={() => setOpenMenu(null)}
            >
              &times;
            </button>
          </div>

          <div className="arc-nav-lb-groups">
            {categories.map((cat) => {
              const catGames = games.filter((g) => g.subCat === cat.id);
              return (
                <div key={cat.id} className="arc-nav-group">
                  <div className="arc-nav-group-title">
                    {cat.icon} {cat.label}
                  </div>
                  <div className="arc-nav-group-list">
                    {catGames.map((g) => {
                      const done = completedIds ? completedIds.has(g.id) : false;
                      const isCurrent = activeGameId === g.id;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          role="menuitem"
                          className={`arc-nav-item ${
                            isCurrent ? "is-selected" : ""
                          }`}
                          onClick={() => handleSelectGame(g.id)}
                        >
                          <span className="arc-nav-item-main">
                            <span aria-hidden="true">{g.icon}</span>
                            <span className="arc-nav-item-text">
                              <strong>{g.name}</strong>
                              <small>{g.shortDesc}</small>
                            </span>
                          </span>
                          {done && <span className="arc-nav-done-tag">✓</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {openMenu === "leaderboard" && (
        <div
          className="arc-nav-panel is-lb-panel"
          role="menu"
          aria-label="Leaderboard filters"
        >
          <div className="arc-nav-panel-head">
            <strong>🏆 Leaderboards</strong>
            <button
              type="button"
              className="arc-nav-close"
              aria-label="Close menu"
              onClick={() => setOpenMenu(null)}
            >
              &times;
            </button>
          </div>

          <button
            type="button"
            role="menuitem"
            className={`arc-nav-item is-overall ${
              boardGameFilter === "all" ? "is-selected" : ""
            }`}
            onClick={() => handleSelectLeaderboard("all")}
          >
            <span className="arc-nav-item-main">
              <span aria-hidden="true">🏆</span>
              <span className="arc-nav-item-label">
                Overall (All {games.length} Games)
              </span>
            </span>
            <span className="arc-nav-item-meta">All-Time &amp; Today</span>
          </button>

          <div className="arc-nav-lb-groups">
            {categories.map((cat) => {
              const catGames = games.filter((g) => g.subCat === cat.id);
              return (
                <div key={cat.id} className="arc-nav-group">
                  <div className="arc-nav-group-title">
                    {cat.icon} {cat.label}
                  </div>
                  <div className="arc-nav-group-list">
                    {catGames.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        role="menuitem"
                        className={`arc-nav-item ${
                          boardGameFilter === g.id ? "is-selected" : ""
                        }`}
                        onClick={() => handleSelectLeaderboard(g.id)}
                      >
                        <span className="arc-nav-item-main">
                          <span aria-hidden="true">{g.icon}</span>
                          <span className="arc-nav-item-label">{g.name}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {openCategory && (
        <div
          className="arc-nav-panel is-cat-panel"
          role="menu"
          aria-label={`${openCategory.label} games`}
        >
          <div className="arc-nav-panel-head">
            <div>
              <strong>
                {openCategory.icon} {openCategory.label}
              </strong>
              <div className="arc-nav-panel-sub">{openCategory.desc}</div>
            </div>
            <button
              type="button"
              className="arc-nav-close"
              aria-label="Close menu"
              onClick={() => setOpenMenu(null)}
            >
              &times;
            </button>
          </div>

          <div className="arc-nav-cat-list">
            {games
              .filter((g) => g.subCat === openCategory.id)
              .map((g) => {
                const done = completedIds ? completedIds.has(g.id) : false;
                const isCurrent = activeGameId === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    role="menuitem"
                    className={`arc-nav-item ${isCurrent ? "is-selected" : ""}`}
                    onClick={() => handleSelectGame(g.id)}
                  >
                    <span className="arc-nav-item-main">
                      <span className="arc-nav-item-ico" aria-hidden="true">
                        {g.icon}
                      </span>
                      <span className="arc-nav-item-text">
                        <strong>{g.name}</strong>
                        <small>{g.shortDesc}</small>
                      </span>
                    </span>
                    {done && <span className="arc-nav-done-tag">✓</span>}
                  </button>
                );
              })}
          </div>
        </div>
      )}
    </nav>
  );
}
