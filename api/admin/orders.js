import { getSql, ensureSchema } from "../_db.js";
import { requireAdmin } from "../_auth.js";

const statuses = new Set(["Received", "Prescription Review", "Confirmed", "Preparing", "Out for delivery", "Completed", "Cancelled"]);

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const admin = await requireAdmin(req, res);
  if (!admin) return;
  try {
    const sql = getSql();
    await ensureSchema(sql);
    if (req.method === "GET") {
      const orders = await sql`
        SELECT id, customer_name, phone, address, items, total, payment_method, status,
               prescription_required, prescription_name, prescription_mime, prescription_data, created_at
        FROM orders ORDER BY created_at DESC LIMIT 200
      `;
      return res.status(200).json({ admin, orders });
    }
    if (req.method === "PATCH") {
      const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
      const id = Number(body.id);
      const status = String(body.status || "");
      if (!Number.isSafeInteger(id) || id < 1 || !statuses.has(status)) return res.status(400).json({ error: "Invalid order or status." });
      const rows = await sql`UPDATE orders SET status = ${status} WHERE id = ${id} RETURNING id, status`;
      if (!rows.length) return res.status(404).json({ error: "Order not found." });
      return res.status(200).json({ ok: true, order: rows[0] });
    }
    return res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    console.error("admin orders failed", error);
    return res.status(503).json({ error: "Could not load or update orders." });
  }
}
