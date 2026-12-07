export function Header({
  activeTab,
  onSelectTab,
  isAdmin,
  currentSeat,
  onOpenSettings,
  isCloudMode,
  realtimeStatus,
  theme,
}) {
  const syncLabel = isCloudMode
    ? realtimeStatus === "SUBSCRIBED"
      ? "Live Sync"
      : "Cloud Sync"
    : "Local Preview";

  return (
    <header className="app-header">
      <div className="app-header-in">
        <div className="brand">
          <div
            className="mark"
            style={{ background: theme.brand, borderColor: theme.acc }}
            aria-hidden="true"
          >
            BM
          </div>
          <div style={{ minWidth: 0 }}>
            <h1>AFL Brownlow Predictor</h1>
            <div className="brand-sub">
              <span>2027 Consensus</span>
              <span className={`sync-badge ${isCloudMode ? "live" : "local"}`}>
                <span className="sync-dot" />
                {syncLabel}
              </span>
            </div>
          </div>
        </div>

        <nav className="nav" aria-label="Primary navigation">
          <button
            type="button"
            className={`nb ${activeTab === "fixtures" ? "active" : ""}`}
            onClick={() => onSelectTab("fixtures")}
          >
            Fixtures
          </button>
          <button
            type="button"
            className={`nb ${activeTab === "rundown" ? "active" : ""}`}
            onClick={() => onSelectTab("rundown")}
          >
            Rundown
          </button>
          <button
            type="button"
            className={`nb ${activeTab === "leaderboard" ? "active" : ""}`}
            onClick={() => onSelectTab("leaderboard")}
          >
            Leaderboard
          </button>
          {isAdmin && (
            <button
              type="button"
              className={`nb ${activeTab === "admin" ? "active" : ""}`}
              onClick={() => onSelectTab("admin")}
            >
              Admin
            </button>
          )}
        </nav>

        <button
          type="button"
          className="chip"
          onClick={onOpenSettings}
          aria-label="Switch predictor or settings"
        >
          <span className="av">{currentSeat ? currentSeat[0] : "?"}</span>
          <span>{currentSeat || "Pick Name"}</span>
        </button>
      </div>
    </header>
  );
}
