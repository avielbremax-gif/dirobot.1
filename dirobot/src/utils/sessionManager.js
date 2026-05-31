// ─────────────────────────────────────────────────────────────────────────────
//  sessionManager.js
//  In-memory session cache with TTL.
//  Replace NodeCache with Redis for multi-instance deployments.
// ─────────────────────────────────────────────────────────────────────────────

const NodeCache = require("node-cache");

// Sessions expire after 30 minutes of inactivity
const cache = new NodeCache({ stdTTL: 1800, checkperiod: 120 });

/**
 * Session shape:
 * {
 *   phase:   "MENU" | "SEARCH_ONBOARDING" | "LISTING_ONBOARDING" | "DONE",
 *   history: [ { role: "user"|"assistant", content: "..." } ],
 *   params:  { city, budget, rooms, propertyType,       // search
 *              sellerName, phone, address, price,        // listing
 *              roomsListing, floor, description }
 * }
 */

const DEFAULT_SESSION = () => ({
  phase: "MENU",
  history: [],
  params: {},
});

const getSession = (userId) => cache.get(userId) ?? DEFAULT_SESSION();

const setSession = (userId, session) => cache.set(userId, session);

const clearSession = (userId) => cache.del(userId);

module.exports = { getSession, setSession, clearSession };
