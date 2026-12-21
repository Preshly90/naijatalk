// Customer profile API for the Vercel try-it deployment.
// NOTE: ProfileStore is in-memory, so accounts live in the warm serverless
// instance. The browser also keeps profile + history in localStorage and
// re-syncs them, so the demo survives cold starts. Production needs a database.
import { EVENTS, profileStore, bearer } from "../dist/src/profiles.js";

export default function handler(req, res) {
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const token = bearer(req) || String(body.token || "");
  const action = String(req.query?.action || body.action || "");
  try {
    if (req.method === "GET" && action === "events") return res.json({ events: EVENTS });
    if (req.method === "GET" && action === "me") {
      const profile = profileStore.profileForToken(token);
      if (!profile) return res.status(401).json({ error: "Please log in again" });
      return res.json({ profile, history: profileStore.historyForToken(token) });
    }
    if (req.method !== "POST" && req.method !== "PUT") return res.status(405).json({ error: "POST only" });
    if (action === "register") return res.json(profileStore.register(body));
    if (action === "login") return res.json(profileStore.login(body));
    if (action === "logout") { profileStore.logout(token); return res.json({ ok: true }); }
    if (action === "update") return res.json({ profile: profileStore.update(token, body) });
    if (action === "tickets") return res.json({ ticket: profileStore.buyTicket(token, String(body.eventId || ""), Number(body.quantity || 1)), history: profileStore.historyForToken(token) });
    if (action === "history") {
      for (const kind of ["orders", "bookings", "tickets", "eventTickets"]) {
        if (Array.isArray(body[kind])) profileStore.record(token, kind, body[kind]);
      }
      return res.json({ history: profileStore.historyForToken(token) });
    }
    return res.status(400).json({ error: "Unknown action" });
  } catch (e) {
    return res.status(400).json({ error: e instanceof Error ? e.message : "Something went wrong" });
  }
}
