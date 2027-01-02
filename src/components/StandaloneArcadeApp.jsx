import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CONFIG, DEFAULT_THEME, clubColor, clubName } from "../data/config";
import {
  ARCADE_CATEGORIES,
  ARCADE_GAMES,
  consumeFreeKick,
  getMelbourneDateKey,
  readFreeKickState,
} from "../lib/arcadeEngine";
import {
  arcadeService,
  isDedicatedArcadeHost,
  mergeArcadeRows,
  readCachedArcadeRows,
  readPublicArcadeProfile,
  readVaultAccess,
  savePublicArcadeProfile,
  saveVaultAccess,
} from "../lib/arcadeService";
import { fireConfetti } from "../lib/confetti";
import { hapticTap } from "../lib/haptics";
import {
  isOffensiveUsername,
  validateUsername,
} from "../lib/usernameModeration";
import { ClubBadge } from "./ClubBadge";
import { DailyArcadeTab } from "./DailyArcadeTab";
import { ErrorBoundary } from "./ErrorBoundary";
import { ArcadeMobileDrawer } from "./arcade/ArcadeMobileDrawer";
import { FootyDailyLogo } from "./arcade/ArcadeArenaTheme";
import { DailyProgressRing } from "./arcade/ArcadeDailyWidgets";
import { ArcadeNavBar } from "./arcade/ArcadeNavBar";
import { ArcadeStreakChip } from "./arcade/ArcadeStreakChip";
import { ArcadeFreeKickChip } from "./arcade/ArcadeFreeKickChip";
import { ArcadeChallengeBanner } from "./arcade/ArcadeChallengeBanner";
import { ArcadeSyncPanel } from "./arcade/ArcadeSyncPanel";
import {
  linkAccountAndMerge,
  readLocalSyncMeta,
  readSyncTokenFromUrl,
  syncCloudAccount,
} from "../lib/arcadeAccountSync";
import { calcPlayerProgression } from "../lib/arcadeProgression";
import { calcStreak } from "../lib/arcadeStreak";
import { readChallengeFromUrl } from "../lib/arcadeShare";
import { FESTIVE_GREETING, isFestivePeriod } from "../lib/festiveTheme";
import {
  fetchCardsSummary,
  getClubSwatch,
  getCollectionFlair,
  readCachedCardsSummary,
  setCardsRequestNickname,
} from "../lib/cardsService";
import { PackQueuePill } from "./cards/PackQueuePill";

const ArcadeFeedbackModal = lazy(() =>
  import("./arcade/ArcadeFeedbackModal").then((m) => ({
    default: m.ArcadeFeedbackModal,
  }))
);
const ArcadeAdminInboxModal = lazy(() =>
  import("./arcade/ArcadeAdminInboxModal").then((m) => ({
    default: m.ArcadeAdminInboxModal,
  }))
);
const FoundingCollectorModal = lazy(() =>
  import("./cards/FoundingCollectorModal").then((m) => ({
    default: m.FoundingCollectorModal,
  }))
);
const ClubBinderModal = lazy(() =>
  import("./cards/ClubBinderModal").then((m) => ({
    default: m.ClubBinderModal,
  }))
);

function parseCollectionRoute(pathname) {
  const clean = String(pathname || "")
    .replace(/\/+$/, "")
    .toLowerCase();
  const match = clean.match(
    /^\/(?:my-collection|cards)(?:\/(home|binder|squad|packs|shop|milestones))?$/
  );
  if (!match) return { active: false, tab: "home" };
  return { active: true, tab: match[1] || "home" };
}

function collectionPathForTab(tab) {
  if (tab === "binder") return "/my-collection/binder";
  if (tab === "squad") return "/my-collection/squad";
  if (tab === "packs") return "/my-collection/packs";
  if (tab === "shop") return "/my-collection/shop";
  if (tab === "milestones") return "/my-collection/milestones";
  return "/my-collection";
}

function PublicProfileModal({
  initialProfile,
  initialModalTab = "profile",
  onSave,
  onLinkedAccount,
  onVaultAutoUnlocked,
  onToast,
  onClose,
  allowClose,
  extraBlockedWords = [],
  forcedRenameNotice = "",
}) {
  const [modalTab, setModalTab] = useState(() =>
    forcedRenameNotice ? "profile" : initialModalTab
  );
  const [nickname, setNickname] = useState(
    forcedRenameNotice ? "" : initialProfile?.nickname || ""
  );
  const [club, setClub] = useState(initialProfile?.club || "");
  const [err, setErr] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    const check = validateUsername(nickname, extraBlockedWords);
    if (!check.ok) {
      setErr(check.reason || "Pick a clean, footy-friendly nickname.");
      return;
    }
    hapticTap(10);
    onSave({
      playerId: initialProfile?.playerId || null,
      nickname: check.cleaned,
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
              {forcedRenameNotice
                ? "Choose a New Nickname"
                : modalTab === "sync"
                  ? "Sync Mobile & Desktop"
                  : initialProfile
                    ? "Player Profile & Sync"
                    : "Jump In & Play"}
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

        {!forcedRenameNotice && (
          <div className="seg" style={{ width: "100%", marginBottom: 12 }}>
            <button
              type="button"
              className={modalTab === "profile" ? "active" : ""}
              style={{ flex: 1 }}
              onClick={() => {
                hapticTap(5);
                setModalTab("profile");
              }}
            >
              {initialProfile ? "Edit Profile" : "New Player"}
            </button>
            <button
              type="button"
              className={modalTab === "sync" ? "active" : ""}
              style={{ flex: 1 }}
              onClick={() => {
                hapticTap(5);
                setModalTab("sync");
              }}
            >
              {initialProfile ? "🔄 Sync Devices" : "🔄 Have an Account?"}
            </button>
          </div>
        )}

        {modalTab === "sync" && !forcedRenameNotice ? (
          <ArcadeSyncPanel
            profile={initialProfile}
            defaultMode={initialProfile ? "setup" : "signin"}
            onLinkedAccount={onLinkedAccount}
            onVaultAutoUnlocked={onVaultAutoUnlocked}
            onToast={onToast}
          />
        ) : (
          <>
            {forcedRenameNotice ? (
              <div className="err" style={{ marginBottom: 12 }}>
                {forcedRenameNotice}
              </div>
            ) : (
              <p className="sub" style={{ fontSize: 12.5, margin: "0 0 12px" }}>
                Pick a clean, footy-friendly nickname and optional AFL club badge
                to track your daily streaks and appear on the live leaderboard —
                no password needed.
              </p>
            )}

            <form onSubmit={handleSubmit}>
              <label
                htmlFor="pub-nick-inp"
                style={{
                  display: "block",
                  fontSize: 12,
                  fontWeight: 700,
                  marginBottom: 5,
                }}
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
                  <strong style={{ fontSize: 12.5 }}>
                    Favourite AFL Club (Optional)
                  </strong>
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
                {initialProfile
                  ? "Save Profile"
                  : "Start Playing Daily Games →"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}

export function StandaloneArcadeApp() {
  const [urlSyncToken] = useState(() => readSyncTokenFromUrl());
  const [profile, setProfile] = useState(readPublicArcadeProfile);
  const [profileOpen, setProfileOpen] = useState(
    () => !readPublicArcadeProfile() && !readSyncTokenFromUrl()
  );
  const [profileInitialTab, setProfileInitialTab] = useState("profile");
  const [syncRevision, setSyncRevision] = useState(0);
  const [vaultUnlocked, setVaultUnlocked] = useState(
    () => readVaultAccess().unlocked
  );
  const [arcadeRows, setArcadeRows] = useState(readCachedArcadeRows);
  const [moderationConfig, setModerationConfig] = useState({
    extraBlockedWords: [],
    bannedPlayerIds: [],
  });
  const [toasts, setToasts] = useState([]);
  const [challenge, setChallenge] = useState(() => {
    const c = readChallengeFromUrl();
    return c && ARCADE_GAMES.some((g) => g.live && g.id === c.game) ? c : null;
  });
  const [activeGameId, setActiveGameId] = useState(() => {
    const c = readChallengeFromUrl();
    return c && ARCADE_GAMES.some((g) => g.live && g.id === c.game) ? c.game : null;
  });
  const [boardGameFilter, setBoardGameFilter] = useState("all");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [archivePickerOpen, setArchivePickerOpen] = useState(false);
  const [selectedPlayerCard, setSelectedPlayerCard] = useState(null);
  const [feedbackList, setFeedbackList] = useState([]);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [adminInboxOpen, setAdminInboxOpen] = useState(false);
  const [todayKey, setTodayKey] = useState(() => getMelbourneDateKey());
  const [freeKickRecord, setFreeKickRecord] = useState(() =>
    readFreeKickState(getMelbourneDateKey())
  );

  const handleUseFreeKick = useCallback(
    (gameId) => {
      const rec = consumeFreeKick(todayKey, gameId);
      setFreeKickRecord(rec);
    },
    [todayKey]
  );

  const freeKickAvailable = !(
    freeKickRecord &&
    freeKickRecord.dateKey === todayKey &&
    freeKickRecord.usedGameId
  );

  useEffect(() => {
    const checkDate = () => {
      const next = getMelbourneDateKey();
      setTodayKey((prev) => (prev === next ? prev : next));
    };
    const onVis = () => {
      if (document.visibilityState === "visible") checkDate();
    };
    const id = window.setInterval(checkDate, 60000);
    window.addEventListener("focus", checkDate);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", checkDate);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const myPlayerId = profile?.playerId || "";
  const myProgression = useMemo(
    () =>
      myPlayerId
        ? calcPlayerProgression(arcadeRows, myPlayerId, todayKey, {
            scope: "public",
          })
        : null,
    [arcadeRows, myPlayerId, todayKey]
  );
  const myCareerTier = myProgression?.careerTier || null;

  // My Collection standalone mode state — live for all players, hydrated at 0ms from cache
  const [cardsEnabled, setCardsEnabled] = useState(() =>
    Boolean(profile?.playerId && profile.playerId !== "pub:guest")
  );
  const [cardsSummary, setCardsSummary] = useState(() =>
    profile?.playerId ? readCachedCardsSummary(profile.playerId) : null
  );
  const [collectionView, setCollectionView] = useState(() =>
    typeof window !== "undefined"
      ? parseCollectionRoute(window.location.pathname)
      : { active: false, tab: "binder" }
  );
  const [loyaltyDismissed, setLoyaltyDismissed] = useState(false);
  const [ambientClub, setAmbientClub] = useState("");
  const [jumpClubRequest, setJumpClubRequest] = useState(null);

  const navigateToCollection = useCallback((tab = "home") => {
    const safeTab = [
      "home",
      "binder",
      "squad",
      "packs",
      "shop",
      "milestones",
    ].includes(tab)
      ? tab
      : "home";
    setCollectionView({ active: true, tab: safeTab });
    if (typeof window !== "undefined") {
      const targetPath = collectionPathForTab(safeTab);
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ collection: safeTab }, "", targetPath);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  const exitCollection = useCallback(() => {
    setCollectionView((prev) =>
      prev.active ? { active: false, tab: prev.tab } : prev
    );
    if (typeof window !== "undefined") {
      const cur = parseCollectionRoute(window.location.pathname);
      if (cur.active) {
        window.history.pushState({}, "", "/");
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onPopState = () => {
      setCollectionView(parseCollectionRoute(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (cardsEnabled && collectionView.active) {
      const sub =
        collectionView.tab === "binder"
          ? "18-Club Binder"
          : collectionView.tab === "squad"
            ? "Best 22"
            : collectionView.tab === "packs"
              ? "Packs"
              : collectionView.tab === "shop"
                ? "Token Shop"
                : collectionView.tab === "milestones"
                  ? "Milestones"
                  : "";
      document.title = sub
        ? `My Collection · ${sub} — Footy Daily Arcade`
        : "My Collection — Footy Daily Arcade";
    } else {
      document.title = "Footy Daily Arcade — 12 Daily AFL Puzzles";
    }
  }, [cardsEnabled, collectionView]);

  const myNickname = profile?.nickname || "";

  const refreshCardsSummary = useCallback(
    async (pid, nick = myNickname) => {
      const targetId = String(pid || "").trim();
      setCardsRequestNickname(nick || "");
      if (!targetId) {
        setCardsEnabled(false);
        setCardsSummary(null);
        return null;
      }
      const res = await fetchCardsSummary(targetId, nick || "");
      if (res.disabled) {
        setCardsEnabled(false);
        setCardsSummary(null);
        return null;
      }
      if (res.enabled && res.summary) {
        setCardsEnabled(true);
        setCardsSummary(res.summary);
        return res.summary;
      }
      return null;
    },
    [myNickname]
  );

  useEffect(() => {
    setCardsRequestNickname(myNickname);
    if (!myPlayerId || myPlayerId === "pub:guest") {
      setCardsEnabled(false);
      setCardsSummary(null);
      return undefined;
    }
    // Show My Collection pill immediately from cache while refreshing live data in background
    setCardsEnabled(true);
    const cached = readCachedCardsSummary(myPlayerId);
    if (cached) {
      setCardsSummary((prev) => prev || cached);
    }
    let active = true;
    fetchCardsSummary(myPlayerId, myNickname).then((res) => {
      if (!active) return;
      if (res.disabled) {
        setCardsEnabled(false);
        setCardsSummary(null);
      } else if (res.enabled && res.summary) {
        setCardsEnabled(true);
        setCardsSummary(res.summary);
      }
    });
    return () => {
      active = false;
    };
  }, [myPlayerId, myNickname, syncRevision]);

  const activeCardsEnabled = Boolean(myPlayerId && cardsEnabled);
  const activeCardsSummary = myPlayerId ? cardsSummary : null;

  const loyaltyHistory = useMemo(() => {
    const seed = activeCardsSummary?.seedPreLaunchHistory;
    if (seed && Number(seed.preLaunchXp) > 0) {
      return {
        preLaunchXp: seed.preLaunchXp,
        level: seed.level,
        podiums: seed.podiums || 0,
        cleanSweeps: seed.cleanSweeps || 0,
        achievements: Array.isArray(seed.achievements) ? seed.achievements : [],
        favouriteClub: seed.favouriteClub || profile?.club || "",
      };
    }
    if (myProgression && myProgression.careerTier?.totalXp > 0) {
      return {
        preLaunchXp: myProgression.careerTier.totalXp,
        level: myProgression.careerTier.level,
        podiums:
          (myProgression.dailyOverallPodiums || 0) +
          (myProgression.weeklyOverallPodiums || 0),
        cleanSweeps: myProgression.cleanSweeps || 0,
        achievements: myProgression.achievements || [],
        favouriteClub: profile?.club || "",
      };
    }
    const derived = activeCardsSummary?.derivedPreLaunchHistory;
    if (derived && Number(derived.preLaunchXp) > 0) {
      return {
        preLaunchXp: derived.preLaunchXp,
        level: derived.level,
        podiums: derived.podiums || 0,
        cleanSweeps: derived.cleanSweeps || 0,
        achievements: [],
        favouriteClub: profile?.club || "",
      };
    }
    return null;
  }, [activeCardsSummary, myProgression, profile]);

  const showLoyaltyModal = Boolean(
    activeCardsEnabled &&
      !loyaltyDismissed &&
      activeCardsSummary &&
      activeCardsSummary.loyaltyGrantVersion !== "cards_v1" &&
      (activeCardsSummary.eligibleForLoyalty ||
        (loyaltyHistory && loyaltyHistory.preLaunchXp > 0))
  );

  const needsCleanRename = Boolean(
    profile?.nickname &&
      isOffensiveUsername(profile.nickname, moderationConfig.extraBlockedWords)
  );

  const orderedLiveGames = useMemo(() => {
    const live = ARCADE_GAMES.filter((g) => g.live);
    return ARCADE_CATEGORIES.flatMap((c) => live.filter((g) => g.subCat === c.id));
  }, []);

  const completedTodaySet = useMemo(() => {
    const pid = profile?.playerId;
    if (!pid) return new Set();
    return new Set(
      arcadeRows
        .filter((r) => r.player_id === pid && r.date_key === todayKey)
        .map((r) => r.game_id)
    );
  }, [arcadeRows, profile, todayKey]);

  useEffect(() => {
    if ((challenge || urlSyncToken) && window.location.search) {
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [challenge, urlSyncToken]);

  const streakInfo = useMemo(
    () =>
      profile?.playerId
        ? calcStreak(arcadeRows, profile.playerId, todayKey, orderedLiveGames.length)
        : null,
    [arcadeRows, profile, todayKey, orderedLiveGames.length]
  );

  const challengeMyScore = useMemo(() => {
    if (!challenge || !profile?.playerId) return null;
    if (challenge.game === "day") {
      const todayRows = arcadeRows.filter(
        (r) => r.player_id === profile.playerId && r.date_key === todayKey
      );
      if (!todayRows.length) return null;
      return todayRows.reduce((s, r) => s + (Number(r.score) || 0), 0);
    }
    const row = arcadeRows.find(
      (r) =>
        r.player_id === profile.playerId &&
        r.date_key === todayKey &&
        r.game_id === challenge.game
    );
    return row ? Number(row.score) || 0 : null;
  }, [challenge, arcadeRows, profile, todayKey]);

  const handleHeaderHome = () => {
    hapticTap(5);
    exitCollection();
    setActiveGameId(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleHeaderOpenGame = (gid) => {
    hapticTap(6);
    exitCollection();
    setActiveGameId(gid);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleHeaderOpenLeaderboard = (filterId) => {
    hapticTap(6);
    exitCollection();
    setBoardGameFilter(filterId || "all");
    setActiveGameId(null);
    window.setTimeout(() => {
      const el = document.getElementById("arc-leaderboard");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 70);
  };

  const handleHeaderOpenArchive = () => {
    hapticTap(6);
    exitCollection();
    setActiveGameId(null);
    if (vaultUnlocked) setArchivePickerOpen((v) => !v);
    window.setTimeout(() => {
      const el = document.getElementById("arc-archive-strip");
      if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 70);
  };

  const addToast = useCallback((msg) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, msg }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  // Auto-unify Jarrod's public Arcade profile with his Brownlow Crew seat (crew:Jarrod)
  const autoLinkedCrewRef = useRef(false);
  useEffect(() => {
    if (autoLinkedCrewRef.current) return;
    if (!profile?.playerId || profile.playerId === "crew:Jarrod") return;
    const nick = String(profile.nickname || "").trim().toLowerCase();
    if (nick !== "jarrod") return;
    autoLinkedCrewRef.current = true;
    arcadeService
      .linkCrewAccount(profile, "Jarrod")
      .then((res) => {
        if (!res?.profile) return;
        setProfile(res.profile);
        setVaultUnlocked(true);
        if (Array.isArray(res.rows)) setArcadeRows(res.rows);
        setSyncRevision((n) => n + 1);
        refreshCardsSummary(res.profile.playerId, res.profile.nickname).catch(
          () => {}
        );
        addToast(
          "🔗 Synced your Jarrod Brownlow & Footy Daily Arcade accounts!"
        );
      })
      .catch(() => {
        autoLinkedCrewRef.current = false;
      });
  }, [profile, refreshCardsSummary, addToast]);

  // Auto-link when opening a 1-tap Sync Link / QR (?sync=FD-XXXX-XXXX)
  useEffect(() => {
    if (!urlSyncToken) return;
    let active = true;
    linkAccountAndMerge({
      mode: "code",
      recoveryCode: urlSyncToken,
      currentProfile: readPublicArcadeProfile(),
    })
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setProfile(res.profile);
          if (Array.isArray(res.rows)) setArcadeRows(res.rows);
          if (res.vaultUnlocked) setVaultUnlocked(true);
          setSyncRevision((n) => n + 1);
          setProfileOpen(false);
          addToast(
            res.mergedScoreCount > 0
              ? `✅ Synced as ${res.profile.nickname} (${res.mergedScoreCount} game${res.mergedScoreCount === 1 ? "" : "s"} merged)!`
              : `✅ Device synced! Welcome back, ${res.profile.nickname}.`
          );
        } else {
          setProfileInitialTab("sync");
          setProfileOpen(true);
          addToast(res.error || "Sync code expired or not found.");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [urlSyncToken, addToast]);

  useEffect(() => {
    let active = true;
    let syncedCloudPrefsOnce = false;
    const load = () => {
      arcadeService
        .fetchScores()
        .then((res) => {
          if (!active) return;
          setArcadeRows(res.rows || []);
          if (res.moderationConfig) {
            setModerationConfig(res.moderationConfig);
          }
          if (Array.isArray(res.feedback)) {
            setFeedbackList(res.feedback);
          }
          // Hydrate cloud account prefs from the same fetchScores payload (zero extra DB query)
          if (!syncedCloudPrefsOnce && res.accounts) {
            syncedCloudPrefsOnce = true;
            const existing = readPublicArcadeProfile();
            const acct = existing?.playerId
              ? res.accounts[existing.playerId]
              : null;
            if (acct) {
              const cloudVault = Boolean(acct.vaultUnlocked || acct.isSupporter);
              if (cloudVault && !readVaultAccess().unlocked) {
                saveVaultAccess({
                  unlocked: true,
                  method: "sync",
                  label: "Synced Supporter",
                });
                setVaultUnlocked(true);
              }
              const nextClub = acct.club || existing.club || "";
              const nextSup = Boolean(existing.isSupporter || cloudVault);
              if (
                nextClub !== existing.club ||
                nextSup !== existing.isSupporter
              ) {
                const updated = savePublicArcadeProfile({
                  ...existing,
                  club: nextClub,
                  isSupporter: nextSup,
                });
                setProfile(updated);
              }
            }
          }
        })
        .catch(() => {});
    };
    load();
    let debounce = 0;
    const unsub = arcadeService.subscribeScores(() => {
      window.clearTimeout(debounce);
      debounce = window.setTimeout(load, 400);
    });
    return () => {
      active = false;
      window.clearTimeout(debounce);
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

    // Guarantee browser tab favicon & iOS touch icon always use the FD football logo
    document.querySelectorAll('link[rel="icon"]').forEach((el) => {
      el.setAttribute("href", "/arcade-favicon-32.png?v=2");
    });
    document.querySelectorAll('link[rel="apple-touch-icon"]').forEach((el) => {
      el.setAttribute("href", "/arcade-apple-touch-icon.png?v=2");
    });
    const man = document.querySelector('link[rel="manifest"]');
    if (man) man.setAttribute("href", "/manifest-arcade.json?v=2");
  }, [isDark, favClub]);

  const showCrewLink = !isDedicatedArcadeHost();

  const openProfileModal = (tab = "profile") => {
    setProfileInitialTab(tab);
    setProfileOpen(true);
  };

  const handleLinkedAccount = (res) => {
    if (!res?.ok || !res.profile) return;
    setProfile(res.profile);
    if (Array.isArray(res.rows)) setArcadeRows(res.rows);
    if (res.vaultUnlocked) setVaultUnlocked(true);
    setSyncRevision((n) => n + 1);
    setProfileOpen(false);
    addToast(
      res.mergedScoreCount > 0
        ? `✅ Synced as ${res.profile.nickname} (${res.mergedScoreCount} game${res.mergedScoreCount === 1 ? "" : "s"} merged)!`
        : `✅ Signed in as ${res.profile.nickname}! Progress synced.`
    );
  };

  const handleSaveProfile = async (nextData) => {
    const check = validateUsername(
      nextData?.nickname,
      moderationConfig.extraBlockedWords
    );
    if (!check.ok) {
      addToast(check.reason || "Please pick a clean nickname.");
      return;
    }
    const saved = savePublicArcadeProfile({
      ...nextData,
      nickname: check.cleaned,
      isSupporter: vaultUnlocked,
      extraBlockedWords: moderationConfig.extraBlockedWords,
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
      if (readLocalSyncMeta().playerId === saved.playerId) {
        syncCloudAccount(saved).catch(() => {});
      }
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
        extraBlockedWords: moderationConfig.extraBlockedWords,
      });
      setProfile(upgraded);
      try {
        await arcadeService.updatePlayerProfileMeta(upgraded);
        setArcadeRows((prev) =>
          prev.map((r) =>
            r.player_id === upgraded.playerId ? { ...r, is_supporter: true } : r
          )
        );
        syncCloudAccount(upgraded).catch(() => {});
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
      extraBlockedWords: moderationConfig.extraBlockedWords,
    });
    setProfile(saved);
    if (readLocalSyncMeta().playerId === saved.playerId) {
      syncCloudAccount(saved).catch(() => {});
    }
  };

  const handleSaveArcadeResult = async (playerProfile, gameId, dateKey, result) => {
    if (!playerProfile?.playerId) return;
    const nameCheck = validateUsername(
      playerProfile.nickname,
      moderationConfig.extraBlockedWords
    );
    if (!nameCheck.ok) {
      setProfileOpen(true);
      addToast("Pick a clean nickname to save scores to the leaderboard.");
      return;
    }
    const enrichedProfile = {
      ...playerProfile,
      nickname: nameCheck.cleaned,
      isSupporter: Boolean(playerProfile.isSupporter || vaultUnlocked),
    };
    const optimisticRow = {
      player_id: enrichedProfile.playerId,
      nickname: enrichedProfile.nickname,
      club: enrichedProfile.club || "",
      is_crew: Boolean(enrichedProfile.isCrew),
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
      if (cardsEnabled) {
        window.setTimeout(() => {
          refreshCardsSummary(enrichedProfile.playerId).catch(() => {});
        }, 850);
      }
    } catch (err) {
      addToast(err?.message || "Saved locally on this device");
    }
  };

  const festive = isFestivePeriod(todayKey);
  const isCollectionMode = Boolean(
    activeCardsEnabled && collectionView.active && myPlayerId
  );
  const ambientClubCode = ambientClub || profile?.club || "";
  const ambientSwatch = ambientClubCode ? getClubSwatch(ambientClubCode) : null;
  const shellStyle =
    isCollectionMode && ambientSwatch
      ? {
          "--ambient-c1": ambientSwatch.primary,
          "--ambient-c2": ambientSwatch.accent || ambientSwatch.stripe || ambientSwatch.primary,
        }
      : undefined;

  const collectionFooterStats = useMemo(() => {
    const col = activeCardsSummary?.collection || {};
    let totalPulls = 0;
    let foilCount = 0;
    for (const entry of Object.values(col)) {
      if (!entry) continue;
      totalPulls += Number(entry.totalPulled) || 0;
      if (entry.variant === "silver_foil" || entry.variant === "gold_holo") {
        foilCount += 1;
      }
    }
    return {
      totalPulls,
      foilCount,
      owned: activeCardsSummary?.completion?.ownedUnique ?? 0,
      total: activeCardsSummary?.completion?.totalRoster ?? 897,
    };
  }, [activeCardsSummary]);

  return (
    <div
      className={`app-shell nyt-arcade-theme ${
        isCollectionMode ? "is-collection-mode" : ""
      }`}
      data-festive={festive ? "christmas" : undefined}
      style={shellStyle}
    >
      {festive && !isCollectionMode && (
        <div className="xmas-snow" aria-hidden="true">
          {Array.from({ length: 18 }, (_, i) => (
            <span key={i} className={`xmas-flake f-${i + 1}`}>
              ❄
            </span>
          ))}
        </div>
      )}
      <header
        className={`app-header ${isCollectionMode ? "is-collection-header" : ""}`}
      >
        <div className="app-header-in arc-header-in">
          <div className="nyt-header-left">
            <button
              type="button"
              className="nyt-burger-btn"
              onClick={() => {
                hapticTap(5);
                setDrawerOpen(true);
              }}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </button>

            {isCollectionMode ? (
              <div className="collection-header-brand-wrap">
                <button
                  type="button"
                  className="brand arc-brand-btn"
                  onClick={() => navigateToCollection("home")}
                  aria-label="My Collection Home"
                >
                  <span className="collection-header-crest" aria-hidden="true">
                    🃏
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <h1 className="brand-title nf-brand-title collection-header-wordmark">
                      <span>My Collection</span>
                      <span className="collection-beta-badge">BETA</span>
                    </h1>
                  </div>
                </button>
                <button
                  type="button"
                  className="collection-games-switch"
                  onClick={handleHeaderHome}
                  title="Switch back to Daily Games"
                >
                  🎮 <span>Daily Games</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="brand arc-brand-btn"
                onClick={handleHeaderHome}
                aria-label="Footy Daily Arcade Home"
              >
                <span className="brand-crest fd-logo-wrap" aria-hidden="true">
                  <FootyDailyLogo size={36} />
                </span>
                <div style={{ minWidth: 0 }}>
                  <h1 className="brand-title nf-brand-title">
                    <span className="brand-title-full">Footy Daily Arcade</span>
                    <span className="brand-title-mob">Footy Arcade</span>
                  </h1>
                </div>
              </button>
            )}
          </div>

          {!isCollectionMode && (
            <ArcadeNavBar
              variant="header"
              categories={ARCADE_CATEGORIES}
              games={orderedLiveGames}
              activeGameId={activeGameId}
              boardGameFilter={boardGameFilter}
              completedIds={completedTodaySet}
              isCollectionActive={false}
              onHome={handleHeaderHome}
              onOpenGame={handleHeaderOpenGame}
              onOpenLeaderboard={handleHeaderOpenLeaderboard}
              onOpenArchive={handleHeaderOpenArchive}
            />
          )}

          <div className="header-actions nf-header-actions">
            {isCollectionMode ? (
              <button
                type="button"
                className="cards-token-pill"
                style={{ cursor: "pointer" }}
                onClick={() => {
                  hapticTap(5);
                  navigateToCollection("shop");
                }}
                title="Open Club Pack Token Shop"
              >
                🪙 {(activeCardsSummary?.draftTokens ?? 0).toLocaleString()}
              </button>
            ) : (
              <>
                {activeCardsEnabled && (
                  <PackQueuePill
                    count={activeCardsSummary?.unopenedPacks?.length || 0}
                    active={false}
                    onClick={() => {
                      navigateToCollection("home");
                      refreshCardsSummary(myPlayerId).catch(() => {});
                    }}
                  />
                )}

                <span className="nf-hdr-divider" aria-hidden="true" />

                <div className="nf-hdr-status-group">
                  <ArcadeStreakChip info={streakInfo} todayKey={todayKey} />

                  <ArcadeFreeKickChip
                    available={freeKickAvailable}
                    usedGameId={
                      freeKickRecord?.dateKey === todayKey
                        ? freeKickRecord.usedGameId
                        : ""
                    }
                  />

                  <button
                    type="button"
                    className="nf-header-progress"
                    onClick={handleHeaderHome}
                    title={`${completedTodaySet.size} of ${orderedLiveGames.length} daily games completed`}
                    aria-label={`${completedTodaySet.size} of ${orderedLiveGames.length} daily games completed`}
                  >
                    <DailyProgressRing
                      done={completedTodaySet.size}
                      total={orderedLiveGames.length}
                      size={34}
                    />
                  </button>
                </div>
              </>
            )}

            <span className="nf-hdr-divider" aria-hidden="true" />

            <div className="nf-hdr-account-group">
              <button
                type="button"
                className="chip nf-profile-chip"
                onClick={() => {
                  hapticTap(6);
                  if (profile?.playerId) {
                    setSelectedPlayerCard({
                      playerId: profile.playerId,
                      nickname: profile.nickname,
                      club: profile.club || "",
                      isSupporter: Boolean(profile.isSupporter || vaultUnlocked),
                      initialTab: "trophies",
                    });
                  } else {
                    openProfileModal("profile");
                  }
                }}
                title={
                  profile?.playerId && myCareerTier
                    ? `Open ${profile.nickname}'s Profile · Level ${myCareerTier.level} (${myCareerTier.current.name})`
                    : "Set your nickname & AFL club"
                }
                aria-label="Open player profile and achievements"
              >
                {profile?.club ? (
                  <ClubBadge code={profile.club} showCode={false} />
                ) : (
                  <span className="av">
                    {profile?.nickname ? profile.nickname[0].toUpperCase() : "?"}
                  </span>
                )}
                <span>
                  {profile?.nickname || "Profile"}
                  {vaultUnlocked ? " ☕" : ""}
                </span>
                {myCareerTier && (
                  <span className="nf-chip-lvl">Lv {myCareerTier.level}</span>
                )}
              </button>

              {profile && (
                <button
                  type="button"
                  className="refresh-btn nf-theme-btn"
                  onClick={handleToggleDark}
                  aria-label="Toggle dark mode"
                  title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
                >
                  {isDark ? "☀️" : "🌙"}
                </button>
              )}

              {(profile?.playerId === "crew:Gunners" ||
                profile?.nickname?.trim().toLowerCase() === "gunners") && (
                <button
                  type="button"
                  className="refresh-btn nf-theme-btn arc-admin-inbox-btn"
                  onClick={() => {
                    hapticTap(6);
                    setAdminInboxOpen(true);
                  }}
                  aria-label="Open Gunners Admin Inbox"
                  title="Gunners Admin Inbox & Brownlow Account Link"
                >
                  📬
                  {feedbackList.filter((f) => f.status !== "resolved").length > 0 && (
                    <span className="arc-inbox-dot">
                      {feedbackList.filter((f) => f.status !== "resolved").length}
                    </span>
                  )}
                </button>
              )}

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
        </div>
      </header>

      <main className="app-main">
        {challenge?.beat > 0 && (
          <ArcadeChallengeBanner
            challenge={challenge}
            gameName={
              challenge.game === "day"
                ? "Today's Full Arcade"
                : ARCADE_GAMES.find((g) => g.id === challenge.game)?.name || "this game"
            }
            myScore={challengeMyScore}
            onPlay={() => {
              if (challenge.game === "day") {
                const firstUnplayed = orderedLiveGames.find(
                  (g) => !completedTodaySet.has(g.id)
                );
                setActiveGameId(firstUnplayed ? firstUnplayed.id : orderedLiveGames[0]?.id || null);
              } else {
                setActiveGameId(challenge.game);
              }
            }}
            onDismiss={() => setChallenge(null)}
          />
        )}
        <ErrorBoundary>
          {activeCardsEnabled && collectionView.active && myPlayerId ? (
            <Suspense
              fallback={
                <div className="sub" style={{ textAlign: "center", padding: "48px 0" }}>
                  Loading My Collection...
                </div>
              }
            >
              <ClubBinderModal
                playerId={myPlayerId}
                summary={activeCardsSummary}
                defaultClub={profile?.club || ""}
                controlledTab={collectionView.tab}
                onTabChange={(nextTab) => {
                  navigateToCollection(nextTab);
                  refreshCardsSummary(myPlayerId).catch(() => {});
                }}
                fullPage
                onBackToArcade={exitCollection}
                jumpClubRequest={jumpClubRequest}
                onActiveClubChange={setAmbientClub}
                completedTodayCount={completedTodaySet.size}
                currentLevel={myCareerTier?.level || 0}
                onSummaryChanged={() => refreshCardsSummary(myPlayerId)}
                onOpenPacks={() => navigateToCollection("packs")}
                onToast={addToast}
                onClose={exitCollection}
              />
            </Suspense>
          ) : (
            <DailyArcadeTab
              key={`arcade-tab-${syncRevision}`}
              activeChallenge={challenge}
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
              onEditProfile={() => openProfileModal("profile")}
              onOpenSync={() => openProfileModal("sync")}
              onToast={addToast}
              controlledActiveGameId={activeGameId}
              onActiveGameIdChange={setActiveGameId}
              controlledBoardGameFilter={boardGameFilter}
              onBoardGameFilterChange={setBoardGameFilter}
              controlledArchiveOpen={archivePickerOpen}
              onArchiveOpenChange={setArchivePickerOpen}
              controlledPlayerCard={selectedPlayerCard}
              onPlayerCardChange={setSelectedPlayerCard}
              onReportBug={() => setFeedbackOpen(true)}
              freeKickAvailable={freeKickAvailable}
              onUseFreeKick={handleUseFreeKick}
              cardsEnabled={activeCardsEnabled}
              cardsSummary={activeCardsSummary}
              cardsFlairByPlayer={
                activeCardsEnabled && activeCardsSummary && myPlayerId
                  ? (() => {
                      const f = getCollectionFlair(activeCardsSummary);
                      return f ? { [myPlayerId]: f } : null;
                    })()
                  : null
              }
              onOpenCardsBinder={
                activeCardsEnabled
                  ? () => {
                      navigateToCollection("binder");
                      refreshCardsSummary(myPlayerId).catch(() => {});
                    }
                  : undefined
              }
              onOpenPacks={
                activeCardsEnabled
                  ? () => {
                      navigateToCollection("packs");
                      refreshCardsSummary(myPlayerId).catch(() => {});
                    }
                  : undefined
              }
              onCardsSummaryChanged={() => refreshCardsSummary(myPlayerId)}
              hideInPageNav
              hideHubProgressRing
            />
          )}
        </ErrorBoundary>
      </main>

      {isCollectionMode ? (
        <footer className="arc-legal-footer is-collection-footer" role="contentinfo">
          <div className="arc-legal-footer-in">
            <div className="collection-footer-stats">
              <span>🃏 <strong>{collectionFooterStats.owned}/{collectionFooterStats.total}</strong> Unique</span>
              <span>·</span>
              <span>📦 <strong>{collectionFooterStats.totalPulls.toLocaleString()}</strong> Total Pulls</span>
              <span>·</span>
              <span>✨ <strong>{collectionFooterStats.foilCount}</strong> Foil / Holo</span>
              <span>·</span>
              <button
                type="button"
                className="collection-mini-link"
                onClick={handleHeaderHome}
              >
                🎮 Back to Daily Games
              </button>
            </div>
            <strong>My Collection · Season 2027 (Independent Fan Project)</strong>
            <span>
              Unofficial AFL fan project — not affiliated with or endorsed by
              the Australian Football League or any AFL club.
            </span>
          </div>
        </footer>
      ) : (
        <footer className="arc-legal-footer" role="contentinfo">
          <div className="arc-legal-footer-in">
            {festive && (
              <div className="xmas-footer-greet">
                🎄❄️ {FESTIVE_GREETING} 🎅🎁
              </div>
            )}
            <div className="arc-footer-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  hapticTap(6);
                  setFeedbackOpen(true);
                }}
              >
                🐛 Report Bug / Feedback
              </button>
              {(profile?.playerId === "crew:Gunners" ||
                profile?.nickname?.trim().toLowerCase() === "gunners") && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    hapticTap(6);
                    setAdminInboxOpen(true);
                  }}
                >
                  📬 Gunners Admin Inbox
                  {feedbackList.filter((f) => f.status !== "resolved").length > 0
                    ? ` (${feedbackList.filter((f) => f.status !== "resolved").length})`
                    : ""}
                </button>
              )}
            </div>
            <strong>Independent Fan Project — Not Affiliated with the AFL</strong>
            <span>
              Footy Daily Arcade is an unofficial, fan-created trivia &amp;
              statistics project and is not affiliated with, endorsed by, or
              sponsored by the Australian Football League (AFL) or any AFL club.
              Team names and historical match statistics are used solely for
              descriptive trivia identification.
            </span>
          </div>
        </footer>
      )}

      {feedbackOpen && (
        <Suspense fallback={null}>
          <ArcadeFeedbackModal
            profile={profile}
            activeGameId={activeGameId}
            dateKey={todayKey}
            onToast={addToast}
            onSubmitted={(nextList) => {
              if (Array.isArray(nextList)) setFeedbackList(nextList);
            }}
            onClose={() => setFeedbackOpen(false)}
          />
        </Suspense>
      )}

      {adminInboxOpen && (
        <Suspense fallback={null}>
          <ArcadeAdminInboxModal
            profile={profile}
            feedbackList={feedbackList}
            onFeedbackUpdated={(nextList) => {
              if (Array.isArray(nextList)) setFeedbackList(nextList);
            }}
            onCrewLinked={(res) => {
              if (res?.profile) setProfile(res.profile);
              if (Array.isArray(res?.rows)) setArcadeRows(res.rows);
              setVaultUnlocked(true);
              setSyncRevision((n) => n + 1);
            }}
            onToast={addToast}
            onClose={() => setAdminInboxOpen(false)}
          />
        </Suspense>
      )}

      <ArcadeMobileDrawer
        open={drawerOpen}
        categories={ARCADE_CATEGORIES}
        games={orderedLiveGames}
        activeGameId={activeGameId}
        boardGameFilter={boardGameFilter}
        completedIds={completedTodaySet}
        profile={profile}
        isDark={isDark}
        vaultUnlocked={vaultUnlocked}
        onClose={() => setDrawerOpen(false)}
        onHome={handleHeaderHome}
        onOpenGame={handleHeaderOpenGame}
        onOpenLeaderboard={handleHeaderOpenLeaderboard}
        onToggleDark={handleToggleDark}
        onEditProfile={() => openProfileModal("profile")}
        onOpenSync={() => openProfileModal("sync")}
        onOpenCards={
          activeCardsEnabled
            ? () => {
                navigateToCollection("binder");
                refreshCardsSummary(myPlayerId).catch(() => {});
              }
            : undefined
        }
        onOpenPacks={
          activeCardsEnabled
            ? () => {
                navigateToCollection("packs");
                refreshCardsSummary(myPlayerId).catch(() => {});
              }
            : undefined
        }
        onOpenCollectionTab={(tab) => {
          navigateToCollection(tab);
          refreshCardsSummary(myPlayerId).catch(() => {});
        }}
        onJumpFavouriteClub={(club) => {
          navigateToCollection("binder");
          setJumpClubRequest({ club, nonce: Date.now() });
        }}
        isCollectionActive={isCollectionMode}
        collectionTab={collectionView.tab}
        unopenedPackCount={activeCardsSummary?.unopenedPacks?.length || 0}
        draftTokens={activeCardsSummary?.draftTokens ?? 0}
      />

      {showLoyaltyModal && myPlayerId && (
        <Suspense fallback={null}>
          <FoundingCollectorModal
            playerId={myPlayerId}
            history={loyaltyHistory || {}}
            onClaimed={() => {
              refreshCardsSummary(myPlayerId).catch(() => {});
            }}
            onOpenPacks={() => {
              setLoyaltyDismissed(true);
              navigateToCollection("packs");
              refreshCardsSummary(myPlayerId).catch(() => {});
            }}
            onClose={() => {
              setLoyaltyDismissed(true);
            }}
          />
        </Suspense>
      )}

      {(profileOpen || needsCleanRename) && (
        <PublicProfileModal
          key={
            needsCleanRename
              ? "forced-rename"
              : `profile-${profileInitialTab}-${profile?.playerId || "new"}`
          }
          initialProfile={profile}
          initialModalTab={profileInitialTab}
          allowClose={Boolean(profile) && !needsCleanRename}
          extraBlockedWords={moderationConfig.extraBlockedWords}
          forcedRenameNotice={
            needsCleanRename
              ? "Your previous nickname isn't allowed on the Footy Daily Arcade leaderboard. Please pick a clean, footy-friendly name to continue."
              : ""
          }
          onSave={handleSaveProfile}
          onLinkedAccount={handleLinkedAccount}
          onVaultAutoUnlocked={() => handleVaultUnlocked()}
          onToast={addToast}
          onClose={() => setProfileOpen(false)}
        />
      )}

      {toasts.length > 0 && (
        <div className="toast-wrap arc-toast-wrap" aria-live="polite">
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
