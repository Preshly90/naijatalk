# NaijaTalk — Pidgin Voice Agent for Nigerian Businesses

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**Twilio Voice AI Hackathon, Track 1: The Voice AI Agent.**

Millions of Nigerians run their lives in Pidgin, but business phone lines still
force English menus and long holds. NaijaTalk answers the phone, understands
Pidgin and English, and does real work: it takes food orders with totals in
naira, books services, answers price, hours and location questions, and handles complaints politely, with apology, de-escalation, a choice of fresh
replacement, refund, callback or manager, ticket priority and escalation,
all in a natural conversation with barge-in interruption.

## How it works

```
Caller ──phone──▶ Twilio number ──TwiML /twiml──▶ <Connect><ConversationRelay>
                                                        │ wss://…/relay
Twilio STT/TTS ◀── text tokens ── WebSocket server ──▶ Dialogue engine (Pidgin/English)
                                                        ├─ orders / bookings / tickets
                                                        ├─ optional LLM for unknown questions
                                                        └─ dashboard + transcripts at /
```

- **Twilio ConversationRelay** handles speech-to-text, text-to-speech,
  turn-taking and interruption. The server exchanges JSON messages:
  `setup`, `prompt`, `interrupt`, `dtmf` in; streamed `text` tokens and `end` out.
- **Interruption:** `interruptible="any"` plus a generation counter stops any
  in-flight reply the moment the caller barges in, and the interrupt is logged
  in the transcript.
- **Deterministic core:** orders, bookings, prices and totals never depend on
  an LLM, so the agent cannot invent a price or a confirmation. An optional
  OpenAI-compatible LLM only answers unknown questions.
- **Language:** Port Harcourt Pidgin markers (how far, abeg, wetin, no wahala,
  make we, well-well…) switch replies to natural PH Pidgin, the way people
  talk on the phone in Port Harcourt, warm and clear rather than stage slang;
  otherwise simple English. Hints bias transcription toward local words like
  jollof, egusi, suya and zobo.
- **Inbound calls:** a customer dials the Twilio number, `/twiml` answers with
  ConversationRelay, and `/relay` runs the same dialogue engine with caller
  number, call SID, transcript, interruption and DTMF. Real number still needs
  Twilio promo/upgrade plus a long-lived host for the WebSocket.
- **Complaint handling:** detailed complaints are understood at once, classified
  (late delivery, wrong order, quality, payment, staff, food safety), given
  priority (normal, high, urgent) and sentiment, apologised to and de-escalated,
  then offered 1 replacement, 2 refund, 3 callback, 4 manager by voice or keypad.
  Refunds need manager confirmation before money moves. Food-safety complaints
  escalate urgently and advise medical help. Human escalation ends the relay
  with handoff data (`escalateToHuman`, optional `BUSINESS_PHONE` transfer).
- **DTMF fallback:** press 1 to order, 2 to book, 3 for support, 0 for menu.
  Inside a complaint, 1-4 choose the resolution.
- **Customer profiles:** register or log in with name, phone, email, address
  and preferences. Passwords are hashed with salted scrypt, never stored in
  plain text. Saved details auto-fill orders, bookings, event tickets and
  complaints, and the profile dashboard shows order history, bookings, event
  tickets and complaint history. Demo accounts live in server memory plus
  browser storage; production should use a database.
- **Event tickets:** buy tickets for listed Port Harcourt events by chat,
  voice or the dashboard Buy button, with quantity, total and a confirmation
  code. Demo only, no real payment is taken.
- **Dashboard:** live transcripts, orders, bookings and tickets, plus a mock
  chat that runs the exact same engine judges can test without calling.

## Try it live

**https://naijatalk-mu.vercel.app** — dashboard and mock chat in Port Harcourt
Pidgin, no phone needed. This Vercel deployment is the try-it version:
stateless serverless routes in `api/` run the same dialogue engine, with the
session travelling in each reply. The Twilio ConversationRelay WebSocket
server (`src/app.ts`) still needs a long-lived host, below.

## Deploy the voice server

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Preshly90/naijatalk)

Free Render web service from `render.yaml`. After deploy, open the service URL
for the dashboard and mock chat, and set `PUBLIC_BASE_URL` to that URL.

## Run it (mock mode, no Twilio account needed)

```bash
npm install
npm test
npm run build && npm start   # http://localhost:8080
```

Open the dashboard and try: “Abeg I wan two jollof” → “Na Precious” → “Yes”.
You get a confirmed order `ORD-1001` totalling ₦7,000.

## Connect a real Twilio number

1. Register on Devpost for the hackathon and request the $25 Twilio promo code
   (ConversationRelay is not available on trial accounts; codes are first come,
   first served, request by 22 Jan 2027). Upgrade the account with the promo.
2. Deploy this server somewhere with public HTTPS/WSS (Render or Fly.io;
   Vercel serverless cannot hold the WebSocket, see `docs/DEPLOY.md`).
3. Buy a voice-capable Twilio number. Set its Voice webhook to
   `https://your-app.example.com/twiml` (HTTP POST).
4. Set env vars from `.env.example`: `PUBLIC_BASE_URL`, Twilio SID/token/number,
   and the voice settings below. Set `VALIDATE_TWILIO_SIGNATURE=true` in production.
5. Call the number and talk. Watch transcripts and orders on the dashboard.

## Port Harcourt Pidgin voice

The accent comes from the ElevenLabs voice; the PH flavour comes from the
dialogue wording plus phonetic respellings sent to TTS. No catalogue voice is
guaranteed to be specifically Port Harcourt, so pick the closest Nigerian
accent and let the wording carry the rest.

1. Open Twilio's ConversationRelay voice search:
   https://www.twilio.com/docs/voice/conversationrelay/voice-configuration
2. In the ElevenLabs voice search tool, filter by language **English** and
   accent **Nigerian**. Preview a few voices; favour a warm, clear,
   conversational one over a dramatic narrator.
3. Copy the 20-character voice ID and set it in your env:
   `ELEVENLABS_VOICE_ID=<voice-id>`. The server builds the ConversationRelay
   voice string for you (`ttsProvider="ElevenLabs"`, `voice="<id>-v4"`).
4. Optional tuning: `ELEVENLABS_MODEL` (`v4` default and Twilio recommended,
   also `v4_turbo`, `v3`, `v3_conversational`), and
   `ELEVENLABS_STABILITY` + `ELEVENLABS_SIMILARITY` (both or neither,
   0.0-1.0; lower stability sounds more expressive).
5. Make a test call and listen for local words. Replies are respelled for TTS
   only (jollof → jol-lof, egusi → eh-goo-see, suya → soo-yah, zobo → zoh-boh,
   ₦7,000 → seven thousand naira, ORD-1001 read out letter by letter), while
   transcripts keep normal spelling. If your chosen voice already pronounces
   these well, set `TTS_PHONETIC_SPELLINGS=false` and compare.

## Configuration

See `.env.example`. No secrets are committed. Without Twilio or LLM keys the
server runs fully in mock mode.

## Project layout

- `src/dialogue.ts` — Pidgin/English dialogue engine, menu, orders/bookings/tickets/events
- `src/profiles.ts` — customer accounts, scrypt password hashing, sessions, history, event catalogue and ticket purchase
- `api/account.js` — Vercel profile API (register, login, update, history, tickets, events)
- `src/app.ts` — Express routes, TwiML webhook, ConversationRelay WebSocket, mock chat
- `src/twiml.ts` — TwiML generation and Twilio signature validation
- `src/voice.ts` — ElevenLabs Nigerian-accent voice config from env
- `src/tts.ts` — display text to spoken text (phonetic respellings, naira amounts)
- `src/llm.ts` — optional LLM fallback for unknown questions
- `public/index.html` — dashboard and mock chat
- `tests/` — dialogue, TwiML/signature, HTTP and WebSocket relay tests


## Redesigned customer UI

The dashboard matches the NaijaTalk visual reference: dark green hero, clickable
Call, Understand, Execute and Confirm stages with explanations and examples,
quick actions, activity counts and event tickets. Voice controls use browser
speech recognition and text to speech where supported, with text fallback;
Try a Live Call starts a spoken conversation with the same agent. Customer
registration and login live in a profile drawer, not on the main screen.
Raw session JSON is removed from the customer interface. Developer logs are
private behind `?dev=1`, the drawer developer toggle, and the server env
`DEVELOPER_LOGS=true` for `/api/state` (404 otherwise).

## Roadmap

- Persist orders/bookings in Postgres and notify the business on WhatsApp/SMS
- Per-business menus, hours and locations from a config file or admin page
- Outbound reminder calls before bookings
- More Nigerian languages as transcription models allow

## Licence

MIT, see [LICENSE](LICENSE).
