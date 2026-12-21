// Developer logs are private: only with DEVELOPER_LOGS=true in the server env.
export default function handler(_req, res) {
  if (process.env.DEVELOPER_LOGS !== "true") return res.status(404).json({ error: "Not found" });
  // Serverless try-it keeps state in the browser; see /api/mock/chat replies.
  res.json({ sessions: [], orders: [], bookings: [], tickets: [], note: "Stateless try-it mode: your session state travels with each chat reply." });
}
