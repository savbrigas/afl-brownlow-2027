import { useCallback, useEffect, useState } from "react";
import { CONFIG, DEFAULT_THEME, clubColor, clubName } from "../data/config";
import {
  arcadeService,
  isDedicatedArcadeHost,
  mergeArcadeRows,
  readPublicArcadeProfile,
  readVaultAccess,
  savePublicArcadeProfile,
} from "../lib/arcadeService";
import { fireConfetti } from "../lib/confetti";
import { hapticTap } from "../lib/haptics";
import { ClubBadge } from "./ClubBadge";
import { DailyArcadeTab } from "./DailyArcadeTab";
import { ErrorBoundary } from "./ErrorBoundary";

function PublicProfileModal({ initialProfile, onSave, onClose, allowClose }) {
  const [nickname, setNickname] = useState(initialProfile?.nickname || "");
  const [club, setClub] = useState(initialProfile?.club || "");
  const [err, setErr] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = nickname.trim();
    if (cleaned.length < 2) {
      setErr("Pick a nickname (at least 2 characters).");
      return;
    }
    hapticTap(10);
    onSave({
      playerId: initialProfile?.playerId || null,
      nickname: cleaned.slice(0, 20),
      club,
      darkMode: Boolean(initialProfile?.darkMode),
    });
  };

  return (
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (allowClose && e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Set your Footy Daily Arcade profile"
      >
        <div className="mod-head">
          <div>
            <div className="arc-kicker">FOOTY DAILY ARCADE</div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>
              {initialProfile ? "Edit Player Profile" : "Jump In & Play"}
            </h2>
          </div>
          {allowClose && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={onClose}
              aria-label="Close"
            >
              &times;
            </button>
          )}
        </div>

        <p className="sub" style={{ fontSize: 12.5, margin: "0 0 12px" }}>
          Pick a nickname and optional AFL club badge to track your daily
          streaks and appear on the live leaderboard — no password needed.
        </p>

        <form onSubmit={handleSubmit}>
          <label
            htmlFor="pub-nick-inp"
            style={{ display: "block", fontSize: 12, fontWeight: 700, marginBottom: 5 }}
          >
            Nickname
          </label>
          <input
            id="pub-nick-inp"
            type="text"
            className="inp"
            maxLength={20}
            autoFocus
            placeholder="e.g. Bazza, Davo, PiesFan99..."
            value={nickname}
            onChange={(e) => {
              setNickname(e.target.value);
              if (err) setErr("");
            }}
          />
          {err && (
            <div className="err" style={{ marginTop: 6 }}>
              {err}
            </div>
          )}

          <div style={{ marginTop: 14 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 7,
              }}
            >
              <strong style={{ fontSize: 12.5 }}>Favourite AFL Club (Optional)</strong>
              {club && (
                <span className="sub" style={{ fontSize: 11.5 }}>
                  {clubName(club)}
                </span>
              )}
            </div>
            <div className="club-theme-grid">
              <button
                type="button"
                className={`club-theme-btn ${!club ? "active" : ""}`}
                onClick={() => {
                  hapticTap(5);
                  setClub("");
                }}
              >
                <span>Neutral</span>
              </button>
              {Object.keys(CONFIG.CLUBS)
                .sort()
                .map((code) => (
                  <button
                    key={code}
                    type="button"
                    className={`club-theme-btn ${club === code ? "active" : ""}`}
                    onClick={() => {
                      hapticTap(5);
                      setClub(code);
                    }}
                    title={clubName(code)}
                  >
                    <ClubBadge code={code} showCode={false} />
                    <span>{code}</span>
                    <span
                      className="club-theme-swatch"
                      style={{ background: clubColor(code) }}
                    />
                  </button>
                ))}
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-p"
            style={{ width: "100%", marginTop: 16 }}
          >
            {initialProfile ? "Save Profile" : "Start Playing Daily Games →"}
          </button>
        </form>
      </div>
    </div>
  );
}

export function StandaloneArcadeApp() {
  const [profile, setProfile] = useState(readPublicArcadeProfile);
  const [profileOpen, setProfileOpen] = useState(() => !readPublicArcadeProfile());
  const [vaultUnlocked, setVaultUnlocked] = useState(
    () => readVaultAccess().unlocked
  );
  const [arcadeRows, setArcadeRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((msg) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  useEffect(() => {
    let active = true;
    const load = () => {
      arcadeService
        .fetchScores()
        .then((res) => {
          if (!active) return;
          setArcadeRows(res.rows || []);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    load();
    const unsub = arcadeService.subscribeScores(load);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const isDark = Boolean(profile?.darkMode);
  const favClub = profile?.club || "";

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", isDark ? "dark" : "light");
    const clubHex = favClub ? clubColor(favClub) : "";
    root.style.setProperty(
      "--brand",
      clubHex ? clubHex : isDark ? DEFAULT_THEME.acc : DEFAULT_THEME.brand
    );
    root.style.setProperty("--acc", DEFAULT_THEME.acc);
    root.style.setProperty("--bg", isDark ? DEFAULT_THEME.bgD : DEFAULT_THEME.bgL);
    root.style.setProperty("--rad", `${DEFAULT_THEME.rad || 12}px`);
    document.title = "Footy Daily Arcade — 12 Footy Stat Games";
  }, [isDark, favClub]);

  const showCrewLink = !isDedicatedArcadeHost();

  const handleSaveProfile = async (nextData) => {
    const saved = savePublicArcadeProfile({
      ...nextData,
      isSupporter: vaultUnlocked,
    });
    setProfile(saved);
    setProfileOpen(false);
    try {
      await arcadeService.updatePlayerProfileMeta(saved);
      setArcadeRows((prev) =>
        prev.map((r) =>
          r.player_id === saved.playerId
            ? {
                ...r,
                nickname: saved.nickname,
                club: saved.club || "",
                is_supporter: Boolean(saved.isSupporter) || Boolean(r.is_supporter),
              }
            : r
        )
      );
    } catch {
      // ignore non-fatal metadata update failure
    }
    addToast(`Welcome, ${saved.nickname}!`);
  };

  const handleVaultUnlocked = async () => {
    setVaultUnlocked(true);
    if (profile) {
      const upgraded = savePublicArcadeProfile({
        ...profile,
        isSupporter: true,
      });
      setProfile(upgraded);
      try {
        await arcadeService.updatePlayerProfileMeta(upgraded);
        setArcadeRows((prev) =>
          prev.map((r) =>
            r.player_id === upgraded.playerId ? { ...r, is_supporter: true } : r
          )
        );
      } catch {
        // non-fatal
      }
    }
  };

  const handleToggleDark = () => {
    hapticTap(6);
    if (!profile) return;
    const saved = savePublicArcadeProfile({
      ...profile,
      darkMode: !profile.darkMode,
    });
    setProfile(saved);
  };

  const handleSaveArcadeResult = async (playerProfile, gameId, dateKey, result) => {
    if (!playerProfile?.playerId) return;
    const enrichedProfile = {
      ...playerProfile,
      isSupporter: Boolean(playerProfile.isSupporter || vaultUnlocked),
    };
    const optimisticRow = {
      player_id: enrichedProfile.playerId,
      nickname: enrichedProfile.nickname,
      club: enrichedProfile.club || "",
      is_crew: false,
      is_supporter: Boolean(enrichedProfile.isSupporter),
      game_id: gameId,
      date_key: dateKey,
      won: Boolean(result.won),
      score: Number(result.score) || 0,
      summary: String(result.summary || ""),
      detail: result,
      updated_at: new Date().toISOString(),
    };
    setArcadeRows((prev) => mergeArcadeRows([optimisticRow], prev));
    try {
      await arcadeService.saveScore(enrichedProfile, gameId, dateKey, result);
      if (result.won) fireConfetti();
      addToast(`Saved daily score (${result.summary} · ${result.score} pts)`);
    } catch {
      addToast("Saved locally on this device");
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-in">
          <div className="brand">
            <span className="brand-crest" aria-hidden="true">
              <svg viewBox="0 0 40 40" width="38" height="38" fill="none">
                <rect
                  x="1.5"
                  y="1.5"
                  width="37"
                  height="37"
                  rx="10"
                  fill="#121212"
                  stroke="#f0b929"
                  strokeWidth="2.2"
                />
                <text
                  x="20"
                  y="24.5"
                  textAnchor="middle"
                  fill="#f0b929"
                  fontFamily="Anton, Impact, sans-serif"
                  fontSize="11.5"
                  letterSpacing="0.5"
                >
                  FOOTY
                </text>
                <text
                  x="20"
                  y="33.5"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontFamily="Inter, sans-serif"
                  fontWeight="800"
                  fontSize="5.8"
                  letterSpacing="1.1"
                >
                  ARCADE
                </text>
              </svg>
            </span>
            <div style={{ minWidth: 0 }}>
              <h1 className="brand-title">
                <span className="brand-title-full">Footy Daily Arcade</span>
                <span className="brand-title-mob">Footy Arcade</span>
              </h1>
              <div className="brand-sub">
                <span>12 Daily Footy Stat Games</span>
              </div>
            </div>
          </div>

          <div className="header-actions">
            {profile && (
              <button
                type="button"
                className="refresh-btn"
                onClick={handleToggleDark}
                aria-label="Toggle dark mode"
                title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
              >
                {isDark ? "☀️" : "🌙"}
              </button>
            )}

            <button
              type="button"
              className="chip"
              onClick={() => {
                hapticTap(6);
                setProfileOpen(true);
              }}
              aria-label="Edit nickname or AFL club"
            >
              {profile?.club ? (
                <ClubBadge code={profile.club} showCode={false} />
              ) : (
                <span className="av">
                  {profile?.nickname ? profile.nickname[0].toUpperCase() : "?"}
                </span>
              )}
              <span>
                {profile?.nickname || "Set Name"}
                {vaultUnlocked ? " ☕" : ""}
              </span>
            </button>

            {showCrewLink && (
              <a
                href="/"
                className="btn btn-sm pub-crew-link"
                title="Brownlow Crew Predictor Login"
              >
                Crew
              </a>
            )}
          </div>
        </div>
      </header>

      <main className="app-main">
        {loading ? (
          <div className="skel-wrap">
            <div className="skel-bar" />
            <div className="grid">
              {[1, 2, 3].map((n) => (
                <div key={n} className="card skel-card">
                  <div className="skel-line skel-md" />
                  <div className="skel-line skel-full" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <ErrorBoundary>
            <DailyArcadeTab
              playerProfile={
                profile || {
                  playerId: "pub:guest",
                  nickname: "Guest",
                  club: "",
                  isSupporter: vaultUnlocked,
                  isCrew: false,
                }
              }
              arcadeRows={arcadeRows}
              isPublicMode
              vaultUnlocked={vaultUnlocked}
              onVaultUnlocked={handleVaultUnlocked}
              onSaveArcadeResult={handleSaveArcadeResult}
              onToast={addToast}
            />
          </ErrorBoundary>
        )}
      </main>

      {profileOpen && (
        <PublicProfileModal
          initialProfile={profile}
          allowClose={Boolean(profile)}
          onSave={handleSaveProfile}
          onClose={() => setProfileOpen(false)}
        />
      )}

      {toasts.length > 0 && (
        <div className="toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="toast">
              <span>{t.msg}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
