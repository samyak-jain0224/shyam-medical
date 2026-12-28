import { getSql, ensureSchema } from "./_db.js";

const text = (v, max = 500) => typeof v === "string" ? v.trim().slice(0, max) : "";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const customerName = text(body.customerName, 100);
    const phone = text(body.phone, 20).replace(/[\s-]/g, "");
    const address = text(body.address, 1000);
    const paymentMethod = body.paymentMethod === "ONLINE" ? "ONLINE" : "COD";
    const items = Array.isArray(body.items) ? body.items.slice(0, 30).map((item) => ({
      name: text(item?.name, 120),
      quantity: Math.max(1, Math.min(50, Number.parseInt(item?.quantity, 10) || 1))
    })).filter((item) => item.name) : [];
    const total = Number(body.total);
    if (!customerName || !/^\+?[0-9]{10,13}$/.test(phone) || !address || !items.length || !Number.isFinite(total) || total < 0 || total > 1000000) {
      return res.status(400).json({ error: "Please provide valid customer, delivery and order details." });
    }
    const sql = getSql();
    await ensureSchema(sql);
    const rows = await sql`
      INSERT INTO orders (customer_name, phone, address, items, total, payment_method, status, prescription_required)
      VALUES (${customerName}, ${phone}, ${address}, ${JSON.stringify(items)}::jsonb, ${total}, ${paymentMethod}, 'Received', ${Boolean(body.prescriptionRequired)})
      RETURNING id, status, created_at
    `;
    return res.status(201).json({ ok: true, order: { id: rows[0].id, status: rows[0].status, createdAt: rows[0].created_at } });
  } catch (error) {
    console.error("order creation failed", error);
    return res.status(503).json({ error: "Could not place the order right now. Please contact the store." });
  }
}
