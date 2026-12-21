import test from "node:test";
import assert from "node:assert/strict";
import { resolveVoiceConfig } from "../src/voice.js";
import { spokenText, numberWords } from "../src/tts.js";
import { conversationRelayTwiml } from "../src/twiml.js";

test("ElevenLabs Nigerian voice ID builds v4 voice string", () => {
  const c = resolveVoiceConfig({ ELEVENLABS_VOICE_ID: "AbCdEfGhIjKlMnOpQrSt" } as NodeJS.ProcessEnv);
  assert.equal(c.ttsProvider, "ElevenLabs");
  assert.equal(c.voice, "AbCdEfGhIjKlMnOpQrSt-v4");
  assert.equal(c.elevenlabsTextNormalization, "on");
});

test("stability and similarity append together; one alone fails", () => {
  const c = resolveVoiceConfig({ ELEVENLABS_VOICE_ID: "AbCdEfGhIjKlMnOpQrSt", ELEVENLABS_MODEL: "v4_turbo", ELEVENLABS_STABILITY: "0.35", ELEVENLABS_SIMILARITY: "0.8" } as NodeJS.ProcessEnv);
  assert.equal(c.voice, "AbCdEfGhIjKlMnOpQrSt-v4_turbo-0.35_0.8");
  assert.throws(() => resolveVoiceConfig({ ELEVENLABS_VOICE_ID: "AbCdEfGhIjKlMnOpQrSt", ELEVENLABS_STABILITY: "0.35" } as NodeJS.ProcessEnv), /together/);
  assert.throws(() => resolveVoiceConfig({ ELEVENLABS_VOICE_ID: "bad-id-v4" } as NodeJS.ProcessEnv), /plain voice ID/);
});

test("no voice ID leaves ConversationRelay default; TWILIO_VOICE overrides", () => {
  assert.deepEqual(resolveVoiceConfig({} as NodeJS.ProcessEnv), {});
  const c = resolveVoiceConfig({ TWILIO_VOICE: "XyZ-v3-0.5_0.7", ELEVENLABS_VOICE_ID: "AbCdEfGhIjKlMnOpQrSt" } as NodeJS.ProcessEnv);
  assert.equal(c.voice, "XyZ-v3-0.5_0.7");
  assert.equal(c.ttsProvider, "ElevenLabs");
});

test("TwiML carries ElevenLabs provider, voice and normalization", () => {
  const xml = conversationRelayTwiml({ wssUrl: "wss://example.com/relay", greeting: "How far", ttsProvider: "ElevenLabs", voice: "AbCdEfGhIjKlMnOpQrSt-v4", elevenlabsTextNormalization: "on" });
  assert.match(xml, /ttsProvider="ElevenLabs"/);
  assert.match(xml, /voice="AbCdEfGhIjKlMnOpQrSt-v4"/);
  assert.match(xml, /elevenlabsTextNormalization="on"/);
  assert.match(xml, /how far/); // transcription hint
});

test("spoken text respells local words, naira and reference IDs", () => {
  assert.equal(numberWords(7000), "seven thousand");
  assert.equal(numberWords(2500), "two thousand five hundred");
  const spoken = spokenText("Na so, order ORD-1001 don confirm. Total na ₦7,000. Jollof and egusi dey, abeg no wahala.");
  assert.match(spoken, /order O R D one zero zero one/);
  assert.match(spoken, /seven thousand naira/);
  assert.match(spoken, /Jol-lof/);
  assert.match(spoken, /eh-goo-see/);
  assert.match(spoken, /ah-beg/);
  assert.match(spoken, /wah-hah-lah/);
  assert.doesNotMatch(spoken, /₦/);
});

test("phonetic spellings can be switched off, money still spoken", () => {
  const spoken = spokenText("Jollof na ₦3,500.", { TTS_PHONETIC_SPELLINGS: "false" } as NodeJS.ProcessEnv);
  assert.equal(spoken, "Jollof na three thousand five hundred naira.");
});
