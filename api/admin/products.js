import { getSql, ensureSchema } from "../_db.js";
import { requireAdmin } from "../_auth.js";

const categories = new Set(["Medicines", "Personal Care", "Baby Care", "Healthcare Products", "Supplements", "Medical Equipment"]);
const clean = (v, max = 180) => typeof v === "string" ? v.trim().slice(0, max) : "";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    const sql = getSql();
    await ensureSchema(sql);
    if (req.method === "GET") {
      const products = await sql`SELECT id, name, category, description, price, stock, active FROM products ORDER BY created_at DESC`;
      return res.status(200).json({ admin, products });
    }
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    if (req.method === "POST") {
      const name = clean(body.name);
      const category = clean(body.category);
      const description = clean(body.description, 1000);
      const price = Number(body.price);
      const stock = Number.parseInt(body.stock, 10);
      if (!name || !categories.has(category) || !Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) return res.status(400).json({ error: "Enter a valid product name, category, price and stock." });
      const rows = await sql`INSERT INTO products (name, category, description, price, stock, active) VALUES (${name}, ${category}, ${description}, ${price}, ${stock}, TRUE) RETURNING id, name, category, description, price, stock, active`;
      return res.status(201).json({ ok: true, product: rows[0] });
    }
    if (req.method === "PATCH") {
      const id = Number(body.id);
      const name = clean(body.name);
      const category = clean(body.category);
      const description = clean(body.description, 1000);
      const price = Number(body.price);
      const stock = Number.parseInt(body.stock, 10);
      const active = body.active !== false;
      if (!Number.isSafeInteger(id) || id < 1 || !name || !categories.has(category) || !Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) return res.status(400).json({ error: "Invalid product details." });
      const rows = await sql`UPDATE products SET name=${name}, category=${category}, description=${description}, price=${price}, stock=${stock}, active=${active} WHERE id=${id} RETURNING id, name, category, description, price, stock, active`;
      if (!rows.length) return res.status(404).json({ error: "Product not found." });
      return res.status(200).json({ ok: true, product: rows[0] });
    }
    if (req.method === "DELETE") {
      const id = Number(body.id);
      if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "Invalid product." });
      const rows = await sql`DELETE FROM products WHERE id=${id} RETURNING id`;
      if (!rows.length) return res.status(404).json({ error: "Product not found." });
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("admin products failed", error);
    return res.status(503).json({ error: "Could not manage products." });
  }
}
