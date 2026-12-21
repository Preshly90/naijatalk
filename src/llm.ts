/** Optional LLM for unknown questions. Orders, bookings and prices stay deterministic. */
export async function llmFallback(question: string, lang: string): Promise<string | undefined> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return undefined;
  const base = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: [
          { role: "system", content: `You are NaijaTalk, a phone agent for a Nigerian kitchen and store in Port Harcourt. Reply in ${lang === "pidgin" ? "natural Port Harcourt Pidgin, the way people talk on the phone in PH: warm and clear, expressions like how far, no wahala, make we, well-well used sparingly, never caricature or stage slang" : "simple English"}, one or two short spoken sentences. Never invent prices, orders or bookings. If unsure, offer to log a support ticket.` },
          { role: "user", content: question },
        ],
        max_tokens: 90, temperature: 0.4,
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return undefined;
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return json.choices?.[0]?.message?.content?.trim() || undefined;
  } catch { return undefined; }
}
