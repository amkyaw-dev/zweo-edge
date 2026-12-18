import { synthesize, parseSRT } from "./edge.js";
import {
  sha256Hex,
  createSession,
  verifySession,
  getSecret,
  isAdminMatch,
} from "./auth.js";
export { AuthDO } from "./auth_do.js";

const VOICES = ["my-MM-ThihaNeural", "my-MM-NilarNeural"];

function normalize(value, unit) {
  let v = String(value).trim();
  if (v.endsWith(unit)) v = v.slice(0, -unit.length);
  if (!/^[+-]?\d+$/.test(v)) return null;
  if (!/^[+-]/.test(v)) v = "+" + v;
  return v + unit;
}

// Input limits (server-enforced). Stay under the Worker invocation subrequest
// budget: each cue / chunk = 1 socket connect, and the default is 50.
const LIMITS = {
  textChars: 5000,     // /tts single-text length
  srtBytes: 200000,    // SRT payload bytes
  srtCues: 40,         // SRT cue count (each cue = 1 outbound speech socket)
  cueChars: 500,       // per SRT cue text length
};

function readParams(body) {
  const out = {};
  const text = (body.text ?? body.srt_text ?? "").trim();
  const voice = body.voice || "my-MM-ThihaNeural";
  if (!VOICES.includes(voice)) {
    return { error: `voice must be one of ${VOICES}` };
  }
  const rate = normalize(body.rate ?? "+0%", "%");
  const pitch = normalize(body.pitch ?? "+0Hz", "Hz");
  const volume = normalize(body.volume ?? "+0%", "%");
  if (!rate || !pitch || !volume) {
    return { error: "rate/volume format invalid, e.g. +20%, -30Hz, +0" };
  }
  out.voice = voice;
  out.rate = rate;
  out.pitch = pitch;
  out.volume = volume;
  out.text = text;
  return out;
}

function toBase64(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

function corsFor(request, url) {
  const origin = request.headers.get("Origin");
  const base = { "Cache-Control": "no-store" };
  if (!origin) return { headers: { ...base, "Access-Control-Allow-Origin": "*" }, crossSite: false };
  let o;
  try { o = new URL(origin); } catch { return { headers: { ...base, "Access-Control-Allow-Origin": "*" }, crossSite: false }; }
  if (o.host === url.host) return { headers: { ...base, "Access-Control-Allow-Origin": o.origin }, crossSite: false };
  const okHost =
    (o.protocol === "https:" && (o.hostname === "amkyaw-dev.github.io" || o.hostname.endsWith(".workers.dev"))) ||
    (o.hostname === "localhost" || o.hostname === "127.0.0.1");
  if (!okHost) return { headers: { ...base, "Access-Control-Allow-Origin": "null" }, crossSite: false };
  return {
    headers: { ...base, "Access-Control-Allow-Origin": o.origin, "Access-Control-Allow-Credentials": "true", Vary: "Origin" },
    crossSite: true,
  };
}

async function handleTTS(request, url) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ detail: "invalid JSON body" }, { status: 400 });
  }
  const cors = corsFor(request, url).headers;
  const p = readParams(body);
  if (p.error) return Response.json({ detail: p.error }, { status: 400, headers: cors });
  if (!p.text) return Response.json({ detail: "text is required" }, { status: 400, headers: cors });
  if (p.text.length > LIMITS.textChars) {
    return Response.json({ detail: `စာလုံး ${LIMITS.textChars} လုံး ထက်မပိုစေရပါ (ထည့်ထားသည် ${p.text.length} လုံး)` }, { status: 413, headers: cors });
  }

  try {
    const audio = await synthesize(p.text, p);
    return new Response(audio, {
      headers: { "Content-Type": "audio/mpeg", ...cors },
    });
  } catch (err) {
    return Response.json({ detail: `synthesis failed: ${err.message}` }, { status: 502, headers: cors });
  }
}

async function handleTTS_SRT(request, url) {
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ detail: "invalid JSON body" }, { status: 400 });
  }
  const cors = corsFor(request, url).headers;
  const p = readParams(body);
  if (p.error) return Response.json({ detail: p.error }, { status: 400, headers: cors });
  if (new TextEncoder().encode(p.text).length > LIMITS.srtBytes) {
    return Response.json({ detail: `SRT ဖိုင် ${(LIMITS.srtBytes / 1024) | 0} KB ထက် မကြီးစေရပါ` }, { status: 413, headers: cors });
  }
  const cues = parseSRT(p.text);
  if (!cues.length) {
    return Response.json({ detail: "SRT တွင် စာကြောင်း မတွေ့ပါ (format စစ်ပါ)" }, { status: 400, headers: cors });
  }
  if (cues.length > LIMITS.srtCues) {
    return Response.json(
      { detail: `စာတန်း (cue) ${LIMITS.srtCues} ခု ထက်မပိုစေရပါ (မိမိဖိုင် ${cues.length} ခု ရှိသည်)` },
      { status: 413, headers: cors }
    );
  }
  for (let i = 0; i < cues.length; i++) {
    if (cues[i].text.length > LIMITS.cueChars) {
      return Response.json(
        { detail: `cue ${i + 1} စာသား ${LIMITS.cueChars} လုံး ထက်မပိုစေရပါ` },
        { status: 413, headers: cors }
      );
    }
  }

  const result = [];
  for (let i = 0; i < cues.length; i++) {
    const cue = cues[i];
    try {
      const audio = await synthesize(cue.text, p);
      result.push({ index: i + 1, start: cue.start, end: cue.end, mime: "audio/mpeg", audioB64: toBase64(audio) });
    } catch (err) {
      return Response.json(
        { detail: `cue ${i + 1} failed: ${err.message} (${cue.text.slice(0, 40)})` },
        { status: 502, headers: cors }
      );
    }
  }
  return Response.json({ count: result.length, cues: result }, { headers: cors });
}

// ---------------- Auth API helpers ----------------
function sessionCookie(token, secure, maxAge, sameSite = "Lax") {
  let c = `session=${token}; Path=/; HttpOnly; SameSite=${sameSite}`;
  if (secure) c += "; Secure";
  if (maxAge) c += `; Max-Age=${maxAge}`;
  return c;
}

function doStub(env) {
  return env.AUTH.get(env.AUTH.idFromName("global"));
}

async function doGet(env, qs) {
  const res = await doStub(env).fetch(`https://internal/get?op=get&gmail=${encodeURIComponent(qs)}`);
  return res.json();
}

async function doPost(env, op, body) {
  await doStub(env).fetch(`https://internal/post?op=${op}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function doList(env) {
  const res = await doStub(env).fetch(`https://internal/list?op=list`);
  return res.json();
}

// ---------------- downloads (apps & links) ----------------
const DOWNLOAD_ICONS = ["app", "android", "desktop", "web", "api", "audio", "file", "srt", "video", "tool", "shield", "music"];

function validDownloadUrl(url) {
  if (!url) return true;
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  return /^https?:\/\//i.test(url);
}

function cleanDownload(body, existing) {
  const title = String(body.title || "").trim().slice(0, 120);
  const desc = String(body.desc || "").trim().slice(0, 400);
  const url = String(body.url || "").trim().slice(0, 500);
  const label = String(body.label || "").trim().slice(0, 80);
  let icon = String(body.icon || "app").trim().toLowerCase();
  if (!DOWNLOAD_ICONS.includes(icon)) icon = "app";
  const visible = body.visible !== false;
  if (!title) return { error: "ခေါင်းစဉ် (title) ထည့်ပါ" };
  if (!validDownloadUrl(url)) return { error: "URL မမှန်ပါ — http(s):// သို့မဟုတ် / လမ်းကြောင်း ဖြစ်ရမယ်" };
  const now = Date.now();
  const item = { ...(existing || {}), title, desc, url, label, icon, visible, updatedAt: now };
  if (!item.id) item.id = "itm_" + crypto.randomUUID().slice(0, 8);
  if (!item.createdAt) item.createdAt = now;
  return { item };
}

async function doItems(env) {
  const res = await doStub(env).fetch("https://internal/get?op=downloads");
  return res.json();
}

async function doItemsPost(env, op, body) {
  const res = await doStub(env).fetch(`https://internal/post?op=${op}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.json();
}

function sortItems(items) {
  return [...(Array.isArray(items) ? items : [])].sort((a, b) => (a.order || 0) - (b.order || 0));
}

function getSession(req) {
  // Cross-origin SPA (GitHub Pages) may not be able to store the session cookie
  // (third-party cookie blocking), so workers.dev also accepts a Bearer token.
  const auth = req.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  const cookie = (req.headers.get("Cookie") || "").split(";").map((s) => s.trim()).find((s) => s.startsWith("session="));
  return cookie ? cookie.slice("session=".length) : null;
}

async function handleApi(request, env, url) {
  const path = url.pathname;
  const secure = url.protocol === "https:";
  const secret = getSecret(env);
  const { headers: cors, crossSite } = corsFor(request, url);
  const sameSite = crossSite ? "None" : "Lax";

  if (path === "/api/me" && request.method === "GET") {
    const payload = await verifySession(getSession(request), secret);
    if (!payload) return Response.json({ ok: false }, { headers: cors });
    return Response.json(
      { ok: true, user: payload.user || null, admin: !!payload.admin },
      { headers: cors }
    );
  }

  if (path === "/api/logout" && request.method === "POST") {
    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...cors, "Set-Cookie": sessionCookie("", secure, 0, sameSite) },
    });
  }

  if (path === "/api/register" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const gmail = String(body.gmail || "").trim().toLowerCase();
    const password = String(body.password || "");
    const username = String(body.username || "").trim();
    if (!gmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(gmail)) {
      return Response.json({ detail: "Gmail မမှန်ပါ" }, { status: 400, headers: cors });
    }
    if (password.length < 6) {
      return Response.json({ detail: "စကားဝှက် အနည်းဆုံး ၆ လုံး ရှိရပါမယ်" }, { status: 400, headers: cors });
    }
    const existing = await doGet(env, gmail);
    if (existing) {
      return Response.json({ detail: "ဒီ Gmail နဲ့ အကောင့်ရှိပြီးသားပါ" }, { status: 409, headers: cors });
    }
    const user = { gmail, username: username || gmail.split("@")[0], pwdHash: await sha256Hex(password), createdAt: Date.now(), updatedAt: Date.now() };
    await doPost(env, "set", { gmail, user });
    return Response.json({ ok: true }, { headers: cors });
  }

  if (path === "/api/login" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const gmail = String(body.gmail || "").trim().toLowerCase();
    const password = String(body.password || "");
    const stored = await doGet(env, gmail);
    if (!stored || stored.pwdHash !== (await sha256Hex(password))) {
      return Response.json({ detail: "Gmail သို့မဟုတ် စကားဝှက် မမှန်ပါ" }, { status: 401, headers: cors });
    }
    const token = await createSession({ user: { gmail: stored.gmail, username: stored.username } }, secret);
    return Response.json({ ok: true, token }, { headers: { ...cors, "Set-Cookie": sessionCookie(token, secure, 60 * 60 * 24 * 7, sameSite) } });
  }

  if (path === "/api/reset" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const gmail = String(body.gmail || "").trim().toLowerCase();
    const password = String(body.password || "");
    const stored = await doGet(env, gmail);
    if (!stored) return Response.json({ detail: "ဒီ Gmail နဲ့ အကောင့် မရှိပါ" }, { status: 404, headers: cors });
    if (password.length < 6) {
      return Response.json({ detail: "စကားဝှက် အနည်းဆုံး ၆ လုံး ရှိရပါမယ်" }, { status: 400, headers: cors });
    }
    await doPost(env, "reset", { gmail, pwdHash: await sha256Hex(password) });
    return Response.json({ ok: true }, { headers: cors });
  }

  if (path === "/api/admin/check" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    if (!isAdminMatch(body)) {
      return Response.json({ detail: "Admin အချက်အလက် မမှန်ပါ" }, { status: 401, headers: cors });
    }
    const token = await createSession({ admin: true }, secret);
    return Response.json(
      { ok: true, admin: true, token },
      { headers: { ...cors, "Set-Cookie": sessionCookie(token, secure, 60 * 60 * 24, sameSite) } }
    );
  }

  if (path === "/api/admin/users" && request.method === "POST") {
    const payload = await verifySession(getSession(request), secret);
    if (!payload || !payload.admin) {
      return Response.json({ detail: "Unauthorized" }, { status: 401, headers: cors });
    }
    const users = await doList(env);
    const safe = Array.isArray(users) ? users.map(({ pwdHash, ...rest }) => rest) : users;
    return Response.json({ users: safe }, { headers: cors });
  }

  if (path === "/api/downloads" && request.method === "GET") {
    const items = sortItems(await doItems(env));
    return Response.json(
      { items: items.filter((x) => x.visible !== false).map(({ createdAt, updatedAt, ...rest }) => rest) },
      { headers: cors }
    );
  }

  if (path === "/api/admin/downloads" && request.method === "POST") {
    const payload = await verifySession(getSession(request), secret);
    if (!payload || !payload.admin) {
      return Response.json({ detail: "Unauthorized" }, { status: 401, headers: cors });
    }
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "list");
    const items = sortItems(await doItems(env));

    if (action === "list") return Response.json({ items }, { headers: cors });

    if (action === "save") {
      const raw = body.item || {};
      const existing = raw.id ? items.find((x) => x.id === raw.id) : null;
      const { item, error } = cleanDownload(raw, existing);
      if (error) return Response.json({ detail: error }, { status: 400, headers: cors });
      const res = await doItemsPost(env, "downloads_save", { item });
      return Response.json({ ok: true, item: res.item || item, items: sortItems(res.items) }, { headers: cors });
    }

    if (action === "toggle") {
      const res = await doItemsPost(env, "downloads_toggle", { id: String(body.id || "") });
      if (res.error) return Response.json({ detail: res.error }, { status: 404, headers: cors });
      return Response.json({ ok: true, items: sortItems(res.items) }, { headers: cors });
    }

    if (action === "delete") {
      const res = await doItemsPost(env, "downloads_delete", { id: String(body.id || "") });
      return Response.json({ ok: true, items: sortItems(res.items) }, { headers: cors });
    }

    if (action === "reorder") {
      const res = await doItemsPost(env, "downloads_reorder", { ids: Array.isArray(body.ids) ? body.ids.map(String) : [] });
      return Response.json({ ok: true, items: sortItems(res.items) }, { headers: cors });
    }

    return Response.json({ detail: "unknown action" }, { status: 400, headers: cors });
  }

  return Response.json({ detail: "not found" }, { status: 404, headers: cors });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          ...corsFor(request, url).headers,
          "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    if (path === "/health") {
      return Response.json({ status: "ok", voices: VOICES }, { headers: corsFor(request, url).headers });
    }
    if (path.startsWith("/api/")) return handleApi(request, env, url);
    if (path === "/tts" && request.method === "POST") return handleTTS(request, url);
    if (path === "/tts-srt" && request.method === "POST") return handleTTS_SRT(request, url);

    // Static assets (public/). Worker routes first; everything else is served by ASSETS.
    if (typeof env.ASSETS !== "undefined" && env.ASSETS) {
      const asset = await env.ASSETS.fetch(request);
      return asset;
    }
    return Response.json({ detail: "not found" }, { status: 404 });
  },
};