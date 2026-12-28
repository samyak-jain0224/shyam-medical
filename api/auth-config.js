export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const authUrl = process.env.NEON_AUTH_BASE_URL;
  if (!authUrl) return res.status(503).json({ error: "Admin authentication is not configured on this deployment." });
  return res.status(200).json({ authUrl });
}
