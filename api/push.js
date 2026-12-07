import { sendPushToSeats } from "./_pushHelper.js";

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const bodyData =
      typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { title, body, targetSeats, excludeSeat, url, tag } = bodyData;

    if (!title || !body) {
      return res.status(400).json({ error: "Missing title or body" });
    }

    const result = await sendPushToSeats({
      title,
      body,
      targetSeats,
      excludeSeat,
      url: url || "/",
      tag: tag || "brownlow-update",
    });

    return res.status(200).json({ ok: true, ...result });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Failed to send push notification",
    });
  }
}
