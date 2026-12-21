/**
 * Display text -> spoken text for TTS.
 *
 * Transcripts and the dashboard keep normal spelling. Only what is sent to
 * ConversationRelay is respelled, so a Nigerian-accent ElevenLabs voice
 * pronounces local words the Port Harcourt way instead of guessing.
 * Set TTS_PHONETIC_SPELLINGS=false to send display spelling unchanged
 * (money and reference IDs are still spoken in words either way, because
 * "₦7,000" and "ORD-1001" read badly verbatim).
 */
const PHONETIC: Record<string, string> = {
  naijatalk: "Ny-jah Talk",
  naija: "Ny-jah",
  pidgin: "Pijin",
  jollof: "jol-lof",
  egusi: "eh-goo-see",
  suya: "soo-yah",
  zobo: "zoh-boh",
  abeg: "ah-beg",
  wetin: "weh-tin",
  wahala: "wah-hah-lah",
  una: "oo-nah",
  sabi: "sah-bee",
  nkechi: "en-keh-chee",
  aba: "ah-bah",
  "well-well": "well well",
  "sharp-sharp": "sharp sharp",
};

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

export function numberWords(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred` + (n % 100 ? ` and ${numberWords(n % 100)}` : "");
  if (n < 1_000_000) return `${numberWords(Math.floor(n / 1000))} thousand` + (n % 1000 ? ` ${numberWords(n % 1000)}` : "");
  return `${numberWords(Math.floor(n / 1_000_000))} million` + (n % 1_000_000 ? ` ${numberWords(n % 1_000_000)}` : "");
}

export function spokenText(text: string, env: NodeJS.ProcessEnv = process.env): string {
  let out = text;
  // ₦7,000 -> seven thousand naira
  out = out.replace(/₦\s?([\d,]+)/g, (_m, amount: string) => `${numberWords(Number(amount.replace(/,/g, "")))} naira`);
  // ORD-1001 -> order O R D one zero zero one (letters and digits read clearly)
  out = out.replace(/\b(ORD|BKG|SUP)-(\d+)\b/g, (_m, prefix: string, digits: string) => {
    const kind = prefix === "ORD" ? "order" : prefix === "BKG" ? "booking" : "ticket";
    return `${kind} ${prefix.split("").join(" ")} ${digits.split("").map((d) => ONES[Number(d)]).join(" ")}`;
  });
  if ((env.TTS_PHONETIC_SPELLINGS || "true").toLowerCase() === "false") return out;
  for (const [word, spoken] of Object.entries(PHONETIC)) {
    out = out.replace(new RegExp(`\\b${word}\\b`, "gi"), (match) =>
      match[0] === match[0].toUpperCase() ? spoken[0].toUpperCase() + spoken.slice(1) : spoken);
  }
  return out;
}
