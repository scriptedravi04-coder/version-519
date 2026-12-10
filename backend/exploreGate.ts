// Session 43 (Ravi): a creator who signs up and onboards shows on Explore only after an admin
// approves them from the waitlist (same gate as the creator form). Creators already on Explore
// before this change stay listed (Ravi: "wase hi rehne do") — the gate applies to profiles
// created from EXPLORE_GATE_FROM on. Rejected profiles never show.
export const EXPLORE_GATE_FROM = Date.parse("2026-10-10T00:00:00Z");

// v349 (Ravi): Admin → Users → creator → "Hide from Explore & Meet the Creators"
// (creator_profiles.hidden_from_explore). Hidden ≠ banned: the creator's own profile, deals, chats
// and direct /creator/:id link keep working — they only drop out of the lists brands / the public browse.
export function isHiddenFromExplore(row: any): boolean {
  const v = row?.hidden_from_explore;
  return v === true || v === 1 || String(v).toLowerCase() === "true";
}

// v357 (Ravi: "register karte hi Explore pe aa jaata hai, waitlist mein nahi jaata"): the database fills
// creator_profiles.profile_status with "approved" by DEFAULT, so a creator who only signed up (profile row made by
// an autosave / first profile load) looked approved without any admin review. From EXPLORE_GATE_FROM on, a
// self-registered (claimed) profile counts as approved ONLY when an admin reviewed it (reviewed_at is set by
// Admin → Waitlist approve and by Admin → creator edit). Unclaimed profiles from the creator form are made by the
// admin approval itself (reviewed_at set) and existing creators from before the gate stay as they are.
export function approvedByAdmin(row: any, gateFrom: number = EXPLORE_GATE_FROM): boolean {
  if (!row) return false;
  const status = String(row.profile_status || "").toLowerCase();
  if (status !== "approved") return false;
  if (row.reviewed_at) return true;
  if (row.is_claimed === false || String(row.creator_type || "").toLowerCase() === "unclaimed") return true;
  const created = Date.parse(row.created_at || row.inserted_at || "");
  if (!Number.isFinite(created) || created < gateFrom) return true; // existing creators stay listed
  return false; // "approved" only by the database default → still waiting for review
}

/** v357: a creator who still needs the admin's review — shown in Admin → Waitlist, never on Explore. */
export function awaitingReview(row: any, gateFrom: number = EXPLORE_GATE_FROM): boolean {
  if (!row || row.is_deleted) return false;
  const status = String(row.profile_status || "").toLowerCase();
  if (status === "rejected") return false;
  if (status === "approved") return !approvedByAdmin(row, gateFrom);
  if (status === "under_review" || status === "pending" || status === "draft") return true;
  return false;
}

export function visibleOnExplore(row: any, gateFrom: number = EXPLORE_GATE_FROM): boolean {
  if (!row) return false;
  if (isHiddenFromExplore(row)) return false; // v349: admin hid this creator from Explore
  const status = String(row.profile_status || "").toLowerCase();
  if (status === "rejected") return false;
  if (status === "approved") return approvedByAdmin(row, gateFrom); // v357: not the DB default
  const created = Date.parse(row.created_at || row.inserted_at || "");
  if (!Number.isFinite(created) || created < gateFrom) return true; // existing creators stay listed
  return false; // new and not approved yet → waitlist first
}

/** v419 (Ravi: "explore pe ek hi profile dikhe"): one card per Instagram handle. When two visible profiles share a handle
 *  (the same person made two accounts), the one an admin reviewed wins, then the claimed one, then more followers, then the
 *  older account. Rows without a handle are kept as they are. Order of the list is kept. */
export function dedupeByInstagram<T = any>(rows: T[]): T[] {
  if (!Array.isArray(rows)) return rows;
  const key = (r: any) => String(r?.instagram_handle || r?.handle || "").trim().toLowerCase().replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/^@+/, "").replace(/[/?#].*$/, "");
  const score = (r: any) => [r?.reviewed_at ? 1 : 0, r?.is_claimed === false || String(r?.creator_type || "").toLowerCase() === "unclaimed" ? 0 : 1, Number(r?.followers_instagram || r?.follower_count || r?.followers || 0) || 0, -(Date.parse(r?.created_at || "") || 0)];
  const better = (a: any, b: any) => { const x = score(a), y = score(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
  const best = new Map<string, any>();
  for (const r of rows) { const k = key(r); if (!k) continue; const cur = best.get(k); if (!cur || better(r, cur)) best.set(k, r); }
  return rows.filter((r) => { const k = key(r); return !k || best.get(k) === r; });
}

/* v525 (Ravi: "admin mein 'Live on Explore' dikh raha hai par Explore mein nahi aa rahi"): Explore's answer had the
   private fields taken out (reviewed_at, hidden_from_explore) BEFORE this gate ran, so every self-registered creator
   approved after 10 Oct looked "never reviewed" and was dropped — only the creator-form (unclaimed) profiles showed.
   The gate now reads those two fields straight from the database (one small cached read), decides, and marks the rows
   it lets through with approved_by_team: true and reviewed_at: "reviewed" (no date) so the app's own check — also in
   builds already on phones — agrees. The real review date and the hidden flag stay out of the answer. */
type ReviewInfo = Map<string, { r: boolean; h: boolean }>;
let reviewCache: { at: number; map: ReviewInfo } | null = null;
const REVIEW_TTL_MS = 5 * 60 * 1000;
export async function loadExploreReview(client: any, now = Date.now()): Promise<ReviewInfo | null> {
  if (reviewCache && now - reviewCache.at < REVIEW_TTL_MS) return reviewCache.map;
  if (!client) return reviewCache?.map || null;
  try {
    const map: ReviewInfo = new Map();
    for (let from = 0; from < 10000; from += 1000) {
      const { data, error } = await client.from("creator_profiles").select("user_id, reviewed_at, hidden_from_explore")
        .order("user_id", { ascending: true }).range(from, from + 999);
      if (error) throw error;
      for (const r of data || []) map.set(String(r.user_id), { r: Boolean(r.reviewed_at), h: isHiddenFromExplore(r) });
      if (!data || data.length < 1000) break;
    }
    reviewCache = { at: now, map };
    return map;
  } catch { return reviewCache?.map || null; }
}
export function __resetExploreReview() { reviewCache = null; }
/** Pure: the Explore list a brand / visitor gets. */
export function gateExploreRows(rows: any[], info: ReviewInfo | null, gateFrom: number = EXPLORE_GATE_FROM): any[] {
  if (!Array.isArray(rows)) return rows;
  const merged = rows.map((r) => {
    const i = r && info?.get(String(r.user_id));
    return i ? { ...r, reviewed_at: i.r ? (r.reviewed_at || "reviewed") : null, hidden_from_explore: i.h } : r;
  });
  return dedupeByInstagram(merged.filter((r) => visibleOnExplore(r, gateFrom))).map((r: any) => {
    const { reviewed_at, hidden_from_explore, ...rest } = r || {};
    // "reviewed" (no date) — apps already on phones check reviewed_at, so they show these creators too
    return { ...rest, reviewed_at: "reviewed", approved_by_team: true };
  });
}
