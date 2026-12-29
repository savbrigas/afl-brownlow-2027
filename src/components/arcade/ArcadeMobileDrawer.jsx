import { useEffect, useState } from "react";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";
import { FootyDailyLogo } from "./ArcadeArenaTheme";

export function ArcadeMobileDrawer({
  open = false,
  categories = [],
  games = [],
  activeGameId = null,
  boardGameFilter = "all",
  completedIds = null,
  profile = null,
  isDark = false,
  vaultUnlocked = false,
  onClose,
  onHome,
  onOpenGame,
  onOpenLeaderboard,
  onToggleDark,
  onEditProfile,
  onOpenSync,
  onOpenCards,
  onOpenPacks,
  isCollectionActive = false,
  unopenedPackCount = 0,
}) {
  const [lbExpanded, setLbExpanded] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="nyt-drawer-bd"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <aside
        className="nyt-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Footy Daily Arcade menu"
      >
        <div className="nyt-drawer-head">
          <div className="nyt-drawer-brand">
            <FootyDailyLogo size={30} />
            <strong>Footy Daily Arcade</strong>
          </div>
          <button
            type="button"
            className="nyt-howto-close"
            onClick={() => {
              hapticTap(5);
              onClose?.();
            }}
            aria-label="Close menu"
          >
            &times;
          </button>
        </div>

        <div className="nyt-drawer-scroll">
          <div className="nyt-drawer-sec">
            <button
              type="button"
              className={`nyt-drawer-item ${!activeGameId ? "is-active" : ""}`}
              onClick={() => {
                hapticTap(5);
                onClose?.();
                onHome?.();
              }}
            >
              <span>🏟️ Daily Hub</span>
              <span className="nyt-drawer-meta">
                {completedIds ? `${completedIds.size}/${games.length}` : ""}
              </span>
            </button>

            <button
              type="button"
              className="nyt-drawer-item"
              onClick={() => {
                hapticTap(5);
                onClose?.();
                onOpenLeaderboard?.("all");
              }}
            >
              <span>🏆 Overall Leaderboard</span>
              <span className="nyt-drawer-meta">→</span>
            </button>

            <button
              type="button"
              className="nyt-drawer-subtoggle"
              aria-expanded={lbExpanded}
              onClick={() => {
                hapticTap(4);
                setLbExpanded((v) => !v);
              }}
            >
              <span>Per-Game Leaderboards</span>
              <span>{lbExpanded ? "▴" : "▾"}</span>
            </button>

            {lbExpanded && (
              <div className="nyt-drawer-sublist">
                {games.map((g) => (
                  <button
                    key={`lb-${g.id}`}
                    type="button"
                    className={`nyt-drawer-subitem ${
                      boardGameFilter === g.id ? "is-active" : ""
                    }`}
                    onClick={() => {
                      hapticTap(5);
                      onClose?.();
                      onOpenLeaderboard?.(g.id);
                    }}
                  >
                    <span aria-hidden="true">{g.icon}</span>
                    <span>{g.name}</span>
                  </button>
                ))}
              </div>
            )}

            {onOpenCards && (
              <button
                type="button"
                className={`nyt-drawer-item ${isCollectionActive ? "is-active" : ""}`}
                onClick={() => {
                  hapticTap(6);
                  onClose?.();
                  onOpenCards();
                }}
              >
                <span>🃏 My Collection</span>
                <span className="nyt-drawer-meta">→</span>
              </button>
            )}

            {onOpenPacks && unopenedPackCount > 0 && (
              <button
                type="button"
                className="nyt-drawer-item"
                onClick={() => {
                  hapticTap(6);
                  onClose?.();
                  onOpenPacks();
                }}
              >
                <span>🃏 Unopened Packs ({unopenedPackCount})</span>
                <span className="nyt-drawer-meta">→</span>
              </button>
            )}
          </div>

          {categories.map((cat) => {
            const catGames = games.filter((g) => g.subCat === cat.id);
            return (
              <div key={cat.id} className="nyt-drawer-sec">
                <div className="nyt-drawer-cat">
                  {cat.icon} {cat.label}
                </div>
                {catGames.map((g) => {
                  const done = completedIds ? completedIds.has(g.id) : false;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      className={`nyt-drawer-item ${
                        activeGameId === g.id ? "is-active" : ""
                      }`}
                      onClick={() => {
                        hapticTap(6);
                        onClose?.();
                        onOpenGame?.(g.id);
                      }}
                    >
                      <span className="nyt-drawer-gleft">
                        <span aria-hidden="true">{g.icon}</span>
                        <span>{g.name}</span>
                      </span>
                      {done && <span className="arc-nav-done-tag">✓</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="nyt-drawer-foot">
          <button
            type="button"
            className="nyt-drawer-foot-btn"
            onClick={() => {
              hapticTap(5);
              onClose?.();
              onEditProfile?.();
            }}
          >
            {profile?.club ? (
              <ClubBadge code={profile.club} showCode={false} />
            ) : (
              <span className="nyt-drawer-av">
                {profile?.nickname ? profile.nickname[0].toUpperCase() : "?"}
              </span>
            )}
            <span style={{ flex: 1, textAlign: "left" }}>
              <strong>{profile?.nickname || "Set Name"}</strong>
              {vaultUnlocked && <small> · Archive Pass</small>}
            </span>
            <span className="sub">Edit</span>
          </button>

          {onOpenSync && (
            <button
              type="button"
              className="nyt-drawer-foot-btn"
              onClick={() => {
                hapticTap(5);
                onClose?.();
                onOpenSync();
              }}
            >
              <span>🔄 Sync Mobile &amp; Desktop</span>
            </button>
          )}

          <button
            type="button"
            className="nyt-drawer-foot-btn"
            onClick={() => {
              hapticTap(5);
              onToggleDark?.();
            }}
          >
            <span>{isDark ? "☀️ Light Theme" : "🌙 Dark Theme"}</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
