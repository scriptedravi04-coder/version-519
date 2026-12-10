// Session 58 (Ravi: "han kro") — where a signup came from (Instagram, Google, Meta ads, …).
// The browser remembers the first link a visitor arrived on (src/lib/signupSource.js). Right after any
// sign-in (email, Google or Apple) it sends that once to POST /auth/signup-source; the server saves it
// only for a NEW account (made in the last 2 days) that has no source yet — so it is written once and an
// old account can never be relabelled. Nothing in sign-up / login depends on this; a failure is ignored.
import express from "express";
import { logIgnored } from "./logIgnored";
import crypto from "crypto";
import { ephemeralGet, ephemeralSet, ephemeralList } from "./ephemeralStore"; // v418 · v523 tracking links
import { sendRegistration } from "./metaCapi"; // v418: server copy of CompleteRegistration

// v418 (Ravi: "92 signups me utm khaali tha"): people tap an ad inside Instagram / Facebook, but finish signing up in
// another browser (Google blocks sign-in inside those apps; e-mail codes get opened later in Chrome). That browser has no
// UTM, so the account said "direct". The ad's tags are now also kept on the server against the e-mail (typed on the
// sign-up screen, or learnt from Google / Apple sign-in) for 3 days and used when the browser sends none.
const PRE_TTL = 3 * 24 * 60 * 60 * 1000;
const preKey = (email: string) => `presrc:${crypto.createHash("sha256").update(String(email || "").trim().toLowerCase()).digest("hex").slice(0, 40)}`;
export const hasTags = (b: any) => Boolean(b && (b.utm_source || b.gclid || b.fbclid));
const tagsOnly = (b: any) => ({
  utm_source: String(b?.utm_source || "").slice(0, 120), utm_medium: String(b?.utm_medium || "").slice(0, 120),
  utm_campaign: String(b?.utm_campaign || "").slice(0, 120), gclid: b?.gclid ? 1 : 0, fbclid: b?.fbclid ? 1 : 0,
  utm_content: String(b?.utm_content || "").slice(0, 120), utm_term: String(b?.utm_term || "").slice(0, 120), // v502
});
/** Remember an ad visit's tags for this e-mail (only when there are tags). Never throws. */
export async function rememberPreSource(email: any, body: any): Promise<boolean> {
  try {
    const e = String(email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || !hasTags(body)) return false;
    await ephemeralSet(preKey(e), tagsOnly(body), PRE_TTL);
    return true;
  } catch (err: any) { logIgnored("signupSource:pre-save", err); return false; }
}
export async function preSourceFor(email: any): Promise<any> {
  try { const e = String(email || "").trim().toLowerCase(); return e ? await ephemeralGet(preKey(e)) : null; }
  catch (err: any) { logIgnored("signupSource:pre-read", err); return null; }
}

const clip = (v: any, n = 80) => {
  const s = String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9 ._\-/:]/g, "").slice(0, n);
  return s || null;
};

const PAID = new Set(["cpc", "ppc", "paid", "paid_social", "paidsocial", "ads", "ad", "display", "sponsored"]);

/** Pure: one channel name from what the browser saw. */
export function channelFrom(input: { utm_source?: any; utm_medium?: any; referrer?: any; gclid?: any; fbclid?: any; app?: any }): string {
  const src = clip(input?.utm_source) || "";
  const med = clip(input?.utm_medium) || "";
  const ref = String(input?.referrer || "").toLowerCase();
  const paid = PAID.has(med) || !!input?.gclid;
  let host = "";
  if (ref.startsWith("android-app://")) return "android_app";
  try { host = ref ? new URL(ref).hostname.replace(/^www\.|^m\.|^l\./, "") : ""; } catch { host = ""; }
  const key = src || host;
  const pick = (k: string) => {
    if (/instagram|^ig$/.test(k)) return paid ? "meta_ads" : "instagram";
    if (/facebook|^fb$|^meta$/.test(k)) return paid ? "meta_ads" : "facebook";
    if (/google/.test(k)) return paid ? "google_ads" : "google";
    if (/youtube|youtu\.be/.test(k)) return "youtube";
    if (/linkedin|lnkd\.in/.test(k)) return "linkedin";
    if (/whatsapp|wa\.me/.test(k)) return "whatsapp";
    if (/twitter|^x$|t\.co|x\.com/.test(k)) return "x";
    if (/bing|yahoo|duckduckgo/.test(k)) return "other_search";
    return "";
  };
  const named = pick(key);
  if (named) return named;
  if (!key && input?.gclid) return "google_ads";
  if (!key && input?.fbclid) return "facebook";
  if (src) return paid ? `${src}_ads`.slice(0, 40) : src.slice(0, 40);
  if (host && !/ybex/.test(host)) return "other_website";
  if (input?.app) return "app";
  return "direct";
}

/** Pure: what to write on the user row. */
export function sourceRow(body: any) {
  const b = body && typeof body === "object" ? body : {};
  return {
    signup_source: channelFrom(b),
    utm_source: clip(b.utm_source),
    utm_medium: clip(b.utm_medium),
    utm_campaign: clip(b.utm_campaign, 120),
  };
}

export const NEW_ACCOUNT_MS = 2 * 24 * 60 * 60 * 1000;

export function setupSignupSourceRoutes(router: express.Router, { supabase, privilegedSupabase, parseAuthUser }: any) {
  // v418: the website's "Get it on Google Play" button shows only once the Play listing is public (server setting).
  router.get("/public/app-links", (_req: any, res: any) => {
    res.set("Cache-Control", "public, max-age=300");
    // v487 (Ravi: "web band karenge — sabko app pe shift karo"): App Store link (APP_STORE_URL, only an apps.apple.com
    // link) turns on the iPhone popup; WEB_CLOSES_AT (a date) = after it the "Not now" on the get-the-app popup goes away.
    const appStore = String(process.env.APP_STORE_URL || "").trim();
    const closes = Date.parse(String(process.env.WEB_CLOSES_AT || "").trim());
    res.json({
      play_live: String(process.env.PLAY_STORE_LIVE || "").trim().toLowerCase() === "true", package: "com.ybex.app",
      app_store_url: /^https:\/\/apps\.apple\.com\//i.test(appStore) ? appStore : null,
      web_closes_at: Number.isFinite(closes) ? new Date(closes).toISOString() : null,
    });
  });
  // v418: the sign-up screen sends the ad's tags with the e-mail as soon as it is typed (no login needed; tags only).
  router.post("/auth/pre-source", async (req: any, res: any) => {
    const ok = await rememberPreSource(req.body?.email, req.body);
    res.json({ ok: true, saved: ok });
  });
  router.post("/auth/signup-source", async (req: any, res: any) => {
    const user = await parseAuthUser(req);
    if (!user?.user_id) return res.status(401).json({ ok: false });
    const c = privilegedSupabase || supabase;
    if (!c) return res.json({ ok: false });
    try {
      const { data: row, error } = await c.from("users").select("user_id, email, role, created_at, signup_source").eq("user_id", user.user_id).maybeSingle();
      if (error || !row) return res.json({ ok: false });
      // v418: Meta CompleteRegistration through the Conversions API for a new account (once; app sign-ups go in as app events)
      const ageMs = Date.now() - new Date(row.created_at || 0).getTime();
      if (ageMs >= 0 && ageMs <= NEW_ACCOUNT_MS) void sendRegistration({ user: { ...user, ...row }, req });
      if (row.signup_source) return res.json({ ok: true, saved: false, reason: "already set" });
      const age = Date.now() - new Date(row.created_at || 0).getTime();
      if (!(age >= 0 && age <= NEW_ACCOUNT_MS)) return res.json({ ok: true, saved: false, reason: "not a new account" });
      // v418: this browser has no ad tags → use the ones saved against the e-mail on the sign-up screen / Google sign-in
      let body = req.body;
      if (!hasTags(body)) { const pre = await preSourceFor(row.email); if (pre) body = { ...(body || {}), ...pre }; }
      const out = sourceRow(body);
      const { error: upErr } = await c.from("users").update(out).eq("user_id", user.user_id).is("signup_source", null);
      if (upErr) { logIgnored("signupSource:update", upErr); return res.json({ ok: false }); }
      // v502 (Ravi): which ad (utm_content) / keyword (utm_term). Kept in ybex_ephemeral always; also on the users row
      // once the utm_content / utm_term columns exist (SQL in docs) — a missing column is ignored, sign-up never fails.
      const extra = { utm_content: clip(body?.utm_content, 120), utm_term: clip(body?.utm_term, 120) };
      if (extra.utm_content || extra.utm_term) {
        try { await ephemeralSet(`signuputm:${user.user_id}`, { ...extra, at: Date.now() }, 5 * 365 * 86400e3); } catch (e: any) { logIgnored("signupSource:utm-extra", e); }
        try { const { error: xErr } = await c.from("users").update(extra).eq("user_id", user.user_id); if (xErr) logIgnored("signupSource:utm-columns", xErr); } catch (e: any) { logIgnored("signupSource:utm-columns", e); }
      }
      return res.json({ ok: true, saved: true, signup_source: out.signup_source });
    } catch (e: any) {
      logIgnored("signupSource", e);
      return res.json({ ok: false });
    }
  });
}


/* ── v523 (Ravi: "OneLink / Bitly jaisa — main link bana ke creators ko doon, us link se click, install, sign-up
   track ho"): tracking links. ybexmedia.in/l/<code> → Android: Play Store with the code in the install referrer;
   iPhone: App Store with Apple's campaign token (ct=<code>); laptop: the website with the tags. Counted: clicks
   (Android / iPhone / web), Android installs (the app reads the referrer on first open) and sign-ups (any device,
   utm_campaign = code). iPhone installs: App Store Connect → App Analytics → Campaigns (Apple doesn't tell the app). */
const TL = "tlink:";
const TL_TTL = 5 * 365 * 86400e3;
const BOT_UA = /bot|crawl|spider|facebookexternalhit|whatsapp|telegrambot|slackbot|twitterbot|linkedinbot|discordbot|preview|headless/i;
/** Pure: "Riya Styles!" → "riya-styles-k3x" (a short, readable, unique-ish code). */
export function tlinkCode(name: string, rnd = Math.random) {
  const base = String(name || "link").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 24) || "link";
  const tail = Math.floor(rnd() * 36 ** 3).toString(36).padStart(3, "0");
  return `${base}-${tail}`;
}
/** Pure: which store a tap goes to. */
export function tlinkDevice(ua: string): "android" | "ios" | "web" {
  const u = String(ua || "");
  if (/android/i.test(u)) return "android";
  if (/iphone|ipad|ipod/i.test(u)) return "ios";
  return "web";
}
/** Pure: where /l/<code> sends this device. */
export function tlinkTarget(device: "android" | "ios" | "web", link: { code: string; role?: string }, env: Record<string, any> = process.env) {
  const code = String(link.code);
  const role = link.role === "brand" ? "brand" : "creator";
  const tags = new URLSearchParams({ utm_source: "ybex_link", utm_medium: "tracking", utm_campaign: code, role });
  if (device === "android") return `https://play.google.com/store/apps/details?id=com.ybex.app&referrer=${encodeURIComponent(tags.toString())}`;
  const store = String(env.APP_STORE_URL || "").trim();
  if (device === "ios" && /^https:\/\/apps\.apple\.com\//i.test(store)) {
    const pt = String(env.APPLE_PROVIDER_TOKEN || "").trim();
    return `${store}${store.includes("?") ? "&" : "?"}ct=${encodeURIComponent(code)}&mt=8${pt ? `&pt=${encodeURIComponent(pt)}` : ""}`;
  }
  return `https://ybexmedia.in/${role === "brand" ? "?" : "app?"}${tags.toString()}`;
}
async function tlinkBump(code: string, fields: string[]) {
  const key = TL + code;
  const cur = await ephemeralGet(key).catch(() => null);
  if (!cur) return false;
  const next = { ...cur };
  for (const f of fields) next[f] = (Number(next[f]) || 0) + 1;
  next.last_at = Date.now();
  await ephemeralSet(key, next, TL_TTL).catch(() => {});
  return true;
}
/** The short link itself — on the app (not /api), before the page catch-all. */
export function setupTrackLinkRedirect(app: any) {
  app.get("/l/:code", async (req: any, res: any) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Robots-Tag", "noindex");
    const code = String(req.params.code || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
    const link = code ? await ephemeralGet(TL + code).catch(() => null) : null;
    if (!link || link.archived) return res.redirect(302, "/");
    const ua = String(req.headers["user-agent"] || "");
    const device = tlinkDevice(ua);
    if (BOT_UA.test(ua)) await tlinkBump(code, ["previews"]); // WhatsApp / Instagram link previews are not people
    else await tlinkBump(code, ["clicks", `clicks_${device}`]);
    res.redirect(302, tlinkTarget(device, link));
  });
}
export function setupTrackLinkRoutes(router: express.Router, { supabase, privilegedSupabase, parseAuthUser }: any) {
  const isAdmin = (u: any) => Boolean(u && u.role === "admin" && u.team_role !== "sub_admin");
  // first open of the Android app after installing from a tracking link (the install referrer carries the code)
  router.post("/public/tlink-install", async (req: any, res: any) => {
    const code = String(req.body?.code || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
    if (!code) return res.json({ ok: false });
    const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim().slice(0, 60);
    const seenKey = `tlinst:${code}:${crypto.createHash("sha1").update(ip + String(req.body?.device || "")).digest("hex").slice(0, 16)}`;
    if (await ephemeralGet(seenKey).catch(() => null)) return res.json({ ok: true, dup: true });
    await ephemeralSet(seenKey, 1, 30 * 86400e3).catch(() => {});
    res.json({ ok: await tlinkBump(code, ["installs"]) });
  });
  router.get("/admin/track-links", async (req: any, res: any) => {
    res.set("Cache-Control", "no-store");
    const u = await parseAuthUser(req).catch(() => null);
    if (!isAdmin(u)) return res.status(403).json({ ok: false });
    const rows = (await ephemeralList(TL, 500).catch(() => [])).map((r: any) => r.value).filter((v: any) => v && !v.archived);
    const codes = rows.map((r: any) => r.code);
    const signups: Record<string, { all: number; creator: number; brand: number }> = {};
    const c = privilegedSupabase || supabase;
    if (c && codes.length) {
      try {
        const { data } = await c.from("users").select("utm_campaign, role").in("utm_campaign", codes.slice(0, 500)).limit(20000);
        for (const r of data || []) {
          const k = String(r.utm_campaign); const s = (signups[k] ||= { all: 0, creator: 0, brand: 0 });
          s.all++; if (r.role === "brand") s.brand++; else if (r.role === "creator") s.creator++;
        }
      } catch (e: any) { logIgnored("trackLinks:signups", e); }
    }
    const list = rows.map((r: any) => ({ ...r, url: `https://ybexmedia.in/l/${r.code}`, signups: signups[r.code] || { all: 0, creator: 0, brand: 0 } }))
      .sort((a: any, b: any) => (b.created_at || 0) - (a.created_at || 0));
    res.json({ ok: true, links: list, ios_campaigns: Boolean(String(process.env.APP_STORE_URL || "").trim()), apple_pt: Boolean(String(process.env.APPLE_PROVIDER_TOKEN || "").trim()) });
  });
  router.post("/admin/track-links", async (req: any, res: any) => {
    const u = await parseAuthUser(req).catch(() => null);
    if (!isAdmin(u)) return res.status(403).json({ ok: false });
    const name = String(req.body?.name || "").trim().slice(0, 60);
    if (!name) return res.status(400).json({ ok: false, detail: "Give the link a name (e.g. the creator's handle)" });
    let code = tlinkCode(name);
    for (let i = 0; i < 4 && (await ephemeralGet(TL + code).catch(() => null)); i++) code = tlinkCode(name);
    const link = { code, name, role: req.body?.role === "brand" ? "brand" : "creator", note: String(req.body?.note || "").slice(0, 120), created_at: Date.now(), created_by: u.user_id, clicks: 0, clicks_android: 0, clicks_ios: 0, clicks_web: 0, previews: 0, installs: 0 };
    await ephemeralSet(TL + code, link, TL_TTL);
    res.json({ ok: true, link: { ...link, url: `https://ybexmedia.in/l/${code}` } });
  });
  router.post("/admin/track-links/:code/archive", async (req: any, res: any) => {
    const u = await parseAuthUser(req).catch(() => null);
    if (!isAdmin(u)) return res.status(403).json({ ok: false });
    const code = String(req.params.code || "");
    const cur = await ephemeralGet(TL + code).catch(() => null);
    if (!cur) return res.status(404).json({ ok: false });
    await ephemeralSet(TL + code, { ...cur, archived: true }, TL_TTL);
    res.json({ ok: true });
  });
}
