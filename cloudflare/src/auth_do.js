const SEED_DOWNLOADS = [
  { id: "seed-android", title: "Zero MT — Android", desc: "Android အဖို့ Text-to-Speech အက်ပ်။", url: "", label: "APK ဒေါင်းလုဒ်", icon: "android", visible: true },
  { id: "seed-desktop", title: "Zero MT — Desktop", desc: "Windows / macOS / Linux desktop အက်ပ်။", url: "", label: "Installer ဒေါင်းလုဒ်", icon: "desktop", visible: true },
  { id: "seed-srt-tool", title: "SRT Reader Tool", desc: "စာတန်းဖိုင်တွေကနေ voice-over အသံဖန်တီးပါ။", url: "/tts", label: "ဖွင့်မည်", icon: "srt", visible: true },
  { id: "seed-api-guide", title: "REST API လမ်းညွှန်", desc: "ကိုယ်ပိုင် app ကနေ TTS API ကို ခေါ်ပါ။", url: "/files/api-guide.txt", label: "လမ်းညွှန် (.txt)", icon: "api", visible: true },
  { id: "seed-voices", title: "အသံများစာရင်း", desc: "ရရှိနိုင်တဲ့ မြန်မာအသံများနှင့် parameter များ။", url: "/files/voices.txt", label: "အသံစာရင်း", icon: "audio", visible: true },
  { id: "seed-sample-srt", title: "နမူနာ SRT ဖိုင်", desc: "SRT tool စမ်းဖို့ နမူနာ စာတန်းဖိုင်။", url: "/files/sample.srt", label: "sample.srt", icon: "file", visible: true },
];

// Durable Object used by the Worker to persist registered users.
// Storage shape: { users: { "<gmail>": { gmail, username, pwdHash, createdAt, updatedAt } } }
export class AuthDO {
  constructor(state) {
    this.state = state;
  }

  sortedItems(items) {
    return [...items].sort((a, b) => (a.order || 0) - (b.order || 0));
  }

  async loadItems() {
    let items = await this.state.storage.get("downloads");
    if (items === undefined) {
      const now = Date.now();
      items = SEED_DOWNLOADS.map((x, i) => ({ ...x, order: i + 1, createdAt: now, updatedAt: now }));
      await this.state.storage.put("downloads", items);
    }
    return Array.isArray(items) ? items : [];
  }

  async fetch(request) {
    const url = new URL(request.url);
    const op = url.searchParams.get("op");
    const users = (await this.state.storage.get("users")) || {};

    if (request.method === "GET") {
      if (op === "get") {
        const gmail = (url.searchParams.get("gmail") || "").toLowerCase();
        if (!gmail) return Response.json(null);
        return Response.json(users[gmail] || null);
      }
      if (op === "list") {
        return Response.json(
          Object.values(users).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        );
      }
      if (op === "downloads") {
        return Response.json(this.sortedItems(await this.loadItems()));
      }
      if (op === "setting") {
        const settings = (await this.state.storage.get("settings")) || {};
        const key = url.searchParams.get("key") || "";
        return Response.json({ value: settings[key] ?? null });
      }
      if (op === "reset_code") {
        const gmail = (url.searchParams.get("gmail") || "").toLowerCase();
        const codes = (await this.state.storage.get("reset_codes")) || {};
        return Response.json(codes[gmail] || null);
      }
      return Response.json({ error: "unknown op" }, { status: 400 });
    }

    if (request.method === "POST") {
      const body = await request.json().catch(() => ({}));
      if (op === "set") {
        const gmail = String(body.gmail || "").toLowerCase();
        if (!gmail || !body.user) return Response.json({ error: "gmail and user required" }, { status: 400 });
        users[gmail] = body.user;
        users[gmail].gmail = gmail;
        await this.state.storage.put("users", users);
        return Response.json({ ok: true });
      }
      if (op === "reset") {
        const gmail = String(body.gmail || "").toLowerCase();
        if (!users[gmail]) return Response.json({ error: "user not found" }, { status: 404 });
        users[gmail].pwdHash = body.pwdHash;
        users[gmail].updatedAt = Date.now();
        await this.state.storage.put("users", users);
        return Response.json({ ok: true });
      }

      if (op === "setting_set") {
        const key = String(body.key || "");
        if (!key) return Response.json({ error: "key required" }, { status: 400 });
        const settings = (await this.state.storage.get("settings")) || {};
        if (body.value === null || body.value === undefined || body.value === "") delete settings[key];
        else settings[key] = body.value;
        await this.state.storage.put("settings", settings);
        return Response.json({ ok: true });
      }

      if (op === "reset_code_set") {
        const gmail = String(body.gmail || "").toLowerCase();
        if (!gmail || !body.record) return Response.json({ error: "gmail and record required" }, { status: 400 });
        const codes = (await this.state.storage.get("reset_codes")) || {};
        codes[gmail] = body.record;
        await this.state.storage.put("reset_codes", codes);
        return Response.json({ ok: true });
      }

      if (op === "reset_code_del") {
        const gmail = String(body.gmail || "").toLowerCase();
        const codes = (await this.state.storage.get("reset_codes")) || {};
        delete codes[gmail];
        await this.state.storage.put("reset_codes", codes);
        return Response.json({ ok: true });
      }

      if (op === "downloads_save") {
        const item = body.item;
        if (!item || !item.id) return Response.json({ error: "item.id required" }, { status: 400 });
        let items = await this.loadItems();
        const idx = items.findIndex((x) => x.id === item.id);
        if (idx >= 0) items[idx] = item;
        else {
          item.order = items.reduce((m, x) => Math.max(m, x.order || 0), 0) + 1;
          items.push(item);
        }
        await this.state.storage.put("downloads", items);
        return Response.json({ ok: true, item, items: this.sortedItems(items) });
      }

      if (op === "downloads_toggle") {
        const id = String(body.id || "");
        const items = await this.loadItems();
        const found = items.find((x) => x.id === id);
        if (!found) return Response.json({ error: "item not found" }, { status: 404 });
        found.visible = found.visible === false;
        found.updatedAt = Date.now();
        await this.state.storage.put("downloads", items);
        return Response.json({ ok: true, items: this.sortedItems(items) });
      }

      if (op === "downloads_delete") {
        const id = String(body.id || "");
        const items = (await this.loadItems()).filter((x) => x.id !== id);
        await this.state.storage.put("downloads", items);
        return Response.json({ ok: true, items: this.sortedItems(items) });
      }

      if (op === "downloads_reorder") {
        const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
        const items = await this.loadItems();
        const byId = new Map(items.map((x) => [x.id, x]));
        const ordered = ids.map((i) => byId.get(i)).filter(Boolean);
        const rest = items.filter((x) => !ids.includes(x.id));
        const final = [...ordered, ...rest];
        final.forEach((x, i) => { x.order = i + 1; });
        await this.state.storage.put("downloads", final);
        return Response.json({ ok: true, items: final });
      }

      return Response.json({ error: "unknown op" }, { status: 400 });
    }

    return Response.json({ error: "method not allowed" }, { status: 405 });
  }
}