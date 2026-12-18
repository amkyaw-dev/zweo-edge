// Minimal RFC6455 WebSocket client with full control over the HTTP Upgrade
// headers. Microsoft's Edge TTS service requires headers that workerd's
// native new WebSocket() cannot set, so we speak TCP ourselves.
// On Cloudflare this uses the cloudflare:sockets connect() duplex; a custom
// provider can be injected for local testing.
const CRLFCRLF = new Uint8Array([13, 10, 13, 10]);

let socketProvider = null;
export function setSocketProvider(fn) {
  socketProvider = fn;
}

async function openSocket(hostname, port, tls) {
  if (socketProvider) return socketProvider(hostname, port, tls);
  const { connect } = await import("cloudflare:sockets");
  return connect({ hostname, port }, { secureTransport: tls ? "on" : "off" });
}

function concat(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

function indexOfSeq(buf, seq) {
  outer: for (let i = 0; i + seq.length <= buf.length; i++) {
    for (let j = 0; j < seq.length; j++) {
      if (buf[i + j] !== seq[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function applyMask(payload, mask) {
  const out = new Uint8Array(payload.length);
  for (let i = 0; i < payload.length; i++) out[i] = payload[i] ^ mask[i & 3];
  return out;
}

export class WSSocket {
  constructor(url, headers = {}) {
    this.url = url;
    this.headers = headers;
    this.readyState = 0; // CONNECTING
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this.onclose = null;
    this._writeLock = Promise.resolve();
    this._frag = null; // { opcode, parts, total }
    this._closed = false;
    this._init();
  }

  async _init() {
    try {
      const u = new URL(this.url);
      const tls = u.protocol === "wss:";
      const socket = await openSocket(u.hostname, tls ? 443 : 80, tls);
      this._writer = socket.writable.getWriter();
      this._reader = socket.readable.getReader();
      await this._handshake(u);
      this.readyState = 1; // OPEN
      if (this.onopen) this.onopen();
      this._readLoop();
    } catch (err) {
      this.readyState = 3; // CLOSED
      const msg = this.handshakeHead ? `${err.message} (${this.handshakeHead})` : err.message || String(err);
      if (this.onerror) this.onerror({ message: msg });
      if (this.onclose) this.onclose({ code: 1006, reason: msg });
    }
  }

  async _handshake(u) {
    const key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
    const lines = [
      `GET ${u.pathname}${u.search} HTTP/1.1`,
      `Host: ${u.hostname}`,
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Key: ${key}`,
      "Sec-WebSocket-Version: 13",
    ];
    for (const [k, v] of Object.entries(this.headers)) lines.push(`${k}: ${v}`);
    lines.push("", "");
    const req = new TextEncoder().encode(lines.join("\r\n"));
    await this._writer.write(req);

    let buf = new Uint8Array(0);
    let end = -1;
    while (end === -1) {
      const { value, done } = await this._reader.read();
      if (done) throw new Error("socket closed before HTTP response");
      buf = concat(buf, value);
      end = indexOfSeq(buf, CRLFCRLF);
    }
    const head = new TextDecoder().decode(buf.subarray(0, end));
    this.handshakeHead = head.split("\r\n")[0];
    buf = buf.slice(end + 4);
    if (!/^HTTP\/1\.[01] 101/.test(head)) {
      const first = head.split("\r\n")[0];
      throw new Error(`WebSocket handshake failed (${first})`);
    }
    if (buf.length > 0) await this._onData(buf);
  }

  async _onData(chunk) {
    let buf = chunk;
    while (buf.length > 0 && !this._closed) {
      const parsed = parseFrame(buf);
      if (!parsed) break;
      buf = parsed.rest;
      this._handle(parsed);
    }
    this._rest = buf;
  }

  async _readLoop() {
    let buf = new Uint8Array(0);
    if (this._rest) {
      buf = this._rest;
      this._rest = null;
    }
    try {
      while (!this._closed) {
        const { value, done } = await this._reader.read();
        if (done) break;
        buf = concat(buf, value);
        while (true) {
          const parsed = parseFrame(buf);
          if (!parsed) break;
          buf = parsed.rest;
          this._handle(parsed);
        }
      }
    } catch (err) {
      if (this.onerror) this.onerror({ message: err.message || String(err) });
    } finally {
      this.readyState = 3;
      if (!this._closed && this.onclose) this.onclose({ code: 1006, reason: "socket closed" });
      this._closed = true;
    }
  }

  _handle(f) {
    if (f.opcode === 8) {
      this._closed = true;
      this.readyState = 3;
      const reason = new TextDecoder().decode(f.payload.subarray(2));
      if (this.onclose) this.onclose({ code: readInt16(f.payload), reason });
      return;
    }
    if (f.opcode === 9) {
      this._sendFrame(10, f.payload); // pong
      return;
    }
    if (f.opcode === 10) return;

    // Data frames (may be fragmented)
    const dataOpcode = f.opcode === 0 ? null : f.opcode;
    if (dataOpcode === 1 || dataOpcode === 2) {
      if (this._frag) {
        this._frag = null;
        if (this.onerror) this.onerror({ message: "new data frame during fragment" });
        return;
      }
      if (!f.fin) {
        this._frag = { opcode: dataOpcode, parts: [f.payload], total: f.payload.length };
        return;
      }
      this._emit(f.opcode, f.payload);
      return;
    }
    if (f.opcode === 0 && this._frag) {
      this._frag.parts.push(f.payload);
      this._frag.total += f.payload.length;
      if (f.fin) {
        const { opcode, parts, total } = this._frag;
        this._frag = null;
        const merged = new Uint8Array(total);
        let off = 0;
        for (const p of parts) {
          merged.set(p, off);
          off += p.length;
        }
        this._emit(opcode, merged);
      }
    }
  }

  _emit(opcode, payload) {
    if (this.onmessage) {
      if (opcode === 1) {
        this.onmessage({ data: new TextDecoder().decode(payload) });
      } else {
        this.onmessage({ data: payload });
      }
    }
  }

  send(data) {
    const payload = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
    this._sendFrame(1, payload);
  }

  close() {
    this._closed = true;
    this._sendFrame(8, new Uint8Array(0));
  }

  _sendFrame(opcode, payload) {
    this._writeLock = this._writeLock.then(() => this._rawSend(opcode, payload));
  }

  async _rawSend(opcode, payload) {
    const mask = crypto.getRandomValues(new Uint8Array(4));
    const len = payload.length;
    let header;
    if (len < 126) {
      header = new Uint8Array([0x80 | opcode, 0x80 | len]);
    } else if (len < 65536) {
      header = new Uint8Array([0x80 | opcode, 0x80 | 126, (len >> 8) & 255, len & 255]);
    } else {
      header = new Uint8Array([0x80 | opcode, 0x80 | 127, 0, 0, 0, 0, (len / 0x100000000) & 255, (len >>> 16) & 255, (len >>> 8) & 255, len & 255]);
    }
    const frame = new Uint8Array(header.length + 4 + len);
    frame.set(header, 0);
    frame.set(mask, header.length);
    frame.set(applyMask(payload, mask), header.length + 4);
    await this._writer.write(frame).catch(() => {});
  }
}

function parseFrame(buf) {
  if (buf.length < 2) return null;
  const b0 = buf[0];
  const b1 = buf[1];
  const fin = (b0 & 0x80) !== 0;
  const opcode = b0 & 0x0f;
  const masked = (b1 & 0x80) !== 0;
  let len = b1 & 0x7f;
  let offset = 2;
  if (len === 126) {
    if (buf.length < 4) return null;
    len = (buf[2] << 8) | buf[3];
    offset = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    const hi = (buf[2] * 2 ** 24) + (buf[3] << 16) + (buf[4] << 8) + buf[5];
    const lo = (buf[6] << 24) + (buf[7] << 16) + (buf[8] << 8) + buf[9];
    len = hi * 2 ** 32 + lo;
    offset = 10;
  }
  let mask;
  if (masked) {
    if (buf.length < offset + 4) return null;
    mask = buf.slice(offset, offset + 4);
    offset += 4;
  }
  if (buf.length < offset + len) return null;
  let payload = buf.slice(offset, offset + len);
  if (masked) payload = applyMask(payload, mask);
  return { fin, opcode, payload, rest: buf.slice(offset + len) };
}

function readInt16(buf) {
  if (buf.length < 2) return 0;
  return (buf[0] << 8) | buf[1];
}