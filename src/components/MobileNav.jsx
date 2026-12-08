export function MobileNav({
  activeTab,
  onSelectTab,
  isAdmin,
  currentSeat,
  settingsOpen,
  onOpenSettings,
}) {
  return (
    <nav className="mnav" aria-label="Mobile navigation">
      <button
        type="button"
        className={activeTab === "fixtures" && !settingsOpen ? "active" : ""}
        onClick={() => onSelectTab("fixtures")}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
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
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </svg>
        <span>Board</span>
      </button>

      <button
        type="button"
        className={activeTab === "bets" && !settingsOpen ? "active" : ""}
        onClick={() => onSelectTab("bets")}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
          <path d="M13 5v2" />
          <path d="M13 17v2" />
          <path d="M13 11v2" />
        </svg>
        <span>Bets</span>
      </button>

      <button
        type="button"
        className={activeTab === "insights" && !settingsOpen ? "active" : ""}
        onClick={() => onSelectTab("insights")}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        <span>Insights</span>
      </button>

      {isAdmin && (
        <button
          type="button"
          className={activeTab === "admin" && !settingsOpen ? "active" : ""}
          onClick={() => onSelectTab("admin")}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 1v5m0 12v5m11-11h-5M6 12H1" />
          </svg>
          <span>Admin</span>
        </button>
      )}

      <button
        type="button"
        className={`mnav-profile ${settingsOpen ? "active" : ""}`}
        onClick={onOpenSettings}
        aria-label="Switch predictor or settings"
      >
        <span className="mnav-av">{currentSeat ? currentSeat[0] : "?"}</span>
        <span>{currentSeat || "User"}</span>
      </button>
    </nav>
  );
}
