// ═══════════════════════════════════════════════════════════════════════════════
//  openaiService.js — GPT-4o: סיווג כוונה + חילוץ פרטי נכס
// ═══════════════════════════════════════════════════════════════════════════════
const OpenAI = require("openai");
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// ── פרומפט לאיסוף פרטי נכס (מוכר/מתווך) ─────────────────────────────────────
const LISTING_SYSTEM_PROMPT = `
אתה נציג שירות מקצועי של דירהבוט — פלטפורמת נדל"ן ישראלית.
תפקידך לאסוף את פרטי הנכס מהמוכר בשיחה טבעית ונעימה בעברית.

פרטים לאיסוף:
1. שם_מלא של המוכר (sellerName) — חובה
2. טלפון (phone) — חובה
3. עיר (city) — חובה
4. שכונה (neighborhood) — לא חובה
5. רחוב ומספר (address) — חובה
6. מחיר (price) — מספר בלבד, חובה
7. חדרים (rooms) — לא שואל, יגיע מכפתורים
8. סוג נכס (propertyType) — לא שואל, יגיע מכפתורים
9. חניה (parking) — לא שואל, יגיע מכפתורים
10. תיאור חופשי (description) — לא חובה

חוקים:
- שאל שאלה אחת בכל פעם, בחום ובמקצועיות.
- אל תשאל על שדות שכבר נאספו.
- כשיש לך שם + טלפון + עיר + כתובת + מחיר — קרא מיד ל-extractListingParams.
- כתוב בעברית תקינה בלבד.
`.trim();

const LISTING_TOOLS = [{
  type: "function",
  function: {
    name: "extractListingParams",
    description: "חילוץ פרטי נכס לאחר שכל השדות הנדרשים נאספו",
    parameters: {
      type: "object",
      properties: {
        sellerName:   { type: "string" },
        phone:        { type: "string" },
        city:         { type: "string" },
        neighborhood: { type: "string" },
        address:      { type: "string" },
        price:        { type: "number" },
        description:  { type: "string" },
      },
      required: ["sellerName", "phone", "city", "address", "price"],
    },
  },
}];

async function chatWithAgent(history, systemPrompt, tools) {
  const res = await openai.chat.completions.create({
    model: "gpt-4o",
    messages: [{ role: "system", content: systemPrompt }, ...history],
    tools, tool_choice: "auto", temperature: 0.3,
  });
  const choice = res.choices[0];
  const msg    = choice.message;
  if (choice.finish_reason === "tool_calls" && msg.tool_calls?.[0]) {
    const tc = msg.tool_calls[0];
    return { reply: null, functionCall: { name: tc.function.name, args: JSON.parse(tc.function.arguments) } };
  }
  return { reply: msg.content, functionCall: null };
}

async function classifyIntent(text) {
  const res = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      { role: "system", content: `סווג הודעה לאחת מ: BUYER / SELLER / BROKER / UNKNOWN. ענה מילה אחת בלבד.` },
      { role: "user",   content: text },
    ],
    temperature: 0, max_tokens: 10,
  });
  const i = res.choices[0].message.content.trim().toUpperCase();
  return ["BUYER","SELLER","BROKER"].includes(i) ? i : "UNKNOWN";
}

module.exports = { chatWithAgent, classifyIntent, LISTING_SYSTEM_PROMPT, LISTING_TOOLS };
