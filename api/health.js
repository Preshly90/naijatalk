export default function handler(_req, res) {
  res.json({ ok: true, service: "naijatalk", mode: "vercel-try-it", mock: true });
}
