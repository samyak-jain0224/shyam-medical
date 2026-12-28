import { getSql, ensureSchema } from "./_db.js";
import { requireCustomer } from "./_customer-auth.js";

const text = (v, max = 500) => typeof v === "string" ? v.trim().slice(0, max) : "";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!['GET','POST'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' });
  try {
    const customer = await requireCustomer(req, res);
    if (!customer) return;
    const sql = getSql();
    await ensureSchema(sql);
    if (req.method === 'GET') {
      const rows = await sql`SELECT id, ROW_NUMBER() OVER (PARTITION BY customer_user_id ORDER BY created_at ASC, id ASC) AS customer_order_number, customer_name, phone, address, items, total, payment_method, status, prescription_required, created_at FROM orders WHERE customer_user_id = ${customer.userId} ORDER BY created_at DESC, id DESC LIMIT 100`;
      return res.status(200).json({ ok: true, orders: rows });
    }
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const customerName = text(body.customerName, 100);
    const phone = text(body.phone, 20).replace(/[\s-]/g, "");
    const address = text(body.address, 1000);
    const paymentMethod = body.paymentMethod === "ONLINE" ? "ONLINE" : "COD";
    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 30) : [];
    const items = rawItems.map((item) => ({
      productId: Number.parseInt(item?.productId ?? item?.id, 10),
      name: text(item?.name, 120),
      quantity: Math.max(1, Math.min(50, Number.parseInt(item?.quantity, 10) || 1))
    }));
    const total = Number(body.total);
    const prescriptionRequired = Boolean(body.prescriptionRequired);
    const incomingPrescriptions = Array.isArray(body.prescriptions) ? body.prescriptions : (body.prescription ? [body.prescription] : []);
    let prescriptionName = null, prescriptionMime = null, prescriptionData = null;
    if (prescriptionRequired) {
      if (!incomingPrescriptions.length) return res.status(400).json({ error: "Please upload at least one prescription file." });
      if (incomingPrescriptions.length > 3) return res.status(400).json({ error: "You can upload up to 3 prescription files. Please send additional files to the store on WhatsApp." });
      const saved = [];
      for (const file of incomingPrescriptions) {
        const match = typeof file?.data === "string" ? file.data.match(/^data:([^;]+);base64,([A-Za-z0-9+/=]+)$/) : null;
        if (!match || !["application/pdf", "image/jpeg", "image/png"].includes(match[1])) return res.status(400).json({ error: "Prescription files must be PDF, JPG or PNG." });
        if (match[2].length > 1400000) return res.status(413).json({ error: "Each prescription file must be 1 MB or smaller." });
        saved.push({ name: text(file.name, 160) || "prescription", mime: match[1], data: match[2] });
      }
      prescriptionData = JSON.stringify(saved);
      prescriptionName = saved.length === 1 ? saved[0].name : `${saved.length} prescription files`;
      prescriptionMime = saved.length === 1 ? saved[0].mime : "multiple";
    }
    if (!customerName || !/^\+?[0-9]{10,13}$/.test(phone) || !address || (!items.length && !prescriptionRequired) || !Number.isFinite(total) || total < 0 || total > 1000000) {
      return res.status(400).json({ error: "Please provide valid customer, delivery and order details." });
    }
    if (items.some((item) => !Number.isSafeInteger(item.productId) || item.productId < 1 || !item.name) || (rawItems.length && !items.length)) {
      return res.status(400).json({ error: "Please refresh the catalogue and add your products again." });
    }
    const stockRequest = JSON.stringify(items.map((item) => ({ id: item.productId, quantity: item.quantity })));
    const rows = await sql`
      WITH requested AS (
        SELECT id, SUM(quantity)::INTEGER AS quantity
        FROM jsonb_to_recordset(${stockRequest}::jsonb) AS x(id BIGINT, quantity INTEGER)
        GROUP BY id
      ),
      locked AS MATERIALIZED (
        SELECT p.id, p.stock, p.active, r.quantity
        FROM products p
        JOIN requested r ON r.id = p.id
        FOR UPDATE OF p
      ),
      valid AS (
        SELECT
          (SELECT COUNT(*) FROM locked) = (SELECT COUNT(*) FROM requested)
          AND NOT EXISTS (SELECT 1 FROM locked WHERE active IS NOT TRUE OR stock < quantity) AS ok
      ),
      updated AS (
        UPDATE products p
        SET stock = p.stock - l.quantity
        FROM locked l, valid v
        WHERE v.ok AND p.id = l.id
        RETURNING p.id
      ),
      inserted AS (
        INSERT INTO orders (customer_name, phone, address, items, total, payment_method, status, prescription_required, prescription_name, prescription_mime, prescription_data, customer_user_id, customer_email)
        SELECT ${customerName}, ${phone}, ${address}, ${JSON.stringify(items.map(({productId,name,quantity})=>({productId,name,quantity})))}::jsonb, ${total}, ${paymentMethod}, 'Received', ${prescriptionRequired}, ${prescriptionName}, ${prescriptionMime}, ${prescriptionData}, ${customer.userId}, ${customer.email}
        FROM valid WHERE ok
        RETURNING id, status, created_at
      )
      SELECT valid.ok AS stock_ok, inserted.id, inserted.status, inserted.created_at
      FROM valid LEFT JOIN inserted ON TRUE
    `;
    if (!rows[0]?.stock_ok) return res.status(409).json({ error: "One or more products are out of stock or the available stock has changed. Please refresh the catalogue and update your cart." });
    return res.status(201).json({ ok: true, order: { id: rows[0].id, status: rows[0].status, createdAt: rows[0].created_at } });
  } catch (error) {
    console.error("order creation failed", error);
    return res.status(503).json({ error: "Could not place the order right now. Please contact the store." });
  }
}
