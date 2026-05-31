// ═══════════════════════════════════════════════════════════════════════════════
//  businessRules.js — כללי עסק: מגבלות, פייוול, הרשאות
// ═══════════════════════════════════════════════════════════════════════════════

// תאריך סיום תקופת ההשקה החינמית (מגיע מה-.env)
const LAUNCH_FREE_UNTIL = new Date(process.env.LAUNCH_FREE_UNTIL || "2025-07-20");
const BUYER_FREE_DAYS   = parseInt(process.env.BUYER_FREE_DAYS   || "5", 10);

// ── האם אנחנו בתוך תקופת ההשקה? ─────────────────────────────────────────────
function isLaunchPeriod() {
  return new Date() < LAUNCH_FREE_UNTIL;
}

// ── האם קונה עדיין בחלון החינמי (5 ימים)? ───────────────────────────────────
function isBuyerInFreeTrial(registrationDateStr) {
  if (!registrationDateStr) return true;
  const reg   = new Date(registrationDateStr);
  const diff  = (Date.now() - reg.getTime()) / (1000 * 60 * 60 * 24);
  return diff <= BUYER_FREE_DAYS;
}

// ── האם מוכר יכול להעלות נכס נוסף? ─────────────────────────────────────────
function canSellerUpload(user) {
  if (isLaunchPeriod()) return { allowed: true };
  const uploaded = Number(user?.fields?.["נכסים שהועלו"] || 0);
  if (uploaded >= 1) {
    return {
      allowed: false,
      reason: "חשבון מוכר מאפשר העלאת דירה אחת בלבד.\nלמעבר למסלול מתווך ולהעלאות נוספות — צור קשר עם התמיכה. 📞",
    };
  }
  return { allowed: true };
}

// ── האם מתווך יכול להעלות? ───────────────────────────────────────────────────
function canBrokerUpload(user) {
  if (isLaunchPeriod()) return { allowed: true };
  const status = user?.fields?.["סטטוס מנוי"] || "חינם";
  if (status === "פרימיום") return { allowed: true };
  return {
    allowed: false,
    reason: "paywall", // הבוט יציג מסך תשלום
  };
}

// ── האם קונה רואה מספר טלפון? ────────────────────────────────────────────────
function buyerCanSeePhone(user) {
  if (isLaunchPeriod()) return true;
  const status = user?.fields?.["סטטוס מנוי"] || "חינם";
  if (status === "פרימיום") return true;
  const reg = user?.fields?.["תאריך הרשמה"];
  return isBuyerInFreeTrial(reg);
}

module.exports = { isLaunchPeriod, isBuyerInFreeTrial, canSellerUpload, canBrokerUpload, buyerCanSeePhone };
