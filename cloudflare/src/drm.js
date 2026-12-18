// Port of edge-tts (Python) DRM: Sec-MS-GEC token generation.
// Mirrors src/edge_tts/drm.py (v7.4.x) including the custom SHA-256 variant
// and CS64 digest. Microsoft requires the "<16hex>-<64hex>" token format.
const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";

const WIN_EPOCH = 11644473600;
const S_TO_NS = 1e9;
const U32_MASK = 0xffffffff;

const SHA256_INITIAL = [
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
];
const SHA256_STATE = [
  0xfd9fbea2, 0x91243ce7, 0xbe499094, 0xcd2e1e0a,
  0x6c006f49, 0x04bd35ab, 0xfeb0a7e4, 0x03effbd2,
];
const SHA256_SCHEDULE = [
  0xeb24bf9e, 0x1558691f, 0xa0c09ee2, 0x0cfa32ba,
  0xa622ee8c, 0xd1dd9491, 0xc0dd25a0, 0xf9e70ab6,
  0xf0c31573, 0x7058ce4e, 0x7188e606, 0x00e5ab33,
  0xd258b060, 0x72766564,
];
const SHA256_ROUND_CONSTANTS = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
  0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
  0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
const SHA256_ADJUSTMENT = 0xc9dc06a7;
const SHA256_BLOCK_CONSTANTS = SHA256_ROUND_CONSTANTS.slice(0, 14).concat(SHA256_ADJUSTMENT, SHA256_ROUND_CONSTANTS.slice(15));
const SHA256_SIGMA0_ADJUSTMENT = 0x059c0b80;
const SHA256_SIGMA1_ADJUSTMENT = 0x000b92c0;

const CS64_COEFFICIENTS = [
  [0xe82e91b1, 0xb32700d0],
  [0x44de24c6, 0x88dff51d],
  [0x3beb65bc, 0x29514038],
  [0xc89c5933, 0xb328cbdf],
  [0x8d1ec211, 0xd405b4d5],
  [0x314ef5d5, 0x26e55f3c],
  [0xe92491b1, 0x607801c6],
  [0xf0a5b9d5, 0x82b2c1fb],
  [0x06064cf3, 0xfa51a3da],
  [0xda79fa60, 0x207cc464],
  [0xbed20560, 0x3c3c74f3],
  [0x89f9c9f8, 0xd2d14b61],
  [0x35fa38c6, 0xbb04a2c1],
  [0xcb49e3c6, 0xc5626167],
];
const CS64_FACTOR = 0x82893933;
const CS64_ADJUSTMENT0 = 0xf2f90b1a;
const CS64_ADJUSTMENT1 = 0x0b1a0000;

const rol16 = (v) => (((v << 16) | (v >>> 16)) & U32_MASK) >>> 0;
const rotr = (x, n) => (((x >>> n) | (x << (32 - n))) & U32_MASK) >>> 0;
const sigma0 = (x) => (((x >>> 7) ^ ((x << 25) >>> 0) ^ (x >>> 18) ^ ((x << 14) >>> 0) ^ (x >>> 3)) >>> 0);
const sigma1 = (x) => (((x >>> 17) ^ ((x << 15) >>> 0) ^ (x >>> 19) ^ ((x << 13) >>> 0) ^ (x >>> 10)) >>> 0);

function sha256Rounds(state, words, firstRound) {
  const K = firstRound === 14 ? SHA256_BLOCK_CONSTANTS : SHA256_ROUND_CONSTANTS;
  let [a, b, c, d, e, f, g, h] = state;
  for (let i = firstRound; i < 64; i++) {
    const s1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
    const ch = ((e & f) ^ (~e & g)) >>> 0;
    const t1 = (h + s1 + ch + K[i] + words[i]) >>> 0;
    const s0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
    const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
    const t2 = (s0 + maj) >>> 0;
    h = g; g = f; f = e; e = (d + t1) >>> 0;
    d = c; c = b; b = a; a = (t1 + t2) >>> 0;
  }
  return [a, b, c, d, e, f, g, h];
}

function expandSha256Schedule(words, firstWord) {
  for (let index = firstWord; index < 64; index++) {
    const x = words[index - 2];
    const y = words[index - 15];
    const s1 = sigma1(x);
    const s0 = sigma0(y);
    words.push((s1 + words[index - 7] + s0 + words[index - 16]) & U32_MASK);
  }
}

function sha256Init(first7) {
  const words = new Array(14).fill(0);
  let w15 = 0;
  for (let i = 0; i < 4; i++) w15 = (w15 << 8) | (first7[i + 3] || 0);
  words.push((((first7[0] << 16) | (first7[1] << 8) | first7[2]) >>> 0) >>> 0);
  words.push((w15 >>> 0) >>> 0);
  for (let index = 16; index < 30; index++) {
    let value = SHA256_SCHEDULE[index - 16];
    if (index - 2 >= 14) {
      value += index === 16 ? (sigma1(words[index - 2]) ^ SHA256_SIGMA1_ADJUSTMENT) : sigma1(words[index - 2]);
    }
    if (index - 7 >= 14) value += words[index - 7];
    if (index - 15 >= 14) {
      value += index === 29 ? (sigma0(words[index - 15]) ^ SHA256_SIGMA0_ADJUSTMENT) : sigma0(words[index - 15]);
    }
    words.push(value & U32_MASK);
  }
  words.push((sigma1(words[28]) + words[23] + sigma0(words[15]) + words[14] + SHA256_ADJUSTMENT - SHA256_ROUND_CONSTANTS[14]) & U32_MASK);
  expandSha256Schedule(words, 31);
  const working = sha256Rounds(SHA256_STATE, words, 14);
  return working.map((v, i) => (v + SHA256_INITIAL[i]) & U32_MASK);
}

function sha256Digest(data) {
  // data: Uint8Array, length >= 7
  const length = 57 + data.length;
  const padLen = ((55 - length) % 64 + 64) % 64;
  const total = data.length - 7 + 1 + padLen + 8;
  const padded = new Uint8Array(total);
  padded.set(data.subarray(7));
  padded[data.length - 7] = 0x80;
  let bits = BigInt(length) * 8n;
  for (let i = 0; i < 8; i++) {
    padded[padded.length - 8 + i] = Number((bits >> BigInt(56 - i * 8)) & 0xffn);
  }
  let state = sha256Init(data.subarray(0, 7));
  for (let offset = 0; offset < padded.length; offset += 64) {
    const words = [];
    for (let i = 0; i < 16; i++) {
      let w = 0;
      const base = offset + i * 4;
      w = (padded[base] << 24) | (padded[base + 1] << 16) | (padded[base + 2] << 8) | padded[base + 3];
      words.push((w >>> 0) >>> 0);
    }
    expandSha256Schedule(words, 16);
    const working = sha256Rounds(state, words, 0);
    state = working.map((v, i) => (v + state[i]) & U32_MASK);
  }
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    out[i * 4] = (state[i] >>> 24) & 0xff;
    out[i * 4 + 1] = (state[i] >>> 16) & 0xff;
    out[i * 4 + 2] = (state[i] >>> 8) & 0xff;
    out[i * 4 + 3] = state[i] & 0xff;
  }
  return out;
}

function wordsLe4Even(data) {
  let padded = data;
  const rem = data.length % 4;
  if (rem) {
    padded = new Uint8Array(data.length + (4 - rem));
    padded.set(data);
  }
  const words = [];
  for (let i = 0; i < padded.length; i += 4) {
    words.push((padded[i] | (padded[i + 1] << 8) | (padded[i + 2] << 16) | (padded[i + 3] << 24)) >>> 0);
  }
  if (words.length % 2) words.push(0);
  return words;
}

function cs64Digest(data, digest) {
  const keyA = ((digest[0] | (digest[1] << 8) | (digest[2] << 16) | (digest[3] << 24)) | 1) >>> 0;
  const keyB = ((digest[4] | (digest[5] << 8) | (digest[6] << 16) | (digest[7] << 24)) | 1) >>> 0;
  const factors = [Math.imul(keyA, CS64_FACTOR) >>> 0, Math.imul(keyB, CS64_FACTOR) >>> 0];
  const terms = CS64_COEFFICIENTS.map((c, i) => Math.imul(c[0], factors[i % 2]) >>> 0);
  const offsets = CS64_COEFFICIENTS.map((c) => c[1]);

  const prefix = new Uint8Array(1 + data.length);
  prefix[0] = 0;
  prefix.set(data, 1);
  const w = wordsLe4Even(prefix);
  for (let index = 0; index < w.length; index++) {
    const word = w[index];
    let term = Math.imul(word, index % 2 === 0 ? keyA : keyB) >>> 0;
    let offset = Math.imul(rol16(word), index % 2 === 0 ? 0xef0569fb : 0xc31713db) >>> 0;
    if (index === 0) {
      term = (term + Math.imul(CS64_ADJUSTMENT0, factors[0])) >>> 0;
      offset = (offset + CS64_ADJUSTMENT1) >>> 0;
    }
    terms.push(term);
    offsets.push(offset);
  }

  let swapAcc = 0;
  let swapLast = 0;
  let state = 0;
  let acc = 0;
  for (let index = 0; index < terms.length; index += 2) {
    const x = terms[index];
    const y = terms[index + 1];
    let t = rol16((offsets[index] + x) >>> 0);
    let q = Math.imul(t, 0x76f50f34) >>> 0;
    swapAcc = (swapAcc + (Math.imul(rol16(q), 0xc3efea97) + q)) >>> 0;
    t = rol16((offsets[index + 1] + y) >>> 0);
    q = Math.imul(t, 0x1881ce3c) >>> 0;
    swapLast = (Math.imul(rol16(q), 0x35bd1ec9) + q) >>> 0;
    swapAcc = (swapAcc + swapLast) >>> 0;

    state = (Math.imul(state, keyA) + x) >>> 0;
    state = Math.imul(rol16(state), 0xcf98b111) >>> 0;
    state = Math.imul(rol16(state), 0x87085b9f) >>> 0;
    state = Math.imul(rol16(state), 0x12ceb96d) >>> 0;
    state = Math.imul(rol16(state), 0x257e1d83) >>> 0;
    acc = (acc + state) >>> 0;
    let tt = (Math.imul(state, keyB) + y) >>> 0;
    tt = Math.imul(rol16(tt), 0xa27416f5) >>> 0;
    tt = Math.imul(rol16(tt), 0xd38396ff) >>> 0;
    state = Math.imul(rol16(Math.imul(rol16(tt), 0x7c932b89) >>> 0), 0xbfa49f69) >>> 0;
    acc = (acc + state) >>> 0;
  }
  return [swapLast ^ state, swapAcc ^ acc];
}

export function secMsGec(unixTimestamp) {
  let ticks = unixTimestamp === undefined ? Date.now() / 1000 : unixTimestamp;
  ticks += WIN_EPOCH;
  ticks -= ticks % 300;
  ticks *= S_TO_NS / 100;
  const str = `${Math.round(ticks)}${TRUSTED_CLIENT_TOKEN}`;
  const data = new TextEncoder().encode(str);
  const digest = sha256Digest(data);
  const [cs64hi, cs64lo] = cs64Digest(data, digest);
  const cs64 = [
    (cs64hi >>> 0) & 0xff, (cs64hi >>> 8) & 0xff, (cs64hi >>> 16) & 0xff, (cs64hi >>> 24) & 0xff,
    (cs64lo >>> 0) & 0xff, (cs64lo >>> 8) & 0xff, (cs64lo >>> 16) & 0xff, (cs64lo >>> 24) & 0xff,
  ];
  const sha = Array.from(digest).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  const cs = cs64.map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  return `${cs}-${sha}`;
}