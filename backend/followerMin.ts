import { ephemeralGet, ephemeralSet } from "./ephemeralStore";

// v397 (Ravi, 2 Nov 2026: "admin panel ke andar bhi option de de limit lagane ki"): the minimum Instagram followers a
// new creator needs. Admin → Platform Settings → Creator sign-up. Kept in the existing ybex_ephemeral table
// (key below, ~10 years), so no new table or column. 0 = no limit. Every server reads it through a 60 s cache.
export const DEFAULT_MIN_FOLLOWERS = 500;
export const MAX_MIN_FOLLOWERS = 100000;
const KEY = "setting:creator_min_followers";
const TEN_YEARS = 10 * 365 * 24 * 3600 * 1000;
let cache: { v: number; at: number } | null = null;

/** A number the admin typed → whole number 0–100,000, or null when it isn't one. Pure. */
export function cleanMinFollowers(raw: any): number | null {
  if (raw === null || raw === undefined || String(raw).trim() === "") return null;
  const n = Number(String(raw).replace(/[,\s]/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > MAX_MIN_FOLLOWERS) return null;
  return Math.round(n);
}

export async function getMinFollowers(): Promise<number> {
  if (cache && Date.now() - cache.at < 60000) return cache.v;
  let v = DEFAULT_MIN_FOLLOWERS;
  try {
    const saved = await ephemeralGet(KEY);
    const n = cleanMinFollowers(saved?.min ?? saved);
    if (n !== null) v = n;
  } catch { /* keep the default */ }
  cache = { v, at: Date.now() };
  return v;
}

export async function setMinFollowers(min: number, by: string): Promise<void> {
  await ephemeralSet(KEY, { min, by, at: new Date().toISOString() }, TEN_YEARS);
  cache = { v: min, at: Date.now() };
}

export function _resetMinFollowersCache() { cache = null; }

// v489 (Ravi, "Winter Wave" Home): Admin → Platform Settings → Home theme. Same ybex_ephemeral store, no new table.
// on (default true) · phase "auto" | "Winter" | "Christmas" | "New Year" · vibrate (storm rumble) · the lines under
// the title for creators / brands (blank = the design's line) · ends_at (optional ISO date, the skin stops after it).
const SEASON_KEY = "setting:season_skin";
export const SEASON_PHASES = ["auto", "Winter", "Christmas", "New Year"];
let seasonCache: { v: any; at: number } | null = null;
export function cleanSeasonSkin(raw: any) {
  const b = raw || {};
  const line = (v: any) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 48).toUpperCase();
  const endsRaw = String(b.ends_at ?? "").trim();
  const ends = endsRaw && Number.isFinite(Date.parse(endsRaw)) ? new Date(Date.parse(endsRaw)).toISOString() : null;
  return {
    on: b.on !== false,
    phase: SEASON_PHASES.includes(b.phase) ? b.phase : "auto",
    vibrate: b.vibrate !== false,
    creator_line: line(b.creator_line),
    brand_line: line(b.brand_line),
    ends_at: ends,
  };
}
export async function getSeasonSkin() {
  if (seasonCache && Date.now() - seasonCache.at < 60000) return seasonCache.v;
  let v = cleanSeasonSkin({});
  try { const saved = await ephemeralGet(SEASON_KEY); if (saved) v = cleanSeasonSkin(saved); } catch { /* defaults */ }
  seasonCache = { v, at: Date.now() };
  return v;
}
export async function setSeasonSkin(raw: any, by: string) {
  const v = cleanSeasonSkin(raw);
  await ephemeralSet(SEASON_KEY, { ...v, by, at: new Date().toISOString() }, TEN_YEARS);
  seasonCache = { v, at: Date.now() };
  return v;
}
export function _resetSeasonCache() { seasonCache = null; }

/** v489: does a creator pay any platform fee under this fee config? (offer / split / old tiered model). Pure. */
export const SAFE_CREATOR_LINE = "PAID COLLABS · SAFE PAYMENTS";
export function creatorPaysFee(cfg: any): boolean {
  if (!cfg) return true; // unknown → don't promise zero
  if (cfg.offer_mode) return Number(cfg.offer_fee_pct) > 0;
  if (String(cfg.fee_model || "") === "split") return Number(cfg.creator_fee_pct) > 0;
  return Number(cfg.below_threshold_rate) > 0 || Number(cfg.above_threshold_rate) > 0;
}

// ───────── v496: server-driven screens (Ravi: "sections ka order, banners, colors, text sab admin se JSON me aaye") ─────────
// Apple 5.6 / 2.5.2: this can only reorder / hide sections the app already has, add banner / notice cards and change
// colours and words. No feature switches, no new screens — anything else in the JSON is dropped here.
export const SCREEN_SECTIONS: Record<string, string[]> = {
  creator_home: ["challenge", "invites", "get_app", "ugc_timer", "complete_profile", "deals", "top_creators", "value_banner"],
  brand_home: ["match_card", "actions", "applicants", "active_briefs", "value_banner", "top_creators", "manager_card", "brands_strip"],
  explore: [],
  offers: [],
};
export const SCREEN_TEXT_KEYS: Record<string, string[]> = { creator_home: ["top_creators_title"], brand_home: ["top_creators_title"], explore: [], offers: [] };
const HEX = /^#[0-9a-fA-F]{6}$/;
const txt = (v: any, n: number) => String(v ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, n);
export const screenLinkOk = (l: any) => /^\/(?!\/)[\w\-./?=&%#]*$/.test(String(l || "")) || /^https:\/\/[^\s"'<>]+$/.test(String(l || ""));

/** Pure. Anything unknown or unsafe is dropped; returns the clean layout (or null for "app default"). */
export function cleanScreenLayout(screen: string, raw: any): any {
  if (!(screen in SCREEN_SECTIONS) || !raw || typeof raw !== "object") return null;
  const ids = SCREEN_SECTIONS[screen];
  const uniq = (a: any) => (Array.isArray(a) ? a : []).map(String).filter((x, i, arr) => ids.includes(x) && arr.indexOf(x) === i);
  const out: any = { on: raw.on !== false, order: uniq(raw.order), hide: uniq(raw.hide), theme: {}, text: {}, blocks: [] };
  if (raw.theme && HEX.test(String(raw.theme.page_bg || ""))) out.theme.page_bg = raw.theme.page_bg;
  for (const k of SCREEN_TEXT_KEYS[screen] || []) { const v = txt(raw.text?.[k], 80); if (v) out.text[k] = v; }
  const places = new Set(["top", "bottom", ...ids]);
  const seen = new Set<string>();
  for (const b of (Array.isArray(raw.blocks) ? raw.blocks : []).slice(0, 8)) {
    if (!b || typeof b !== "object") continue;
    const id = String(b.id || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24) || `b${seen.size + 1}`;
    if (seen.has(id)) continue;
    const after = places.has(String(b.after || "top")) ? String(b.after || "top") : "top";
    const link = screenLinkOk(b.link) ? String(b.link).slice(0, 300) : "";
    if (b.type === "banner") {
      const image = String(b.image || "");
      if (!/^(https:\/\/[^\s"'<>]+|\/api\/files\/[\w-]+)$/.test(image)) continue;
      out.blocks.push({ id, type: "banner", image: image.slice(0, 400), link, title: txt(b.title, 60), after });
    } else if (b.type === "notice") {
      const title = txt(b.title, 60), body = txt(b.body, 160);
      if (!title && !body) continue;
      const blk: any = { id, type: "notice", title, body, cta: link ? txt(b.cta, 24) : "", link, after };
      for (const c of ["bg", "fg", "accent"]) if (HEX.test(String(b[c] || ""))) blk[c] = b[c];
      out.blocks.push(blk);
    } else continue;
    seen.add(id);
  }
  return out;
}
const screenKey = (s: string) => `setting:screen_layout:${s}`;
export async function getScreenLayout(screen: string): Promise<any> {
  if (!(screen in SCREEN_SECTIONS)) return null;
  try { return cleanScreenLayout(screen, await ephemeralGet(screenKey(screen))); } catch { return null; }
}
export async function setScreenLayout(screen: string, raw: any, by: string) {
  if (!(screen in SCREEN_SECTIONS)) throw new Error("BAD_SCREEN");
  const v = raw === null ? null : cleanScreenLayout(screen, raw);
  await ephemeralSet(screenKey(screen), v ? { ...v, by, at: new Date().toISOString() } : { reset: true, by, at: new Date().toISOString() }, TEN_YEARS);
  return v;
}
