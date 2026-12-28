import { createRemoteJWKSet, jwtVerify } from "jose";

const admins = new Map([
  ["jainsamyak0224@gmail.com", { name: "Samyak", role: "Test Admin" }],
  ["rohitdaluka55@gmail.com", { name: "Rohit Daluka", role: "Permanent Admin" }]
]);
const jwks = process.env.NEON_AUTH_JWKS_URL
  ? createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL))
  : null;

export async function requireAdmin(req, res) {
  const header = req.headers.authorization || "";
  if (!header.toLowerCase().startsWith("bearer ") || !jwks || !process.env.NEON_AUTH_BASE_URL) {
    res.status(401).json({ error: "Please sign in with an approved admin Google account." });
    return null;
  }
  try {
    const issuer = new URL(process.env.NEON_AUTH_BASE_URL).origin;
    const { payload } = await jwtVerify(header.slice(7), jwks, {
      algorithms: ["EdDSA"],
      issuer,
      audience: issuer
    });
    const email = String(payload.email || "").toLowerCase();
    const admin = admins.get(email);
    if (!admin || payload.emailVerified !== true || payload.banned === true) {
      res.status(403).json({ error: "This verified email is not authorized for the Shyam Medical admin portal." });
      return null;
    }
    return { email, ...admin, userId: payload.sub };
  } catch (error) {
    console.error("admin token verification failed", error);
    res.status(401).json({ error: "Your session expired. Please sign in again." });
    return null;
  }
}
