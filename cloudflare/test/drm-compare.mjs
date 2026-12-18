import { secMsGec } from "../src/drm.js";
import { readFileSync } from "node:fs";
const py = JSON.parse(readFileSync("/tmp/py_tokens.json", "utf8"));
for (const [t, expected] of Object.entries(py)) {
  const js = secMsGec(Number(t));
  const ok = js === expected;
  console.log((ok ? "OK  " : "FAIL"), t, ok ? "" : `\n  py=${expected}\n  js=${js}`);
}
