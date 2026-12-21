// Vercel serverless try-it route. Stateless: the browser sends back the
// session/orders/bookings/tickets from the previous reply, so conversations
// survive serverless cold starts. The Twilio ConversationRelay WebSocket
// server (src/app.ts) still runs on a long-lived host, not Vercel.
import { randomUUID } from "node:crypto";
import { DialogueEngine, newSession } from "../../dist/src/dialogue.js";
import { llmFallback } from "../../dist/src/llm.js";
import { profileStore, bearer } from "../../dist/src/profiles.js";

const STAGES = new Set(["idle", "order_quantity", "order_name", "order_confirm", "booking_when", "booking_name", "booking_confirm", "support_issue", "support_resolution", "support_callback", "support_confirm", "ticket_event", "ticket_quantity", "ticket_name", "ticket_confirm"]);

function restoreSession(input, sessionId, from) {
  if (!input || typeof input !== "object" || !STAGES.has(input.stage)) {
    return newSession(sessionId, undefined, from || "+2348000000000");
  }
  const s = newSession(String(input.id || sessionId), undefined, String(input.from || from || "+2348000000000"));
  s.lang = input.lang === "english" ? "english" : "pidgin";
  s.stage = input.stage;
  s.draft = input.draft && typeof input.draft === "object" ? { ...input.draft } : {};
  s.turns = Array.isArray(input.turns) ? input.turns.slice(-60) : [];
  s.interrupted = Number(input.interrupted) || 0;
  if (typeof input.callerName === "string" && input.callerName.trim()) s.callerName = input.callerName.trim().slice(0, 80);
  s.lastOrderId = typeof input.lastOrderId === "string" ? input.lastOrderId : undefined;
  if (input.profile && typeof input.profile === "object" && input.profile.name) s.profile = input.profile;
  s.greeted = input.greeted === true || s.turns.some((t) => t.role === "agent" && /welcome to/i.test(String(t.text || "")));
  if (input.createdAt) s.createdAt = String(input.createdAt);
  return s;
}

const list = (v) => (Array.isArray(v) ? v.slice(-50) : []);

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const sessionId = String(body.sessionId || body.session?.id || randomUUID());
  const session = restoreSession(body.session, sessionId, body.from);
  const engine = new DialogueEngine();
  engine.orders = list(body.orders);
  engine.bookings = list(body.bookings);
  engine.tickets = list(body.tickets);
  engine.eventTickets = list(body.eventTickets);
  const profile = body.profile && typeof body.profile === "object" && body.profile.name ? body.profile : null;
  if (profile) { session.profile = profile; session.callerName = String(profile.name).slice(0, 80); if (profile.phone) session.from = String(profile.phone); }
  if (!session.callerName) {
    const named = [...engine.bookings].reverse().find((b) => b?.name) || [...engine.orders].reverse().find((o) => o?.name);
    if (named) session.callerName = String(named.name).slice(0, 80);
  }

  const text = String(body.text || "").slice(0, 1000);
  if (!text) {
    return res.json({ sessionId, reply: session.greeted ? engine.handle(session, "hello") : engine.greet(session), session, orders: engine.orders, bookings: engine.bookings, tickets: engine.tickets, eventTickets: engine.eventTickets });
  }
  let reply = engine.handle(session, text);
  if (reply.startsWith("I don hear you") || reply.startsWith("I understand")) {
    const llm = await llmFallback(text, session.lang);
    if (llm) { reply = llm; session.turns[session.turns.length - 1] = { role: "agent", text: llm, at: new Date().toISOString() }; }
  }
  try { const token = bearer(req); if (token) { profileStore.record(token, "orders", engine.orders); profileStore.record(token, "bookings", engine.bookings); profileStore.record(token, "tickets", engine.tickets); profileStore.record(token, "eventTickets", engine.eventTickets); } } catch { /* guest */ }
  return res.json({ sessionId, reply, session, orders: engine.orders, bookings: engine.bookings, tickets: engine.tickets, eventTickets: engine.eventTickets });
}
