import { useEffect, useState } from "react";
import { hapticTap } from "../../lib/haptics";
import { ClubBadge } from "../ClubBadge";

const GAME_DOT_COLOR = {
  top10: "#79b874",
  grid: "#b4a7d6",
  higherlower: "#8ecae6",
  stattarget: "#f7da21",
  statladder: "#f4a261",
  footydle: "#6aaa64",
  careerpath: "#80ced7",
  blindbox: "#f6bd60",
  teammatechain: "#f29ca3",
  umpireseye: "#e6c86e",
  blind3v: "#dfbe5c",
  brownlowhilo: "#ecd584",
};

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
            <img
              src="/arcade-icon-192.png?v=2"
              alt="Footy Daily Arcade"
              width="30"
              height="30"
              className="nyt-drawer-logo"
            />
            <strong>Footy Daily</strong>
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
              <span>Daily Hub</span>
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
              <span>Overall Leaderboard</span>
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
                    <span
                      className="nyt-drawer-dot"
                      style={{ background: GAME_DOT_COLOR[g.id] || "#94a3b8" }}
                    />
                    <span>{g.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {categories.map((cat) => {
            const catGames = games.filter((g) => g.subCat === cat.id);
            return (
              <div key={cat.id} className="nyt-drawer-sec">
                <div className="nyt-drawer-cat">{cat.label}</div>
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
                        <span
                          className="nyt-drawer-dot"
                          style={{
                            background: GAME_DOT_COLOR[g.id] || "#94a3b8",
                          }}
                        />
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
