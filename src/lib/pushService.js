import { CONFIG } from "../data/config";
import { isSupabaseConfigured, supabase } from "./supabaseClient";

const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY || "").trim();

export const DEFAULT_PUSH_PREFS = {
  weeklyReminder: true,
  mateFinishedRound: true,
  newLeader: true,
  matchStatsReady: true,
};

export function getPushPrefs(seat, cloudPrefsMap = null) {
  const cloud = seat && cloudPrefsMap?.[seat] ? cloudPrefsMap[seat] : null;
  let local = null;
  try {
    if (seat) {
      local = JSON.parse(
        localStorage.getItem(`${CONFIG.LOCAL_STORAGE_KEY}_push_prefs_${seat}`) ||
          "null"
      );
    }
  } catch {
    local = null;
  }
  return { ...DEFAULT_PUSH_PREFS, ...(cloud || {}), ...(local || {}) };
}

export function saveLocalPushPrefs(seat, prefs) {
  if (!seat) return;
  try {
    localStorage.setItem(
      `${CONFIG.LOCAL_STORAGE_KEY}_push_prefs_${seat}`,
      JSON.stringify({ ...DEFAULT_PUSH_PREFS, ...prefs })
    );
  } catch {
    // ignore storage errors
  }
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function isIosNeedsHomeScreen() {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.navigator.standalone === true;
  return isIos && !isStandalone;
}

export function isVapidConfigured() {
  return Boolean(VAPID_PUBLIC_KEY) && !VAPID_PUBLIC_KEY.includes("YOUR_VAPID");
}

async function getRegistration() {
  if (!("serviceWorker" in navigator)) return null;
  await navigator.serviceWorker.register("/sw.js");
  return navigator.serviceWorker.ready;
}

export const pushService = {
  async getSubscriptionStatus() {
    if (!isPushSupported()) {
      return { supported: false, subscribed: false, permission: "unsupported" };
    }
    try {
      const reg = await getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      return {
        supported: true,
        subscribed: Boolean(sub),
        permission: Notification.permission,
        endpoint: sub?.endpoint || null,
      };
    } catch {
      return {
        supported: true,
        subscribed: false,
        permission: Notification.permission,
      };
    }
  },

  async subscribe(seat) {
    if (!seat) throw new Error("Choose your name first.");
    if (!isPushSupported()) {
      throw new Error("Push notifications are not supported in this browser.");
    }
    if (!isVapidConfigured()) {
      throw new Error(
        "Push keys are not configured yet (add VITE_VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY in Vercel)."
      );
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      throw new Error(
        permission === "denied"
          ? "Notifications are blocked in your browser settings."
          : "Notification permission was dismissed."
      );
    }

    const reg = await getRegistration();
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }

    await this.saveSubscriptionToDb(seat, sub);
    return sub;
  },

  async saveSubscriptionToDb(seat, sub) {
    if (!isSupabaseConfigured || !sub || !seat) return;
    const json = sub.toJSON();
    const p256dh = json?.keys?.p256dh || "";
    const auth = json?.keys?.auth || "";
    if (!sub.endpoint || !p256dh || !auth) return;

    const { error } = await supabase.from("push_subscriptions").upsert(
      {
        endpoint: sub.endpoint,
        seat,
        p256dh,
        auth,
        user_agent: (navigator.userAgent || "").slice(0, 180),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" }
    );
    if (error) throw new Error(error.message);
  },

  async syncSeatIfSubscribed(seat) {
    if (!isPushSupported() || !isSupabaseConfigured || !seat) return;
    try {
      const reg = await getRegistration();
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        await this.saveSubscriptionToDb(seat, sub);
      }
    } catch {
      // Non-fatal background seat sync
    }
  },

  async unsubscribe() {
    if (!isPushSupported()) return;
    const reg = await getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    await sub.unsubscribe();
    if (isSupabaseConfigured && endpoint) {
      await supabase
        .from("push_subscriptions")
        .delete()
        .eq("endpoint", endpoint);
    }
  },

  async fetchSubscriptionCounts() {
    if (!isSupabaseConfigured) return {};
    const { data, error } = await supabase
      .from("push_subscriptions")
      .select("seat");
    if (error || !data) return {};
    const counts = {};
    data.forEach((row) => {
      counts[row.seat] = (counts[row.seat] || 0) + 1;
    });
    return counts;
  },

  async triggerPush({ title, body, targetSeats, excludeSeat, url = "/", tag }) {
    if (!isSupabaseConfigured) return null;
    try {
      const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, targetSeats, excludeSeat, url, tag }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Push request failed");
      }
      return data;
    } catch (err) {
      console.warn("Push notification skipped:", err?.message);
      throw err;
    }
  },

  async triggerWeeklyReminderNow() {
    const res = await fetch("/api/weekly-reminder", { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || "Could not send weekly reminder");
    }
    return data;
  },
};
