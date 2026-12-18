import { setSocketProvider } from "../src/ws.js";
import { synthesize, parseSRT } from "../src/edge.js";
import tls from "node:tls";
import { Readable, Writable } from "node:stream";
import { writeFileSync } from "node:fs";

setSocketProvider((hostname, port) => {
  const sock = tls.connect(port, hostname, { servername: hostname });
  return {
    readable: Readable.toWeb(sock),
    writable: Writable.toWeb(sock),
  };
});

const text = "မင်္ဂလာပါ။ ဒါကတော့ Cloudflare Worker အတွက် Node test ပါ။";
console.log("synthesizing:", text);
const t0 = Date.now();
const mp3 = await synthesize(text, {
  voice: "my-MM-ThihaNeural",
  rate: "+0%",
  pitch: "+0Hz",
  volume: "+0%",
});
writeFileSync("/tmp/node_edge_test.mp3", mp3);
console.log("MP3 bytes:", mp3.length, "in", Date.now() - t0, "ms");

const nonZero = mp3.some((b) => b !== 0);
console.log("has non-zero bytes:", nonZero);

const srt = `1
00:00:00,500 --> 00:00:02,000
မင်္ဂလာပါ

2
00:00:02,500 --> 00:00:04,500
ဒါကတော့ SRT test ပါ
`;
const cues = parseSRT(srt);
console.log("SRT cues:", JSON.stringify(cues.map((c) => ({ start: c.start, end: c.end, text: c.text }))));