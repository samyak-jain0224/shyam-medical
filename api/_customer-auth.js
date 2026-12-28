import { createRemoteJWKSet, jwtVerify } from "jose";

const jwks = process.env.NEON_AUTH_JWKS_URL
  ? createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL))
  : null;

export async function requireCustomer(req, res) {
  const header = req.headers.authorization || "";
  if (!header.toLowerCase().startsWith("bearer ") || !jwks || !process.env.NEON_AUTH_BASE_URL) {
    res.status(401).json({ error: "Please sign in to your customer account first." });
    return null;
  }
  try {
    const issuer = new URL(process.env.NEON_AUTH_BASE_URL).origin;
    const { payload } = await jwtVerify(header.slice(7), jwks, {
      algorithms: ["EdDSA"], issuer, audience: issuer
    });
    const email = String(payload.email || "").trim().toLowerCase();
    if (!payload.sub || !email || payload.emailVerified !== true || payload.banned === true) {
      res.status(403).json({ error: "Please verify your email before continuing." });
      return null;
    }
    return { userId: String(payload.sub), email, name: String(payload.name || "") };
  } catch (error) {
    console.error("customer token verification failed", error);
    res.status(401).json({ error: "Your session expired. Please sign in again." });
    return null;
  }
}
