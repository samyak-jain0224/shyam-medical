import { getSql, ensureSchema } from "./_db.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  try {
    const sql = getSql();
    await ensureSchema(sql);
    const products = await sql`
      SELECT id, name, category, description, price, stock
      FROM products
      WHERE active = TRUE
      ORDER BY category, name
    `;
    return res.status(200).json({ products });
  } catch (error) {
    console.error("products endpoint failed", error);
    return res.status(503).json({ error: "Products are temporarily unavailable" });
  }
}
