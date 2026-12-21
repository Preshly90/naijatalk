import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import WebSocket from "ws";
import { createApp, attachRelay } from "../src/app.js";

async function boot() {
  const { app, engine, sessions } = createApp();
  const server = createServer(app); attachRelay(server, engine, sessions);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as { port: number }).port;
  return { server, engine, sessions, base: `http://127.0.0.1:${port}`, wsUrl: `ws://127.0.0.1:${port}/relay` };
}

test("health, twiml webhook and mock chat order", async () => {
  const { server, base } = await boot();
  try {
    const health = await (await fetch(`${base}/health`)).json() as { ok: boolean };
    assert.equal(health.ok, true);
    const twiml = await (await fetch(`${base}/twiml`, { method: "POST" })).text();
    assert.match(twiml, /ConversationRelay/);
    const post = async (body: unknown) => (await fetch(`${base}/api/mock/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json() as Promise<{ sessionId: string; reply: string }>;
    const a = await post({ text: "Abeg I wan two jollof" });
    await post({ sessionId: a.sessionId, text: "Na Precious" });
    const c = await post({ sessionId: a.sessionId, text: "Yes" });
    assert.match(c.reply, /ORD-1001/);
  } finally { server.close(); }
});

test("websocket relay: setup, prompt tokens, interrupt recorded", async () => {
  const { server, sessions, wsUrl } = await boot();
  try {
    const ws = new WebSocket(wsUrl);
    const messages: { type: string; token?: string; last?: boolean }[] = [];
    ws.on("message", (d) => messages.push(JSON.parse(String(d))));
    await new Promise<void>((r) => ws.on("open", r));
    ws.send(JSON.stringify({ type: "setup", callSid: "CA-test", from: "+2348012345678", to: "+15550001111" }));
    ws.send(JSON.stringify({ type: "prompt", voicePrompt: "Abeg I wan two jollof" }));
    await new Promise((r) => setTimeout(r, 500));
    assert.ok(messages.some((m) => m.type === "text" && m.last === true));
    assert.match(messages.map((m) => m.token || "").join(""), /seven thousand naira/); // spoken form, not ₦7,000
    ws.send(JSON.stringify({ type: "interrupt", utteranceUntilInterrupt: "wait" }));
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(sessions.get("CA-test")?.interrupted, 1);
    ws.close();
  } finally { server.close(); }
});
