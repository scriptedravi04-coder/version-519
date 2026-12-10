import React, { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";

// v489 (Ravi, design handoff "Ybex Winter Wave Home", 30 Nov 2026): the Diwali skin pattern, made for winter.
// Creator + Brand Home get a festive header (falling snow, "WINTER WAVE" in frosted letters), the Admin banner in an
// ice frame, the quick actions as frosted tiles that collect snow, and an arch with a snowman and two pine trees.
// Everything below the arch is the normal Home. The season switches on the phone's own clock:
//   Winter 1 Dec → 19 Dec · Christmas 20 Dec → 27 Dec 7:59 PM · New Year 27 Dec 8 PM → 5 Jan · Winter again after.
// Admin → Platform Settings → Home theme: on / off, force a season, the line under the title, storm vibration.
// Snowstorms every 25–45 s: wind gusts, the screen darkens a little, everything trembles, trees bend — and
// (Ravi: "storm aaye toh vibrations bhi ho") the phone rumbles with the gusts (store apps; Android web; never iPhone web).
// Reduce Motion → a still winter header, no animation, no vibration. Hidden screen → everything pauses.

export const WINTER_STARTS = { y: 2026, m: 12, d: 1 }; // local date the skin may first show

/** Which season the header shows on this date (phone's local time). Pure. */
export function seasonPhase(d = new Date()) {
  const m = d.getMonth() + 1, day = d.getDate(), hr = d.getHours();
  if (m === 12 && day >= 20 && day <= 26) return "Christmas";
  if (m === 12 && day === 27) return hr >= 20 ? "New Year" : "Christmas";
  if ((m === 12 && day >= 28) || (m === 1 && day <= 5)) return "New Year";
  return "Winter";
}

/** Time-of-day greeting for the Winter phase (Christmas / New Year have their own). Pure. */
export function winterGreeting(d = new Date()) {
  const h = d.getHours();
  if (h >= 5 && h < 12) return "GOOD MORNING";
  if (h >= 12 && h < 17) return "GOOD AFTERNOON";
  if (h >= 17 && h < 21) return "GOOD EVENING";
  return "GOOD NIGHT";
}

// v515 (report #13: a thin line between the clock strip and the Home header): each header holds its top colour for
// the first 30px — the same colour the strip takes — before the gradient starts.
export const WW_PAL = {
  Winter: { top: "#1B2F6B", header: "linear-gradient(180deg,#1B2F6B 0%,#1B2F6B 30px,#2D5BA8 55%,#4F86C6 100%)", tiles: "linear-gradient(180deg,#4F86C6 0%,#6FA3D8 100%)", arch: "linear-gradient(180deg,#6FA3D8 0%,#8DB8E3 100%)", page: "#F2F7FC", accent: "#BFE9FF", deep: "#0E1E4A", ink: "#14305E", face: "linear-gradient(180deg,#FFFFFF,#E4F1FC)", border: "#BFDDF5", tsh: "rgba(14,30,74,.25)", frame: "#DFF3FF" },
  Christmas: { top: "#7A0F1E", header: "linear-gradient(180deg,#7A0F1E 0%,#7A0F1E 30px,#B3122B 60%,#8E1A2A 100%)", tiles: "linear-gradient(180deg,#8E1A2A 0%,#1E6B45 100%)", arch: "linear-gradient(180deg,#1E6B45 0%,#17583A 100%)", page: "#FBF5EF", accent: "#FFD666", deep: "#3D0610", ink: "#5A1A0A", face: "linear-gradient(180deg,#FFF9F0,#FFEBD6)", border: "#F5D19A", tsh: "rgba(60,10,10,.28)", frame: "#FFD666" },
  "New Year": { top: "#0B0A26", header: "linear-gradient(180deg,#0B0A26 0%,#0B0A26 30px,#2B1766 60%,#4A2A8A 100%)", tiles: "linear-gradient(180deg,#4A2A8A 0%,#5B35A6 100%)", arch: "linear-gradient(180deg,#5B35A6 0%,#6B42BC 100%)", page: "#F6F3FF", accent: "#FFD666", deep: "#05041A", ink: "#2B1766", face: "linear-gradient(180deg,#FFFFFF,#EEE8FF)", border: "#D6C8FF", tsh: "rgba(20,10,60,.3)", frame: "#FFD666" },
};
export const WW_CREATOR_LINE = "ZERO COMMISSION · KEEP 100%";
export const WW_BRAND_LINE = "WINTER COLLABS · VERIFIED CREATORS";

/** The skin colours in the same shape the Home screens already use for Diwali (DW). Pure. */
export function skinColours(phase) {
  const p = WW_PAL[phase] || WW_PAL.Winter;
  return { top: p.top, headerBg: p.header, tilesBg: p.tiles, archBg: p.arch, cream: p.page, yellow: p.accent, deep: p.deep, ink: p.ink };
}

/** Admin config (GET /public/season-skin) → is the skin on now, and which season. Pure. */
export function skinState(cfg, now = new Date(), override = "") {
  const c = cfg || {};
  const forced = { winter: "Winter", christmas: "Christmas", newyear: "New Year", "new year": "New Year" }[String(override || "").toLowerCase()];
  if (forced) return { on: true, phase: forced };
  if (c.on === false) return { on: false, phase: null };
  const s = WINTER_STARTS, start = new Date(s.y, s.m - 1, s.d).getTime();
  const end = c.ends_at ? Date.parse(c.ends_at) : NaN;
  if (now.getTime() < start || (Number.isFinite(end) && now.getTime() > end)) return { on: false, phase: null };
  const fp = ["Winter", "Christmas", "New Year"].includes(c.phase) ? c.phase : null;
  return { on: true, phase: fp || seasonPhase(now) };
}

let cfgCache = null; // { at, data }
// v506 (Ravi: "app khulte hi winter UI aani chaiye", not the plain Home for a few seconds first): the last config is kept
// on the phone (localStorage, no expiry) and used at once; the fresh one loads in the background. First launch ever with
// nothing saved → the default ({} = on, season by date), so the skin is there from the first frame.
const SKIN_KEY = "yb_season_skin";
export const readCached = () => {
  try { const j = JSON.parse(localStorage.getItem(SKIN_KEY) || sessionStorage.getItem(SKIN_KEY) || "null"); return j && j.data ? j.data : null; } catch { return null; }
};
async function loadCfg() {
  if (import.meta.env.VITE_TARGET === "ios") return {}; // v527 (Apple 5.6): the App Store build follows the built-in dates, no server switch
  if (cfgCache && Date.now() - cfgCache.at < 10 * 60000) return cfgCache.data;
  const { data } = await api.get("public/season-skin");
  cfgCache = { at: Date.now(), data: data || {} };
  try { localStorage.setItem(SKIN_KEY, JSON.stringify(cfgCache)); } catch { /* private mode */ }
  return cfgCache.data;
}

const reducedMotion = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

/** Home hook: null (normal Home) or { phase, pal, dw, line, greeting, vibrate, still }. Re-checks every minute. */
export function useWinterSkin(role = "creator") {
  const [cfg, setCfg] = useState(() => (import.meta.env.VITE_TARGET === "ios" ? {} : cfgCache?.data || readCached() || {})); // v506: never wait for the network · v527: iOS = built-in dates
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    loadCfg().then((d) => { if (alive) setCfg(d); }).catch(() => { if (alive) setCfg((c) => c || {}); });
    const iv = setInterval(() => setTick((t) => t + 1), 60000);
    return () => { alive = false; clearInterval(iv); };
  }, []);
  if (!cfg) return null;
  let override = "";
  try { override = new URLSearchParams(window.location.search).get("season") || ""; } catch { /* no window */ }
  const now = new Date();
  const st = skinState(cfg, now, override);
  if (!st.on) return null;
  const phase = st.phase;
  const greeting = phase === "Christmas" ? "MERRY CHRISTMAS" : phase === "New Year" ? "HAPPY NEW YEAR" : winterGreeting(now);
  const line = role === "brand" ? (cfg.brand_line || WW_BRAND_LINE) : (cfg.creator_line || WW_CREATOR_LINE);
  void tick;
  return { phase, pal: WW_PAL[phase], dw: skinColours(phase), line, greeting, vibrate: false, still: reducedMotion() }; // v506: no vibration
}

/* ───────────────────────── wind (one per screen) ───────────────────────── */
export const WIND = { v: 0, vy: 0, dark: 0, mag: 0 };

/** Storm gust envelope: 0 → 1 → 0 over the storm (smooth ends). Pure. */
export function stormEnvelope(p) {
  if (p <= 0 || p >= 1) return 0;
  if (p < 0.28) return Math.pow(Math.sin((p / 0.28) * Math.PI / 2), 2);
  if (p > 0.72) return Math.pow(Math.cos(((p - 0.72) / 0.28) * Math.PI / 2), 2);
  return 1;
}

/** Haptics during a storm — one rumble when it starts, then a soft pulse on each strong gust (≥ 0.9 s apart). */
function rumble(kind) {
  try {
    if (document.hidden || reducedMotion()) return;
    const H = window.Capacitor?.Plugins?.Haptics;
    if (H && typeof H.impact === "function") {
      const seq = kind === "start" ? [["LIGHT", 0], ["LIGHT", 70], ["MEDIUM", 150], ["MEDIUM", 240], ["HEAVY", 340], ["MEDIUM", 460], ["LIGHT", 580]]
        : kind === "strong" ? [["MEDIUM", 0], ["LIGHT", 90]] : [["LIGHT", 0]];
      seq.forEach(([style, at]) => setTimeout(() => { try { H.impact({ style }); } catch { /* */ } }, at));
      return;
    }
    if (navigator.vibrate) navigator.vibrate(kind === "start" ? [30, 40, 45, 40, 70, 50, 40] : kind === "strong" ? [35, 60, 18] : [16]);
  } catch { /* no haptics */ }
}
export const _rumble = rumble; // tests

const shakeTargets = (root) => {
  const out = [];
  if (!root) return out;
  for (const el of root.children) {
    if (el.hasAttribute("data-wf-noshake") || el.tagName === "STYLE" || el.tagName === "CANVAS") continue;
    out.push(el);
  }
  root.querySelectorAll("[data-wf-grid] > button, [data-wf-grid] > div:not([aria-hidden])").forEach((el) => out.push(el));
  const nav = document.querySelector("[data-wf-nav]");
  if (nav) out.push(nav);
  return out;
};

/** The storm: drives the wind, darkens the screen, blows snow across it, makes things tremble and buzzes the phone.
 *  Mount once per Home (fixed overlay, never catches taps). rootRef = the Home page element. */
export function WinterStorm({ rootRef, vibrate = true }) {
  const cRef = useRef(null);
  useEffect(() => {
    if (reducedMotion()) return undefined;
    const c = cRef.current; if (!c) return undefined;
    const ctx = c.getContext("2d"); if (!ctx) return undefined;
    let W = 0, H = 0; const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => { W = window.innerWidth; H = window.innerHeight; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); window.addEventListener("resize", size);
    let raf = 0, t0 = performance.now(), next = 6000, g = null, dark = 0, lastBuzz = 0, lastMag = 0, shaken = [];
    const parts = [];
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden) return;
      const t = now / 1000;
      let vx = 0.2 * Math.sin(t * 0.5) + 0.1 * Math.sin(t * 1.7 + 1), vy = 0, target = 0;
      if (!g && now - t0 > next) {
        g = { s: now, dur: 6000 + Math.random() * 3000, peak: 2.4 + Math.random() * 1.8, dir: Math.random() < 0.5 ? 1 : -1, ang: (Math.random() - 0.5) * 0.9, seed: Math.random() * 100 };
        if (vibrate) rumble("start");
      }
      if (g) {
        const p = (now - g.s) / g.dur;
        if (p >= 1) { g = null; t0 = now; next = 25000 + Math.random() * 20000; }
        else {
          const env = stormEnvelope(p);
          const gust = 1 + 0.32 * Math.sin(now / 430 + g.seed) + 0.18 * Math.sin(now / 160 + g.seed * 2) + 0.12 * Math.sin(now / 77);
          const ang = g.ang + 0.55 * Math.sin(now / 1700 + g.seed), flip = Math.sin(now / 2600 + g.seed) > 0.82 ? -1 : 1;
          const mag = g.peak * env * gust;
          vx += g.dir * flip * Math.cos(ang) * mag;
          vy = Math.abs(Math.sin(ang)) * mag * 0.55 + Math.sin(now / 300) * 0.3 * env;
          target = Math.min(1, p / 0.14) * (p > 0.78 ? Math.max(0, (1 - p) / 0.22) : 1);
          // a pulse when a gust builds past a threshold (rising edge), never closer than 0.9 s
          const m = Math.abs(vx);
          if (vibrate && m > 2.2 && lastMag <= 2.2 && now - lastBuzz > 900) { lastBuzz = now; rumble(m > 3.4 ? "strong" : "soft"); }
          lastMag = m;
        }
      }
      dark += (target - dark) * (target > dark ? 0.025 : 0.012);
      WIND.v = vx; WIND.vy = vy; WIND.dark = dark; WIND.mag = Math.abs(vx);
      const v = vx, shake = Math.max(0, WIND.mag - 0.8);
      const root = rootRef?.current;
      if (root) {
        root.querySelectorAll("[data-wf-tree]").forEach((el, i) => {
          const ph = i * 1.3, sway = v * 2.4 + Math.sin(t * 1.4 + ph) * 0.6 + Math.sin(t * 7 + ph) * shake * 0.5;
          el.style.transform = `rotate(${sway.toFixed(2)}deg)`;
          el.querySelectorAll("[data-wf-tier]").forEach((gEl) => { const k = +gEl.getAttribute("data-wf-tier"); gEl.style.transform = `skewX(${(-(sway * (0.6 + k * 0.55)) + Math.sin(t * 3.2 + ph + k) * 0.35 * (1 + shake)).toFixed(2)}deg)`; });
        });
        root.querySelectorAll("[data-wf-wobble]").forEach((el, i) => { el.style.transform = `rotate(${(v * 0.9 + Math.sin(t * 6 + i) * shake * 0.8).toFixed(2)}deg)`; });
        // tremble — never while a sheet / popup is open (a moved parent would move it too)
        const popup = document.querySelector('[role="dialog"],[data-popup-open="true"]');
        if (shake > 0.01 && !popup) {
          shaken = shakeTargets(root);
          shaken.forEach((el, i) => {
            const s = i * 1.7, x = Math.sin(now / 55 + s) * shake * 0.55 + Math.sin(now / 23 + s * 3) * shake * 0.25 + v * 0.35, y = Math.cos(now / 70 + s) * shake * 0.35, r = Math.sin(now / 95 + s * 2) * shake * 0.1;
            el.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px) rotate(${r.toFixed(3)}deg)`;
          });
        } else if (shaken.length) { shaken.forEach((el) => { el.style.transform = ""; }); shaken = []; }
      }
      // overlay: darkening + blown snow
      ctx.clearRect(0, 0, W, H);
      const a = Math.abs(vx), dk = dark;
      if (dk > 0.005) {
        const gr = ctx.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, `rgba(6,12,30,${0.42 * dk})`); gr.addColorStop(0.45, `rgba(10,18,38,${0.28 * dk})`); gr.addColorStop(1, `rgba(14,22,40,${0.2 * dk})`);
        ctx.globalAlpha = 1; ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
        const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.7); vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, `rgba(4,8,20,${0.3 * dk})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      }
      const rate = a < 0.9 ? 0 : (a - 0.9) * 3.4 * (W / 390), dir = vx >= 0 ? 1 : -1;
      for (let k = 0; k < rate && parts.length < 600; k++) {
        const fromTop = Math.random() < Math.min(0.7, vy / (a + vy + 0.01) + 0.15), z = Math.random();
        parts.push({ x: fromTop ? Math.random() * (W + 200) - 100 : (dir > 0 ? -10 - Math.random() * 40 : W + 10 + Math.random() * 40), y: fromTop ? -10 - Math.random() * 30 : Math.random() * H, z, r: z > 0.9 ? 2.6 + Math.random() * 2.6 : 0.6 + z * 1.9, ph: Math.random() * 6.3, sp: 0.8 + Math.random() * 0.5 });
      }
      if (a > 2 && Math.random() < 0.3) parts.push({ x: dir > 0 ? -80 : W + 80, y: Math.random() * H, streak: 1, len: 30 + Math.random() * 70, z: Math.random(), r: 1, ph: 0, sp: 1 });
      for (let i = parts.length - 1; i >= 0; i--) {
        const q = parts[i]; q.ph += 0.04;
        const turb = Math.sin(q.y * 0.018 + t * 2.1 + q.ph) * (0.4 + a * 0.35), turbY = Math.cos(q.x * 0.015 + t * 1.7) * (0.3 + a * 0.25);
        const dx = (vx * (1.8 + q.z * 3.6) + turb) * q.sp, dy = (0.45 + q.z * 0.6 + vy * (1.4 + q.z * 2.4) + turbY) * q.sp;
        q.x += dx; q.y += dy;
        if (q.x < -140 || q.x > W + 140 || q.y > H + 20 || q.y < -60) { parts.splice(i, 1); continue; }
        if (q.streak) { const L = Math.hypot(dx, dy) || 1; ctx.globalAlpha = 0.2 * Math.min(1, a / 3); ctx.strokeStyle = "#fff"; ctx.lineWidth = 0.9 + q.z; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - (dx / L) * q.len, q.y - (dy / L) * q.len); ctx.stroke(); continue; }
        const sp = Math.hypot(dx, dy), stretch = 1 + Math.min(2.5, sp * 0.12), angle = Math.atan2(dy, dx);
        if (q.r > 2.5) { const gr = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, q.r * 1.6); gr.addColorStop(0, "rgba(255,255,255,.75)"); gr.addColorStop(1, "rgba(255,255,255,0)"); ctx.globalAlpha = 0.7; ctx.fillStyle = gr; ctx.beginPath(); ctx.ellipse(q.x, q.y, q.r * 1.6 * stretch, q.r * 1.6, angle, 0, 6.29); ctx.fill(); }
        else { ctx.globalAlpha = 0.4 + q.z * 0.55; ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.ellipse(q.x, q.y, q.r * stretch, q.r, angle, 0, 6.29); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf); window.removeEventListener("resize", size);
      shaken.forEach((el) => { el.style.transform = ""; });
      WIND.v = 0; WIND.vy = 0; WIND.dark = 0; WIND.mag = 0;
      try { navigator.vibrate?.(0); } catch { /* */ }
    };
  }, [rootRef, vibrate]);
  return <canvas ref={cRef} aria-hidden="true" data-testid="ww-storm" style={{ position: "fixed", inset: 0, width: "100vw", height: "100vh", pointerEvents: "none", zIndex: 45 }} />;
}

/** v510: Eva or a full-screen popup covers Home → the snow / fireworks loops skip their frames. */
const covered = () => { try { const d = document.documentElement; return d.classList.contains("yb-eva-open") || Boolean(document.querySelector("[role='dialog'][aria-modal='true']")); } catch { return false; } };
/** v513 (report #78 / #83: Home ~100% busy, scroll 14 fps, Eva 11–35 fps with Winter Wave on):
 *  - while the page is being scrolled the snow waits (the scroll gets the whole frame), resumes 180 ms after;
 *  - on phones the snow draws every 2nd frame (30 fps looks the same for slow flakes, half the work);
 *  - low-end phones (≤ 4 cores or ≤ 3 GB) get the still version (no moving canvases). */
let scrollingUntil = 0;
if (typeof window !== "undefined") {
  try { window.addEventListener("scroll", () => { scrollingUntil = performance.now() + 180; }, { capture: true, passive: true }); } catch { /* old browser */ }
  try { window.addEventListener("touchmove", () => { scrollingUntil = performance.now() + 180; }, { capture: true, passive: true }); } catch { /* old browser */ }
}
const touchPhone = () => { try { return window.matchMedia("(hover: none) and (pointer: coarse)").matches; } catch { return false; } };
/** Pure: is this a slow phone? */
export function lowEndDevice({ cores, memory, touch } = {}) {
  if (!touch) return false;
  return (cores > 0 && cores <= 4) || (memory > 0 && memory <= 3);
}
export const wwLowEnd = () => {
  try { return lowEndDevice({ cores: navigator.hardwareConcurrency || 0, memory: navigator.deviceMemory || 0, touch: touchPhone() }); } catch { return false; }
};
/** One check for every snow loop: skip this frame? */
function wwSkip(vis) {
  if (document.hidden || (vis && !vis.current) || covered()) return true;
  if (performance.now() < scrollingUntil) return true;
  if (!vis) return false;
  vis.n = (vis.n || 0) + 1; // per canvas, so 3 canvases each draw every 2nd frame
  return touchPhone() && vis.n % 2 === 1;
}
/** Shared helper: is this element on screen (pause canvases that aren't). */
function useOnScreen(ref) {
  const vis = useRef(true);
  useEffect(() => {
    const el = ref.current; if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const io = new IntersectionObserver(([e]) => { vis.current = e.isIntersecting; });
    io.observe(el); return () => io.disconnect();
  }, [ref]);
  return vis;
}

/** v524 (Ravi: "status bar aur neeche ka nav bar alag ho ja raha hai — unke upar bhi snow aaye, continuous lage"):
 *  light snow over the clock strip at the top and over the bottom tab bar, so the winter scene runs edge to edge.
 *  Two thin fixed layers (they never take a tap); the flakes have a soft blue edge so they still show on the white bar.
 *  Off on Reduce Motion / still mode and paused when the app is in the background. */
export function WinterEdgeSnow({ still = false }) {
  const topRef = useRef(null), botRef = useRef(null);
  useEffect(() => {
    if (still) return undefined;
    const layers = [topRef.current, botRef.current].filter(Boolean).map((c) => ({ c, ctx: c.getContext?.("2d"), W: 0, H: 0, f: [] }));
    if (!layers.length || layers.some((l) => !l.ctx)) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const size = () => {
      for (const l of layers) {
        l.W = l.c.offsetWidth || 390; l.H = l.c.offsetHeight || 60;
        l.c.width = l.W * dpr; l.c.height = l.H * dpr; l.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const n = Math.max(6, Math.round((l.W * l.H) / 2600));
        while (l.f.length < n) l.f.push({ x: Math.random() * l.W, y: Math.random() * l.H, r: 0.7 + Math.random() * 1.7, s: 0.12 + Math.random() * 0.3, p: Math.random() * 6.3, a: 0.45 + Math.random() * 0.5 });
        l.f.length = n;
      }
    };
    size(); window.addEventListener("resize", size);
    let raf = 0, n = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || performance.now() < scrollingUntil) return;
      if (touchPhone() && (n++ % 2)) return;
      for (const l of layers) {
        const { ctx, W, H } = l;
        ctx.clearRect(0, 0, W, H);
        for (const q of l.f) {
          q.p += 0.012; q.y += q.s; q.x += Math.sin(q.p) * 0.3 + WIND.v * 0.4;
          if (q.x > W + 4) q.x -= W + 8; if (q.x < -4) q.x += W + 8; if (q.y > H + 4) { q.y = -4; q.x = Math.random() * W; }
          ctx.globalAlpha = q.a;
          ctx.fillStyle = "rgba(120,160,220,.55)"; ctx.beginPath(); ctx.arc(q.x, q.y, q.r + 0.7, 0, 6.29); ctx.fill(); // soft edge (shows on white)
          ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 6.29); ctx.fill();
        }
      }
    };
    loop();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); };
  }, [still]);
  if (still) return null;
  const base = { position: "fixed", left: 0, width: "100vw", pointerEvents: "none" };
  return (
    <>
      <canvas ref={topRef} aria-hidden="true" data-testid="ww-edge-top" data-statusbar-ignore="" style={{ ...base, top: 0, height: "max(var(--yb-sat, env(safe-area-inset-top, 0px)), 24px)", zIndex: 60 }} />
      <canvas ref={botRef} aria-hidden="true" data-testid="ww-edge-bottom" data-statusbar-ignore="" style={{ ...base, bottom: 0, height: "calc(96px + env(safe-area-inset-bottom, 0px))", zIndex: 60 }} />
    </>
  );
}

/** Gentle snow falling in the header. */
function HeaderSnow() {
  const cRef = useRef(null), vis = useOnScreen(cRef);
  useEffect(() => {
    const c = cRef.current, ctx = c?.getContext?.("2d"); if (!ctx) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1); let W = 390, H = 420;
    const size = () => { const p = c.parentElement; W = p.offsetWidth || 390; H = p.offsetHeight || 420; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(size) : null; ro?.observe(c.parentElement);
    const f = Array.from({ length: 60 }, () => ({ x: Math.random() * W, y: Math.random() * H, r: 0.6 + Math.random() * 2, s: 0.15 + Math.random() * 0.35, p: Math.random() * 6.3, a: 0.35 + Math.random() * 0.6 }));
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (wwSkip(vis)) return;
      ctx.clearRect(0, 0, W, H); ctx.fillStyle = "#fff";
      for (const q of f) {
        const wv = WIND.v; q.p += 0.01;
        q.y += q.s * (1 + Math.abs(wv) * 0.15) + WIND.vy * (0.6 + q.r * 0.3); q.x += Math.sin(q.p) * 0.3 + wv * (0.5 + q.r * 0.45);
        if (q.x > W + 5) q.x -= W + 10; if (q.x < -5) q.x += W + 10; if (q.y > H + 5) { q.y = -5; q.x = Math.random() * W; }
        ctx.globalAlpha = q.a; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 6.29); ctx.fill();
      }
    };
    loop();
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [vis]);
  return <canvas ref={cRef} aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", pointerEvents: "none" }} />;
}

/** New Year: rockets rise and burst behind the header every 1–3 s. */
function Fireworks() {
  const cRef = useRef(null), vis = useOnScreen(cRef);
  useEffect(() => {
    const c = cRef.current, ctx = c?.getContext?.("2d"); if (!ctx) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1); let W = 390; const H = 330;
    const size = () => { W = c.parentElement.offsetWidth || 390; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
    size(); window.addEventListener("resize", size);
    const R = [], P = []; let next = 600, last = performance.now(), raf = 0;
    const PAL = [["#FFD666", "#FFF1B8"], ["#FF6FAE", "#FFC2DC"], ["#7DD3FC", "#E0F7FF"], ["#C4B5FD", "#EDE9FE"], ["#FFB86B", "#FFE3C2"], ["#86EFAC", "#DCFCE7"]];
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(40, now - last); last = now;
      if (wwSkip(vis)) return;
      ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "rgba(0,0,0,.22)"; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = "lighter";
      next -= dt;
      if (next <= 0) { next = 900 + Math.random() * 2200; const n = Math.random() < 0.25 ? 2 : 1; for (let k = 0; k < n; k++) R.push({ x: 30 + Math.random() * (W - 60), y: H + 5, vx: (Math.random() - 0.5) * 0.8, vy: -(4.2 + Math.random() * 1.6), ty: 40 + Math.random() * 110, col: PAL[Math.floor(Math.random() * PAL.length)], type: Math.random() }); }
      const wind = WIND.v;
      for (let i = R.length - 1; i >= 0; i--) {
        const q = R[i]; q.x += q.vx + wind * 0.3; q.y += q.vy; q.vy += 0.045;
        ctx.globalAlpha = 0.9; ctx.fillStyle = "#FFE9B0"; ctx.beginPath(); ctx.arc(q.x, q.y, 1.4, 0, 6.29); ctx.fill();
        if (Math.random() < 0.6) P.push({ x: q.x, y: q.y + 2, vx: (Math.random() - 0.5) * 0.3, vy: 0.3, life: 0.5, decay: 0.03, c: "#FFCF7A", r: 0.8, g: 0.01 });
        if (q.y <= q.ty || q.vy >= -0.6) {
          R.splice(i, 1); const [c1, c2] = q.col, N = 46 + Math.floor(Math.random() * 30), sp = 1.8 + Math.random() * 1.4;
          ctx.globalAlpha = 0.5; const fl = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, 34); fl.addColorStop(0, c2); fl.addColorStop(1, "rgba(0,0,0,0)"); ctx.fillStyle = fl; ctx.beginPath(); ctx.arc(q.x, q.y, 34, 0, 6.29); ctx.fill();
          for (let j = 0; j < N; j++) { const a = (j / N) * 6.283 + Math.random() * 0.1, s = sp * (q.type < 0.3 ? 1 : 0.55 + Math.random() * 0.5); P.push({ x: q.x, y: q.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: 0.012 + Math.random() * 0.01, c: Math.random() < 0.3 ? c2 : c1, r: 1.1 + Math.random() * 0.7, g: 0.035, tw: q.type > 0.7 }); }
        }
      }
      for (let i = P.length - 1; i >= 0; i--) {
        const q = P[i]; q.vx *= 0.975; q.vy = q.vy * 0.975 + q.g; q.x += q.vx + wind * 0.15; q.y += q.vy; q.life -= q.decay;
        if (q.life <= 0) { P.splice(i, 1); continue; }
        ctx.globalAlpha = Math.max(0, q.tw ? q.life * (Math.random() < 0.5 ? 1 : 0.2) : q.life); ctx.fillStyle = q.c; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (0.6 + q.life * 0.5), 0, 6.29); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over"; ctx.globalAlpha = 1;
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", size); };
  }, [vis]);
  return <canvas ref={cRef} aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, width: "100%", height: 330, pointerEvents: "none" }} />;
}

/** Light rays + falling snow (+ fireworks on New Year) behind the header content. */
export function WinterHeaderDecor({ skin }) {
  const still = skin?.still || wwLowEnd(); // v513: slow phones get the still snow
  return (
    <div aria-hidden="true" className="pointer-events-none" data-testid="ww-header-decor" style={{ position: "absolute", inset: 0 }}>
      <span style={{ position: "absolute", left: "50%", top: -140, width: 520, height: 420, marginLeft: -260, pointerEvents: "none", background: "conic-gradient(from 160deg at 50% 0%,rgba(220,240,255,0) 0deg,rgba(220,240,255,.24) 8deg,rgba(220,240,255,0) 16deg,rgba(220,240,255,0) 30deg,rgba(220,240,255,.18) 38deg,rgba(220,240,255,0) 46deg)" }} />
      {!still && skin?.phase === "New Year" && <Fireworks />}
      {!still ? <HeaderSnow /> : <StillFlakes />}
    </div>
  );
}
function StillFlakes() {
  const dots = [[30, 60], [90, 120], [160, 40], [240, 100], [320, 70], [370, 150], [60, 190], [200, 170], [290, 210]];
  return <div style={{ position: "absolute", inset: 0 }}>{dots.map(([x, y], i) => <span key={i} style={{ position: "absolute", left: `${(x / 400) * 100}%`, top: y, width: 3, height: 3, borderRadius: 2, background: "#fff", opacity: 0.7 }} />)}</div>;
}

/** Fonts for the title — Cinzel 900 (frosted "WINTER WAVE") + Mountains of Christmas ("2027"). Loaded only with the skin. */
function useWinterFonts() {
  useEffect(() => {
    try {
      if (document.getElementById("ybx-winter-fonts")) return;
      const l = document.createElement("link"); l.id = "ybx-winter-fonts"; l.rel = "stylesheet";
      l.href = "https://fonts.googleapis.com/css2?family=Cinzel:wght@900&family=Mountains+of+Christmas:wght@700&display=swap";
      document.head.appendChild(l);
    } catch { /* no document */ }
  }, []);
}

/** "WINTER WAVE" in frozen lettering + the line under it. */
export function WinterTitle({ line = WW_CREATOR_LINE, skin }) {
  useWinterFonts();
  const id = "ybxFrost";
  const font = "900 clamp(28px, 10vw, 39px)/1.05 Cinzel, 'Times New Roman', serif"; // v515 (#58 / #59): fits 320–360px phones (was cut both sides)
  return (
    <div style={{ position: "relative", padding: "16px 16px 0", textAlign: "center" }} data-testid="winter-wave-title">
      <div style={{ position: "relative", display: "inline-block", padding: "2px 4px" }}>
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
          <filter id={id} x="-6%" y="-25%" width="112%" height="150%">
            <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" seed="5" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="d" />
            <feTurbulence type="fractalNoise" baseFrequency="0.18" numOctaves="3" seed="11" result="m" />
            <feColorMatrix in="m" type="matrix" values="0 0 0 0 .55  0 0 0 0 .75  0 0 0 0 .92  0 0 0 -2.2 1.25" result="mb" />
            <feComposite in="mb" in2="d" operator="in" result="mott" />
            <feTurbulence type="fractalNoise" baseFrequency="2.4" numOctaves="1" seed="2" result="g" />
            <feColorMatrix in="g" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.6 1.15" result="w" />
            <feComposite in="w" in2="d" operator="in" result="spark" />
            <feMorphology in="d" operator="erode" radius="1.2" result="er" />
            <feComposite in="d" in2="er" operator="out" result="rim" />
            <feColorMatrix in="rim" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0" result="rimW" />
            <feMerge><feMergeNode in="d" /><feMergeNode in="mott" /><feMergeNode in="spark" /><feMergeNode in="rimW" /></feMerge>
          </filter>
        </svg>
        <span style={{ display: "block", font, letterSpacing: "1.5px", whiteSpace: "nowrap", color: "transparent", textShadow: "0 0 14px rgba(200,235,255,.6), 0 4px 10px rgba(0,20,60,.55)" }}>WINTER WAVE</span>
        <span style={{ position: "absolute", left: 4, top: 2, display: "block", font, letterSpacing: "1.5px", whiteSpace: "nowrap", color: "#DCEFFC", WebkitTextStroke: "1.2px #F4FBFF", filter: `url(#${id}) drop-shadow(0 1.5px 0 rgba(90,140,190,.85)) drop-shadow(0 0 3px rgba(255,255,255,.55))` }}>WINTER WAVE</span>
      </div>
      <div style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
        <span style={{ height: 1.5, width: 28, background: skin?.pal?.accent || "#BFE9FF", opacity: 0.8 }} />
        <span style={{ font: "800 10px 'DM Sans', sans-serif", letterSpacing: "1.8px", color: "#fff", whiteSpace: "nowrap" }}>{line}</span>
        <span style={{ height: 1.5, width: 28, background: skin?.pal?.accent || "#BFE9FF", opacity: 0.8 }} />
      </div>
    </div>
  );
}

/** Admin banner → ice frame. */
export const winterBannerFrame = (skin) => ({ border: `2px solid ${skin?.pal?.frame || "#DFF3FF"}`, borderRadius: 22, boxShadow: "0 10px 24px rgba(0,10,40,.35)" });

/** Quick-action tiles → frosted tiles (each tile keeps its own button, link and badge). */
export function winterTilesCss(skin) {
  const p = skin?.pal || WW_PAL.Winter;
  return `
.ybx-dw-qb{margin:0!important;border-radius:0!important;border:0!important;box-shadow:none!important;background:${p.tiles}!important;padding:14px 12px 4px!important;gap:8px!important;z-index:auto!important;position:relative!important}
.ybx-dw-qb>button{position:relative;background:${p.face}!important;border:1.5px solid ${p.border}!important;border-radius:20px!important;box-shadow:0 6px 0 ${p.tsh}!important;padding:10px 2px 9px!important;min-width:0}
.ybx-dw-qb>button>div:first-child{background:#fff!important;width:40px!important;height:40px!important;border-radius:14px!important;box-shadow:0 3px 8px rgba(20,48,94,.15)}
.ybx-dw-qb>button>span{color:${p.ink}!important;font-weight:700!important;max-width:100%;overflow:hidden;text-overflow:ellipsis}
`;
}

/** Snow that piles on the tiles (follows the rounded corners, spreads, slides off the edges, heavy clumps break off)
 *  and settles on the arch ground below. Put it as the FIRST child of the tiles row (data-wf-grid). */
export function WinterTilePile({ k = "home", still: stillProp }) {
  const still = stillProp || wwLowEnd(); // v513: slow phones get the still snow
  const cRef = useRef(null), vis = useOnScreen(cRef);
  useEffect(() => {
    if (still) return undefined;
    const c = cRef.current, ctx = c?.getContext?.("2d"); if (!ctx) return undefined;
    const TOP = 150, dpr = Math.min(2, window.devicePixelRatio || 1);
    const S = { W: 0, H: 0, gb: 0, gh: null, tiles: null };
    const ST = (window.__wfPiles = window.__wfPiles || {}); // snow stays when Home is opened again
    const gy = (x) => { const u = (x - S.W / 2) / (S.W / 2); return S.gb + 72 - 41 * Math.sqrt(Math.max(0, 1 - u * u)); };
    const measure = () => {
      const g = c.parentElement; if (!g) return;
      S.W = g.offsetWidth; S.gb = g.offsetHeight + TOP; S.H = S.gb + 80;
      c.width = S.W * dpr; c.height = S.H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const st = ST[k] || {}, gn = Math.ceil(S.W / 2);
      if (!S.gh || S.gh.length !== gn) S.gh = st.gh && st.gh.length === gn ? st.gh : new Array(gn).fill(0);
      const tiles = [...g.children].filter((el) => el !== c && el.offsetHeight > 50);
      S.tiles = tiles.map((el, i) => {
        const old = S.tiles && S.tiles[i]; const l = el.offsetLeft + 0.5, w = el.offsetWidth - 1, n = Math.max(1, Math.floor(w / 2)), rad = 20;
        const b = Array.from({ length: n }, (_, j) => { const dx = Math.min(j * 2 + 1, w - (j * 2 + 1)); return dx < rad ? rad - Math.sqrt(rad * rad - (rad - dx) * (rad - dx)) : 0; });
        const sv = st.t && st.t[i];
        return { l, w, b, top: el.offsetTop + TOP + 1, n, h: old && old.n === n ? old.h : sv && sv.length === n ? sv : new Array(n).fill(0) };
      });
      ST[k] = { gh: S.gh, t: S.tiles.map((t) => t.h) };
    };
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null; ro?.observe(c.parentElement);
    const fl = [], clumps = [];
    const land = (x, y, r) => { if (x < 0 || x >= S.W) return false; const i = Math.min(S.gh.length - 1, Math.floor(x / 2)); if (y < gy(x) - S.gh[i]) return false; if (S.gh[i] < 16) S.gh[i] += 0.9 * (r / 1.7); return true; };
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      if (!S.tiles || wwSkip(vis)) return;
      const W = S.W, H = S.H, WV = WIND.v; ctx.clearRect(0, 0, W, H);
      const M = Math.max(0, Math.abs(WV) - 0.7), dir = WV > 0 ? 1 : -1;
      if (M > 0) {
        const drift = (arr, x0, yAt) => {
          const n = arr.length, kk = Math.min(0.035, M * 0.01);
          if (dir > 0) { for (let i = n - 2; i >= 0; i--) { const m = arr[i] * kk; arr[i] -= m; arr[i + 1] += m; } }
          else { for (let i = 1; i < n; i++) { const m = arr[i] * kk; arr[i] -= m; arr[i - 1] += m; } }
          for (let s = 0; s < 2; s++) { const i = Math.floor(Math.random() * n); if (arr[i] > 1 && Math.random() < M * 0.2) { const lift = Math.min(arr[i] * 0.06, 0.5); arr[i] -= lift; clumps.push({ x: x0 + i * 2, y: yAt(i) - arr[i] - 1, vx: WV * (0.5 + Math.random() * 0.6), vy: -0.4 - Math.random() * 0.5, r: 0.5 + Math.random() * 0.7, life: 0.9 }); } }
        };
        for (const t of S.tiles) drift(t.h, t.l, (i) => t.top + t.b[i]);
        drift(S.gh, 0, (i) => gy(i * 2 + 1));
      }
      if (fl.length < 45) for (let s = 0.3 + M * 0.6; s > 0; s--) if (Math.random() < Math.min(1, s)) fl.push({ x: Math.random() * W, y: 128 + Math.random() * 6, r: 0.8 + Math.random() * 1.8, s: 0.22 + Math.random() * 0.38, p: Math.random() * 6.3 });
      ctx.fillStyle = "#fff";
      for (let i = fl.length - 1; i >= 0; i--) {
        const q = fl[i]; q.p += 0.015; q.y += q.s + WIND.vy * (0.5 + q.r * 0.3); q.x += Math.sin(q.p) * 0.25 + WV * (0.5 + q.r * 0.45);
        if (q.x > W + 4) q.x -= W + 8; if (q.x < -4) q.x += W + 8;
        let gone = q.y > H;
        for (const t of S.tiles) {
          if (q.x < t.l || q.x >= t.l + t.w) continue;
          const ci = Math.min(t.n - 1, Math.floor((q.x - t.l) / 2));
          if (q.y >= t.top + t.b[ci] - t.h[ci]) { const add = 0.9 * (q.r / 1.7); for (let kk = -2; kk <= 2; kk++) { const j = ci + kk; if (j >= 0 && j < t.n) t.h[j] += add * [0.12, 0.2, 0.36, 0.2, 0.12][kk + 2]; } gone = true; }
          break;
        }
        if (!gone && land(q.x, q.y, q.r)) gone = true;
        if (gone) { fl.splice(i, 1); continue; }
        ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 6.29); ctx.fill();
      }
      for (const t of S.tiles) {
        const h = t.h, n = t.n;
        for (let i = 0; i < n - 1; i++) { const d = h[i] - h[i + 1]; if (Math.abs(d) > 1.6) { const m = (Math.abs(d) - 1.6) * 0.3 * Math.sign(d); h[i] -= m; h[i + 1] += m; } }
        for (let i = 0; i < n; i++) {
          const e = Math.min(i, n - 1 - i) * 2, lim = Math.min(16, 1.5 + e * 0.55);
          if (h[i] > lim) {
            const m = h[i] - lim; h[i] = lim;
            if (e < 6) { if (Math.random() < m * 1.5) clumps.push({ x: i < n / 2 ? t.l - 1 : t.l + t.w + 1, y: t.top + t.b[i] - 1, vx: (i < n / 2 ? -1 : 1) * (0.2 + Math.random() * 0.4), vy: 0, r: 1 + Math.random() * 1.1, life: 1 }); }
            else if (i > 0 && i < n - 1) { h[i - 1] += m / 2; h[i + 1] += m / 2; }
          }
        }
        let mx = 0, at = 0; for (let i = 0; i < n; i++) if (h[i] > mx) { mx = h[i]; at = i; }
        if (mx > 13 && Math.random() < 0.02) {
          const side = at < n / 2 ? 0 : 1, from = side ? Math.floor(n * 0.5) : 0, to = side ? n : Math.ceil(n * 0.5); let mass = 0;
          for (let i = from; i < to; i++) { const keep = h[i] * 0.3; mass += h[i] - keep; h[i] = keep; }
          const ex = side ? t.l + t.w : t.l;
          for (let kk = 0; kk < Math.min(30, mass / 2.5); kk++) clumps.push({ x: ex + (side ? -1 : 1) * Math.random() * 14, y: t.top - 4 - Math.random() * 10, vx: (side ? 1 : -1) * (0.5 + Math.random() * 1.1), vy: -0.4 - Math.random() * 0.6, r: 1.4 + Math.random() * 2.4, life: 1 });
        }
        const y = (i) => t.top + t.b[i] - h[i], X = (i) => t.l + i * 2 + 1;
        ctx.beginPath(); ctx.moveTo(X(0), t.top + t.b[0] + 1.5); ctx.lineTo(X(0), y(0));
        for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(X(i), y(i), (X(i) + X(i + 1)) / 2, (y(i) + y(i + 1)) / 2);
        ctx.lineTo(X(n - 1), y(n - 1)); for (let i = n - 1; i >= 0; i--) ctx.lineTo(X(i), t.top + t.b[i] + 1.5); ctx.closePath();
        ctx.save(); ctx.shadowColor = "rgba(20,50,100,.28)"; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1.5;
        const gr = ctx.createLinearGradient(0, t.top - mx - 1, 0, t.top + 20); gr.addColorStop(0, "#FFFFFF"); gr.addColorStop(0.7, "#F5FAFF"); gr.addColorStop(1, "#DCEAF7");
        ctx.fillStyle = gr; ctx.globalAlpha = 1; ctx.fill(); ctx.restore();
      }
      for (let i = clumps.length - 1; i >= 0; i--) {
        const q = clumps[i]; q.vy += 0.09; q.vx = q.vx * 0.985 + WV * 0.02; q.x += q.vx; q.y += q.vy; q.life -= 0.003;
        let st2 = false;
        if (q.vy > 0) for (const t of S.tiles) { if (q.x < t.l || q.x >= t.l + t.w) continue; const ci = Math.min(t.n - 1, Math.floor((q.x - t.l) / 2)); if (q.y >= t.top + t.b[ci] - t.h[ci] && q.y < t.top + t.b[ci] + 4) { t.h[ci] += 0.5 * q.r; st2 = true; } break; }
        if (st2 || q.y > H || q.life <= 0 || land(q.x, q.y, q.r * 1.6)) { clumps.splice(i, 1); continue; }
        ctx.globalAlpha = Math.min(1, q.life * 2); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 6.29); ctx.fill();
      }
      const gh = S.gh, gn = gh.length;
      for (let i = 0; i < gn - 1; i++) { const d = gh[i] - gh[i + 1]; if (Math.abs(d) > 1) { const m = d * 0.2; gh[i] -= m; gh[i + 1] += m; } }
      ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(0, gy(0) + 2);
      for (let i = 0; i < gn; i++) ctx.lineTo(i * 2 + 1, gy(i * 2 + 1) - gh[i]);
      ctx.lineTo(W, gy(W) + 2); for (let i = gn - 1; i >= 0; i--) ctx.lineTo(i * 2 + 1, gy(i * 2 + 1) + 2); ctx.closePath();
      ctx.fillStyle = "#D4E2F1"; ctx.save(); ctx.translate(0, -1.2); ctx.fill(); ctx.restore(); ctx.fillStyle = "#FFFFFF"; ctx.fill();
    };
    loop();
    return () => { cancelAnimationFrame(raf); ro?.disconnect(); };
  }, [k, still, vis]);
  if (still) return null;
  return <canvas ref={cRef} aria-hidden="true" data-testid="ww-pile" style={{ position: "absolute", left: 0, top: -150, width: "100%", height: "calc(100% + 230px)", pointerEvents: "none", zIndex: 6 }} />;
}

const TIERS = [
  ["M25.0 28.0 L29.0 32.9 L33.1 35.5 L35.3 42.6 L39.3 45.2 L43.3 52.3 L45.6 54.9 L49.6 62.0 L49.0 62.0 L41.0 59.5 L33.0 62.0 L25.0 59.5 L17.0 62.0 L9.0 59.5 L1.0 62.0 L0.4 62.0 L4.4 54.9 L6.7 52.3 L10.7 45.2 L14.7 42.6 L16.9 35.5 L21.0 32.9Z", "M25 28 L49 62 L25 60Z", "M25 28 L9.64 52 L20.2 50Z", "M3 60.5 Q13 57.5 25 59 Q37 57 47 60.5 Q34.6 59.5 25 60.8 Q15.4 59.5 3 60.5Z", "M16.36 40 Q25 25 34.6 40.8 Q39.4 48 30.76 44.8 Q25 48 18.28 45.6 Q10.6 46.4 16.36 40Z"],
  ["M25.0 18.0 L28.9 22.3 L31.0 24.4 L33.1 30.9 L37.1 32.9 L39.2 39.4 L41.3 41.5 L45.2 48.0 L44.0 48.0 L37.7 45.5 L31.3 48.0 L25.0 45.5 L18.7 48.0 L12.3 45.5 L6.0 48.0 L4.8 48.0 L8.7 41.5 L10.8 39.4 L12.9 32.9 L16.9 30.9 L19.0 24.4 L21.1 22.3Z", "M25 18 L44 48 L25 46Z", "M25 18 L12.84 39 L21.2 37.2Z", "M8 46.5 Q15.5 43.5 25 45 Q34.5 43 42 46.5 Q32.6 45.5 25 46.8 Q17.4 45.5 8 46.5Z", "M18.16 28.8 Q25 15 32.6 29.52 Q36.4 36 29.56 33.12 Q25 36 19.68 33.84 Q13.6 34.56 18.16 28.8Z"],
  ["M25.0 10.0 L27.0 13.4 L29.0 14.7 L31.0 20.3 L33.0 21.5 L35.0 27.1 L37.0 28.4 L39.0 34.0 L39.0 34.0 L34.3 31.5 L29.7 34.0 L25.0 31.5 L20.3 34.0 L15.7 31.5 L11.0 34.0 L11.0 34.0 L13.0 28.4 L15.0 27.1 L17.0 21.5 L19.0 20.3 L21.0 14.7 L23.0 13.4Z", "M25 10 L39 34 L25 32Z", "M25 10 L16.04 26.5 L22.2 25Z", "M13 32.5 Q18 29.5 25 31 Q32 29 37 32.5 Q30.6 31.5 25 32.8 Q19.4 31.5 13 32.5Z", "M19.96 19 Q25 7 30.6 19.6 Q33.4 25 28.36 22.6 Q25 25 21.08 23.2 Q16.6 23.8 19.96 19Z"],
  ["M25.0 4.0 L26.7 6.0 L28.5 5.8 L28.4 10.0 L30.2 9.8 L31.9 14.0 L31.9 13.8 L33.6 18.0 L33.0 18.0 L30.3 15.5 L27.7 18.0 L25.0 15.5 L22.3 18.0 L19.7 15.5 L17.0 18.0 L16.4 18.0 L18.1 13.8 L18.1 14.0 L19.8 9.8 L21.6 10.0 L21.5 5.8 L23.3 6.0Z", "M25 4 L33 18 L25 16Z", "M25 4 L19.88 13 L23.4 12Z", "M19 16.5 Q21 13.5 25 15 Q29 13 31 16.5 Q28.2 15.5 25 16.8 Q21.8 15.5 19 16.5Z", "M22.12 10 Q25 1 28.2 10.4 Q29.8 14 26.92 12.4 Q25 14 22.76 12.8 Q20.2 13.2 22.12 10Z"],
];
function Pine() {
  return (
    <div data-wf-tree="1" style={{ transformOrigin: "50% 100%", willChange: "transform" }}>
      <svg width="40" height="58" viewBox="0 0 50 72" style={{ display: "block", overflow: "visible" }}>
        <ellipse cx="25" cy="70" rx="14" ry="2.6" fill="#C5D7EA" opacity=".8" />
        <rect x="22" y="58" width="6" height="12" rx="1" fill="#5A3519" /><rect x="22" y="58" width="2.5" height="12" fill="#734524" />
        {TIERS.map(([body, shade, lite, rim, cap], k) => (
          <g key={k} data-wf-tier={k} style={{ transformBox: "fill-box", transformOrigin: "50% 100%" }}>
            <path d={body} fill="#1D4A37" /><path d={shade} fill="#153728" opacity=".75" /><path d={lite} fill="#2F6B50" opacity=".7" />
            <path d={rim} fill="#F4F9FF" /><path d={cap} fill="#FFFFFF" />
          </g>
        ))}
      </svg>
    </div>
  );
}
function Snowman() {
  return (
    <svg width="54" height="70" viewBox="0 0 54 70" data-wf-wobble="1" style={{ display: "block", transformOrigin: "50% 100%" }} data-testid="ww-snowman">
      <circle cx="27" cy="50" r="18" fill="#FFFFFF" stroke="#BFD7EE" strokeWidth="1.5" /><circle cx="27" cy="24" r="12" fill="#FFFFFF" stroke="#BFD7EE" strokeWidth="1.5" />
      <rect x="17" y="6" width="20" height="10" rx="2" fill="#14305E" /><rect x="13" y="15" width="28" height="3" rx="1.5" fill="#14305E" />
      <path d="M16 33 Q27 38 38 33 L38 36 Q27 41 16 36Z" fill="#E11D48" /><path d="M34 33 l3 10 l-4 0Z" fill="#E11D48" />
      <circle cx="23" cy="22" r="1.6" fill="#14305E" /><circle cx="31" cy="22" r="1.6" fill="#14305E" /><path d="M27 25 l9 2 l-9 1.5Z" fill="#F97316" />
      <circle cx="27" cy="46" r="1.6" fill="#14305E" /><circle cx="27" cy="53" r="1.6" fill="#14305E" />
    </svg>
  );
}
function XmasTree() {
  return (
    <svg width="54" height="70" viewBox="0 0 54 70" data-wf-wobble="1" style={{ display: "block", transformOrigin: "50% 100%" }} data-testid="ww-xmas-tree">
      <path d="M27 8 L44 32 H36 L48 50 H38 L50 64 H4 L16 50 H6 L18 32 H10Z" fill="#1F7A4C" />
      <path d="M27 1 l2.4 5 5.4.6-4 3.7 1.1 5.3-4.9-2.7-4.9 2.7 1.1-5.3-4-3.7 5.4-.6Z" fill="#FFD666" />
      <circle cx="22" cy="30" r="2.6" fill="#E11D48" /><circle cx="33" cy="42" r="2.6" fill="#FFD666" /><circle cx="19" cy="52" r="2.6" fill="#60A5FA" /><circle cx="36" cy="58" r="2.6" fill="#E11D48" />
      <rect x="23" y="64" width="8" height="6" fill="#6B3E1F" />
    </svg>
  );
}
/** New Year badge — the year that is starting (2027 for this season). */
export function newYearLabel(d = new Date()) { return String(d.getMonth() >= 6 ? d.getFullYear() + 1 : d.getFullYear()); } // Dec → next year, Jan → this year

/** The arch at the end of the themed header: pine · snowman (Christmas tree / "2027") · pine, into the page colour. */
export function WinterArch({ skin }) {
  const p = skin?.pal || WW_PAL.Winter, ph = skin?.phase || "Winter";
  return (
    <div aria-hidden="true" data-wf-noshake="1" data-testid="ww-arch" style={{ position: "relative", height: 72, flexShrink: 0, background: p.arch }}>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: -1, height: 41, background: p.page, borderRadius: "50% 50% 0 0 / 100% 100% 0 0" }} />
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 4, zIndex: 8, display: "flex", justifyContent: "center", alignItems: "flex-end", gap: 30 }}>
        <Pine />
        {ph === "Christmas" ? <XmasTree /> : ph === "New Year"
          ? <div data-testid="ww-ny-badge" style={{ height: 44, padding: "0 14px", marginBottom: 8, borderRadius: 22, background: "linear-gradient(180deg,#FFE58A,#E0A93A)", boxShadow: "0 4px 0 #8A5A12", display: "flex", alignItems: "center", font: "700 24px 'Mountains of Christmas', Georgia, serif", color: "#3A2604" }}>{newYearLabel()}</div>
          : <Snowman />}
        <Pine />
      </div>
    </div>
  );
}
