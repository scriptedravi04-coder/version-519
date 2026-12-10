// Session 37 — ONE place for every animation setting in the app (Ravi: "simple, sleek,
// bade apps jaisa — app dummy na lage"). Screens import from here instead of inventing
// their own spring / duration, so the whole app moves the same way.
//
// Rules:
//   - opacity + transform only (stays smooth on cheap phones)
//   - open ≈ 0.22 s, close faster ≈ 0.16 s, no bounce, no infinite loops on app screens
//   - phone "reduce motion" setting is honoured globally (MotionConfig in App.jsx)

import { animate, stagger } from "framer-motion";

export const EASE_OUT = [0.22, 1, 0.36, 1];     // quick start, soft landing
export const EASE_IN = [0.4, 0, 1, 1];          // used for leaving

export const DUR = {
  fast: 0.16,   // close / leave
  base: 0.22,   // open / enter
  page: 0.2,    // route change
};

// Phone-like sheet: settles quickly, never wobbles.
export const SHEET_SPRING = { type: "spring", stiffness: 420, damping: 40, mass: 0.9 };

const open = { duration: DUR.base, ease: EASE_OUT };
const close = { duration: DUR.fast, ease: EASE_IN };

// Spread on the dark layer behind a popup: <motion.div {...backdropMotion} />
export const backdropMotion = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: open },
  exit: { opacity: 0, transition: close },
};

// Mobile bottom sheet: slides up, slides down when closed.
// Session 58 (Ravi: "popups jitter maarte hai, laggy lagte hai"): a timed slide instead of a spring — a spring
// is re-solved every frame on the main thread and stutters on a busy phone (the chat behind is re-rendering);
// a fixed 0.28 s curve can run on the compositor and always lands in the same place.
export const SHEET_OPEN = { duration: 0.28, ease: [0.32, 0.72, 0, 1] };
export const sheetMotion = {
  initial: { y: "100%" },
  animate: { y: 0, transition: SHEET_OPEN },
  exit: { y: "100%", transition: { duration: 0.2, ease: EASE_IN } },
};

// Desktop popup: fades in with a very small grow, fades out.
export const modalMotion = {
  initial: { opacity: 0, scale: 0.96, y: 8 },
  animate: { opacity: 1, scale: 1, y: 0, transition: open },
  exit: { opacity: 0, scale: 0.98, y: 4, transition: close },
};

// Side drawer (desktop detail panels).
export const drawerMotion = {
  initial: { x: "100%" },
  animate: { x: 0, transition: { duration: 0.26, ease: EASE_OUT } },
  exit: { x: "100%", transition: { duration: 0.2, ease: EASE_IN } },
};

// Small things appearing in place (cards, toasts, inline panels).
export const fadeMotion = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: open },
  exit: { opacity: 0, transition: close },
};

// Button press feedback.
export const press = { whileTap: { scale: 0.97 } };

// Lists: children come in one after another, quickly.
export const listMotion = {
  initial: "hidden",
  animate: "show",
  variants: { hidden: {}, show: { transition: { staggerChildren: 0.04 } } },
};
export const listItemMotion = {
  variants: {
    hidden: { opacity: 0, y: 8 },
    show: { opacity: 1, y: 0, transition: open },
  },
};

// Sheet on phones, centered popup on bigger screens. `below` = breakpoint in px
// (640 for popups laid out with `items-end sm:items-center`, 768 = app's mobile split).
export function isSheetViewport(below = 768) {
  try {
    return typeof window !== "undefined" && window.innerWidth < below;
  } catch {
    return false;
  }
}

export function panelMotion(kind = "auto", below = 768) {
  if (kind === "sheet") return sheetMotion;
  if (kind === "modal") return modalMotion;
  if (kind === "drawer") return drawerMotion;
  if (kind === "fade") return fadeMotion;
  return isSheetViewport(below) ? sheetMotion : modalMotion;
}

// Route change. Mobile: a page going deeper comes in from the right, going back comes from
// the left; switching tabs / desktop just fades. Exit is instant so navigation never waits.
// Session 41 (Ravi: "animations jitter / laggy"): the page wrapper used to slide (x/y). While a
// transform is on the wrapper, every position:fixed bar inside it (Apply bar, chat input, sheets)
// is positioned against the moving page and jumps. Pages now only fade — no transform at all.
export function pageMotion(direction = "none") {
  return {
    initial: { opacity: 0 },
    animate: { opacity: 1, transition: { duration: direction === "none" ? 0.14 : DUR.page, ease: EASE_OUT } },
  };
}

// Drag-down-to-close decision for sheets.
export function shouldCloseSheet(info) {
  const dy = info?.offset?.y ?? 0;
  const vy = info?.velocity?.y ?? 0;
  return dy > 90 || vy > 600;
}

// Bottom-nav tabs: switching between them is a fade, not a slide (like big apps).
const TAB_ROOTS = new Set([
  "/dashboard", "/campaigns", "/creator/ugc", "/creator/inbox", "/creator/profile",
  "/brand", "/creators", "/brand/inbox", "/brand/account", "/admin",
]);

const depth = (p) => String(p || "/").split("?")[0].split("/").filter(Boolean).length;
const clean = (p) => String(p || "/").split("?")[0].replace(/\/+$/, "") || "/";

// navType: react-router's "PUSH" | "REPLACE" | "POP". Returns "forward" | "back" | "none".
export function pageDirection(prevPath, nextPath, navType) {
  if (!prevPath || clean(prevPath) === clean(nextPath)) return "none";
  if (TAB_ROOTS.has(clean(prevPath)) && TAB_ROOTS.has(clean(nextPath))) return "none";
  if (navType === "POP") return "back";
  const a = depth(prevPath), b = depth(nextPath);
  if (b > a) return "forward";
  if (b < a) return "back";
  return "none";
}

export function prefersReducedMotion() {
  try {
    return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

// Number counting up inside an element (replaces the old GSAP counters). Returns a stop function.
export function countUp(el, to, { from = 0, duration = 0.8, format = (v) => String(Math.round(v)) } = {}) {
  if (!el) return () => {};
  const target = Number(to) || 0;
  if (prefersReducedMotion() || target === from) {
    el.textContent = format(target);
    return () => {};
  }
  const controls = animate(from, target, {
    duration,
    ease: EASE_OUT,
    onUpdate: (v) => { el.textContent = format(v); },
  });
  return () => controls.stop();
}

// Content appearing after it loads (dashboard blocks, timeline rows): quick fade-up, one
// after another. Replaces the old GSAP entrance. Returns a stop function.
export function revealChildren(nodes, { y = 10, x = 0, gap = 0.04 } = {}) {
  const list = Array.from(nodes || []).filter(Boolean);
  if (!list.length || prefersReducedMotion()) return () => {};
  const controls = animate(
    list,
    { opacity: [0, 1], transform: [`translate(${x}px, ${y}px)`, "translate(0px, 0px)"] },
    { duration: DUR.base + 0.06, ease: EASE_OUT, delay: stagger(gap) }
  );
  const done = () => list.forEach((n) => { n.style.removeProperty("opacity"); n.style.removeProperty("transform"); });
  controls.then?.(done);
  return () => { controls.stop(); done(); };
}

// --- Photo fade-in ---
// v453 (UI audit, "Photos: 286 <img> mein se sirf 1 mein onLoad hai"): photos that are still downloading
// fade in over 0.2s instead of popping into an empty box.
//
// Safe by design:
//  - only images that are NOT loaded yet when they appear get the class (cached ones show at once);
//  - the class is always removed on load, on error, and after a 4s fallback — an image can never stay hidden;
//  - nothing happens under "reduce motion", or for images marked data-no-fade.
// CSS: .yb-img-wait / .yb-img-in in index.css.

const WAIT = "yb-img-wait";

function reveal(img) {
  if (!img.classList.contains(WAIT)) return;
  img.classList.remove(WAIT);
  img.classList.add("yb-img-in"); // 0.2s fade (index.css); harmless if React later rewrites className
}

export function watchImage(img) {
  if (!img || img.tagName !== "IMG" || img.dataset.noFade != null) return false;
  if (img.complete && img.naturalWidth > 0) return false; // already there — show it now
  if (!img.getAttribute("src") && !img.getAttribute("srcset")) return false;
  img.classList.add(WAIT);
  const done = () => { reveal(img); img.removeEventListener("load", done); img.removeEventListener("error", done); };
  img.addEventListener("load", done);
  img.addEventListener("error", done);
  setTimeout(done, 4000);
  return true;
}

export function installImageFade(root = typeof document !== "undefined" ? document.body : null) {
  if (!root || typeof MutationObserver === "undefined") return () => {};
  try { if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return () => {}; } catch { /* no matchMedia */ }
  const scan = (node) => {
    if (node.nodeType !== 1) return;
    if (node.tagName === "IMG") { watchImage(node); return; }
    if (node.getElementsByTagName) for (const img of node.getElementsByTagName("img")) watchImage(img);
  };
  scan(root);
  const mo = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "childList") m.addedNodes.forEach(scan);
      else if (m.type === "attributes" && m.target.tagName === "IMG") watchImage(m.target); // src swapped
    }
  });
  mo.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["src"] });
  return () => mo.disconnect();
}


// v513 (v504 report #68–#74: popups only closed from an invisible 26px strip at the very top; the visible handle was
// outside it; some sheets had a handle but no swipe at all; a long sheet lost its strip once scrolled).
// Now a bottom sheet closes the way phone apps do: pull it down from anywhere — handle, title or body — as long as the
// sheet's content is scrolled to the top and the pull is mostly downward. Fields, sliders and side-scrolling rows keep
// their own touches.
//
// Touch events (not pointer events) so a pull that starts the drag can stop the browser's own scroll / bounce
// (preventDefault on touchmove) — with pointer events the browser took the gesture and cancelled it.

const SKIP = 'input, textarea, select, [contenteditable="true"], [data-no-sheet-drag]';

/** Is any box between the touch and the sheet (sheet included) scrolled away from its top? Pure-ish. */
export function scrolledInside(target, sheet) {
  for (let el = target; el; el = el.parentElement) {
    if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight + 1) return true;
    if (el === sheet) break;
  }
  return false;
}

/** Close or snap back? Same rule as framer sheets (lib/motion shouldCloseSheet). Pure. */
export function swipeShouldClose(dy, vy) {
  return dy > 90 || (dy > 24 && vy > 600);
}

/**
 * Listens on `sheet`. onMove(dy) while pulling (dy ≥ 0, px), onEnd(close:boolean, dy). Returns a cleanup.
 * Only one swipe handler per sheet: a sheet inside another sheet handles its own touches.
 */
/** v517 (premium list: "peeche ka kala parda kheenchne ke hisaab se halka hota jaaye"): the dimming layer behind a
 *  sheet — a layer next to it covering the screen with a see-through dark colour (never one that holds the sheet). */
export function findSheetBackdrop(sheet, win = typeof window !== "undefined" ? window : null) {
  if (!sheet || !win) return null;
  const dim = (el) => {
    if (!el || el === sheet || el.contains(sheet) || sheet.contains(el)) return false; // never fade the sheet itself
    const r = el.getBoundingClientRect();
    if (r.width < win.innerWidth - 2 || r.height < win.innerHeight * 0.8) return false;
    const bg = win.getComputedStyle(el).backgroundColor || "";
    const m = bg.match(/rgba?\(([^)]*)\)/);
    const parts = m ? m[1].split(/[\s,/]+/).filter(Boolean) : [];
    const a = parts.length >= 4 ? parseFloat(parts[3]) : (/oklab|oklch|color\(/.test(bg) && /\/\s*0?\.\d/.test(bg) ? 0.5 : 1);
    return a > 0.05 && a < 0.98;
  };
  let el = sheet.parentElement;
  for (let i = 0; el && i < 4; i++, el = el.parentElement) {
    for (const sib of el.children) if (!sib.contains(sheet) && dim(sib)) return sib;
  }
  return null;
}

export function installSheetSwipe(sheet, { onMove, onEnd, allowUp }) {
  if (!sheet || typeof sheet.addEventListener !== "function") return () => {};
  sheet.dataset.sheetSwipe = "1";
  let start = null; // { x, y, base, dragging, pts }
  const own = (t) => {
    const host = t && t.closest ? t.closest("[data-sheet-swipe]") : null;
    return host === sheet;
  };
  const onStart = (e) => {
    start = null;
    if (!e.touches || e.touches.length !== 1) return;
    const t = e.target;
    if (!own(t) || (t.closest && t.closest(SKIP)) || scrolledInside(t, sheet)) return;
    const p = e.touches[0];
    start = { x: p.clientX, y: p.clientY, base: 0, dragging: false, pts: [] };
  };
  const onMoveEv = (e) => {
    if (!start || !e.touches || e.touches.length !== 1) return;
    const p = e.touches[0];
    const dx = p.clientX - start.x;
    const dy = p.clientY - start.y;
    if (!start.dragging) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) { start = null; return; } // side swipe (cards, chips)
      // v518: a half-open sheet can also be pulled UP to open fully (allowUp says when)
      if (dy < -8 && Math.abs(dy) > Math.abs(dx) && typeof allowUp === "function" && allowUp()) {
        start.dragging = true; start.base = dy; start.up = true;
      } else if (dy < -8) { start = null; return; } // pushing up = normal scroll
      else if (dy <= 8 || dy <= Math.abs(dx)) return;
      if (start.up) { if (e.cancelable) e.preventDefault(); onMove?.(dy - start.base); return; }
      if (scrolledInside(e.target, sheet)) { start = null; return; }
      start.dragging = true;
      start.base = dy;
      try { start.dim = findSheetBackdrop(sheet); start.h = sheet.getBoundingClientRect().height || 600; } catch { start.dim = null; }
    }
    if (e.cancelable) e.preventDefault(); // no page / list bounce under the finger
    if (start.up) { onMove?.(dy - start.base); start.lastUp = dy - start.base; return; }
    const off = Math.max(0, dy - start.base);
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    start.pts.push({ y: off, t: now });
    if (start.pts.length > 6) start.pts.shift();
    if (start.dim) { start.dim.style.transition = "none"; start.dim.style.opacity = String(Math.max(0.15, 1 - off / start.h)); }
    onMove?.(off);
  };
  const finish = () => {
    if (!start) return;
    const s = start;
    start = null;
    if (!s.dragging) return;
    if (s.up) { onEnd?.(false, s.lastUp || 0); return; } // negative dy = pulled up
    const pts = s.pts;
    const last = pts[pts.length - 1] || { y: 0, t: 0 };
    const first = pts[0] || last;
    const dt = Math.max(1, last.t - first.t);
    const vy = ((last.y - first.y) / dt) * 1000;
    const close = swipeShouldClose(last.y, vy);
    if (s.dim) {
      const d = s.dim;
      d.style.transition = "opacity .22s ease";
      d.style.opacity = close ? "0" : "";
      setTimeout(() => { d.style.transition = ""; if (!close) d.style.opacity = ""; }, 260);
    }
    onEnd?.(close, last.y);
  };
  sheet.addEventListener("touchstart", onStart, { passive: true });
  sheet.addEventListener("touchmove", onMoveEv, { passive: false });
  sheet.addEventListener("touchend", finish);
  sheet.addEventListener("touchcancel", finish);
  return () => {
    sheet.removeEventListener("touchstart", onStart);
    sheet.removeEventListener("touchmove", onMoveEv);
    sheet.removeEventListener("touchend", finish);
    sheet.removeEventListener("touchcancel", finish);
    if (sheet.dataset) delete sheet.dataset.sheetSwipe;
  };
}

/**
 * For sheets that are plain HTML (no framer-motion): moves the sheet with the finger, slides it away and calls
 * onClose, or springs back. `ref` = the sheet box.
 */
export function plainSheetSwipe(sheet, onClose) {
  return installSheetSwipe(sheet, {
    onMove: (dy) => { sheet.style.transition = "none"; sheet.style.transform = `translateY(${dy}px)`; },
    onEnd: (close) => {
      sheet.style.transition = "transform .2s cubic-bezier(.2,.8,.2,1)";
      if (close) {
        sheet.style.transform = "translateY(110%)";
        setTimeout(() => { sheet.style.visibility = "hidden"; onClose?.(); }, 190);
      } else {
        sheet.style.transform = "translateY(0px)";
        setTimeout(() => { sheet.style.transition = ""; sheet.style.transform = ""; }, 220);
      }
    },
  });
}

/** v513 (#70): looks like a bottom sheet — rounded top corners, square bottom, touching the bottom of the screen,
 *  (almost) full width, inside a dialog. Pure on the numbers given. */
export function looksLikeBottomSheet({ topRadius, bottomRadius, bottom, width, viewH, viewW, inDialog }) {
  return Boolean(inDialog && topRadius >= 8 && bottomRadius < 2 && bottom >= viewH - 3 && width >= viewW * 0.9);
}

/**
 * v513 (#70: "kai popups mein handle dikhta hai par swipe ka code hi nahi"): one listener for the whole app. A touch
 * inside a bottom sheet that has no swipe of its own gets the pull-down: the sheet follows the finger and, when let
 * go far / fast enough, closes the way a tap outside it would (its own backdrop), or with its ✕ button.
 */
export function installGlobalSheetSwipe(doc = typeof document !== "undefined" ? document : null) {
  if (!doc || doc.__ybSheetSwipe) return;
  doc.__ybSheetSwipe = true;
  const win = doc.defaultView || window;
  // The overlay that holds the sheet: a dialog, or a fixed layer that covers the whole screen (many pickers).
  const overlayOf = (el) => {
    for (let a = el; a && a !== doc.body; a = a.parentElement) {
      if (a.matches && a.matches('[role="dialog"],[aria-modal="true"]')) return a;
      const cs = win.getComputedStyle(a);
      if (cs.position === "fixed") { const r = a.getBoundingClientRect(); if (r.width >= win.innerWidth - 2 && r.height >= win.innerHeight * 0.9 && r.top <= 2) return a; }
    }
    return null;
  };
  const findSheet = (t) => {
    if (!t || !t.closest || t.closest("[data-sheet-swipe],[data-eva-root],.chat-shell,[data-no-sheet-drag]")) return null; // Eva / chat have their own gestures
    for (let el = t; el && el !== doc.body; el = el.parentElement) {
      const cs = win.getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (looksLikeBottomSheet({
        topRadius: parseFloat(cs.borderTopLeftRadius) || 0, bottomRadius: parseFloat(cs.borderBottomLeftRadius) || 0,
        bottom: r.bottom, width: r.width, viewH: win.innerHeight, viewW: win.innerWidth, inDialog: true,
      })) {
        const root = overlayOf(el.parentElement);
        return root ? { sheet: el, root } : null;
      }
    }
    return null;
  };
  // A see-through dimming layer covering the screen (the "tap outside to close" part of a sheet).
  const isBackdrop = (el, sheet) => {
    if (el === sheet || el.contains(sheet) || sheet.contains(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.width < win.innerWidth - 2 || r.height < win.innerHeight * 0.8) return false;
    const bg = win.getComputedStyle(el).backgroundColor || "";
    const m = bg.match(/rgba?\(([^)]*)\)/);
    const parts = m ? m[1].split(/[\s,/]+/).filter(Boolean) : [];
    const a = parts.length >= 4 ? parseFloat(parts[3]) : (/oklab|oklch|color\(/.test(bg) && /\/\s*0?\.\d/.test(bg) ? 0.5 : 1);
    return a > 0.05 && a < 0.98;
  };
  const closeVia = (sheet, root) => {
    const backdrop = [...root.querySelectorAll("*")].find((el) => isBackdrop(el, sheet));
    if (backdrop) { backdrop.click(); return true; }
    if (root.matches('[role="dialog"],[aria-modal="true"]')) {
      const x = sheet.querySelector('button[aria-label="Close"],button[aria-label="close"],[data-testid$="-close"]');
      if (x) { x.click(); return true; }
    }
    return false;
  };
  doc.addEventListener("touchstart", (e) => {
    try {
      const hit = findSheet(e.target);
      if (!hit) return;
      const { sheet, root } = hit;
      const closable = [...root.querySelectorAll("*")].some((el) => isBackdrop(el, sheet)) || root.matches('[role="dialog"],[aria-modal="true"]');
      if (!closable) return; // a page layout, not a popup — never touch it
      const restore = () => { sheet.style.visibility = ""; sheet.style.transform = ""; sheet.style.transition = ""; };
      plainSheetSwipe(sheet, () => {
        if (!closeVia(sheet, root)) { restore(); return; }
        setTimeout(() => { if (sheet.isConnected && doc.contains(root)) restore(); }, 450); // backdrop said no (e.g. saving)
      });
    } catch { /* never break a touch */ }
  }, { capture: true, passive: true });
}

/** v513 (report #71 / #72): pull-to-refresh must not start while a popup is open (the pull moved the whole page with
 *  the popup and reloaded the data), nor from inside a list that is scrolled down. Pure-ish (reads the DOM). */
export function pullToRefreshBlocked(target, doc = typeof document !== "undefined" ? document : null) {
  if (!doc) return false;
  if (target && target.closest && target.closest('[role="dialog"],[aria-modal="true"],[data-sheet-swipe],[data-sheet="1"]')) return true;
  if (doc.querySelector('[aria-modal="true"],[data-popup-open="true"],[data-sheet="1"]')) return true;
  const app = doc.getElementById("app-scroll-container");
  if (app && app.scrollTop > 0) return true;
  return Boolean(target && scrolledInside(target, doc.body));
}

/**
 * v518 (premium list: "campaign card dabao toh card ki photo / title badhke detail page ka header ban jaaye"):
 * shared-element move between two screens with the browser's View Transitions (Android WebView / Chrome 111+,
 * iPhone iOS 18+). The tapped card's parts marked data-vt="logo" / "title" / "avatar" get names, the next screen
 * has the same data-vt-dest parts (named by CSS), and the browser morphs one into the other. Older phones /
 * Reduce Motion: a normal page change. `go` = the function that changes the page (navigate).
 */
export function heroNavigate(go, from, flush) {
  const doc = typeof document !== "undefined" ? document : null;
  const run = () => go();
  if (!doc || typeof doc.startViewTransition !== "function" || prefersReducedMotion() || !from) { run(); return; }
  const parts = [...from.querySelectorAll("[data-vt]")];
  const named = [];
  parts.forEach((el) => { const n = el.getAttribute("data-vt"); if (n && !named.includes(n)) { el.style.viewTransitionName = `yb-${n}`; named.push(n); } });
  try { doc.documentElement.classList.add("yb-vt"); } catch { /* ignore */ }
  const clear = () => { parts.forEach((el) => { el.style.viewTransitionName = ""; }); try { doc.documentElement.classList.remove("yb-vt"); } catch { /* ignore */ } };
  try {
    const vt = doc.startViewTransition(async () => {
      parts.forEach((el) => { el.style.viewTransitionName = ""; }); // the old card lets go of the names before the new page takes them
      if (typeof flush === "function") flush(run); else run();
      // wait (≤ 450 ms) until the next screen shows the matching parts, so they have somewhere to land
      const t0 = Date.now();
      while (Date.now() - t0 < 450 && named.some((n) => !doc.querySelector(`[data-vt-dest="${n}"]`))) {
        await new Promise((r) => setTimeout(r, 30));
      }
    });
    vt.finished.then(clear, clear);
  } catch { clear(); run(); }
}
