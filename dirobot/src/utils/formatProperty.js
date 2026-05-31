// ═══════════════════════════════════════════════════════════════════════════════
//  formatProperty.js — עיצוב כרטיס נכס לוואטסאפ
// ═══════════════════════════════════════════════════════════════════════════════

function formatPropertyCard(property, index, showPhone = true) {
  const price    = Number(property["מחיר"] || 0).toLocaleString("he-IL");
  const location = [property["רחוב"], property["שכונה"], property["עיר"]]
    .filter(Boolean).join(", ");

  const lines = [
    `━━━━━━━━━━━━━━━━━━━━`,
    `🏡 *נכס מספר ${index + 1}*`,
    `━━━━━━━━━━━━━━━━━━━━`,
    `📍 ${location}`,
    `🛏️  חדרים: ${property["חדרים"] || "—"}`,
    `🏷️  סוג: ${property["סוג_הנכס"] || "דירה"}`,
    `💰 מחיר: ₪${price}`,
  ];

  if (property["מרפסת"]) lines.push(`🌿 מרפסת: ${property["מרפסת"]}`);
  if (property["חניה"])   lines.push(`🚗 חניה: ${property["חניה"]}`);

  if (property["תאור"]) {
    const d = property["תאור"];
    lines.push(`📝 ${d.length > 150 ? d.substring(0, 150) + "..." : d}`);
  }

  if (property["כתובת_הקישור_של_תמונות"]) {
    lines.push(`📸 ${property["כתובת_הקישור_של_תמונות"]}`);
  }

  if (showPhone && property["טלפון_יצירת_קשר"]) {
    lines.push(`📞 *ליצירת קשר: ${property["טלפון_יצירת_קשר"]}*`);
  } else if (!showPhone) {
    lines.push(`🔒 _מספר הטלפון זמין למנויים בלבד_`);
  }

  return lines.join("\n");
}

function formatPropertiesList(properties, showPhone = true) {
  const count  = properties.length;
  const header = `✨ *מצאנו ${count} נכס${count > 1 ? "ים" : ""} מתאים${count > 1 ? "ים" : ""}:*\n`;
  const cards  = properties.map((p, i) => formatPropertyCard(p, i, showPhone)).join("\n\n");
  return header + cards;
}

function formatUserProperties(properties) {
  if (!properties.length) return "לא נמצאו נכסים פעילים שלך במערכת.";
  return properties.map((p, i) => {
    const price = Number(p["מחיר"] || 0).toLocaleString("he-IL");
    const loc   = [p["רחוב"], p["עיר"]].filter(Boolean).join(", ");
    return `${i + 1}. 🏡 ${loc} | ${p["חדרים"]} חדרים | ₪${price}`;
  }).join("\n");
}

module.exports = { formatPropertyCard, formatPropertiesList, formatUserProperties };
