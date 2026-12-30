import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CrewPinModal } from "./components/CrewPinModal";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { FixturesTab } from "./components/FixturesTab";
import { Header } from "./components/Header";
import { MobileNav } from "./components/MobileNav";
import { SeatPickerModal } from "./components/SeatPickerModal";
import { CONFIG, DEFAULT_THEME, clubColor, clubName } from "./data/config";
import { FIXTURES } from "./data/fixtures";
import {
  buildCombinedActivityFeed,
  getActivitySeenTs,
  markActivitySeen,
  readActivityLog,
  recordActivity,
} from "./lib/activityLog";
import {
  DEFAULT_CREW_PIN,
  arcadeService,
  getCrewArcadeProfile,
  isStandaloneArcadeRoute,
  mergeArcadeRows,
  readVerifiedCrewPin,
  saveVerifiedCrewPin,
} from "./lib/arcadeService";
import {
  backupService,
  buildFullBackupPayload,
  countOfficialEntries,
  countVoteEntries,
  downloadBackupJson,
} from "./lib/backupService";
import { fetchCardsSummary, readCachedCardsSummary } from "./lib/cardsService";
import { fireConfetti } from "./lib/confetti";
import {
  calcStandings,
  createEmptyPredictions,
  formatVotes,
} from "./lib/consensus";
import { dataService } from "./lib/dataService";
import { hapticTap } from "./lib/haptics";
import { getPushPrefs, pushService } from "./lib/pushService";
import { readWatchlist, saveWatchlist } from "./lib/watchlist";

const loadAdminTab = () =>
  import("./components/AdminTab").then((m) => ({ default: m.AdminTab }));
const loadDailyArcadeTab = () =>
  import("./components/DailyArcadeTab").then((m) => ({
    default: m.DailyArcadeTab,
  }));
const loadStandaloneArcadeApp = () =>
  import("./components/StandaloneArcadeApp").then((m) => ({
    default: m.StandaloneArcadeApp,
  }));
const loadInsightsCentreTab = () =>
  import("./components/InsightsCentreTab").then((m) => ({
    default: m.InsightsCentreTab,
  }));
const loadLeaderboardTab = () =>
  import("./components/LeaderboardTab").then((m) => ({
    default: m.LeaderboardTab,
  }));
const loadRundownTab = () =>
  import("./components/RundownTab").then((m) => ({ default: m.RundownTab }));

const AdminTab = lazy(loadAdminTab);
const DailyArcadeTab = lazy(loadDailyArcadeTab);
const StandaloneArcadeApp = lazy(loadStandaloneArcadeApp);
const InsightsCentreTab = lazy(loadInsightsCentreTab);
const LeaderboardTab = lazy(loadLeaderboardTab);
const RundownTab = lazy(loadRundownTab);
const ActivityDrawer = lazy(() =>
  import("./components/ActivityDrawer").then((m) => ({
    default: m.ActivityDrawer,
  }))
);
const ArcadeSyncPanel = lazy(() =>
  import("./components/arcade/ArcadeSyncPanel").then((m) => ({
    default: m.ArcadeSyncPanel,
  }))
);
const ClubBinderModal = lazy(() =>
  import("./components/cards/ClubBinderModal").then((m) => ({
    default: m.ClubBinderModal,
  }))
);
const FoundingCollectorModal = lazy(() =>
  import("./components/cards/FoundingCollectorModal").then((m) => ({
    default: m.FoundingCollectorModal,
  }))
);
const ClubModal = lazy(() =>
  import("./components/ClubModal").then((m) => ({ default: m.ClubModal }))
);
const CompareModal = lazy(() =>
  import("./components/CompareModal").then((m) => ({ default: m.CompareModal }))
);
const MatchStatsModal = lazy(() =>
  import("./components/MatchStatsModal").then((m) => ({
    default: m.MatchStatsModal,
  }))
);
const PlayerModal = lazy(() =>
  import("./components/PlayerModal").then((m) => ({ default: m.PlayerModal }))
);
const SettingsModal = lazy(() =>
  import("./components/SettingsModal").then((m) => ({
    default: m.SettingsModal,
  }))
);
const SpotlightModal = lazy(() =>
  import("./components/SpotlightModal").then((m) => ({
    default: m.SpotlightModal,
  }))
);
const CrewTourModal = lazy(() =>
  import("./components/CrewTourModal").then((m) => ({
    default: m.CrewTourModal,
  }))
);

const AUTO_SYNC_THROTTLE_KEY = `${CONFIG.LOCAL_STORAGE_KEY}_auto_sync_last`;
const FAV_CLUB_PREFIX = `${CONFIG.LOCAL_STORAGE_KEY}_fav_club_`;

function readFavClubForSeat(seat) {
  if (!seat) return "";
  try {
    const v = localStorage.getItem(`${FAV_CLUB_PREFIX}${seat}`) || "";
    return CONFIG.CLUBS[v] ? v : "";
  } catch {
    return "";
  }
}

function saveFavClubForSeat(seat, clubCode) {
  if (!seat) return;
  try {
    if (clubCode && CONFIG.CLUBS[clubCode]) {
      localStorage.setItem(`${FAV_CLUB_PREFIX}${seat}`, clubCode);
    } else {
      localStorage.removeItem(`${FAV_CLUB_PREFIX}${seat}`);
    }
  } catch {
    // ignore storage errors
  }
}

function readInitialShortcut() {
  if (typeof window === "undefined") {
    return { tab: "fixtures", section: "hub", subTab: "profiles" };
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const rawTab = params.get("tab") || "";
    const validTabs = ["fixtures", "rundown", "leaderboard", "insights", "arcade", "admin"];
    const tab = validTabs.includes(rawTab) ? rawTab : "fixtures";
    const section = params.get("section") || (params.get("sub") ? "insights" : "hub");
    const subTab = params.get("sub") || "profiles";
    if (rawTab) {
      window.history.replaceState({}, "", window.location.pathname);
    }
    return { tab, section, subTab };
  } catch {
    return { tab: "fixtures", section: "hub", subTab: "profiles" };
  }
}

function mergeMatchStatsPreservingFull(prevMap = {}, nextMap = {}) {
  const merged = { ...nextMap };
  Object.entries(prevMap || {}).forEach(([id, prev]) => {
    if (
      prev &&
      Array.isArray(prev.players) &&
      prev.players.length > 0 &&
      merged[id] &&
      merged[id]._summaryOnly &&
      merged[id].synced_at === prev.synced_at
    ) {
      merged[id] = { ...merged[id], players: prev.players, _summaryOnly: false };
    }
  });
  return merged;
}

export default function App() {
  if (isStandaloneArcadeRoute()) {
    return (
      <Suspense
        fallback={
          <div className="app-shell">
            <main className="app-main">
              <div className="skel-wrap">
                <div className="skel-bar" />
              </div>
            </main>
          </div>
        }
      >
        <StandaloneArcadeApp />
      </Suspense>
    );
  }
  return <BrownlowApp />;
}

function BrownlowApp() {
  const isCloudMode = dataService.isCloudMode();
  const [bootCache] = useState(() => dataService.readCachedBootstrap());
  const [verifiedPin, setVerifiedPin] = useState(readVerifiedCrewPin);
  const [arcadeRows, setArcadeRows] = useState([]);
  const [arcadeSyncOpen, setArcadeSyncOpen] = useState(false);
  const [crewCardsEnabled, setCrewCardsEnabled] = useState(true);
  const [crewCardsSummary, setCrewCardsSummary] = useState(null);
  const [crewCollectionOpen, setCrewCollectionOpen] = useState(false);
  const [crewCollectionTab, setCrewCollectionTab] = useState("home");
  const [crewLoyaltyDismissed, setCrewLoyaltyDismissed] = useState(false);

  const [loading, setLoading] = useState(() => !bootCache);
  const [currentSeat, setCurrentSeat] = useState(
    () => bootCache?.currentSeat ?? null
  );
  const [profiles, setProfiles] = useState(() => bootCache?.profiles || {});
  const [predictions, setPredictions] = useState(
    () => bootCache?.predictions || createEmptyPredictions()
  );
  const [savedMultis, setSavedMultis] = useState(
    () => bootCache?.savedMultis || []
  );
  const [ineligible, setIneligible] = useState(
    () => bootCache?.ineligible || {}
  );
  const [officialVotes, setOfficialVotes] = useState(
    () => bootCache?.officialVotes || {}
  );
  const [marketOdds, setMarketOdds] = useState(
    () => bootCache?.marketOdds || {}
  );
  const [matchStats, setMatchStats] = useState(
    () => bootCache?.matchStats || {}
  );
  const [loadingMatchDetail, setLoadingMatchDetail] = useState(false);
  const [loadingAllMatchStats, setLoadingAllMatchStats] = useState(false);
  const loadingAllStatsRef = useRef(false);
  const [syncingMatchStats, setSyncingMatchStats] = useState(false);
  const [syncingAflPredictor, setSyncingAflPredictor] = useState(false);
  const [slipLegs, setSlipLegs] = useState([]);
  const [watchlist, setWatchlist] = useState(readWatchlist);
  const [phase2CloudReady, setPhase2CloudReady] = useState(
    () => (bootCache ? Boolean(bootCache.phase2CloudReady) : true)
  );
  const [theme, setTheme] = useState(() => bootCache?.theme || DEFAULT_THEME);
  const [realtimeStatus, setRealtimeStatus] = useState("IDLE");
  const [pushStatus, setPushStatus] = useState({
    supported: false,
    subscribed: false,
    permission: "default",
  });
  const [subCounts, setSubCounts] = useState({});

  const [initialShortcut] = useState(readInitialShortcut);
  const [activeTab, setActiveTab] = useState(initialShortcut.tab);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [localActivityLog, setLocalActivityLog] = useState(readActivityLog);
  const [activitySeenTs, setActivitySeenTs] = useState(getActivitySeenTs);
  const [inspectPlayer, setInspectPlayer] = useState(null);
  const [inspectClub, setInspectClub] = useState(null);
  const [inspectMatchStats, setInspectMatchStats] = useState(null);
  const [compareState, setCompareState] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [fixturesClubJump, setFixturesClubJump] = useState({
    club: "ALL",
    round: null,
    matchId: null,
    nonce: 0,
  });
  const [boardClubJump, setBoardClubJump] = useState({
    club: "ALL",
    nonce: 0,
  });
  const [insightsJump, setInsightsJump] = useState({
    section: initialShortcut.section,
    subTab: initialShortcut.subTab,
    nonce: 0,
  });
  const [favClubMap, setFavClubMap] = useState(() => {
    const map = {};
    CONFIG.USERS.forEach((u) => {
      map[u] = readFavClubForSeat(u);
    });
    return map;
  });
  const [ptrPull, setPtrPull] = useState(0);
  const ptrTouchRef = useRef({ active: false, startY: 0, pull: 0 });
  const [toasts, setToasts] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback((msg, opts = null) => {
    const id = Date.now() + Math.random();
    const duration =
      opts?.duration || (opts?.onAction ? 5200 : 2600);
    setToasts((prev) => [
      ...prev,
      {
        id,
        msg,
        actionLabel: opts?.actionLabel || null,
        onAction: opts?.onAction || null,
      },
    ]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  const handleToggleWatchlist = useCallback(
    (playerName) => {
      if (!playerName) return;
      hapticTap(8);
      setWatchlist((prev) => {
        const exists = prev.includes(playerName);
        const next = exists
          ? prev.filter((p) => p !== playerName)
          : [...prev, playerName];
        saveWatchlist(next);
        addToast(
          exists
            ? `Removed ${playerName} from Watchlist`
            : `Added ${playerName} to ★ Watchlist`
        );
        return next;
      });
    },
    [addToast]
  );

  const refreshPushMeta = useCallback(async () => {
    const [status, counts] = await Promise.all([
      pushService.getSubscriptionStatus(),
      pushService.fetchSubscriptionCounts(),
    ]);
    setPushStatus(status);
    setSubCounts(counts);
  }, []);

  const hydrate = useCallback(async () => {
    try {
      const data = await dataService.bootstrap();
      setCurrentSeat(data.currentSeat);
      setProfiles(data.profiles);
      setPredictions(data.predictions);
      setSavedMultis(data.savedMultis || []);
      setIneligible(data.ineligible || {});
      setOfficialVotes(data.officialVotes || {});
      setMarketOdds(data.marketOdds || {});
      setMatchStats((prev) =>
        mergeMatchStatsPreservingFull(prev, data.matchStats || {})
      );
      setPhase2CloudReady(Boolean(data.phase2CloudReady));
      setTheme(data.theme || DEFAULT_THEME);
    } catch (err) {
      addToast(err.message || "Could not load season data");
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  const handleOpenPlayer = useCallback((p) => {
    setInspectPlayer(p);
  }, []);

  const handleOpenClub = useCallback((c) => {
    setInspectClub(c);
  }, []);

  const handleOpenMatchStats = useCallback(
    async (match, seat) => {
      if (!match?.id) return;
      setInspectMatchStats({ match, seat: seat || currentSeat });
      const existing = matchStats?.[match.id];
      const needsDetail =
        existing &&
        (existing._summaryOnly ||
          !Array.isArray(existing.players) ||
          existing.players.length === 0);
      if (!needsDetail) return;

      setLoadingMatchDetail(true);
      try {
        const full = await dataService.fetchMatchStatDetail(match.id);
        if (full) {
          setMatchStats((prev) => ({ ...prev, [match.id]: full }));
        }
      } catch (err) {
        addToast(err.message || "Could not load full match box score");
      } finally {
        setLoadingMatchDetail(false);
      }
    },
    [currentSeat, matchStats, addToast]
  );

  const handleEnsureMatchStat = useCallback(
    async (matchId) => {
      if (!matchId) return;
      const existing = matchStats?.[matchId];
      const needsDetail =
        existing &&
        (existing._summaryOnly ||
          !Array.isArray(existing.players) ||
          existing.players.length === 0);
      if (!needsDetail) return;
      try {
        const full = await dataService.fetchMatchStatDetail(matchId);
        if (full) {
          setMatchStats((prev) => ({ ...prev, [matchId]: full }));
        }
      } catch {
        // Silent fallback to season stars in picker
      }
    },
    [matchStats]
  );

  const handleEnsureAllMatchStats = useCallback(async () => {
    if (loadingAllStatsRef.current) return;
    loadingAllStatsRef.current = true;
    setLoadingAllMatchStats(true);
    try {
      const allFull = await dataService.fetchAllMatchStatDetails();
      if (allFull && Object.keys(allFull).length > 0) {
        setMatchStats((prev) => ({ ...prev, ...allFull }));
      }
    } catch {
      // Non-fatal fallback; individual matches still hydrate on click
    } finally {
      loadingAllStatsRef.current = false;
      setLoadingAllMatchStats(false);
    }
  }, []);

  // #4 Idle Tab Prefetching — silently preload primary secondary tabs after first paint
  useEffect(() => {
    if (loading || typeof window === "undefined") return undefined;
    if (navigator?.connection?.saveData) return undefined;

    const prefetch = () => {
      loadRundownTab().catch(() => {});
      loadLeaderboardTab().catch(() => {});
      loadInsightsCentreTab().catch(() => {});
    };

    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(prefetch, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const timer = window.setTimeout(prefetch, 1400);
    return () => window.clearTimeout(timer);
  }, [loading]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [data, status, counts] = await Promise.all([
          dataService.bootstrap(),
          pushService.getSubscriptionStatus(),
          pushService.fetchSubscriptionCounts(),
        ]);
        if (!active) return;
        setCurrentSeat(data.currentSeat);
        setProfiles(data.profiles);
        setPredictions(data.predictions);
        setSavedMultis(data.savedMultis || []);
        setIneligible(data.ineligible || {});
        setOfficialVotes(data.officialVotes || {});
        setMarketOdds(data.marketOdds || {});
        setMatchStats((prev) =>
          mergeMatchStatsPreservingFull(prev, data.matchStats || {})
        );
        setPhase2CloudReady(Boolean(data.phase2CloudReady));
        setTheme(data.theme || DEFAULT_THEME);
        setPushStatus(status);
        setSubCounts(counts);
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
    if (!isCloudMode) return undefined;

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
                note: nextRow.note || "",
                updated_at: nextRow.updated_at || new Date().toISOString(),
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
            is_admin: CONFIG.ADMINS.includes(row.seat) || Boolean(row.is_admin),
            dark_mode: Boolean(row.dark_mode),
          },
        }));
      },
      onThemeChange: (payload) => {
        if (payload.new?.theme) {
          setTheme({ ...DEFAULT_THEME, ...payload.new.theme });
        }
      },
      onMultiChange: (payload) => {
        const { eventType, new: nextRow, old: oldRow } = payload;
        if (eventType === "DELETE" && oldRow?.id) {
          setSavedMultis((prev) => prev.filter((m) => m.id !== oldRow.id));
        } else if (nextRow?.id) {
          const normalized = {
            ...nextRow,
            status: nextRow.status === "placed" ? "placed" : "watchlist",
          };
          setSavedMultis((prev) => {
            const idx = prev.findIndex((m) => m.id === normalized.id);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = normalized;
              return copy;
            }
            return [normalized, ...prev];
          });
        }
      },
      onIneligibleChange: (payload) => {
        const { eventType, new: nextRow, old: oldRow } = payload;
        if (eventType === "DELETE" && oldRow?.player) {
          setIneligible((prev) => {
            const copy = { ...prev };
            delete copy[oldRow.player];
            return copy;
          });
        } else if (nextRow?.player) {
          setIneligible((prev) => ({
            ...prev,
            [nextRow.player]: nextRow,
          }));
        }
      },
      onOfficialVoteChange: (payload) => {
        const { eventType, new: nextRow, old: oldRow } = payload;
        if (eventType === "DELETE" && oldRow?.match_id) {
          setOfficialVotes((prev) => {
            const copy = { ...prev };
            delete copy[oldRow.match_id];
            return copy;
          });
        } else if (nextRow?.match_id) {
          setOfficialVotes((prev) => ({
            ...prev,
            [nextRow.match_id]: {
              v3: nextRow.v3 || "",
              v2: nextRow.v2 || "",
              v1: nextRow.v1 || "",
              ok: Boolean(nextRow.ok),
            },
          }));
        }
      },
      onMarketOddsChange: (payload) => {
        const { eventType, new: nextRow, old: oldRow } = payload;
        if (eventType === "DELETE" && oldRow?.price_key) {
          setMarketOdds((prev) => {
            const copy = { ...prev };
            delete copy[oldRow.price_key];
            return copy;
          });
        } else if (nextRow?.price_key && Number(nextRow.odds) > 1) {
          setMarketOdds((prev) => ({
            ...prev,
            [nextRow.price_key]: {
              price_key: nextRow.price_key,
              odds: Number(nextRow.odds),
              updated_by: nextRow.updated_by || "Gunners",
              updated_at: nextRow.updated_at || null,
            },
          }));
        }
      },
      onMatchStatsChange: (payload) => {
        const nextRow = payload.new;
        if (nextRow?.match_id) {
          setMatchStats((prev) => ({
            ...prev,
            [nextRow.match_id]: nextRow,
          }));
        }
      },
    });
  }, [isCloudMode]);

  const handleSyncMatchStats = useCallback(
    async (targetFixtures, mode = "2027", label = "Round") => {
      const runSync = async (syncFixtures, syncMode) => {
        if (!syncFixtures?.length) return;
        setSyncingMatchStats(true);
        try {
          const res = await dataService.syncMatchStats({
            fixtures: syncFixtures,
            mode: syncMode,
          });
          if (res?.stats && Object.keys(res.stats).length > 0) {
            setMatchStats((prev) => ({ ...prev, ...res.stats }));
            addToast(
              syncMode === "preview2026"
                ? `Loaded 2026 preview box scores for ${res.syncedCount} ${label} match${
                    res.syncedCount === 1 ? "" : "es"
                  }`
                : `Synced ${res.syncedCount} 2027 match box score${
                    res.syncedCount === 1 ? "" : "s"
                  } (${label})`
            );
          } else if (syncMode === "2027") {
            addToast(
              `No completed 2027 matches found for ${label} yet.`,
              {
                actionLabel: "Load 2026 Preview",
                duration: 6000,
                onAction: () => runSync(syncFixtures, "preview2026"),
              }
            );
          } else {
            addToast(`No matching box scores found for ${label}`);
          }
        } catch (err) {
          addToast(err.message || "Could not sync match stats");
        } finally {
          setSyncingMatchStats(false);
        }
      };

      await runSync(targetFixtures, mode);
    },
    [addToast]
  );

  const logActivity = useCallback((ev) => {
    const item = recordActivity(ev);
    if (item) {
      setLocalActivityLog((prev) => [item, ...prev].slice(0, 50));
    }
  }, []);

  const themeInjuries = theme.injuries;
  const injuries = useMemo(
    () => (themeInjuries && typeof themeInjuries === "object" ? themeInjuries : {}),
    [themeInjuries]
  );

  const activityItems = useMemo(
    () =>
      buildCombinedActivityFeed({
        predictions,
        matchStats,
        ineligible,
        injuries,
        localLog: localActivityLog,
      }),
    [predictions, matchStats, ineligible, injuries, localActivityLog]
  );

  const unreadActivityCount = useMemo(
    () => activityItems.filter((i) => i.ms > activitySeenTs).length,
    [activityItems, activitySeenTs]
  );

  const handleOpenActivity = useCallback(() => {
    hapticTap(6);
    setActivityOpen(true);
    markActivitySeen();
    setActivitySeenTs(Date.now());
  }, []);

  // #16 Automated AFL.com.au Predictor Sync (10% Control)
  const handleSyncAflPredictor = useCallback(
    async (roundParam = "ALL", mode = "2027") => {
      const runAflSync = async (rParam, syncMode) => {
        setSyncingAflPredictor(true);
        try {
          const res = await fetch("/api/sync-afl-predictor", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ round: rParam, mode: syncMode }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data.error || "Could not sync AFL.com.au Predictor");
          }
          const rows = Array.isArray(data.rows) ? data.rows : [];
          if (rows.length > 0) {
            // Also persist locally when not in cloud mode (or ensure local cache updated)
            if (!isCloudMode || !data.cloudSynced) {
              await dataService.bulkUpsertPredictions(rows);
            }
            const nowIso = new Date().toISOString();
            setPredictions((prev) => {
              const nextAfl = { ...(prev[CONFIG.AFL] || {}) };
              rows.forEach((row) => {
                nextAfl[row.match_id] = {
                  v3: row.v3,
                  v2: row.v2,
                  v1: row.v1,
                  ok: true,
                  note: "",
                  updated_at: nowIso,
                };
              });
              return { ...prev, [CONFIG.AFL]: nextAfl };
            });
            logActivity({
              type: "afl",
              actor: currentSeat || "System",
              title: `Synced ${rows.length} AFL.com.au Predictor matches`,
              detail:
                syncMode === "preview2026"
                  ? "Loaded real 2026 AFL.com.au Predictor preview votes"
                  : "Updated live 2027 AFL.com.au 10% control votes",
              target:
                rParam && rParam !== "ALL"
                  ? { kind: "round", round: Number(rParam) }
                  : null,
            });
            addToast(
              syncMode === "preview2026"
                ? `Loaded ${rows.length} AFL.com.au 2026 preview votes`
                : `Synced ${rows.length} AFL.com.au 2027 predictor votes`
            );
          } else if (syncMode === "2027") {
            addToast("No completed 2027 AFL matches yet for AFL.com.au sync.", {
              actionLabel: "Load 2026 Preview",
              duration: 6000,
              onAction: () => runAflSync(rParam, "preview2026"),
            });
          } else {
            addToast("No AFL.com.au predictor votes found for that selection");
          }
        } catch (err) {
          addToast(err.message || "Could not sync AFL.com.au Predictor");
        } finally {
          setSyncingAflPredictor(false);
        }
      };

      await runAflSync(roundParam, mode);
    },
    [isCloudMode, currentSeat, logActivity, addToast]
  );

  // #20 Automated Match Stats Sync (tied to 5 hours post scheduled match start time)
  const handleTriggerAutoSyncMatches = useCallback(
    async (manual = false) => {
      if (!manual) {
        try {
          const last = Number(localStorage.getItem(AUTO_SYNC_THROTTLE_KEY) || "0");
          if (Date.now() - last < 30 * 60 * 1000) return;
          localStorage.setItem(AUTO_SYNC_THROTTLE_KEY, String(Date.now()));
        } catch {
          // ignore storage errors
        }
      }
      try {
        const res = await fetch("/api/auto-sync-matches", { method: "POST" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (manual) addToast(data.error || "5h Auto-Sync check failed");
          return;
        }
        if (data?.stats && Object.keys(data.stats).length > 0) {
          setMatchStats((prev) => ({ ...prev, ...data.stats }));
          logActivity({
            type: "stats",
            actor: "Auto-Sync (5h)",
            title: `Auto-synced ${data.syncedCount} match box score${data.syncedCount === 1 ? "" : "s"}`,
            detail: "Triggered automatically 5 hours post scheduled match start",
          });
          addToast(
            `Auto-synced ${data.syncedCount} new 2027 match box score${
              data.syncedCount === 1 ? "" : "s"
            } (5h post-match)`
          );
        } else if (manual) {
          addToast(
            data?.message ||
              "Checked AFL schedule — no new matches past 5h post-start yet."
          );
        }
      } catch (err) {
        if (manual) addToast(err.message || "Could not run 5h Auto-Sync check");
      }
    },
    [addToast, logActivity]
  );

  // Silent throttled 5h post-match auto-sync check on app load
  useEffect(() => {
    if (loading) return undefined;
    const timer = window.setTimeout(() => {
      handleTriggerAutoSyncMatches(false);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [loading, handleTriggerAutoSyncMatches]);

  const currentProfile = currentSeat ? profiles[currentSeat] : null;
  const isAdmin = Boolean(
    currentSeat &&
      (CONFIG.ADMINS.includes(currentSeat) || currentProfile?.is_admin)
  );
  const isDark = Boolean(currentProfile?.dark_mode);

  const currentFavClub = currentSeat ? favClubMap[currentSeat] || "" : "";

  const handleChangeFavClub = useCallback(
    (code) => {
      if (!currentSeat) return;
      saveFavClubForSeat(currentSeat, code);
      setFavClubMap((prev) => ({ ...prev, [currentSeat]: code || "" }));
      addToast(
        code
          ? `${clubName(code)} accent enabled (Brownlow Gold preserved)`
          : "Reset to default app accent"
      );
    },
    [currentSeat, addToast]
  );

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-theme", isDark ? "dark" : "light");
    const clubHex = currentFavClub ? clubColor(currentFavClub) : "";
    // Preserve Brownlow Gold (--acc) always; tint --brand & --club-accent when a favourite club is selected
    root.style.setProperty(
      "--brand",
      clubHex ? clubHex : isDark ? theme.acc : theme.brand
    );
    root.style.setProperty("--acc", theme.acc);
    if (clubHex) {
      root.setAttribute("data-club-accent", currentFavClub);
    } else {
      root.removeAttribute("data-club-accent");
    }
    root.style.setProperty("--bg", isDark ? theme.bgD : theme.bgL);
    root.style.setProperty("--rad", `${theme.rad || 12}px`);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", isDark ? "#0f172a" : "#ffffff");
    }
  }, [isDark, theme, currentFavClub]);

  useEffect(() => {
    const onScroll = () => {
      setShowScrollTop(window.scrollY > 360);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleManualRefresh = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      await Promise.all([hydrate(), refreshPushMeta()]);
      addToast("Synced latest data");
    } finally {
      setSyncing(false);
    }
  }, [syncing, hydrate, refreshPushMeta, addToast]);

  // #20 Mobile Pull-to-Refresh gesture at top of viewport (ignores open modals/sheets)
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onTouchStart = (e) => {
      if (e.touches.length !== 1 || window.scrollY > 2) return;
      if (document.querySelector(".bd")) return;
      ptrTouchRef.current = {
        active: true,
        startY: e.touches[0].clientY,
        pull: 0,
      };
    };
    const onTouchMove = (e) => {
      if (!ptrTouchRef.current.active) return;
      if (window.scrollY > 2) {
        ptrTouchRef.current.active = false;
        setPtrPull(0);
        return;
      }
      const dy = e.touches[0].clientY - ptrTouchRef.current.startY;
      if (dy > 12) {
        const clamped = Math.min(92, Math.round((dy - 12) * 0.55));
        ptrTouchRef.current.pull = clamped;
        setPtrPull(clamped);
      } else {
        ptrTouchRef.current.pull = 0;
        setPtrPull(0);
      }
    };
    const onTouchEnd = () => {
      if (!ptrTouchRef.current.active) return;
      const pulled = ptrTouchRef.current.pull;
      ptrTouchRef.current = { active: false, startY: 0, pull: 0 };
      setPtrPull(0);
      if (pulled >= 56 && !syncing) {
        hapticTap(12);
        handleManualRefresh();
      }
    };
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [syncing, handleManualRefresh]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }
      if (e.key === "Escape") {
        setInspectPlayer(null);
        setInspectClub(null);
        setInspectMatchStats(null);
        setCompareState(null);
        setSearchOpen(false);
        setSettingsOpen(false);
        setActivityOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Round-complete confetti celebration + automatic push alerts (honors #19 Smart Push Prefs)
  const themePushPrefs = theme.pushPrefs;
  const checkAndSendVoteAlerts = useCallback(
    async (prevPred, nextPred, predictor, matchIds) => {
      const seatsOptedIn = (prefKey, excludeSeat = null) =>
        CONFIG.USERS.filter((u) => {
          if (excludeSeat && u === excludeSeat) return false;
          return getPushPrefs(u, themePushPrefs)?.[prefKey] !== false;
        });

      // 1. Round Complete check (confetti locally + push in cloud mode)
      if (CONFIG.USERS.includes(predictor)) {
        const touchedRounds = [
          ...new Set(
            matchIds
              .map((id) => FIXTURES.find((m) => m.id === id)?.r)
              .filter(Boolean)
          ),
        ];

        for (const r of touchedRounds) {
          const rGames = FIXTURES.filter((m) => m.r === r);
          const wasDone = rGames.every((m) => prevPred[predictor]?.[m.id]?.ok);
          const isNowDone = rGames.every((m) => nextPred[predictor]?.[m.id]?.ok);

          if (!wasDone && isNowDone) {
            fireConfetti();
            addToast(`Round ${r} complete! All ${rGames.length} games locked in.`);

            if (isCloudMode) {
              const completedMates = CONFIG.USERS.filter((u) =>
                rGames.every((m) => nextPred[u]?.[m.id]?.ok)
              ).length;

              if (completedMates === CONFIG.USERS.length) {
                const targets = seatsOptedIn("mateFinishedRound");
                if (targets.length > 0) {
                  pushService
                    .triggerPush({
                      title: `Round ${r} Complete! 🏆`,
                      body: `All ${CONFIG.USERS.length} mates have locked in Round ${r} tips — check the updated Consensus Rundown.`,
                      targetSeats: targets,
                      tag: `round-complete-${r}`,
                    })
                    .catch(() => {});
                }
              } else {
                const targets = seatsOptedIn("mateFinishedRound", predictor);
                if (targets.length > 0) {
                  pushService
                    .triggerPush({
                      title: `Round ${r} Update`,
                      body: `${predictor} just completed Round ${r} tips (${completedMates}/${CONFIG.USERS.length} mates done).`,
                      targetSeats: targets,
                      excludeSeat: predictor,
                      tag: `round-mate-${r}-${predictor}`,
                    })
                    .catch(() => {});
                }
              }
            }
          }
        }
      }

      if (!isCloudMode) return;

      // 2. New Brownlow Leader alert (Consensus #1 changes)
      const prevLeader = calcStandings(prevPred, "Consensus", 1, 24).list[0];
      const nextLeader = calcStandings(nextPred, "Consensus", 1, 24).list[0];

      if (prevLeader && nextLeader && prevLeader.p !== nextLeader.p) {
        const targets = seatsOptedIn("newLeader");
        if (targets.length > 0) {
          pushService
            .triggerPush({
              title: `New Brownlow Leader! 🥇`,
              body: `${nextLeader.p} (${formatVotes(nextLeader.tot, true)} votes) has overtaken ${prevLeader.p} at #1 on the Consensus leaderboard!`,
              targetSeats: targets,
              tag: `leader-${nextLeader.p}`,
            })
            .catch(() => {});
        }
      }
    },
    [isCloudMode, addToast, themePushPrefs]
  );

  const handleSelectTab = (tab) => {
    if (tab === "admin" && !isAdmin) return;
    if (tab === activeTab) {
      setSettingsOpen(false);
      if (tab === "insights") {
        setInsightsJump((prev) => ({
          section: "hub",
          subTab: "profiles",
          nonce: prev.nonce + 1,
        }));
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (tab === "insights") {
      setInsightsJump((prev) => ({
        section: "hub",
        subTab: "profiles",
        nonce: prev.nonce + 1,
      }));
    }
    setActiveTab(tab);
    setSettingsOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
    if (tab === "admin") refreshPushMeta();
  };

  const handleSelectSeat = (seat) => {
    dataService.setSavedSeat(seat);
    setCurrentSeat(seat);
    const nextAdmin =
      CONFIG.ADMINS.includes(seat) || Boolean(profiles[seat]?.is_admin);
    if (activeTab === "admin" && !nextAdmin) setActiveTab("fixtures");
    pushService.syncSeatIfSubscribed(seat).then(() => refreshPushMeta());
    addToast(`Tipping as ${seat}`);
  };

  const handleSaveVote = async (predictor, matchId, entry, toastMsg) => {
    const prevPred = predictions;
    const stampedEntry = { ...entry, updated_at: new Date().toISOString() };
    const nextPred = {
      ...prevPred,
      [predictor]: {
        ...(prevPred[predictor] || {}),
        [matchId]: stampedEntry,
      },
    };
    setPredictions(nextPred);
    try {
      await dataService.upsertPrediction(predictor, matchId, stampedEntry);
      if (toastMsg) addToast(toastMsg);
      if (stampedEntry.ok) {
        checkAndSendVoteAlerts(prevPred, nextPred, predictor, [matchId]);
      }
    } catch (err) {
      addToast(err.message || "Could not save vote");
      hydrate();
    }
  };

  const handleDeleteVote = async (predictor, matchId) => {
    const prevEntry = predictions[predictor]?.[matchId] || null;
    setPredictions((prev) => {
      const next = { ...prev, [predictor]: { ...(prev[predictor] || {}) } };
      delete next[predictor][matchId];
      return next;
    });
    try {
      await dataService.deletePrediction(predictor, matchId);
      if (prevEntry && (prevEntry.v3 || prevEntry.v2 || prevEntry.v1)) {
        addToast(`Cleared ${matchId} tips`, {
          actionLabel: "Undo",
          onAction: () =>
            handleSaveVote(
              predictor,
              matchId,
              prevEntry,
              `Restored ${matchId} tips`
            ),
        });
      }
    } catch (err) {
      addToast(err.message || "Could not clear vote");
      hydrate();
    }
  };

  const handleBulkConfirm = async (rows, round) => {
    const prevPred = predictions;
    const nextPred = { ...prevPred };
    rows.forEach((r) => {
      nextPred[r.predictor] = {
        ...(nextPred[r.predictor] || {}),
        [r.match_id]: {
          v3: r.v3,
          v2: r.v2,
          v1: r.v1,
          ok: true,
          note: r.note || prevPred[r.predictor]?.[r.match_id]?.note || "",
        },
      };
    });
    setPredictions(nextPred);
    try {
      await dataService.bulkUpsertPredictions(rows);
      addToast(
        `Confirmed ${rows.length} match${rows.length > 1 ? "es" : ""} in Round ${round}`
      );
      const predictor = rows[0]?.predictor;
      if (predictor) {
        checkAndSendVoteAlerts(
          prevPred,
          nextPred,
          predictor,
          rows.map((r) => r.match_id)
        );
      }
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

  const legacyArcadeScores = theme?.arcadeScores;

  useEffect(() => {
    if (activeTab !== "arcade") return undefined;
    let active = true;
    const load = () => {
      arcadeService.fetchScores(legacyArcadeScores).then((res) => {
        if (!active) return;
        setArcadeRows(res.rows || []);
      });
    };
    load();
    const unsub = arcadeService.subscribeScores(load);
    return () => {
      active = false;
      unsub();
    };
  }, [activeTab, legacyArcadeScores]);

  const crewArcadeSeat = currentSeat || CONFIG.USERS[0];
  const crewArcadePlayerId = `crew:${crewArcadeSeat}`;

  const refreshCrewCardsSummary = async () => {
    const res = await fetchCardsSummary(crewArcadePlayerId, crewArcadeSeat);
    if (res.disabled) {
      setCrewCardsEnabled(false);
      setCrewCardsSummary(null);
      return null;
    }
    if (res.enabled && res.summary) {
      setCrewCardsEnabled(true);
      setCrewCardsSummary(res.summary);
      return res.summary;
    }
    return null;
  };

  useEffect(() => {
    if (activeTab !== "arcade") return undefined;
    setCrewCardsEnabled(true);
    const cached = readCachedCardsSummary(crewArcadePlayerId);
    if (cached) {
      setCrewCardsSummary((prev) => prev || cached);
    }
    let active = true;
    fetchCardsSummary(crewArcadePlayerId, crewArcadeSeat).then((res) => {
      if (!active) return;
      if (res.disabled) {
        setCrewCardsEnabled(false);
        setCrewCardsSummary(null);
      } else if (res.enabled && res.summary) {
        setCrewCardsEnabled(true);
        setCrewCardsSummary(res.summary);
      }
    });
    return () => {
      active = false;
    };
  }, [activeTab, crewArcadePlayerId, crewArcadeSeat]);

  const handleSaveArcadeResult = async (playerProfile, gameId, dateKey, result) => {
    if (!playerProfile?.playerId) return;
    const optimisticRow = {
      player_id: playerProfile.playerId,
      nickname: playerProfile.nickname,
      club: playerProfile.club || "",
      is_crew: Boolean(playerProfile.isCrew),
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
      await arcadeService.saveScore(
        playerProfile,
        gameId,
        dateKey,
        result
      );
      if (result.won) fireConfetti();
      addToast(`Saved daily score (${result.summary} · ${result.score} pts)`);
    } catch (err) {
      addToast(err.message || "Saved locally (cloud sync pending)");
    }
  };

  const createSafetySnapshotIfNeeded = async (label, reason) => {
    const { total } = countVoteEntries(predictions);
    const offTotal = countOfficialEntries(officialVotes);
    if (total === 0 && offTotal === 0) return null;
    try {
      return await backupService.createSnapshot({
        label: `${label} (${total}v${offTotal ? `, ${offTotal} off` : ""})`,
        reason,
        createdBy: currentSeat || "System",
        predictions,
        officialVotes,
        ineligible,
        savedMultis,
        marketOdds,
        theme,
      });
    } catch {
      return null;
    }
  };

  const handleCreateManualSnapshot = async (customLabel = "") => {
    const { total } = countVoteEntries(predictions);
    const offTotal = countOfficialEntries(officialVotes);
    const stamp = new Date().toISOString().slice(0, 10);
    const label =
      String(customLabel || "").trim() ||
      `Manual Snapshot · ${stamp} (${total} votes)`;
    const res = await backupService.createSnapshot({
      label,
      reason: "manual",
      createdBy: currentSeat || "Admin",
      predictions,
      officialVotes,
      ineligible,
      savedMultis,
      marketOdds,
      theme,
    });
    addToast(
      res.cloudSynced
        ? `Cloud snapshot saved (${total} votes${offTotal ? `, ${offTotal} official` : ""})`
        : `Snapshot saved locally (${total} votes)`
    );
    return res;
  };

  const handleDownloadFullBackup = () => {
    const payload = buildFullBackupPayload({
      predictions,
      officialVotes,
      ineligible,
      savedMultis,
      marketOdds,
      theme,
    });
    downloadBackupJson(payload);
    addToast("Full season backup JSON downloaded");
  };

  const handleSeedDemo = async (maxRound = 5) => {
    const rounds = typeof maxRound === "number" ? maxRound : 5;
    try {
      await createSafetySnapshotIfNeeded(
        "Auto-backup before Sample Votes",
        "auto_before_overwrite"
      );
      const demo = await dataService.seedDemoVotes(rounds);
      setPredictions((prev) => {
        const merged = { ...prev };
        Object.keys(demo).forEach((k) => {
          merged[k] = { ...(merged[k] || {}), ...demo[k] };
        });
        return merged;
      });
      addToast(
        rounds >= 24
          ? "Loaded full-season sample votes (Rounds 1–24)"
          : `Loaded sample votes for Rounds 1–${rounds}`
      );
    } catch (err) {
      addToast(err.message || "Could not load sample votes");
    }
  };

  const handleLoadSimulatedSeason = async (simPred, simOfficial = null) => {
    try {
      const safety = await createSafetySnapshotIfNeeded(
        "Auto-backup before 2026 Sim Load",
        "auto_before_overwrite"
      );
      const rows = [];
      [...CONFIG.USERS, CONFIG.AFL].forEach((predictor) => {
        const map = simPred?.[predictor];
        if (!map) return;
        Object.entries(map).forEach(([match_id, e]) => {
          if (e) rows.push({ predictor, match_id, ...e });
        });
      });
      await dataService.clearAllPredictions();
      await dataService.bulkUpsertPredictions(rows);
      setPredictions(simPred);

      const safetyNote = safety ? " (previous votes backed up)" : "";
      if (simOfficial && Object.keys(simOfficial).length > 0) {
        await dataService.clearAllOfficialVotes();
        const { cloudSynced } =
          await dataService.bulkUpsertOfficialVotes(simOfficial);
        setOfficialVotes(simOfficial);
        if (isCloudMode && !cloudSynced) setPhase2CloudReady(false);
        addToast(
          `Loaded 2027 sim (${rows.length} votes) + ${
            Object.keys(simOfficial).length
          } official results${safetyNote}`
        );
      } else {
        addToast(
          `Loaded 2026-modeled 2027 season (${rows.length} entries)${safetyNote}`
        );
      }
    } catch (err) {
      addToast(err.message || "Could not load simulated 2027 season");
      hydrate();
    }
  };

  const handleSeedOfficialDemo = async (maxRound = 24) => {
    const rounds = typeof maxRound === "number" ? maxRound : 24;
    try {
      const { official, cloudSynced } =
        await dataService.seedDemoOfficialVotes(rounds);
      setOfficialVotes((prev) => ({ ...prev, ...official }));
      if (isCloudMode && !cloudSynced) setPhase2CloudReady(false);
      addToast(`Loaded sample official Brownlow count (Rounds 1–${rounds})`);
    } catch (err) {
      addToast(err.message || "Could not load sample official count");
    }
  };

  const handleClearOfficialVotes = async () => {
    try {
      const safety = await createSafetySnapshotIfNeeded(
        "Auto-backup before Clear Official",
        "auto_before_clear"
      );
      await dataService.clearAllOfficialVotes();
      setOfficialVotes({});
      addToast(
        safety
          ? "Official count cleared — safety snapshot saved in Backup Vault"
          : "Official Brownlow count cleared"
      );
    } catch (err) {
      addToast(err.message || "Could not clear official count");
    }
  };

  const handleImportBackup = async (parsed, { replaceAll = false } = {}) => {
    await createSafetySnapshotIfNeeded(
      replaceAll
        ? "Auto-backup before Snapshot Restore"
        : "Auto-backup before JSON Import",
      "auto_before_restore"
    );

    const rows = [];
    [...CONFIG.USERS, CONFIG.AFL].forEach((predictor) => {
      const map = parsed.pred?.[predictor];
      if (!map) return;
      Object.entries(map).forEach(([match_id, e]) => {
        if (e) rows.push({ predictor, match_id, ...e });
      });
    });

    if (replaceAll) {
      await dataService.clearAllPredictions();
    }
    if (rows.length) {
      await dataService.bulkUpsertPredictions(rows);
    }

    if (parsed.officialVotes && typeof parsed.officialVotes === "object") {
      if (replaceAll) {
        await dataService.clearAllOfficialVotes();
      }
      if (Object.keys(parsed.officialVotes).length > 0) {
        await dataService.bulkUpsertOfficialVotes(parsed.officialVotes);
      }
    }

    if (parsed.theme) {
      await dataService.saveTheme({ ...DEFAULT_THEME, ...parsed.theme });
    }

    await hydrate();
    addToast(
      replaceAll
        ? `Restored ${rows.length} match vote entries from snapshot`
        : `Merged ${rows.length} match entries from backup`
    );
  };

  const handleRestoreSnapshot = async (snapshot) => {
    if (!snapshot?.payload || typeof snapshot.payload.pred !== "object") {
      addToast("Invalid snapshot payload");
      return;
    }
    await handleImportBackup(snapshot.payload, { replaceAll: true });
  };

  const handleClearVotes = async () => {
    try {
      const safety = await createSafetySnapshotIfNeeded(
        "Auto-backup before Clear All Votes",
        "auto_before_clear"
      );
      await dataService.clearAllPredictions();
      setPredictions(createEmptyPredictions());
      addToast(
        safety
          ? "All votes cleared — safety snapshot saved in Admin Backup Vault!"
          : "All votes cleared"
      );
    } catch (err) {
      addToast(err.message || "Could not clear votes");
    }
  };

  const handleEnablePush = async () => {
    await pushService.subscribe(currentSeat);
    await refreshPushMeta();
    addToast(`Push alerts enabled for ${currentSeat}`);
  };

  const handleDisablePush = async () => {
    await pushService.unsubscribe();
    await refreshPushMeta();
    addToast("Push alerts disabled on this device");
  };

  const handleSendTestPush = async () => {
    const res = await pushService.triggerPush({
      title: "2027 AFL Brownlow Predictor",
      body: `Test alert for ${currentSeat} — push notifications are working!`,
      targetSeats: [currentSeat],
      tag: "brownlow-test",
    });
    if (res?.sent > 0) {
      addToast(`Test alert sent to ${res.sent} device${res.sent === 1 ? "" : "s"}`);
    } else if (res?.failed > 0 && res?.errors?.length) {
      addToast(`Push failed: ${res.errors[0]}`);
    } else {
      addToast("No subscribed devices found for your seat yet");
    }
  };

  const handleRunWeeklyReminder = async () => {
    try {
      const res = await pushService.triggerWeeklyReminderNow();
      if (res.allComplete) {
        addToast("All 24 rounds are already complete for all 4 mates!");
        return;
      }
      const reminded = res.reminded || [];
      const sentTotal = reminded.reduce((sum, r) => sum + (r.sent || 0), 0);
      const failedTotal = reminded.reduce((sum, r) => sum + (r.failed || 0), 0);
      const firstErr = reminded.find((r) => r.errors?.length)?.errors?.[0];

      if (sentTotal > 0) {
        const seats = reminded
          .filter((r) => (r.sent || 0) > 0)
          .map((r) => r.seat)
          .join(", ");
        addToast(
          `Sent Round ${res.activeRound} reminder to ${sentTotal} device${sentTotal === 1 ? "" : "s"} (${seats})`
        );
      } else if (failedTotal > 0 && firstErr) {
        addToast(`Reminder delivery failed: ${firstErr}`);
      } else {
        const pendingSeats = reminded.map((r) => r.seat).join(", ");
        addToast(
          pendingSeats
            ? `Round ${res.activeRound}: no subscribed devices for pending mates (${pendingSeats})`
            : `Checked Round ${res.activeRound} — no pending subscribed devices`
        );
      }
    } catch (err) {
      addToast(err.message || "Could not send weekly reminder");
    }
  };

  const handleSendCustomPush = async ({ title, body, targetSeats }) => {
    try {
      const res = await pushService.triggerPush({
        title,
        body,
        targetSeats,
        tag: `admin-push-${Date.now()}`,
      });
      if (res?.sent > 0) {
        addToast(
          `Push sent to ${res.sent} device${res.sent === 1 ? "" : "s"}`
        );
      } else if (res?.failed > 0 && res?.errors?.length) {
        addToast(`Push failed: ${res.errors[0]}`);
      } else {
        addToast("No subscribed devices found for selected recipients");
      }
    } catch (err) {
      addToast(err.message || "Could not send push notification");
    }
  };

  const handleBulkImportVotes = async ({ target, rows }) => {
    if (!rows?.length) return;
    try {
      if (target === "official") {
        await Promise.all(
          rows.map((r) =>
            dataService.upsertOfficialVote(r.match_id, {
              v3: r.v3,
              v2: r.v2,
              v1: r.v1,
              ok: true,
            })
          )
        );
        setOfficialVotes((prev) => {
          const next = { ...prev };
          rows.forEach((r) => {
            next[r.match_id] = { v3: r.v3, v2: r.v2, v1: r.v1, ok: true };
          });
          return next;
        });
        addToast(
          `Locked ${rows.length} Official Brownlow match${rows.length === 1 ? "" : "es"}`
        );
        return;
      }

      const payload = rows.map((r) => ({
        predictor: target,
        match_id: r.match_id,
        v3: r.v3,
        v2: r.v2,
        v1: r.v1,
        ok: true,
      }));
      await dataService.bulkUpsertPredictions(payload);
      setPredictions((prev) => {
        const next = { ...prev, [target]: { ...(prev[target] || {}) } };
        rows.forEach((r) => {
          next[target][r.match_id] = { v3: r.v3, v2: r.v2, v1: r.v1, ok: true };
        });
        return next;
      });
      addToast(
        `Imported ${rows.length} ${
          target === CONFIG.AFL ? "AFL.com.au" : target
        } match${rows.length === 1 ? "" : "es"}`
      );
    } catch (err) {
      addToast(err.message || "Could not import votes");
    }
  };

  const handleSaveMulti = async (multi) => {
    try {
      const { record, cloudSynced } = await dataService.upsertMulti(multi);
      setSavedMultis((prev) => {
        const idx = prev.findIndex((m) => m.id === record.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = record;
          return copy;
        }
        return [record, ...prev];
      });
      if (isCloudMode && !cloudSynced) setPhase2CloudReady(false);
      addToast(`Saved multi "${record.name}"`);
    } catch (err) {
      addToast(err.message || "Could not save multi");
    }
  };

  const handleDeleteMulti = async (multiId) => {
    const prevMulti = savedMultis.find((m) => m.id === multiId) || null;
    setSavedMultis((prev) => prev.filter((m) => m.id !== multiId));
    try {
      await dataService.deleteMulti(multiId);
      addToast(
        prevMulti ? `Deleted "${prevMulti.name}"` : "Deleted saved multi",
        prevMulti
          ? {
              actionLabel: "Undo",
              onAction: () => handleSaveMulti(prevMulti),
            }
          : null
      );
    } catch (err) {
      addToast(err.message || "Could not delete multi");
      hydrate();
    }
  };

  const handleToggleIneligible = async (
    player,
    makeIneligible,
    reason = "Suspended"
  ) => {
    const flaggedBy = currentSeat || CONFIG.USERS[0];
    setIneligible((prev) => {
      const next = { ...prev };
      if (makeIneligible) {
        next[player] = {
          player,
          reason,
          flagged_by: flaggedBy,
          updated_at: new Date().toISOString(),
        };
      } else {
        delete next[player];
      }
      return next;
    });
    try {
      const res = await dataService.setPlayerIneligible(
        player,
        makeIneligible,
        reason,
        flaggedBy
      );
      if (isCloudMode && !res.cloudSynced) setPhase2CloudReady(false);
      addToast(
        makeIneligible
          ? `${player} flagged as ineligible`
          : `${player} restored as eligible`
      );
    } catch (err) {
      addToast(err.message || "Could not update player eligibility");
      hydrate();
    }
  };

  const handleSaveOfficialVote = async (matchId, entry, toastMsg) => {
    setOfficialVotes((prev) => ({
      ...prev,
      [matchId]: entry,
    }));
    try {
      const res = await dataService.upsertOfficialVote(matchId, entry);
      if (isCloudMode && !res.cloudSynced) setPhase2CloudReady(false);
      if (toastMsg) addToast(toastMsg);
    } catch (err) {
      addToast(err.message || "Could not save official votes");
      hydrate();
    }
  };

  const handleDeleteOfficialVote = async (matchId) => {
    const prevEntry = officialVotes[matchId] || null;
    setOfficialVotes((prev) => {
      const copy = { ...prev };
      delete copy[matchId];
      return copy;
    });
    try {
      await dataService.deleteOfficialVote(matchId);
      if (prevEntry && (prevEntry.v3 || prevEntry.v2 || prevEntry.v1)) {
        addToast(`Cleared official ${matchId} votes`, {
          actionLabel: "Undo",
          onAction: () =>
            handleSaveOfficialVote(
              matchId,
              prevEntry,
              `Restored official ${matchId} votes`
            ),
        });
      }
    } catch (err) {
      addToast(err.message || "Could not clear official votes");
      hydrate();
    }
  };

  const handleSaveMarketOdds = async (priceKey, odds) => {
    const updatedBy = currentSeat || CONFIG.USERS[0];
    const optimistic = {
      price_key: priceKey,
      odds: Math.round(Number(odds) * 100) / 100,
      updated_by: updatedBy,
      updated_at: new Date().toISOString(),
    };
    setMarketOdds((prev) => ({ ...prev, [priceKey]: optimistic }));
    try {
      const { record, cloudSynced } = await dataService.upsertMarketOdds(
        priceKey,
        odds,
        updatedBy
      );
      setMarketOdds((prev) => ({ ...prev, [priceKey]: record }));
      if (isCloudMode && !cloudSynced) setPhase2CloudReady(false);
    } catch (err) {
      addToast(err.message || "Could not save Sportsbet odds");
      hydrate();
    }
  };

  const handleDeleteMarketOdds = async (priceKey) => {
    setMarketOdds((prev) => {
      const copy = { ...prev };
      delete copy[priceKey];
      return copy;
    });
    try {
      await dataService.deleteMarketOdds(priceKey);
    } catch (err) {
      addToast(err.message || "Could not clear Sportsbet odds");
      hydrate();
    }
  };

  const handleAddH2HLeg = (legObj) => {
    const legKey = (l) =>
      `${l?.type || ""}:${l?.player || ""}:${l?.playerB || ""}:${l?.club || ""}:${l?.line ?? ""}`;
    const sig = legKey(legObj);
    const label =
      legObj?.player && legObj?.playerB
        ? `${legObj.player} vs ${legObj.playerB}`
        : legObj?.player || "H2H Leg";
    let added = false;
    setSlipLegs((prev) => {
      if (prev.some((l) => legKey(l) === sig)) return prev;
      added = true;
      return [...prev, legObj];
    });
    setInsightsJump((prev) => ({
      section: "bets",
      subTab: "profiles",
      nonce: prev.nonce + 1,
    }));
    setActiveTab("insights");
    addToast(
      added
        ? `Added H2H leg to Multi Slip: ${label}`
        : `Opened Bet Builder (${label} already in slip)`
    );
  };

  const handleOpenSettings = () => {
    refreshPushMeta();
    setSettingsOpen(true);
  };

  // #7 Injury / Missed Games Impact Tracker (cloud-synced via theme.injuries)
  const handleSetInjury = async (playerName, infoOrNull) => {
    if (!playerName) return;
    const nextInjuries = { ...(theme?.injuries || {}) };
    if (!infoOrNull) {
      delete nextInjuries[playerName];
      await handleUpdateTheme(
        { ...theme, injuries: nextInjuries },
        `Cleared injury tag for ${playerName}`
      );
      logActivity({
        type: "injury",
        actor: currentSeat || "Crew",
        title: `Cleared injury tag for ${playerName}`,
        target: { kind: "player", player: playerName },
      });
    } else {
      nextInjuries[playerName] = {
        gamesOut: Math.max(1, Number(infoOrNull.gamesOut) || 1),
        note: String(infoOrNull.note || "").slice(0, 80),
        updated_by: currentSeat || "Crew",
        updated_at: new Date().toISOString(),
      };
      await handleUpdateTheme(
        { ...theme, injuries: nextInjuries },
        `Tagged ${playerName} injured (Out ${nextInjuries[playerName].gamesOut}g)`
      );
      logActivity({
        type: "injury",
        actor: currentSeat || "Crew",
        title: `${playerName} tagged Injured (Out ${nextInjuries[playerName].gamesOut}g)`,
        detail: nextInjuries[playerName].note,
        target: { kind: "player", player: playerName },
      });
    }
  };

  // #19 Smart Push Notification Preferences (saved locally + synced to theme.pushPrefs)
  const handleUpdatePushPrefs = async (seat, nextPrefs) => {
    if (!seat) return;
    const merged = {
      ...(theme?.pushPrefs || {}),
      [seat]: nextPrefs,
    };
    setTheme((prev) => ({ ...prev, pushPrefs: merged }));
    try {
      await dataService.saveTheme({ ...theme, pushPrefs: merged });
    } catch {
      // Non-fatal; localStorage copy already persisted
    }
  };

  const handleJumpToRound = (roundNum) => {
    setFixturesClubJump((prev) => ({
      club: "ALL",
      round: Number(roundNum) || 1,
      matchId: null,
      nonce: prev.nonce + 1,
    }));
    handleSelectTab("fixtures");
  };

  const handleJumpToMatch = (match) => {
    if (!match) return;
    setFixturesClubJump((prev) => ({
      club: "ALL",
      round: Number(match.r) || 1,
      matchId: match.id,
      nonce: prev.nonce + 1,
    }));
    handleSelectTab("fixtures");
  };

  const handleSelectInsightsSection = (section = "hub", subTab = "profiles") => {
    setInsightsJump((prev) => ({
      section,
      subTab,
      nonce: prev.nonce + 1,
    }));
    setActiveTab("insights");
    setSettingsOpen(false);
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  const requiredPin = String(theme?.crewPin || DEFAULT_CREW_PIN);
  const pinEnabled = theme?.crewPinEnabled !== false;
  const needsCrewPin = !loading && pinEnabled && verifiedPin !== requiredPin;

  if (needsCrewPin) {
    return (
      <div className="app-shell">
        <CrewPinModal
          expectedPin={requiredPin}
          onUnlock={(entered) => {
            saveVerifiedCrewPin(entered);
            setVerifiedPin(entered);
            addToast("Brownlow Crew unlocked");
          }}
        />
      </div>
    );
  }

  return (
    <div className="app-shell">
      {(ptrPull > 8 || syncing) && (
        <div
          className={`ptr-banner ${ptrPull >= 56 || syncing ? "is-ready" : ""}`}
          style={
            ptrPull > 8
              ? { height: Math.max(32, Math.min(54, ptrPull)), opacity: Math.min(1, ptrPull / 40) }
              : undefined
          }
          aria-live="polite"
        >
          <span>
            {syncing
              ? "↻ Syncing latest crew tips & stats..."
              : ptrPull >= 56
              ? "↑ Release to refresh"
              : "↓ Pull down to refresh"}
          </span>
        </div>
      )}
      <Header
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onSelectInsightsSection={handleSelectInsightsSection}
        isAdmin={isAdmin}
        currentSeat={currentSeat}
        onOpenSettings={handleOpenSettings}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenActivity={handleOpenActivity}
        unreadActivityCount={unreadActivityCount}
        onRefreshSync={handleManualRefresh}
        syncing={syncing}
        isCloudMode={isCloudMode}
        realtimeStatus={realtimeStatus}
        theme={theme}
      />

      <main className="app-main">
        {!isCloudMode && currentSeat && (
          <div className="notice-banner">
            <span>
              Running in Local Preview Mode — add your Supabase URL &amp; Key in
              Vercel Environment Variables (or <code>.env</code>) for live
              multi-device sync.
            </span>
          </div>
        )}

        {loading ? (
          <div className="skel-wrap" aria-label="Loading 2027 AFL Brownlow Predictor">
            <div className="skel-bar" />
            <div className="kpi-grid">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="card skel-kpi">
                  <div className="skel-line skel-sm" />
                  <div className="skel-line skel-lg" />
                  <div className="skel-line skel-md" />
                </div>
              ))}
            </div>
            <div className="grid">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="card skel-card">
                  <div className="skel-line skel-md" />
                  <div className="skel-line skel-full" />
                  <div className="skel-line skel-full" />
                  <div className="skel-line skel-full" />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <ErrorBoundary key={`eb-${activeTab}`}>
            <Suspense
              fallback={
                <div className="skel-wrap" aria-label="Loading view">
                  <div className="skel-bar" />
                  <div className="grid">
                    {[1, 2].map((n) => (
                      <div key={n} className="card skel-card">
                        <div className="skel-line skel-md" />
                        <div className="skel-line skel-full" />
                        <div className="skel-line skel-full" />
                      </div>
                    ))}
                  </div>
                </div>
              }
            >
              <div key={activeTab} className="tab-transition">
                {activeTab === "fixtures" && (
                  <FixturesTab
                    key={`${currentSeat || "none"}-${fixturesClubJump.nonce}`}
                    currentSeat={currentSeat}
                    predictions={predictions}
                    ineligible={ineligible}
                    injuries={injuries}
                    watchlist={watchlist}
                    blindTipping={Boolean(theme?.blindTipping)}
                    matchStats={matchStats}
                    syncingMatchStats={syncingMatchStats}
                    syncingAflPredictor={syncingAflPredictor}
                    initialClubFilter={fixturesClubJump.club}
                    initialRound={fixturesClubJump.round}
                    initialMatchId={fixturesClubJump.matchId}
                    onSaveVote={handleSaveVote}
                    onDeleteVote={handleDeleteVote}
                    onBulkConfirm={handleBulkConfirm}
                    onSyncMatchStats={handleSyncMatchStats}
                    onSyncAflPredictor={(r) => handleSyncAflPredictor(r, "2027")}
                    onOpenMatchStats={handleOpenMatchStats}
                    onEnsureMatchStat={handleEnsureMatchStat}
                    onOpenPlayer={handleOpenPlayer}
                    onOpenClub={handleOpenClub}
                    onGoRundown={() => handleSelectTab("rundown")}
                  />
                )}

                {activeTab === "rundown" && (
                  <RundownTab
                    predictions={predictions}
                    matchStats={matchStats}
                    ineligible={ineligible}
                    injuries={injuries}
                    watchlist={watchlist}
                    onGoFixtures={() => handleSelectTab("fixtures")}
                    onSeedDemo={handleSeedDemo}
                    onOpenPlayer={handleOpenPlayer}
                    onOpenClub={handleOpenClub}
                    onOpenCompare={(p) => setCompareState({ playerA: p || "" })}
                    onOpenMatchStats={(m) => handleOpenMatchStats(m, currentSeat)}
                    onJumpToMatch={handleJumpToMatch}
                    onToast={addToast}
                  />
                )}

                {activeTab === "leaderboard" && (
                  <LeaderboardTab
                    key={`board-${boardClubJump.nonce}`}
                    predictions={predictions}
                    ineligible={ineligible}
                    watchlist={watchlist}
                    onToggleWatchlist={handleToggleWatchlist}
                    initialClubFilter={boardClubJump.club}
                    onGoFixtures={() => handleSelectTab("fixtures")}
                    onSeedDemo={handleSeedDemo}
                    onOpenPlayer={handleOpenPlayer}
                    onOpenCompare={(p) => setCompareState({ playerA: p || "" })}
                    onToast={addToast}
                  />
                )}

                {activeTab === "insights" && (
                  <InsightsCentreTab
                    key={`ic-${insightsJump.nonce}`}
                    initialSection={insightsJump.section}
                    initialSubTab={insightsJump.subTab}
                    currentSeat={currentSeat}
                    predictions={predictions}
                    officialVotes={officialVotes}
                    matchStats={matchStats}
                    syncingMatchStats={syncingMatchStats}
                    loadingAllMatchStats={loadingAllMatchStats}
                    watchlist={watchlist}
                    savedMultis={savedMultis}
                    ineligible={ineligible}
                    injuries={injuries}
                    marketOdds={marketOdds}
                    slipLegs={slipLegs}
                    onChangeSlipLegs={setSlipLegs}
                    isAdmin={isAdmin}
                    isCloudMode={isCloudMode}
                    phase2CloudReady={phase2CloudReady}
                    onSaveMulti={handleSaveMulti}
                    onDeleteMulti={handleDeleteMulti}
                    onSaveMarketOdds={handleSaveMarketOdds}
                    onDeleteMarketOdds={handleDeleteMarketOdds}
                    onSaveOfficialVote={handleSaveOfficialVote}
                    onDeleteOfficialVote={handleDeleteOfficialVote}
                    onEnsureAllMatchStats={handleEnsureAllMatchStats}
                    onSyncMatchStats={handleSyncMatchStats}
                    onOpenMatchStats={(m) => handleOpenMatchStats(m, currentSeat)}
                    onGoFixtures={() => handleSelectTab("fixtures")}
                    onSeedDemo={handleSeedDemo}
                    onLoadSimulatedSeason={handleLoadSimulatedSeason}
                    onOpenPlayer={handleOpenPlayer}
                    onOpenClub={handleOpenClub}
                    onOpenCompare={(p) => setCompareState({ playerA: p || "" })}
                    onToast={addToast}
                  />
                )}

                {activeTab === "arcade" &&
                  (crewCardsEnabled && crewCollectionOpen ? (
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          marginBottom: 10,
                        }}
                      >
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setCrewCollectionOpen(false)}
                        >
                          ← Back to Daily Games
                        </button>
                      </div>
                      <Suspense
                        fallback={
                          <div
                            className="sub"
                            style={{ textAlign: "center", padding: "48px 0" }}
                          >
                            Loading My Collection...
                          </div>
                        }
                      >
                        <ClubBinderModal
                          playerId={crewArcadePlayerId}
                          summary={crewCardsSummary}
                          defaultClub={currentFavClub || ""}
                          controlledTab={crewCollectionTab}
                          onTabChange={(nextTab) => {
                            setCrewCollectionTab(nextTab);
                            refreshCrewCardsSummary().catch(() => {});
                          }}
                          fullPage
                          onBackToArcade={() => setCrewCollectionOpen(false)}
                          onSummaryChanged={refreshCrewCardsSummary}
                          onOpenPacks={() => setCrewCollectionTab("packs")}
                          onToast={addToast}
                          onClose={() => setCrewCollectionOpen(false)}
                        />
                      </Suspense>
                    </div>
                  ) : (
                    <DailyArcadeTab
                      playerProfile={getCrewArcadeProfile(
                        crewArcadeSeat,
                        currentFavClub
                      )}
                      arcadeRows={arcadeRows}
                      isPublicMode={false}
                      cardsEnabled={crewCardsEnabled}
                      cardsSummary={crewCardsSummary}
                      onOpenCardsBinder={() => {
                        setCrewCollectionTab("home");
                        setCrewCollectionOpen(true);
                        refreshCrewCardsSummary().catch(() => {});
                      }}
                      onOpenPacks={() => {
                        setCrewCollectionTab("packs");
                        setCrewCollectionOpen(true);
                        refreshCrewCardsSummary().catch(() => {});
                      }}
                      onCardsSummaryChanged={refreshCrewCardsSummary}
                      onSaveArcadeResult={handleSaveArcadeResult}
                      onOpenPlayer={handleOpenPlayer}
                      onOpenSync={() => setArcadeSyncOpen(true)}
                      onToast={addToast}
                    />
                  ))}

                {activeTab === "arcade" &&
                  crewCardsEnabled &&
                  !crewLoyaltyDismissed &&
                  crewCardsSummary?.eligibleForLoyalty &&
                  crewCardsSummary?.loyaltyGrantVersion !== "cards_v1" && (
                    <Suspense fallback={null}>
                      <FoundingCollectorModal
                        playerId={crewArcadePlayerId}
                        history={{
                          ...(crewCardsSummary?.seedPreLaunchHistory ||
                            crewCardsSummary?.derivedPreLaunchHistory ||
                            {}),
                          favouriteClub: currentFavClub || "",
                        }}
                        onClaimed={async () => {
                          setCrewLoyaltyDismissed(true);
                          await refreshCrewCardsSummary();
                          setCrewCollectionTab("packs");
                          setCrewCollectionOpen(true);
                        }}
                        onClose={() => setCrewLoyaltyDismissed(true)}
                      />
                    </Suspense>
                  )}

                {arcadeSyncOpen && (
                  <div
                    className="bd bd-mob-sheet"
                    style={{ zIndex: 1300 }}
                    onClick={(e) => {
                      if (e.target === e.currentTarget) setArcadeSyncOpen(false);
                    }}
                  >
                    <div
                      className="mod mod-mob-sheet"
                      role="dialog"
                      aria-modal="true"
                      aria-label="Sync Account to Footy Daily Arcade"
                      style={{ maxWidth: 480, width: "100%" }}
                    >
                      <div className="mod-head">
                        <div>
                          <div className="arc-kicker">FOOTY DAILY ARCADE</div>
                          <h2 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 900 }}>
                            🔄 Sync to Footy Daily Arcade
                          </h2>
                          <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
                            Carry your{" "}
                            <strong>{currentSeat || CONFIG.USERS[0]}</strong>{" "}
                            progress &amp; My Collection across devices
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setArcadeSyncOpen(false)}
                          aria-label="Close"
                        >
                          &times;
                        </button>
                      </div>
                      <Suspense
                        fallback={
                          <div className="sub" style={{ padding: "18px 0" }}>
                            Loading sync tools…
                          </div>
                        }
                      >
                        <ArcadeSyncPanel
                          profile={getCrewArcadeProfile(
                            currentSeat || CONFIG.USERS[0],
                            currentFavClub
                          )}
                          defaultMode="setup"
                          onToast={addToast}
                        />
                      </Suspense>
                    </div>
                  </div>
                )}

                {activeTab === "admin" && isAdmin && (
                  <AdminTab
                    isAdmin={isAdmin}
                    theme={theme}
                    profiles={profiles}
                    predictions={predictions}
                    subCounts={subCounts}
                    ineligible={ineligible}
                    injuries={injuries}
                    officialVotesCount={
                      Object.values(officialVotes).filter((e) => e?.ok).length
                    }
                    syncingAflPredictor={syncingAflPredictor}
                    isCloudMode={isCloudMode}
                    onUpdateTheme={handleUpdateTheme}
                    onToggleAdmin={handleToggleAdmin}
                    onToggleIneligible={handleToggleIneligible}
                    onSetInjury={handleSetInjury}
                    onSyncAflPredictor={handleSyncAflPredictor}
                    onTriggerAutoSyncMatches={handleTriggerAutoSyncMatches}
                    onImportBackup={handleImportBackup}
                    onCreateSnapshot={handleCreateManualSnapshot}
                    onRestoreSnapshot={handleRestoreSnapshot}
                    onDownloadFullBackup={handleDownloadFullBackup}
                    onBulkImportVotes={handleBulkImportVotes}
                    onSeedDemo={handleSeedDemo}
                    onSeedOfficialDemo={handleSeedOfficialDemo}
                    onClearVotes={handleClearVotes}
                    onClearOfficialVotes={handleClearOfficialVotes}
                    onRunWeeklyReminder={handleRunWeeklyReminder}
                    onSendCustomPush={handleSendCustomPush}
                    onToast={addToast}
                  />
                )}
              </div>
            </Suspense>
          </ErrorBoundary>
        )}
      </main>

      <MobileNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        isAdmin={isAdmin}
        currentSeat={currentSeat}
        settingsOpen={settingsOpen}
        onOpenSettings={handleOpenSettings}
      />

      {!loading && !currentSeat && (
        <SeatPickerModal
          isCloudMode={isCloudMode}
          onSelectSeat={handleSelectSeat}
        />
      )}

      <ErrorBoundary>
        <Suspense fallback={null}>
          {settingsOpen && currentSeat && (
            <SettingsModal
              currentSeat={currentSeat}
              profile={currentProfile}
              isAdmin={isAdmin}
              isCloudMode={isCloudMode}
              pushStatus={pushStatus}
              theme={theme}
              favClub={currentFavClub}
              onChangeFavClub={handleChangeFavClub}
              onSwitchSeat={handleSelectSeat}
              onToggleDark={handleToggleDark}
              onUpdateTheme={handleUpdateTheme}
              onUpdatePushPrefs={handleUpdatePushPrefs}
              onEnablePush={handleEnablePush}
              onDisablePush={handleDisablePush}
              onSendTestPush={handleSendTestPush}
              onDownloadFullBackup={handleDownloadFullBackup}
              onOpenAdmin={() => handleSelectTab("admin")}
              onOpenTour={() => setTourOpen(true)}
              onClose={() => setSettingsOpen(false)}
            />
          )}

          {tourOpen && (
            <CrewTourModal
              currentSeat={currentSeat}
              onJumpTab={handleSelectTab}
              onClose={() => setTourOpen(false)}
            />
          )}

          {activityOpen && (
            <ActivityDrawer
              items={activityItems}
              onOpenPlayer={handleOpenPlayer}
              onJumpRound={handleJumpToRound}
              onClose={() => setActivityOpen(false)}
            />
          )}

          {inspectClub && (
            <ClubModal
              clubCode={inspectClub}
              predictions={predictions}
              matchStats={matchStats}
              injuries={injuries}
              ineligible={ineligible}
              onEnsureAllMatchStats={handleEnsureAllMatchStats}
              onOpenMatchStats={(m) => handleOpenMatchStats(m, currentSeat)}
              onOpenPlayer={(p) => {
                setInspectClub(null);
                setInspectPlayer(p);
              }}
              onSelectClub={handleOpenClub}
              onJumpFixtures={(club) => {
                setFixturesClubJump((prev) => ({
                  club,
                  round: null,
                  matchId: null,
                  nonce: prev.nonce + 1,
                }));
                handleSelectTab("fixtures");
              }}
              onClose={() => setInspectClub(null)}
            />
          )}

          {inspectMatchStats && (
            <MatchStatsModal
              key={`${inspectMatchStats.match.id}-${inspectMatchStats.seat || ""}`}
              match={inspectMatchStats.match}
              matchStat={matchStats?.[inspectMatchStats.match.id] || null}
              currentSeat={inspectMatchStats.seat || currentSeat}
              currentVoteEntry={
                predictions?.[inspectMatchStats.seat || currentSeat]?.[
                  inspectMatchStats.match.id
                ] || null
              }
              ineligible={ineligible}
              injuries={injuries}
              syncing={syncingMatchStats}
              loadingDetail={loadingMatchDetail}
              onSyncMatch={(m, mode = "2027") =>
                handleSyncMatchStats([m], mode, `${m.h} vs ${m.a}`)
              }
              onSaveVote={handleSaveVote}
              onOpenPlayer={handleOpenPlayer}
              onClose={() => setInspectMatchStats(null)}
            />
          )}

          {inspectPlayer && (
            <PlayerModal
              playerName={inspectPlayer}
              predictions={predictions}
              matchStats={matchStats}
              ineligible={ineligible}
              injuries={injuries}
              isWatchlisted={watchlist.includes(inspectPlayer)}
              onEnsureAllMatchStats={handleEnsureAllMatchStats}
              onOpenMatchStats={(m) => handleOpenMatchStats(m, currentSeat)}
              onToggleWatchlist={handleToggleWatchlist}
              onToggleIneligible={handleToggleIneligible}
              onSetInjury={handleSetInjury}
              onOpenClub={handleOpenClub}
              onComparePlayer={(p) => {
                setInspectPlayer(null);
                setCompareState({ playerA: p });
              }}
              onClose={() => setInspectPlayer(null)}
            />
          )}

          {compareState && (
            <CompareModal
              initialPlayerA={compareState.playerA}
              predictions={predictions}
              matchStats={matchStats}
              ineligible={ineligible}
              onAddH2HLeg={handleAddH2HLeg}
              onClose={() => setCompareState(null)}
            />
          )}

          {searchOpen && (
            <SpotlightModal
              predictions={predictions}
              ineligible={ineligible}
              matchStats={matchStats}
              onOpenPlayer={handleOpenPlayer}
              onOpenClub={handleOpenClub}
              onComparePlayer={(p) => setCompareState({ playerA: p })}
              onJumpRound={handleJumpToRound}
              onOpenMatchStats={(match) =>
                handleOpenMatchStats(match, currentSeat)
              }
              onJumpClubFixtures={(club) => {
                setFixturesClubJump((prev) => ({
                  club,
                  round: null,
                  nonce: prev.nonce + 1,
                }));
                handleSelectTab("fixtures");
              }}
              onJumpClubBoard={(club) => {
                setBoardClubJump((prev) => ({ club, nonce: prev.nonce + 1 }));
                handleSelectTab("leaderboard");
              }}
              onClose={() => setSearchOpen(false)}
            />
          )}
        </Suspense>
      </ErrorBoundary>

      {showScrollTop && (
        <button
          type="button"
          className="fab-top"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label="Scroll back to top"
          title="Back to top"
        >
          &#8593; Top
        </button>
      )}

      <div className="toast-wrap" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast ${t.onAction ? "toast-with-action" : ""}`}
          >
            <span>{t.msg}</span>
            {t.onAction && (
              <button
                type="button"
                className="toast-action-btn"
                onClick={() => {
                  t.onAction();
                  dismissToast(t.id);
                }}
              >
                {t.actionLabel || "Undo"}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
