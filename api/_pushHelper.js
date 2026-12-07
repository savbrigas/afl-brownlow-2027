import { createClient } from "@supabase/supabase-js";
import * as webpush from "web-push";

export function getServerSupabase() {
  const url = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ""
  ).trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
    ""
  ).trim();

  if (!url || !key) {
    throw new Error("Supabase URL or API key is missing in Vercel environment variables.");
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

export function configureWebPush() {
  const publicKey = (
    process.env.VITE_VAPID_PUBLIC_KEY ||
    process.env.VAPID_PUBLIC_KEY ||
    ""
  ).trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (
    process.env.VAPID_SUBJECT || "mailto:brownlow2027@example.com"
  ).trim();

  if (!publicKey || !privateKey) {
    throw new Error(
      "Missing VITE_VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY in Vercel environment variables."
    );
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return webpush;
}

export async function sendPushToSeats({
  title,
  body,
  targetSeats = null,
  excludeSeat = null,
  url = "/",
  tag = "brownlow-update",
}) {
  const supabase = getServerSupabase();
  const wp = configureWebPush();

  let query = supabase.from("push_subscriptions").select("*");
  if (Array.isArray(targetSeats) && targetSeats.length > 0) {
    query = query.in("seat", targetSeats);
  }
  if (excludeSeat) {
    query = query.neq("seat", excludeSeat);
  }

  const { data: subs, error } = await query;
  if (error) throw new Error(error.message);
  if (!subs || subs.length === 0) {
    return { sent: 0, failed: 0, cleaned: 0, errors: [] };
  }

  const payload = JSON.stringify({ title, body, url, tag });
  let sent = 0;
  let failed = 0;
  const errors = [];
  const expiredEndpoints = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await wp.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payload
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        errors.push(err?.body || err?.message || `HTTP ${err?.statusCode || "error"}`);
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
        }
      }
    })
  );

  if (expiredEndpoints.length > 0) {
    await supabase
      .from("push_subscriptions")
      .delete()
      .in("endpoint", expiredEndpoints);
  }

  return { sent, failed, cleaned: expiredEndpoints.length, errors };
}
