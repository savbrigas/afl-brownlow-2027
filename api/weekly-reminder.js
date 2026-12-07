import { CONFIG } from "../src/data/config.js";
import { FIXTURES, ROUNDS } from "../src/data/fixtures.js";
import { getServerSupabase, sendPushToSeats } from "./_pushHelper.js";

/**
 * Weekly Sunday evening reminder (triggered by Vercel Cron or manually from Admin).
 * Finds the current active round (earliest round where not all 4 mates have finished)
 * and sends a personalized push reminder only to the mates with pending matches.
 */
export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const supabase = getServerSupabase();
    const { data: rows, error } = await supabase
      .from("predictions")
      .select("predictor, match_id, ok")
      .eq("ok", true)
      .in("predictor", CONFIG.USERS)
      .limit(2000);

    if (error) throw new Error(error.message);

    const confirmedByUser = {};
    CONFIG.USERS.forEach((u) => {
      confirmedByUser[u] = new Set();
    });
    (rows || []).forEach((r) => {
      if (confirmedByUser[r.predictor]) {
        confirmedByUser[r.predictor].add(r.match_id);
      }
    });

    // Pick the first round that isn't 100% completed by all 4 mates
    let activeRound = null;
    for (const r of ROUNDS) {
      const rGames = FIXTURES.filter((m) => m.r === r);
      const allDone = CONFIG.USERS.every((u) =>
        rGames.every((m) => confirmedByUser[u].has(m.id))
      );
      if (!allDone) {
        activeRound = r;
        break;
      }
    }

    if (activeRound === null) {
      return res.status(200).json({
        ok: true,
        activeRound: ROUNDS[ROUNDS.length - 1] || 24,
        allComplete: true,
        reminded: [],
      });
    }

    const roundGames = FIXTURES.filter((m) => m.r === activeRound);
    const results = [];

    for (const seat of CONFIG.USERS) {
      const done = roundGames.filter((m) => confirmedByUser[seat].has(m.id)).length;
      const remaining = roundGames.length - done;
      if (remaining > 0) {
        const pushRes = await sendPushToSeats({
          title: `Round ${activeRound} Brownlow Tips Reminder`,
          body: `Hey ${seat}, you still have ${remaining} of ${roundGames.length} Round ${activeRound} match${remaining === 1 ? "" : "es"} to confirm!`,
          targetSeats: [seat],
          url: "/",
          tag: `weekly-reminder-r${activeRound}`,
        });
        results.push({ seat, remaining, ...pushRes });
      }
    }

    return res.status(200).json({
      ok: true,
      activeRound,
      allComplete: false,
      reminded: results,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Failed to run weekly reminder",
    });
  }
}
