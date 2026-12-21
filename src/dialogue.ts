export type Lang = "pidgin" | "english";
export interface MenuItem { id: string; name: string; aliases: string[]; priceNgn: number; unit: string }
export const MENU: MenuItem[] = [
  { id: "jollof", name: "Jollof rice and chicken", aliases: ["jollof", "rice and chicken", "party rice"], priceNgn: 3500, unit: "plate" },
  { id: "egusi", name: "Egusi soup and swallow", aliases: ["egusi", "soup and swallow", "swallow"], priceNgn: 4000, unit: "plate" },
  { id: "suya", name: "Beef suya", aliases: ["suya", "beef"], priceNgn: 2500, unit: "wrap" },
  { id: "meat-pie", name: "Meat pie", aliases: ["meat pie", "pie"], priceNgn: 1200, unit: "piece" },
  { id: "zobo", name: "Zobo drink", aliases: ["zobo", "drink"], priceNgn: 800, unit: "bottle" },
];
export const SERVICES = ["haircut", "braiding", "table for two", "table for four", "repair check", "delivery slot"];
export interface Turn { role: "caller" | "agent" | "system"; text: string; at: string }
export interface Order { id: string; item: string; quantity: number; totalNgn: number; name?: string; phone?: string; status: "confirmed"; createdAt: string }
export interface Booking { id: string; service: string; when: string; whenRaw?: string; name?: string; phone?: string; status: "confirmed"; createdAt: string }
export interface Ticket { id: string; issue: string; name?: string; phone?: string; status: "open"; createdAt: string }
export interface Session {
  id: string; callSid?: string; from?: string; lang: Lang; turns: Turn[];
  stage: "idle" | "order_quantity" | "order_name" | "order_confirm" | "booking_when" | "booking_name" | "booking_confirm" | "support_issue";
  draft: Record<string, string | number>; interrupted: number; createdAt: string; updatedAt: string;
  callerName?: string; greeted?: boolean;
}
// Port Harcourt Pidgin markers. Kept to everyday expressions people actually
// use on the phone in PH, not stage slang.
const PIDGIN = /\b(abeg|wetin|dey|na|no wahala|wahala|chop|how much be|i wan|make i|make we|una|sabi|small small|sharp sharp|e don|no be|for here|waka|gist|how far|well-well|just now|i don hear|na so|take am easy|wetin dey happen)\b/i;
export function detectLang(text: string, fallback: Lang = "english"): Lang { return PIDGIN.test(text) ? "pidgin" : fallback; }
export function money(n: number): string { return `₦${n.toLocaleString("en-NG")}`; }
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
export function parseQuantity(text: string): number | undefined {
  const digit = text.match(/\b([1-9]\d?)\b/); if (digit) return Number(digit[1]);
  for (const [w, n] of Object.entries(WORD_NUM)) if (new RegExp(`\\b${w}\\b`, "i").test(text)) return n;
  return undefined;
}
export function findItem(text: string): MenuItem | undefined {
  const t = text.toLowerCase();
  return MENU.find((m) => m.aliases.some((a) => t.includes(a)));
}
function yes(text: string): boolean { return /\b(yes|yeah|correct|confirm|na so|e correct|okay|ok|proceed|do am)\b/i.test(text); }
function no(text: string): boolean { return /\b(no|cancel|stop|no be so|wrong|leave am)\b/i.test(text); }

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
// Normalise relative booking times ("tomorrow 7pm", "Saturday 7pm") to a real
// calendar date in Africa/Lagos, so bookings never store vague text.
export function normaliseWhen(text: string, now: Date = new Date()): string {
  const t = text.toLowerCase();
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (k: string) => Number(parts.find((x) => x.type === k)!.value);
  const base = Date.UTC(get("year"), get("month") - 1, get("day"));
  let offset: number | undefined;
  if (/\bday after tomorrow\b/.test(t)) offset = 2;
  else if (/\btomorrow\b/.test(t)) offset = 1;
  else if (/\btoday\b/.test(t)) offset = 0;
  else {
    const wd = WEEKDAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(t));
    if (wd >= 0) offset = (wd - new Date(base).getUTCDay() + 7) % 7;
  }
  if (offset === undefined) return text.trim();
  const date = new Date(base + offset * 86400000);
  const dateText = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(date).replace(/^(\w+),/, "$1");
  const time = t.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/) || t.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!time) return dateText;
  let hour = Number(time[1]); const minute = Number(time[2] || 0); const suffix = time[3];
  if (suffix === "pm" && hour < 12) hour += 12;
  if (suffix === "am" && hour === 12) hour = 0;
  const hour12 = hour % 12 === 0 ? 12 : hour % 12;
  const timeText = `${hour12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "pm" : "am"}`;
  return `${dateText}, ${timeText}`;
}
function cleanName(text: string): string {
  return text.replace(/^(my name is|na|i be)\s+/i, "").trim().replace(/[.!]+$/, "");
}
export class DialogueEngine {
  orders: Order[] = []; bookings: Booking[] = []; tickets: Ticket[] = [];
  constructor(private business = process.env.BUSINESS_NAME || "Mama Nkechi Kitchen and Stores") {}
  greeting(lang: Lang = "pidgin"): string {
    return lang === "pidgin"
      ? `How far, welcome to ${this.business}. Na NaijaTalk be this, we dey here for Port Harcourt. You fit order food, book service, or tell us if any wahala dey. Wetin you wan make we do for you?`
      : `Welcome to ${this.business}. This is NaijaTalk. You can order food, book a service, or report a problem. How can I help?`;
  }
  // Serve the full welcome once per session and record it, so a caller who
  // then says "How far" does not hear the whole greeting again.
  greet(s: Session): string {
    s.greeted = true;
    return this.say(s, this.greeting("pidgin"), this.greeting("english"));
  }
  private orderConfirmPrompt(s: Session): string {
    const item = MENU.find((m) => m.id === s.draft.itemId)!;
    const total = item.priceNgn * Number(s.draft.quantity);
    s.stage = "order_confirm";
    return this.say(s, `${s.draft.name}, na ${s.draft.quantity} ${item.unit} of ${item.name} be that, total na ${money(total)}. Make we run am? Talk yes make I confirm.`, `${s.draft.name}, that is ${s.draft.quantity} ${item.unit}(s) of ${item.name}, total ${money(total)}. Shall I confirm it?`);
  }
  private bookingConfirmPrompt(s: Session): string {
    s.stage = "booking_confirm";
    return this.say(s, `${s.draft.name}, make I book ${s.draft.service} for ${s.draft.when} for you? Talk yes or no.`, `${s.draft.name}, shall I book ${s.draft.service} for ${s.draft.when}? Say yes or no.`);
  }
  private say(s: Session, pidgin: string, english: string): string {
    const text = s.lang === "pidgin" ? pidgin : english;
    s.turns.push({ role: "agent", text, at: new Date().toISOString() }); s.updatedAt = new Date().toISOString();
    return text;
  }
  handle(s: Session, raw: string): string {
    const text = raw.trim(); s.lang = detectLang(text, s.lang);
    s.turns.push({ role: "caller", text, at: new Date().toISOString() });
    const t = text.toLowerCase();
    // Stage continuations first, so short answers work.
    if (s.stage === "order_quantity") {
      const q = parseQuantity(text);
      if (!q) return this.say(s, "No wahala. Tell me how many you wan, like two or three.", "Please tell me how many, for example two or three.");
      s.draft.quantity = q;
      if (s.callerName) { s.draft.name = s.callerName; return this.orderConfirmPrompt(s); }
      s.stage = "order_name";
      return this.say(s, "Na so. Wetin be your name, make we write am for the order?", "Great. What name should we put on the order?");
    }
    if (s.stage === "order_name") {
      s.draft.name = cleanName(text); s.callerName = String(s.draft.name);
      return this.orderConfirmPrompt(s);
    }
    if (s.stage === "order_confirm") {
      if (no(text) && !yes(text)) { s.stage = "idle"; s.draft = {}; return this.say(s, "No wahala at all, I don cancel am. Wetin else you wan make we do?", "No problem, I have cancelled it. What else can I do?"); }
      if (!yes(text)) return this.say(s, "Abeg, talk yes make I confirm am, or no make I cancel am.", "Please say yes to confirm, or no to cancel.");
      const item = MENU.find((m) => m.id === s.draft.itemId)!;
      const order: Order = { id: `ORD-${1001 + this.orders.length}`, item: item.name, quantity: Number(s.draft.quantity), totalNgn: item.priceNgn * Number(s.draft.quantity), name: String(s.draft.name), phone: s.from, status: "confirmed", createdAt: new Date().toISOString() };
      this.orders.push(order); s.stage = "idle"; s.draft = {};
      return this.say(s, `Na so, order ${order.id} don confirm. Total na ${money(order.totalNgn)}. We go call you once e ready, e no go tey. Thank you well-well.`, `Done. Order ${order.id} is confirmed. Total is ${money(order.totalNgn)}. We will call you when it is ready. Thank you.`);
    }
    if (s.stage === "booking_when") {
      s.draft.whenRaw = text; s.draft.when = normaliseWhen(text);
      if (s.callerName) { s.draft.name = s.callerName; return this.bookingConfirmPrompt(s); }
      s.stage = "booking_name";
      return this.say(s, `Na so, ${s.draft.when}. Wetin be your name?`, `Great, ${s.draft.when}. What is your name?`);
    }
    if (s.stage === "booking_name") {
      s.draft.name = cleanName(text); s.callerName = String(s.draft.name);
      return this.bookingConfirmPrompt(s);
    }
    if (s.stage === "booking_confirm") {
      if (no(text) && !yes(text)) { s.stage = "idle"; s.draft = {}; return this.say(s, "No wahala at all, booking don cancel.", "No problem, the booking is cancelled."); }
      if (!yes(text)) return this.say(s, "Abeg talk yes or no.", "Please say yes or no.");
      const booking: Booking = { id: `BKG-${1001 + this.bookings.length}`, service: String(s.draft.service), when: String(s.draft.when), whenRaw: s.draft.whenRaw ? String(s.draft.whenRaw) : undefined, name: String(s.draft.name), phone: s.from, status: "confirmed", createdAt: new Date().toISOString() };
      this.bookings.push(booking); s.stage = "idle"; s.draft = {};
      return this.say(s, `Booking ${booking.id} don confirm for ${booking.when}. We dey expect you, take am easy come.`, `Booking ${booking.id} is confirmed for ${booking.when}. We look forward to seeing you.`);
    }
    if (s.stage === "support_issue") {
      const ticket: Ticket = { id: `SUP-${1001 + this.tickets.length}`, issue: text, name: s.callerName, phone: s.from, status: "open", createdAt: new Date().toISOString() };
      this.tickets.push(ticket); s.stage = "idle";
      const who = s.callerName ? `${s.callerName}, ` : "";
      return this.say(s, `${who}I don hear you, and I don write am down. Ticket na ${ticket.id}. Our person go call you back just now. Sorry for the wahala, abeg.`, `${who}I have logged it as ticket ${ticket.id}. Our team will call you back shortly. Sorry for the trouble.`);
    }
    // Fresh intents
    const item = findItem(text);
    if (item && /\b(order|buy|wan|want|need|give me|chop|how much|price|cost)\b/i.test(text)) {
      if (/\b(how much|price|cost)\b/i.test(text) && !/\b(order|buy|wan|want|give me)\b/i.test(text)) {
        return this.say(s, `${item.name} na ${money(item.priceNgn)} per ${item.unit}. You wan make we prepare am for you?`, `${item.name} is ${money(item.priceNgn)} per ${item.unit}. Would you like to order?`);
      }
      s.draft = { itemId: item.id };
      const q = parseQuantity(text);
      if (q) {
        s.draft.quantity = q;
        if (s.callerName) { s.draft.name = s.callerName; return this.orderConfirmPrompt(s); }
        s.stage = "order_name";
        return this.say(s, `Na so, ${q} ${item.unit} of ${item.name}, na ${money(item.priceNgn * q)} be that. Wetin be your name?`, `${q} ${item.unit}(s) of ${item.name} is ${money(item.priceNgn * q)}. What is your name?`);
      }
      s.stage = "order_quantity";
      return this.say(s, `${item.name} na ${money(item.priceNgn)} per ${item.unit}. How many you wan make we do?`, `${item.name} is ${money(item.priceNgn)} per ${item.unit}. How many would you like?`);
    }
    if (/\b(book|booking|appointment|reserve|schedule)\b/i.test(text)) {
      const service = SERVICES.find((x) => t.includes(x)) || "table for two";
      s.draft = { service }; s.stage = "booking_when";
      return this.say(s, `No wahala at all. Which day and time you wan for ${service}?`, `Of course. What day and time would you like for ${service}?`);
    }
    if (/\b(problem|wahala|complain|complaint|wrong|bad|support|help|refund|late|cold|missing)\b/i.test(text)) {
      s.stage = "support_issue";
      return this.say(s, "Sorry about that, abeg. Tell me wetin happen, make I write am down for our team.", "I am sorry. Tell me what happened and I will log it for our team.");
    }
    if (/\b(menu|wetin una get|what do you have|food)\b/i.test(text)) {
      const list = MENU.map((m) => `${m.name}, ${money(m.priceNgn)}`).join("; ");
      return this.say(s, `For here we get ${list}. Wetin you wan chop today?`, `We have ${list}. What would you like?`);
    }
    if (/\b(open|close|hours|time una|when)\b/i.test(text)) {
      return this.say(s, "We dey open every day, from 8 for morning reach 10 for night. Anytime you reach, we dey here.", "We are open every day from 8 in the morning until 10 at night.");
    }
    if (/\b(where|location|address|dey for)\b/i.test(text)) {
      return this.say(s, "We dey for 12 Aba Road for Port Harcourt, just near the main junction. You no fit miss am.", "We are at 12 Aba Road, Port Harcourt, near the main junction.");
    }
    if (/\b(hello|hi|good morning|good afternoon|good evening|how far)\b/i.test(text)) {
      if (!s.greeted) return this.greet(s);
      const who = s.callerName ? ` ${s.callerName}` : "";
      return this.say(s, `How far${who}! Wetin you wan make we do for you?`, `Hello${who}! What would you like to do?`);
    }
    if (/\b(bye|thank|thanks|na so|finish)\b/i.test(text)) {
      return this.say(s, "Thank you well-well. Call us anytime, we dey here for you. Take care.", "Thank you very much. Call us any time, we are here for you.");
    }
    return this.say(s,
      "I don hear you. I fit help you order food, book service, tell you price, or write down any wahala. Wetin you wan make we do?",
      "I understand. I can help you order food, book a service, check prices, or log a problem. What would you like to do?");
  }
}
export function newSession(id: string, callSid?: string, from?: string): Session {
  const now = new Date().toISOString();
  return { id, callSid, from, lang: "pidgin", turns: [], stage: "idle", draft: {}, interrupted: 0, createdAt: now, updatedAt: now, greeted: false };
}
