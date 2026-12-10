// v362 (Ravi: "mujhe sab data chahiye — kisne dekha, register kiya ya nahi, kahan break point hai"):
// Meta Pixel + the same funnel events in Google Analytics, so ads can be measured step by step.
//
// Funnel (event names as they show in Meta Events Manager / GA4):
//   PageView              every page (Meta standard)
//   ViewSignupPage        sign-in / sign-up opened (/app, /app/continue/… — /signup and /login lead there since v370)
//   ViewApplyForm         /apply-creator opened
//   ViewChallenge         /challenge opened (v367: Diwali Creator Challenge — ads / bio link)
//   Lead                  apply form submitted (Meta standard)
//   CompleteRegistration  new account made — email, Google or Apple (Meta standard)
//   OnboardingStep        each onboarding screen, with { step, flow }
//   OnboardingComplete    onboarding submitted, with { flow }
//   QualifiedCreator10K   v418: same, for 10,000+ followers (a 10K creator fires BOTH events). value = 1.
//   PlayStoreClick        v418: "Get it on Google Play" tapped on the website (Android phones).
//   QualifiedCreator      v395: a NEW creator whose Instagram has 1,000+ followers (value = 1 per creator; follower count sent as followers_count — v412). Decided by the server,
//                         which also sends it through the Conversions API with the same event id (backend/metaCapi.ts).
//   QualifiedBrand        v446: a NEW brand (not "I'm a creator") with 300+ Instagram followers or a website. Server decides
//                         (backend/brandQuality.ts); Instagram under 100 / private → "unverified", no event.
//   BrandSignup           v498: every NEW brand that finished sign-up (not "I'm a creator"). Server + Pixel + app SDK, one event id.
//   BriefPosted           v446: a brand's first brief (UGC brief or campaign). Server half from a middleware on the brief routes.
//
// Only counts are sent — never a name, email, phone or Instagram handle.
// While META_PIXEL_ID is empty nothing is loaded from Meta (GA events still go out).
import { useEffect, useRef } from "react";
import { hasMetaSdk, logMetaAppEvent, nativePlatform } from "./native"; // v418: inside the Android app events go to the Meta SDK

/** Ravi's Pixel ID from Meta Events Manager (a public number, not a secret). Fill it in, then deploy. */
export const META_PIXEL_ID = "965515649959745"; // v363: Ravi's Pixel (Events Manager, 21 Oct 2026)

/** v499 (Ravi → VoiceX): VoiceX Creators Pixel. It only gets PageView (every page), ViewContent (creator sign-up page)
 *  and Lead (a creator's account was just made). Every Ybex event goes to the Ybex Pixel alone (trackSingle). */
export const VOICEX_PIXEL_ID = "1928031801496529";

/** v500 (Ravi, "Ybex Pixel 3" for ad account 2176488602952934): a third Ybex pixel. Its id is set on the server
 *  (YBEX_ENV META_PIXEL3_ID) and read from /api/public/meta-pixels, so no code change is needed when the id arrives.
 *  Every Ybex event goes to the Ybex Pixel AND Pixel 3 (never to VoiceX). */
export const PIXEL3_DEFAULT = "1388779679846759"; // v501: Ybex Pixel 3 (Gutargoo+ portfolio, ad account 2176488602952934)
let pixel3 = PIXEL3_DEFAULT;
try { pixel3 = (typeof localStorage !== "undefined" && localStorage.getItem("yb_px3")) || PIXEL3_DEFAULT; } catch { /* private mode */ }
const ybexPixels = () => [META_PIXEL_ID, pixel3].filter((x, i, a) => /^\d{6,20}$/.test(x) && a.indexOf(x) === i);
let pixel3Checked = false;
function checkPixel3() {
  if (pixel3Checked || typeof fetch === "undefined") return;
  pixel3Checked = true;
  fetch("/api/public/meta-pixels").then((r) => (r.ok ? r.json() : null)).then((d) => {
    const id = String(d?.pixel3 || PIXEL3_DEFAULT);
    try { if (id) localStorage.setItem("yb_px3", id); else localStorage.removeItem("yb_px3"); } catch { /* */ }
    if (/^\d{6,20}$/.test(id) && id !== pixel3) {
      pixel3 = id;
      if (started && window.fbq) { window.fbq("init", id); window.fbq("trackSingle", id, "PageView"); }
    }
  }).catch(() => {});
}

let started = false;

function loadPixel() {
  if (started || !META_PIXEL_ID || typeof window === "undefined") return started;
  // v475 (iOS QA #4, Apple 5.1.2): no web ad tracking inside the iPhone app (no App Tracking Transparency prompt)
  if (nativePlatform() === "ios") return false;
  try {
    /* Meta's standard loader */
    !(function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n;
      n.push = n; n.loaded = !0; n.version = "2.0"; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v;
      s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
    window.fbq("init", META_PIXEL_ID);
    if (pixel3 && pixel3 !== META_PIXEL_ID) window.fbq("init", pixel3); // v500: Ybex Pixel 3
    if (VOICEX_PIXEL_ID) window.fbq("init", VOICEX_PIXEL_ID); // v499: VoiceX Creators Pixel (PageView goes to both)
    started = true;
    checkPixel3();
  } catch (e) {
    console.warn("[metaPixel] not loaded:", e?.message || e);
  }
  return started;
}

const STANDARD = new Set(["PageView", "Lead", "CompleteRegistration", "ViewContent"]);
// v500: these also go to GA4 as they are (Firebase / GA "Funnel exploration" for drop-off)

/** Send one funnel event to Meta (if the Pixel is set) and to Google Analytics. Never throws. */
export function trackFunnel(name, params = {}, eventId = "") {
  // v418: in the Android app the Meta SDK sends the event (as an app event), not the web Pixel — never both.
  if (hasMetaSdk()) {
    if (name !== "PageView") logMetaAppEvent(name, params, eventId);
  } else try {
    if (loadPixel() && window.fbq) {
      // v395: the same event id as the server's Conversions API copy → Meta counts the event once
      // v499: PageView → every pixel (Ybex + VoiceX); every other Ybex event → the Ybex Pixel only
      if (name === "PageView") window.fbq("track", "PageView");
      else for (const px of ybexPixels()) { // v500: Ybex Pixel + Pixel 3 (same event id → Meta dedupes with the server copy)
        if (eventId) window.fbq(STANDARD.has(name) ? "trackSingle" : "trackSingleCustom", px, name, params, { eventID: String(eventId) });
        else window.fbq(STANDARD.has(name) ? "trackSingle" : "trackSingleCustom", px, name, params);
      }
    }
  } catch (e) { console.warn("[metaPixel] event skipped:", e?.message || e); }
  try {
    if (name !== "PageView" && typeof window !== "undefined" && window.gtag) {
      window.gtag("event", name.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase(), params);
    }
  } catch (e) { console.warn("[ga] event skipped:", e?.message || e); }
}

/** v499: one event to the VoiceX pixel only (website; the Android app has no web pixel). No personal data. Never throws. */
export function trackVoicex(name, params = {}, eventId = "") {
  try {
    if (!VOICEX_PIXEL_ID || hasMetaSdk() || !loadPixel() || !window.fbq) return false;
    if (eventId) window.fbq("trackSingle", VOICEX_PIXEL_ID, name, params, { eventID: String(eventId) });
    else window.fbq("trackSingle", VOICEX_PIXEL_ID, name, params);
    return true;
  } catch (e) { console.warn("[metaPixel] VoiceX event skipped:", e?.message || e); return false; }
}

/** Called on every route change (from GoogleAnalytics.jsx). */
export function trackRoute(pathname) {
  const p = String(pathname || "");
  trackFunnel("PageView");
  // v370: /signup and /login now open the app sign-in (/app, /app/continue/creator|brand) on the website too
  // (only the app paths count, so /signup → /app is one view, not two)
  if (p === "/app" || /^\/app\/continue\/(creator|brand)$/.test(p)) trackFunnel("ViewSignupPage");
  const m = /^\/app\/continue\/(creator|brand)$/.exec(p); if (m) trackSignupStep(m[1], 1, "signup_open"); // v500
  if (p === "/app/continue/creator") trackVoicex("ViewContent", { content_name: "Ybex Creator Signup Page" }); // v499
  if (p === "/apply-creator") trackFunnel("ViewApplyForm");
  if (p === "/challenge" || p === "/offer" || p === "/offers") trackFunnel("ViewChallenge"); // v367 (+ v368 /offer)
}

/** v500 (Pixel 3 note, drop-off): SignupStep { user_type, step_number, step_name }. Steps 1–3 come from the sign-up
 *  screen (open → email / Google → account made), the rest from the onboarding screens below. */
export const SIGNUP_STEP_NAMES = {
  creator_mobile: { 1: "welcome", 2: "profile_basics", 3: "demographics", 4: "demographics_more", 5: "instagram_added", 6: "instagram_details", 7: "channels_linked", 8: "rate_card", 9: "barter", 10: "past_work", 11: "dashboard_reached" },
  brand_mobile: { 1: "brand_instagram_added", 2: "brand_details_added", 3: "brand_contact", 8: "brand_submitted" },
};
const stepSent = new Set();
export function trackSignupStep(userType, stepNumber, stepName) {
  const t = userType === "brand" ? "brand" : "creator";
  const key = `${t}:${stepNumber}:${stepName}`;
  if (stepSent.has(key)) return;
  stepSent.add(key);
  trackFunnel("SignupStep", { user_type: t, step_number: stepNumber, step_name: stepName });
}

/** Onboarding screens: one OnboardingStep per screen per visit, OnboardingComplete on the done screen. */
export function useFunnelSteps(screen, doneScreen, flow) {
  const seen = useRef(new Set());
  useEffect(() => {
    if (typeof screen !== "number" || seen.current.has(screen)) return;
    seen.current.add(screen);
    if (screen === doneScreen) trackFunnel("OnboardingComplete", { flow });
    else trackFunnel("OnboardingStep", { step: screen, flow });
    // v500: the same screen as a sign-up step (after 1 open, 2 email / Google, 3 account made)
    const type = String(flow || "").startsWith("brand") ? "brand" : "creator";
    const names = SIGNUP_STEP_NAMES[flow] || {};
    const name = screen === doneScreen ? (type === "brand" ? "brand_submitted" : "dashboard_reached") : (names[screen] || `onboarding_${screen}`);
    trackSignupStep(type, 3 + screen, name);
  }, [screen, doneScreen, flow]);
}

/** v395: the server's answer carried `meta_event` (first time a new creator reached 1,000+ followers) → fire the Pixel half.
 *  v418: also `meta_events` (a list) — a 10K+ creator brings QualifiedCreator AND QualifiedCreator10K. value is always 1;
 *  the follower count goes in followers_count. Never throws. */
// v446: + QualifiedBrand (new brand, not a creator, 300+ IG followers or a website) and BriefPosted (a brand's first brief).
export const SERVER_EVENTS = new Set(["QualifiedCreator", "QualifiedCreator10K", "QualifiedBrand", "BriefPosted", "BrandSignup"]); // v498: + BrandSignup
const BRAND_SERVER_EVENTS = new Set(["QualifiedBrand", "BriefPosted", "BrandSignup"]);
export function trackServerEvent(ev) {
  try {
    if (!ev || !SERVER_EVENTS.has(ev.name) || !ev.event_id) return;
    const followers = Math.max(0, Math.round(Number(ev.followers) || 0));
    const ut = BRAND_SERVER_EVENTS.has(ev.name) ? "brand" : "creator";
    trackFunnel(ev.name, { value: 1, currency: "INR", followers_count: followers, content_name: ut, user_type: ut }, ev.event_id); // v500: + user_type
  } catch (e) { console.warn("[metaPixel] server event skipped:", e?.message || e); }
}
export function trackServerEvents(list) {
  for (const ev of Array.isArray(list) ? list : []) trackServerEvent(ev);
}
