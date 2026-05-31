// ═══════════════════════════════════════════════════════════════════════════════
//  app.js — שרת דירהבוט | Webhook + Cron
// ═══════════════════════════════════════════════════════════════════════════════
require("dotenv").config();
const express = require("express");
const { handleIncomingMessage } = require("./handlers/messageHandler");
const { expireOldProperties }   = require("./services/airtableService");

const app  = express();
const PORT = process.env.PORT || 3000;
app.use(express.json());

// ── 1. אימות Webhook (GET) ────────────────────────────────────────────────────
app.get("/webhook", (req, res) => {
  const mode      = req.query["hub.mode"];
  const token     = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    console.log("✅ Webhook verified");
    return res.status(200).send(challenge);
  }
  console.warn("❌ Webhook verification failed");
  res.sendStatus(403);
});

// ── 2. הודעות נכנסות (POST) ───────────────────────────────────────────────────
app.post("/webhook", async (req, res) => {
  res.sendStatus(200); // תגובה מיידית למטא

  try {
    const body = req.body;
    if (body?.object !== "whatsapp_business_account") return;

    const entries = body?.entry || [];
    for (const entry of entries) {
      for (const change of entry?.changes || []) {
        const value    = change?.value;
        const messages = value?.messages || [];
        const contacts = value?.contacts || [];

        for (const message of messages) {
          const contact = contacts.find(c => c.wa_id === message.from);
          await handleIncomingMessage(message, contact).catch(err =>
            console.error(`❌ Handler error [${message.from}]:`, err.message)
          );
        }
      }
    }
  } catch (err) {
    console.error("❌ Webhook parse error:", err.message);
  }
});

// ── 3. Health check ───────────────────────────────────────────────────────────
app.get("/health", (_req, res) => res.json({ status: "ok", bot: "דירהבוט", time: new Date() }));

// ── 4. Cron — מחיקת נכסים ישנים (פעם ביום) ──────────────────────────────────
function startDailyCron() {
  const MS_PER_DAY = 24 * 60 * 60 * 1000;
  const runExpiry  = async () => {
    try {
      const count = await expireOldProperties();
      console.log(`⏰ Daily cron: ${count} נכסים פגי תוקף`);
    } catch (err) {
      console.error("⏰ Cron error:", err.message);
    }
  };
  runExpiry(); // הרצה מיד בעת אתחול
  setInterval(runExpiry, MS_PER_DAY);
}

app.listen(PORT, () => {
  console.log(`🚀 דירהבוט רץ על פורט ${PORT}`);
  startDailyCron();
});
