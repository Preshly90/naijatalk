import test from "node:test";
import assert from "node:assert/strict";
import { ProfileStore, hashPassword, verifyPassword } from "../src/profiles.js";
import { DialogueEngine, newSession } from "../src/dialogue.js";

const body = { name: "London Precious", phone: "07077683885", email: "london@example.com", address: "12 Aba Road, Port Harcourt", preferences: "No pepper", password: "correct horse battery" };

test("password hashing is salted scrypt and verifies", () => {
  const h1 = hashPassword("secret123"); const h2 = hashPassword("secret123");
  assert.match(h1, /^scrypt:/); assert.notEqual(h1, h2);
  assert.equal(verifyPassword("secret123", h1), true);
  assert.equal(verifyPassword("wrong", h1), false);
});

test("register, login, duplicate and wrong password", () => {
  const store = new ProfileStore();
  const { profile, token } = store.register(body);
  assert.equal(profile.name, "London Precious");
  assert.equal((profile as unknown as Record<string, unknown>).passwordHash, undefined);
  assert.equal(store.profileForToken(token)?.email, body.email);
  assert.throws(() => store.register(body), /already exists/);
  assert.throws(() => store.login({ email: body.email, password: "wrong password" }), /incorrect/);
  const again = store.login({ email: body.email, password: body.password });
  assert.equal(again.profile.id, profile.id);
  assert.throws(() => store.register({ ...body, email: "bad", password: "short" }), /valid email|8 characters/);
});

test("profile update, ticket purchase and history", () => {
  const store = new ProfileStore();
  const { token } = store.register(body);
  const updated = store.update(token, { address: "GRA Phase 2, Port Harcourt", preferences: "Extra chicken" });
  assert.match(updated.address, /GRA/);
  const ticket = store.buyTicket(token, "naija-comedy-night", 2);
  assert.equal(ticket.id, "TKT-1001"); assert.equal(ticket.totalNgn, 20000);
  assert.equal(ticket.name, "London Precious"); assert.equal(ticket.payment, "demo-no-charge");
  store.record(token, "orders", [{ id: "ORD-1001", totalNgn: 7000 }]);
  store.record(token, "orders", [{ id: "ORD-1001", totalNgn: 7000 }]);
  const h = store.historyForToken(token);
  assert.equal(h.orders.length, 1); assert.equal(h.eventTickets.length, 1);
});

test("profile auto-fills order, booking and event ticket in dialogue", () => {
  const store = new ProfileStore();
  const { profile } = store.register(body);
  const e = new DialogueEngine(); const s = newSession("p1");
  s.profile = profile; s.callerName = profile.name; s.from = profile.phone;
  assert.match(e.handle(s, "Abeg I wan two jollof"), /London Precious.*confirm/i);
  assert.match(e.handle(s, "Yes"), /ORD-1001/);
  assert.equal(e.orders[0].address, body.address);
  assert.equal(e.orders[0].phone, body.phone);
  assert.equal(e.orders[0].customerId, profile.id);
  e.handle(s, "I wan book table for two"); e.handle(s, "Tomorrow 7pm");
  assert.match(e.handle(s, "Yes"), /BKG-1001/);
  assert.equal(e.bookings[0].email, body.email);
  assert.match(e.handle(s, "I wan buy two ticket for comedy night"), /20,000.*confirm/i);
  assert.match(e.handle(s, "Yes"), /TKT-1001/);
  assert.equal(e.eventTickets[0].email, body.email);
});

test("guest event ticket flow asks name and confirms", () => {
  const e = new DialogueEngine(); const s = newSession("p2");
  assert.match(e.handle(s, "Wetin events dey?"), /Food Fest/);
  assert.match(e.handle(s, "2"), /Comedy Night.*How many/i);
  assert.match(e.handle(s, "two"), /name/i);
  assert.match(e.handle(s, "Ada"), /20,000/);
  assert.match(e.handle(s, "Yes"), /TKT-1001/);
});
