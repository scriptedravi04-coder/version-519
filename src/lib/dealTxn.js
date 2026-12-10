// v333: one place that decides WHICH transaction row belongs to a deal.
//
// Why: a deal can have more than one row (the v310 double-payout bug left an extra row f3d6d152… on the
// Dell mouse deal with amount 0). Every screen used `rows.find(...)`, so whichever row came first won:
// the receipt showed ₹0.00, the chat payout card fell back to the deal amount (₹13,000) instead of the
// creator's ₹11,700, and Earnings listed the deal twice (one "In hold ₹0"). These helpers always pick the
// row that carries the real money and hide empty copies.

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

export const txnMoney = (t) => Math.max(num(t?.gross_amount), num(t?.amount), num(t?.creator_net_amount), num(t?.net_amount));

export const isTxnPaid = (t) => {
  const ps = String(t?.payout_status || "").toUpperCase();
  return ps === "PAID" || ps === "COMPLETED" || Boolean(t?.utr_number || t?.payout_reference);
};

const isTxnDead = (t) => {
  const st = String(t?.status || "").toUpperCase();
  const ps = String(t?.payout_status || "").toUpperCase();
  return st === "FAILED" || st === "INITIATED" || ps === "CANCELLED";
};

// Higher = better: paid to bank > released > held; then the row with money; then the newest.
const rank = (t) => {
  const ps = String(t?.payout_status || "").toUpperCase();
  let r = 0;
  if (isTxnPaid(t)) r += 4000;
  else if (ps === "RELEASED") r += 3000;
  if (!isTxnDead(t)) r += 1000;
  if (txnMoney(t) > 0) r += 500;
  if (num(t?.creator_net_amount) > 0) r += 100;
  return r;
};

const newer = (a, b) => {
  const ta = new Date(a?.payout_completed_at || a?.updated_at || a?.created_at || 0).getTime() || 0;
  const tb = new Date(b?.payout_completed_at || b?.updated_at || b?.created_at || 0).getTime() || 0;
  return ta >= tb ? a : b;
};

export const better = (a, b) => {
  if (!a) return b;
  if (!b) return a;
  const ra = rank(a), rb = rank(b);
  if (ra !== rb) return ra > rb ? a : b;
  return newer(a, b);
};

/** The best row for a deal / UGC order, given the ids that thread can be known by. */
export function pickDealTxn(rows, ids) {
  const want = new Set((ids || []).filter(Boolean).map(String));
  if (!want.size || !Array.isArray(rows)) return null;
  let best = null;
  for (const t of rows) {
    const keys = [t?.campaign_deal_id, t?.deal_id, t?.ugc_order_id].filter(Boolean).map(String);
    if (keys.some((k) => want.has(k))) best = better(best, t);
  }
  return best;
}

const dealKey = (t) => {
  if (t?.ugc_order_id) return `u:${t.ugc_order_id}`;
  const d = t?.campaign_deal_id || t?.deal_id;
  return d ? `d:${d}` : null;
};

/**
 * Creator lists: one row per deal. A second row for the same deal is a copy (one deal = one payout),
 * so only the best one is kept. Rows with no deal id are left as they are.
 */
export function oneRowPerDeal(rows) {
  if (!Array.isArray(rows)) return [];
  const byKey = new Map();
  const loose = [];
  rows.forEach((t, i) => {
    const k = dealKey(t);
    if (!k) { loose.push([i, t]); return; }
    const cur = byKey.get(k);
    byKey.set(k, cur ? [Math.min(cur[0], i), better(cur[1], t)] : [i, t]);
  });
  return [...byKey.values(), ...loose].sort((a, b) => a[0] - b[0]).map(([, t]) => t);
}

/** What the creator gets in the bank for this row, or null when it isn't recorded yet. */
export const creatorNetOf = (t) => (t && num(t.creator_net_amount) > 0 ? num(t.creator_net_amount) : null);

// ═══ v533 (Ravi's "Receipt & Invoice — developer handoff", Claude Design, 9 Dec) ═══
// Receipt = money moved. Invoice = work done (made when the brand approves the live link).
const UP = (v) => String(v || "").toUpperCase();
const APPROVED_PAYOUT = ["RELEASED", "READY_FOR_RELEASE", "PAYOUT_PENDING_ADMIN", "PROCESSING", "PAID", "COMPLETED"];
/** Where the deal's money is: "cancelled" | "paid_out" | "approved" | "paid". Pure. */
export function docStage(t) {
  if (!t) return "paid";
  const st = UP(t.status), ps = UP(t.payout_status), rs = UP(t.refund_status), ov = String(t.overview_status || t.deal_status || "").toLowerCase();
  if (t.__refund || st === "REFUNDED" || ps === "REFUNDED" || ov === "cancelled" || (rs === "PROCESSED" && num(t.refund_amount) > 0 && !isTxnPaid(t))) return "cancelled";
  if (isTxnPaid(t)) return "paid_out";
  if (APPROVED_PAYOUT.includes(ps) || ov === "released" || ov === "approved") return "approved";
  return "paid";
}
/** The tab the sheet opens on — the newest document. Pure. */
export function defaultDocTab(t, isBrand) {
  const s = docStage(t);
  if (s === "cancelled") return "receipt";
  if (isBrand) return s === "paid" ? "receipt" : "invoice";
  return s === "paid_out" ? "receipt" : "invoice";
}
const yymmdd = (d) => {
  const x = d ? new Date(d) : null;
  if (!x || Number.isNaN(x.getTime())) return "000000";
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "2-digit", month: "2-digit", day: "2-digit" }).formatToParts(x);
  const g = (k) => p.find((q) => q.type === k)?.value || "00";
  return `${g("year")}${g("month")}${g("day")}`;
};
const tail = (id, n) => String(id || "0000").replace(/[^a-z0-9]/gi, "").toUpperCase().slice(0, n).padEnd(n, "0");
/** Separate numbers: payment receipt YBX-R-…, payout receipt YBX-T-…, refund receipt YBX-RF-…, invoice INV-…. Pure. */
export function docNumbers(t) {
  const id = t?.id || t?.transaction_id || "";
  return {
    receipt: `YBX-R-${yymmdd(t?.created_at || t?.paid_at)}${tail(id, 2)}`,
    payout: `YBX-T-${yymmdd(t?.payout_completed_at || t?.payout_released_at || t?.updated_at)}${tail(id, 2)}`,
    refund: `YBX-RF-${yymmdd(t?.refunded_at || t?.updated_at)}${tail(id, 2)}`,
    invoice: `INV-${tail(id, 8)}`,
  };
}
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const two = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`);
const three = (n) => `${n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? " " : ""}` : ""}${n % 100 ? two(n % 100) : ""}`;
/** 800 → "Rupees Eight Hundred only"; Indian grouping (lakh, crore); paise when there are any. Pure. */
export function rupeesInWords(amount) {
  const a = Math.max(0, Number(amount) || 0);
  let r = Math.floor(a);
  const p = Math.round((a - r) * 100);
  if (!r && !p) return "Rupees Zero only";
  const parts = [];
  const crore = Math.floor(r / 1e7); r %= 1e7;
  const lakh = Math.floor(r / 1e5); r %= 1e5;
  const thousand = Math.floor(r / 1e3); r %= 1e3;
  if (crore) parts.push(`${three(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (r) parts.push(three(r));
  const rup = parts.join(" ").trim();
  return `Rupees ${rup || "Zero"}${p ? ` and ${two(p)} Paise` : ""} only`;
}
/** A refund row (Payments list) → the transaction shape the sheet reads (marked as a refund). Pure. */
export function refundRowToTx(r) {
  if (!r) return null;
  return {
    ...r,
    __refund: true,
    gross_amount: num(r.gross_amount) || num(r.amount) || num(r.refund_amount),
    refund_amount: num(r.refund_amount) || num(r.amount),
    refund_status: r.refund_status || "PROCESSED",
    refunded_at: r.refunded_at || r.processed_at || r.updated_at || r.created_at,
  };
}
