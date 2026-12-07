import { useCallback, useEffect, useState } from "react";
import { AdminTab } from "./components/AdminTab";
import { AuthModal } from "./components/AuthModal";
import { FixturesTab } from "./components/FixturesTab";
import { Header } from "./components/Header";
import { LeaderboardTab } from "./components/LeaderboardTab";
import { MobileNav } from "./components/MobileNav";
import { PlayerModal } from "./components/PlayerModal";
import { RundownTab } from "./components/RundownTab";
import { SettingsModal } from "./components/SettingsModal";
import { CONFIG, DEFAULT_THEME } from "./data/config";
import { createEmptyPredictions } from "./lib/consensus";
import { dataService } from "./lib/dataService";

export default function App() {
  const isCloudMode = dataService.isCloudMode();

  const [loading, setLoading] = useState(true);
  const [currentSeat, setCurrentSeat] = useState(null);
  const [profiles, setProfiles] = useState({});
  const [claimedSeats, setClaimedSeats] = useState([]);
  const [predictions, setPredictions] = useState(createEmptyPredictions);
  const [theme, setTheme] = useState(DEFAULT_THEME);
  const [realtimeStatus, setRealtimeStatus] = useState("IDLE");

  const [activeTab, setActiveTab] = useState("fixtures");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inspectPlayer, setInspectPlayer] = useState(null);
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((msg) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2400);
  }, []);

  const hydrate = useCallback(async () => {
    try {
      const data = await dataService.bootstrap();
      setCurrentSeat(data.currentSeat);
      setProfiles(data.profiles);
      setPredictions(data.predictions);
      setTheme(data.theme || DEFAULT_THEME);
      setClaimedSeats(data.claimedSeats || []);
    } catch (err) {
      addToast(err.message || "Could not load season data");
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await dataService.bootstrap();
        if (!active) return;
        setCurrentSeat(data.currentSeat);
        setProfiles(data.profiles);
        setPredictions(data.predictions);
        setTheme(data.theme || DEFAULT_THEME);
        setClaimedSeats(data.claimedSeats || []);
      } catch (err) {
        if (active) addToast(err.message || "Could not load season data");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [addToast]);

  // Live multi-device Realtime subscription when Supabase is configured
  useEffect(() => {
    if (!isCloudMode || !currentSeat) return undefined;

    return dataService.subscribeRealtime({
      onStatusChange: (status) => setRealtimeStatus(status),
      onPredictionChange: (payload) => {
        const { eventType, new: nextRow, old: oldRow } = payload;
        if (eventType === "DELETE" && oldRow) {
          setPredictions((prev) => {
            const copy = { ...prev };
            if (copy[oldRow.predictor]) {
              const inner = { ...copy[oldRow.predictor] };
              delete inner[oldRow.match_id];
              copy[oldRow.predictor] = inner;
            }
            return copy;
          });
        } else if (nextRow) {
          setPredictions((prev) => ({
            ...prev,
            [nextRow.predictor]: {
              ...(prev[nextRow.predictor] || {}),
              [nextRow.match_id]: {
                v3: nextRow.v3 || "",
                v2: nextRow.v2 || "",
                v1: nextRow.v1 || "",
                ok: Boolean(nextRow.ok),
              },
            },
          }));
        }
      },
      onProfileChange: (payload) => {
        const row = payload.new;
        if (!row?.seat) return;
        setProfiles((prev) => ({
          ...prev,
          [row.seat]: {
            seat: row.seat,
            user_id: row.user_id,
            email: row.email || "",
            is_admin: CONFIG.ADMINS.includes(row.seat) || Boolean(row.is_admin),
            dark_mode: Boolean(row.dark_mode),
            claimed: true,
          },
        }));
      },
      onThemeChange: (payload) => {
        if (payload.new?.theme) {
          setTheme({ ...DEFAULT_THEME, ...payload.new.theme });
        }
      },
    });
  }, [isCloudMode, currentSeat]);

  const currentProfile = currentSeat ? profiles[currentSeat] : null;
  const isAdmin = Boolean(
    currentSeat &&
      (CONFIG.ADMINS.includes(currentSeat) || currentProfile?.is_admin)
  );
  const isDark = Boolean(currentProfile?.dark_mode);

  // Sync CSS custom properties and light/dark attribute to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", isDark ? "dark" : "light");
    root.style.setProperty("--brand", isDark ? theme.acc : theme.brand);
    root.style.setProperty("--acc", theme.acc);
    root.style.setProperty("--bg", isDark ? theme.bgD : theme.bgL);
    root.style.setProperty("--rad", `${theme.rad || 12}px`);
  }, [isDark, theme]);

  // Escape key closes modals
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setInspectPlayer(null);
        setSettingsOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleSelectTab = (tab) => {
    if (tab === "admin" && !isAdmin) return;
    setActiveTab(tab);
  };

  const handleSignIn = async ({ email, password }) => {
    const res = await dataService.signIn({ email, password });
    await hydrate();
    if (res.seat) addToast(`Signed in as ${res.seat}`);
  };

  const handleSignUp = async ({ seat, email, password }) => {
    const res = await dataService.signUp({ seat, email, password });
    await hydrate();
    if (!res.needsEmailConfirmation) {
      addToast(`Welcome, ${seat}!`);
    }
    return res;
  };

  const handleQuickDemo = async (withSeed) => {
    const data = await dataService.quickLocalDemo(withSeed);
    setCurrentSeat(data.currentSeat);
    setProfiles(data.profiles);
    setPredictions(data.predictions);
    setTheme(data.theme || DEFAULT_THEME);
    setClaimedSeats(data.claimedSeats || []);
    addToast(
      withSeed
        ? "Entered as Gunners with sample R1–R5 votes"
        : "Entered as Gunners (Admin)"
    );
  };

  const handleSignOut = async () => {
    await dataService.signOut();
    setSettingsOpen(false);
    setCurrentSeat(null);
    setActiveTab("fixtures");
    const seats = await dataService.fetchClaimedSeats();
    setClaimedSeats(seats);
    addToast("Signed out");
  };

  const handleSaveVote = async (predictor, matchId, entry, toastMsg) => {
    // Optimistic UI update
    setPredictions((prev) => ({
      ...prev,
      [predictor]: {
        ...(prev[predictor] || {}),
        [matchId]: entry,
      },
    }));
    try {
      await dataService.upsertPrediction(predictor, matchId, entry);
      if (toastMsg) addToast(toastMsg);
    } catch (err) {
      addToast(err.message || "Could not save vote");
      hydrate();
    }
  };

  const handleDeleteVote = async (predictor, matchId) => {
    setPredictions((prev) => {
      const next = { ...prev, [predictor]: { ...(prev[predictor] || {}) } };
      delete next[predictor][matchId];
      return next;
    });
    try {
      await dataService.deletePrediction(predictor, matchId);
    } catch (err) {
      addToast(err.message || "Could not clear vote");
      hydrate();
    }
  };

  const handleBulkConfirm = async (rows, round) => {
    setPredictions((prev) => {
      const next = { ...prev };
      rows.forEach((r) => {
        next[r.predictor] = {
          ...(next[r.predictor] || {}),
          [r.match_id]: { v3: r.v3, v2: r.v2, v1: r.v1, ok: true },
        };
      });
      return next;
    });
    try {
      await dataService.bulkUpsertPredictions(rows);
      addToast(`Confirmed ${rows.length} match${rows.length > 1 ? "es" : ""} in Round ${round}`);
    } catch (err) {
      addToast(err.message || "Could not confirm matches");
      hydrate();
    }
  };

  const handleToggleDark = async (dark) => {
    if (!currentSeat) return;
    setProfiles((prev) => ({
      ...prev,
      [currentSeat]: { ...(prev[currentSeat] || {}), dark_mode: dark },
    }));
    try {
      await dataService.setDarkMode(currentSeat, dark);
    } catch (err) {
      addToast(err.message || "Could not save dark mode preference");
    }
  };

  const handleToggleAdmin = async (seat, makeAdmin) => {
    setProfiles((prev) => ({
      ...prev,
      [seat]: { ...(prev[seat] || {}), is_admin: makeAdmin },
    }));
    try {
      await dataService.setAdminRole(seat, makeAdmin);
      addToast(`${seat} admin role ${makeAdmin ? "enabled" : "removed"}`);
    } catch (err) {
      addToast(err.message || "Could not update role");
      hydrate();
    }
  };

  const handleUpdateTheme = async (nextTheme, toastMsg) => {
    setTheme(nextTheme);
    try {
      await dataService.saveTheme(nextTheme);
      if (toastMsg) addToast(toastMsg);
    } catch (err) {
      addToast(err.message || "Could not save theme");
    }
  };

  const handleSeedDemo = async () => {
    try {
      const demo = await dataService.seedDemoVotes();
      setPredictions((prev) => {
        const merged = { ...prev };
        Object.keys(demo).forEach((k) => {
          merged[k] = { ...(merged[k] || {}), ...demo[k] };
        });
        return merged;
      });
      addToast("Loaded sample votes for Rounds 1–5");
    } catch (err) {
      addToast(err.message || "Could not load sample votes");
    }
  };

  const handleImportBackup = async (parsed) => {
    const rows = [];
    [...CONFIG.USERS, CONFIG.AFL].forEach((predictor) => {
      const map = parsed.pred?.[predictor];
      if (!map) return;
      Object.entries(map).forEach(([match_id, e]) => {
        if (e) rows.push({ predictor, match_id, ...e });
      });
    });
    await dataService.bulkUpsertPredictions(rows);
    if (parsed.theme) {
      await dataService.saveTheme({ ...DEFAULT_THEME, ...parsed.theme });
    }
    await hydrate();
    addToast(`Merged ${rows.length} match entries from backup`);
  };

  const handleClearVotes = async () => {
    try {
      await dataService.clearAllPredictions();
      setPredictions(createEmptyPredictions());
      addToast("All votes cleared");
    } catch (err) {
      addToast(err.message || "Could not clear votes");
    }
  };

  return (
    <div className="app-shell">
      <Header
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        isAdmin={isAdmin}
        currentSeat={currentSeat}
        onOpenSettings={() => setSettingsOpen(true)}
        isCloudMode={isCloudMode}
        realtimeStatus={realtimeStatus}
        theme={theme}
      />

      <main className="app-main">
        {!isCloudMode && currentSeat && (
          <div className="notice-banner">
            <span>
              Running in Local Preview Mode — add your Supabase URL &amp; Anon
              Key to <code>.env</code> for live multi-device sync across phones.
            </span>
          </div>
        )}

        {loading ? (
          <div className="card empty-state">
            <p className="sub">Loading 2027 AFL Brownlow Predictor...</p>
          </div>
        ) : (
          <>
            {activeTab === "fixtures" && (
              <FixturesTab
                currentSeat={currentSeat}
                predictions={predictions}
                onSaveVote={handleSaveVote}
                onDeleteVote={handleDeleteVote}
                onBulkConfirm={handleBulkConfirm}
              />
            )}

            {activeTab === "rundown" && (
              <RundownTab
                predictions={predictions}
                onGoFixtures={() => setActiveTab("fixtures")}
                onSeedDemo={handleSeedDemo}
                onOpenPlayer={(p) => setInspectPlayer(p)}
              />
            )}

            {activeTab === "leaderboard" && (
              <LeaderboardTab
                predictions={predictions}
                onGoFixtures={() => setActiveTab("fixtures")}
                onSeedDemo={handleSeedDemo}
                onOpenPlayer={(p) => setInspectPlayer(p)}
                onToast={addToast}
              />
            )}

            {activeTab === "admin" && isAdmin && (
              <AdminTab
                isAdmin={isAdmin}
                theme={theme}
                profiles={profiles}
                predictions={predictions}
                isCloudMode={isCloudMode}
                onUpdateTheme={handleUpdateTheme}
                onToggleAdmin={handleToggleAdmin}
                onImportBackup={handleImportBackup}
                onSeedDemo={handleSeedDemo}
                onClearVotes={handleClearVotes}
                onToast={addToast}
              />
            )}
          </>
        )}
      </main>

      <MobileNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        isAdmin={isAdmin}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {!loading && !currentSeat && (
        <AuthModal
          claimedSeats={claimedSeats}
          isCloudMode={isCloudMode}
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
          onQuickDemo={handleQuickDemo}
        />
      )}

      {settingsOpen && currentSeat && (
        <SettingsModal
          currentSeat={currentSeat}
          profile={currentProfile}
          isAdmin={isAdmin}
          isCloudMode={isCloudMode}
          onToggleDark={handleToggleDark}
          onChangePassword={({ currentPassword, newPassword }) =>
            dataService.changePassword({
              seat: currentSeat,
              currentPassword,
              newPassword,
            })
          }
          onSignOut={handleSignOut}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {inspectPlayer && (
        <PlayerModal
          playerName={inspectPlayer}
          predictions={predictions}
          onClose={() => setInspectPlayer(null)}
        />
      )}

      <div className="toast-wrap" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.msg}
          </div>
        ))}
      </div>
    </div>
  );
}
