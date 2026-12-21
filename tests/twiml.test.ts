import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { conversationRelayTwiml, validTwilioSignature } from "../src/twiml.js";

test("TwiML connects ConversationRelay with interruption and DTMF", () => {
  const xml = conversationRelayTwiml({ wssUrl: "wss://example.com/relay", greeting: "Welcome & hello", ttsProvider: "ElevenLabs", transcriptionProvider: "Deepgram" });
  assert.match(xml, /<Connect><ConversationRelay/);
  assert.match(xml, /url="wss:\/\/example\.com\/relay"/);
  assert.match(xml, /interruptible="any"/);
  assert.match(xml, /dtmfDetection="true"/);
  assert.match(xml, /Welcome &amp; hello/);
});

test("Twilio signature validation accepts correct and rejects wrong", () => {
  const url = "https://example.com/twiml"; const params = { CallSid: "CA1", From: "+2348" };
  const sig = createHmac("sha1", "secret").update(url + "CallSidCA1From+2348").digest("base64");
  assert.equal(validTwilioSignature("secret", url, params, sig), true);
  assert.equal(validTwilioSignature("secret", url, params, "bogus"), false);
});
