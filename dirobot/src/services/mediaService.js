// ═══════════════════════════════════════════════════════════════════════════════
//  mediaService.js — הורדת תמונות ממטא והעלאה לאירטבל
// ═══════════════════════════════════════════════════════════════════════════════
const axios = require("axios");

const META_TOKEN = () => process.env.WHATSAPP_ACCESS_TOKEN;

// ── שלב 1: קבל URL להורדה מ-Meta (לפי media_id) ─────────────────────────────
async function getMediaUrl(mediaId) {
  const res = await axios.get(
    `https://graph.facebook.com/v19.0/${mediaId}`,
    { headers: { Authorization: `Bearer ${META_TOKEN()}` } }
  );
  return res.data.url; // URL זמני, פג תוקף תוך שעות
}

// ── שלב 2: הורד את התמונה כ-buffer ──────────────────────────────────────────
async function downloadMedia(mediaUrl) {
  const res = await axios.get(mediaUrl, {
    headers: { Authorization: `Bearer ${META_TOKEN()}` },
    responseType: "arraybuffer",
  });
  return {
    buffer:      Buffer.from(res.data),
    contentType: res.headers["content-type"] || "image/jpeg",
  };
}

// ── שלב 3: העלה ל-Airtable כ-attachment (דרך URL ציבורי) ────────────────────
// אירטבל לא מקבל buffer ישיר — הוא מקבל URL ציבורי.
// הפתרון: נחזיר את ה-URL של מטא כל עוד הוא קיים,
// ואת הבאפר נשמור רק אם צריך hosting עצמי.
// לצורך MVP — URL של מטא מספיק ל-Airtable (שמוריד אותו לשרתיו).
async function downloadAndGetUrl(mediaId) {
  const url = await getMediaUrl(mediaId);
  return url; // Airtable יוריד ממנו בעצמו בעת יצירת הרשומה
}

// ── עיבוד מערך תמונות מהודעת Meta ───────────────────────────────────────────
// message.images = [{ id: "...", mime_type: "image/jpeg" }, ...]
async function processIncomingImages(imageIds) {
  const urls = [];
  for (const id of imageIds.slice(0, 5)) { // מקסימום 5 תמונות
    try {
      const url = await downloadAndGetUrl(id);
      urls.push(url);
    } catch (err) {
      console.error(`❌ Failed to get media URL for ${id}:`, err.message);
    }
  }
  return urls;
}

module.exports = { processIncomingImages, getMediaUrl };
