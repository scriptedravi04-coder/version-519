// v335 (Ravi: iPhone App Store app with the app's files INSIDE the app, so it opens loaded even with no internet).
//
// The iPhone app is a Capacitor shell (folder ios-app/) that carries this same web build (dist/) inside it and
// shows it from the phone (capacitor://localhost). Everything that used to be "the same website" now has to say
// WHERE the server is. This file is the one place that knows:
//   - isNative()          → running inside the Capacitor app (iPhone; Android later if wanted)
//   - API_ORIGIN          → the live server (build-time VITE_API_ORIGIN, default https://ybexmedia.in)
//   - apiUrl(path)        → "/api/x" → "https://ybexmedia.in/api/x" inside the app, unchanged on the website
//   - openOAuth(url)      → Google / Apple sign-in in the phone's own browser sheet (Google blocks in-app web views),
//                           and back into the app through the link com.ybex.app://oauth#token=…
// On the website nothing here changes behaviour (isNative() is false).

// v337 (Ravi): the live server is ybexapp.ai.studio until ybexmedia.in is connected. Later the domain switch is ONE
// line here (or VITE_API_ORIGIN at build time) — iPhones get it through the live update, no App Store release.
const DEFAULT_ORIGIN = "https://ybexapp.ai.studio";
export const APP_SCHEME = "com.ybex.app";
/** v446: the "?…" part of an app link, without the "#…" part ("" when none). */
export function deepLinkQuery(url) {
  const u = String(url || "").split("#")[0];
  const i = u.indexOf("?");
  return i >= 0 && i < u.length - 1 ? u.slice(i) : "";
}

export function isNative() {
  try {
    const c = typeof window !== "undefined" ? window.Capacitor : null;
    return Boolean(c && (typeof c.isNativePlatform === "function" ? c.isNativePlatform() : c.isNative));
  } catch {
    return false;
  }
}

export function nativePlatform() {
  try { return isNative() ? String(window.Capacitor.getPlatform?.() || "") : "web"; } catch { return "web"; }
}

export const API_ORIGIN = (() => {
  let v = "";
  // v337: only VITE_API_ORIGIN (set on purpose) changes it — VITE_PUBLIC_SITE_URL is the share-link address and may name a
  // domain that isn't serving the app yet, which would send every iPhone to a dead server.
  try { v = (import.meta && import.meta.env && import.meta.env.VITE_API_ORIGIN) || ""; } catch { v = ""; }
  return String(v || DEFAULT_ORIGIN).replace(/\/+$/, "");
})();

// v466 (Ravi: "ybexmedia.in down ho toh yaha nahi toh vaha se la de"): backup server for the phone apps.
// ybexmedia.in (Cloudflare) and ybexapp.ai.studio are the same server. When the main address stops answering,
// src/lib/serverStatus.js checks the other one and, if it answers, the app switches to it (no restart, login kept —
// the session is a Bearer token). While on the backup, the main address is checked every 5 min and used again once
// it answers. Website: never switches (it always talks to the address it was opened from).
// v467: the backup is "the other one of the pair". Phone builds made without VITE_API_ORIGIN talk to ybexapp.ai.studio
// (ios-app/package.json default), and then the backup must be ybexmedia.in — with a fixed backup they were the same
// address and the switch never happened.
const ORIGIN_PAIR = ["https://ybexmedia.in", "https://ybexapp.ai.studio"];
export const BACKUP_ORIGIN = API_ORIGIN === ORIGIN_PAIR[1] ? ORIGIN_PAIR[0] : ORIGIN_PAIR[1];
// v475 (iOS QA #2: main down → backup OK → page reload → back on main → down → endless reload): the address in use
// is remembered for this app session, so a reload keeps using the backup.
const ORIGIN_KEY = "ybex_active_origin";
let activeOrigin = (() => { try { return sessionStorage.getItem(ORIGIN_KEY) === BACKUP_ORIGIN ? BACKUP_ORIGIN : API_ORIGIN; } catch { return API_ORIGIN; } })();

/** true inside the phone app when a second address exists. */
export function canUseBackupOrigin() {
  return isNative() && BACKUP_ORIGIN !== API_ORIGIN;
}
/** The address the phone app talks to right now (main or backup). */
export function activeApiOrigin() {
  return activeOrigin;
}
/** The address that is NOT in use right now. */
export function otherApiOrigin() {
  return activeOrigin === API_ORIGIN ? BACKUP_ORIGIN : API_ORIGIN;
}
/** Switch main ↔ backup. Fires window "ybex:origin" { origin, backup } so the live connection (socket) moves too. */
export function setActiveApiOrigin(origin) {
  const o = String(origin || "").replace(/\/+$/, "");
  if (o !== API_ORIGIN && o !== BACKUP_ORIGIN) return false;
  if (o === activeOrigin) return false;
  activeOrigin = o;
  try { if (o === BACKUP_ORIGIN) sessionStorage.setItem(ORIGIN_KEY, o); else sessionStorage.removeItem(ORIGIN_KEY); } catch { /* private mode */ }
  try { window.dispatchEvent(new CustomEvent("ybex:origin", { detail: { origin: o, backup: o !== API_ORIGIN } })); } catch { /* tests */ }
  return true;
}

/** Origin the app talks to: the live server inside the native app, the page's own origin on the website. */
export function serverOrigin() {
  if (isNative()) return activeOrigin;
  try { return window.location.origin; } catch { return API_ORIGIN; }
}

/** "/api/…" or "/uploads/…" → absolute server link inside the native app. Anything else is returned as it is. */
export function apiUrl(u) {
  if (typeof u !== "string" || !isNative()) return u;
  if (/^\/(api|uploads|socket\.io)(\/|\?|$)/.test(u)) return activeOrigin + u;
  return u;
}

const plugin = (name) => {
  try { return window.Capacitor?.Plugins?.[name] || null; } catch { return null; }
};

/** Opens a sign-in page. Website: same tab (as before). Native app: the phone's browser sheet. */
export async function openOAuth(url) {
  const Browser = plugin("Browser");
  if (isNative() && Browser?.open) {
    try { await Browser.open({ url, presentationStyle: "popover" }); return; } catch { /* fall back below */ }
  }
  window.location.href = url;
}

/** v449 (Ravi's video: "Open file" took the whole app to a supabase.co page and closing it restarted Ybex):
 *  inside the app a file / outside page opens in the phone's browser sheet over Ybex; on the website, a new tab. */
export async function openInSheet(url) {
  const Browser = plugin("Browser");
  if (isNative() && Browser?.open) {
    try { await Browser.open({ url, presentationStyle: "popover" }); return; } catch { /* fall back below */ }
  }
  try { window.open(url, "_blank", "noopener"); } catch { window.location.href = url; }
}

/**
 * v378 (Ravi: "dusre apps ki tarah phone ke Google accounts dikhao"): inside the Android / iPhone app, the phone's own
 * Google account picker (@capgo/capacitor-social-login, in app builds from v378). Returns { token, role } or null when
 * this app build doesn't have it / it isn't set up — then the caller uses the browser sign-in as before.
 * Throws { cancelled: true } when the person closed the picker.
 */
/** v468: may this iPhone app build open Google's own picker? Pure-ish (reads the build number). */
export async function iosPickerOk(cfg) {
  // App Store build 7 (guideline 5.6 reject): no build-number / server switch on iOS — the picker is on when the iOS client id is set.
  return Boolean(cfg?.ios);
}

export async function nativeGoogleSignIn(role, opts = {}) {
  const SL = plugin("SocialLogin");
  if (!isNative() || !SL?.login || !SL?.initialize) return null;
  let cfg = null;
  try { cfg = await (await window.fetch("/api/auth/oauth/google/native-config")).json(); } catch { return null; }
  if (!cfg?.web) return null;
  // v468 (Ravi, TestFlight: "Sign in with Google pe click karte hi app crash" — iPhone and Mac): Google's in-app picker
  // kills the app when the build's Info.plist lacks the reversed-client-id link scheme (all builds up to now). The picker
  // runs only on builds made with it (mac-prepare.sh adds it) — the server says from which build number
  // (GOOGLE_IOS_PICKER_MIN_BUILD). Older builds keep the browser sheet, which works.
  if (nativePlatform() === "ios" && !(await iosPickerOk(cfg))) return null;
  try {
    await SL.initialize({ google: { webClientId: cfg.web, ...(cfg.ios ? { iOSClientId: cfg.ios, iOSServerClientId: cfg.web } : {}), mode: "online" } });
  } catch { return null; }
  let res;
  try {
    res = await SL.login({ provider: "google", options: { scopes: ["email", "profile"] } });
  } catch (e) {
    const m = String(e?.message || e || "").toLowerCase();
    if (/cancel/.test(m)) { const err = new Error("cancelled"); err.cancelled = true; throw err; }
    return null; // not configured on this build → browser sign-in
  }
  const idToken = res?.result?.idToken;
  if (!idToken) return null;
  const r = await window.fetch("/api/auth/oauth/google/native", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken, role: role || "", ...(opts.join ? { join: true } : {}) }),
  });
  const data = await r.json().catch(() => ({}));
  if (r.ok && data?.pending) return data; // v408: new Google account from the Join screen — no account yet
  if (!r.ok || !data?.token) { const err = new Error(data?.error || "google"); err.code = data?.error || "google"; throw err; }
  return data;
}

/** Extra query for /auth/oauth/url so the server sends the person back into the app, not to the website. */
export function oauthAppParams() {
  return isNative() ? { app: "native" } : {};
}

/** v377: px the page needs to move down on Android when it is drawn under the clock strip. Pure (tests). */
export function androidTopGap({ envTop = 0, innerHeight = 0, screenHeight = 0, navBottom = 0, statusTop = 0 } = {}) {
  if (envTop > 0) return 0; // the web view knows the gap → the env() paddings already work
  if (!innerHeight || !screenHeight) return 0;
  // v533 (Ravi 10 Dec: "status bar wala glitch abhi tak theek nahi hua"): on Android 15 the app ends the web view above
  // the ◁ ○ □ / gesture bar (v513), so the page is never as tall as the whole screen and the old check said "no gap" —
  // the header sat under the clock. The page reaches the top of the screen when it is as tall as the screen minus that bar.
  const nav = Math.max(0, Math.min(Number(navBottom) || 0, 200));
  if (innerHeight < screenHeight - nav - 2) return 0;
  const top = Math.round(Number(statusTop) || 0);
  return top >= 16 && top <= 80 ? top : 28;
}

/** v468 (Ravi, TestFlight: "upar status bar ne pura mess kar diya"): the iPhone app draws the page under the clock
 *  (StatusBar overlaysWebView + contentInset "never"), but the screens are built for a page that starts below it.
 *  The gap is the phone's own safe-area top. Pure (tests). */
export function iosTopGap({ envTop = 0 } = {}) {
  const t = Math.round(Number(envTop) || 0);
  return t > 0 && t < 120 ? t : 0;
}

function iosStatusBarFallback() {
  const doc = document.documentElement;
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  const gap = iosTopGap({ envTop: probe.getBoundingClientRect().height || 0 });
  probe.remove();
  doc.style.setProperty("--yb-android-top", `${gap}px`);
  doc.classList.toggle("yb-sb-fallback", gap > 0);
}

let androidStickyGap = 0;
function androidStatusBarFallback() {
  const doc = document.documentElement;
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  const envTop = probe.getBoundingClientRect().height || 0;
  probe.remove();
  let gap = androidTopGap({ envTop, innerHeight: window.innerHeight, screenHeight: window.screen?.height || 0 });
  // v533 (Ravi's screenshot 9 Dec: "GOOD MORNING" under the clock, sometimes fine): a resize (keyboard open / close,
  // nav bar) made the page shorter than the screen for a moment, the check said "no gap" and the header slid under
  // the clock. Once the strip gap is found it stays for this app session (unless the web view reports a real gap).
  if (gap > 0) androidStickyGap = Math.max(androidStickyGap, gap);
  else if (!(envTop > 0) && androidStickyGap > 0) gap = androidStickyGap;
  if (gap > 0 && doc.style.getPropertyValue("--yb-android-top") && doc.classList.contains("yb-sb-fallback")) return; // already set (keeps the real height)
  doc.style.setProperty("--yb-android-top", `${gap}px`);
  doc.classList.toggle("yb-sb-fallback", gap > 0);
  // v476 (Android QA A19): 28px is a guess — the new app (1.0.15+) tells the real strip height (punch-hole 24–52)
  // v533: and the height of the bottom bar, so the check above also works when the web view ends above that bar.
  try {
    plugin("YbexBars")?.getInsets?.().then((r) => {
      const g = androidTopGap({ envTop, innerHeight: window.innerHeight, screenHeight: window.screen?.height || 0, navBottom: r?.bottom, statusTop: r?.top });
      if (g > 0) {
        androidStickyGap = Math.max(androidStickyGap, g);
        doc.style.setProperty("--yb-android-top", `${g}px`);
        doc.classList.add("yb-sb-fallback");
      }
    }).catch(() => {});
  } catch { /* old app */ }
}


/**
 * v514 (v504 report #46 / #57): the app's web view has no share sheet (navigator.share missing on Android) and
 * browser-style downloads (invoice / agreement PDF, CSV statements, Eva's image) silently did nothing in the iPhone /
 * Android app. With the Share + Filesystem plugins (app builds from v514 on) both go through the phone's own share
 * sheet — "Save to Files", WhatsApp, Drive… Older app builds: nothing changes. Call once in the native app.
 */
export function installNativeShareAndDownloads() {
  const Share = plugin("Share");
  const Fs = plugin("Filesystem");
  if (!Share || typeof window === "undefined") return false;
  try {
    if (!navigator.share || !window.__ybShareWrapped) {
      window.__ybShareWrapped = true;
      navigator.share = (d = {}) => Share.share({ title: d.title || undefined, text: d.text || undefined, url: d.url || undefined, dialogTitle: d.title || "Share" }).then(() => undefined);
      navigator.canShare = (d = {}) => !(d && d.files && d.files.length); // files go through the download path below
    }
  } catch { /* read-only navigator */ }
  if (!Fs) return true;
  const toBase64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = rej; r.readAsDataURL(blob); });
  const saveAndShare = async (href, name) => {
    const blob = await (await fetch(href)).blob();
    const data = await toBase64(blob);
    const safe = String(name || "ybex-file").replace(/[^\w.\-]+/g, "_").slice(0, 80) || "ybex-file";
    const w = await Fs.writeFile({ path: safe, data, directory: "CACHE" });
    await Share.share({ title: safe, files: [w.uri], dialogTitle: "Save or share" });
  };
  try {
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function patchedClick() {
      const href = this.href || "";
      if (this.hasAttribute("download") && /^(blob:|data:)/.test(href)) {
        saveAndShare(href, this.getAttribute("download")).catch(() => { try { orig.call(this); } catch { /* ignore */ } });
        return;
      }
      return orig.call(this);
    };
    // jsPDF / FileSaver "click" the link with dispatchEvent, not .click()
    const origDispatch = HTMLAnchorElement.prototype.dispatchEvent;
    HTMLAnchorElement.prototype.dispatchEvent = function patchedDispatch(ev) {
      const href = this.href || "";
      if (ev && ev.type === "click" && this.hasAttribute("download") && /^(blob:|data:)/.test(href)) {
        saveAndShare(href, this.getAttribute("download")).catch(() => { try { origDispatch.call(this, ev); } catch { /* ignore */ } });
        return false;
      }
      return origDispatch.call(this, ev);
    };
  } catch { /* ignore */ }
  return true;
}

/** v529 (Ravi 8 Dec, iPhone: "Google Drive pe click nahi ho raha, na Instagram link pe"): where a tapped link should go
 *  outside the app, or null when the app handles it itself. Links with no "https://" (drive.google.com/…) count too. Pure. */
export function externalLinkTarget(href, { target = "", appHost = "" } = {}) {
  const raw = String(href || "").trim();
  if (!raw || /^(#|mailto:|tel:|sms:|blob:|data:|javascript:)/i.test(raw)) return null;
  let url = raw;
  if (!/^[a-z][\w+.-]*:/i.test(url) && /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(url)) url = `https://${url}`;
  if (!/^https?:\/\//i.test(url)) return null;
  let host = "";
  try { host = new URL(url).hostname.toLowerCase(); } catch { return null; }
  const own = String(appHost || "").toLowerCase();
  if (target === "_blank" || (host && host !== own && host !== "localhost")) return url;
  return null;
}

/** v533: the outside URL a typed chat link opens, or null. Pure (reads only the anchor's attributes). */
export function chatLinkTarget(a) {
  if (!a || !a.getAttribute) return null;
  if (!/\bnofollow\b/.test(a.getAttribute("rel") || "")) return null;
  return externalLinkTarget(a.getAttribute("href"), { target: a.getAttribute("target") || "", appHost: (typeof window !== "undefined" && window.location ? window.location.hostname : "") });
}

let installed = false;
/**
 * Call once at start-up (src/index.jsx). Inside the native app:
 *  - plain fetch("/api/…") calls go to the live server with the login token (axios is handled in lib/api.js);
 *  - links that come back into the app (com.ybex.app://oauth#token=…) close the browser sheet and open /app/oauth;
 *  - the Android back button goes back inside the app.
 */
/** v364: screens where Android Back puts the app in the background instead of going back. Pure. */
export function isRootPath(pathname) {
  const p = String(pathname || "/").replace(/\/+$/, "") || "/";
  return ["/", "/app", "/dashboard", "/brand", "/brand/dashboard", "/creator/dashboard", "/login", "/signup", "/onboarding", "/admin"].includes(p); // v517: + "/brand" (brand Home)
}

/** v456: history entries the app itself made (sheets, steps, Eva, tour, UGC views, onboarding steps). Pure. */
/** v476 (Android QA A8): the top history entry only holds sheets that are already closed (no Eva / tour / step). */
export function onlyStaleSheets(st, open = (typeof window !== "undefined" ? window.__ybLiveSheets : null)) {
  if (!st || !open || !Array.isArray(st.ybexSheets) || !st.ybexSheets.length) return 0;
  if (st.ybexUgcView || st.ybexCreatorUgcView || st.eva || st.ybTour || st.ybexOnbPushed) return 0;
  return st.ybexSheets.every((id) => !open.has(id)) ? st.ybexSheets.length : 0;
}

/** v476 (Android QA A13): app link → in-app path. com.ybex.app:///chat used to become "//chat" (SecurityError), and
 *  https://ybexmedia.in/... links (Android App Links) now open the same screen inside the app. Null = not ours. */
/** v533 (Ravi's video 9 Dec: "Continue with Google" in the Android app → account picked → "This page doesn't exist" →
 *  back on sign-up; not working for a long time): since v476 every https://ybexmedia.in link opens the app (App Links),
 *  so Google's redirect to /api/auth/oauth/<provider>/callback landed INSIDE the app (unknown page) instead of the
 *  server — the sign-in code never reached it. That link is now finished by the app: the same callback is called on the
 *  server (JSON answer) and the app opens the result. Returns the server path, or null when it isn't a callback. Pure. */
export function oauthCallbackPath(url) {
  const m = String(url || "").match(/^https:\/\/(?:www\.)?ybexmedia\.in(\/api\/auth\/oauth\/(?:google|apple)\/callback)(\?[^#]*)?/i);
  if (!m) return null;
  const q = m[2] || "?";
  return `${m[1]}${q}${q.length > 1 ? "&" : ""}ybx_json=1`;
}
export function deepLinkTarget(url) {
  url = String(url || "");
  let rest = null;
  if (url.startsWith(`${APP_SCHEME}://`)) rest = url.slice(APP_SCHEME.length + 3);
  else { const m = url.match(/^https:\/\/(?:www\.)?ybexmedia\.in(\/.*)?$/i); if (m) rest = (m[1] || "/").replace(/^\/+/, ""); }
  if (rest == null) return null;
  rest = rest.replace(/^\/+/, "");
  const hash = rest.includes("#") ? rest.slice(rest.indexOf("#")) : "";
  const path = rest.split(/[?#]/)[0] || "";
  if (path.startsWith("oauth")) return `/app/oauth${hash}`;
  return `/${path}${deepLinkQuery(rest)}${hash}`;
}

/** v476 (A16): calls `ready` once the app shows a real screen (not the crash screen). Never on a crash. */
export function whenFirstScreen(ready, { doc = typeof document !== "undefined" ? document : null, every = 250, maxMs = 7000 } = {}) {
  const t0 = Date.now();
  const tick = () => {
    try {
      if (typeof window !== "undefined" && window.__ybCrashed) return; // crash screen → let the plugin roll back
      const root = doc?.getElementById?.("root");
      if (root && root.childElementCount > 0 && (root.textContent || "").trim().length > 0) { ready(); return; }
      if (Date.now() - t0 >= maxMs) { ready(); return; } // slow but alive (e.g. still loading data) — keep it
    } catch { ready(); return; }
    setTimeout(tick, every);
  };
  tick();
}

export function isAppEntry(st) {
  if (!st || typeof st !== "object") return false;
  return Boolean((Array.isArray(st.ybexSheets) && st.ybexSheets.length) || st.ybexUgcView || st.ybexCreatorUgcView || st.eva || st.ybTour || st.ybexOnbPushed);
}

/**
 * v456: closes the popup on top (Razorpay checkout, or any [role=dialog] / [aria-modal] sheet) the way its own ✕ does.
 * Returns true when something was closed. Used by the Android Back so it never backgrounds the app over an open popup.
 */
/** v470: is this touch an iPhone "swipe from the left edge to go back"? Pure (tests). */
export function isEdgeSwipeBack({ startX = 99, dx = 0, dy = 0, ms = 0 } = {}) {
  // v513 (report #75): a slow swipe counts too (like iPhone apps) — a long one at any speed, or a short quick flick.
  if (startX > 24 || Math.abs(dy) >= Math.max(40, dx * 0.6)) return false;
  return dx >= 110 || (dx >= 50 && ms > 0 && dx / ms >= 0.35) || (dx >= 70 && ms < 900);
}

/** v513 (report #77): bottom-tab screens — iPhone apps don't swipe back from a tab to the previous tab. Pure. */
export function isTabScreen(pathname) {
  const p = String(pathname || "/").split("?")[0].replace(/\/+$/, "") || "/";
  return ["/campaigns", "/creator/ugc", "/creator/inbox", "/creator/profile", "/creators", "/explore", "/brand/inbox", "/brand/account", "/brand/campaigns", "/brand/ugc/orders"].includes(p);
}

/** v470: one Back step inside the app (popup / step → close it; else the previous page). Never leaves the app. */
export function goBackOneStep() {
  const st = window.history.state || {};
  if (isAppEntry(st)) { window.history.back(); return true; }
  if (closeTopPopup(document)) return true;
  if (isRootPath(window.location.pathname)) return false;
  if (window.history.length > 1) { window.history.back(); return true; }
  return false;
}

let edgeSwipeOn = false;
/** v475: iPhone keyboard — hide the "˄ ˅ ✓" form bar and keep a light keyboard. Safe no-op on old builds without the plugin. */
export function iosKeyboardSetup() {
  try {
    const K = window.Capacitor?.Plugins?.Keyboard;
    if (!K) return false;
    K.setAccessoryBarVisible?.({ isVisible: false })?.catch?.(() => {});
    K.setStyle?.({ style: "LIGHT" })?.catch?.(() => {});
    K.setResizeMode?.({ mode: "native" })?.catch?.(() => {});
    return true;
  } catch { return false; }
}

/** v510 (iOS report #46: dragging a chips row / card row / map from the left edge went Back). Pure-ish. */
export function inSideScroller(el) {
  try {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (n.closest && n.closest(".leaflet-container,.gm-style,[data-map],canvas,input[type=range]")) return true;
      const cs = window.getComputedStyle(n);
      if (/(auto|scroll)/.test(cs.overflowX) && n.scrollWidth > n.clientWidth + 4) return true;
    }
  } catch { /* old WebView */ }
  return false;
}
export function installIosEdgeSwipe() {
  if (edgeSwipeOn || typeof document === "undefined") return;
  edgeSwipeOn = true;
  let t0 = null; let hint = null; let page = null;
  const showHint = (dx) => {
    if (!hint) {
      hint = document.createElement("div");
      hint.setAttribute("aria-hidden", "true");
      hint.style.cssText = "position:fixed;left:0;top:50%;width:40px;height:40px;margin-top:-20px;border-radius:20px;background:#fff;box-shadow:0 6px 18px rgba(20,10,60,.25);display:flex;align-items:center;justify-content:center;z-index:2147483000;pointer-events:none;transition:opacity .15s";
      hint.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7C3AED" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
      document.body.appendChild(hint);
    }
    const p = Math.min(1, dx / 70);
    hint.style.transform = `translateX(${-40 + p * 52}px)`;
    hint.style.opacity = String(p);
  };
  const clear = () => { if (hint) { hint.remove(); hint = null; } };
  // v517 (premium list #1: "swipe-back mein page ungli ke saath khiske"): on an inner page (no popup open, not a
  // tab screen) the whole page follows the finger, with a soft shadow on its left edge, like iPhone apps. Let go
  // far / fast enough → it slides out and the previous page comes in; otherwise it slides back.
  const pageMode = () => !isTabScreen(window.location.pathname) && !document.querySelector('[aria-modal="true"],[data-yb-popup="1"],[data-testid="feedback-chat"]:not([aria-hidden="true"])') && !isAppEntry(window.history.state || {});
  const movePage = (dx) => {
    const r = document.getElementById("root");
    if (!r) return;
    if (!page) {
      page = r;
      r.style.willChange = "transform";
      r.style.boxShadow = "-12px 0 28px rgba(20,10,60,.18)";
      document.documentElement.style.background = "#EDEBF3";
    }
    r.style.transition = "none";
    r.style.transform = `translateX(${Math.max(0, dx)}px)`;
  };
  const resetPage = (animate) => {
    const r = page; page = null;
    if (!r) return;
    const done = () => { r.style.transition = ""; r.style.transform = ""; r.style.boxShadow = ""; r.style.willChange = ""; document.documentElement.style.background = ""; };
    if (!animate) { done(); return; }
    r.style.transition = "transform .22s cubic-bezier(.2,.8,.2,1)";
    r.style.transform = "translateX(0px)";
    setTimeout(done, 240);
  };
  document.addEventListener("touchstart", (e) => {
    // v513 (#76): time from the touch events themselves (Date.now() at a busy moment counted a 0.26s swipe as ~1s)
    const p = e.touches?.[0]; t0 = p && e.touches.length === 1 && p.clientX <= 24 && !inSideScroller(e.target) ? { x: p.clientX, y: p.clientY, at: e.timeStamp || Date.now(), page: pageMode() } : null;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!t0) return; const p = e.touches?.[0]; if (!p) return;
    const dx = p.clientX - t0.x; const dy = p.clientY - t0.y;
    if (Math.abs(dy) > 60 && Math.abs(dy) > dx) { t0 = null; clear(); resetPage(true); return; }
    if (dx > 8) { if (t0.page) movePage(dx - 8); else showHint(dx); }
  }, { passive: true });
  const end = (e) => {
    if (!t0) return; const p = e.changedTouches?.[0];
    const dx = p ? p.clientX - t0.x : 0;
    const quick = isEdgeSwipeBack({ startX: t0.x, dx, dy: p ? p.clientY - t0.y : 0, ms: (e.timeStamp || Date.now()) - t0.at });
    const wasPage = t0.page;
    t0 = null; clear();
    // page mode: past a third of the screen, or a quick flick
    const ok = wasPage ? (quick || dx > window.innerWidth * 0.33) : quick;
    if (!ok) { resetPage(true); return; }
    // v513 (#77): on a tab screen only an open popup / step closes; the swipe never jumps to the previous tab
    const st = window.history.state || {};
    if (isTabScreen(window.location.pathname) && !isAppEntry(st)) { resetPage(true); closeTopPopup(document); return; }
    if (wasPage && page) {
      const r = page;
      r.style.transition = "transform .18s cubic-bezier(.3,.7,.4,1)";
      r.style.transform = `translateX(${window.innerWidth}px)`;
      setTimeout(() => { goBackOneStep(); setTimeout(() => resetPage(false), 70); }, 170);
      return;
    }
    goBackOneStep();
  };
  document.addEventListener("touchend", end, { passive: true });
  document.addEventListener("touchcancel", () => { t0 = null; clear(); resetPage(true); }, { passive: true });
}

/** v517 (premium list: "Android pe kisi tab pe Back dabao toh pehle Home tab aaye, fir app band ho, Instagram jaisa"):
 *  taps the first bottom-nav tab (Home). True when it did. */
export function goHomeTab(doc) {
  try {
    const nav = doc?.getElementById?.("mobile-bottom-navigation");
    const first = nav && nav.querySelector("a[href], button");
    if (!first) return false;
    first.click();
    return true;
  } catch { return false; }
}

/** v514 (#66): clicks a visible on-screen Back arrow marked data-android-back. True when one was clicked. */
export function clickScreenBack(doc) {
  try {
    const b = [...(doc?.querySelectorAll?.("[data-android-back]") || [])].find((el) => { const r = el.getBoundingClientRect?.(); return r && r.width > 0 && r.height > 0; });
    if (!b) return false;
    b.click();
    return true;
  } catch { return false; }
}

/** v476 (A9): a full-screen gate that Back must not try to close (Terms update, no internet, maintenance). */
export function blockingScreen(doc) {
  try { return [...(doc?.querySelectorAll?.("[data-no-back-close]") || [])].some((el) => { const r = el.getBoundingClientRect?.(); return r && r.width > 0 && r.height > 0; }); } catch { return false; }
}

export function closeTopPopup(doc) {
  try {
    if (!doc || !doc.querySelectorAll) return false;
    const shown = (el) => { const r = el.getBoundingClientRect?.(); const cs = doc.defaultView?.getComputedStyle?.(el); return Boolean(r && r.width > 0 && r.height > 0 && (!cs || (cs.display !== "none" && cs.visibility !== "hidden"))); };
    const rzp = [...doc.querySelectorAll(".razorpay-container")].find(shown);
    if (rzp) {
      // Razorpay's own Back handling (it pushes an entry) — step back so it closes like it does in a browser
      try { window.history.back(); } catch { /* ignore */ }
      return true;
    }
    const list = [...doc.querySelectorAll('[role="dialog"],[role="alertdialog"],[aria-modal="true"],[data-yb-popup]')].filter(shown);
    const top = list[list.length - 1];
    if (!top) return false;
    // v476 (Android QA A9): a screen that can't be closed (Terms update, offline / maintenance page) → not "closed";
    // the Back handler then puts the app in the background instead of a dead Back
    if (top.hasAttribute?.("data-no-back-close")) return false;
    const btn = top.querySelector('[data-back-close],[data-testid$="close"],[data-testid$="-x"],button[aria-label^="Close" i],button[aria-label="Dismiss" i],button[aria-label="Not now" i]');
    if (btn) { btn.click(); return true; }
    const esc = { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true };
    top.dispatchEvent(new KeyboardEvent("keydown", esc));
    doc.dispatchEvent(new KeyboardEvent("keydown", esc));
    return true;
  } catch { return false; }
}

export function installNative() {
  if (installed || !isNative()) return;
  installed = true;
  try { document.documentElement.classList.add("yb-native", `yb-native-${nativePlatform()}`); } catch { /* ignore */ }

  // v529: inside the app a plain <a target="_blank"> (draft on Google Drive, Instagram live link …) did nothing on
  // iPhone. Every outside link now opens in the phone's browser sheet over Ybex (same as "Open file").
  try {
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button > 0) return;
      const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a || a.hasAttribute("download")) return;
      const url = externalLinkTarget(a.getAttribute("href"), { target: a.getAttribute("target") || "", appHost: window.location.hostname });
      if (!url) return;
      e.preventDefault();
      openInSheet(url);
    });
    // v533 (Ravi 9 Dec, iPhone: reference reel links typed in chat didn't open): chat's typed links stop the click
    // from bubbling (so a tap doesn't open the message menu), so the listener above never saw them. Catch exactly
    // those links (rel="… nofollow" from LinkifiedText) on the way down instead.
    document.addEventListener("click", (e) => {
      const a = e.target && e.target.closest ? e.target.closest("a[href][rel~='nofollow']") : null;
      if (!a || a.hasAttribute("download")) return;
      const url = chatLinkTarget(a);
      if (!url) return;
      e.preventDefault();
      openInSheet(url);
    }, true);
  } catch { /* ignore */ }

  // v377 (Ravi, Android screenshots: "header upar jaake chipak raha hai"): the Android app draws the page UNDER the
  // clock / battery strip, and Android's web view reports no safe-area gap, so every header sat under the clock.
  // On Android the page now starts below the strip; StatusBarSync paints the strip in the page's top colour.
  if (nativePlatform() === "android") {
    try { plugin("StatusBar")?.setOverlaysWebView?.({ overlay: false }); } catch { /* plugin not in this build */ }
    // Android 15+ draws apps edge-to-edge no matter what, and older Android web views report no safe-area gap. If
    // the page still covers the clock strip after the switch above, push the whole app down by the strip's height.
    const check = () => { try { androidStatusBarFallback(); } catch { /* ignore */ } };
    setTimeout(check, 400); setTimeout(check, 1500); setTimeout(check, 4000);
    try { window.addEventListener("resize", check); document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(check, 300); }); } catch { /* ignore */ }
  }

  // v468: same "start below the clock" on iPhone (see iosStatusBarFallback).
  if (nativePlatform() === "ios") {
    const checkIos = () => { try { iosStatusBarFallback(); } catch { /* ignore */ } };
    checkIos(); setTimeout(checkIos, 300); setTimeout(checkIos, 1500);
    try { window.addEventListener("resize", checkIos); window.addEventListener("orientationchange", () => setTimeout(checkIos, 300)); } catch { /* ignore */ }
  }

  // v475 (Ravi, iPhone screenshot: purple strip + "˄ ˅ ✓" bar over the keyboard on Eva): the iPhone app now owns its
  // keyboard (Capacitor Keyboard plugin, new build) — no form arrows bar, light keyboard, and the app shrinks to sit
  // exactly on top of it, so the old purple app background never shows under the keyboard again.
  if (nativePlatform() === "ios") iosKeyboardSetup();

  // v336: live update (@capgo/capacitor-updater) — tell it this web build started fine, otherwise it rolls back to the
  // previous one after a few seconds (a broken update can never brick the app).
  // v476 (Android QA A16): only after the first screen really shows — a live update that crashes on start is never
  // marked "ready", so the plugin puts the previous version back by itself.
  // v527 (Apple 5.6): none of the live-update code is in the App Store build — it only runs in the Android app.
  if (import.meta.env.VITE_TARGET !== "ios") {
  whenFirstScreen(() => { try { plugin("CapacitorUpdater")?.notifyAppReady?.(); } catch { /* plugin not in this build */ } });
  // v337: the live-update check follows this build's server address. The address inside the App Store build
  // (capacitor.config.json) can't change without a release, so when a live update moves to a new domain the app
  // switches its update check there too (needs allowModifyUrl + persistModifyUrl in the config — set since v337).
  try {
    const U = plugin("CapacitorUpdater");
    // v364: the Android app (android-app/) asks its own route, so iPhone and Android updates can be paused separately.
    const route = nativePlatform() === "android" ? "android-update" : "ios-update";
    if (U?.setUpdateUrl) Promise.resolve(U.setUpdateUrl({ url: `${API_ORIGIN}/api/app/${route}` })).catch(() => {});
  } catch { /* older plugin */ }
  }

  // fetch("/api/…") → live server, with the same Bearer token axios sends.
  try {
    const orig = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
      try {
        if (typeof input === "string" && /^\/(api|uploads)(\/|\?|$)/.test(input)) {
          const headers = new Headers(init.headers || {});
          const t = window.localStorage.getItem("ybex_token");
          if (t && !headers.has("Authorization")) headers.set("Authorization", `Bearer ${t}`);
          return orig(activeOrigin + input, { ...init, headers }); // v467: main or backup, whichever is in use
        }
      } catch { /* fall through */ }
      return orig(input, init);
    };
  } catch { /* ignore */ }

  // Pictures / videos / file links the server hands out as "/api/files/…" or "/uploads/…" would point at the
  // phone (capacitor://localhost) — rewrite them to the live server as they appear on screen.
  try {
    const ATTRS = ["src", "href", "poster"];
    const fix = (el) => {
      if (!el || el.nodeType !== 1) return;
      for (const a of ATTRS) {
        const v = el.getAttribute && el.getAttribute(a);
        if (v && /^\/(api|uploads)\//.test(v)) el.setAttribute(a, activeOrigin + v); // v467: follows the backup switch
      }
    };
    const scan = (root) => {
      fix(root);
      if (root.querySelectorAll) root.querySelectorAll("img[src^='/api/'],img[src^='/uploads/'],video[src^='/api/'],video[poster^='/api/'],source[src^='/api/'],a[href^='/api/'],a[href^='/uploads/']").forEach(fix);
    };
    const mo = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "attributes") fix(m.target);
        else m.addedNodes && m.addedNodes.forEach((n) => scan(n));
      }
    });
    const start = () => { scan(document.body); mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ATTRS }); };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start, { once: true });
  } catch { /* ignore */ }

  const App = plugin("App");
  const Browser = plugin("Browser");
  try {
    App?.addListener?.("appUrlOpen", (ev) => {
      const cb = oauthCallbackPath(String(ev?.url || "")); // v533: Google sign-in came back through the App Link
      if (cb) {
        try { Browser?.close?.(); } catch { /* not open */ }
        const go = (to) => { window.history.pushState(null, "", to); window.dispatchEvent(new PopStateEvent("popstate")); };
        window.fetch(cb, { headers: { Accept: "application/json" } })
          .then((r) => r.json()).then((d) => go(deepLinkTarget(String(d?.redirect || "")) || "/app/oauth#error=google"))
          .catch(() => go("/app/oauth#error=google"));
        return;
      }
      const target = deepLinkTarget(String(ev?.url || ""));
      if (!target) return;
      try { Browser?.close?.(); } catch { /* not open */ }
      window.history.pushState(null, "", target);
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    // v470 (Ravi, iPhone: "thumb se screen pe back karte hain wo nahi ho raha, upar arrow se hi karna pad raha hai"):
    // iPhone has no Back button — swiping in from the left edge now goes back, the same step Android's Back takes.
    if (nativePlatform() === "ios") installIosEdgeSwipe();
    try { installNativeShareAndDownloads(); } catch { /* old app build */ } // v514 (#46 / #57)
    // v364 (Android app, Ravi: "app crash hota hai, UX sahi nahi"): the phone's Back button never traps anyone.
    // Home screens / login → app goes to the background (like every Android app). Elsewhere → one step back; if that
    // step didn't change the page (nothing to go back to, or a screen that bounces straight back), background too.
    App?.addListener?.("backButton", ({ canGoBack }) => {
      const leave = () => { try { if (App?.minimizeApp) App.minimizeApp(); else App?.exitApp?.(); } catch { /* ignore */ } };
      // v426: an open sheet / step owns the top history entry — Back just closes it, never backgrounds the app.
      const st = window.history.state || {};
      // v456 (Back review): Eva, the app tour and onboarding steps also own the top entry — Back closes / steps them
      // back. On Home with Eva open, Back used to close the whole app; elsewhere Eva closed and then the app too.
      // v476 (A8): an entry left by a popup that already closed → skip past it in one Back (root page → background)
      const stale = onlyStaleSheets(st);
      if (stale) {
        if (closeTopPopup(document)) return;
        if (isRootPath(window.location.pathname)) return leave();
        try { window.history.go(-(stale + 1)); } catch { window.history.back(); }
        return;
      }
      if (isAppEntry(st)) { window.history.back(); return; }
      // v456: Razorpay checkout / any other popup still on screen (no history entry of its own) → close it, stay put
      if (closeTopPopup(document)) return;
      // v514 (report #66): a root screen that shows its own "‹" (onboarding step 1) — Back does what that arrow does
      if (isRootPath(window.location.pathname) && clickScreenBack(document)) return;
      if (isRootPath(window.location.pathname)) return leave();
      if (isTabScreen(window.location.pathname) && goHomeTab(document)) return; // v517: other tab → Home tab, then exit
      if (blockingScreen(document)) return leave(); // v476 (A9)
      if (!(canGoBack || window.history.length > 1)) return leave();
      // v456: no more "URL didn't change → close the app" — a same-URL step / sheet entry is a normal Back, not a reason to quit
      window.history.back();
    });
  } catch { /* ignore */ }
}


// ── v418: Meta app events (Facebook SDK, native plugin "MetaEvents" in android-overrides) ─────────────────────────
// The Android app logs installs / app opens by itself (SDK auto events). Ybex's own funnel events go through here.
// Standard names map to the SDK's names; custom ones (QualifiedCreator, QualifiedCreator10K) are sent as they are.
const META_SDK_NAMES = { CompleteRegistration: "fb_mobile_complete_registration" };
let metaPlugin;
function metaEvents() {
  if (metaPlugin !== undefined) return metaPlugin;
  try {
    const C = window.Capacitor;
    metaPlugin = (C?.Plugins?.MetaEvents) || (typeof C?.registerPlugin === "function" ? C.registerPlugin("MetaEvents") : null);
  } catch { metaPlugin = null; }
  return metaPlugin;
}
/** True inside the Android app build that carries the Meta SDK. */
export function hasMetaSdk() {
  return isNative() && nativePlatform() === "android" && Boolean(metaEvents());
}
/** Send one event to the Meta SDK. `eventId` = the same id the server's Conversions API copy uses (Meta counts it once). */
export function logMetaAppEvent(name, params = {}, eventId = "") {
  try {
    const P = metaEvents();
    if (!P || !isNative()) return false;
    const clean = {};
    for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && k !== "value") clean[k] = typeof v === "number" ? v : String(v);
    if (eventId) clean.event_id = String(eventId);
    const value = Number(params?.value);
    P.logEvent({ name: META_SDK_NAMES[name] || name, params: clean, ...(Number.isFinite(value) ? { value } : {}) })?.catch?.(() => {});
    return true;
  } catch { return false; }
}
/** Google Play install referrer, e.g. "utm_source=meta&utm_campaign=diwali" (first open only; "" when none). */
export async function readInstallReferrer() {
  try {
    const P = metaEvents();
    if (!P || nativePlatform() !== "android" || typeof P.getInstallReferrer !== "function") return "";
    const r = await P.getInstallReferrer();
    return String(r?.referrer || "");
  } catch { return ""; }
}
