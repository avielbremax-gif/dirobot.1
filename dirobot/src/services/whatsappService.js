// ═══════════════════════════════════════════════════════════════════════════════
//  whatsappService.js — שליחת הודעות Meta WhatsApp Cloud API
// ═══════════════════════════════════════════════════════════════════════════════
const axios = require("axios");

const BASE_URL = () =>
  `https://graph.facebook.com/v19.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;

const headers = () => ({
  Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}`,
  "Content-Type": "application/json",
});

async function sendPayload(payload) {
  try {
    const res = await axios.post(BASE_URL(), payload, { headers: headers() });
    return res.data;
  } catch (err) {
    console.error("❌ WA API error:", err.response?.data ?? err.message);
    throw err;
  }
}

// ── טקסט ─────────────────────────────────────────────────────────────────────
async function sendText(to, text) {
  return sendPayload({
    messaging_product: "whatsapp", to,
    type: "text",
    text: { body: text, preview_url: false },
  });
}

// ── תפריט ברוכים הבאים ───────────────────────────────────────────────────────
async function sendWelcomeMenu(to) {
  return sendPayload({
    messaging_product: "whatsapp", to,
    type: "interactive",
    interactive: {
      type: "list",
      header: { type: "text", text: "🏙️ דירהבוט — הבוט החכם לנדל״ן" },
      body:   { text: "ברוכים הבאים! 👋\nבחר את האפשרות המתאימה לך:" },
      footer: { text: "Dirabot © 2025" },
      action: {
        button: "פתח תפריט",
        sections: [{
          title: "מה תרצה לעשות?",
          rows: [
            { id: "MENU_BUYER",  title: "🔍 אני קונה",    description: "חיפוש נכס לקנייה" },
            { id: "MENU_SELLER", title: "🏠 אני מוכר",    description: "פרסום נכס למכירה" },
            { id: "MENU_BROKER", title: "🤝 אני מתווך",   description: "פרסום נכסים מרובים" },
          ],
        }],
      },
    },
  });
}

// ── תפריט ניהול (מוכר/מתווך חוזרים) ─────────────────────────────────────────
async function sendSellerMenu(to) {
  return sendPayload({
    messaging_product: "whatsapp", to,
    type: "interactive",
    interactive: {
      type: "list",
      header: { type: "text", text: "🏠 תפריט מוכר / מתווך" },
      body:   { text: "מה תרצה לעשות?" },
      action: {
        button: "בחר פעולה",
        sections: [{
          title: "פעולות",
          rows: [
            { id: "SELLER_UPLOAD",     title: "➕ העלאת נכס חדש" },
            { id: "SELLER_MY_PROPS",   title: "❌ הדירות שלי",      description: "הסרה / עריכה" },
          ],
        }],
      },
    },
  });
}

// ── כפתורים (עד 3) ───────────────────────────────────────────────────────────
async function sendButtons(to, bodyText, buttons) {
  return sendPayload({
    messaging_product: "whatsapp", to,
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: bodyText },
      action: {
        buttons: buttons.slice(0, 3).map(b => ({
          type: "reply",
          reply: { id: b.id, title: b.title.substring(0, 20) },
        })),
      },
    },
  });
}

// ── רשימה (עד 10 פריטים) ─────────────────────────────────────────────────────
async function sendList(to, bodyText, buttonLabel, sections) {
  return sendPayload({
    messaging_product: "whatsapp", to,
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: bodyText },
      action: {
        button: buttonLabel || "בחר",
        sections: sections.map(s => ({
          title: s.title,
          rows: s.rows.map(r => ({
            id: r.id,
            title: r.title.substring(0, 24),
            description: (r.description || "").substring(0, 72),
          })),
        })),
      },
    },
  });
}

// ── הודעת תשלום ביט ──────────────────────────────────────────────────────────
async function sendPaymentMessage(to, type) {
  const prices = {
    single: { label: "העלאת דירה בודדת", price: process.env.PRICE_SINGLE_LISTING || 100 },
    pack10: { label: "חבילת 10 דירות",   price: process.env.PRICE_BROKER_10      || 700 },
    buyer:  { label: "מנוי חודשי קונה",  price: process.env.PRICE_BUYER_MONTHLY  || 100 },
  };
  const p = prices[type];
  const bitPhone = process.env.BIT_PHONE_NUMBER || "050-0000000";
  const bitLink  = process.env.BIT_LINK         || "";

  const text = [
    `💳 *תשלום: ${p.label} — ₪${p.price}*`,
    ``,
    `1️⃣ שלח ${p.price} ₪ בביט למספר: *${bitPhone}*`,
    bitLink ? `🔗 או לחץ: ${bitLink}` : "",
    ``,
    `2️⃣ לאחר ביצוע ההעברה — *שלח כאן צילום מסך של אישור הביט*`,
    ``,
    `✅ לאחר אישור ידני, הגישה תיפתח לך אוטומטית!`,
  ].filter(l => l !== "").join("\n");

  return sendText(to, text);
}

// ── שליחת התראה למנהל ────────────────────────────────────────────────────────
async function notifyAdmin(text) {
  const admin = process.env.ADMIN_WHATSAPP;
  if (!admin) return;
  return sendText(admin, text);
}

module.exports = {
  sendText, sendWelcomeMenu, sendSellerMenu,
  sendButtons, sendList,
  sendPaymentMessage, notifyAdmin,
};
