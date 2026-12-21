import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export interface CustomerProfile {
  id: string; name: string; phone: string; email: string; address: string;
  preferences: string; createdAt: string; updatedAt: string;
}
export interface EventInfo { id: string; name: string; venue: string; date: string; priceNgn: number; aliases: string[] }
export const EVENTS: EventInfo[] = [
  { id: "ph-food-fest", name: "Port Harcourt Food Fest", venue: "Pleasure Park, Port Harcourt", date: "Saturday 10 January 2027, 12:00 pm", priceNgn: 5000, aliases: ["food fest", "food festival"] },
  { id: "naija-comedy-night", name: "Naija Comedy Night", venue: "Aztech Arcum, Port Harcourt", date: "Friday 16 January 2027, 7:00 pm", priceNgn: 10000, aliases: ["comedy night", "comedy show", "comedy"] },
  { id: "afrobeats-live", name: "Afrobeats Live PH", venue: "Yakubu Gowon Stadium, Port Harcourt", date: "Saturday 24 January 2027, 6:00 pm", priceNgn: 15000, aliases: ["afrobeats live", "afrobeats", "concert"] },
];
export interface EventTicket {
  id: string; eventId: string; event: string; venue: string; date: string;
  quantity: number; totalNgn: number; name?: string; phone?: string; email?: string;
  status: "confirmed"; payment: "demo-no-charge"; createdAt: string;
}
interface Account extends CustomerProfile { passwordHash: string }
export interface History { orders: unknown[]; bookings: unknown[]; tickets: unknown[]; eventTickets: EventTicket[] }

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}
export function verifyPassword(password: string, stored: string): boolean {
  const [, salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}
const clean = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
export function validateProfileInput(body: Record<string, unknown>, needPassword = true): string | null {
  if (clean(body.name).length < 2) return "Name is required";
  if (!/^[+\d][\d\s-]{6,}$/.test(clean(body.phone))) return "A valid phone number is required";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(body.email))) return "A valid email is required";
  if (needPassword && clean(body.password).length < 8) return "Password must be at least 8 characters";
  return null;
}
function publicProfile(a: Account): CustomerProfile {
  const { passwordHash: _omit, ...rest } = a; return rest;
}

// In-memory store for the demo/try-it deployment. Production should swap this
// for a database; the API surface stays the same.
export class ProfileStore {
  private accounts = new Map<string, Account>(); // by email
  private sessions = new Map<string, string>(); // token -> email
  private history = new Map<string, History>();
  register(body: Record<string, unknown>): { profile: CustomerProfile; token: string } {
    const err = validateProfileInput(body); if (err) throw new Error(err);
    const email = clean(body.email).toLowerCase();
    if (this.accounts.has(email)) throw new Error("An account with this email already exists. Please log in.");
    const now = new Date().toISOString();
    const account: Account = {
      id: `CUS-${1001 + this.accounts.size}`, name: clean(body.name, 80), phone: clean(body.phone, 30),
      email, address: clean(body.address, 300), preferences: clean(body.preferences, 300),
      passwordHash: hashPassword(clean(body.password)), createdAt: now, updatedAt: now,
    };
    this.accounts.set(email, account);
    this.history.set(email, { orders: [], bookings: [], tickets: [], eventTickets: [] });
    return { profile: publicProfile(account), token: this.newSession(email) };
  }
  login(body: Record<string, unknown>): { profile: CustomerProfile; token: string; history: History } {
    const email = clean(body.email).toLowerCase();
    const account = this.accounts.get(email);
    if (!account || !verifyPassword(clean(body.password), account.passwordHash)) throw new Error("Email or password is incorrect");
    return { profile: publicProfile(account), token: this.newSession(email), history: this.getHistory(email) };
  }
  private newSession(email: string): string {
    const token = randomBytes(32).toString("hex");
    this.sessions.set(token, email); return token;
  }
  logout(token: string): void { this.sessions.delete(token); }
  profileForToken(token: string): CustomerProfile | null {
    const email = this.sessions.get(token); if (!email) return null;
    const a = this.accounts.get(email); return a ? publicProfile(a) : null;
  }
  update(token: string, body: Record<string, unknown>): CustomerProfile {
    const email = this.sessions.get(token); if (!email) throw new Error("Please log in again");
    const a = this.accounts.get(email)!;
    const merged = { ...a, ...body, email };
    const err = validateProfileInput(merged, false); if (err) throw new Error(err);
    a.name = clean(body.name ?? a.name, 80); a.phone = clean(body.phone ?? a.phone, 30);
    a.address = clean(body.address ?? a.address, 300); a.preferences = clean(body.preferences ?? a.preferences, 300);
    a.updatedAt = new Date().toISOString();
    return publicProfile(a);
  }
  getHistory(email: string): History {
    return this.history.get(email) || { orders: [], bookings: [], tickets: [], eventTickets: [] };
  }
  historyForToken(token: string): History {
    const email = this.sessions.get(token); if (!email) throw new Error("Please log in again");
    return this.getHistory(email);
  }
  record(token: string, kind: keyof History, items: unknown[]): History {
    const email = this.sessions.get(token); if (!email) throw new Error("Please log in again");
    const h = this.getHistory(email);
    const seen = new Set((h[kind] as { id?: string }[]).map((x) => x.id));
    for (const item of items) {
      const id = (item as { id?: string })?.id;
      if (id && !seen.has(id)) { (h[kind] as unknown[]).push(item); seen.add(id); }
    }
    this.history.set(email, h); return h;
  }
  buyTicket(token: string, eventId: string, quantity: number): EventTicket {
    const profile = this.profileForToken(token); if (!profile) throw new Error("Please log in again");
    const ev = EVENTS.find((e) => e.id === eventId); if (!ev) throw new Error("Event not found");
    const qty = Math.max(1, Math.min(20, Math.floor(quantity) || 1));
    const h = this.getHistory(profile.email);
    const ticket: EventTicket = {
      id: `TKT-${1001 + h.eventTickets.length}`, eventId: ev.id, event: ev.name, venue: ev.venue, date: ev.date,
      quantity: qty, totalNgn: ev.priceNgn * qty, name: profile.name, phone: profile.phone, email: profile.email,
      status: "confirmed", payment: "demo-no-charge", createdAt: new Date().toISOString(),
    };
    h.eventTickets.push(ticket); this.history.set(profile.email, h);
    return ticket;
  }
}
export const profileStore = new ProfileStore();
export function bearer(req: { headers: Record<string, unknown> }): string {
  return String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
}
