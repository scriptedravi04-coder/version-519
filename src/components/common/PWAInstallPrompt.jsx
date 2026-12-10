import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { ignored } from '../../utils/ignored';
import { Download, X, Smartphone } from 'lucide-react';
import InstallGuideSheet from '../install/InstallGuideSheet';
import { detectPlatform } from '../../lib/installGuide'; // v378
import { isNative } from '../../lib/native'; // v378
import { sheetsInHistory } from "../../lib/popupRules"; // v455
import useBackToClose from "../../lib/popupRules"; // v456: phone Back closes this popup

export default function PWAInstallPrompt({ className = "" }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);
  const storeLive = useStoreLiveOnThisPhone(); // v487: phones with the real app in the store get the store prompts instead
  // Closed banner stays away for 7 days (it used to come back every new tab).
  const [dismissed, setDismissed] = useState(() => {
    try {
      const at = Number(localStorage.getItem('pwa_prompt_dismissed_at') || 0);
      return at > 0 && Date.now() - at < 7 * 24 * 60 * 60 * 1000;
    } catch {
      return false;
    }
  });

  // v388 (QA): never inside the store apps (Android / iPhone native), and never on the Admin panel.
  // v482: also not for an admin on their own Settings page (it showed over the admin panel there)
  const onAdmin = typeof window !== "undefined" && (/^\/admin/i.test(window.location.pathname || "") || window.__ybIsAdmin === true);
  if (isInstalled || dismissed || onAdmin || storeLive || (typeof window !== "undefined" && isNative())) {
    return null;
  }

  // Only show if browser emitted install prompt or if on iOS Safari
  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem('pwa_prompt_dismissed_at', String(Date.now()));
    } catch (e) { ignored("PWAInstallPrompt:dismiss", e); }
  };

  const handleAction = () => {
    if (isIOS) {
      setShowIOSModal(true);
    } else {
      install().then((r) => { if (r === 'failed') setShowIOSModal(true); });
    }
  };

  return (
    <>
      <div className={`w-full bg-gradient-to-r from-violet-900 via-[#7C3AED] to-[#6D28D9] text-white px-4 py-2.5 shadow-md flex items-center justify-between gap-3 text-xs sm:text-sm z-40 ${className}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0">
            <Smartphone size={16} className="text-white" />
          </div>
          <div className="truncate">
            <div className="font-bold tracking-tight">Install Ybex Mobile App</div>
            <div className="text-[11px] text-white/80 truncate">Opens full-screen, straight from your home screen</div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleAction}
            className="px-3.5 py-1.5 rounded-lg bg-white text-[#7C3AED] font-bold text-xs hover:bg-white/90 active:scale-95 transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
          >
            <Download size={13} className="stroke-[2.5]" />
            <span>Install</span>
          </button>
          <button
            onClick={handleDismiss}
            aria-label="Dismiss banner" /* v332: 40px tap target */
            className="w-10 h-10 -mr-2 rounded-lg hover:bg-white/10 flex items-center justify-center text-white/80 hover:text-white transition-colors cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      </div>

      {/* Session 42: browser-aware steps (iPhone Chrome too) — src/lib/installGuide.js */}
      <InstallGuideSheet open={showIOSModal} onClose={() => setShowIOSModal(false)} />
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// v378 (Ravi: "website pe aate hi 1-2 second baad ek popup — seedha Install / Add to Home Screen, lambi instructions
// nahi; landing pe scroll karte waqt wapas 'Download now' ki patti"). Until Ybex is on the Play Store / App Store:
//  • Android Chrome / Samsung / Edge: the popup's "Install" button opens the phone's own one-tap install box.
//  • iPhone: no website can add itself to the Home Screen (Apple allows only Share → Add to Home Screen), so the popup
//    shows ONE picture-line with the real Share icon and an arrow pointing at it — not a numbered list.
//  • Instagram / Facebook in-app browser: one line "open in browser".
//  • Never inside the installed app or the Play/App Store app, never on desktop, never on admin / sign-in screens;
//    closed → not shown again for 3 days; installed → never again.
// When the store apps are live, point INSTALL_STORE_URL at the store link and the same popup / bar open the store.
export const INSTALL_STORE_URL = { android: "", ios: "" }; // fill when the apps are on Play Store / App Store
const POPUP_KEY = "ybex_install_popup_closed_at";
// v388 (QA: the sheet covered the bottom of every legal / help page on the first visit): not on info / legal / help pages; shown after 30 s on the
// first page of a visit, or after 2 s once the visitor opened a 2nd page.
// v408 (Ravi 5 Nov, QA: on the ad pages the sheet covered "register" and sent Instagram visitors off to Chrome — they never
// came back): only for SIGNED-IN people, on the app's own pages, never on the landing / offer / challenge pages and never
// inside the Instagram / Facebook in-app browser. The lead is already saved by the time it shows.
const POPUP_PAGES = /^\/(dashboard|explore|campaigns|collabs|earnings|creator\/|brand\/dashboard|ugc-orders)/;
export const NEVER_POPUP_PAGES = /^\/($|offer|challenge|app(\/|$)|login|signup|blog)/;
const signedIn = () => { try { return Boolean(localStorage.getItem("ybex_token")); } catch { return false; } };
export function installPopupAllowed(path, { inApp = false, hasSession = false } = {}) {
  return hasSession && !inApp && !NEVER_POPUP_PAGES.test(String(path || "")) && POPUP_PAGES.test(String(path || ""));
}
const popupClosedRecently = () => { try { const t = Number(localStorage.getItem(POPUP_KEY) || 0); return t > 0 && Date.now() - t < 3 * 24 * 3600 * 1000; } catch { return false; } };
const isPhone = () => typeof window !== "undefined" && (window.innerWidth || 1024) < 768;

// v378 (Ravi: "install button mein glossy finish, shine thodi thodi der mein ghoomta rahe"): a light sweep every 3 s.
const SHINE_CSS = "@keyframes ybShine{0%,70%{transform:translateX(-120%) skewX(-20deg)}100%{transform:translateX(320%) skewX(-20deg)}}"
  + ".yb-shine{position:relative;overflow:hidden;background-image:linear-gradient(180deg,rgba(255,255,255,.28) 0%,rgba(255,255,255,0) 52%),linear-gradient(90deg,#8B5CF6,#7C3AED)!important}"
  + ".yb-shine::after{content:'';position:absolute;top:0;bottom:0;left:0;width:38%;background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.55),rgba(255,255,255,0));animation:ybShine 3s ease-in-out infinite;pointer-events:none}"
  + "@media (prefers-reduced-motion: reduce){.yb-shine::after{animation:none;display:none}}";

function ShareIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#0A84FF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ display: "inline-block", verticalAlign: "-3px" }}>
      <path d="M12 3v12" /><path d="M7.5 7.5L12 3l4.5 4.5" /><path d="M5 11v8a2 2 0 002 2h10a2 2 0 002-2v-8" />
    </svg>
  );
}

function useInstallOffer() {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const plat = React.useMemo(() => (typeof navigator !== "undefined" ? detectPlatform() : { desktop: true }), []);
  const storeUrl = plat.android ? INSTALL_STORE_URL.android : plat.ios ? INSTALL_STORE_URL.ios : "";
  const can = !isInstalled && !(typeof window !== "undefined" && isNative()) && !plat.desktop;
  return { plat, can, isInstallable, install, storeUrl };
}

export function InstallPopup() {
  const { plat, can: canPwa, isInstallable, install, storeUrl } = useInstallOffer();
  // v487: once the real app is in the store for this phone, the "install the web app" popup steps aside (StoreAppPopup)
  const storeLiveHere = useStoreLiveOnThisPhone();
  const can = canPwa && !storeLiveHere;
  const [open, setOpen] = useState(false);
  const [guide, setGuide] = useState(false);
  // v426: follow the page with the router instead of checking the address every second.
  const path = useLocation().pathname;
  React.useEffect(() => {
    if (!can || !isPhone() || popupClosedRecently() || !installPopupAllowed(path, { inApp: plat.browser === "inapp", hasSession: signedIn() })) return undefined;
    let views = 1;
    try { views = Number(sessionStorage.getItem("yb_inst_views") || 0) + 1; sessionStorage.setItem("yb_inst_views", String(views)); } catch { /* private mode */ }
    // v415: never on top of another popup (Terms, quick actions, promo, Eva…) — wait and try again (up to ~1 min).
    let t;
    let tries = 0;
    const tryOpen = () => {
      // v455: also wait while any sheet / full screen is open (it opened over Explore's "Confirm on map" and ate the taps)
      if (window.__ybFullScreenAsk || window.__ybPromoShown || sheetsInHistory().length > 0 || document.querySelector('[aria-modal="true"],[data-popup-open="true"],[role="dialog"]')) {
        tries += 1;
        if (tries < 20) t = setTimeout(tryOpen, 3000);
        return;
      }
      setOpen(true);
    };
    t = setTimeout(tryOpen, views >= 2 ? 2000 : 30000);
    return () => clearTimeout(t);
  }, [can, path]);
  const [leaving, setLeaving] = useState(false); // v415: fade out instead of vanishing
  React.useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") close(); }; // v415
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useBackToClose(Boolean(open && can && !leaving), () => close()); // v456 (Back review): phone Back closes it instead of putting the app away
  if (!open || !can) return null;
  const close = () => {
    try { localStorage.setItem(POPUP_KEY, String(Date.now())); } catch { /* private mode */ }
    setLeaving(true);
    setTimeout(() => { setOpen(false); setLeaving(false); }, 200);
  };
  const android = plat.android && plat.browser !== "inapp";
  const iosSafariLike = plat.ios && plat.browser !== "inapp";
  const doInstall = () => {
    if (storeUrl) { window.location.href = storeUrl; return; }
    install().then((r) => { if (r === "accepted") close(); else if (r === "failed") setGuide(true); });
  };
  return (
    <>
      <div role="dialog" aria-modal="true" aria-label="Get the Ybex app" data-testid="install-popup"
        onClick={close}
        style={{ position: "fixed", inset: 0, zIndex: 2990, background: "rgba(10,8,20,.45)", display: "flex", alignItems: "flex-end", justifyContent: "center", animation: "ybInstFade .25s ease", opacity: leaving ? 0 : 1, transition: "opacity .2s ease" /* v415 */ }}>
        <style>{SHINE_CSS}</style>
        <style>{"@keyframes ybInstFade{from{opacity:0}to{opacity:1}}@keyframes ybInstUp{from{transform:translateY(40px)}to{transform:none}}@keyframes ybInstBob{0%,100%{transform:translateY(0)}50%{transform:translateY(6px)}}"}</style>
        <div onClick={(e) => e.stopPropagation()}
          style={{ width: "100%", maxWidth: 440, background: "#fff", borderRadius: "26px 26px 0 0", padding: "22px 20px calc(18px + env(safe-area-inset-bottom, 0px))", fontFamily: "'DM Sans', sans-serif", animation: "ybInstUp .32s cubic-bezier(.2,.8,.2,1)", position: "relative", transform: leaving ? "translateY(100%)" : "none", transition: "transform .2s cubic-bezier(.4,0,1,1)" /* v426: slides down when closed */ }}>
          <button type="button" onClick={close} aria-label="Close" style={{ position: "absolute", top: 10, right: 10, width: 40, height: 40, border: "none", background: "transparent", color: "#8A8799", fontSize: 22, cursor: "pointer" }}>×</button>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <img src="/pwa-192x192.png" alt="" width="56" height="56" style={{ borderRadius: 14, boxShadow: "0 6px 16px rgba(124,58,237,.25)" }} />
            <div>
              <div style={{ font: "800 18px/1.2 'DM Sans',sans-serif", color: "#0A0A0A" }}>Get the Ybex app</div>
              <div style={{ font: "500 13px/1.4 'DM Sans',sans-serif", color: "#5F6672", marginTop: 2 }}>Faster, full-screen · deal alerts · Free</div>
            </div>
          </div>

          {(android || storeUrl) && (
            <button type="button" onClick={doInstall} data-testid="install-popup-install" className="yb-shine"
              style={{ marginTop: 18, width: "100%", height: 52, borderRadius: 16, border: "none", background: "#7C3AED", color: "#fff", font: "800 16px 'DM Sans',sans-serif", boxShadow: "0 10px 22px -10px rgba(124,58,237,.9)", cursor: "pointer" }}>
              {storeUrl ? "Download the app" : isInstallable ? "Install Ybex" : "Install Ybex"}
            </button>
          )}

          {iosSafariLike && !storeUrl && (
            <div data-testid="install-popup-ios" style={{ marginTop: 16, padding: "14px 14px", borderRadius: 16, background: "#F5F0FF", font: "600 14.5px/1.5 'DM Sans',sans-serif", color: "#1F1B2E", textAlign: "center" }}>
              Tap <ShareIcon /> then <b>“Add to Home Screen”</b>
              <div style={{ marginTop: 6, font: "500 12px 'DM Sans',sans-serif", color: "#5F6672" }}>{plat.browser === "chrome" ? "Share is at the top right of Chrome" : "Share is in Safari's bar below"}</div>
            </div>
          )}

          {plat.browser === "inapp" && (
            <div style={{ marginTop: 16, padding: "14px", borderRadius: 16, background: "#F5F0FF", font: "600 14px/1.5 'DM Sans',sans-serif", color: "#1F1B2E", textAlign: "center" }}>
              Tap <b>{plat.ios ? "•••" : "⋮"}</b> at the top → <b>Open in {plat.ios ? "Safari" : "Chrome"}</b> to install Ybex
            </div>
          )}

          <button type="button" onClick={close} style={{ marginTop: 10, width: "100%", height: 40, border: "none", background: "transparent", color: "#8A8799", font: "600 13.5px 'DM Sans',sans-serif", cursor: "pointer" }}>Not now</button>
        </div>
        {/* iPhone Safari: an arrow bouncing toward the Share button in the bottom bar */}
        {iosSafariLike && plat.browser === "safari" && !storeUrl && (
          <div aria-hidden="true" style={{ position: "fixed", left: "50%", bottom: 6, marginLeft: -14, zIndex: 2991, animation: "ybInstBob 1s ease-in-out infinite", pointerEvents: "none" }}>
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v15" /><path d="M6 13l6 6 6-6" /></svg>
          </div>
        )}
      </div>
      <InstallGuideSheet open={guide} onClose={() => { setGuide(false); close(); }} />
    </>
  );
}

/** v378: landing page — floating "Download the app" pill once the visitor has scrolled a bit (phones only). */
export function LandingInstallBar() {
  const { plat, can: canPwa, install, storeUrl } = useInstallOffer();
  const storeLiveHere = useStoreLiveOnThisPhone(); // v487: the store top banner takes over
  const can = canPwa && !storeLiveHere;
  const [show, setShow] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [guide, setGuide] = useState(false);
  React.useEffect(() => {
    // the phone landing scrolls inside its own box (div.m-x), not the window — listen to every scroll
    const on = (e) => {
      const t = e && e.target;
      const y = !t || t === document || t === document.documentElement ? window.scrollY : (t.scrollTop || 0);
      setShow(y > 500);
    };
    window.addEventListener("scroll", on, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", on, { capture: true });
  }, []);
  if (!can || hidden || !show || !isPhone()) return null;
  const tap = () => {
    if (storeUrl) { window.location.href = storeUrl; return; }
    if (plat.android && plat.browser !== "inapp") install().then((r) => { if (r === "failed") setGuide(true); });
    else setGuide(true);
  };
  return (
    <>
      <div data-testid="landing-install-bar" style={{ position: "fixed", left: 12, right: 12, bottom: "calc(12px + env(safe-area-inset-bottom, 0px))", zIndex: 60, display: "flex", alignItems: "center", gap: 10, padding: "10px 10px 10px 12px", borderRadius: 18, background: "#17122B", color: "#fff", boxShadow: "0 14px 30px -12px rgba(15,11,31,.55)", fontFamily: "'DM Sans', sans-serif" }}>
        <img src="/pwa-192x192.png" alt="" width="36" height="36" style={{ borderRadius: 10 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ font: "800 14px/1.2 'DM Sans',sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Download the Ybex app</div>
          <div style={{ font: "500 11.5px/1.3 'DM Sans',sans-serif", color: "rgba(255,255,255,.7)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>Free · brand deals on your phone</div>
        </div>
        <style>{SHINE_CSS}</style>
        <button type="button" onClick={tap} className="yb-shine" style={{ flexShrink: 0, height: 38, padding: "0 16px", borderRadius: 12, border: "none", background: "#7C3AED", color: "#fff", font: "800 13.5px 'DM Sans',sans-serif", cursor: "pointer" }}>{plat.android ? "Install" : "Get app"}</button>
        <button type="button" onClick={() => setHidden(true)} aria-label="Close" style={{ width: 32, height: 38, border: "none", background: "transparent", color: "rgba(255,255,255,.6)", fontSize: 20, cursor: "pointer" }}>×</button>
      </div>
      <InstallGuideSheet open={guide} onClose={() => setGuide(false)} />
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// v487 (Ravi: "web band karenge — sabko app pe shift karo"; design handoff "App Download Prompts", 26 Nov).
//  1. Top banner — mobile website, logged-out visitors: always on top, can't be closed, pushes the page down.
//  2. Bottom sheet — mobile web app, logged-in users: once per visit; "Not now" = this visit only (count kept for the
//     later "final reminder" popup). After WEB_CLOSES_AT there is no "Not now".
// Android → Play Store (PLAY_STORE_LIVE=true). iPhone → App Store (APP_STORE_URL). Desktop, admin and the real app:
// nothing. Colours / type / copy exactly as the handoff.
// ---------------------------------------------------------------------------------------------------------------
const SVG_URL = (x) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(x)}`;
const YB_ICON = SVG_URL("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 1024 1024\"><defs><linearGradient id=\"bg\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0\" stop-color=\"#9B00FF\"></stop><stop offset=\"0.3\" stop-color=\"#7E00DC\"></stop><stop offset=\"0.6\" stop-color=\"#6200B4\"></stop><stop offset=\"1\" stop-color=\"#2E0066\"></stop></linearGradient></defs><rect width=\"1024\" height=\"1024\" rx=\"230\" fill=\"url(#bg)\"></rect><g transform=\"translate(-309 216) scale(0.64)\" fill=\"#fff\"><polygon points=\"626,305 706,305 792,449 878,305 953,305 827,515 827,630 752,630 752,514\"></polygon><rect x=\"979\" y=\"286\" width=\"73\" height=\"344\"></rect><path fill-rule=\"evenodd\" d=\"M1150 377a101 128 0 1 1 0 256a101 128 0 1 1 0-256zM1115 436a63 69 0 1 0 0 138a63 69 0 1 0 0-138z\"></path><g transform=\"translate(1419 504) rotate(-45) scale(.67)\"><path d=\"M-155 0H196M155 0A155 155 0 1 0 127 89\" fill=\"none\" stroke=\"#fff\" stroke-width=\"92\"></path></g><polygon points=\"1558,380 1639,380 1692,452 1746,380 1823,380 1730,503 1827,630 1744,630 1690,554 1633,630 1554,630 1650,504\"></polygon><circle cx=\"1889\" cy=\"588\" r=\"50\"></circle></g></svg>");
const PLAY_BADGE = SVG_URL("<svg id=\"svg51\" version=\"1.1\" viewBox=\"0 0 180 53.333\" xml:space=\"preserve\" xmlns=\"http://www.w3.org/2000/svg\" width=\"100%\" height=\"100%\" xmlns:c2pa=\"http://c2pa.org/manifest\"><path id=\"path11\" d=\"m173.33 53.333h-166.66c-3.6666 0-6.6665-2.9999-6.6665-6.6665v-39.999c0-3.6666 2.9999-6.6665 6.6665-6.6665h166.66c3.6666 0 6.6665 2.9999 6.6665 6.6665v39.999c0 3.6666-2.9999 6.6665-6.6665 6.6665\" fill=\"#100f0d\" stroke-width=\".13333\"></path><path id=\"path13\" d=\"m173.33 1e-3h-166.66c-3.6666 0-6.6665 2.9999-6.6665 6.6665v39.999c0 3.6666 2.9999 6.6665 6.6665 6.6665h166.66c3.6666 0 6.6665-2.9999 6.6665-6.6665v-39.999c0-3.6666-2.9999-6.6665-6.6665-6.6665zm0 1.0661c3.0879 0 5.5999 2.5125 5.5999 5.6004v39.999c0 3.0879-2.5119 5.6004-5.5999 5.6004h-166.66c-3.0879 0-5.5993-2.5125-5.5993-5.6004v-39.999c0-3.0879 2.5114-5.6004 5.5993-5.6004h166.66\" fill=\"#a2a2a1\" stroke-width=\".13333\"></path><path id=\"path35\" d=\"m142.58 40h2.4879v-16.669h-2.4879zm22.409-10.664-2.8519 7.2264h-0.0853l-2.9599-7.2264h-2.6799l4.4399 10.1-2.5319 5.6185h2.5946l6.8412-15.718zm-14.11 8.7706c-0.81331 0-1.9506-0.40786-1.9506-1.4156 0-1.2865 1.416-1.7797 2.6373-1.7797 1.0933 0 1.6093 0.23546 2.2733 0.55732-0.19333 1.5442-1.5226 2.6379-2.9599 2.6379zm0.30133-9.1352c-1.8013 0-3.6666 0.79371-4.4386 2.5521l2.208 0.92184c0.47198-0.92184 1.3506-1.2218 2.2733-1.2218 1.2866 0 2.5946 0.77131 2.6159 2.1442v0.17133c-0.45066-0.25733-1.416-0.64318-2.5946-0.64318-2.3813 0-4.8039 1.3077-4.8039 3.7524 0 2.2302 1.952 3.6671 4.1386 3.6671 1.672 0 2.5959-0.75054 3.1732-1.6301h0.0867v1.2874h2.4026v-6.391c0-2.9593-2.2106-4.6103-5.0612-4.6103zm-15.376 2.3937h-3.5386v-5.7133h3.5386c1.86 0 2.9159 1.5396 2.9159 2.8566 0 1.2917-1.056 2.8567-2.9159 2.8567zm-0.064-8.0337h-5.9614v16.669h2.4869v-6.3149h3.4746c2.7573 0 5.4679-1.9958 5.4679-5.1765 0-3.1801-2.7106-5.1769-5.4679-5.1769zm-32.507 14.778c-1.7188 0-3.1573-1.4396-3.1573-3.415 0-1.9984 1.4385-3.4583 3.1573-3.4583 1.6969 0 3.0286 1.46 3.0286 3.4583 0 1.9754-1.3317 3.415-3.0286 3.415zm2.8567-7.8403h-0.086c-0.55826-0.66572-1.6328-1.2672-2.9853-1.2672-2.8359 0-5.4348 2.4921-5.4348 5.6925 0 3.1786 2.5989 5.6488 5.4348 5.6488 1.3525 0 2.427-0.6016 2.9853-1.2885h0.086v0.81558c0 2.1703-1.1598 3.3296-3.0286 3.3296-1.5245 0-2.4697-1.0953-2.8567-2.0188l-2.1691 0.90206c0.62238 1.503 2.2759 3.351 5.0259 3.351 2.9218 0 5.392-1.7188 5.392-5.9077v-10.181h-2.3634zm4.0822 9.7304h2.4906v-16.669h-2.4906zm6.164-5.4988c-0.0641-2.1911 1.6978-3.3078 2.9645-3.3078 0.98851 0 1.8254 0.49425 2.1057 1.2026zm7.7326-1.8906c-0.47238-1.2666-1.9114-3.6082-4.8541-3.6082-2.9218 0-5.3488 2.2983-5.3488 5.6707 0 3.1791 2.4062 5.6707 5.6275 5.6707 2.5989 0 4.1031-1.589 4.7264-2.513l-1.9333-1.289c-0.64465 0.94531-1.5249 1.5682-2.7931 1.5682-1.2666 0-2.1692-0.58012-2.7483-1.7186l7.5815-3.1359zm-60.409-1.8682v2.4057h5.7565c-0.17186 1.3532-0.62292 2.3411-1.3104 3.0286-0.83798 0.83745-2.1483 1.7614-4.4462 1.7614-3.5443 0-6.315-2.8567-6.315-6.4009s2.7707-6.4013 6.315-6.4013c1.9118 0 3.3077 0.75198 4.3388 1.7186l1.6974-1.6973c-1.4396-1.3745-3.351-2.427-6.0362-2.427-4.8552 0-8.9363 3.9524-8.9363 8.807 0 4.8541 4.0811 8.8066 8.9363 8.8066 2.6202 0 4.5967-0.85932 6.143-2.4702 1.5896-1.5896 2.0838-3.8234 2.0838-5.628 0-0.55785-0.04333-1.0734-0.1292-1.5032zm14.772 7.3675c-1.7188 0-3.201-1.4177-3.201-3.4368 0-2.0406 1.4822-3.4364 3.201-3.4364 1.7181 0 3.2003 1.3958 3.2003 3.4364 0 2.0191-1.4822 3.4368-3.2003 3.4368zm0-9.1075c-3.137 0-5.6927 2.3842-5.6927 5.6707 0 3.265 2.5557 5.6707 5.6927 5.6707 3.1358 0 5.692-2.4057 5.692-5.6707 0-3.2865-2.5562-5.6707-5.692-5.6707zm12.417 9.1075c-1.7176 0-3.2003-1.4177-3.2003-3.4368 0-2.0406 1.4828-3.4364 3.2003-3.4364 1.7188 0 3.2005 1.3958 3.2005 3.4364 0 2.0191-1.4817 3.4368-3.2005 3.4368zm0-9.1075c-3.1358 0-5.6915 2.3842-5.6915 5.6707 0 3.265 2.5557 5.6707 5.6915 5.6707 3.137 0 5.6927-2.4057 5.6927-5.6707 0-3.2865-2.5557-5.6707-5.6927-5.6707\" fill=\"#fff\" stroke-width=\".13333\"></path><path id=\"path37\" d=\"m27.622 25.899-14.194 15.066c5.34e-4 0.0031 0.0016 0.0057 0.0021 0.0089 0.43532 1.636 1.9296 2.8406 3.703 2.8406 0.70892 0 1.3745-0.19166 1.9453-0.52812l0.04533-0.02656 15.978-9.22-7.479-8.141\" fill=\"#eb3131\" stroke-width=\".13333\"></path><path id=\"path39\" d=\"m41.983 23.334-0.0136-0.0093-6.8982-3.999-7.7717 6.9156 7.7987 7.7977 6.8618-3.9592c1.203-0.64945 2.0197-1.9177 2.0197-3.3802 0-1.452-0.80571-2.7139-1.9968-3.3655\" fill=\"#f6b60b\" stroke-width=\".13333\"></path><path id=\"path41\" d=\"m13.426 12.37c-0.08533 0.31466-0.13018 0.64425-0.13018 0.98651v26.623c0 0.34162 0.04432 0.67233 0.13072 0.98587l14.684-14.681-14.684-13.914\" fill=\"#5778c5\" stroke-width=\".13333\"></path><path id=\"path43\" d=\"m27.727 26.668 7.3473-7.3451-15.96-9.2534c-0.58012-0.34746-1.2572-0.54799-1.9817-0.54799-1.7734 0-3.2697 1.2068-3.7051 2.8447-5.34e-4 0.0016-5.34e-4 0.0027-5.34e-4 0.0041l14.3 14.298\" fill=\"#3bad49\" stroke-width=\".13333\"></path><path id=\"path33\" d=\"m63.193 13.042h-3.8895v0.96251h2.9146c-0.0792 0.78545-0.39172 1.4021-0.91878 1.85-0.52705 0.44799-1.2 0.67292-1.9958 0.67292-0.87291 0-1.6125-0.30413-2.2186-0.90824-0.59385-0.61665-0.89584-1.3792-0.89584-2.2979 0-0.91864 0.30199-1.6812 0.89584-2.2978 0.60612-0.60412 1.3457-0.90624 2.2186-0.90624 0.44799 0 0.87504 0.07707 1.2666 0.24586 0.39172 0.16866 0.70625 0.40412 0.95211 0.70625l0.73958-0.73958c-0.33546-0.38132-0.76038-0.67292-1.2876-0.88544-0.52705-0.21253-1.077-0.31453-1.6708-0.31453-1.1645 0-2.1519 0.40412-2.9582 1.2104-0.80625 0.80825-1.2104 1.8041-1.2104 2.9811 0 1.177 0.40412 2.175 1.2104 2.9813 0.80625 0.80611 1.7937 1.2104 2.9582 1.2104 1.2229 0 2.1979-0.39172 2.9479-1.1876 0.66038-0.66238 0.99784-1.5582 0.99784-2.679 0-0.1896-0.02293-0.39172-0.05627-0.60425zm1.5068-3.7332v8.0249h4.6852v-0.98544h-3.654v-2.5457h3.2958v-0.96251h-3.2958v-2.5437h3.654v-0.98758zm11.255 0.98758v-0.98758h-5.5145v0.98758h2.2417v7.0373h1.0312v-7.0373zm4.9925-0.98758h-1.0312v8.0249h1.0312zm6.8066 0.98758v-0.98758h-5.5144v0.98758h2.2415v7.0373h1.0312v-7.0373zm10.406 0.05626c-0.79585-0.81877-1.7708-1.2229-2.9354-1.2229-1.1666 0-2.1415 0.40412-2.9374 1.2104-0.79585 0.79585-1.1874 1.7937-1.1874 2.9811s0.39159 2.1854 1.1874 2.9813c0.79585 0.80611 1.7708 1.2104 2.9374 1.2104 1.1541 0 2.1395-0.40426 2.9354-1.2104 0.79585-0.79585 1.1874-1.7938 1.1874-2.9813 0-1.177-0.39159-2.1729-1.1874-2.9686zm-5.1332 0.67078c0.59372-0.60412 1.3229-0.90624 2.1978-0.90624 0.87291 0 1.6021 0.30213 2.1854 0.90624 0.59372 0.59372 0.88531 1.3686 0.88531 2.2978 0 0.93131-0.29159 1.7041-0.88531 2.2979-0.58332 0.60412-1.3125 0.90824-2.1854 0.90824-0.87491 0-1.6041-0.30413-2.1978-0.90824-0.58132-0.60625-0.87291-1.3666-0.87291-2.2979 0-0.92918 0.29159-1.6916 0.87291-2.2978zm8.7706 1.3125-0.0437-1.548h0.0437l4.0791 6.5457h1.077v-8.0249h-1.0312v4.6957l0.0437 1.548h-0.0437l-3.8999-6.2437h-1.2562v8.0249h1.0312z\" fill=\"#fff\" stroke=\"#fff\" stroke-miterlimit=\"10\" stroke-width=\".26666\"></path><metadata><c2pa:manifest>AAAWgmp1bWIAAAAeanVtZGMycGEAEQAQgAAAqgA4m3EDYzJwYQAAABZcanVtYgAAAEdqdW1kYzJtYQARABCAAACqADibcQN1cm46YzJwYTpkMmNiMjk5ZC0zMDlkLTQzMzctOTI0Ni1hYTEwYjAyYTRhNTgAAAADl2p1bWIAAAApanVtZGMyYXMAEQAQgAAAqgA4m3EDYzJwYS5hc3NlcnRpb25zAAAAALxqdW1iAAAARGp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuaW5ncmVkaWVudC52MwAAAAAYYzJzaC+g1lykRSQqx++gYich9tcAAABwY2JvcqNpZGM6Zm9ybWF0bWltYWdlL3N2Zyt4bWxqaW5zdGFuY2VJRHgseG1wOmlpZDpiZGMwNDE4Yi05NWViLTRkYWMtYTk3My0wNGJkZGI3OTg4OWVscmVsYXRpb25zaGlwaHBhcmVudE9mAAAB4mp1bWIAAABBanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5hY3Rpb25zLnYyAAAAABhjMnNouBo3+8kfC4oB856q5greeQAAAZljYm9yomdhY3Rpb25zgqJmYWN0aW9ua2MycGEub3BlbmVkanBhcmFtZXRlcnOha2luZ3JlZGllbnRzgaJjdXJseC1zZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmluZ3JlZGllbnQudjNkaGFzaFgghLVJTd/cvhjcXbVBGmsFM+a2nJKgrzsH+c0WYyKJesSkZmFjdGlvbngdY29tLmFudGhyb3BpYy5jbGF1ZGUucHJvdmlkZWRqcGFyYW1ldGVyc6F4H2NvbS5hbnRocm9waWMub3JpZ2luLWNvbmZpZGVuY2VndW5rbm93bmtkZXNjcmlwdGlvbnhmQ2xhdWRlIHByb3ZpZGVkIHRoaXMgZmlsZSBhdCB0aGUgcmVxdWVzdCBvZiBhIHVzZXIgYW5kIG1heSBoYXZlIGNyZWF0ZWQgb3IgbW9kaWZpZWQgdGhlIGZpbGUgY29udGVudHMubXNvZnR3YXJlQWdlbnShZG5hbWVmQ2xhdWRlcmFsbEFjdGlvbnNJbmNsdWRlZPUAAADIanVtYgAAAEBqdW1kY2JvcgARABCAAACqADibcRNjMnBhLmhhc2guZGF0YQAAAAAYYzJzaGUATLJ7n9zcC7piMfZGKDIAAACAY2JvcqVjYWxnZnNoYTI1NmNwYWRMAAAAAAAAAAAAAAAAZGhhc2hYIOWT5XkrgWHYFLNYbDnxwUSUvE+hAyNvsRptWmp7l23HZG5hbWVuanVtYmYgbWFuaWZlc3RqZXhjbHVzaW9uc4GiZXN0YXJ0GRrgZmxlbmd0aBkeBAAAAj5qdW1iAAAAJ2p1bWRjMmNsABEAEIAAAKoAOJtxA2MycGEuY2xhaW0udjIAAAACD2Nib3KlY2FsZ2ZzaGEyNTZpc2lnbmF0dXJleE1zZWxmI2p1bWJmPS9jMnBhL3VybjpjMnBhOmQyY2IyOTlkLTMwOWQtNDMzNy05MjQ2LWFhMTBiMDJhNGE1OC9jMnBhLnNpZ25hdHVyZWppbnN0YW5jZUlEeCx4bXA6aWlkOjRiZmM3YTYyLTY1NDgtNDNlMC1hMmI0LTA2MTkzNTExZGM5ZXJjcmVhdGVkX2Fzc2VydGlvbnODomN1cmx4LXNlbGYjanVtYmY9YzJwYS5hc3NlcnRpb25zL2MycGEuaW5ncmVkaWVudC52M2RoYXNoWCCEtUlN39y+GNxdtUEaawUz5rackqCvOwf5zRZjIol6xKJjdXJseCpzZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmFjdGlvbnMudjJkaGFzaFggTSV02L/UByx6UakWDtPq7tB5F1TVVZEjPYcBGdz0UEqiY3VybHgpc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5oYXNoLmRhdGFkaGFzaFggqa9Qe8HB+Xza6EmZ+NhJq5F7Du4GQGoUzxkbwcanyPp0Y2xhaW1fZ2VuZXJhdG9yX2luZm+jZG5hbWVvQW50aHJvcGljIEZpbGVzZ3ZlcnNpb25lMS4wLjBrc3BlY1ZlcnNpb25lMi40LjAAABA4anVtYgAAAChqdW1kYzJjcwARABCAAACqADibcQNjMnBhLnNpZ25hdHVyZQAAABAIY2JvctKEWQISogEmGCFZAgowggIGMIIBjaADAgECAhRA5aAK7sI50L64g/oGQgU9Z1UTADAKBggqhkjOPQQDAzBJMRcwFQYDVQQKEw5BbnRocm9waWMsIFBCQzEuMCwGA1UEAxMlQW50aHJvcGljIENvbnRlbnQgQ3JlZGVudGlhbHMgUm9vdCBDQTAeFw0yNjA4MDcxODQzNTZaFw0yODA4MDYxOTQzNTZaMEQxFzAVBgNVBAoTDkFudGhyb3BpYywgUEJDMSkwJwYDVQQDEyBBbnRocm9waWMgQ2xhdWRlIENvbnRlbnQgU2lnbmluZzBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABJh6CmvLUBgFFNU0vUKlOVtE6djd17L5SuwX0LemFisBM3dkd/3cyjxFA3Qo5S46fX0/ihY0VZ7mfb9KF703t5OjWDBWMA4GA1UdDwEB/wQEAwIHgDAVBgNVHSUEDjAMBgorBgEEAYPoXgIBMAwGA1UdEwEB/wQCMAAwHwYDVR0jBBgwFoAUzlHiBIFOZFsj+OPEz5o+nMHXXMIwCgYIKoZIzj0EAwMDZwAwZAIwMXMdFJ4BetLLVY7ORuE9noqbbAZOZn/aArXyTwFAZfKrPzxF2vPoJNf1+UCdg1XGAjBwX1zd9WGqYkqmL5SFqw1QySjr1zJfpJM9+1rdDwSPLMOPOjKuiXjoU/pUUeG9RwmhY3BhZFkNngAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPZYQGKS2rfj6p3YRsjVe30uWeBoxYcKDHNRWSNFPBC3z+PyAT7li/woucnW/M603oZ+dKf5P1Lwj8g75jpHgJ67JWw=</c2pa:manifest></metadata></svg>");
const APPLE_BADGE = SVG_URL("<svg version=\"1.1\" id=\"US_UK_Download_on_the\" xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" x=\"0px\" y=\"0px\" viewBox=\"0 0 135 40\" enable-background=\"new 0 0 135 40\" xml:space=\"preserve\" width=\"100%\" height=\"100%\" xmlns:c2pa=\"http://c2pa.org/manifest\"><g><path fill=\"#A6A6A6\" d=\"M130.197,40H4.729C2.122,40,0,37.872,0,35.267V4.726C0,2.12,2.122,0,4.729,0h125.468 C132.803,0,135,2.12,135,4.726v30.541C135,37.872,132.803,40,130.197,40L130.197,40z\"></path><path d=\"M134.032,35.268c0,2.116-1.714,3.83-3.834,3.83H4.729c-2.119,0-3.839-1.714-3.839-3.83V4.725 c0-2.115,1.72-3.835,3.839-3.835h125.468c2.121,0,3.834,1.72,3.834,3.835L134.032,35.268L134.032,35.268z\"></path><g><g><path fill=\"#FFFFFF\" d=\"M30.128,19.784c-0.029-3.223,2.639-4.791,2.761-4.864c-1.511-2.203-3.853-2.504-4.676-2.528 c-1.967-0.207-3.875,1.177-4.877,1.177c-1.022,0-2.565-1.157-4.228-1.123c-2.14,0.033-4.142,1.272-5.24,3.196 c-2.266,3.923-0.576,9.688,1.595,12.859c1.086,1.553,2.355,3.287,4.016,3.226c1.625-0.067,2.232-1.036,4.193-1.036 c1.943,0,2.513,1.036,4.207,0.997c1.744-0.028,2.842-1.56,3.89-3.127c1.255-1.78,1.759-3.533,1.779-3.623 C33.507,24.924,30.161,23.647,30.128,19.784z\"></path><path fill=\"#FFFFFF\" d=\"M26.928,10.306c0.874-1.093,1.472-2.58,1.306-4.089c-1.265,0.056-2.847,0.875-3.758,1.944 c-0.806,0.942-1.526,2.486-1.34,3.938C24.557,12.205,26.016,11.382,26.928,10.306z\"></path></g></g><g><path fill=\"#FFFFFF\" d=\"M53.645,31.504h-2.271l-1.244-3.909h-4.324l-1.185,3.909h-2.211l4.284-13.308h2.646L53.645,31.504z M49.755,25.955L48.63,22.48c-0.119-0.355-0.342-1.191-0.671-2.507h-0.04c-0.131,0.566-0.342,1.402-0.632,2.507l-1.105,3.475 H49.755z\"></path><path fill=\"#FFFFFF\" d=\"M64.662,26.588c0,1.632-0.441,2.922-1.323,3.869c-0.79,0.843-1.771,1.264-2.942,1.264 c-1.264,0-2.172-0.454-2.725-1.362h-0.04v5.055h-2.132V25.067c0-1.026-0.027-2.079-0.079-3.159h1.875l0.119,1.521h0.04 c0.711-1.146,1.79-1.718,3.238-1.718c1.132,0,2.077,0.447,2.833,1.342C64.284,23.949,64.662,25.127,64.662,26.588z M62.49,26.666 c0-0.934-0.21-1.704-0.632-2.31c-0.461-0.632-1.08-0.948-1.856-0.948c-0.526,0-1.004,0.176-1.431,0.523 c-0.428,0.35-0.708,0.807-0.839,1.373c-0.066,0.264-0.099,0.48-0.099,0.65v1.6c0,0.698,0.214,1.287,0.642,1.768 s0.984,0.721,1.668,0.721c0.803,0,1.428-0.31,1.875-0.928C62.266,28.496,62.49,27.68,62.49,26.666z\"></path><path fill=\"#FFFFFF\" d=\"M75.699,26.588c0,1.632-0.441,2.922-1.324,3.869c-0.789,0.843-1.77,1.264-2.941,1.264 c-1.264,0-2.172-0.454-2.724-1.362H68.67v5.055h-2.132V25.067c0-1.026-0.027-2.079-0.079-3.159h1.875l0.119,1.521h0.04 c0.71-1.146,1.789-1.718,3.238-1.718c1.131,0,2.076,0.447,2.834,1.342C75.32,23.949,75.699,25.127,75.699,26.588z M73.527,26.666 c0-0.934-0.211-1.704-0.633-2.31c-0.461-0.632-1.078-0.948-1.855-0.948c-0.527,0-1.004,0.176-1.432,0.523 c-0.428,0.35-0.707,0.807-0.838,1.373c-0.065,0.264-0.099,0.48-0.099,0.65v1.6c0,0.698,0.214,1.287,0.64,1.768 c0.428,0.48,0.984,0.721,1.67,0.721c0.803,0,1.428-0.31,1.875-0.928C73.303,28.496,73.527,27.68,73.527,26.666z\"></path><path fill=\"#FFFFFF\" d=\"M88.039,27.772c0,1.132-0.393,2.053-1.182,2.764c-0.867,0.777-2.074,1.165-3.625,1.165 c-1.432,0-2.58-0.276-3.449-0.829l0.494-1.777c0.936,0.566,1.963,0.85,3.082,0.85c0.803,0,1.428-0.182,1.877-0.544 c0.447-0.362,0.67-0.848,0.67-1.454c0-0.54-0.184-0.995-0.553-1.364c-0.367-0.369-0.98-0.712-1.836-1.029 c-2.33-0.869-3.494-2.142-3.494-3.816c0-1.094,0.408-1.991,1.225-2.689c0.814-0.699,1.9-1.048,3.258-1.048 c1.211,0,2.217,0.211,3.02,0.632l-0.533,1.738c-0.75-0.408-1.598-0.612-2.547-0.612c-0.75,0-1.336,0.185-1.756,0.553 c-0.355,0.329-0.533,0.73-0.533,1.205c0,0.526,0.203,0.961,0.611,1.303c0.355,0.316,1,0.658,1.936,1.027 c1.145,0.461,1.986,1,2.527,1.618C87.77,26.081,88.039,26.852,88.039,27.772z\"></path><path fill=\"#FFFFFF\" d=\"M95.088,23.508h-2.35v4.659c0,1.185,0.414,1.777,1.244,1.777c0.381,0,0.697-0.033,0.947-0.099l0.059,1.619 c-0.42,0.157-0.973,0.236-1.658,0.236c-0.842,0-1.5-0.257-1.975-0.77c-0.473-0.514-0.711-1.376-0.711-2.587v-4.837h-1.4v-1.6h1.4 v-1.757l2.094-0.632v2.389h2.35V23.508z\"></path><path fill=\"#FFFFFF\" d=\"M105.691,26.627c0,1.475-0.422,2.686-1.264,3.633c-0.883,0.975-2.055,1.461-3.516,1.461 c-1.408,0-2.529-0.467-3.365-1.401s-1.254-2.113-1.254-3.534c0-1.487,0.43-2.705,1.293-3.652c0.861-0.948,2.023-1.422,3.484-1.422 c1.408,0,2.541,0.467,3.396,1.402C105.283,24.021,105.691,25.192,105.691,26.627z M103.479,26.696 c0-0.885-0.189-1.644-0.572-2.277c-0.447-0.766-1.086-1.148-1.914-1.148c-0.857,0-1.508,0.383-1.955,1.148 c-0.383,0.634-0.572,1.405-0.572,2.317c0,0.885,0.189,1.644,0.572,2.276c0.461,0.766,1.105,1.148,1.936,1.148 c0.814,0,1.453-0.39,1.914-1.168C103.281,28.347,103.479,27.58,103.479,26.696z\"></path><path fill=\"#FFFFFF\" d=\"M112.621,23.783c-0.211-0.039-0.436-0.059-0.672-0.059c-0.75,0-1.33,0.283-1.738,0.85 c-0.355,0.5-0.533,1.132-0.533,1.895v5.035h-2.131l0.02-6.574c0-1.106-0.027-2.113-0.08-3.021h1.857l0.078,1.836h0.059 c0.225-0.631,0.58-1.139,1.066-1.52c0.475-0.343,0.988-0.514,1.541-0.514c0.197,0,0.375,0.014,0.533,0.039V23.783z\"></path><path fill=\"#FFFFFF\" d=\"M122.156,26.252c0,0.382-0.025,0.704-0.078,0.967h-6.396c0.025,0.948,0.334,1.673,0.928,2.173 c0.539,0.447,1.236,0.671,2.092,0.671c0.947,0,1.811-0.151,2.588-0.454l0.334,1.48c-0.908,0.396-1.98,0.593-3.217,0.593 c-1.488,0-2.656-0.438-3.506-1.313c-0.848-0.875-1.273-2.05-1.273-3.524c0-1.447,0.395-2.652,1.186-3.613 c0.828-1.026,1.947-1.539,3.355-1.539c1.383,0,2.43,0.513,3.141,1.539C121.873,24.047,122.156,25.055,122.156,26.252z M120.123,25.699c0.014-0.632-0.125-1.178-0.414-1.639c-0.369-0.593-0.936-0.889-1.699-0.889c-0.697,0-1.264,0.289-1.697,0.869 c-0.355,0.461-0.566,1.014-0.631,1.658H120.123z\"></path></g><g><g><path fill=\"#FFFFFF\" d=\"M49.05,10.009c0,1.177-0.353,2.063-1.058,2.658c-0.653,0.549-1.581,0.824-2.783,0.824 c-0.596,0-1.106-0.026-1.533-0.078V6.982c0.557-0.09,1.157-0.136,1.805-0.136c1.145,0,2.008,0.249,2.59,0.747 C48.723,8.156,49.05,8.961,49.05,10.009z M47.945,10.038c0-0.763-0.202-1.348-0.606-1.756c-0.404-0.407-0.994-0.611-1.771-0.611 c-0.33,0-0.611,0.022-0.844,0.068v4.889c0.129,0.02,0.365,0.029,0.708,0.029c0.802,0,1.421-0.223,1.857-0.669 S47.945,10.892,47.945,10.038z\"></path><path fill=\"#FFFFFF\" d=\"M54.909,11.037c0,0.725-0.207,1.319-0.621,1.785c-0.434,0.479-1.009,0.718-1.727,0.718 c-0.692,0-1.243-0.229-1.654-0.689c-0.41-0.459-0.615-1.038-0.615-1.736c0-0.73,0.211-1.329,0.635-1.794s0.994-0.698,1.712-0.698 c0.692,0,1.248,0.229,1.669,0.688C54.708,9.757,54.909,10.333,54.909,11.037z M53.822,11.071c0-0.435-0.094-0.808-0.281-1.119 c-0.22-0.376-0.533-0.564-0.94-0.564c-0.421,0-0.741,0.188-0.961,0.564c-0.188,0.311-0.281,0.69-0.281,1.138 c0,0.435,0.094,0.808,0.281,1.119c0.227,0.376,0.543,0.564,0.951,0.564c0.4,0,0.714-0.191,0.94-0.574 C53.725,11.882,53.822,11.506,53.822,11.071z\"></path><path fill=\"#FFFFFF\" d=\"M62.765,8.719l-1.475,4.714h-0.96l-0.611-2.047c-0.155-0.511-0.281-1.019-0.379-1.523h-0.019 c-0.091,0.518-0.217,1.025-0.379,1.523l-0.649,2.047h-0.971l-1.387-4.714h1.077l0.533,2.241c0.129,0.53,0.235,1.035,0.32,1.513 h0.019c0.078-0.394,0.207-0.896,0.389-1.503l0.669-2.25h0.854l0.641,2.202c0.155,0.537,0.281,1.054,0.378,1.552h0.029 c0.071-0.485,0.178-1.002,0.32-1.552l0.572-2.202H62.765z\"></path><path fill=\"#FFFFFF\" d=\"M68.198,13.433H67.15v-2.7c0-0.832-0.316-1.248-0.95-1.248c-0.311,0-0.562,0.114-0.757,0.343 c-0.193,0.229-0.291,0.499-0.291,0.808v2.796h-1.048v-3.366c0-0.414-0.013-0.863-0.038-1.349h0.921l0.049,0.737h0.029 c0.122-0.229,0.304-0.418,0.543-0.569c0.284-0.176,0.602-0.265,0.95-0.265c0.44,0,0.806,0.142,1.097,0.427 c0.362,0.349,0.543,0.87,0.543,1.562V13.433z\"></path><path fill=\"#FFFFFF\" d=\"M71.088,13.433h-1.047V6.556h1.047V13.433z\"></path><path fill=\"#FFFFFF\" d=\"M77.258,11.037c0,0.725-0.207,1.319-0.621,1.785c-0.434,0.479-1.01,0.718-1.727,0.718 c-0.693,0-1.244-0.229-1.654-0.689c-0.41-0.459-0.615-1.038-0.615-1.736c0-0.73,0.211-1.329,0.635-1.794s0.994-0.698,1.711-0.698 c0.693,0,1.248,0.229,1.67,0.688C77.057,9.757,77.258,10.333,77.258,11.037z M76.17,11.071c0-0.435-0.094-0.808-0.281-1.119 c-0.219-0.376-0.533-0.564-0.939-0.564c-0.422,0-0.742,0.188-0.961,0.564c-0.188,0.311-0.281,0.69-0.281,1.138 c0,0.435,0.094,0.808,0.281,1.119c0.227,0.376,0.543,0.564,0.951,0.564c0.4,0,0.713-0.191,0.939-0.574 C76.074,11.882,76.17,11.506,76.17,11.071z\"></path><path fill=\"#FFFFFF\" d=\"M82.33,13.433h-0.941l-0.078-0.543h-0.029c-0.322,0.433-0.781,0.65-1.377,0.65 c-0.445,0-0.805-0.143-1.076-0.427c-0.246-0.258-0.369-0.579-0.369-0.96c0-0.576,0.24-1.015,0.723-1.319 c0.482-0.304,1.16-0.453,2.033-0.446V10.3c0-0.621-0.326-0.931-0.979-0.931c-0.465,0-0.875,0.117-1.229,0.349l-0.213-0.688 c0.438-0.271,0.979-0.407,1.617-0.407c1.232,0,1.85,0.65,1.85,1.95v1.736C82.262,12.78,82.285,13.155,82.33,13.433z M81.242,11.813v-0.727c-1.156-0.02-1.734,0.297-1.734,0.95c0,0.246,0.066,0.43,0.201,0.553c0.135,0.123,0.307,0.184,0.512,0.184 c0.23,0,0.445-0.073,0.641-0.218c0.197-0.146,0.318-0.331,0.363-0.558C81.236,11.946,81.242,11.884,81.242,11.813z\"></path><path fill=\"#FFFFFF\" d=\"M88.285,13.433h-0.93l-0.049-0.757h-0.029c-0.297,0.576-0.803,0.864-1.514,0.864 c-0.568,0-1.041-0.223-1.416-0.669s-0.562-1.025-0.562-1.736c0-0.763,0.203-1.381,0.611-1.853c0.395-0.44,0.879-0.66,1.455-0.66 c0.633,0,1.076,0.213,1.328,0.64h0.02V6.556h1.049v5.607C88.248,12.622,88.26,13.045,88.285,13.433z M87.199,11.445v-0.786 c0-0.136-0.01-0.246-0.029-0.33c-0.059-0.252-0.186-0.464-0.379-0.635c-0.195-0.171-0.43-0.257-0.701-0.257 c-0.391,0-0.697,0.155-0.922,0.466c-0.223,0.311-0.336,0.708-0.336,1.193c0,0.466,0.107,0.844,0.322,1.135 c0.227,0.31,0.533,0.465,0.916,0.465c0.344,0,0.619-0.129,0.828-0.388C87.1,12.069,87.199,11.781,87.199,11.445z\"></path><path fill=\"#FFFFFF\" d=\"M97.248,11.037c0,0.725-0.207,1.319-0.621,1.785c-0.434,0.479-1.008,0.718-1.727,0.718 c-0.691,0-1.242-0.229-1.654-0.689c-0.41-0.459-0.615-1.038-0.615-1.736c0-0.73,0.211-1.329,0.635-1.794s0.994-0.698,1.713-0.698 c0.691,0,1.248,0.229,1.668,0.688C97.047,9.757,97.248,10.333,97.248,11.037z M96.162,11.071c0-0.435-0.094-0.808-0.281-1.119 c-0.221-0.376-0.533-0.564-0.941-0.564c-0.42,0-0.74,0.188-0.961,0.564c-0.188,0.311-0.281,0.69-0.281,1.138 c0,0.435,0.094,0.808,0.281,1.119c0.227,0.376,0.543,0.564,0.951,0.564c0.4,0,0.715-0.191,0.941-0.574 C96.064,11.882,96.162,11.506,96.162,11.071z\"></path><path fill=\"#FFFFFF\" d=\"M102.883,13.433h-1.047v-2.7c0-0.832-0.316-1.248-0.951-1.248c-0.311,0-0.562,0.114-0.756,0.343 s-0.291,0.499-0.291,0.808v2.796h-1.049v-3.366c0-0.414-0.012-0.863-0.037-1.349h0.92l0.049,0.737h0.029 c0.123-0.229,0.305-0.418,0.543-0.569c0.285-0.176,0.602-0.265,0.951-0.265c0.439,0,0.805,0.142,1.096,0.427 c0.363,0.349,0.543,0.87,0.543,1.562V13.433z\"></path><path fill=\"#FFFFFF\" d=\"M109.936,9.504h-1.154v2.29c0,0.582,0.205,0.873,0.611,0.873c0.188,0,0.344-0.016,0.467-0.049 l0.027,0.795c-0.207,0.078-0.479,0.117-0.814,0.117c-0.414,0-0.736-0.126-0.969-0.378c-0.234-0.252-0.35-0.676-0.35-1.271V9.504 h-0.689V8.719h0.689V7.855l1.027-0.31v1.173h1.154V9.504z\"></path><path fill=\"#FFFFFF\" d=\"M115.484,13.433h-1.049v-2.68c0-0.845-0.316-1.268-0.949-1.268c-0.486,0-0.818,0.245-1,0.735 c-0.031,0.103-0.049,0.229-0.049,0.377v2.835h-1.047V6.556h1.047v2.841h0.02c0.33-0.517,0.803-0.775,1.416-0.775 c0.434,0,0.793,0.142,1.078,0.427c0.355,0.355,0.533,0.883,0.533,1.581V13.433z\"></path><path fill=\"#FFFFFF\" d=\"M121.207,10.853c0,0.188-0.014,0.346-0.039,0.475h-3.143c0.014,0.466,0.164,0.821,0.455,1.067 c0.266,0.22,0.609,0.33,1.029,0.33c0.465,0,0.889-0.074,1.271-0.223l0.164,0.728c-0.447,0.194-0.973,0.291-1.582,0.291 c-0.73,0-1.305-0.215-1.721-0.645c-0.418-0.43-0.625-1.007-0.625-1.731c0-0.711,0.193-1.303,0.582-1.775 c0.406-0.504,0.955-0.756,1.648-0.756c0.678,0,1.193,0.252,1.541,0.756C121.068,9.77,121.207,10.265,121.207,10.853z M120.207,10.582c0.008-0.311-0.061-0.579-0.203-0.805c-0.182-0.291-0.459-0.437-0.834-0.437c-0.342,0-0.621,0.142-0.834,0.427 c-0.174,0.227-0.277,0.498-0.311,0.815H120.207z\"></path></g></g></g><metadata><c2pa:manifest>AAAWgmp1bWIAAAAeanVtZGMycGEAEQAQgAAAqgA4m3EDYzJwYQAAABZcanVtYgAAAEdqdW1kYzJtYQARABCAAACqADibcQN1cm46YzJwYTplZjE2ZjNiYS1kMDlhLTQwNWItODcyYy01ODRiMmJjNjY0MTkAAAADl2p1bWIAAAApanVtZGMyYXMAEQAQgAAAqgA4m3EDYzJwYS5hc3NlcnRpb25zAAAAALxqdW1iAAAARGp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuaW5ncmVkaWVudC52MwAAAAAYYzJzaGj4WGYFOIMbDyuNuwTvRXkAAABwY2JvcqNpZGM6Zm9ybWF0bWltYWdlL3N2Zyt4bWxqaW5zdGFuY2VJRHgseG1wOmlpZDplMTA3ZWU1My02YzEwLTQ0Y2MtYjhkNS01ODI2YWQ0MDE3ZmJscmVsYXRpb25zaGlwaHBhcmVudE9mAAAB4mp1bWIAAABBanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5hY3Rpb25zLnYyAAAAABhjMnNovBo+KjJjYhHnVuGVSwK2JwAAAZljYm9yomdhY3Rpb25zgqJmYWN0aW9ua2MycGEub3BlbmVkanBhcmFtZXRlcnOha2luZ3JlZGllbnRzgaJjdXJseC1zZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmluZ3JlZGllbnQudjNkaGFzaFgg5O1oKqn/NFG7WgScI2Tlw1sMjwe7V6IMcluoNjczgiSkZmFjdGlvbngdY29tLmFudGhyb3BpYy5jbGF1ZGUucHJvdmlkZWRqcGFyYW1ldGVyc6F4H2NvbS5hbnRocm9waWMub3JpZ2luLWNvbmZpZGVuY2VndW5rbm93bmtkZXNjcmlwdGlvbnhmQ2xhdWRlIHByb3ZpZGVkIHRoaXMgZmlsZSBhdCB0aGUgcmVxdWVzdCBvZiBhIHVzZXIgYW5kIG1heSBoYXZlIGNyZWF0ZWQgb3IgbW9kaWZpZWQgdGhlIGZpbGUgY29udGVudHMubXNvZnR3YXJlQWdlbnShZG5hbWVmQ2xhdWRlcmFsbEFjdGlvbnNJbmNsdWRlZPUAAADIanVtYgAAAEBqdW1kY2JvcgARABCAAACqADibcRNjMnBhLmhhc2guZGF0YQAAAAAYYzJzaGaEyVrzrrpMC/0RY82MsGwAAACAY2JvcqVjYWxnZnNoYTI1NmNwYWRMAAAAAAAAAAAAAAAAZGhhc2hYIJMKiJo3Xl3DrNf3zmyV0E9RH1wgigX4aeAVIjP6ApLBZG5hbWVuanVtYmYgbWFuaWZlc3RqZXhjbHVzaW9uc4GiZXN0YXJ0GS33Zmxlbmd0aBkeBAAAAj5qdW1iAAAAJ2p1bWRjMmNsABEAEIAAAKoAOJtxA2MycGEuY2xhaW0udjIAAAACD2Nib3KlY2FsZ2ZzaGEyNTZpc2lnbmF0dXJleE1zZWxmI2p1bWJmPS9jMnBhL3VybjpjMnBhOmVmMTZmM2JhLWQwOWEtNDA1Yi04NzJjLTU4NGIyYmM2NjQxOS9jMnBhLnNpZ25hdHVyZWppbnN0YW5jZUlEeCx4bXA6aWlkOjUyOTQ5M2ZlLTVmNzEtNDU5NC1iMzIwLTc0MTlhNGMxMmQyOHJjcmVhdGVkX2Fzc2VydGlvbnODomN1cmx4LXNlbGYjanVtYmY9YzJwYS5hc3NlcnRpb25zL2MycGEuaW5ncmVkaWVudC52M2RoYXNoWCDk7Wgqqf80UbtaBJwjZOXDWwyPB7tXogxyW6g2NzOCJKJjdXJseCpzZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmFjdGlvbnMudjJkaGFzaFggSGZIY6SGXMttcVAkSLXEFEhAus7yU7VpzHow6LFh/uCiY3VybHgpc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5oYXNoLmRhdGFkaGFzaFggdnkCJzS8RelfzFaOXios/JN36GOAal35UoQknEN/kZd0Y2xhaW1fZ2VuZXJhdG9yX2luZm+jZG5hbWVvQW50aHJvcGljIEZpbGVzZ3ZlcnNpb25lMS4wLjBrc3BlY1ZlcnNpb25lMi40LjAAABA4anVtYgAAAChqdW1kYzJjcwARABCAAACqADibcQNjMnBhLnNpZ25hdHVyZQAAABAIY2JvctKEWQISogEmGCFZAgowggIGMIIBjaADAgECAhRA5aAK7sI50L64g/oGQgU9Z1UTADAKBggqhkjOPQQDAzBJMRcwFQYDVQQKEw5BbnRocm9waWMsIFBCQzEuMCwGA1UEAxMlQW50aHJvcGljIENvbnRlbnQgQ3JlZGVudGlhbHMgUm9vdCBDQTAeFw0yNjA4MDcxODQzNTZaFw0yODA4MDYxOTQzNTZaMEQxFzAVBgNVBAoTDkFudGhyb3BpYywgUEJDMSkwJwYDVQQDEyBBbnRocm9waWMgQ2xhdWRlIENvbnRlbnQgU2lnbmluZzBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABJh6CmvLUBgFFNU0vUKlOVtE6djd17L5SuwX0LemFisBM3dkd/3cyjxFA3Qo5S46fX0/ihY0VZ7mfb9KF703t5OjWDBWMA4GA1UdDwEB/wQEAwIHgDAVBgNVHSUEDjAMBgorBgEEAYPoXgIBMAwGA1UdEwEB/wQCMAAwHwYDVR0jBBgwFoAUzlHiBIFOZFsj+OPEz5o+nMHXXMIwCgYIKoZIzj0EAwMDZwAwZAIwMXMdFJ4BetLLVY7ORuE9noqbbAZOZn/aArXyTwFAZfKrPzxF2vPoJNf1+UCdg1XGAjBwX1zd9WGqYkqmL5SFqw1QySjr1zJfpJM9+1rdDwSPLMOPOjKuiXjoU/pUUeG9RwmhY3BhZFkNngAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPZYQOyeslF7Nh17A/J8yCCRP3u1Qrgyi8d0qDChWnivwz+mGKfq3K8nMTY6bDRWtpEPWzYraraHknyRRReJcjdxiKo=</c2pa:manifest></metadata></svg>");
const STORE_SKIP_PAGES = /^\/(admin)(\/|$)/i;
const SHEET_SKIP_PAGES = /^\/($|offer|challenge|app(\/|$)|login|signup|blog|admin|privacy|terms|refund|legal|help|support|get-app|forgot-password|reset-password)/i;
const STORE_SESSION_KEY = "yb_store_sheet_closed";
const NOT_NOW_KEY = "yb_store_not_now_count";
const DM = "'DM Sans', sans-serif";

/** Pure: which store this visitor is sent to ("android" / "ios"), or null for none. */
export function storePopupKind({ ua = "", maxTouch = 0, native = false, width = 400, path = "/", links = null, admin = false } = {}) {
  if (native || admin || !links || width >= 900 || STORE_SKIP_PAGES.test(String(path || ""))) return null;
  const p = detectPlatform(ua, maxTouch);
  if (p.android && links.play_live) return "android";
  if (p.ios && links.app_store_url) return "ios";
  return null;
}
/** Pure: which prompt — logged-out → "banner", logged-in on an app page → "sheet". */
export function storePromptMode({ kind = null, signedIn = false, path = "/" } = {}) {
  if (!kind) return null;
  if (!signedIn) return "banner";
  return SHEET_SKIP_PAGES.test(String(path || "")) ? null : "sheet";
}
let storeLinksPromise = null;
export function fetchAppLinks() {
  if (!storeLinksPromise) {
    storeLinksPromise = import("../../lib/api").then(({ api }) => api.get("public/app-links", { bypassCache: true })).then((r) => r?.data || null).catch(() => { storeLinksPromise = null; return null; });
  }
  return storeLinksPromise;
}
export function storeHref(kind, links, medium) {
  if (kind === "ios") return links?.app_store_url || "";
  const q = new URLSearchParams({ utm_source: "website", utm_medium: medium, utm_campaign: "web_to_app" });
  return `https://play.google.com/store/apps/details?id=com.ybex.app&referrer=${encodeURIComponent(q.toString())}`;
}
const trackStore = (kind, where) => { try { import("../../lib/metaPixel").then((m) => m.trackFunnel?.(kind === "ios" ? "AppStoreClick" : "PlayStoreClick", { page: where })).catch(() => {}); } catch { /* go */ } };

function useStoreKind() {
  const path = useLocation().pathname;
  const [links, setLinks] = useState(null);
  React.useEffect(() => { let alive = true; fetchAppLinks().then((l) => { if (alive) setLinks(l); }); return () => { alive = false; }; }, []);
  const kind = typeof window === "undefined" ? null : storePopupKind({
    ua: navigator.userAgent, maxTouch: navigator.maxTouchPoints || 0, native: isNative(), width: window.innerWidth || 1024, path, links,
    admin: window.__ybIsAdmin === true,
  });
  return { kind, links, path };
}

/** 1. Top banner — logged-out mobile visitors, every page, can't be closed. */
// Ravi 26 Nov (over the handoff's "can't be closed"): a small × hides the banner for this visit; it's back next visit.
const BANNER_CLOSED_KEY = "yb_store_banner_closed";
export function AppStoreTopBanner() {
  const { kind, links, path } = useStoreKind();
  const [closed, setClosed] = useState(() => { try { return sessionStorage.getItem(BANNER_CLOSED_KEY) === "1"; } catch { return false; } });
  const show = !closed && storePromptMode({ kind, signedIn: signedIn(), path }) === "banner";
  React.useEffect(() => {
    if (!show) return undefined;
    document.documentElement.classList.add("yb-store-banner-on");
    return () => document.documentElement.classList.remove("yb-store-banner-on");
  }, [show]);
  if (!show) return null;
  const ios = kind === "ios";
  const href = storeHref(kind, links, "top_banner");
  return (
    <>
      <style>{".yb-store-banner-on body{padding-top:calc(env(safe-area-inset-top,0px) + 61px)}.yb-store-banner-on .app-shell{height:calc(100vh - env(safe-area-inset-top,0px) - 61px)!important}"
        // pages with their own fixed / sticky top bar (public Explore, blog…) move down under the banner
        + ".yb-store-banner-on .sticky.top-0,.yb-store-banner-on .fixed.top-0:not([data-testid]){top:calc(env(safe-area-inset-top,0px) + 61px)!important}.yb-store-banner-on header.fixed.top-4{top:calc(env(safe-area-inset-top,0px) + 77px)!important}"
        + ".yb-sb-and:hover{background:#056449!important}.yb-sb-ios:hover{background:#E2E6EE!important}"}</style>
      <a href={href} rel="noopener" onClick={() => trackStore(kind, "top_banner")} data-testid="store-top-banner" aria-label={ios ? "Get the Ybex app on the App Store" : "Install the Ybex app from Play Store"}
        style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 2980, background: "#FFFFFF", borderBottom: "1px solid #ECECF0", padding: "calc(10px + env(safe-area-inset-top, 0px)) 16px 10px", display: "flex", alignItems: "center", gap: 10, textDecoration: "none", boxSizing: "border-box" }}>
        <img src={YB_ICON} alt="" width="40" height="40" style={{ width: 40, height: 40, borderRadius: 10, flex: "none" }} />
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <span style={{ font: `700 14px ${DM}`, color: "#0A0A0A" }}>Ybex</span>
          <span style={{ font: `400 12px ${DM}`, color: "#6B7280", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{ios ? "Ybex app is now on the App Store" : "Ybex app is now on Play Store"}</span>
        </span>
        {ios ? (
          <span className="yb-sb-ios" style={{ height: 28, padding: "0 18px", borderRadius: 14, background: "#EEF0F5", color: "#0A84FF", font: "700 14px -apple-system, 'SF Pro Text', system-ui, sans-serif", letterSpacing: ".2px", textTransform: "uppercase", display: "flex", alignItems: "center", flex: "none" }}>Get</span>
        ) : (
          <span className="yb-sb-and" style={{ height: 36, padding: "0 20px", borderRadius: 18, background: "#01875F", color: "#fff", font: `500 14px Roboto, ${DM}`, display: "flex", alignItems: "center", flex: "none" }}>Install</span>
        )}
        <button type="button" aria-label="Close" data-testid="store-top-banner-close"
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); try { sessionStorage.setItem(BANNER_CLOSED_KEY, "1"); } catch { /* this page */ } setClosed(true); }}
          style={{ width: 32, height: 32, marginRight: -8, border: "none", background: "transparent", color: "#9CA3AF", fontSize: 20, lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center", flex: "none", cursor: "pointer" }}>×</button>
      </a>
    </>
  );
}

/** 2. Bottom sheet — logged-in users of the mobile web app, once per visit. */
export function AppStoreSheet() {
  const { kind, links, path } = useStoreKind();
  const mode = storePromptMode({ kind, signedIn: signedIn(), path });
  const locked = Boolean(links?.web_closes_at && Date.parse(links.web_closes_at) <= Date.now());
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const drag = React.useRef(null);
  const [dy, setDy] = useState(0);
  React.useEffect(() => {
    if (mode !== "sheet") return undefined;
    let closed = false; try { closed = sessionStorage.getItem(STORE_SESSION_KEY) === "1"; } catch { /* private mode */ }
    if (closed && !locked) return undefined;
    let t; let tries = 0;
    const tryOpen = () => {
      // after the home screen has rendered, and never on top of another sheet / dialog
      if (window.__ybFullScreenAsk || sheetsInHistory().length > 0 || document.querySelector('[aria-modal="true"]:not([data-testid="store-sheet"]),[data-popup-open="true"]')) {
        tries += 1; if (tries < 20) t = setTimeout(tryOpen, 3000); return;
      }
      setOpen(true);
    };
    t = setTimeout(tryOpen, 1500);
    return () => clearTimeout(t);
  }, [mode, locked]);
  const notNow = () => {
    if (locked) return;
    try { sessionStorage.setItem(STORE_SESSION_KEY, "1"); localStorage.setItem(NOT_NOW_KEY, String((Number(localStorage.getItem(NOT_NOW_KEY)) || 0) + 1)); } catch { /* this visit */ }
    setLeaving(true); setTimeout(() => { setOpen(false); setLeaving(false); setDy(0); }, 260);
  };
  useBackToClose(Boolean(open && mode === "sheet" && !leaving && !locked), () => notNow());
  if (!open || mode !== "sheet") return null;
  const ios = kind === "ios";
  const href = storeHref(kind, links, "bottom_sheet");
  const onDown = (e) => { drag.current = e.touches ? e.touches[0].clientY : e.clientY; };
  const onMove = (e) => { if (drag.current == null) return; const y = e.touches ? e.touches[0].clientY : e.clientY; setDy(Math.max(0, y - drag.current)); };
  const onUp = () => { if (drag.current == null) return; drag.current = null; if (dy > 80 && !locked) notNow(); else setDy(0); };
  return (
    <div role="dialog" aria-modal="true" aria-label={ios ? "Get the Ybex app on the App Store" : "Get the Ybex app on Google Play"} data-testid="store-sheet"
      onClick={notNow}
      style={{ position: "fixed", inset: 0, zIndex: 2995, background: "rgba(10,10,20,.45)", display: "flex", alignItems: "flex-end", justifyContent: "center", opacity: leaving ? 0 : 1, transition: "opacity .26s ease", animation: "ybSheetFade .3s ease-out" }}>
      <style>{"@keyframes ybSheetFade{from{opacity:0}to{opacity:1}}@keyframes ybSheetUp{from{transform:translateY(100%)}to{transform:none}}.yb-badge:active{transform:scale(.97)}"}</style>
      <div onClick={(e) => e.stopPropagation()} onTouchStart={onDown} onTouchMove={onMove} onTouchEnd={onUp}
        style={{ width: "100%", maxWidth: 480, background: "#FFFFFF", borderRadius: "28px 28px 0 0", padding: "10px 20px calc(34px + env(safe-area-inset-bottom, 0px))", boxSizing: "border-box", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", fontFamily: DM,
          animation: "ybSheetUp .3s ease-out", transform: leaving ? "translateY(100%)" : `translateY(${dy}px)`, transition: drag.current != null ? "none" : "transform .26s ease-out" }}>
        <div aria-hidden="true" style={{ width: 40, height: 5, borderRadius: 3, background: "#D9D9E0" }} />
        <img src={YB_ICON} alt="" width="64" height="64" style={{ width: 64, height: 64, borderRadius: 16, marginTop: 22 }} />
        {/* Ravi 26 Nov: no small "Ybex app is now on…" line above the title — cleaner */}
        <div style={{ font: `700 21px/1.2 ${DM}`, color: "#0A0A0A", marginTop: 16 }}>{ios ? "Get it on your iPhone" : "Shift to the app now"}</div>
        <div style={{ font: `400 14px/1.5 ${DM}`, color: "#6B7280", marginTop: 6 }}>Same account, same login, same deals.</div>
        <a href={href} rel="noopener" onClick={() => trackStore(kind, "bottom_sheet")} data-testid="store-sheet-badge" className="yb-badge" style={{ marginTop: 20, display: "block", transition: "transform .1s" }}>
          <img src={ios ? APPLE_BADGE : PLAY_BADGE} alt={ios ? "Download on the App Store" : "Get it on Google Play"} style={{ height: 54, display: "block" }} />
        </a>
        {!locked && (
          <button type="button" onClick={notNow} data-testid="store-sheet-later"
            style={{ marginTop: 12, minHeight: 40, border: "none", background: "transparent", cursor: "pointer", display: "flex", flexDirection: "column", alignItems: "center", padding: "4px 16px" }}>
            <span style={{ font: `600 14px ${DM}`, color: "#0A0A0A" }}>Not now</span>
            <span style={{ font: `400 12px ${DM}`, color: "#9CA3AF" }}>this will show again next time</span>
          </button>
        )}
      </div>
    </div>
  );
}

/** Both prompts (App.jsx mounts this once). */
export function StoreAppPopup() {
  return <><AppStoreTopBanner /><AppStoreSheet /></>;
}

/** v487: true on a phone whose store app is live (Android + PLAY_STORE_LIVE, iPhone + APP_STORE_URL). */
function useStoreLiveOnThisPhone() {
  const [live, setLive] = useState(false);
  React.useEffect(() => {
    let a = true;
    if (typeof navigator === "undefined" || isNative()) return undefined;
    const p = detectPlatform(navigator.userAgent, navigator.maxTouchPoints || 0);
    if ((window.innerWidth || 1024) >= 900 || (!p.android && !p.ios)) return undefined;
    fetchAppLinks().then((l) => { if (a) setLive(Boolean((p.android && l?.play_live) || (p.ios && l?.app_store_url))); });
    return () => { a = false; };
  }, []);
  return live;
}
