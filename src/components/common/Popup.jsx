import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import useBackToClose from "../../lib/popupRules";
import { motion, AnimatePresence, useIsPresent, useMotionValue, animate as animateValue } from "framer-motion";
import { backdropMotion, panelMotion, isSheetViewport, installSheetSwipe } from "../../lib/motion";
import { lockScroll, unlockScroll } from "../../lib/useScrollLock";

// Session 37 — building blocks so every popup opens and closes the same way.
//
//   <Presence>{open && (
//     <PopupBackdrop className="fixed inset-0 bg-black/50 flex items-end sm:items-center" onClick={close}>
//       <PopupPanel kind="auto" below={640} onClose={close} className="...">…</PopupPanel>
//     </PopupBackdrop>
//   )}</Presence>
//
// kind: "sheet" (phone bottom sheet) · "modal" (centered popup) · "auto" (sheet under
// `below` px, popup above) · "drawer" (from the right) · "fade".
// A sheet with onClose can be dragged down by its top edge to close, like big apps.
// These only change how things move — what the popup shows and does stays in the screen.

// `propagate`: when a screen hides a popup that itself uses <Presence>, the inner one still
// plays its closing animation instead of vanishing.
export function Presence({ children, ...props }) {
  return <AnimatePresence propagate {...props}>{children}</AnimatePresence>;
}

// v360 (Ravi's screenshot: "Cancel brief" buttons hidden under the bottom bar): the phone bottom nav is z-50, the
// same as most full-screen popups, so the nav painted over their buttons. A full-screen backdrop that asks for
// z-40 / z-50 now sits at 1000 — above the nav and the Eva bubble, below toasts.
const LOW_Z = /(^|\s)z-(40|50|\[50\]|\[60\])(\s|$)/;
export const PopupBackdrop = forwardRef(function PopupBackdrop({ children, className = "", style, ...props }, ref) {
  const lift = /(^|\s)fixed(\s|$)/.test(className) && /(^|\s)inset-0(\s|$)/.test(className) && LOW_Z.test(className) && !(style && style.zIndex != null);
  return (
    <motion.div ref={ref} {...backdropMotion} className={className} style={lift ? { ...(style || {}), zIndex: 1000 } : style} {...props}>
      {children}
    </motion.div>
  );
});

const POSITIONED = /(^|\s)(absolute|fixed|relative|sticky)(\s|$)/;

// v415: open popups, newest last — only the top one reacts to Escape. A popup drawn inside another one is
// above it even when both open together (React runs the inner one's effect first).
const openStack = []; // { id, node }
let nextId = 1;
function topPopupId() {
  const inner = openStack.filter((a) => !openStack.some((b) => b !== a && a.node && b.node && a.node.contains(b.node)));
  return inner.length ? inner[inner.length - 1].id : null;
}

export const PopupPanel = forwardRef(function PopupPanel(
  // v415: closeOnEscape (default on; pass false e.g. while saving) · modal (default on, off for kind="fade"
  // menus): locks the page behind (shared counter with useScrollLock, so nested popups and screens that
  // already lock keep working), role="dialog" + aria-modal, focus into the panel and back to the opener.
  { kind = "auto", below = 768, onClose, drag = true, as = "div", className = "", style, children, closeOnEscape = true, modal, half = false, ...props },
  ref
) {
  const isModal = modal ?? kind !== "fade";
  const present = useIsPresent();
  const localRef = useRef(null);
  const setRefs = useCallback((node) => {
    localRef.current = node;
    if (typeof ref === "function") ref(node); else if (ref) ref.current = node;
  }, [ref]);
  const [id] = useState(() => nextId++);
  // v415: remember who had focus before the popup drew (an autoFocus field inside would hide it later).
  const [opener] = useState(() => (typeof document !== "undefined" ? document.activeElement : null));
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const escRef = useRef(closeOnEscape);
  escRef.current = closeOnEscape;
  // v426: phone Back closes the popup instead of leaving the page (see lib/useBackToClose).
  useBackToClose(isModal && present && typeof onClose === "function", () => { if (escRef.current !== false) closeRef.current?.(); });
  const presentRef = useRef(present);
  presentRef.current = present;

  // v415: page behind doesn't scroll while the popup is on screen (incl. its closing animation).
  // v451 (Ravi: popups jitter / drop frames): locking the page scroll changes overflow on <html>/<body>, which makes
  // the phone re-lay-out the whole page. Doing that in the very first frames of the slide-up made it stutter, so the
  // lock now waits until the panel has landed (the backdrop already blocks taps); the status-bar sync also pauses.
  useEffect(() => {
    if (!isModal) return undefined;
    try { window.__ybPopupAt = Date.now(); } catch { /* ssr */ }
    let locked = false;
    const t = setTimeout(() => { locked = true; lockScroll(); }, 320);
    return () => { clearTimeout(t); if (locked) unlockScroll(); };
  }, [isModal]);

  // v415: focus goes into the popup on open (unless something inside already took it, e.g. autoFocus),
  // and back to the button that opened it when it goes away.
  useEffect(() => {
    if (!isModal || typeof document === "undefined") return undefined;
    const node = localRef.current;
    if (node && !node.contains(document.activeElement)) {
      try { node.focus({ preventScroll: true }); } catch { /* old browser */ }
    }
    return () => {
      const now = document.activeElement;
      const lost = !now || now === document.body || (node && node.contains(now));
      if (lost && opener && opener !== document.body && typeof opener.focus === "function" && document.contains(opener)) {
        try { opener.focus({ preventScroll: true }); } catch { /* old browser */ }
      }
    };
  }, [isModal, opener]);

  // v415: track which popup is on top; a closing one steps aside at once.
  useEffect(() => {
    if (!present) return undefined;
    const entry = { id, node: localRef.current };
    openStack.push(entry);
    return () => { const i = openStack.indexOf(entry); if (i !== -1) openStack.splice(i, 1); };
  }, [id, present]);

  // v415: Escape closes the top popup. Runs a tick later and only if the popup is still open, so screens
  // that already close on Escape themselves don't get a second onClose.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (topPopupId() !== id) return;
      if (!escRef.current || typeof closeRef.current !== "function") return;
      setTimeout(() => {
        if (!alive || !presentRef.current || !escRef.current || typeof closeRef.current !== "function") return;
        closeRef.current();
      }, 0);
    };
    let alive = true;
    window.addEventListener("keydown", onKey);
    return () => { alive = false; window.removeEventListener("keydown", onKey); };
  }, [id]);

  // Decide once, so the popup leaves the same way it came in even if the window resizes.
  const [motionProps] = useState(() => panelMotion(kind, below));
  const [isSheet] = useState(() => kind === "sheet" || (kind === "auto" && isSheetViewport(below)));
  const canDrag = isSheet && drag && typeof onClose === "function";
  // v513 (report #68–#73): pull the sheet down from anywhere (handle, title, body) while its content is at the top —
  // it used to listen only on an invisible 26px strip, which a padded handle sat outside of and which scrolled away.
  const dragY = useMotionValue(0);
  // v518 (premium list: "lambi sheets pehle aadhi screen tak khulein, upar kheencho toh poori"): with `half`, a sheet
  // taller than ~60% of the screen opens at 55% (its top part showing); pull it up → full height (then it scrolls),
  // pull it down → closes. Short sheets just open normally.
  const baseRef = useRef(0);
  const [halfOn, setHalfOn] = useState(false);
  useLayoutEffect(() => {
    if (!canDrag || !half || typeof window === "undefined") return;
    const node = localRef.current;
    const h = node ? node.getBoundingClientRect().height : 0;
    const off = Math.round(h - window.innerHeight * 0.55);
    if (off > 60) { baseRef.current = off; dragY.set(off); setHalfOn(true); }
  }, [canDrag, half]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!canDrag || !present) return undefined;
    return installSheetSwipe(localRef.current, {
      allowUp: () => baseRef.current > 0,
      onMove: (dy) => dragY.set(Math.max(0, baseRef.current + dy)),
      onEnd: (close, dy) => {
        if (baseRef.current > 0 && dy < -40) { baseRef.current = 0; setHalfOn(false); animateValue(dragY, 0, { type: "spring", stiffness: 420, damping: 40 }); return; }
        if (close) closeRef.current?.(); else animateValue(dragY, baseRef.current, { type: "spring", stiffness: 520, damping: 42 });
      },
    });
  }, [canDrag, present, dragY]);

  const Comp = as === "form" ? motion.form : motion.div;
  const needsPosition = canDrag && !POSITIONED.test(className) && !(style && style.position);

  return (
    <Comp
      ref={setRefs}
      {...(isModal ? { role: "dialog", "aria-modal": "true", tabIndex: -1 } : {})}
      {...motionProps}
      className={`${className}${needsPosition ? " relative" : ""}`}
      style={{ willChange: "transform, opacity", backfaceVisibility: "hidden", ...(isModal ? { outline: "none" } : {}), ...(style || {}), ...(canDrag ? { translateY: dragY } : {}), ...(halfOn ? { overflowY: "hidden" } : {}) }}
      data-sheet={isSheet ? "1" : undefined}
      {...props}
    >
      {children}
    </Comp>
  );
});

// v430 (theme): the app's own "Are you sure?" sheet instead of the phone's grey browser box (window.confirm).
//   if (!(await appConfirm("Remove this?", { ok: "Remove", danger: true }))) return;
// Resolves true / false. Falls back to window.confirm only if the page can't draw it.
function ConfirmSheet({ message, ok, cancel, danger, flip, done }) {
  const [open, setOpen] = useState(true);
  const finish = (v) => { setOpen(false); setTimeout(() => done(v), 180); };
  return (
    <Presence>{open && (
      <PopupBackdrop className="fixed inset-0 z-[3000] bg-black/50 flex items-end sm:items-center justify-center" onClick={() => finish(false)}>
        <PopupPanel kind="auto" below={640} onClose={() => finish(false)} onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-[400px] bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(20px+env(safe-area-inset-bottom))] font-['DM_Sans',sans-serif]" data-testid="app-confirm">
          <div className="text-[16px] font-bold text-[#0A0A0A] leading-snug whitespace-pre-line">{message}</div>
          {/* v533 (Ravi): flip = the risky "Yes" on the LEFT and "No" on the right (where the thumb goes first), so a
              logout / new account is a thought-through tap; the safe "No" is the bold one */}
          <div className={`mt-5 flex gap-2.5 ${flip ? "flex-row-reverse" : ""}`}>
            <button type="button" onClick={() => finish(false)} autoFocus={flip} className={`flex-1 h-12 rounded-2xl text-[15px] font-bold ${flip ? "bg-[#7C3AED] text-white" : "bg-white border border-[#E5E5EA] text-[#0A0A0A]"}`} data-testid="app-confirm-cancel">{cancel}</button>
            <button type="button" onClick={() => finish(true)} autoFocus={!flip} className={`flex-1 h-12 rounded-2xl text-[15px] font-bold ${flip ? (danger ? "bg-white border border-[#FECACA] text-[#DC2626]" : "bg-white border border-[#E5E5EA] text-[#0A0A0A]") : `text-white ${danger ? "bg-[#DC2626]" : "bg-[#7C3AED]"}`}`} data-testid="app-confirm-ok">{ok}</button>
          </div>
        </PopupPanel>
      </PopupBackdrop>
    )}</Presence>
  );
}
export function appConfirm(message, { ok = "Yes", cancel = "Cancel", danger = false, flip = false } = {}) {
  if (typeof document === "undefined") return Promise.resolve(false);
  return import("react-dom/client").then(({ createRoot }) => new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (v) => { resolve(v); setTimeout(() => { try { root.unmount(); host.remove(); } catch { /* gone */ } }, 0); };
    root.render(<ConfirmSheet message={message} ok={ok} cancel={cancel} danger={danger} flip={flip} done={done} />);
  })).catch(() => (typeof window !== "undefined" ? window.confirm(message) : false));
}

// v457 (admin review): the app's own text box instead of the browser's window.prompt (grey box, no Back, no styling).
//   const v = await appPrompt("Link URL", { initial: "https://", placeholder: "https://…" }); if (v == null) return;
// Resolves the typed text (trimmed) or null when cancelled. `validate(v)` may return an error line to show.
function PromptSheet({ message, ok, cancel, initial, placeholder, multiline, validate, done }) {
  const [open, setOpen] = useState(true);
  const [v, setV] = useState(initial || "");
  const [err, setErr] = useState("");
  const finish = (val) => { setOpen(false); setTimeout(() => done(val), 180); };
  const submit = () => { const t = String(v).trim(); const e = validate ? validate(t) : ""; if (e) { setErr(e); return; } finish(t); };
  const field = "w-full mt-3 rounded-2xl border border-[#E5E5EA] px-3.5 py-3 text-[15px] text-[#0A0A0A] outline-none focus:border-[#7C3AED]";
  return (
    <Presence>{open && (
      <PopupBackdrop className="fixed inset-0 z-[3000] bg-black/50 flex items-end sm:items-center justify-center" onClick={() => finish(null)}>
        <PopupPanel kind="auto" below={640} onClose={() => finish(null)} onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-[420px] bg-white rounded-t-3xl sm:rounded-3xl p-5 pb-[calc(20px+env(safe-area-inset-bottom))] font-['DM_Sans',sans-serif]" data-testid="app-prompt">
          <div className="text-[16px] font-bold text-[#0A0A0A] leading-snug whitespace-pre-line">{message}</div>
          {multiline
            ? <textarea autoFocus rows={3} value={v} placeholder={placeholder} onChange={(e) => { setV(e.target.value); setErr(""); }} className={field + " resize-none"} data-testid="app-prompt-input" />
            : <input autoFocus value={v} placeholder={placeholder} onChange={(e) => { setV(e.target.value); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter") submit(); }} className={field} data-testid="app-prompt-input" />}
          {err ? <p className="mt-2 text-[13px] text-[#DC2626]" role="alert">{err}</p> : null}
          <div className="mt-5 flex gap-2.5">
            <button type="button" onClick={() => finish(null)} className="flex-1 h-12 rounded-2xl bg-white border border-[#E5E5EA] text-[#0A0A0A] text-[15px] font-bold" data-testid="app-prompt-cancel">{cancel}</button>
            <button type="button" onClick={submit} className="flex-1 h-12 rounded-2xl text-white text-[15px] font-bold bg-[#7C3AED] hover:bg-[#6D28D9]" data-testid="app-prompt-ok">{ok}</button>
          </div>
        </PopupPanel>
      </PopupBackdrop>
    )}</Presence>
  );
}
export function appPrompt(message, { ok = "OK", cancel = "Cancel", initial = "", placeholder = "", multiline = false, validate = null } = {}) {
  if (typeof document === "undefined") return Promise.resolve(null);
  return import("react-dom/client").then(({ createRoot }) => new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (v) => { resolve(v); setTimeout(() => { try { root.unmount(); host.remove(); } catch { /* gone */ } }, 0); };
    root.render(<PromptSheet message={message} ok={ok} cancel={cancel} initial={initial} placeholder={placeholder} multiline={multiline} validate={validate} done={done} />);
  })).catch(() => { if (typeof window === "undefined") return null; const r = window.prompt(message, initial); return r == null ? null : String(r).trim(); });
}

/** v451 (Ravi: settings pages "just appear", no animation): iOS-style push for in-app sub-pages. Give it the
 *  current page id; going deeper slides the new page in from the right (280 ms), going back slides the parent in
 *  from the left. Transform-only (runs on the compositor), and nothing under Reduce Motion. */
export function PushPage({ page, children, className = "" }) {
  const prev = useRef(page);
  const dir = prev.current === page ? "none" : page ? "push" : "pop";
  useEffect(() => { prev.current = page; }, [page]);
  return (
    <div key={page || "root"} data-push={dir} className={`yb-push ${className}`}
      style={{ animation: dir === "push" ? "ybPushIn .28s cubic-bezier(.32,.72,0,1)" : dir === "pop" ? "ybPopIn .28s cubic-bezier(.32,.72,0,1)" : "none", willChange: dir === "none" ? "auto" : "transform" }}>
      <style>{"@keyframes ybPushIn{from{transform:translate3d(100%,0,0)}to{transform:none}}@keyframes ybPopIn{from{transform:translate3d(-30%,0,0);opacity:.7}to{transform:none;opacity:1}}@media (prefers-reduced-motion: reduce){.yb-push{animation:none!important}}"}</style>
      {children}
    </div>
  );
}
