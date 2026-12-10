// Session 39 (M9, Ravi: "keyboard khulta hai toh overlap kr deta hai ... screen automatic upr ho jani
// chaiye"): when a phone keyboard opens, the field being typed in (and the button right under it)
// must stay visible. Installed once for the whole app:
//  1. --kb = how much of the page bottom the keyboard covers. Scroll areas add it as bottom padding,
//     so even a short page has room to move its last field above the keyboard.
//  2. On focus (and when the keyboard finishes opening) the focused field scrolls to the middle of
//     what is still visible.
//
// Session 40 (Ravi's iPhone screenshots: tab bar riding on top of the keyboard, chat composer not
// docking): iPhone scrolls the page up when a field is focused, and the old sum
// (innerHeight - visible height - scroll offset) then dropped under the 80px threshold, so the app
// thought the keyboard was closed. Now:
//  - "kb-open" = a typing field is focused AND the visible area is clearly shorter than the full
//    screen (we remember the tallest screen seen, so Android, where the page itself shrinks, works).
//  - --vvh / --vvtop = the visible area's height and top. A full-screen box (the open chat) uses them
//    to sit exactly between the top of the screen and the keyboard.
const TYPING = 'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="file"]):not([type="range"]), textarea, select, [contenteditable="true"]';

let installed = false;

// v396 (Ravi: Samsung, Android app, Eva — "keyboard khul gaya but screen upar nahi hui"): the Android app targets SDK 36,
// so it is edge-to-edge and Android no longer shrinks the WebView for the keyboard; visualViewport doesn't change
// either, so nothing above could see the keyboard. Two other sources tell us its height:
//  - the Capacitor Keyboard plugin (app build with @capacitor/keyboard): window "keyboardWillShow" { keyboardHeight }
//  - the VirtualKeyboard API (Chromium WebView): navigator.virtualKeyboard "geometrychange"
// Only used when the page itself did NOT shrink (else the old way already works).
let nativeKb = 0;
/** Keyboard height reported by the app / WebView (CSS px), 0 when closed or unknown. */
export function nativeKeyboardHeight() { return nativeKb; }
function setNativeKb(h) {
  const v = Math.max(0, Math.round(Number(h) || 0));
  if (v === nativeKb) return;
  nativeKb = v;
  try { window.dispatchEvent(new CustomEvent("ybex:native-kb", { detail: v })); } catch { /* old WebView */ }
}
function isAndroidApp() {
  try { const c = window.Capacitor; return Boolean(c && (c.isNativePlatform ? c.isNativePlatform() : c.isNative) && c.getPlatform?.() === "android"); } catch { return false; }
}
/** Is the keyboard covering the page although the page didn't shrink? Pure, for tests. */
function nativeKbOpen({ focused, nativeH, layoutShrunk }) {
  return Boolean(focused && !layoutShrunk && nativeH > 80);
}
let tallest = 0;
let lastWidth = 0;

/** v510 (iOS report #27: iPhone capitalised / autocorrected UPI IDs — "Yourname@okhdfcbank" = failed payout; PAN without
 *  capitals; "#yourbrand" → "#Yourbrand"; search boxes showed "return"). Set once per field, from its name / placeholder /
 *  label. Pure-ish (only sets attributes the field didn't set itself). */
export function typingHints(el) {
  const t = `${el.name || ""} ${el.id || ""} ${el.placeholder || ""} ${el.getAttribute?.("aria-label") || ""} ${el.dataset?.testid || ""}`.toLowerCase();
  const out = {};
  if (/upi|@ok|@ybl|@paytm|vpa|ifsc|account.?(no|number)|email|e-mail|username|handle|instagram|website|url|link|hashtag|#your|@your/.test(t)) Object.assign(out, { autocapitalize: "off", autocorrect: "off", spellcheck: "false" });
  if (/\bpan\b|pan number|abcde1234f|gstin|gst number|ifsc/.test(t)) Object.assign(out, { autocapitalize: "characters", autocorrect: "off", spellcheck: "false" });
  if (el.type === "search" || /\bsearch\b/.test(t)) out.enterkeyhint = "search";
  if (el.type === "number" && !el.getAttribute("inputmode")) out.inputmode = "decimal";
  return out;
}
function fixTypingHints(el) {
  if (!el || el.dataset?.ybHints) return;
  const h = typingHints(el);
  for (const [k, v] of Object.entries(h)) if (!el.hasAttribute(k) || k === "autocapitalize" || k === "autocorrect") el.setAttribute(k, v);
  if (el.dataset) el.dataset.ybHints = "1";
}

/** Part of the page bottom covered by the keyboard (used for padding and lifting sheets). */
function keyboardHeight() {
  const vv = window.visualViewport;
  if (!vv) return 0;
  const h = Math.round(window.innerHeight - vv.height - vv.offsetTop);
  return h > 80 ? h : 0; // ignore browser-bar wobble
}

function typingFocused() {
  const el = typeof document !== "undefined" ? document.activeElement : null;
  return Boolean(el && el.matches && el.matches(TYPING));
}

/**
 * Is the keyboard open? Pure, for tests.
 * screenH = tallest layout height seen at this width; visibleH = visualViewport.height;
 * scale = visualViewport.scale (pinch zoom also shrinks visibleH — that is not a keyboard).
 */
function isKeyboardOpen({ focused, screenH, visibleH, scale = 1 }) {
  if (!focused) return false;
  if (scale && scale > 1.05) return false;
  return screenH - visibleH > 120;
}

function revealFocused() {
  const el = document.activeElement;
  if (!el || !el.matches || !el.matches(TYPING)) return;
  try {
    // v475 (iOS QA #7): scroll only the box the field is in — scrollIntoView also scrolled <body> in the iPhone app,
    // which left the header half under the clock even after the keyboard closed.
    const box = el.closest && el.closest("#app-scroll-container, .kb-scroll, [data-sheet='1']");
    if (box && box.scrollBy) {
      const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
      box.scrollBy({ top: r.top - b.top - b.height / 2 + r.height / 2, behavior: "smooth" });
    } else el.scrollIntoView({ block: "nearest" });
  } catch (e) {
    try { el.scrollIntoView(); } catch (e2) { /* ignore */ }
  }
}

// v479 (iOS QA #29): the keyboard's Enter key says what it does. Inputs that don't set one get: "search" for a
// search box, "next" when another field follows (and Enter then moves there), "go" for the last field of a <form>,
// "done" otherwise (label only — the screen's own Enter handling stays as it is). Fields that set their own (chat "send", etc.) are never touched.
const TEXTY = /^(text|email|tel|number|password|url|search)$/i;
export function hintFor(el, doc = typeof document !== "undefined" ? document : null) {
  if (!el || el.tagName !== "INPUT" || !TEXTY.test(el.type || "text")) return null;
  const label = `${el.type} ${el.placeholder || ""} ${el.getAttribute("aria-label") || ""} ${el.name || ""}`.toLowerCase();
  if (el.type === "search" || /\bsearch\b/.test(label)) return "search";
  const box = el.closest("form, [role=dialog], [data-yb-step], section") || doc?.body;
  const fields = [...(box?.querySelectorAll("input, select, textarea") || [])].filter((x) => x.type !== "hidden" && !x.disabled && x.getClientRects().length && (x.tagName !== "INPUT" || TEXTY.test(x.type || "text")));
  const next = fields[fields.indexOf(el) + 1];
  if (next && next.tagName === "INPUT") return "next";
  return el.closest("form") ? "go" : "done";
}
export function installEnterKeyHints(doc = typeof document !== "undefined" ? document : null) {
  if (!doc || doc.__ybEkh) return false;
  doc.__ybEkh = true;
  doc.addEventListener("focusin", (e) => {
    const el = e.target;
    if (!el || el.tagName !== "INPUT" || (el.hasAttribute("enterkeyhint") && !el.hasAttribute("data-yb-ekh"))) return;
    const h = hintFor(el, doc);
    if (h) { el.setAttribute("enterkeyhint", h); el.setAttribute("data-yb-ekh", h); }
  }, true);
  doc.addEventListener("keydown", (e) => {
    const el = e.target;
    if (e.key !== "Enter" || e.defaultPrevented || e.isComposing || !el?.getAttribute) return;
    const h = el.getAttribute("data-yb-ekh");
    if (h === "next") {
      const box = el.closest("form, [role=dialog], [data-yb-step], section") || doc.body;
      const fields = [...box.querySelectorAll("input")].filter((x) => x.type !== "hidden" && !x.disabled && x.getClientRects().length && TEXTY.test(x.type || "text"));
      const n = fields[fields.indexOf(el) + 1];
      if (n) { e.preventDefault(); n.focus(); }
    }
  });
  return true;
}

export function installKeyboardAware() {
  try { installEnterKeyHints(); } catch { /* never block start-up */ }
  if (installed || typeof window === "undefined" || typeof document === "undefined") return;
  installed = true;
  const root = document.documentElement;
  // Session 43 (Ravi: Motorola / Android — "screen goes up and down fast while typing"): every
  // visual-viewport scroll called update(), which scrolled the field into view again (smooth),
  // which moved the viewport, which called update()… a loop that shook the screen. Now: the field is
  // brought into view ONCE per focus (when the keyboard opens), updates are batched per frame, and
  // CSS values are written only when they change.
  let revealedFor = null;
  let wasOpen = false;
  const last = {};
  const setVar = (k, v) => { if (last[k] !== v) { last[k] = v; root.style.setProperty(k, v); } };
  let frame = 0;
  const schedule = () => { if (frame) return; frame = requestAnimationFrame(() => { frame = 0; update(); }); };
  const update = () => {
    const vv = window.visualViewport;
    if (window.innerWidth !== lastWidth) { lastWidth = window.innerWidth; tallest = 0; } // rotation
    tallest = Math.max(tallest, window.innerHeight);
    const layoutShrunk = tallest - window.innerHeight > 120;
    const viaNative = nativeKbOpen({ focused: typingFocused(), nativeH: nativeKb, layoutShrunk }); // v396
    const visibleH = viaNative ? Math.max(120, window.innerHeight - nativeKb) : (vv ? vv.height : window.innerHeight);
    const open = viaNative || isKeyboardOpen({ focused: typingFocused(), screenH: tallest, visibleH, scale: vv ? vv.scale : 1 });
    // Same measure as session 39 for padding / lifting sheets: the part of the page bottom the
    // keyboard covers right now (0 when iPhone already scrolled the bottom into view).
    // Session 43 (v271, Ravi's Android video — contract OTP sheet shaking): Android Chrome used to
    // only shrink the *visible* area; a lifted sheet moved the field, Chrome scrolled the visible
    // area to it, offsetTop changed, --kb changed, the sheet moved again — dozens of times a second.
    // index.html now asks Android to shrink the page itself (interactive-widget=resizes-content),
    // so the page already ends at the keyboard and nothing needs lifting (kb = 0). Small changes
    // (< 24px) are ignored so a wobble can never start a loop.
    const rawKb = viaNative ? nativeKb : open && !layoutShrunk ? keyboardHeight() : 0;
    const prevKb = parseInt(last["--kb"] || "0", 10) || 0;
    const kb = rawKb === 0 || Math.abs(rawKb - prevKb) >= 24 ? rawKb : prevKb;
    setVar("--kb", `${kb}px`);
    setVar("--vvh", `${Math.round(visibleH)}px`);
    setVar("--vvtop", `${Math.round(viaNative ? 0 : (vv ? vv.offsetTop : 0))}px`);
    if (open !== wasOpen) root.classList.toggle("kb-open", open);
    const el = document.activeElement;
    if (open && (!wasOpen || revealedFor !== el)) { revealedFor = el; revealFocused(); }
    if (!open) revealedFor = null;
    wasOpen = open;
  };
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", schedule);
    window.visualViewport.addEventListener("scroll", schedule);
  }
  window.addEventListener("resize", schedule);
  // v396: keyboard height from the Android app (Capacitor Keyboard plugin events)
  // v510 (iOS report #25: sheets jumped up then down): the iPhone app shrinks the page for the keyboard itself
  // (Keyboard resize "native") — its early "keyboardWillShow" height made the page lift once more for a moment.
  // Only the Android app (edge-to-edge, page doesn't shrink) uses the plugin height.
  const fromPlugin = (e) => { if (isAndroidApp()) setNativeKb(e?.keyboardHeight ?? e?.detail?.keyboardHeight ?? 0); schedule(); };
  // v513 (report #56: Android Save / Submit bars jumped ~300px over the field, then fell back): "WillShow" comes before
  // Android shrinks the page, so the bar was lifted for the keyboard and then the page shrank as well. Only the
  // "DidShow" height is used — by then a page that shrinks has shrunk (layoutShrunk → no lift), edge-to-edge still lifts.
  window.addEventListener("keyboardDidShow", fromPlugin);
  window.addEventListener("keyboardWillHide", () => { setNativeKb(0); schedule(); });
  window.addEventListener("keyboardDidHide", () => { setNativeKb(0); schedule(); });
  // v396: …and from the WebView itself (Android app only — on the website the page shrinks normally)
  try {
    const vk = navigator.virtualKeyboard;
    if (vk && isAndroidApp()) {
      vk.overlaysContent = true;
      vk.addEventListener("geometrychange", (e) => { setNativeKb(e?.target?.boundingRect?.height ?? vk.boundingRect?.height ?? 0); schedule(); });
    }
  } catch { /* not supported */ }
  document.addEventListener("focusin", (e) => {
    if (!e.target || !e.target.matches || !e.target.matches(TYPING)) return;
    try { fixTypingHints(e.target); } catch { /* old browser */ } // v510 (iOS report #27/#28)
    // Wait for the keyboard to finish sliding up, then bring the field into view.
    setTimeout(schedule, 360);
  });
  // v475 (iOS QA #10 web part): iPhone moved the whole page up for the keyboard and left it there — put it back
  document.addEventListener("focusout", () => setTimeout(() => {
    if (!typingFocused() && document.documentElement.classList.contains("yb-sb-fallback") && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent || "")) { // iPhone app only
      try { window.scrollTo(0, 0); if (document.scrollingElement) document.scrollingElement.scrollTop = 0; document.body.scrollTop = 0; } catch { /* ignore */ }
    }
    schedule();
  }, 120));
  update();
}

export const __test = { keyboardHeight, isKeyboardOpen, nativeKbOpen, TYPING, setNativeKb };
