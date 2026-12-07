# 2027 AFL Brownlow Predictor (Multi-Device Web App)

A mobile-friendly React + Vite + Supabase web app for **Gunners, Rags, Niko & Jarrod** to track 3-2-1 Brownlow Medal votes across Rounds 1–24 with a **90% Group / 10% AFL.com.au Control** consensus engine and live Realtime multi-device sync.

## Features
- **Seat-Locked Multi-Device Auth**: Email/password Sign Up locked to the 4 seats (`Gunners`, `Rags`, `Niko`, `Jarrod`). Once a seat is claimed, no one else can claim it.
- **Live Realtime Sync**: When any mate confirms match votes on their phone or laptop, the Consensus Rundown and R1–R24 Leaderboard update automatically across all connected devices.
- **Fixtures & Vote Input**: Round 1–24 navigation, progress bar, `All / Pending / Confirmed` filter, bulk **Confirm Ready**, and duplicate-pick warnings.
- **Season Rundown**: KPI summary cards, interactive SVG Top 5 cumulative vote trajectory chart, Overall Top 10, First 5/10 & Last 5/10 form tables, and expandable 18-club leader cards.
- **Leaderboard & R1–R24 Tracker**: Switch between Consensus and individual predictors, search/filter by club, sort by Total/3s/2s/1s, export CSV, and click any player for a full round-by-round breakdown.
- **Admin Customisation**: Shared theme presets, custom colour pickers, card radius selector, user role management, JSON backup/merge, and sample data seeding.
- **Installable PWA**: Includes `public/manifest.json` so everyone can use **Add to Home Screen** on iOS or Android.

---

## 1. Connect Supabase (Free Multi-Device Backend)

1. Go to [supabase.com](https://supabase.com) and create a new free project (e.g. `afl-brownlow-2027`).
2. In your Supabase dashboard, open **SQL Editor → New query**, paste the entire contents of [`supabase/schema.sql`](./supabase/schema.sql), and click **Run**.
3. *(Recommended for instant mate sign-up)* Go to **Authentication → Providers → Email** and toggle off **Confirm email** if you want Gunners, Rags, Niko & Jarrod to sign in immediately after creating their seat without waiting for a confirmation link.
4. Get your two public client values in Supabase (easiest way):
   - Click the **Connect** button in the top bar of your Supabase project → **App Frameworks** → select **React** and **Vite**. You'll see both `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (or `VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY`) ready to copy.
   - *Or via Project Settings*: copy **Project URL** from **Project Settings → Data API**, and copy the **Publishable key** (or the `anon` `public` key under the **Legacy anon, service_role API keys** tab) from **Project Settings → API Keys**. *(Never use the `secret` / `service_role` key.)*
5. Set those two values as `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in your hosting dashboard (Vercel/Netlify) — or in a local `.env` file if running locally.

---

## 2. Run Locally

```bash
npm install
npm run dev
```

If `.env` is not configured yet, the app automatically runs in **Local Preview Mode** (using browser `localStorage`) so you can edit and test everything immediately.

---

## 3. Deploy to Vercel or Netlify (Free)

### Option A: Vercel
1. Push this folder to a GitHub repository (or run `npx vercel` from this directory).
2. Import the repo in [vercel.com](https://vercel.com).
3. Under **Environment Variables**, add:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Click **Deploy** — share the live URL with Gunners, Rags, Niko & Jarrod!

### Option B: Netlify
1. Connect the repo in [netlify.com](https://netlify.com) with build command `npm run build` and publish directory `dist`.
2. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` under **Site configuration → Environment variables**.

---

## Where to Edit Data & Config
- **Seats, admins, consensus weighting, theme presets, club colours**: `src/data/config.js`
- **2027 club playing lists (813 players)**: `src/data/players.js`
- **2027 Rounds 1–24 fixtures (207 matches)**: `src/data/fixtures.js`
- **Styling & design tokens**: `src/styles/index.css`
