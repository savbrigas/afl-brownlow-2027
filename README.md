# 2027 AFL Brownlow Predictor (Multi-Device Web App)

A mobile-friendly, **login-free** React + Vite + Supabase web app for **Gunners, Rags, Niko & Jarrod** to track 3-2-1 Brownlow Medal votes across Rounds 1–24 with a **90% Group / 10% AFL.com.au Control** consensus engine and live Realtime multi-device sync.

## Features
- **No Logins — 1-Tap Seat Picker**: Open the app on any phone or browser, tap your name (`Gunners`, `Rags`, `Niko`, `Jarrod`), and start entering votes immediately. Your device remembers your seat automatically, and you can switch seats anytime from the top-right chip.
- **Live Realtime Sync**: When any mate confirms match votes on their phone or laptop, the Consensus Rundown and R1–R24 Leaderboard update automatically across all connected devices.
- **Fixtures & Vote Input**: Round 1–24 navigation, progress bar, `All / Pending / Confirmed` filter, bulk **Confirm Ready**, and duplicate-pick warnings.
- **Season Rundown**: KPI summary cards, interactive SVG Top 5 cumulative vote trajectory chart, Overall Top 10, First 5/10 & Last 5/10 form tables, and expandable 18-club leader cards.
- **Leaderboard & R1–R24 Tracker**: Switch between Consensus and individual predictors, search/filter by club, sort by Total/3s/2s/1s, export CSV, and click any player for a full round-by-round breakdown.
- **Admin Customisation**: Shared theme presets, custom colour pickers, card radius selector, predictor admin roles, JSON backup/merge, and sample data seeding.
- **Installable PWA**: Includes `public/manifest.json` so everyone can use **Add to Home Screen** on iOS or Android.

---

## 1. Connect Supabase (Free Multi-Device Backend)

1. Go to [supabase.com](https://supabase.com) and create a new free project (e.g. `afl-brownlow-2027`).
2. In your Supabase dashboard, open **SQL Editor → New query**, paste the entire contents of [`supabase/schema.sql`](./supabase/schema.sql), and click **Run**. *(Safe to re-run if upgrading from the earlier login-based schema.)*
3. Copy your two public client values from Supabase:
   - Click **Connect** in the top bar → **App Frameworks** → **React** / **Vite**, or
   - Copy **Project URL** from **Project Settings → Data API** and your **Publishable key** (or legacy `anon` `public` key) from **Project Settings → API Keys**. *(Never use the `secret` / `service_role` key.)*
4. Set those two values as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel/Netlify Environment Variables (or a local `.env` file).

---

## 2. Deploy to Vercel (Free)

1. Import your `afl-brownlow-2027` GitHub repo at [vercel.com](https://vercel.com).
2. Expand **Environment Variables** and add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Click **Deploy** and share the live URL with Gunners, Rags, Niko & Jarrod.
