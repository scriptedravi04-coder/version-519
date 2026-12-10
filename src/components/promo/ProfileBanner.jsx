import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../../lib/api";
import { safeStorage } from "../../utils/storage";
import { FESTIVE_UNTIL } from "../../lib/diwaliChallenge";

// v488 (Ravi: "banners / popups ko adjust karne ka option do"): the admin can fit, zoom and move the poster inside
// its box. The settings ride on the poster link after "#" (…/poster.png#yb=fit:cover,z:1.2,x:50,y:40,bg:ffffff) —
// no new table column, and old app versions simply ignore the part after "#".
export const POSTER_FIT_DEFAULT = { fit: "cover", z: 1, x: 50, y: 50, bg: "ffffff" };
const clampN = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
export function parsePosterFit(url) {
  const raw = String(url || "");
  const i = raw.indexOf("#yb=");
  const src = i >= 0 ? raw.slice(0, i) : raw;
  const out = { ...POSTER_FIT_DEFAULT };
  if (i >= 0) {
    for (const part of raw.slice(i + 4).split(",")) {
      const [k, v] = part.split(":");
      if (k === "fit") out.fit = v === "contain" ? "contain" : "cover";
      else if (k === "z") out.z = clampN(v, 1, 3, 1);
      else if (k === "x") out.x = clampN(v, 0, 100, 50);
      else if (k === "y") out.y = clampN(v, 0, 100, 50);
      else if (k === "bg" && /^[0-9a-f]{6}$/i.test(v || "")) out.bg = v.toLowerCase();
    }
  }
  return { src, fit: out };
}
export function withPosterFit(url, fit) {
  const { src } = parsePosterFit(url);
  const f = { ...POSTER_FIT_DEFAULT, ...(fit || {}) };
  const same = f.fit === "cover" && Number(f.z) === 1 && Number(f.x) === 50 && Number(f.y) === 50;
  if (!src || same) return src;
  return `${src}#yb=fit:${f.fit},z:${Math.round(Number(f.z) * 100) / 100},x:${Math.round(f.x)},y:${Math.round(f.y)},bg:${String(f.bg || "ffffff").replace("#", "")}`;
}
/** img src + style for a poster with the admin's fit / zoom / position. */
export function posterImg(url) {
  const { src, fit } = parsePosterFit(url);
  return {
    src,
    style: { objectFit: fit.fit, objectPosition: `${fit.x}% ${fit.y}%`, transform: fit.z !== 1 ? `scale(${fit.z})` : undefined,
      transformOrigin: `${fit.x}% ${fit.y}%`, background: fit.fit === "contain" ? `#${fit.bg}` : undefined },
  };
}

// v290 (Ravi, Swish-style): admin-uploaded strip under the photo on My Profile (creator + brand).
// 1080 × 200 poster, whole strip tappable. No banner live → nothing, not even empty space.
//
// Session 48 (Ravi: "the invite banner pops in a few ms after the profile opens — it should already be
// there"): the banner is fetched and its picture downloaded in the background as soon as the person is
// logged in (prefetchProfileBanner, called from the app shell), and the last answer is remembered on
// the phone. The profile page then draws it on the very first frame and only refreshes it quietly.
const KEY = "ybex_profile_banner";
let mem; // undefined = not asked yet · null = none live · object = banner
let inflight = null;
// v344: the banner is per role, so the cache is keyed by role + user id — another account on the same
// phone must not see the previous account's banner. A new key resets the in-memory cache.
let memKey = null;
const whoKey = () => {
  try { const u = JSON.parse(safeStorage.getItem("ybex_user") || "null"); return u ? `${u.role || ""}:${u.user_id || u.id || ""}` : "anon"; } catch { return "anon"; }
};
const storeKey = () => {
  const k = whoKey();
  if (k !== memKey) { memKey = k; mem = undefined; inflight = null; }
  return `${KEY}:${k}`;
};
const readStore = () => { try { const v = localStorage.getItem(storeKey()); return v ? JSON.parse(v) : undefined; } catch { return undefined; } };
const writeStore = (v) => { try { const k = storeKey(); if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch { /* private mode */ } };
const warm = (url) => { try { if (url) { const im = new Image(); im.src = url; } } catch { /* no window */ } };

// v415: festive (Diwali / challenge) banners must not outlive the event, even from the phone's cache or when
// the server can't be reached. Entries close 8 Nov 2026 (FESTIVE_UNTIL, 23:59 IST) — entry banners and every
// brand banner go then; the event runs till 15 Nov 2026 23:59 IST — every Diwali banner is gone after that.
export const DIWALI_EVENT_END = Date.parse("2026-11-15T18:29:59Z");
const roleNow = () => { try { return String(JSON.parse(safeStorage.getItem("ybex_user") || "null")?.role || "").toLowerCase(); } catch { return ""; } };
export function bannerExpired(b, now = Date.now(), role = roleNow()) {
  if (!b) return false;
  const end = Date.parse(b.ends_at || b.end_at || "");
  if (Number.isFinite(end) && end <= now) return true;
  const text = `${b.link_url || ""} ${b.image_url || ""} ${b.title || ""} ${b.name || ""}`;
  if (!/diwali|deepavali|challenge/i.test(text)) return false;
  if (now > DIWALI_EVENT_END) return true;
  const entryLink = /diwali=1|add=1|enter|entry/i.test(String(b.link_url || ""));
  return now > FESTIVE_UNTIL && (entryLink || role === "brand");
}
const live = (b) => (b && !bannerExpired(b) ? b : null);

/** Current best guess, available synchronously (memory first, then what the phone remembered). */
export function cachedProfileBanner() {
  storeKey(); // v344: drop the other account's in-memory banner
  if (mem === undefined) { const s = readStore(); if (s !== undefined) { mem = s; warm(s?.image_url); } }
  return live(mem); // v415: an ended Diwali banner is never drawn from the cache
}

/** Ask the server for the live banner and download its picture. Safe to call many times. */
export function prefetchProfileBanner() {
  const askedFor = storeKey(); // v344: resets mem/inflight when the account changed
  if (inflight) return inflight;
  inflight = api.get("promos/banner", { bypassCache: true })
    .then((r) => {
      const x = r.data?.banner || null;
      if (storeKey() !== askedFor) return null; // v344: account switched mid-request
      if (!x) { mem = null; writeStore(null); return null; }
      return new Promise((res) => {
        const im = new Image();
        im.onload = () => { mem = x; writeStore(x); res(x); };
        im.onerror = () => res(mem || null);
        im.src = x.image_url;
      });
    })
    .catch(() => mem || null)
    .finally(() => { setTimeout(() => { inflight = null; }, 15000); });
  return inflight;
}

export default function ProfileBanner({ style }) {
  const navigate = useNavigate();
  const [b, setB] = useState(() => cachedProfileBanner());
  // v415: a banner arriving after the page drew would push the page down (layout shift). If none was drawn,
  // the answer is only remembered for the next visit; a drawn banner is swapped in place (same size) or removed.
  useEffect(() => {
    let off = false;
    prefetchProfileBanner().then((raw) => {
      if (off) return;
      const x = live(raw);
      setB((cur) => {
        if (!cur) return cur; // v415: don't pop in late
        return cur?.id === x?.id && cur?.image_url === x?.image_url ? cur : x;
      });
    });
    return () => { off = true; };
  }, []);
  useEffect(() => { if (b?.id) api.post(`promos/${b.id}/event`, { type: "view" }).catch(() => {}); }, [b?.id]);
  if (!b) return null;
  const tap = () => {
    api.post(`promos/${b.id}/event`, { type: "click" }).catch(() => {});
    const l = String(b.link_url || "");
    if (!l) return;
    if (l.startsWith("/")) navigate(l); else window.open(l, "_blank", "noopener");
  };
  return (
    <button type="button" onClick={tap} data-testid="profile-banner" aria-label={b.title || b.name || "Open offer"} /* v332: says what it is */
      style={{ display: "block", width: "100%", padding: 0, border: "none", background: "transparent", cursor: b.link_url ? "pointer" : "default", ...style }}>
      <span style={{ display: "block", width: "100%", aspectRatio: "1080 / 200", borderRadius: 16, overflow: "hidden" }}>
        <img src={posterImg(b.image_url).src} alt="" onError={() => setB(null) /* v415: a dead picture leaves no empty box */} decoding="sync" loading="eager" style={{ display: "block", width: "100%", height: "100%", objectFit: "cover", ...posterImg(b.image_url).style }} />
      </span>
    </button>
  );
}

/* ───────────────────────── v496: server-driven screens (Admin → Platform Settings → Screen layouts) ─────────────────────────
 * Ravi (1 Dec): "home, explore, offers screens server driven — sections ka order, banners, colors, text sab admin se JSON
 * me aaye, app me bas components ho". Apple 5.6 / 2.5.2 safe by design: the server can only reorder or hide sections that
 * are ALREADY in the app, add banner / notice cards, and change colours and text. It can't turn features on or add new
 * screens. The server cleans the JSON (backend/followerMin.ts cleanScreenLayout); this side renders defensively too.
 * Screens: creator_home, brand_home, explore (brand Explore), offers (creator Campaigns). */
export const SDUI_SECTIONS = {
  creator_home: ["challenge", "invites", "get_app", "ugc_timer", "complete_profile", "deals", "top_creators", "value_banner"],
  brand_home: ["match_card", "actions", "applicants", "active_briefs", "value_banner", "top_creators", "manager_card", "brands_strip"],
  explore: [],
  offers: [],
};
const sduiKey = (s) => `yb:sdui:${s}`;
const sduiMem = {};
const SDUI_HEX = /^#[0-9a-fA-F]{6}$/;
export const sduiColor = (c, fb) => (SDUI_HEX.test(String(c || "")) ? c : fb);
export const sduiLinkOk = (l) => /^\/(?!\/)[\w\-./?=&%#]*$/.test(String(l || "")) || /^https:\/\/[^\s"'<>]+$/.test(String(l || ""));

/** The admin's layout for one screen (null = the app's own default). Cached, so the screen draws in its saved order at once. */
export function useScreenLayout(screen) {
  // v527 (Apple 5.6): the App Store build never takes its screen layout from the server — the built-in layout, always
  if (import.meta.env.VITE_TARGET === "ios") return null;
  const read = () => {
    if (sduiMem[screen] !== undefined) return sduiMem[screen];
    try { const v = JSON.parse(safeStorage.getItem(sduiKey(screen)) || "null"); return v && typeof v === "object" ? v : null; } catch { return null; }
  };
  const [layout, setLayout] = useState(read);
  useEffect(() => {
    let alive = true;
    api.get(`public/screen-layout?screen=${encodeURIComponent(screen)}`).then((r) => {
      const v = r?.data?.layout && typeof r.data.layout === "object" ? r.data.layout : null;
      sduiMem[screen] = v;
      try { if (v) safeStorage.setItem(sduiKey(screen), JSON.stringify(v)); else safeStorage.removeItem(sduiKey(screen)); } catch { /* private mode */ }
      if (alive) setLayout(v);
    }).catch(() => {});
    return () => { alive = false; };
  }, [screen]);
  return layout && layout.on !== false ? layout : null;
}

/** A named section of a server-driven screen. Renders just its children (no wrapper — the page's spacing stays the same). */
export function SduiSlot({ children }) { return <>{children}</>; }

/** Pure: the slots in the admin's order (hidden ones dropped), with admin cards placed after the section they name.
 *  items = [{ id, node }]; returns [{ key, id, node?, block? }]. */
export function sduiArrange(items, layout) {
  const list = Array.isArray(items) ? items : [];
  if (!layout) return list.map((x) => ({ key: x.id, id: x.id, node: x.node }));
  const hide = new Set(Array.isArray(layout.hide) ? layout.hide : []);
  const order = Array.isArray(layout.order) ? layout.order : [];
  const rank = (id) => { const i = order.indexOf(id); return i < 0 ? order.length + list.findIndex((x) => x.id === id) : i; };
  const kept = list.filter((x) => !hide.has(x.id)).sort((a, b) => rank(a.id) - rank(b.id));
  const blocks = Array.isArray(layout.blocks) ? layout.blocks : [];
  const at = (pos) => blocks.filter((b) => (b.after || "top") === pos).map((b) => ({ key: `blk:${b.id}`, id: b.id, block: b }));
  const known = new Set(list.map((x) => x.id));
  const out = [...at("top")];
  for (const x of kept) { out.push({ key: x.id, id: x.id, node: x.node }); out.push(...at(x.id)); }
  // a card placed after a hidden / unknown section still shows (at the end), never disappears silently
  out.push(...blocks.filter((b) => b.after && b.after !== "top" && b.after !== "bottom" && (!known.has(b.after) || hide.has(b.after))).map((b) => ({ key: `blk:${b.id}`, id: b.id, block: b })));
  out.push(...at("bottom"));
  return out;
}

/** The ordered stack. children: <SduiSlot id="...">…</SduiSlot> elements. */
export function SduiStack({ layout, children }) {
  const items = React.Children.toArray(children).filter((c) => c && c.props && c.props.id).map((c) => ({ id: c.props.id, node: c }));
  return <>{sduiArrange(items, layout).map((x) => (x.block ? <SduiBlock key={x.key} block={x.block} /> : <React.Fragment key={x.key}>{x.node}</React.Fragment>))}</>;
}

/** Only the admin cards at one place (screens without movable sections: explore, offers). */
export function SduiBlocks({ layout, at = "top", style }) {
  const blocks = (layout && Array.isArray(layout.blocks) ? layout.blocks : []).filter((b) => (b.after || "top") === at);
  if (!blocks.length) return null;
  return <div style={style}>{blocks.map((b) => <SduiBlock key={b.id} block={b} />)}</div>;
}

/** One admin card: "banner" (picture) or "notice" (title, text, button). */
export function SduiBlock({ block: b }) {
  const navigate = useNavigate();
  if (!b || typeof b !== "object") return null;
  const link = sduiLinkOk(b.link) ? b.link : "";
  const go = () => { if (!link) return; if (link.startsWith("/")) navigate(link); else window.open(link, "_blank", "noopener"); };
  const wrap = { margin: "14px 14px 0", fontFamily: "'DM Sans', sans-serif" };
  if (b.type === "banner") {
    if (!/^(https:\/\/|\/api\/files\/)/.test(String(b.image || ""))) return null;
    return (
      <button type="button" onClick={go} data-testid={`sdui-banner-${b.id}`} aria-label={b.title || "Open"} style={{ ...wrap, display: "block", width: "calc(100% - 28px)", padding: 0, border: "none", background: "transparent", cursor: link ? "pointer" : "default" }}>
        <span style={{ display: "block", width: "100%", aspectRatio: "1080 / 360", borderRadius: 16, overflow: "hidden" }}>
          <img src={b.image} alt="" loading="lazy" style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} />
        </span>
      </button>
    );
  }
  if (b.type !== "notice" || !(b.title || b.body)) return null;
  const bg = sduiColor(b.bg, "#F5F3FF"); const fg = sduiColor(b.fg, "#1F1F29"); const accent = sduiColor(b.accent, "#7C3AED");
  return (
    <div data-testid={`sdui-notice-${b.id}`} style={{ ...wrap, background: bg, color: fg, borderRadius: 16, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        {b.title && <div style={{ font: "700 15px 'DM Sans', sans-serif", letterSpacing: "-0.2px" }}>{b.title}</div>}
        {b.body && <div style={{ font: "500 12.5px/1.45 'DM Sans', sans-serif", opacity: 0.85, marginTop: b.title ? 3 : 0 }}>{b.body}</div>}
      </div>
      {b.cta && link && (
        <button type="button" onClick={go} style={{ flexShrink: 0, minHeight: 40, padding: "0 14px", borderRadius: 12, border: "none", background: accent, color: "#fff", font: "700 12.5px 'DM Sans', sans-serif" }}>{b.cta}</button>
      )}
    </div>
  );
}

/** Admin text for a named label on a screen (layout.text[key]), else the app's own words. */
export function sduiText(layout, key, fallback) {
  const v = layout && layout.text && typeof layout.text[key] === "string" ? layout.text[key].trim() : "";
  return v ? v.slice(0, 80) : fallback;
}
/** Admin page background (only a #rrggbb colour), else null. */
export const sduiPageBg = (layout) => (layout && layout.theme ? sduiColor(layout.theme.page_bg, null) : null);
