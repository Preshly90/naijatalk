import { EVENTS, type CustomerProfile, type EventTicket } from "./profiles.js";
export { EVENTS };
export type { CustomerProfile, EventTicket };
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
export interface Order { id: string; item: string; quantity: number; totalNgn: number; name?: string; phone?: string; email?: string; address?: string; customerId?: string; status: "confirmed"; createdAt: string }
export interface Booking { id: string; service: string; when: string; whenRaw?: string; name?: string; phone?: string; email?: string; customerId?: string; status: "confirmed"; createdAt: string }
export type TicketPriority = "normal" | "high" | "urgent";
export type TicketResolution = "replacement" | "refund" | "callback" | "human" | "advice";
export interface Ticket {
  id: string; issue: string; name?: string; phone?: string;
  category: string; priority: TicketPriority; sentiment: "calm" | "upset" | "angry";
  resolution?: TicketResolution; orderId?: string; callbackPhone?: string;
  escalated: boolean; status: "open" | "escalated"; sla: string; createdAt: string;
}
export interface Session {
  id: string; callSid?: string; from?: string; lang: Lang; turns: Turn[];
  stage: "idle" | "order_quantity" | "order_name" | "order_confirm" | "booking_when" | "booking_name" | "booking_confirm" | "support_issue" | "support_resolution" | "support_callback" | "support_confirm" | "ticket_event" | "ticket_quantity" | "ticket_name" | "ticket_confirm";
  draft: Record<string, string | number>; interrupted: number; createdAt: string; updatedAt: string;
  callerName?: string; greeted?: boolean; lastOrderId?: string; pendingHandoff?: boolean; profile?: CustomerProfile;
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
export function classifyComplaint(text: string): { category: string; priority: TicketPriority; sentiment: Ticket["sentiment"] } {
  const t = text.toLowerCase();
  const angry = /\b(vex|angry|furious|useless|stupid|nonsense|rubbish|worst|never again|shout|abuse)\b/.test(t);
  const upset = angry || /\b(bad|wrong|late|cold|missing|disappointed|unhappy|complain|wahala|problem)\b/.test(t);
  let category = "general"; let priority: TicketPriority = "normal";
  if (/\b(sick|vomit|allergy|allergic|foreign object|hair|insect|poison|hospital|stomach)\b/.test(t)) { category = "food safety"; priority = "urgent"; }
  else if (/\b(never reach|not arrived|missing|no delivery|driver|late|delay|one hour|two hours)\b/.test(t)) { category = "late or missing delivery"; priority = "high"; }
  else if (/\b(wrong|not what i ordered|different|mistake)\b/.test(t)) { category = "wrong order"; priority = "high"; }
  else if (/\b(cold|stale|taste|quality|small|spoilt|burnt|raw)\b/.test(t)) { category = "food quality"; priority = "high"; }
  else if (/\b(refund|money|charged|payment|pay|transfer)\b/.test(t)) { category = "payment or refund"; priority = "high"; }
  else if (/\b(rude|staff|attitude|shouted|insult)\b/.test(t)) { category = "staff conduct"; priority = "high"; }
  if (angry && priority === "normal") priority = "high";
  return { category, priority, sentiment: angry ? "angry" : upset ? "upset" : "calm" };
}
export function parseResolution(text: string): TicketResolution | undefined {
  const t = text.toLowerCase().trim();
  if (/^(1|one)$/.test(t) || /\b(replace|replacement|another one|fresh one|send again)\b/.test(t)) return "replacement";
  if (/^(2|two)$/.test(t) || /\b(refund|money back|return my money)\b/.test(t)) return "refund";
  if (/^(3|three)$/.test(t) || /\b(call me|callback|call back|phone me)\b/.test(t)) return "callback";
  if (/^(4|four)$/.test(t) || /\b(human|manager|person|agent|supervisor|talk to somebody)\b/.test(t)) return "human";
  return undefined;
}
export class DialogueEngine {
  orders: Order[] = []; bookings: Booking[] = []; tickets: Ticket[] = []; eventTickets: EventTicket[] = [];
  constructor(private business = process.env.BUSINESS_NAME || "Mama Nkechi Kitchen and Stores") {}
  greeting(lang: Lang = "pidgin"): string {
    return lang === "pidgin"
      ? `How far, welcome to ${this.business}. Na NaijaTalk be this, we dey here for Port Harcourt. You fit order food, book service, buy event ticket, or tell us if any wahala dey. Wetin you wan make we do for you?`
      : `Welcome to ${this.business}. This is NaijaTalk. You can order food, book a service, buy event tickets, or report a problem. How can I help?`;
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
  private beginComplaint(s: Session, text: string): string {
    const c = classifyComplaint(text);
    const orderId = text.match(/\bORD-\d+\b/i)?.[0].toUpperCase() || s.lastOrderId || this.orders[this.orders.length - 1]?.id;
    s.draft = { ...s.draft, issue: text, category: c.category, priority: c.priority, sentiment: c.sentiment, ...(orderId ? { orderId } : {}) };
    const who = s.callerName ? `${s.callerName}, ` : "";
    if (c.priority === "urgent") {
      s.draft.resolution = "human"; s.draft.escalated = "yes"; s.pendingHandoff = true;
      const done = this.finishComplaint(s);
      return this.say(s,
        `${who}I am very sorry, abeg. Your health matter pass everything. If you dey feel sick well-well, abeg seek medical help sharp-sharp. ${done}`,
        `${who}I am very sorry. Your health comes first. If you feel seriously unwell, please seek medical help right away. ${done}`);
    }
    s.stage = "support_resolution";
    const calm = c.sentiment === "angry"
      ? "I hear you, and I understand why you dey vex. Abeg no vex, na our fault and we go make am right."
      : "I am very sorry, abeg. Na no be the service wey we suppose give you.";
    const calmEn = c.sentiment === "angry"
      ? "I hear you, and I understand why you are angry. I am truly sorry, this is on us and we will make it right."
      : "I am very sorry. This is not the service we should have given you.";
    return this.say(s,
      `${who}${calm} I don write am down as ${c.category}${orderId ? ` for order ${orderId}` : ""}, priority na ${c.priority}. Wetin go make you happy pass: talk 1 for fresh replacement, 2 for refund, 3 make we call you back, or 4 make manager talk to you.`,
      `${who}${calmEn} I have noted this as ${c.category}${orderId ? ` for order ${orderId}` : ""}, priority ${c.priority}. What would make this right: say 1 for a fresh replacement, 2 for a refund, 3 for a callback, or 4 to speak with a manager.`);
  }
  private finishComplaint(s: Session): string {
    const resolution = (String(s.draft.resolution || "callback") as TicketResolution);
    const priority = (String(s.draft.priority || "normal") as TicketPriority);
    const escalated = s.draft.escalated === "yes" || resolution === "human" || priority === "urgent";
    const sla = priority === "urgent" ? "manager callback within 15 minutes" : priority === "high" ? "callback within 1 hour" : "callback within 4 working hours";
    const ticket: Ticket = {
      id: `SUP-${1001 + this.tickets.length}`, issue: String(s.draft.issue || ""), name: s.callerName, phone: s.profile?.phone || s.from,
      category: String(s.draft.category || "general"), priority,
      sentiment: (String(s.draft.sentiment || "upset") as Ticket["sentiment"]),
      resolution, orderId: s.draft.orderId ? String(s.draft.orderId) : undefined,
      callbackPhone: s.draft.callbackPhone ? String(s.draft.callbackPhone) : s.from,
      escalated, status: escalated ? "escalated" : "open", sla, createdAt: new Date().toISOString(),
    };
    this.tickets.push(ticket); s.stage = "idle"; s.draft = {};
    const who = s.callerName ? `${s.callerName}, ` : "";
    const actionPidgin = resolution === "refund" ? "We don start your refund request, manager go confirm am before money move"
      : resolution === "replacement" ? "We don arrange fresh replacement for you"
      : resolution === "human" ? "I don escalate am to manager, person go talk to you"
      : "We go call you back";
    const actionEn = resolution === "refund" ? "Your refund request is started, a manager will confirm it before any money moves"
      : resolution === "replacement" ? "A fresh replacement is arranged for you"
      : resolution === "human" ? "I have escalated this to a manager who will speak with you"
      : "We will call you back";
    return this.say(s,
      `${who}thank you for your patience. Ticket na ${ticket.id}, priority ${priority}. ${actionPidgin}. ${sla}. Sorry again for the wahala, abeg. Anything else wey I fit do for you?`,
      `${who}thank you for your patience. Your ticket is ${ticket.id}, priority ${priority}. ${actionEn}. ${sla}. Sorry again for the trouble. Is there anything else I can do?`);
  }

  private eventList(s: Session): string {
    const list = EVENTS.map((e, i) => `${i + 1}. ${e.name}, ${e.date}, ${e.venue}, ${money(e.priceNgn)} per ticket`).join("; ");
    return this.say(s, `Events wey dey: ${list}. Which one you wan buy ticket for? Talk the number or the name.`, `Events available: ${list}. Which would you like tickets for? Say the number or name.`);
  }
  private ticketConfirmPrompt(s: Session): string {
    const ev = EVENTS.find((e) => e.id === s.draft.eventId)!;
    const total = ev.priceNgn * Number(s.draft.quantity);
    s.stage = "ticket_confirm";
    return this.say(s,
      `${s.draft.name}, na ${s.draft.quantity} ticket for ${ev.name}, ${ev.date} for ${ev.venue}. Total na ${money(total)}. Na demo, we no go charge you. Make I confirm am? Talk yes or no.`,
      `${s.draft.name}, that is ${s.draft.quantity} ticket(s) for ${ev.name}, ${ev.date} at ${ev.venue}. Total ${money(total)}. This is a demo, you will not be charged. Shall I confirm? Say yes or no.`);
  }
  private startTicket(s: Session, text: string): string {
    const t = text.toLowerCase();
    const ev = EVENTS.find((e) => e.aliases.some((a) => t.includes(a)) || t.includes(e.name.toLowerCase()));
    if (!ev) { s.stage = "ticket_event"; return this.eventList(s); }
    s.draft = { eventId: ev.id };
    const q = parseQuantity(text.replace(/ticket[s]?/gi, ""));
    if (q && q <= 20 && /\b(one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b/i.test(text) && !/\b202\d\b/.test(text)) {
      s.draft.quantity = q;
      if (s.callerName) { s.draft.name = s.callerName; return this.ticketConfirmPrompt(s); }
      s.stage = "ticket_name";
      return this.say(s, `Na so, ${q} ticket for ${ev.name}. Wetin be your name?`, `${q} ticket(s) for ${ev.name}. What is your name?`);
    }
    s.stage = "ticket_quantity";
    return this.say(s, `${ev.name} ticket na ${money(ev.priceNgn)} each, ${ev.date}. How many ticket you wan?`, `${ev.name} tickets are ${money(ev.priceNgn)} each, ${ev.date}. How many would you like?`);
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
      const order: Order = { id: `ORD-${1001 + this.orders.length}`, item: item.name, quantity: Number(s.draft.quantity), totalNgn: item.priceNgn * Number(s.draft.quantity), name: String(s.draft.name), phone: s.profile?.phone || s.from, email: s.profile?.email, address: s.profile?.address || undefined, customerId: s.profile?.id, status: "confirmed", createdAt: new Date().toISOString() };
      this.orders.push(order); s.lastOrderId = order.id; s.stage = "idle"; s.draft = {};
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
      const booking: Booking = { id: `BKG-${1001 + this.bookings.length}`, service: String(s.draft.service), when: String(s.draft.when), whenRaw: s.draft.whenRaw ? String(s.draft.whenRaw) : undefined, name: String(s.draft.name), phone: s.profile?.phone || s.from, email: s.profile?.email, customerId: s.profile?.id, status: "confirmed", createdAt: new Date().toISOString() };
      this.bookings.push(booking); s.stage = "idle"; s.draft = {};
      return this.say(s, `Booking ${booking.id} don confirm for ${booking.when}. We dey expect you, take am easy come.`, `Booking ${booking.id} is confirmed for ${booking.when}. We look forward to seeing you.`);
    }

    if (s.stage === "ticket_event") {
      const n = parseQuantity(text);
      const ev = (n && EVENTS[n - 1]) || EVENTS.find((e) => e.aliases.some((a) => t.includes(a)));
      if (!ev) return this.eventList(s);
      return this.startTicket(s, ev.name);
    }
    if (s.stage === "ticket_quantity") {
      const q = parseQuantity(text);
      if (!q) return this.say(s, "No wahala. How many ticket you wan, like one or two?", "How many tickets would you like, for example one or two?");
      s.draft.quantity = q;
      if (s.callerName) { s.draft.name = s.callerName; return this.ticketConfirmPrompt(s); }
      s.stage = "ticket_name";
      return this.say(s, "Na so. Wetin be your name for the ticket?", "Great. What name should be on the ticket?");
    }
    if (s.stage === "ticket_name") {
      s.draft.name = cleanName(text); s.callerName = String(s.draft.name);
      return this.ticketConfirmPrompt(s);
    }
    if (s.stage === "ticket_confirm") {
      if (no(text) && !yes(text)) { s.stage = "idle"; s.draft = {}; return this.say(s, "No wahala at all, ticket don cancel. Nothing charged.", "No problem, the ticket purchase is cancelled. Nothing was charged."); }
      if (!yes(text)) return this.say(s, "Abeg talk yes make I confirm ticket, or no make I cancel am.", "Please say yes to confirm the tickets, or no to cancel.");
      const ev = EVENTS.find((e) => e.id === s.draft.eventId)!;
      const ticket: EventTicket = { id: `TKT-${1001 + this.eventTickets.length}`, eventId: ev.id, event: ev.name, venue: ev.venue, date: ev.date, quantity: Number(s.draft.quantity), totalNgn: ev.priceNgn * Number(s.draft.quantity), name: String(s.draft.name), phone: s.profile?.phone || s.from, email: s.profile?.email, status: "confirmed", payment: "demo-no-charge", createdAt: new Date().toISOString() };
      this.eventTickets.push(ticket); s.stage = "idle"; s.draft = {};
      return this.say(s, `Na so, ticket ${ticket.id} don confirm: ${ticket.quantity} ticket for ${ev.name}, ${ev.date}. Total na ${money(ticket.totalNgn)}, demo so nothing charged. Show this code for gate. Thank you well-well.`, `Done. Ticket ${ticket.id} is confirmed: ${ticket.quantity} ticket(s) for ${ev.name}, ${ev.date}. Total ${money(ticket.totalNgn)}, demo so nothing was charged. Show this code at the gate. Thank you.`);
    }
    if (s.stage === "support_issue") return this.beginComplaint(s, text);
    if (s.stage === "support_resolution") {
      const resolution = parseResolution(text);
      if (!resolution) return this.say(s,
        "No wahala, make we settle am step by step. Talk 1 for fresh replacement, 2 for refund, 3 make we call you back, or 4 make manager talk to you.",
        "Let us settle this step by step. Say 1 for a fresh replacement, 2 for a refund, 3 for a callback, or 4 to speak with a manager.");
      s.draft.resolution = resolution;
      if (resolution === "human") {
        s.draft.escalated = "yes"; s.pendingHandoff = true;
        return this.finishComplaint(s);
      }
      if (resolution === "callback") {
        s.stage = "support_callback";
        return this.say(s,
          `No wahala. Na ${s.from || "this your number"} we go call back, abi another number? Talk yes, or drop the number.`,
          `Of course. Should we call ${s.from || "this number"} back, or another number? Say yes, or give the number.`);
      }
      s.stage = "support_confirm";
      const orderRef = s.draft.orderId ? ` for order ${s.draft.orderId}` : "";
      return this.say(s,
        `I understand. You wan ${resolution === "refund" ? "refund" : "fresh replacement"}${orderRef}. Make I arrange am like that? Talk yes or no.`,
        `I understand. You would like a ${resolution}${orderRef}. Shall I arrange that? Say yes or no.`);
    }
    if (s.stage === "support_callback") {
      const phone = text.match(/(?:\+?234|0)[0-9\s-]{9,14}/)?.[0].replace(/[\s-]/g, "");
      s.draft.callbackPhone = phone || s.from || "";
      return this.finishComplaint(s);
    }
    if (s.stage === "support_confirm") {
      if (no(text) && !yes(text)) {
        s.stage = "support_resolution";
        return this.say(s,
          "No wahala at all, we no go do that one. Wetin go make you happy: 1 replacement, 2 refund, 3 callback, or 4 manager?",
          "No problem, we will not do that. What would make this right: 1 replacement, 2 refund, 3 callback, or 4 manager?");
      }
      if (!yes(text)) return this.say(s, "Abeg talk yes make I arrange am, or no make we choose another way.", "Please say yes to arrange it, or no to choose another option.");
      return this.finishComplaint(s);
    }
    // Fresh intents
    if (/\b(problem|wahala|complain|complaint|wrong|bad|support|refund|late|cold|missing|vex|angry|sick|vomit|rude|never reach|not arrived)\b/i.test(text)) {
      // A detailed complaint is understood at once; a vague one asks for detail.
      if (text.split(/\s+/).length >= 4) return this.beginComplaint(s, text);
      s.stage = "support_issue";
      return this.say(s, "Sorry about that, abeg. Tell me wetin happen, make I write am down and settle am for you.", "I am sorry. Tell me what happened and I will log it and help settle it.");
    }
    if (/\b(human|manager|supervisor|talk to somebody)\b/i.test(text)) {
      s.draft = { issue: text, category: "human request", priority: "high", sentiment: "upset", resolution: "human", escalated: "yes" };
      s.pendingHandoff = true;
      return this.finishComplaint(s);
    }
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

    if (/\b(ticket|tickets|event|events|concert|comedy|festival)\b/i.test(text) && !/\b(SUP|support)\b/i.test(text)) {
      if (/\b(wetin|what|list|show|available|dey)\b/i.test(text) && !/\b(buy|wan|want|book|get)\b/i.test(text)) { s.stage = "ticket_event"; return this.eventList(s); }
      return this.startTicket(s, text);
    }
    if (/\b(book|booking|appointment|reserve|schedule)\b/i.test(text)) {
      const service = SERVICES.find((x) => t.includes(x)) || "table for two";
      s.draft = { service }; s.stage = "booking_when";
      return this.say(s, `No wahala at all. Which day and time you wan for ${service}?`, `Of course. What day and time would you like for ${service}?`);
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
