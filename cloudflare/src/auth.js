// Auth primitives: password hashing, signed session cookies, admin credentials.
const enc = new TextEncoder();

export async function sha256Hex(str) {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function b64url(obj) {
  return btoa(JSON.stringify(obj)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sign(data, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createSession(payload, secret) {
  const data = b64url(payload);
  return `${data}.${await sign(data, secret)}`;
}

export async function verifySession(token, secret) {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expect = await sign(data, secret);
  // constant-time-ish compare
  if (expect.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < expect.length; i++) diff |= expect.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff) return null;
  try {
    const raw = atob(data.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

export function getSecret(env) {
  return env.AUTH_SECRET || "zv-my-voice-2026-session-secret";
}

// ------ Admin credentials ------
export const ADMIN = {
  secretAnswer: "dondon",
  gmail: "aung.thuyrain.at449@gmail.com",
  password: "449530@mK",
};

export function isAdminMatch({ secret, gmail, password }) {
  return (
    String(secret || "").trim().toLowerCase() === ADMIN.secretAnswer &&
    String(gmail || "").trim().toLowerCase() === ADMIN.gmail &&
    String(password || "") === ADMIN.password
  );
}