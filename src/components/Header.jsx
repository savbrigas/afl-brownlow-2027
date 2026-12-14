import { useEffect, useRef, useState } from "react";

const INSIGHTS_DROPDOWN_ITEMS = [
  { section: "hub", subTab: "profiles", label: "Insights Hub Menu", tag: "Overview" },
  { section: "insights", subTab: "scores", label: "Brownlow Score Hub", tag: "0–100" },
  { section: "projections", subTab: "profiles", label: "Projection Centre", tag: "Model" },
  { section: "insights", subTab: "profiles", label: "Tipster Profiles", tag: "Crew" },
  { section: "insights", subTab: "lab", label: "Team & Player Lab", tag: "Stats" },
  { section: "insights", subTab: "debates", label: "Biggest Debates", tag: "Splits" },
  { section: "insights", subTab: "brownlow", label: "Brownlow Night", tag: "Live" },
  { section: "insights", subTab: "past2026", label: "2026 Past Results", tag: "Archive" },
  { section: "bets", subTab: "profiles", label: "Bet Builder", tag: "Markets" },
];

export function Header({
  activeTab,
  onSelectTab,
  onSelectInsightsSection,
  isAdmin,
  currentSeat,
  onOpenSettings,
  onOpenSearch,
  onOpenActivity,
  onOpenTour,
  unreadActivityCount = 0,
  onRefreshSync,
  syncing = false,
  isCloudMode,
  realtimeStatus,
  theme,
}) {
  const [hiddenOnScroll, setHiddenOnScroll] = useState(false);
  const [insightsMenuOpen, setInsightsMenuOpen] = useState(false);
  const lastYRef = useRef(0);
  const dropdownRef = useRef(null);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    lastYRef.current = window.scrollY || 0;

    const onScroll = () => {
      const y = window.scrollY || 0;
      if (window.innerWidth >= 768) {
        setHiddenOnScroll(false);
        lastYRef.current = y;
        return;
      }
      if (y <= 44) {
        setHiddenOnScroll(false);
        lastYRef.current = y;
        return;
      }
      const delta = y - lastYRef.current;
      if (delta > 10 && y > 68) {
        setHiddenOnScroll(true);
        lastYRef.current = y;
      } else if (delta < -8) {
        setHiddenOnScroll(false);
        lastYRef.current = y;
      }
    };

    const onResize = () => {
      if (window.innerWidth >= 768) setHiddenOnScroll(false);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  useEffect(() => {
    if (!insightsMenuOpen) return undefined;
    const onDocClick = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setInsightsMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setInsightsMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [insightsMenuOpen]);

  const syncLabel = isCloudMode
    ? realtimeStatus === "SUBSCRIBED"
      ? "Live Sync"
      : "Cloud Sync"
    : "Local Preview";

  return (
    <header className={`app-header ${hiddenOnScroll ? "is-hidden" : ""}`}>
      <div className="app-header-in">
        <div className="brand">
          <span
            className="brand-crest"
            style={{ "--crest-acc": theme?.acc || "var(--acc)" }}
            aria-hidden="true"
          >
            <svg viewBox="0 0 40 40" width="38" height="38" fill="none">
              <defs>
                <linearGradient
                  id="blGoldGrad"
                  x1="0"
                  y1="0"
                  x2="40"
                  y2="40"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#fde047" />
                  <stop offset="52%" stopColor="#f0b929" />
                  <stop offset="100%" stopColor="#b8841e" />
                </linearGradient>
              </defs>
              <rect
                x="1.5"
                y="1.5"
                width="37"
                height="37"
                rx="10"
                fill="#121212"
                stroke="url(#blGoldGrad)"
                strokeWidth="2.2"
              />
              <path
                d="M12 6.5L16.5 11.5H23.5L28 6.5"
                stroke="url(#blGoldGrad)"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.88"
              />
              <text
                x="20"
                y="26.5"
                textAnchor="middle"
                fill="url(#blGoldGrad)"
                fontFamily="Anton, Impact, sans-serif"
                fontSize="17"
                letterSpacing="0.8"
              >
                BL
              </text>
              <text
                x="20"
                y="34.5"
                textAnchor="middle"
                fill="#ffffff"
                fontFamily="Inter, sans-serif"
                fontWeight="800"
                fontSize="6.5"
                letterSpacing="1.6"
                opacity="0.85"
              >
                2027
              </text>
            </svg>
          </span>
          <div style={{ minWidth: 0 }}>
            <h1 className="brand-title">
              <span className="brand-title-full">AFL Brownlow Predictor</span>
              <span className="brand-title-mob">Brownlow 2027</span>
              <span
                className={`sync-dot sync-dot-mob ${
                  isCloudMode ? "live" : "local"
                }`}
                title={syncLabel}
                aria-hidden="true"
              />
            </h1>
            <div className="brand-sub">
              <span>2027 Consensus</span>
              <span className={`sync-badge ${isCloudMode ? "live" : "local"}`}>
                <span className="sync-dot" />
                {syncLabel}
              </span>
            </div>
          </div>
        </div>

        {/* #4 Minimalist Underline Desktop Navigation + Insights Centre Dropdown */}
        <nav className="nav nav-underline" aria-label="Primary navigation">
          <button
            type="button"
            className={`nb ${activeTab === "fixtures" ? "active" : ""}`}
            onClick={() => {
              setInsightsMenuOpen(false);
              onSelectTab("fixtures");
            }}
          >
            Fixtures
          </button>
          <button
            type="button"
            className={`nb ${activeTab === "rundown" ? "active" : ""}`}
            onClick={() => {
              setInsightsMenuOpen(false);
              onSelectTab("rundown");
            }}
          >
            Rundown
          </button>
          <button
            type="button"
            className={`nb ${activeTab === "leaderboard" ? "active" : ""}`}
            onClick={() => {
              setInsightsMenuOpen(false);
              onSelectTab("leaderboard");
            }}
          >
            Leaderboard
          </button>

          <div
            ref={dropdownRef}
            className={`nav-dd ${insightsMenuOpen ? "is-open" : ""}`}
            onMouseEnter={() => setInsightsMenuOpen(true)}
            onMouseLeave={() => setInsightsMenuOpen(false)}
          >
            <button
              type="button"
              className={`nb ${activeTab === "insights" ? "active" : ""}`}
              aria-haspopup="menu"
              aria-expanded={insightsMenuOpen}
              onClick={() => {
                setInsightsMenuOpen(false);
                onSelectTab("insights");
              }}
            >
              <span>Insights Centre</span>
              <span className="nav-dd-caret" aria-hidden="true">
                &#9662;
              </span>
            </button>

            {insightsMenuOpen && (
              <div
                className="nav-dd-menu"
                role="menu"
                aria-label="Insights Centre quick links"
              >
                {INSIGHTS_DROPDOWN_ITEMS.map((item) => (
                  <button
                    key={`${item.section}-${item.subTab}`}
                    type="button"
                    role="menuitem"
                    className="nav-dd-item"
                    onClick={() => {
                      setInsightsMenuOpen(false);
                      if (onSelectInsightsSection) {
                        onSelectInsightsSection(item.section, item.subTab);
                      } else {
                        onSelectTab("insights");
                      }
                    }}
                  >
                    <span>{item.label}</span>
                    <span className="nav-dd-tag">{item.tag}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {isAdmin && (
            <button
              type="button"
              className={`nb ${activeTab === "admin" ? "active" : ""}`}
              onClick={() => {
                setInsightsMenuOpen(false);
                onSelectTab("admin");
              }}
            >
              Admin
            </button>
          )}
          {onOpenTour && (
            <button
              type="button"
              className="nb nb-tour"
              onClick={() => {
                setInsightsMenuOpen(false);
                onOpenTour();
              }}
              title="Quick 4-step walkthrough of the 2027 Brownlow Predictor"
            >
              Site tour
            </button>
          )}
        </nav>

        <div className="header-actions">
          {onRefreshSync && (
            <button
              type="button"
              className={`refresh-btn ${syncing ? "spinning" : ""}`}
              onClick={onRefreshSync}
              disabled={syncing}
              aria-label="Refresh and sync latest votes"
              title="Refresh & sync latest votes"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="23 4 23 10 17 10" />
                <polyline points="1 20 1 14 7 14" />
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </svg>
            </button>
          )}

          {onOpenActivity && (
            <button
              type="button"
              className="refresh-btn act-bell-btn bell-gold-ring"
              onClick={onOpenActivity}
              aria-label={`Open crew activity feed${unreadActivityCount > 0 ? ` (${unreadActivityCount} new)` : ""}`}
              title="Crew Activity Feed"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {unreadActivityCount > 0 && (
                <span className="act-unread-dot" aria-hidden="true" />
              )}
            </button>
          )}

          {onOpenSearch && (
            <button
              type="button"
              className="search-trigger"
              onClick={onOpenSearch}
              aria-label="Quick search players, clubs, rounds and matches"
              title="Quick Search (Cmd/Ctrl + K)"
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <span className="search-kbd">Search</span>
            </button>
          )}

          <button
            type="button"
            className="chip chip-desktop"
            onClick={onOpenSettings}
            aria-label="Switch predictor or settings"
          >
            <span className="av">{currentSeat ? currentSeat[0] : "?"}</span>
            <span>{currentSeat || "Pick Name"}</span>
            <span className="chip-caret" aria-hidden="true">
              &#9662;
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
