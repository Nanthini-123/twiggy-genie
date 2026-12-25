import crypto from "node:crypto";
import { config } from "./config.js";
import { query } from "./db.js";
import { canonicalizeAllergens, normalizeDiet } from "./policy.js";

function b64url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

function unb64url(str) {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(padded, "base64").toString("utf-8");
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, keyHex] = stored.split(":");
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function signJwt(payload, expiresInSeconds = config.jwtExpiresInSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSeconds }));
  const sig = b64url(
    crypto.createHmac("sha256", config.jwtSecret).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${sig}`;
}

export function verifyJwt(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expected = b64url(
    crypto.createHmac("sha256", config.jwtSecret).update(`${header}.${body}`).digest()
  );
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const claims = JSON.parse(unb64url(body));
    if (claims.exp && claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

export async function getUserById(userId) {
  const { rows } = await query(
    `SELECT id, email, name, address, city, diet, allergens, budget, is_eval_user
     FROM users WHERE id = $1`,
    [userId]
  );
  if (rows.length === 0) return null;
  const u = rows[0];
  return {
    id: String(u.id),
    email: u.email,
    name: u.name,
    address: u.address || "",
    city: u.city,
    diet: normalizeDiet(u.diet),
    allergens: canonicalizeAllergens(u.allergens),
    budget: Number(u.budget || 500),
    is_eval_user: Boolean(u.is_eval_user),
  };
}

export async function resolveUserFromBearer(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  const claims = verifyJwt(token);
  if (!claims?.sub) return null;
  return getUserById(claims.sub);
}

export async function requireAuth(req, res, next) {
  try {
    const user = await resolveUserFromBearer(req.headers.authorization || "");
    if (!user) {
      return res.status(401).json({ error: "UNAUTHORIZED", message: "Missing or invalid bearer token" });
    }
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
