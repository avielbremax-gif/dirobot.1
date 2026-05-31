// ═══════════════════════════════════════════════════════════════════════════════
//  airtableService.js — כל פעולות Airtable של דירבוט
//  טבלאות: משתמשים | נכסים | קונים
// ═══════════════════════════════════════════════════════════════════════════════
const Airtable = require("airtable");

const base = new Airtable({ apiKey: process.env.AIRTABLE_API_KEY })
  .base(process.env.AIRTABLE_BASE_ID);

const T = {
  USERS:      process.env.AIRTABLE_USERS_TABLE      || "משתמשים",
  PROPERTIES: process.env.AIRTABLE_PROPERTIES_TABLE || "נכסים",
  LEADS:      process.env.AIRTABLE_LEADS_TABLE      || "קונים",
};

// ── helper: select first match ────────────────────────────────────────────────
function selectOne(table, formula, fields) {
  return new Promise((resolve, reject) => {
    const results = [];
    base(table).select({ filterByFormula: formula, maxRecords: 1, fields })
      .eachPage(
        (records, next) => { records.forEach(r => results.push(r)); next(); },
        err => err ? reject(err) : resolve(results[0] || null)
      );
  });
}

function selectMany(table, formula, fields, sort, max) {
  return new Promise((resolve, reject) => {
    const results = [];
    const opts = { filterByFormula: formula, fields };
    if (sort)  opts.sort      = sort;
    if (max)   opts.maxRecords = max;
    base(table).select(opts)
      .eachPage(
        (records, next) => { records.forEach(r => results.push({ id: r.id, ...r.fields })); next(); },
        err => err ? reject(err) : resolve(results)
      );
  });
}

function createRecord(table, fields) {
  return new Promise((resolve, reject) =>
    base(table).create([{ fields }], (err, recs) => err ? reject(err) : resolve(recs[0]))
  );
}

function updateRecord(table, recordId, fields) {
  return new Promise((resolve, reject) =>
    base(table).update([{ id: recordId, fields }], (err, recs) => err ? reject(err) : resolve(recs[0]))
  );
}

// ══════════════════════════════════════════════════════════════════════════════
//  USERS
// ══════════════════════════════════════════════════════════════════════════════

async function getUser(phone) {
  return selectOne(T.USERS,
    `{טלפון} = "${phone}"`,
    ["טלפון","שם מלא","סוג משתמש","תאריך הרשמה","סטטוס מנוי","נכסים שהועלו"]
  );
}

async function createUser(phone, fullName, userType) {
  return createRecord(T.USERS, {
    "טלפון":            phone,
    "שם מלא":           fullName || "",
    "סוג משתמש":        userType,   // קונה / מוכר / מתווך
    "תאריך הרשמה":      new Date().toISOString().split("T")[0],
    "סטטוס מנוי":       "חינם",
    "נכסים שהועלו":     0,
  });
}

async function upgradeUserToPremium(phone) {
  const user = await getUser(phone);
  if (!user) return null;
  return updateRecord(T.USERS, user.id, { "סטטוס מנוי": "פרימיום" });
}

async function incrementPropertyCount(phone) {
  const user = await getUser(phone);
  if (!user) return null;
  const current = Number(user.fields["נכסים שהועלו"] || 0);
  return updateRecord(T.USERS, user.id, { "נכסים שהועלו": current + 1 });
}

// ══════════════════════════════════════════════════════════════════════════════
//  PROPERTIES
// ══════════════════════════════════════════════════════════════════════════════

async function searchAirtable({ city, budget, rooms, propertyType, parking, balcony }) {
  const filters = [`{פעיל} = TRUE()`];
  if (city)         filters.push(`SEARCH("${city}", {עיר}) > 0`);
  if (budget)       filters.push(`{מחיר} <= ${Number(budget)}`);
  if (rooms)        filters.push(`{חדרים} >= ${Number(rooms)}`);
  if (propertyType) filters.push(`{סוג_הנכס} = "${propertyType}"`);
  if (balcony === "כן") filters.push(`{מרפסת} = "כן"`);
  if (parking === "כן")      filters.push(`{חניה} = "כן"`);
  if (parking === "עדיפות")  filters.push(`OR({חניה}="כן",{חניה}="עדיפות")`);

  return selectMany(
    T.PROPERTIES,
    `AND(${filters.join(",")})`,
    ["עיר","שכונה","רחוב","מחיר","חדרים","מרפסת","חניה","סוג_הנכס","תאור",
     "שם_איש_קשר","טלפון_יצירת_קשר","כתובת_הקישור_של_תמונות","תמונות"],
    [{ field: "מחיר", direction: "asc" }],
    3
  );
}

async function createProperty(fields) {
  const airtableFields = {
    "שם_איש_קשר":              fields.sellerName    || "",
    "טלפון_יצירת_קשר":         fields.phone         || "",
    "רחוב":                    fields.address       || "",
    "עיר":                     fields.city          || "",
    "שכונה":                   fields.neighborhood  || "",
    "מחיר":                    Number(fields.price) || 0,
    "חדרים":                   fields.rooms         || "",
    "סוג_הנכס":                fields.propertyType  || "דירה",
    "תאור":                    fields.description   || "",
    "מרפסת":                   fields.balcony       || "לא",
    "חניה":                    fields.parking       || "לא צריך",
    "סטטוס":                   "ממתין לאישור",
    "פעיל":                    false,
    "תאריך יצירה":             new Date().toISOString().split("T")[0],
  };
  // תמונות: מערך של { url } שהורדנו ממטא
  if (fields.images && fields.images.length > 0) {
    airtableFields["תמונות"] = fields.images.map(url => ({ url }));
  }
  return createRecord(T.PROPERTIES, airtableFields);
}

async function getUserProperties(phone) {
  return selectMany(
    T.PROPERTIES,
    `AND({טלפון_יצירת_קשר}="${phone}",{פעיל}=TRUE())`,
    ["עיר","שכונה","רחוב","סוג_הנכס","מחיר","חדרים","סטטוס"],
    [{ field: "תאריך יצירה", direction: "desc" }],
    10
  );
}

async function deactivateProperty(recordId) {
  return updateRecord(T.PROPERTIES, recordId, {
    "פעיל":   false,
    "סטטוס": "לא רלוונטי / נמכר",
  });
}

// Cron: מסמן נכסים ישנים מ-120 יום כ"פג תוקף"
async function expireOldProperties() {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 120);
  const cutoffStr = cutoff.toISOString().split("T")[0];

  const old = await selectMany(
    T.PROPERTIES,
    `AND({פעיל}=TRUE(), IS_BEFORE({תאריך יצירה}, "${cutoffStr}"))`,
    ["תאריך יצירה"],
    null, 100
  );

  for (const prop of old) {
    await updateRecord(T.PROPERTIES, prop.id, {
      "פעיל":   false,
      "סטטוס": "פג תוקף",
    });
  }
  console.log(`⏰ Cron: ${old.length} נכסים סומנו כפגי תוקף`);
  return old.length;
}

// ══════════════════════════════════════════════════════════════════════════════
//  LEADS (קונים שלא נמצאו להם נכסים)
// ══════════════════════════════════════════════════════════════════════════════

async function saveLead({ city, budget, rooms, propertyType, balcony, parking, roomsLabel }, phone) {
  return createRecord(T.LEADS, {
    "טלפון":      phone,
    "עיר":        city          || "",
    "תקציב":      Number(budget) || 0,
    "חדרים":      roomsLabel    || String(rooms) || "",
    "סוג_הנכס":   propertyType  || "",
    "מרפסת":      balcony       || "",
    "חניה":       parking       || "",
    "סטטוס":      "חדש",
    "שלב":        "חיפוש פעיל",
    "חותמת זמן":  new Date().toISOString(),
  });
}

module.exports = {
  getUser, createUser, upgradeUserToPremium, incrementPropertyCount,
  searchAirtable, createProperty, getUserProperties, deactivateProperty, expireOldProperties,
  saveLead,
};
