import crypto from "node:crypto";
import { getServerSupabase } from "./_pushHelper.js";

/**
 * Buy Me a Coffee Webhook Receiver (/api/bmc-webhook)
 * Automatically unlocks the AFL Daily Arcade Supporter Vault (Past Days Archive
 * + Practice Mode + Gold Supporter Badge) when someone buys a coffee or joins
 * a membership at https://buymeacoffee.com/ssavvidis.
 *
 * Stores ONLY a SHA-256 hash + masked email in public.app_settings.theme.arcadeSupporters
 * so zero raw supporter emails are ever exposed to the frontend.
 */

function sha256Hex(str) {
  return crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

function maskEmail(email) {
  const [local = "", domain = ""] = String(email || "").split("@");
  if (!domain) return "***";
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    if (typeof req.body === "string") return resolve(req.body);
    if (Buffer.isBuffer(req.body)) return resolve(req.body.toString("utf8"));
    if (req.body && typeof req.body === "object") {
      return resolve(JSON.stringify(req.body));
    }
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function verifySignature(rawBody, headerSig, secret) {
  if (!secret) return true;
  if (!headerSig) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
  const cleanHeader = String(headerSig).trim().replace(/^sha256=/i, "");
  if (expected.length !== cleanHeader.length) return false;
  return crypto.timingSafeEqual(
    Buffer.from(expected, "utf8"),
    Buffer.from(cleanHeader, "utf8")
  );
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({
      ok: true,
      service: "Footy Daily Arcade — Buy Me a Coffee Webhook",
      signatureVerification: Boolean((process.env.BMC_WEBHOOK_SECRET || "").trim()),
    });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  try {
    const rawBody = await readRawBody(req);
    const secret = (process.env.BMC_WEBHOOK_SECRET || "").trim();
    const sigHeader =
      req.headers["x-signature-sha256"] ||
      req.headers["x-bmc-signature"] ||
      "";

    if (secret && !verifySignature(rawBody, sigHeader, secret)) {
      return res.status(401).json({ error: "Invalid webhook signature" });
    }

    let payload = {};
    try {
      payload =
        req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)
          ? req.body
          : JSON.parse(rawBody || "{}");
    } catch {
      return res.status(400).json({ error: "Invalid JSON payload" });
    }

    const eventType = String(
      payload.type || payload.event || payload.data?.type || "support.created"
    ).toLowerCase();

    const dataObj = payload.data && typeof payload.data === "object" ? payload.data : payload;
    const rawEmail = String(
      dataObj.supporter_email ||
        dataObj.payer_email ||
        dataObj.email ||
        payload.supporter_email ||
        payload.email ||
        ""
    )
      .trim()
      .toLowerCase();

    if (!rawEmail || !rawEmail.includes("@")) {
      // Acknowledge BMC test pings that may omit an email cleanly with 200
      return res.status(200).json({
        ok: true,
        ignored: true,
        reason: "No supporter email present in payload",
        eventType,
      });
    }

    const supporterName = String(
      dataObj.supporter_name || dataObj.payer_name || dataObj.name || "Supporter"
    )
      .trim()
      .slice(0, 40);
    const extras = Array.isArray(dataObj.extras) ? dataObj.extras : [];
    const extrasAmount = extras.reduce(
      (sum, ex) => sum + (Number(ex?.amount || ex?.price || 0) || 0),
      0
    );
    const amount =
      Number(dataObj.total_amount || dataObj.amount || extrasAmount || 0) || 0;
    const currency = String(dataObj.currency || "AUD").toUpperCase().slice(0, 6);
    const isRevoke =
      eventType.includes("refund") || eventType.includes("cancel");
    const isExtraPurchase = eventType.includes("extra_purchase");
    const matchesVaultItem =
      String(dataObj.extra_id || dataObj.id || "") === "611744" ||
      extras.some((ex) => String(ex?.id || ex?.extra_id || "") === "611744");

    // Require either the Vault Pass Shop item, an extra purchase, or >= $5 support
    if (!isRevoke && !matchesVaultItem && !isExtraPurchase && amount > 0 && amount < 5) {
      return res.status(200).json({
        ok: true,
        ignored: true,
        reason: `Payment (${amount} ${currency}) below $5 Vault Pass threshold`,
        eventType,
      });
    }

    const emailHash = sha256Hex(rawEmail);
    const supabase = getServerSupabase();

    const { data: curRow, error: readErr } = await supabase
      .from("app_settings")
      .select("theme")
      .eq("id", "global")
      .maybeSingle();

    if (readErr) throw new Error(readErr.message);

    const baseTheme = curRow?.theme && typeof curRow.theme === "object" ? curRow.theme : {};
    const prevSupporters =
      baseTheme.arcadeSupporters && typeof baseTheme.arcadeSupporters === "object"
        ? baseTheme.arcadeSupporters
        : {};

    const nextSupporters = {
      ...prevSupporters,
      [emailHash]: {
        hash: emailHash,
        masked: maskEmail(rawEmail),
        name: supporterName,
        amount,
        currency,
        event: eventType,
        active: !isRevoke,
        ts: new Date().toISOString(),
      },
    };

    const { error: writeErr } = await supabase
      .from("app_settings")
      .upsert(
        {
          id: "global",
          theme: {
            ...baseTheme,
            arcadeSupporters: nextSupporters,
          },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      );

    if (writeErr) throw new Error(writeErr.message);

    return res.status(200).json({
      ok: true,
      eventType,
      active: !isRevoke,
      masked: maskEmail(rawEmail),
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Webhook processing failed" });
  }
}
