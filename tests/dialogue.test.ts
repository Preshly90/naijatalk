import test from "node:test";
import assert from "node:assert/strict";
import { DialogueEngine, newSession, detectLang, parseQuantity, money, normaliseWhen } from "../src/dialogue.js";

test("detects Pidgin and quantities", () => {
  assert.equal(detectLang("Abeg wetin dey?"), "pidgin");
  assert.equal(detectLang("Hello, I would like to order"), "english");
  assert.equal(parseQuantity("two plates"), 2);
  assert.equal(parseQuantity("3 bottles"), 3);
  assert.equal(money(7000), "₦7,000");
});

test("full Pidgin order flow confirms with total", () => {
  const e = new DialogueEngine(); const s = newSession("s1", "CA1", "+2348012345678");
  assert.match(e.handle(s, "Abeg I wan two jollof"), /7,000/);
  assert.match(e.handle(s, "Na Precious"), /confirm/i);
  assert.match(e.handle(s, "Yes na so"), /ORD-1001/);
  assert.equal(e.orders.length, 1);
  assert.equal(e.orders[0].totalNgn, 7000);
  assert.equal(e.orders[0].name, "Precious");
});

test("order can be cancelled at confirmation", () => {
  const e = new DialogueEngine(); const s = newSession("s2");
  e.handle(s, "I want suya"); e.handle(s, "one"); e.handle(s, "Ada");
  assert.match(e.handle(s, "No, cancel"), /cancel/i);
  assert.equal(e.orders.length, 0);
});

test("English booking flow", () => {
  const e = new DialogueEngine(); const s = newSession("s3");
  assert.match(e.handle(s, "I want to book a table for two"), /day and time/i);
  e.handle(s, "Saturday 7pm"); e.handle(s, "My name is Chidi");
  assert.match(e.handle(s, "Yes"), /BKG-1001/);
  assert.equal(e.bookings[0].service, "table for two");
});

test("support ticket, menu, hours, location", () => {
  const e = new DialogueEngine(); const s = newSession("s4");
  assert.match(e.handle(s, "Wetin una get for menu?"), /Jollof/);
  assert.match(e.handle(s, "When una dey open?"), /8/);
  assert.match(e.handle(s, "Where una dey?"), /Port Harcourt/);
  e.handle(s, "My order late, wahala dey");
  assert.match(e.handle(s, "Driver never reach since one hour"), /SUP-1001/);
  assert.equal(e.tickets.length, 1);
});

test("price question does not start an order", () => {
  const e = new DialogueEngine(); const s = newSession("s5");
  assert.match(e.handle(s, "How much be suya?"), /2,500/);
  assert.equal(s.stage, "idle");
});

test("Port Harcourt Pidgin style: greeting, detection and confirmations", () => {
  const e = new DialogueEngine(); const s = newSession("s6");
  assert.equal(detectLang("How far, wetin dey happen?"), "pidgin");
  assert.match(e.greeting("pidgin"), /How far, welcome/);
  assert.match(e.greeting("pidgin"), /Port Harcourt/);
  assert.match(e.handle(s, "How far, abeg I wan two jollof"), /Na so/);
  assert.match(e.handle(s, "Na Precious"), /Make we run am/);
  const done = e.handle(s, "Yes na so");
  assert.match(done, /Na so, order ORD-1001 don confirm/);
  assert.match(done, /well-well/);
  assert.match(e.handle(s, "Where una dey?"), /Aba Road for Port Harcourt/);
});

test("greeting is served once, then short hello", () => {
  const e = new DialogueEngine(); const s = newSession("s7");
  assert.match(e.greet(s), /welcome to/);
  const again = e.handle(s, "How far");
  assert.doesNotMatch(again, /welcome to/);
  assert.match(again, /How far/);
  const fresh = newSession("s7b");
  assert.match(e.handle(fresh, "How far"), /welcome to/);
  assert.doesNotMatch(e.handle(fresh, "Hello"), /welcome to/);
});

test("caller name remembered across order, booking and support", () => {
  const e = new DialogueEngine(); const s = newSession("s8");
  e.greet(s);
  e.handle(s, "Abeg I wan two jollof");
  e.handle(s, "Na Precious");
  assert.match(e.handle(s, "Yes"), /ORD-1001/);
  assert.equal(s.callerName, "Precious");
  // Booking must not ask the name again.
  assert.match(e.handle(s, "I wan book table for two"), /day and time/i);
  const confirm = e.handle(s, "Tomorrow 7pm");
  assert.doesNotMatch(confirm, /Wetin be your name/);
  assert.match(confirm, /Precious, make I book/);
  assert.match(e.handle(s, "Yes"), /BKG-1001/);
  assert.equal(e.bookings[0].name, "Precious");
  // Second order goes straight to confirmation.
  assert.match(e.handle(s, "Abeg I wan one suya"), /Precious.*confirm/i);
  assert.match(e.handle(s, "Yes"), /ORD-1002/);
  // Support ticket carries the name.
  e.handle(s, "My order late, wahala dey");
  assert.match(e.handle(s, "E never reach"), /Precious/);
  assert.equal(e.tickets[0].name, "Precious");
});

test("relative booking dates normalise to calendar dates", () => {
  const monday = new Date("2026-12-21T09:00:00Z"); // Monday in Lagos
  assert.equal(normaliseWhen("Tomorrow 7pm", monday), "Tuesday 22 December 2026, 7:00 pm");
  assert.equal(normaliseWhen("today 8:30am", monday), "Monday 21 December 2026, 8:30 am");
  assert.equal(normaliseWhen("Saturday 19:00", monday), "Saturday 26 December 2026, 7:00 pm");
  assert.equal(normaliseWhen("next week sometime", monday), "next week sometime");
  const e = new DialogueEngine(); const s = newSession("s9");
  e.handle(s, "I wan book table for two");
  const reply = e.handle(s, "Tomorrow 7pm");
  assert.match(reply, /\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}, 7:00 pm/);
  e.handle(s, "Precious");
  assert.match(e.handle(s, "Yes"), /BKG-1001 don confirm for \w+ \d{1,2} \w+ \d{4}, 7:00 pm/);
  assert.equal(e.bookings[0].whenRaw, "Tomorrow 7pm");
});
