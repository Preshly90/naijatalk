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
  assert.match(e.handle(s, "My order late, wahala dey"), /sorry/i);
  assert.match(e.handle(s, "3"), /call/i);
  assert.match(e.handle(s, "Yes"), /SUP-1001/);
  assert.equal(e.tickets.length, 1);
  assert.equal(e.tickets[0].resolution, "callback");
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
  assert.match(e.handle(s, "My order late, wahala dey"), /Precious/);
  e.handle(s, "1");
  assert.match(e.handle(s, "Yes"), /SUP-1001/);
  assert.equal(e.tickets[0].name, "Precious");
  assert.equal(e.tickets[0].orderId, "ORD-1002");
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

test("angry complaint: apology, de-escalation, refund with priority", () => {
  const e = new DialogueEngine(); const s = newSession("c1", "CA9", "+2348012345678");
  e.handle(s, "Abeg I wan two jollof"); e.handle(s, "Na Precious"); e.handle(s, "Yes");
  const reply = e.handle(s, "I dey vex, una service useless, my order ORD-1001 never reach since one hour");
  assert.match(reply, /understand why you dey vex/i);
  assert.match(reply, /priority na high/);
  assert.match(reply, /1 for fresh replacement, 2 for refund/);
  assert.match(e.handle(s, "I wan refund"), /refund.*ORD-1001/i);
  const done = e.handle(s, "Yes");
  assert.match(done, /SUP-1001/); assert.match(done, /refund request/);
  assert.equal(e.tickets[0].category, "late or missing delivery");
  assert.equal(e.tickets[0].priority, "high");
  assert.equal(e.tickets[0].sentiment, "angry");
  assert.equal(e.tickets[0].resolution, "refund");
});

test("complaint can switch from replacement to manager escalation", () => {
  const e = new DialogueEngine(); const s = newSession("c2");
  e.handle(s, "The food cold and wrong, wahala dey");
  e.handle(s, "1");
  assert.match(e.handle(s, "No"), /Wetin go make you happy/);
  const done = e.handle(s, "4");
  assert.match(done, /escalate am to manager/);
  assert.equal(e.tickets[0].status, "escalated");
  assert.equal(e.tickets[0].escalated, true);
  assert.equal(s.pendingHandoff, true);
});

test("callback complaint captures another number", () => {
  const e = new DialogueEngine(); const s = newSession("c3", undefined, "+2348000000000");
  e.handle(s, "My suya cold, I no happy at all");
  e.handle(s, "callback");
  assert.match(e.handle(s, "08031234567"), /SUP-1001/);
  assert.equal(e.tickets[0].callbackPhone, "08031234567");
});

test("food safety complaint is urgent and escalated at once", () => {
  const e = new DialogueEngine(); const s = newSession("c4");
  const reply = e.handle(s, "I don vomit after I chop the egusi, I dey sick");
  assert.match(reply, /health matter/);
  assert.match(reply, /medical help/);
  assert.equal(e.tickets[0].priority, "urgent");
  assert.equal(e.tickets[0].status, "escalated");
  assert.match(e.tickets[0].sla, /15 minutes/);
});

test("direct human request escalates politely", () => {
  const e = new DialogueEngine(); const s = newSession("c5");
  assert.match(e.handle(s, "I wan talk to manager"), /escalate am to manager/);
  assert.equal(e.tickets[0].resolution, "human");
});
