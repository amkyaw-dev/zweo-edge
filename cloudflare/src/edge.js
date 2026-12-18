import { secMsGec } from "./drm.js";
import { WSSocket } from "./ws.js";

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const WSS_URL = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}`;
const SEC_MS_GEC_VERSION = "2-143.0.3650.75";
const CHUNK_BYTES = 4000;

const WSS_HEADERS = {
  Pragma: "no-cache",
  "Cache-Control": "no-cache",
  Origin: "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dateToString() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${DAY_NAMES[d.getUTCDay()]} ${MONTH_NAMES[d.getUTCMonth()]} ${p(d.getUTCDate())} ${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} GMT+0000 (Coordinated Universal Time)`;
}

function connectId() {
  return crypto.randomUUID().replace(/-/g, "");
}

// Map "my-MM-ThihaNeural" -> "Microsoft Server Speech Text to Speech Voice (my-MM, ThihaNeural)"
function longVoice(voice) {
  const m = /^([a-z]{2,}(?:-[A-Z][a-z]{3})?)-([A-Z]{2,})-(.+Neural)$/.exec(voice);
  if (m) {
    let lang = m[1];
    let region = m[2];
    let name = m[3];
    if (name.includes("-")) {
      region = `${region}-${name.slice(0, name.indexOf("-"))}`;
      name = name.slice(name.indexOf("-") + 1);
    }
    return `Microsoft Server Speech Text to Speech Voice (${lang}-${region}, ${name})`;
  }
  return voice;
}

function escapeXml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function splitText(text) {
  let enc = new TextEncoder();
  const out = [];
  let cur = "";
  for (const ch of text) {
    const trial = cur + ch;
    if (cur && enc.encode(trial).length > CHUNK_BYTES) {
      out.push(cur);
      cur = ch;
    } else {
      cur = trial;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function makeSSML(text, voiceLong, rate, pitch, volume) {
  return (
    "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>" +
    `<voice name='${voiceLong}'>` +
    `<prosody pitch='${pitch}' rate='${rate}' volume='${volume}'>` +
    escapeXml(text) +
    "</prosody></voice></speak>"
  );
}

function genMuid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

async function synthChunk(text, { voice, rate, pitch, volume }) {
  const url =
    `${WSS_URL}&Sec-MS-GEC=${secMsGec()}` +
    `&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}&ConnectionId=${connectId()}`;
  const headers = { ...WSS_HEADERS, Cookie: `muid=${genMuid()};` };
  return new Promise((resolve, reject) => {
    const ws = new WSSocket(url, headers);
    const audioParts = [];
    let audioBytes = 0;
    let turnEnded = false;
    let opened = false;

    ws.onopen = () => {
      opened = true;
      const ts = dateToString();
      ws.send(
        `X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          '{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"true"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n'
      );
      ws.send(
        `X-RequestId:${connectId()}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${ts}Z\r\nPath:ssml\r\n\r\n` +
          makeSSML(text, longVoice(voice), rate, pitch, volume)
      );
    };

    ws.onmessage = (event) => {
      const data = event.data;
      if (typeof data === "string") {
        const m = /Path:\s*([^\r\n]+)/.exec(data);
        if (m && m[1] === "turn.end") {
          turnEnded = true;
          ws.close();
          const out = new Uint8Array(audioBytes);
          let off = 0;
          for (const part of audioParts) {
            out.set(part, off);
            off += part.length;
          }
          resolve(out);
        }
      } else if (data instanceof Uint8Array) {
        // Binary frame = [2-byte header length][headers][audio bytes]
        if (data.length < 2) return;
        const headerLen = (data[0] << 8) | data[1];
        if (headerLen + 2 > data.length) return;
        const audio = data.subarray(headerLen + 2);
        if (audio.length > 0) {
          audioParts.push(audio);
          audioBytes += audio.length;
        }
      }
    };

    ws.onerror = (err) => {
      reject(new Error(err?.message || "websocket error"));
    };

    ws.onclose = (ev) => {
      if (!turnEnded) {
        const code = ev && ev.code ? ` (code ${ev.code}${ev.reason ? ", " + ev.reason : ""})` : "";
        reject(
          new Error(
            (audioBytes > 0 ? "connection closed with incomplete audio" : "connection closed before any audio") + code
          )
        );
      }
    };
  });
}

export async function synthesize(text, opts) {
  const chunks = splitText(text);
  const parts = [];
  let total = 0;
  for (const chunk of chunks) {
    const audio = await synthChunk(chunk, opts);
    parts.push(audio);
    total += audio.length;
  }
  if (!total) throw new Error("No audio received");
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

// SRT timestamp -> milliseconds
export function parseSRT(srt) {
  const cues = [];
  const blocks = srt.replace(/\r/g, "").split(/\n\s*\n/);
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;
    const timeLine = lines.find((l) => l.includes("-->"));
    if (!timeLine) continue;
    const m = /(\d{1,2}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2}),(\d{3})/.exec(timeLine);
    if (!m) continue;
    const text = lines.slice(lines.indexOf(timeLine) + 1).join(" ");
    if (!text.trim()) continue;
    const toMs = (h, mi, s, ms) => (+h) * 3600000 + (+mi) * 60000 + (+s) * 1000 + (+ms);
    cues.push({
      start: toMs(m[1], m[2], m[3], m[4]),
      end: toMs(m[5], m[6], m[7], m[8]),
      text,
    });
  }
  return cues;
}