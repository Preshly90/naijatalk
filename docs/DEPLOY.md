# Deploy notes

ConversationRelay needs a long-lived WebSocket server at a public `wss://` URL.

## Render (recommended, free tier works for demo)
- New Web Service from the GitHub repo, Node runtime.
- Build: `npm install && npm run build`
- Start: `npm start`
- Env: `PUBLIC_BASE_URL=https://<service>.onrender.com`, Twilio vars from `.env.example`.
- `render.yaml` in the repo root can blueprint this. Note free instances sleep;
  wake the URL before judges call, or use a paid instance during judging.

## Fly.io / Railway
Same build/start commands. Set `PORT` from the platform (already honoured).

## Vercel (try-it version, live)
https://naijatalk-mu.vercel.app hosts the dashboard and mock chat. Serverless
routes in `api/` (`/api/mock/chat`, `/api/health`, `/api/state`) run the same
dialogue engine statelessly: the browser sends the session back with each
message. Not suitable for the voice server itself: serverless functions
cannot hold the ConversationRelay WebSocket, so `/twiml` and `/relay` stay on
the long-lived host above.

## Twilio console checklist
1. Upgrade account with hackathon promo code (ConversationRelay blocked on trial).
2. Buy voice number, Voice webhook POST `https://<host>/twiml`.
3. Pick a Nigerian-accent ElevenLabs voice in Twilio's voice search
   (https://www.twilio.com/docs/voice/conversationrelay/voice-configuration,
   filter English + Nigerian), set `ELEVENLABS_VOICE_ID` from `.env.example`.
4. Test call: listen for jollof, egusi, suya, zobo and naira amounts; toggle
   `TTS_PHONETIC_SPELLINGS` if the voice already says them well. Check the
   dashboard transcript and test barge-in by talking over the agent.
5. Put the phone number and dashboard link in the Devpost submission.
