import { getMediaKey } from "./mediaKey";
import { apiUrl } from "./native";

// Files in these buckets are private. The browser never opens them directly — only through
// /api/media, which checks who is asking and hands out a 15-minute signed link.
// Keep in step with backend/mediaAccess.ts (parseStorageRef).
const PRIVATE_BUCKETS = ["content-submissions", "live-proofs", "ugc-assets", "kyc-documents"];
const CONTENT_FOLDERS = ["ugc-videos/", "campaign-deliverables/", "campaign-videos/", "campaign-submissions/", "chat-attachments/", "chat-submissions/"];
const PSEUDO = /^https?:\/\/(ugc-videos|campaign-deliverables|chat-submissions|chat-attachments|content-submissions|live-proofs|ugc-assets)\/(.+)$/;

/** "bucket/path" for a private file reference, or null for anything else. */
export function privateStorageRef(src) {
  let s = typeof src === "string" ? src.trim() : "";
  if (!s || s.startsWith("blob:") || s.startsWith("data:")) return null;
  // Our own proxy link (the /upload route returns one): read its src back out.
  const proxy = s.match(/\/api\/media\?(?:.*&)?src=([^&]+)/);
  if (proxy) {
    try { s = decodeURIComponent(proxy[1]); } catch (e) { return null; }
  }
  const pseudo = s.match(PSEUDO);
  if (pseudo) s = `${pseudo[1]}/${pseudo[2]}`;
  if (/^https?:\/\//i.test(s)) {
    const m = s.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/?#]+)\/([^?#]+)/);
    if (!m || !PRIVATE_BUCKETS.includes(m[1])) return null;
    let p = m[2];
    try { p = decodeURIComponent(p); } catch (e) { /* keep raw */ }
    return `${m[1]}/${p}`;
  }
  s = s.split("?")[0].replace(/^\/+/, "");
  if (PRIVATE_BUCKETS.some((b) => s.startsWith(`${b}/`))) return s;
  if (CONTENT_FOLDERS.some((f) => s.startsWith(f))) return `content-submissions/${s}`;
  return null;
}

/** The URL to put in src/href for a private file, or null when src is not one. */
export function mediaProxyUrl(src) {
  const ref = privateStorageRef(src);
  if (!ref) return null;
  const k = getMediaKey();
  // src last, so the link still ends in ".mp4"/".png" for code that looks at the extension.
  return apiUrl(`/api/media?${k ? `k=${encodeURIComponent(k)}&` : ""}src=${encodeURIComponent(ref)}`); // v335: absolute inside the iPhone app
}

/** For plain href/src attributes: the proxy link for a private file, otherwise the value as given. */
export function mediaHref(src) {
  const proxied = mediaProxyUrl(src);
  if (proxied) return proxied;
  // Session 58: /api/files/<id> (KYC uploads, some photos) also needs the media key — an <img> can't send the login header.
  if (typeof src === "string" && /^(?:https?:\/\/[^/]+)?\/api\/files\/[^?#]+$/.test(src.trim())) {
    const k = getMediaKey();
    if (k) return `${src.trim()}?k=${encodeURIComponent(k)}`;
  }
  return src;
}


// ═══ v533 (Ravi 9 Dec: "egress har 20 din mai 5 GB cross"): public Supabase files (Instagram photos, banners, blog
// covers, logos, "How it works" videos) are loaded through ybexmedia.in/sbx/… — Cloudflare's cache — instead of straight
// from Supabase. Turned on only after ybexmedia.in/sbx/ping answers (the Cloudflare worker from v533 is pasted), so
// nothing breaks before that. Private files never change. ═══
const SBX_RE = /^https:\/\/mzcovvzkwzjvzskjqwwy\.supabase\.co\/storage\/v1\/object\/public\/(avatars|banners|cover-images|brand-logos)\/([^?#]+)(\?[^#]*)?$/;
export const SBX_ORIGIN = "https://ybexmedia.in";
let sbxOn = false;
/** The cached address for a public Supabase file, or the same string. Pure when `on` is given. */
export function cdnUrl(src, on = sbxOn) {
  if (!on || typeof src !== "string") return src;
  const m = src.trim().match(SBX_RE);
  return m ? `${SBX_ORIGIN}/sbx/${m[1]}/${m[2]}` : src;
}
function rewriteEl(el) {
  try {
    for (const attr of ["src", "poster"]) {
      const v = el.getAttribute && el.getAttribute(attr);
      if (v && v.includes("supabase.co/storage/v1/object/public/")) { const n = cdnUrl(v); if (n !== v) el.setAttribute(attr, n); }
    }
    if (el.tagName === "SOURCE" || el.tagName === "VIDEO") { /* covered by src above */ }
    const bg = el.style && el.style.backgroundImage;
    if (bg && bg.includes("supabase.co/storage/v1/object/public/")) {
      el.style.backgroundImage = bg.replace(/url\((['"]?)(https:[^'")]+)\1\)/g, (all, q, u) => `url(${q}${cdnUrl(u)}${q})`);
    }
  } catch { /* ignore */ }
}
/** Call once at start-up. */
export function installStorageCdn() {
  if (typeof window === "undefined" || typeof document === "undefined" || installStorageCdn.done) return;
  installStorageCdn.done = true;
  window.fetch(`${SBX_ORIGIN}/sbx/ping`, { cache: "no-store" }).then((r) => r.text().then((t) => r.ok && t === "ok")).then((ok) => {
    if (!ok) return;
    sbxOn = true;
    const scan = (root) => { if (root.nodeType !== 1) return; rewriteEl(root); root.querySelectorAll?.("img,video,source,[style*='supabase.co']").forEach(rewriteEl); };
    scan(document.body);
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "attributes") rewriteEl(m.target);
        else m.addedNodes.forEach(scan);
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "poster"] }); // not "style": animations change it all the time
  }).catch(() => { /* worker not pasted yet → files load from Supabase as before */ });
}
