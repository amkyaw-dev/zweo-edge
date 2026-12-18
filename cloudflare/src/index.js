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

// ---------------- reset code system (Telegram @Zero_Reset_Bot) ----------------
const RESET_CODE = { ttlSec: 600, cooldownSec: 60, maxTries: 5, digits: 6 };
const TG_DEFAULT_BOT = "Zero_Reset_Bot";

function tgToken(env) {
  return String(env.TELEGRAM_BOT_TOKEN || "").trim();
}

function tgBotName(env) {
  return String(env.TELEGRAM_BOT_USERNAME || TG_DEFAULT_BOT).replace(/^@/, "") || TG_DEFAULT_BOT;
}

async function tgCall(env, method, payload) {
  const token = tgToken(env);
  if (!token) return { ok: false, error: "TELEGRAM_BOT_TOKEN secret မသတ်မှတ်ရသေးပါ" };
  let res;
  try {
    res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "Content-Type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
    });
  } catch (e) {
    return { ok: false, error: "Telegram ချိတ်ဆက်မှု မအောင်မြင်ပါ" };
  }
  const data = await res.json().catch(() => ({}));
  if (!data.ok) return { ok: false, error: data.description || "Telegram error" };
  return { ok: true, result: data.result };
}

function tgSend(env, chatId, text) {
  return tgCall(env, "sendMessage", { chat_id: chatId, text, disable_web_page_preview: true });
}

async function sendCodeEmail(env, gmail, code, title) {
  const url = String(env.GAS_MAIL_URL || "").trim();
  if (!url) return { ok: false, error: "GAS_MAIL_URL secret မသတ်မှတ်ရသေးပါ" };
  const subject = `Zero MT — ${title}`;
  const body =
    `Zero MT — ${title}\n\nGmail: ${gmail}\nကုဒ်: ${code}\nသက်တမ်း: ${RESET_CODE.ttlSec / 60} မိနစ်\n\n` +
    "ဤကုဒ်ကို Zero MT site (စကားဝှက် ပြန်သတ်ရန် / ဝင်ရန် / စာရင်းသွင်းရန် စာမျက်နှာ) တွင် ထည့်ပါ။ ကိုယ်တိုင် မတောင်းထားပါက လျစ်လျူရှုပါ။";
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: gmail,
        to: gmail,
        gmail,
        recipient: gmail,
        code,
        subject,
        body,
        message: body,
        app: "Zero MT",
      }),
      redirect: "follow",
    });
  } catch (e) {
    return { ok: false, error: "GAS ချိတ်ဆက်မှု မအောင်မြင်ပါ" };
  }
  const text = await res.text().catch(() => "");
  if (!res.ok) return { ok: false, error: `GAS HTTP ${res.status}` };
  let data = null;
  try { data = JSON.parse(text); } catch (e) { /* not JSON */ }
  if (data && data.ok === false) {
    return { ok: false, error: String(data.error || "GAS returned an error") };
  }
  if (text.length > 2000 || /page not found|script function not found|Error|Exception/i.test(text.slice(0, 500))) {
    return { ok: false, error: "GAS က error ပြန်ထားသည် (Apps Script ကို Anyone access နဲ့ deploy လုပ်ထားပါ)" };
  }
  return { ok: true };
}

async function doSetting(env, key) {
  const res = await doStub(env).fetch(`https://internal/get?op=setting&key=${encodeURIComponent(key)}`);
  const data = await res.json().catch(() => ({}));
  return data && data.value ? String(data.value) : "";
}

function doSettingSet(env, key, value) {
  return doItemsPost(env, "setting_set", { key, value });
}

async function tgChatId(env) {
  const envId = String(env.TELEGRAM_CHAT_ID || "").trim();
  if (envId) return envId;
  return (await doSetting(env, "telegram_chat_id")) || "";
}

async function doResetGet(env, gmail) {
  const res = await doStub(env).fetch(`https://internal/get?op=reset_code&gmail=${encodeURIComponent(gmail)}`);
  return res.json().catch(() => null);
}

function doResetSet(env, gmail, record) {
  return doItemsPost(env, "reset_code_set", { gmail, record });
}

function doResetDel(env, gmail) {
  return doItemsPost(env, "reset_code_del", { gmail });
}

function newResetCode() {
  const digits = RESET_CODE.digits;
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return String(arr[0] % 10 ** digits).padStart(digits, "0");
}

const GMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const CODE_PURPOSES = {
  reset: { title: "စကားဝှက် ပြန်သတ်ရန် ကုဒ်", needUser: true },
  login: { title: "ဝင်ရောက်ရန် ကုဒ်", needUser: true },
  register: { title: "စာရင်းသွင်းရန် ကုဒ်", needUser: false },
};

function codeKey(purpose, gmail) {
  return `${purpose}:${gmail}`;
}

async function issueCode(env, gmail, purpose, chatOverride) {
  const meta = CODE_PURPOSES[purpose];
  if (!meta) return { status: 400, detail: "purpose မမှန်ပါ" };
  const user = await doGet(env, gmail);
  if (meta.needUser && !user) return { status: 404, detail: "ဒီ Gmail နဲ့ အကောင့် မရှိပါ" };
  if (!meta.needUser && user) return { status: 409, detail: "ဒီ Gmail နဲ့ အကောင့် ရှိပြီးသားပါ — ဝင်ပါ" };
  const key = codeKey(purpose, gmail);
  const now = Date.now();
  const prev = await doResetGet(env, key);
  if (prev && prev.lastSentAt && now - prev.lastSentAt < RESET_CODE.cooldownSec * 1000) {
    const wait = Math.ceil((RESET_CODE.cooldownSec * 1000 - (now - prev.lastSentAt)) / 1000);
    return { status: 429, detail: `ကုဒ် ထပ်တောင်းဖို့ ${wait} စက္ကန့် စောင့်ပါ` };
  }
  const code = newResetCode();
  let channel = chatOverride ? "telegram" : "";
  let sent = { ok: false, error: "" };
  if (!chatOverride && String(env.GAS_MAIL_URL || "").trim()) {
    const mailRes = await sendCodeEmail(env, gmail, code, meta.title);
    if (mailRes.ok) channel = "email";
    else sent = { ok: false, error: mailRes.error };
  }
  const chatId = chatOverride || (await tgChatId(env));
  if (!channel && chatId) {
    sent = await tgSend(
      env,
      chatId,
      `Zero MT — ${meta.title}\n\nGmail: ${gmail}\nကုဒ်: ${code}\nသက်တမ်း: ${RESET_CODE.ttlSec / 60} မိနစ်\n\nဤကုဒ်ကို Zero MT site (စကားဝှက် ပြန်သတ်ရန် / ဝင်ရန် / စာရင်းသွင်းရန် စာမျက်နှာ) တွင် ထည့်ပါ။ ကိုယ်တိုင် မတောင်းထားပါက လျစ်လျူရှုပါ။`
    );
    if (sent.ok) channel = "telegram";
  }
  if (!channel) {
    const reason = sent.error || "Email (GAS_MAIL_URL) ရော Telegram ရော မသတ်မှတ်ရသေးပါ";
    return { status: 503, detail: `ကုဒ် ပို့လို့ မရသေးပါ — ${reason}` };
  }
  await doResetSet(env, key, {
    purpose,
    hash: await sha256Hex(code),
    expiresAt: now + RESET_CODE.ttlSec * 1000,
    lastSentAt: now,
    tries: 0,
  });
  return { status: 200, ttl: RESET_CODE.ttlSec, channel, to: channel === "email" ? gmail : tgBotName(env) };
}

async function verifyCode(env, gmail, purpose, code) {
  const clean = String(code || "").replace(/\s+/g, "");
  if (!new RegExp(`^\\d{${RESET_CODE.digits}}$`).test(clean)) {
    return { status: 400, detail: `ကုဒ် ${RESET_CODE.digits} လုံး ထည့်ပါ` };
  }
  const key = codeKey(purpose, gmail);
  const rec = await doResetGet(env, key);
  const now = Date.now();
  if (!rec || !rec.expiresAt || now > rec.expiresAt) {
    if (rec) await doResetDel(env, key);
    return { status: 400, detail: "ကုဒ် သက်တမ်းကုန်သွားပါ — ကုဒ်အသစ် တောင်းပါ" };
  }
  if ((rec.tries || 0) >= RESET_CODE.maxTries) {
    await doResetDel(env, key);
    return { status: 429, detail: "ကုဒ် မှားခြင်း အကြိမ်ပြည့်သွားပါ — ကုဒ်အသစ် တောင်းပါ" };
  }
  if (rec.hash !== (await sha256Hex(clean))) {
    rec.tries = (rec.tries || 0) + 1;
    await doResetSet(env, key, rec);
    return { status: 400, detail: `ကုဒ် မမှန်ပါ — နောက်ထပ် ${RESET_CODE.maxTries - rec.tries} ကြိမ် စမ်းနိုင်ပါသည်` };
  }
  await doResetDel(env, key);
  return { status: 200, ok: true };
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

  if (path === "/api/tg/code" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const gmail = String(body.gmail || "").trim().toLowerCase();
    const purpose = String(body.purpose || "reset");
    if (!GMAIL_RE.test(gmail)) return Response.json({ detail: "Gmail မမှန်ပါ" }, { status: 400, headers: cors });
    const r = await issueCode(env, gmail, purpose);
    if (r.status !== 200) return Response.json({ detail: r.detail }, { status: r.status, headers: cors });
    return Response.json({ ok: true, ttl: r.ttl, bot: r.bot, channel: r.channel, to: r.to, purpose }, { headers: cors });
  }

  if (path === "/api/reset/request" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const gmail = String(body.gmail || "").trim().toLowerCase();
    if (!GMAIL_RE.test(gmail)) return Response.json({ detail: "Gmail မမှန်ပါ" }, { status: 400, headers: cors });
    const r = await issueCode(env, gmail, "reset");
    if (r.status !== 200) return Response.json({ detail: r.detail }, { status: r.status, headers: cors });
    return Response.json({ ok: true, ttl: r.ttl, bot: r.bot, channel: r.channel, to: r.to }, { headers: cors });
  }

  if ((path === "/api/reset/confirm" || path === "/api/reset") && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const gmail = String(body.gmail || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!GMAIL_RE.test(gmail)) return Response.json({ detail: "Gmail မမှန်ပါ" }, { status: 400, headers: cors });
    if (password.length < 6) return Response.json({ detail: "စကားဝှက် အနည်းဆုံး ၆ လုံး ရှိရပါမယ်" }, { status: 400, headers: cors });
    const stored = await doGet(env, gmail);
    if (!stored) return Response.json({ detail: "ဒီ Gmail နဲ့ အကောင့် မရှိပါ" }, { status: 404, headers: cors });
    const v = await verifyCode(env, gmail, "reset", body.code);
    if (v.status !== 200) return Response.json({ detail: v.detail }, { status: v.status, headers: cors });
    await doPost(env, "reset", { gmail, pwdHash: await sha256Hex(password) });
    return Response.json({ ok: true }, { headers: cors });
  }

  if (path === "/api/login/tg" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const gmail = String(body.gmail || "").trim().toLowerCase();
    if (!GMAIL_RE.test(gmail)) return Response.json({ detail: "Gmail မမှန်ပါ" }, { status: 400, headers: cors });
    const stored = await doGet(env, gmail);
    if (!stored) return Response.json({ detail: "ဒီ Gmail နဲ့ အကောင့် မရှိပါ" }, { status: 404, headers: cors });
    const v = await verifyCode(env, gmail, "login", body.code);
    if (v.status !== 200) return Response.json({ detail: v.detail }, { status: v.status, headers: cors });
    const token = await createSession({ user: { gmail: stored.gmail, username: stored.username } }, secret);
    return Response.json(
      { ok: true, token, user: { gmail: stored.gmail, username: stored.username } },
      { headers: { ...cors, "Set-Cookie": sessionCookie(token, secure, 60 * 60 * 24 * 7, sameSite) } }
    );
  }

  if (path === "/api/register/tg" && request.method === "POST") {
    const body = await request.json().catch(() => ({}));
    const gmail = String(body.gmail || "").trim().toLowerCase();
    const username = String(body.username || "").trim();
    const password = String(body.password || "");
    if (!GMAIL_RE.test(gmail)) return Response.json({ detail: "Gmail မမှန်ပါ" }, { status: 400, headers: cors });
    if (password.length < 6) return Response.json({ detail: "စကားဝှက် အနည်းဆုံး ၆ လုံး ရှိရပါမယ်" }, { status: 400, headers: cors });
    if (await doGet(env, gmail)) return Response.json({ detail: "ဒီ Gmail နဲ့ အကောင့် ရှိပြီးသားပါ" }, { status: 409, headers: cors });
    const v = await verifyCode(env, gmail, "register", body.code);
    if (v.status !== 200) return Response.json({ detail: v.detail }, { status: v.status, headers: cors });
    const user = {
      gmail,
      username: username || gmail.split("@")[0],
      pwdHash: await sha256Hex(password),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await doPost(env, "set", { gmail, user });
    const token = await createSession({ user: { gmail: user.gmail, username: user.username } }, secret);
    return Response.json(
      { ok: true, token, user: { gmail: user.gmail, username: user.username } },
      { headers: { ...cors, "Set-Cookie": sessionCookie(token, secure, 60 * 60 * 24 * 7, sameSite) } }
    );
  }

  if (path === "/api/admin/telegram" && request.method === "POST") {
    const payload = await verifySession(getSession(request), secret);
    if (!payload || !payload.admin) {
      return Response.json({ detail: "Unauthorized" }, { status: 401, headers: cors });
    }
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "status");
    const bot = tgBotName(env);
    const tokenSet = !!tgToken(env);
    const envChat = String(env.TELEGRAM_CHAT_ID || "").trim();
    if (action === "status") {
      const saved = await doSetting(env, "telegram_chat_id");
      const chatId = envChat || saved;
      return Response.json({
        ok: true, token_set: tokenSet, bot, chat_id: chatId, configured: !!chatId,
        mail_set: !!String(env.GAS_MAIL_URL || "").trim(),
        source: envChat ? "secret" : saved ? "panel" : "",
      }, { headers: cors });
    }
    if (action === "link") {
      if (!tokenSet) return Response.json({ detail: "TELEGRAM_BOT_TOKEN secret မသတ်မှတ်ရသေးပါ" }, { status: 400, headers: cors });
      const r = await tgCall(env, "getUpdates", { limit: 10, timeout: 0 });
      if (!r.ok) {
        if (/webhook/i.test(String(r.error || ""))) {
          return Response.json({ detail: `Webhook သတ်မှတ်ထားသည် — @${bot} မှ /id ပို့ပြီး chat id ကို TELEGRAM_CHAT_ID secret မှာ ထည့်ပါ` }, { status: 400, headers: cors });
        }
        return Response.json({ detail: `Telegram: ${r.error}` }, { status: 502, headers: cors });
      }
      const updates = Array.isArray(r.result) ? r.result : [];
      let chatId = "";
      for (const u of updates) {
        const m = u.message || u.edited_message || u.channel_post || {};
        if (m.chat && m.chat.id) chatId = String(m.chat.id);
      }
      if (!chatId) return Response.json({ detail: `Telegram မှာ @${bot} ကို /start ပို့ပြီး ပြန်စမ်းပါ` }, { status: 400, headers: cors });
      await doSettingSet(env, "telegram_chat_id", chatId);
      return Response.json({ ok: true, chat_id: chatId, bot }, { headers: cors });
    }
    if (action === "test") {
      const chatId = await tgChatId(env);
      if (!chatId) return Response.json({ detail: `Telegram မချိတ်ဆက်ရသေးပါ — @${bot} ကို /start ပို့ပြီး ချိတ်ဆက်ပါ` }, { status: 400, headers: cors });
      const r = await tgSend(env, chatId, "Zero MT — Telegram ချိတ်ဆက်မှု စမ်းသပ်ချက် အောင်မြင်သည်။");
      if (!r.ok) return Response.json({ detail: `Telegram ပို့မအောင်မြင် — ${r.error}` }, { status: 502, headers: cors });
      return Response.json({ ok: true, chat_id: chatId }, { headers: cors });
    }
    if (action === "mail_test") {
      const gmail = String(body.gmail || "").trim().toLowerCase();
      if (!GMAIL_RE.test(gmail)) return Response.json({ detail: "Gmail မမှန်ပါ" }, { status: 400, headers: cors });
      const r = await sendCodeEmail(env, gmail, "000000", "Email စမ်းသပ်ချက်");
      if (!r.ok) return Response.json({ detail: `Email မပို့နိုင်ပါ — ${r.error}` }, { status: 502, headers: cors });
      return Response.json({ ok: true, gmail }, { headers: cors });
    }

    if (action === "unlink") {
      if (!envChat) await doSettingSet(env, "telegram_chat_id", "");
      return Response.json({ ok: true, configured: !!envChat }, { headers: cors });
    }
    return Response.json({ detail: "unknown action" }, { status: 400, headers: cors });
  }

  if (path === "/api/telegram/webhook" && request.method === "POST") {
    const wh = String(env.TELEGRAM_WEBHOOK_SECRET || "");
    if (wh && request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== wh) {
      return Response.json({ ok: false }, { status: 401 });
    }
    const update = await request.json().catch(() => ({}));
    const msg = update.message || update.edited_message || update.channel_post || {};
    const chatId = msg.chat && msg.chat.id;
    const text = String(msg.text || "").trim();
    if (chatId) {
      const bot = tgBotName(env);
      if (text === "/id") {
        await tgSend(env, String(chatId), `chat id: ${chatId}`);
      } else if (/^\/(reset|login|register)(@\S+)?\b/i.test(text)) {
        const cmd = text.match(/^\/(reset|login|register)/i)[1].toLowerCase();
        const gmail = text.replace(/^\/[a-z]+(@\S+)?\s*/i, "").trim().toLowerCase();
        if (!gmail || !GMAIL_RE.test(gmail)) {
          await tgSend(env, String(chatId), `အသုံးပြုပုံ: /${cmd} your@gmail.com`);
        } else {
          const r = await issueCode(env, gmail, cmd, String(chatId));
          if (r.status !== 200) await tgSend(env, String(chatId), `မအောင်မြင် — ${r.detail}`);
        }
      } else if (text.startsWith("/start") || text.startsWith("/help")) {
        await tgSend(env, String(chatId), `Zero MT Reset Bot\n\n/login <gmail> — ဝင်ရောက်ရန် ကုဒ်\n/register <gmail> — စာရင်းသွင်းရန် ကုဒ်\n/reset <gmail> — စကားဝှက် ပြန်သတ်ရန် ကုဒ်\n/id — သင့် chat id\n\nကုဒ်ကို Zero MT site မှာ ထည့်ပါ။`);
      }
    }
    return Response.json({ ok: true });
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