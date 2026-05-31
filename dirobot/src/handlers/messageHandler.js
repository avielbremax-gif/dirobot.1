// ═══════════════════════════════════════════════════════════════════════════════
//  messageHandler.js — מנוע הלוגיקה המרכזי של דירהבוט
// ═══════════════════════════════════════════════════════════════════════════════
const { getSession, setSession }      = require("../utils/sessionManager");
const { formatPropertiesList, formatUserProperties } = require("../utils/formatProperty");
const { isLaunchPeriod, canSellerUpload, canBrokerUpload, buyerCanSeePhone } = require("../utils/businessRules");
const {
  getUser, createUser, incrementPropertyCount,
  searchAirtable, createProperty, getUserProperties, deactivateProperty, saveLead,
} = require("../services/airtableService");
const {
  sendText, sendWelcomeMenu, sendSellerMenu,
  sendButtons, sendList, sendPaymentMessage, notifyAdmin,
} = require("../services/whatsappService");
const { chatWithAgent, classifyIntent, LISTING_SYSTEM_PROMPT, LISTING_TOOLS } = require("../services/openaiService");
const { processIncomingImages } = require("../services/mediaService");

// ── קבועים ───────────────────────────────────────────────────────────────────
const B = {
  // תפריט
  BUYER: "MENU_BUYER", SELLER: "MENU_SELLER", BROKER: "MENU_BROKER",
  // סוג נכס
  TYPE_APT:"TYPE_דירה", TYPE_DUP:"TYPE_דופלקס",
  TYPE_GRD:"TYPE_דירה גן", TYPE_VIL:"TYPE_וילה", TYPE_ANY:"TYPE_לא משנה",
  // חדרים
  R12:"ROOMS_1-2", R3:"ROOMS_3", R4:"ROOMS_4+", RPH:"ROOMS_פנטהאוז",
  // חניה
  PY:"PARK_כן", PP:"PARK_עדיפות", PN:"PARK_לא צריך",
  // מרפסת
  BY:"BALC_כן", BN:"BALC_לא", BA:"BALC_לא משנה",
  // שמירת חיפוש
  SAVE_Y:"SAVE_YES", SAVE_N:"SAVE_NO",
  // מוכר
  UPLOAD:"SELLER_UPLOAD", MY_PROPS:"SELLER_MY_PROPS",
  // תשלום
  PAY_SINGLE:"PAY_SINGLE", PAY_10:"PAY_10", PAY_BUYER:"PAY_BUYER",
  // הסרת נכס (prefix)
  REMOVE_PREFIX: "REMOVE_",
  // כללי
  RESTART:"RESTART", BACK:"BACK",
};

const ROOMS_MAP = {
  [B.R12]:  { label:"1-2", min:1 },
  [B.R3]:   { label:"3",   min:3 },
  [B.R4]:   { label:"4+",  min:4 },
  [B.RPH]:  { label:"פנטהאוז", min:4, forceType:"פנטהאוז" },
};

// ═════════════════════════════════════════════════════════════════════════════
//  ENTRY POINT
// ═════════════════════════════════════════════════════════════════════════════
async function handleIncomingMessage(message, contact) {
  const userId  = message.from;
  const session = getSession(userId);
  const { text, buttonId, imageIds } = extractInput(message);

  // תמיד RESTART בכל שלב
  if (buttonId === B.RESTART || buttonId === B.BACK) return goWelcome(userId, session);

  console.log(`📩 [${userId}] phase=${session.phase} btn=${buttonId} img=${imageIds.length} txt="${text?.substring(0,40)}"`);

  switch (session.phase) {
    // ── כניסה ראשונה / תפריט ──────────────────────────────────────────────
    case "WELCOME":           return handleWelcome(userId, text, buttonId, session);
    case "ONBOARD_NAME":      return handleOnboardName(userId, text, session);

    // ── קונה ──────────────────────────────────────────────────────────────
    case "BUYER_CITY":        return handleBuyerCity(userId, text, session);
    case "BUYER_ROOMS":       return handleBuyerRooms(userId, buttonId, session);
    case "BUYER_TYPE":        return handleBuyerType(userId, buttonId, session);
    case "BUYER_BUDGET":      return handleBuyerBudget(userId, text, session);
    case "BUYER_BALCONY":     return handleBuyerBalcony(userId, buttonId, session);
    case "BUYER_PARKING":     return handleBuyerParking(userId, buttonId, session);
    case "BUYER_SAVE":        return handleBuyerSave(userId, buttonId, text, session);

    // ── מוכר / מתווך ──────────────────────────────────────────────────────
    case "SELLER_MENU":       return handleSellerMenu(userId, buttonId, session);
    case "SELLER_MY_PROPS":   return handleMyProperties(userId, buttonId, session);
    case "LISTING_ROOMS":     return handleListingRooms(userId, buttonId, session);
    case "LISTING_TYPE":      return handleListingType(userId, buttonId, session);
    case "LISTING_PARKING":   return handleListingParking(userId, buttonId, session);
    case "LISTING_CHAT":      return handleListingChat(userId, text, session);
    case "LISTING_PHOTOS":    return handleListingPhotos(userId, text, imageIds, session);

    // ── תשלום ─────────────────────────────────────────────────────────────
    case "AWAIT_PAYMENT":     return handlePaymentProof(userId, imageIds, session);

    default:                  return goWelcome(userId, session);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
//  ONBOARDING — כניסה ראשונה או תפריט
// ═════════════════════════════════════════════════════════════════════════════
async function handleWelcome(userId, text, buttonId, session) {
  // בדוק אם משתמש קיים
  const user = await getUser(userId);

  // משתמש קיים שחוזר → תפריט מתאים
  if (user) {
    session.userType = user.fields["סוג משתמש"];
    session.userName = user.fields["שם מלא"] || "";

    let intent = null;
    if (buttonId === B.BUYER)  intent = "BUYER";
    if (buttonId === B.SELLER) intent = "SELLER";
    if (buttonId === B.BROKER) intent = "BROKER";
    if (!intent && text) intent = await classifyIntent(text);

    if (intent === "BUYER")            return startBuyerFlow(userId, session, user);
    if (intent === "SELLER" || intent === "BROKER") return startSellerFlow(userId, session, user, intent);
    return sendWelcomeMenu(userId);
  }

  // משתמש חדש → הרשמה
  let userType = null;
  if (buttonId === B.BUYER)  userType = "קונה";
  if (buttonId === B.SELLER) userType = "מוכר";
  if (buttonId === B.BROKER) userType = "מתווך";
  if (!userType && text) {
    const i = await classifyIntent(text);
    if (i === "BUYER")  userType = "קונה";
    if (i === "SELLER") userType = "מוכר";
    if (i === "BROKER") userType = "מתווך";
  }
  if (!userType) return sendWelcomeMenu(userId);

  session.pendingUserType = userType;
  session.phase = "ONBOARD_NAME";
  setSession(userId, session);
  await sendText(userId, `ברוך הבא לדירהבוט! 🏡\n\nכדי להתחיל, מה *שמך המלא*?`);
}

async function handleOnboardName(userId, text, session) {
  if (!text || text.length < 2) return sendText(userId, "אנא הקלד את שמך המלא.");
  const userType = session.pendingUserType || "קונה";
  const user = await createUser(userId, text.trim(), userType);
  session.userName = text.trim();
  session.userType = userType;

  await sendText(userId, `תודה, *${session.userName}*! 👋\nנרשמת בהצלחה כ${userType}.`);

  if (userType === "קונה")    return startBuyerFlow(userId, session, user);
  return startSellerFlow(userId, session, user, userType === "מתווך" ? "BROKER" : "SELLER");
}

// ═════════════════════════════════════════════════════════════════════════════
//  BUYER FLOW
// ═════════════════════════════════════════════════════════════════════════════
async function startBuyerFlow(userId, session, user) {
  session.phase   = "BUYER_CITY";
  session.params  = {};
  session.user    = user?.fields || {};
  setSession(userId, session);
  await sendText(userId, `🔍 *חיפוש נכס*\n\n📍 באיזו *עיר* אתה מחפש?\n_(הקלד את שם העיר)_`);
}

async function handleBuyerCity(userId, text, session) {
  if (!text || text.length < 2) return sendText(userId, "אנא הקלד שם עיר.");
  session.params.city = text.trim();
  session.phase = "BUYER_ROOMS";
  setSession(userId, session);
  await sendButtons(userId,
    `✅ *${session.params.city}*\n\n🛏️ *כמה חדרים?*`,
    [{ id:B.R12, title:"🛏️ 1-2 חדרים" }, { id:B.R3, title:"🛏️ 3 חדרים" }, { id:B.R4, title:"🛏️ 4+ חדרים" }]
  );
  await sendButtons(userId, "או:", [{ id:B.RPH, title:"🏙️ פנטהאוז" }]);
}

async function handleBuyerRooms(userId, buttonId, session) {
  const chosen = ROOMS_MAP[buttonId];
  if (!chosen) return;
  session.params.rooms     = chosen.min;
  session.params.roomsLabel = chosen.label;
  if (chosen.forceType) {
    session.params.propertyType = chosen.forceType;
    session.phase = "BUYER_BUDGET";
    setSession(userId, session);
    return sendText(userId, `✅ פנטהאוז\n\n💰 *מה התקציב המקסימלי?*\n_(ספרות בלבד, לדוגמה: 3500000)_`);
  }
  session.phase = "BUYER_TYPE";
  setSession(userId, session);
  await sendList(userId,
    `✅ *${chosen.label} חדרים*\n\n🏷️ *איזה סוג נכס?*`,
    "בחר סוג",
    [{ title: "סוג הנכס", rows: [
      { id:B.TYPE_APT, title:"🏢 דירה" },
      { id:B.TYPE_DUP, title:"🏠 דופלקס" },
      { id:B.TYPE_GRD, title:"🌿 דירה גן" },
      { id:B.TYPE_VIL, title:"🏡 וילה" },
      { id:B.TYPE_ANY, title:"✨ לא משנה" },
    ]}]
  );
}

async function handleBuyerType(userId, buttonId, session) {
  if (!buttonId?.startsWith("TYPE_")) return;
  const val = buttonId.replace("TYPE_", "");
  session.params.propertyType = val === "לא משנה" ? null : val;
  session.phase = "BUYER_BUDGET";
  setSession(userId, session);
  await sendText(userId, `✅ *${val}*\n\n💰 *מה התקציב המקסימלי?*\n_(ספרות בלבד, לדוגמה: 2500000)_`);
}

async function handleBuyerBudget(userId, text, session) {
  const budget = Number((text || "").replace(/[,\s]/g, ""));
  if (!budget || budget < 100000) return sendText(userId, "אנא הקלד סכום תקין. לדוגמה: 2500000");
  session.params.budget = budget;
  session.phase = "BUYER_BALCONY";
  setSession(userId, session);
  await sendButtons(userId,
    `✅ *תקציב: ₪${budget.toLocaleString("he-IL")}*\n\n🌿 *מרפסת?*`,
    [{ id:B.BY, title:"✅ כן, חייב" }, { id:B.BN, title:"❌ לא צריך" }, { id:B.BA, title:"🤷 לא משנה" }]
  );
}

async function handleBuyerBalcony(userId, buttonId, session) {
  if (!buttonId?.startsWith("BALC_")) return;
  session.params.balcony = buttonId === B.BA ? null : buttonId.replace("BALC_","");
  session.phase = "BUYER_PARKING";
  setSession(userId, session);
  await sendButtons(userId,
    `🚗 *חניה?*`,
    [{ id:B.PY, title:"✅ כן, חייב" }, { id:B.PP, title:"👍 עדיפות" }, { id:B.PN, title:"🤷 לא צריך" }]
  );
}

async function handleBuyerParking(userId, buttonId, session) {
  if (!buttonId?.startsWith("PARK_")) return;
  session.params.parking = buttonId === B.PN ? null : buttonId.replace("PARK_","");
  setSession(userId, session);

  // סיכום
  const p = session.params;
  const sum = [
    `🔍 *מחפש עבורך:*`,
    `📍 עיר: ${p.city}`,
    `🛏️ חדרים: ${p.roomsLabel}+`,
    p.propertyType ? `🏷️ סוג: ${p.propertyType}` : null,
    `💰 תקציב: ₪${Number(p.budget).toLocaleString("he-IL")}`,
    p.balcony ? `🌿 מרפסת: ${p.balcony}` : null,
    p.parking ? `🚗 חניה: ${p.parking}` : null,
    `\n⏳ מחפש...`,
  ].filter(Boolean).join("\n");
  await sendText(userId, sum);

  try {
    const results = await searchAirtable(p);
    const user    = await getUser(userId);
    const showPhone = buyerCanSeePhone(user);

    if (results.length > 0) {
      await sendText(userId, formatPropertiesList(results, showPhone));
      if (!showPhone) {
        await sendPaymentMessage(userId, "buyer");
        session.phase = "AWAIT_PAYMENT";
        session.pendingPaymentType = "buyer";
        setSession(userId, session);
        return;
      }
      await sendButtons(userId, "רוצה לחפש שוב?", [{ id:B.RESTART, title:"🔄 חיפוש חדש" }]);
      session.phase = "WELCOME";
    } else {
      session.phase = "BUYER_SAVE";
      await sendButtons(userId,
        "😔 לא מצאנו נכסים מתאימים כרגע.\nהאם לשמור את הדרישות ולעדכן אותך?",
        [{ id:B.SAVE_Y, title:"✅ כן, שמור" }, { id:B.SAVE_N, title:"❌ לא תודה" }]
      );
    }
  } catch (err) {
    console.error("search error:", err.message);
    await sendText(userId, "שגיאה בחיפוש. אנא נסה שוב.");
    session.phase = "WELCOME";
  }
  setSession(userId, session);
}

async function handleBuyerSave(userId, buttonId, text, session) {
  if (buttonId === B.SAVE_Y || /כן|שמור/i.test(text || "")) {
    try {
      await saveLead(session.params, userId);
      await sendText(userId, "✅ נשמר! נעדכן אותך כשנכס מתאים יתווסף. 🏡");
    } catch(e) { console.error(e.message); }
  } else {
    await sendText(userId, "בסדר! אנחנו כאן. 😊");
  }
  return goWelcome(userId, session);
}

// ═════════════════════════════════════════════════════════════════════════════
//  SELLER / BROKER FLOW
// ═════════════════════════════════════════════════════════════════════════════
async function startSellerFlow(userId, session, user, intentType) {
  session.phase    = "SELLER_MENU";
  session.userType = intentType === "BROKER" ? "מתווך" : "מוכר";
  session.params   = {};
  session.user     = user?.fields || {};
  setSession(userId, session);
  await sendSellerMenu(userId);
}

async function handleSellerMenu(userId, buttonId, session) {
  if (buttonId === B.UPLOAD)    return startListingUpload(userId, session);
  if (buttonId === B.MY_PROPS)  return showMyProperties(userId, session);
  await sendSellerMenu(userId);
}

// ── העלאת נכס ─────────────────────────────────────────────────────────────
async function startListingUpload(userId, session) {
  const user = await getUser(userId);
  const isBroker = session.userType === "מתווך" || user?.fields?.["סוג משתמש"] === "מתווך";

  // בדיקת הרשאות
  const check = isBroker ? canBrokerUpload(user) : canSellerUpload(user);
  if (!check.allowed) {
    if (check.reason === "paywall") {
      await sendButtons(userId,
        `🔒 *נדרש מנוי להעלאת נכסים נוספים*\nבחר חבילה:`,
        [
          { id:B.PAY_SINGLE, title:`💳 דירה בודדת — ₪${process.env.PRICE_SINGLE_LISTING||100}` },
          { id:B.PAY_10,     title:`💳 10 דירות — ₪${process.env.PRICE_BROKER_10||700}` },
        ]
      );
      session.phase = "AWAIT_PAYMENT";
      setSession(userId, session);
      return;
    }
    return sendText(userId, check.reason);
  }

  // מתחיל איסוף נכס
  session.phase   = "LISTING_ROOMS";
  session.params  = { phone: userId };
  setSession(userId, session);

  await sendButtons(userId,
    `🏠 *העלאת נכס חדש*\n\n🛏️ *כמה חדרים בנכס?*`,
    [{ id:B.R12, title:"🛏️ 1-2" }, { id:B.R3, title:"🛏️ 3" }, { id:B.R4, title:"🛏️ 4+" }]
  );
  await sendButtons(userId, "או:", [{ id:B.RPH, title:"🏙️ פנטהאוז" }]);
}

async function handleListingRooms(userId, buttonId, session) {
  const chosen = ROOMS_MAP[buttonId];
  if (!chosen) return;
  session.params.rooms     = chosen.label;
  session.params.roomsMin  = chosen.min;
  if (chosen.forceType) session.params.propertyType = chosen.forceType;
  session.phase = chosen.forceType ? "LISTING_PARKING" : "LISTING_TYPE";
  setSession(userId, session);

  if (chosen.forceType) {
    return sendButtons(userId, `🚗 *חניה?*`,
      [{ id:B.PY, title:"✅ כן" }, { id:B.PP, title:"👍 עדיפות" }, { id:B.PN, title:"❌ לא צריך" }]
    );
  }
  await sendList(userId, `✅ *${chosen.label} חדרים*\n\n🏷️ *סוג הנכס?*`, "בחר",
    [{ title:"סוג", rows:[
      {id:B.TYPE_APT,title:"🏢 דירה"},{id:B.TYPE_DUP,title:"🏠 דופלקס"},
      {id:B.TYPE_GRD,title:"🌿 דירה גן"},{id:B.TYPE_VIL,title:"🏡 וילה"},
    ]}]
  );
}

async function handleListingType(userId, buttonId, session) {
  if (!buttonId?.startsWith("TYPE_")) return;
  session.params.propertyType = buttonId.replace("TYPE_","");
  session.phase = "LISTING_PARKING";
  setSession(userId, session);
  await sendButtons(userId, `🚗 *חניה?*`,
    [{ id:B.PY, title:"✅ כן" }, { id:B.PP, title:"👍 עדיפות" }, { id:B.PN, title:"❌ לא צריך" }]
  );
}

async function handleListingParking(userId, buttonId, session) {
  if (!buttonId?.startsWith("PARK_")) return;
  session.params.parking = buttonId.replace("PARK_","");
  session.phase = "LISTING_CHAT";
  setSession(userId, session);
  await sendText(userId,
    `✅ ${session.params.propertyType || ""} | ${session.params.rooms} חדרים | חניה: ${session.params.parking}\n\nעכשיו אספר לי יותר על הנכס.\n\n*מה שמך המלא?*`
  );
}

async function handleListingChat(userId, text, session) {
  if (!text) return;
  session.history = session.history || [];
  session.history.push({ role: "user", content: text });

  const { reply, functionCall } = await chatWithAgent(
    session.history, LISTING_SYSTEM_PROMPT, LISTING_TOOLS
  );

  if (functionCall?.name === "extractListingParams") {
    const merged = { ...session.params, ...functionCall.args };
    session.params = merged;
    session.phase  = "LISTING_PHOTOS";
    setSession(userId, session);
    await sendText(userId,
      `✅ *פרטי הנכס נקלטו!*\n\n📸 *שלח כעת עד 5 תמונות של הנכס ישירות בצ'אט.*\n_(שלח תמונה אחת או יותר, ולאחר מכן כתוב *"סיום"* להשלמת ההעלאה)_`
    );
    return;
  }

  session.history.push({ role: "assistant", content: reply });
  setSession(userId, session);
  await sendText(userId, reply);
}

async function handleListingPhotos(userId, text, imageIds, session) {
  // אם הגיעו תמונות — שמור אותן
  if (imageIds.length > 0) {
    session.pendingImages = session.pendingImages || [];
    const urls = await processIncomingImages(imageIds);
    session.pendingImages.push(...urls);
    setSession(userId, session);
    const count = session.pendingImages.length;
    await sendText(userId,
      `📸 התקבלו ${count} תמונות.\n${count < 5 ? "שלח תמונות נוספות או כתוב *\"סיום\"* להשלמה." : "הגעת למקסימום (5). כתוב *\"סיום\"* להשלמה."}`
    );
    return;
  }

  // כתב "סיום" → שמור נכס
  if (/סיום|done|finish|ok|אישור/i.test(text || "")) {
    await sendText(userId, "⏳ שומר את הנכס...");
    try {
      const fields = { ...session.params, images: session.pendingImages || [] };
      await createProperty(fields);
      await incrementPropertyCount(userId);
      await sendText(userId,
        `🎉 *הנכס הועלה בהצלחה למאגר דירהבוט!*\n\nנציג יאשר ויפרסם אותו בהקדם.\nתודה! 🏡`
      );
    } catch (err) {
      console.error("createProperty error:", err.message);
      await sendText(userId, "שגיאה בשמירה. אנא נסה שוב.");
    }
    return goWelcome(userId, session);
  }

  await sendText(userId, `שלח תמונות או כתוב *"סיום"* לסיום ההעלאה.`);
}

// ── הנכסים שלי ────────────────────────────────────────────────────────────
async function showMyProperties(userId, session) {
  session.phase = "SELLER_MY_PROPS";
  const props = await getUserProperties(userId);
  session.myProps = props;
  setSession(userId, session);

  if (!props.length) {
    await sendText(userId, "לא נמצאו נכסים פעילים שלך במערכת.");
    return goWelcome(userId, session);
  }

  await sendText(userId, `*הנכסים שלך:*\n\n${formatUserProperties(props)}`);

  // עד 3 כפתורי הסרה (מגבלת וואטסאפ)
  const toShow = props.slice(0, 3);
  await sendButtons(userId,
    "בחר נכס להסרה:",
    toShow.map((p, i) => ({
      id:    `${B.REMOVE_PREFIX}${p.id}`,
      title: `❌ נכס ${i + 1} — ${p["עיר"] || ""}`,
    }))
  );
}

async function handleMyProperties(userId, buttonId, session) {
  if (!buttonId?.startsWith(B.REMOVE_PREFIX)) return showMyProperties(userId, session);
  const recordId = buttonId.replace(B.REMOVE_PREFIX, "");
  try {
    await deactivateProperty(recordId);
    await sendText(userId, "✅ הנכס הוסר בהצלחה מהמאגר.");
  } catch (err) {
    await sendText(userId, "שגיאה בהסרה. נסה שוב.");
  }
  return goWelcome(userId, session);
}

// ═════════════════════════════════════════════════════════════════════════════
//  PAYMENT PROOF
// ═════════════════════════════════════════════════════════════════════════════
async function handlePaymentProof(userId, imageIds, session) {
  if (!imageIds.length) {
    return sendText(userId, "אנא שלח *צילום מסך* של אישור ביט לאחר ביצוע התשלום. 📸");
  }

  await sendText(userId,
    "✅ *צילום המסך התקבל!*\n\nהעברנו אותו למנהל לאישור.\nתוך זמן קצר תקבל אישור ותוכל להתחיל להשתמש במערכת. 🙏"
  );

  // שליחת התראה למנהל
  const urls = await processIncomingImages(imageIds);
  await notifyAdmin(
    `💳 *תשלום ממתין לאישור!*\n\nמשתמש: ${userId}\nסוג: ${session.pendingPaymentType || "לא ידוע"}\n\nלאישור: שנה סטטוס מנוי ל-פרימיום באיירטבל.\nURL תמונה: ${urls[0] || "לא זמין"}`
  );

  session.phase = "WELCOME";
  setSession(userId, session);
}

// ═════════════════════════════════════════════════════════════════════════════
//  HELPERS
// ═════════════════════════════════════════════════════════════════════════════
async function goWelcome(userId, session) {
  session.phase        = "WELCOME";
  session.history      = [];
  session.params       = {};
  session.pendingImages = [];
  setSession(userId, session);
  await sendWelcomeMenu(userId);
}

function extractInput(message) {
  const imageIds = [];
  let text = null, buttonId = null;

  if (message.type === "text") {
    text = message.text?.body?.trim() || null;
  } else if (message.type === "interactive") {
    const lr = message.interactive?.list_reply;
    const br = message.interactive?.button_reply;
    buttonId = lr?.id || br?.id || null;
    text     = lr?.title || br?.title || null;
  } else if (message.type === "image") {
    const id = message.image?.id;
    if (id) imageIds.push(id);
  }

  return { text, buttonId, imageIds };
}

module.exports = { handleIncomingMessage };
