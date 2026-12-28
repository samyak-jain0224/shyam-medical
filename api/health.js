import { getSql, ensureSchema } from "./_db.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  try {
    const sql = getSql();
    await ensureSchema(sql);
    const rows = await sql`SELECT current_database() AS database`;
    return res.status(200).json({ ok: true, database: "connected", schema: "initialized", name: rows[0]?.database ?? null });
  } catch (error) {
    console.error("health check failed", error);
    return res.status(503).json({ ok: false, database: "unavailable" });
  }
}
