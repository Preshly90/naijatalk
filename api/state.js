export default function handler(_req, res) {
  // Serverless try-it keeps state in the browser; see /api/mock/chat replies.
  res.json({ sessions: [], orders: [], bookings: [], tickets: [], note: "Stateless try-it mode: your session state travels with each chat reply." });
}
