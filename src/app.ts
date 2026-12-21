import express from "express";
import { createServer, type Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { DialogueEngine, newSession, type Session } from "./dialogue.js";
import { conversationRelayTwiml, validTwilioSignature } from "./twiml.js";
import { llmFallback } from "./llm.js";
import { resolveVoiceConfig } from "./voice.js";
import { spokenText } from "./tts.js";
import { EVENTS, profileStore, bearer } from "./profiles.js";

export interface RelayMessage { type: string; callSid?: string; from?: string; to?: string; voicePrompt?: string; digit?: string; utteranceUntilInterrupt?: string; customParameters?: Record<string, string> }

export function createApp() {
  const app = express();
  const engine = new DialogueEngine();
  const sessions = new Map<string, Session>();
  app.use(express.urlencoded({ extended: false }));
  app.use(express.json());
  const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../public");
  app.use(express.static(publicDir));

  app.get("/health", (_req, res) => res.json({ ok: true, service: "naijatalk", mock: !process.env.TWILIO_ACCOUNT_SID, sessions: sessions.size }));

  app.post("/twiml", (req, res) => {
    if (process.env.VALIDATE_TWILIO_SIGNATURE === "true" && process.env.TWILIO_AUTH_TOKEN) {
      const url = `${process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`}/twiml`;
      if (!validTwilioSignature(process.env.TWILIO_AUTH_TOKEN, url, req.body ?? {}, String(req.get("x-twilio-signature") || ""))) {
        return res.status(403).send("Invalid signature");
      }
    }
    const base = process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get("host")}`;
    const wssUrl = process.env.CONVERSATION_RELAY_WSS_URL || `${base.replace(/^http/, "ws")}/relay`;
    const voice = resolveVoiceConfig();
    res.type("text/xml").send(conversationRelayTwiml({
      wssUrl, greeting: spokenText(engine.greeting("pidgin")),
      ttsProvider: voice.ttsProvider,
      voice: voice.voice,
      elevenlabsTextNormalization: voice.elevenlabsTextNormalization,
      transcriptionProvider: process.env.TWILIO_TRANSCRIPTION_PROVIDER || undefined,
      language: process.env.TWILIO_LANGUAGE || "en-NG",
    }));
  });


  // Customer profiles: register, login, saved details, history, event tickets.
  const accountError = (res: express.Response, e: unknown) => res.status(400).json({ error: e instanceof Error ? e.message : "Something went wrong" });
  // Compatibility with the Vercel try-it API shape: /api/account?action=...
  app.all("/api/account", (req, res) => {
    const action = String(req.query.action || req.body?.action || "");
    try {
      if (action === "events") return res.json({ events: EVENTS });
      if (action === "register") return res.json(profileStore.register(req.body || {}));
      if (action === "login") return res.json(profileStore.login(req.body || {}));
      if (action === "logout") { profileStore.logout(bearer(req)); return res.json({ ok: true }); }
      if (action === "update") return res.json({ profile: profileStore.update(bearer(req), req.body || {}) });
      if (action === "tickets") return res.json({ ticket: profileStore.buyTicket(bearer(req), String(req.body?.eventId || ""), Number(req.body?.quantity || 1)), history: profileStore.historyForToken(bearer(req)) });
      if (action === "me") {
        const profile = profileStore.profileForToken(bearer(req));
        if (!profile) return res.status(401).json({ error: "Please log in again" });
        return res.json({ profile, history: profileStore.historyForToken(bearer(req)) });
      }
      return res.status(400).json({ error: "Unknown action" });
    } catch (e) { accountError(res, e); }
  });
  app.post("/api/account/register", (req, res) => { try { res.json(profileStore.register(req.body || {})); } catch (e) { accountError(res, e); } });
  app.post("/api/account/login", (req, res) => { try { res.json(profileStore.login(req.body || {})); } catch (e) { accountError(res, e); } });
  app.post("/api/account/logout", (req, res) => { profileStore.logout(bearer(req)); res.json({ ok: true }); });
  app.get("/api/account/me", (req, res) => {
    const profile = profileStore.profileForToken(bearer(req));
    if (!profile) return res.status(401).json({ error: "Please log in again" });
    res.json({ profile, history: profileStore.historyForToken(bearer(req)) });
  });
  app.put("/api/account/me", (req, res) => { try { res.json({ profile: profileStore.update(bearer(req), req.body || {}) }); } catch (e) { accountError(res, e); } });
  app.get("/api/events", (_req, res) => res.json({ events: EVENTS }));
  app.post("/api/account/tickets", (req, res) => {
    try { res.json({ ticket: profileStore.buyTicket(bearer(req), String(req.body?.eventId || ""), Number(req.body?.quantity || 1)), history: profileStore.historyForToken(bearer(req)) }); }
    catch (e) { accountError(res, e); }
  });
  app.post("/api/account/history", (req, res) => {
    try {
      const token = bearer(req);
      for (const kind of ["orders", "bookings", "tickets", "eventTickets"] as const) {
        if (Array.isArray(req.body?.[kind])) profileStore.record(token, kind, req.body[kind]);
      }
      res.json({ history: profileStore.historyForToken(token) });
    } catch (e) { accountError(res, e); }
  });

  // Mock chat: same engine judges can test in a browser without a phone call.
  app.post("/api/mock/chat", async (req, res) => {
    const sessionId = String(req.body?.sessionId || randomUUID());
    let s = sessions.get(sessionId);
    if (!s) { s = newSession(sessionId, undefined, String(req.body?.from || "+2348000000000")); sessions.set(sessionId, s); }
    const profile = profileStore.profileForToken(bearer(req)) || (req.body?.profile?.name ? req.body.profile : null);
    if (profile) { s.profile = profile; s.callerName = profile.name; if (profile.phone) s.from = profile.phone; }
    const text = String(req.body?.text || "");
    if (!text) return res.json({ sessionId, reply: s.greeted ? engine.handle(s, "hello") : engine.greet(s), session: s, orders: engine.orders, bookings: engine.bookings, tickets: engine.tickets, eventTickets: engine.eventTickets });
    let reply = engine.handle(s, text);
    if (reply.startsWith("I don hear you") || reply.startsWith("I understand")) {
      const llm = await llmFallback(text, s.lang);
      if (llm) { reply = llm; s.turns[s.turns.length - 1] = { role: "agent", text: llm, at: new Date().toISOString() }; }
    }
    try { const token = bearer(req); if (token) { profileStore.record(token, "orders", engine.orders); profileStore.record(token, "bookings", engine.bookings); profileStore.record(token, "tickets", engine.tickets); profileStore.record(token, "eventTickets", engine.eventTickets); } } catch { /* guest chat */ }
    res.json({ sessionId, reply, session: s, orders: engine.orders, bookings: engine.bookings, tickets: engine.tickets, eventTickets: engine.eventTickets });
  });

  // Developer logs are private: only with DEVELOPER_LOGS=true in the server env.
  app.get("/api/state", (_req, res) => {
    if (process.env.DEVELOPER_LOGS !== "true") return res.status(404).json({ error: "Not found" });
    res.json({
    sessions: [...sessions.values()], orders: engine.orders, bookings: engine.bookings, tickets: engine.tickets, eventTickets: engine.eventTickets, events: EVENTS,
    });
  });
  return { app, engine, sessions };
}

export function attachRelay(server: Server, engine: DialogueEngine, sessions: Map<string, Session>) {
  const wss = new WebSocketServer({ server, path: "/relay" });
  wss.on("connection", (ws: WebSocket) => {
    let session: Session | undefined;
    let generation = 0; // bumped on interrupt so stale streamed tokens stop
    const sendText = async (displayText: string) => {
      const gen = ++generation;
      const text = spokenText(displayText);
      const chunks = text.match(/[^.!?]+[.!?]*\s*/g) || [text];
      for (let i = 0; i < chunks.length; i++) {
        if (gen !== generation || ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify({ type: "text", token: chunks[i], last: i === chunks.length - 1, interruptible: true }));
        if (i < chunks.length - 1) await new Promise((r) => setTimeout(r, 120));
      }
    };
    ws.on("message", async (raw) => {
      let msg: RelayMessage;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (msg.type === "setup") {
        const id = msg.callSid || randomUUID();
        session = sessions.get(id) || newSession(id, msg.callSid, msg.from);
        session.greeted = true; // welcome already spoken in the TwiML greeting
        sessions.set(id, session);
        session.turns.push({ role: "system", text: `Call connected from ${msg.from || "unknown"}`, at: new Date().toISOString() });
        return;
      }
      if (!session) { session = newSession(randomUUID()); sessions.set(session.id, session); }
      if (msg.type === "interrupt") {
        generation++; // stop any in-flight reply: caller barged in
        session.interrupted++;
        session.turns.push({ role: "system", text: `Caller interrupted after hearing: "${msg.utteranceUntilInterrupt || ""}"`, at: new Date().toISOString() });
        return;
      }
      if (msg.type === "dtmf") {
        // Inside a complaint, digits choose the resolution (1 replacement,
        // 2 refund, 3 callback, 4 manager). Elsewhere they are the menu.
        if (session.stage.startsWith("support_")) {
          await sendText(engine.handle(session, msg.digit || ""));
        } else {
          const map: Record<string, string> = { "1": "I wan order food", "2": "I wan book table for two", "3": "I get wahala, I need support", "0": "menu" };
          const text = map[msg.digit || ""];
          if (text) await sendText(engine.handle(session, text));
        }
        if (session.pendingHandoff) {
          session.pendingHandoff = false;
          ws.send(JSON.stringify({ type: "end", handoffData: JSON.stringify({ sessionId: session.id, escalateToHuman: true, transferTo: process.env.BUSINESS_PHONE || null }) }));
        }
        return;
      }
      if (msg.type === "prompt" && msg.voicePrompt) {
        let reply = engine.handle(session, msg.voicePrompt);
        if (reply.startsWith("I don hear you") || reply.startsWith("I understand")) {
          const llm = await llmFallback(msg.voicePrompt, session.lang);
          if (llm) { reply = llm; session.turns[session.turns.length - 1] = { role: "agent", text: llm, at: new Date().toISOString() }; }
        }
        await sendText(reply);
        if (session.pendingHandoff) {
          session.pendingHandoff = false;
          ws.send(JSON.stringify({ type: "end", handoffData: JSON.stringify({ sessionId: session.id, escalateToHuman: true, transferTo: process.env.BUSINESS_PHONE || null }) }));
          return;
        }
        if (/\b(bye|thank you well well|finish)\b/i.test(msg.voicePrompt)) {
          ws.send(JSON.stringify({ type: "end", handoffData: JSON.stringify({ sessionId: session.id }) }));
        }
        return;
      }
      if (msg.type === "error") {
        session.turns.push({ role: "system", text: "ConversationRelay error event received", at: new Date().toISOString() });
      }
    });
  });
  return wss;
}

export function start(port = Number(process.env.PORT || 8080)) {
  const { app, engine, sessions } = createApp();
  const server = createServer(app);
  attachRelay(server, engine, sessions);
  server.listen(port, () => console.log(`NaijaTalk listening on :${port} (mock=${!process.env.TWILIO_ACCOUNT_SID})`));
  return server;
}
