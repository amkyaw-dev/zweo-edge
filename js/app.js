/* Shared app helpers: i18n (MY/EN), auth session, nav */
const API = String(window.ZEROMT_API || "").replace(/\/$/, "");

let AUTH_TOKEN = localStorage.getItem("zeromt_token") || "";
function saveToken(token) {
  AUTH_TOKEN = token || "";
  if (token) localStorage.setItem("zeromt_token", token);
  else localStorage.removeItem("zeromt_token");
}
function authHeaders(extra) {
  const h = Object.assign({}, extra);
  if (AUTH_TOKEN) h.Authorization = "Bearer " + AUTH_TOKEN;
  return h;
}

async function post(path, data) {
  const res = await fetch(API + path, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(data || {}),
    credentials: "include",
  });
  let body = null;
  try { body = await res.json(); } catch (e) { /* non-JSON */ }
  if (!res.ok) {
    const detail = body && (body.detail || body.error);
    throw new Error(detail || "Request failed (" + res.status + ")");
  }
  return body;
}

async function getMe() {
  try {
    const res = await fetch(API + "/api/me", { headers: authHeaders({ Accept: "application/json" }), credentials: "include" });
    return await res.json();
  } catch (e) {
    return { ok: false, error: "offline" };
  }
}

async function requireAuth(redirectTo) {
  const me = await getMe();
  if (me.ok) return me;
  const next = redirectTo || (location.pathname !== "/" ? location.pathname : "tts.html");
  location.href = "login.html?next=" + encodeURIComponent(next);
  throw new Error("not-authed");
}

async function requireAdmin() {
  const me = await getMe();
  return me;
}

/* ---------------- i18n ---------------- */
const LANGS = { my: "Myanmar", en: "English" };
let lang = "my";
function saveLang() {
  localStorage.setItem("lang", lang);
  document.documentElement.lang = lang === "my" ? "my" : "en";
  document.querySelectorAll("[data-switch]").forEach((b) => {
    const label = b.querySelector("[data-switch-label]");
    (label || b).textContent = lang === "my" ? "EN" : "မြန်မာ";
  });
}
function setI18n(el, text) {
  const label = el.querySelector(":scope > .btn-label");
  if (label) { label.textContent = text; return; }
  const ico = el.querySelector(":scope > .ico");
  el.innerHTML = ico ? ico.outerHTML + " " + text : text;
}
function applyLang() {
  document.querySelectorAll("[data-my]").forEach((el) => {
    if (lang === "my") setI18n(el, el.dataset.my);
  });
  document.querySelectorAll("[data-en]").forEach((el) => {
    if (lang === "en") setI18n(el, el.dataset.en);
  });
  document.querySelectorAll("[data-my-ph]").forEach((el) => {
    if (lang === "my") el.setAttribute("placeholder", el.dataset.myPh);
  });
  document.querySelectorAll("[data-en-ph]").forEach((el) => {
    if (lang === "en") el.setAttribute("placeholder", el.dataset.enPh);
  });
}
function setLang(next) {
  lang = next;
  saveLang();
  applyLang();
  const menu = document.querySelector("#siteMenu");
  renderNav(!!menu && !menu.hidden);
}

/* ---------------- Nav ---------------- */
const USER_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
const LOGOUT_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>';
const LOGIN_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/></svg>';
const REGISTER_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/></svg>';
const GLOBE_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>';
const GEAR_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';

function navHtml(me) {
  const authed = !!me.ok;
  const LOGO_SVG = '<img src="icons/logo-mark.png?v=27" width="30" height="30" alt="" aria-hidden="true">';
  const here = location.pathname;
  const my = lang === "my";
  const pages = [
    ["tts.html", "အသံထုတ်", "TTS"],
    ["download.html", "ဒေါင်းလုဒ်", "Download"],
    ["about.html", "အကြောင်း", "About"],
  ];
  const cur = (href) => {
    const flat = here.replace(/\.html$/, "").replace(/\/index$/, "/");
    const base = flat.split("/").pop();
    return flat === href || "/" + base === href ? ' aria-current="page"' : "";
  };
  const headLinks = pages.map(([href, m, e]) => `<a href="${href}"${cur(href)}>${my ? m : e}</a>`).join("</li><li>");
  const menuLinks = pages.map(([href, m, e]) => `<a class="site-menu-item" href="${href}"${cur(href)}>${my ? m : e}</a>`).join("");
  const userName = authed
    ? escapeHtml(me.user && me.user.username ? me.user.username : (me.user && me.user.gmail) || "")
    : "";
  const account = authed
    ? `<p class="site-menu-user">${USER_SVG}<span>${userName}</span></p>
       <a href="#" data-action="logout" class="site-menu-item">${LOGOUT_SVG}<span>${my ? "ထွက်မည်" : "Log out"}</span></a>`
    : `<a href="login.html" class="site-menu-item">${LOGIN_SVG}<span>${my ? "ဝင်မည်" : "Login"}</span></a>
       <a href="register.html" class="site-menu-item">${REGISTER_SVG}<span>${my ? "အကောင့်ဖွင့်မည်" : "Register"}</span></a>`;
  return `<nav class="site-nav">
    <div class="container nav-inner">
      <ul class="nav-left"><li><a href="index.html" class="navbrand"><span class="mark">${LOGO_SVG}</span><span>Zero MT</span></a></li></ul>
      <ul class="nav-links"><li>${headLinks}</li></ul>
      <ul class="nav-right"><li class="nav-actions">
        <button class="nav-toggle outline contrast" data-nav-toggle aria-label="${my ? "ဆိုက်မီနူး" : "Site menu"}" aria-expanded="false" aria-controls="siteMenu">${MENU_SVG}<span class="nav-toggle-label">${my ? "ဆိုက်မီနူး" : "Site menu"}</span></button>
      </li></ul>
    </div>
    <div class="site-menu" id="siteMenu" hidden>
      <div class="container site-menu-inner">
        <div class="site-menu-group site-menu-pages">
          <p class="site-menu-title">${my ? "စာမျက်နှာများ" : "Pages"}</p>
          <div class="site-menu-list">${menuLinks}</div>
        </div>
        <div class="site-menu-group">
          <p class="site-menu-title">${my ? "အကောင့်" : "Account"}</p>
          <div class="site-menu-list">${account}</div>
        </div>
        <div class="site-menu-group">
          <p class="site-menu-title">${my ? "ဆက်တင်" : "Settings"}</p>
          <div class="site-menu-list">
            <button data-switch class="site-menu-item">${GLOBE_SVG}<span data-switch-label>${my ? "English" : "မြန်မာ"}</span></button>
            <button id="installBtn" class="site-menu-item" style="display:none">${INSTALL_SVG}<span>${my ? "တပ်ဆင်" : "Install app"}</span></button>
            <a href="admin.html" class="site-menu-item">${GEAR_SVG}<span>${my ? "ဆက်တင်" : "Settings"}</span></a>
          </div>
        </div>
      </div>
    </div>
  </nav>`;
}

const MENU_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></svg>';
const INSTALL_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>';

let installEvt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installEvt = e;
  const b = document.getElementById("installBtn");
  if (b) b.style.display = "flex";
});
function bindInstallButton() {
  const b = document.getElementById("installBtn");
  if (!b) return;
  b.addEventListener("click", async () => {
    if (!installEvt) return;
    installEvt.prompt();
    installEvt = null;
    b.style.display = "none";
  });
}
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("sw.js", { updateViaCache: "none" })
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) location.reload();
    hadController = true;
  });
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
let menuDocBound = false;
function setSiteMenu(open) {
  const nav = document.querySelector("nav.site-nav");
  const menu = document.querySelector("#siteMenu");
  if (!nav || !menu) return;
  const toggle = nav.querySelector("[data-nav-toggle]");
  nav.classList.toggle("open", open);
  menu.hidden = !open;
  if (toggle) toggle.setAttribute("aria-expanded", open ? "true" : "false");
}
async function renderNav(keepMenuOpen = false) {
  const me = await getMe();
  const host = document.getElementById("navhost");
  if (host) {
    host.innerHTML = navHtml(me);
    const navEl = host.querySelector("nav.site-nav");
    const navToggle = host.querySelector("[data-nav-toggle]");
    const menu = host.querySelector("#siteMenu");
    if (navEl && navToggle && menu) {
      navToggle.addEventListener("click", () => setSiteMenu(menu.hidden));
      menu.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setSiteMenu(false)));
      if (keepMenuOpen) setSiteMenu(true);
    }
    if (!menuDocBound) {
      menuDocBound = true;
      document.addEventListener("click", (e) => {
        const nav = document.querySelector("nav.site-nav");
        const menu = document.querySelector("#siteMenu");
        if (nav && menu && !menu.hidden && !nav.contains(e.target)) setSiteMenu(false);
      });
      document.addEventListener("keydown", (e) => {
        const menu = document.querySelector("#siteMenu");
        if (e.key === "Escape" && menu && !menu.hidden) setSiteMenu(false);
      });
    }
    host.querySelectorAll("[data-switch]").forEach((b) =>
      b.addEventListener("click", () => setLang(lang === "my" ? "en" : "my"))
    );
    host.querySelectorAll("[data-action=logout]").forEach((b) =>
      b.addEventListener("click", async (e) => {
        e.preventDefault();
        await post("/api/logout", {});
        saveToken("");
        location.href = "index.html";
      })
    );
    bindInstallButton();
    if (installEvt) {
      const ib = document.getElementById("installBtn");
      if (ib) ib.style.display = "flex";
    }
  }
  return me;
}

document.addEventListener("DOMContentLoaded", () => {
  lang = localStorage.getItem("lang") || "my";
  saveLang();
  applyLang();
  renderNav().then(saveLang);
});