import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createApp } from "../src/app.js";

test("redesigned UI: clickable stages, voice controls, profile drawer, no raw JSON", async () => {
  const html = await readFile(new URL("../../public/index.html", import.meta.url), "utf8");
  for (const stage of ["1. Call", "2. Understand", "3. Execute", "4. Confirm"]) assert.match(html, new RegExp(stage.replace(".", "\\.")));
  assert.match(html, /stageDetail/);
  assert.match(html, /SpeechRecognition/);
  assert.match(html, /speechSynthesis/);
  assert.match(html, /Try a Live Call/);
  assert.match(html, /class="drawer"/);
  assert.match(html, /Create my profile/);
  assert.doesNotMatch(html, /Live session/);
  assert.match(html, /Developer logs/);
});

test("developer state endpoint is private unless DEVELOPER_LOGS=true", async () => {
  const { app } = createApp();
  const server = createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as { port: number }).port;
  try {
    delete process.env.DEVELOPER_LOGS;
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 404);
    process.env.DEVELOPER_LOGS = "true";
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 200);
  } finally {
    delete process.env.DEVELOPER_LOGS;
    server.close();
  }
});
