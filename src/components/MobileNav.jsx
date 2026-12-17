export function MobileNav({
  activeTab,
  onSelectTab,
  isAdmin,
  currentSeat,
  settingsOpen,
  onOpenSettings,
}) {
  const activeIdx =
    settingsOpen || activeTab === "admin"
      ? 5
      : activeTab === "fixtures"
      ? 0
      : activeTab === "rundown"
      ? 1
      : activeTab === "leaderboard"
      ? 2
      : activeTab === "insights"
      ? 3
      : activeTab === "arcade"
      ? 4
      : 0;

  return (
    <nav
      className="mnav"
      aria-label="Mobile navigation"
      style={{ "--mnav-idx": activeIdx, "--mnav-count": 6 }}
    >
      <span className="mnav-indicator" aria-hidden="true" />
      <button
        type="button"
        className={activeTab === "fixtures" && !settingsOpen ? "active" : ""}
        onClick={() => onSelectTab("fixtures")}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
        <span>Fixtures</span>
      </button>

      <button
        type="button"
        className={activeTab === "rundown" && !settingsOpen ? "active" : ""}
        onClick={() => onSelectTab("rundown")}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
          <path d="M4 22h16" />
          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
        </svg>
        <span>Rundown</span>
      </button>

      <button
        type="button"
        className={activeTab === "leaderboard" && !settingsOpen ? "active" : ""}
        onClick={() => onSelectTab("leaderboard")}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
        <span>Board</span>
      </button>

      <button
        type="button"
        className={activeTab === "insights" && !settingsOpen ? "active" : ""}
        onClick={() => onSelectTab("insights")}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <rect x="3" y="3" width="7" height="7" rx="1.5" />
          <rect x="14" y="3" width="7" height="7" rx="1.5" />
          <rect x="3" y="14" width="7" height="7" rx="1.5" />
          <rect x="14" y="14" width="7" height="7" rx="1.5" />
        </svg>
        <span>Insights</span>
      </button>

      <button
        type="button"
        className={activeTab === "arcade" && !settingsOpen ? "active" : ""}
        onClick={() => onSelectTab("arcade")}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="6" width="20" height="12" rx="4" />
          <line x1="6" y1="12" x2="10" y2="12" />
          <line x1="8" y1="10" x2="8" y2="14" />
          <circle cx="15" cy="11" r="1" fill="currentColor" />
          <circle cx="17.5" cy="13" r="1" fill="currentColor" />
        </svg>
        <span>Arcade</span>
      </button>

      <button
        type="button"
        className={`mnav-profile ${
          settingsOpen || activeTab === "admin" ? "active" : ""
        }`}
        onClick={onOpenSettings}
        aria-label={
          isAdmin
            ? "Switch predictor, settings, or open Admin panel"
            : "Switch predictor or settings"
        }
      >
        <span className="mnav-av">{currentSeat ? currentSeat[0] : "?"}</span>
        <span>{activeTab === "admin" ? "Admin" : currentSeat || "User"}</span>
      </button>
    </nav>
  );
}
