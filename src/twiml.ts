import { createHmac, timingSafeEqual } from "node:crypto";
function esc(s: string): string { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
export interface TwimlOptions { wssUrl: string; greeting: string; ttsProvider?: string; voice?: string; elevenlabsTextNormalization?: string; transcriptionProvider?: string; language?: string }
export function conversationRelayTwiml(o: TwimlOptions): string {
  const attrs: Record<string, string> = {
    url: o.wssUrl,
    welcomeGreeting: o.greeting,
    welcomeGreetingInterruptible: "any",
    interruptible: "any",
    dtmfDetection: "true",
    language: o.language || "en-NG",
    hints: "jollof, egusi, suya, zobo, abeg, wetin, wahala, una, sabi, how far, no wahala, well-well, make we, Port Harcourt, Aba Road",
  };
  if (o.ttsProvider) attrs.ttsProvider = o.ttsProvider;
  if (o.voice) attrs.voice = o.voice;
  if (o.elevenlabsTextNormalization) attrs.elevenlabsTextNormalization = o.elevenlabsTextNormalization;
  if (o.transcriptionProvider) attrs.transcriptionProvider = o.transcriptionProvider;
  const rendered = Object.entries(attrs).map(([k, v]) => `${k}="${esc(v)}"`).join(" ");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<Response><Connect><ConversationRelay ${rendered}><Parameter name="business" value="naijatalk" /></ConversationRelay></Connect></Response>`;
}
/** Twilio webhook signature: HMAC-SHA1(authToken, url + sorted POST params), base64. */
export function validTwilioSignature(authToken: string, url: string, params: Record<string, unknown>, signature: string): boolean {
  const data = url + Object.keys(params).sort().map((k) => k + String(params[k] ?? "")).join("");
  const expected = createHmac("sha1", authToken).update(data).digest("base64");
  const a = Buffer.from(expected); const b = Buffer.from(signature || "");
  return a.length === b.length && timingSafeEqual(a, b);
}
