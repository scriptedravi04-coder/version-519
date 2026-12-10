import { FeeInfo } from "./BrandFeeSummary"; // v419
import React, { useEffect, useState } from 'react';
import useScrollLock from "../../lib/useScrollLock"; // v415
import usePlatformTax from "../../lib/usePlatformTax";
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { downloadInvoicePDF, downloadDealInvoicePDF, downloadRefundPDF } from '../../utils/invoicePdf';
import { docStage, defaultDocTab, docNumbers, rupeesInWords } from '../../lib/dealTxn'; // v533

import { Presence, PopupBackdrop } from "../common/Popup";
import useBackToClose from "../../lib/popupRules";
import { useAuth } from "../../contexts/AuthContext"; // v514 (#64): the brand's own name on its receipt

// ═══ v533 (Ravi, Claude Design "Ybex · Receipt & Invoice — developer handoff", 9 Dec): one sheet, two tabs.
//   Receipt = money moved (brand payment · creator payout · refund). Invoice = work done (made when the brand approves).
//   Brand: just paid → receipt (+ invoice tab locked with "where this deal is"); approved → invoice; cancelled → refund
//   receipt, no invoice. Creator: before approval only the deal status; approved → invoice (+ "payout on the way");
//   paid out → payout receipt with UTR. Creators never see "platform fee" — "Convenience fee & TDS". Same numbers as before. ═══

const F = "'DM Sans', ui-sans-serif, system-ui, sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace";
const font = (w, s, lh) => `${w} ${s}px${lh ? `/${lh}` : ""} ${F}`;
const TONES = {
  brand: { g1: "#7C3AED", g2: "#5B21B6", ink: "#6D28D9", shadow: "rgba(76,29,149,.35)" },
  refund: { g1: "#475569", g2: "#1E293B", ink: "#334155", shadow: "rgba(30,41,59,.4)" },
  payout: { g1: "#2F8F68", g2: "#1E6A4C", ink: "#1E6A4C", shadow: "rgba(6,78,59,.4)" },
};
const initials = (n) => String(n || "").replace(/^@/, "").split(/[\s._]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "Y";
const fmtDate = (d, withTime) => {
  const x = d ? new Date(d) : null;
  if (!x || Number.isNaN(x.getTime())) return "";
  const day = x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  if (!withTime) return day;
  const t = x.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).replace(/\b(am|pm)\b/g, (s) => s.toUpperCase());
  return `${day} · ${t}`;
};
const shortDate = (d) => { const s = fmtDate(d); return s ? s.slice(0, 6) : ""; };
const Tick = ({ color = "#fff", size = 12, w = 3.5 }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
);

function Hero({ tone, badge, icon, line, amount, sub }) {
  const t = TONES[tone];
  const [rup, pai] = Number(amount || 0).toFixed(2).split(".");
  return (
    <div style={{ position: "relative", overflow: "hidden", padding: "20px 20px 22px", background: `linear-gradient(140deg,${t.g1} 0%,${t.g2} 100%)`, color: "#fff" }}>
      <div style={{ position: "absolute", right: -60, top: -70, width: 220, height: 220, borderRadius: "50%", background: "rgba(255,255,255,.08)" }} />
      <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ font: font(800, 19), letterSpacing: "-.3px" }}>Ybex.</span>
        <span style={{ padding: "5px 10px", borderRadius: 999, border: "1px solid rgba(255,255,255,.45)", font: font(700, 10.5), letterSpacing: ".12em" }}>{badge}</span>
      </div>
      <div style={{ position: "relative", marginTop: 18, display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ width: 30, height: 30, borderRadius: 15, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>{icon}</span>
        <span style={{ font: font(600, 15) }}>{line}</span>
      </div>
      <div style={{ position: "relative", marginTop: 10, font: font(800, 46, 1), letterSpacing: "-1.5px" }}>₹{Number(rup).toLocaleString('en-IN')}<span style={{ fontSize: 22, opacity: 0.75 }}>.{pai}</span></div>
      {sub ? <div style={{ position: "relative", marginTop: 10, font: font(500, 13), color: "rgba(255,255,255,.88)" }}>{sub}</div> : null}
    </div>
  );
}
function Parties({ payer, payee, handle }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: 14, borderRadius: 16, background: "#F7F7FA" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ width: 36, height: 36, borderRadius: 12, background: "#E0F2FE", color: "#0369A1", font: font(700, 13), display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{initials(payer)}</span>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}><span style={{ font: font(600, 11), letterSpacing: ".08em", color: "#6B7280" }}>FROM · BRAND</span><span style={{ font: font(700, 15, 1.25), color: "#0A0A0A", overflowWrap: "anywhere" }}>{payer}</span></div>
      </div>
      <div style={{ marginLeft: 17, height: 14, borderLeft: "2px dashed #C9C9D4" }} />
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ width: 36, height: 36, borderRadius: 18, background: "linear-gradient(135deg,#E879F9,#A78BFA)", color: "#fff", font: font(700, 13), display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{initials(payee)}</span>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}><span style={{ font: font(600, 11), letterSpacing: ".08em", color: "#6B7280" }}>TO · CREATOR</span><span style={{ font: font(700, 15, 1.25), color: "#0A0A0A", overflowWrap: "anywhere" }}>{payee}{handle ? <span style={{ fontWeight: 500, color: "#6B7280" }}> {handle}</span> : null}</span></div>
      </div>
    </div>
  );
}
function ItemRow({ title, sub, amount }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}><span style={{ font: font(700, 15, 1.35), color: "#0A0A0A" }}>{title}</span><span style={{ font: font(500, 13), color: "#6B7280" }}>{sub}</span></div>
      <span style={{ font: font(700, 15), color: "#0A0A0A", whiteSpace: "nowrap" }}>{amount}</span>
    </div>
  );
}
const Dash = () => <div style={{ borderTop: "1px dashed #E2E2EA" }} />;
function Line({ label, value, valueColor = "#0A0A0A", testid, labelNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }} data-testid={testid}>
      <span style={{ font: font(500, 14), color: "#4B5563" }}>{labelNode || label}</span>
      <span style={{ font: font(600, 14), color: valueColor, whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
}
function TotalBox({ label, value, tone }) {
  const s = tone === "payout" ? { bg: "#ECFDF5", bd: "#A7F3D0", l: "#064E3B", v: "#047857" } : tone === "refund" ? { bg: "#F1F5F9", bd: "#CBD5E1", l: "#0F172A", v: "#1E293B" } : { bg: "#F5F3FF", bd: "#DDD6FE", l: "#3B0764", v: "#6D28D9" };
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 16px", borderRadius: 16, background: s.bg, border: `1px solid ${s.bd}` }}>
      <span style={{ font: font(700, 14), color: s.l }}>{label}</span><span style={{ font: font(800, 24), color: s.v, letterSpacing: "-.5px" }}>{value}</span>
    </div>
  );
}
function IdBoxes({ items }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
      {items.filter(([, v]) => v).map(([k, v]) => (
        <div key={k} style={{ padding: "10px 12px", borderRadius: 12, border: "1px solid #ECECF0", display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
          <span style={{ font: font(600, 10.5), letterSpacing: ".08em", color: "#6B7280" }}>{k}</span><span style={{ font: `600 12.5px ${MONO}`, color: "#0A0A0A", overflowWrap: "anywhere" }}>{v}</span>
        </div>
      ))}
    </div>
  );
}
const Card = ({ children, shadow = "rgba(20,20,40,.3)" }) => (
  <div style={{ borderRadius: 24, overflow: "hidden", background: "#fff", boxShadow: `0 1px 2px rgba(20,20,40,.06),0 16px 32px -20px ${shadow}` }}>{children}</div>
);
const Body = ({ children }) => <div style={{ padding: "18px 16px", display: "flex", flexDirection: "column", gap: 14 }}>{children}</div>;
function Timeline({ title, steps }) {
  return (
    <div style={{ borderRadius: 20, background: "#fff", padding: "18px 16px", display: "flex", flexDirection: "column" }}>
      <span style={{ font: font(700, 11), letterSpacing: ".1em", color: "#6B7280", marginBottom: 14 }}>{title}</span>
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const dot = s.state === "done"
          ? <span style={{ width: 22, height: 22, borderRadius: 11, background: "#10B981", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Tick /></span>
          : s.state === "now"
            ? <span style={{ width: 22, height: 22, borderRadius: 11, background: "#fff", border: "3px solid #7C3AED", boxSizing: "border-box", flexShrink: 0 }} />
            : <span style={{ width: 22, height: 22, borderRadius: 11, background: "#fff", border: "2px solid #D4D4DC", boxSizing: "border-box", flexShrink: 0 }} />;
        return (
          <div key={i} style={{ position: "relative", display: "flex", gap: 12, paddingBottom: last ? 0 : 14 }}>
            {!last && <span style={{ position: "absolute", left: 10, top: 24, bottom: -6, borderLeft: s.state === "done" ? "2px solid #10B981" : "2px dashed #D4D4DC" }} />}
            {dot}
            <div style={{ display: "flex", flexDirection: "column", gap: 1 }}><span style={{ font: font(700, 13.5), color: s.state === "next" ? "#6B7280" : "#0A0A0A" }}>{s.t}</span>{s.s ? <span style={{ font: font(500, 12), color: "#6B7280" }}>{s.s}</span> : null}</div>
          </div>
        );
      })}
    </div>
  );
}
function StatusCard({ iconBg, icon, title, big, text }) {
  return (
    <div style={{ borderRadius: 22, background: "#fff", padding: "26px 18px 20px", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 8, boxShadow: "0 1px 2px rgba(20,20,40,.06),0 16px 32px -22px rgba(20,20,40,.3)" }}>
      <span style={{ width: 60, height: 60, borderRadius: 20, background: iconBg, display: "flex", alignItems: "center", justifyContent: "center" }}>{icon}</span>
      <span style={{ marginTop: 6, font: font(800, 19, 1.25), color: "#0A0A0A" }}>{title}</span>
      {big ? <span style={{ font: font(800, 34), color: "#0A0A0A", letterSpacing: "-1px" }}>{big}</span> : null}
      <span style={{ font: font(500, 14, 1.5), color: "#4B5563" }}>{text}</span>
    </div>
  );
}
const LockIcon = () => <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#6D28D9" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="10" width="16" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>;
const ClockIcon = () => <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#B45309" strokeWidth="2.2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>;
const ShieldIcon = ({ size = 18 }) => <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" style={{ flexShrink: 0, marginTop: 1 }}><path d="M12 2l8 3v6c0 5-3.4 9.4-8 11-4.6-1.6-8-6-8-11V5z" fill="#10B981" /><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function InvoiceDoc({ heading, subheading, note, noteTone, payee, payer, payerGstin, creatorGstin, approvedAt, paidAt, campaignRef, itemTitle, itemSub, amount, gst, nums }) {
  const money = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const total = amount + (gst || 0);
  const meta = [["Invoice date", approvedAt ? `${fmtDate(approvedAt)} · work approved` : "—"], ["Paid into escrow", fmtDate(paidAt) || "—"], ...(campaignRef ? [["Campaign ID", campaignRef]] : [])];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} data-testid="invoice-doc">
      <div style={{ display: "flex", flexDirection: "column", gap: 2, padding: "0 4px" }}><span style={{ font: font(700, 17), color: "#0A0A0A" }}>{heading}</span><span style={{ font: font(500, 13), color: "#6B7280" }}>{subheading}</span></div>
      <div style={{ borderRadius: 18, background: "#fff", padding: "18px 16px", display: "flex", flexDirection: "column", gap: 14, boxShadow: "0 1px 2px rgba(20,20,40,.06),0 16px 32px -22px rgba(20,20,40,.35)", borderTop: "5px solid #6D28D9" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ font: font(800, 22), color: "#0A0A0A", letterSpacing: "-.3px" }}>INVOICE</span><span style={{ font: `600 12px ${MONO}`, color: "#4B5563" }}>{nums.invoice}</span></div>
          <span style={{ padding: "5px 10px", borderRadius: 999, background: "#DCFCE7", color: "#166534", font: font(700, 11), letterSpacing: ".06em" }}>PAID</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}><span style={{ font: font(700, 10.5), letterSpacing: ".1em", color: "#6B7280" }}>FROM</span><span style={{ font: font(700, 13), color: "#0A0A0A", overflowWrap: "anywhere" }}>{payee}</span><span style={{ font: font(500, 11.5), color: "#4B5563" }}>{creatorGstin ? `GSTIN ${creatorGstin}` : "Creator on Ybex"}</span></div>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}><span style={{ font: font(700, 10.5), letterSpacing: ".1em", color: "#6B7280" }}>BILL TO</span><span style={{ font: font(700, 13), color: "#0A0A0A", overflowWrap: "anywhere" }}>{payer}</span><span style={{ font: font(500, 11.5), color: "#4B5563" }} data-testid="invoice-brand-gstin">{payerGstin ? `GSTIN ${payerGstin}` : "GSTIN not added"}</span></div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 5, padding: "10px 12px", borderRadius: 12, background: "#F7F7FA" }}>
          {meta.map(([k, v]) => <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span style={{ font: font(500, 12), color: "#6B7280" }}>{k}</span><span style={{ font: font(600, 12), color: "#0A0A0A", textAlign: "right" }}>{v}</span></div>)}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", font: font(700, 10.5), letterSpacing: ".1em", color: "#6B7280" }}><span>ITEM</span><span>AMOUNT</span></div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start", paddingBottom: 10, borderBottom: "1px solid #F1F1F5" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}><span style={{ font: font(700, 13.5), color: "#0A0A0A" }}>{itemTitle}</span><span style={{ font: font(500, 11.5), color: "#6B7280" }}>{itemSub}</span></div>
            <span style={{ font: font(700, 13.5), color: "#0A0A0A", whiteSpace: "nowrap" }}>{money(amount)}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span style={{ font: font(500, 12), color: "#6B7280" }}>Subtotal</span><span style={{ font: font(600, 12), color: "#0A0A0A" }}>{money(amount)}</span></div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span style={{ font: font(500, 12), color: "#6B7280" }}>GST</span><span style={{ font: font(600, 12), color: "#0A0A0A" }}>{gst ? money(gst) : "Not charged"}</span></div>
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", paddingTop: 10, borderTop: "2px solid #0A0A0A" }}><span style={{ font: font(800, 14), color: "#0A0A0A" }}>Total</span><span style={{ font: font(800, 22), color: "#6D28D9", letterSpacing: "-.4px" }}>{money(total)}</span></div>
        <span style={{ font: font(500, 11.5), color: "#6B7280" }}>{rupeesInWords(total)}</span>
        <div style={{ display: "flex", flexDirection: "column", gap: 3, padding: "10px 12px", borderRadius: 12, border: "1px solid #ECECF0" }}><span style={{ font: font(700, 10.5), letterSpacing: ".1em", color: "#6B7280" }}>PAYMENT</span><span style={{ font: font(600, 12), color: "#0A0A0A" }}>Paid via Ybex escrow · Receipt {nums.receipt}</span></div>
        <div style={{ display: "flex", justifyContent: "space-between", font: font(500, 10.5), color: "#6B7280" }}><span>Computer-generated · no signature needed</span><span>ybexmedia.in</span></div>
      </div>
      <div style={{ display: "flex", gap: 10, alignItems: "center", padding: "12px 14px", borderRadius: 14, background: noteTone === "green" ? "#ECFDF5" : "#F5F3FF" }}><span style={{ font: font(500, 12.5), color: noteTone === "green" ? "#065F46" : "#3B0764", flex: 1 }}>{note}</span></div>
    </div>
  );
}

function InvoiceModalBody({ transaction, isBrand, creatorName, brandName, creatorHandle, tab: tabProp, onClose }) {
  const { user: me } = useAuth() || {};
  useBackToClose(true, () => onClose?.()); // v457: phone / browser Back closes this popup
  const tax = usePlatformTax(); // session 34: real GSTIN only when the admin switched GST on
  // v415: page behind doesn't scroll; Escape closes
  useScrollLock(Boolean(transaction));
  useEffect(() => {
    if (!transaction) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [transaction, onClose]);
  const stage = docStage(transaction);
  const [tab, setTab] = useState(() => tabProp || defaultDocTab(transaction, isBrand));
  if (!transaction) return null;

  // v333: `gross_amount ?? amount` kept a stored 0 and the receipt read ₹0.00 although ₹11,700 was paid.
  const firstPositive = (...v) => { for (const x of v) { const n = Number(x); if (Number.isFinite(n) && n > 0) return n; } return 0; };
  const amount = firstPositive(transaction.gross_amount, transaction.amount, transaction.agreed_amount, transaction.deal_amount,
    Number(transaction.creator_net_amount || 0) + Number(transaction.platform_fee_amount || 0));
  // Session 58: the fee is what was stored (0 on a zero-fee deal) — never an assumed 10% / 15%.
  const storedFee = transaction.platform_fee_amount !== undefined && transaction.platform_fee_amount !== null && transaction.platform_fee_amount !== "" ? Number(transaction.platform_fee_amount) : null;
  const storedNet = transaction.creator_net_amount !== undefined && transaction.creator_net_amount !== null && transaction.creator_net_amount !== "" ? Number(transaction.creator_net_amount) : null;
  const platformFee = storedFee !== null && storedFee > 0 ? storedFee
    : (storedNet !== null && storedNet > 0 && amount > storedNet ? Math.round((amount - storedNet) * 100) / 100 : 0);
  const netAmount = Number.isFinite(storedNet) && storedNet !== null && storedNet > 0 ? storedNet : Math.round((amount - platformFee) * 100) / 100;
  // v365: the brand's convenience fee (split model) + coupon, and the total the brand really paid.
  const brandFee = Math.max(0, Number(transaction.brand_fee_amount || 0) + Number(transaction.brand_fee_gst || 0));
  const brandPaid = Number(transaction.brand_paid_amount || 0) > 0 ? Number(transaction.brand_paid_amount) : amount + brandFee;
  const feeOnly = Math.max(0, Number(transaction.brand_fee_amount || 0));
  const feeGst = Math.max(0, Number(transaction.brand_fee_gst || 0));
  const unsplitFee = brandFee === 0 && brandPaid > amount ? Math.round((brandPaid - amount) * 100) / 100 : 0;
  const showBrandFee = isBrand && (brandFee > 0 || unsplitFee > 0 || transaction.brand_fee_pct != null);
  const money = (n) => `₹${(Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const isUgcTx = Boolean(transaction.ugc_order_id || transaction.order_type === "ugc" || transaction.type === "ugc_order" || transaction.deal_type === "ugc" || transaction.kind === "ugc");
  const campaignName = transaction.campaign_title || transaction.title || (transaction.deals && transaction.deals.campaigns ? transaction.deals.campaigns.title : "") || (isUgcTx ? "UGC brief" : "Campaign deal");
  const deliverable = String(transaction.deliverable_summary || transaction.deliverables_text || (isUgcTx ? "UGC video" : "Content deliverables"));
  const kindLine = `${isUgcTx ? "UGC order" : "Campaign"} · ${deliverable}`;
  const txnRef = String(transaction.payment_id || transaction.razorpay_payment_id || transaction.order_id || transaction.zaakpay_order_id || "");
  const nums = docNumbers(transaction);
  const ownBrand = isBrand ? (me?.company_name || me?.brand_name || me?.name || "") : "";
  const payer = brandName || transaction.brand_name || transaction.company_name || ownBrand || "Brand";
  const payeeRaw = String(transaction.payee || transaction.payee_name || creatorName || "").trim();
  const many = payeeRaw.match(/^(\d+)\s+creators?$/i);
  const payee = many ? (Number(many[1]) > 1 ? `Creators (${many[1]})` : "Creator") : (payeeRaw || "Content Creator");
  const handle = creatorHandle || transaction.creator_username ? `@${String(creatorHandle || transaction.creator_username).replace(/^@/, "")}` : "";
  const paidAt = transaction.paid_at || transaction.created_at;
  const approvedAt = transaction.live_link_approved_at || transaction.approved_at || transaction.payout_released_at || transaction.released_at || (stage === "approved" || stage === "paid_out" ? transaction.updated_at : null);
  const payoutAt = transaction.payout_completed_at;
  const utr = String(transaction.utr_number || transaction.payout_reference || "").trim();
  const method = transaction.payment_method || transaction.method || "";
  const bank = transaction.payout_account_masked || (transaction.bank_name && transaction.bank_last4 ? `${transaction.bank_name} ••${transaction.bank_last4}` : "your bank");
  const campaignRef = transaction.campaign_id ? `YBX-CMP-${String(transaction.campaign_id).replace(/[^a-z0-9]/gi, "").slice(-4).toUpperCase()}` : "";
  const brandShort = String(payer).split(/\s+/)[0];
  const refundAmt = Number(transaction.refund_amount || 0) > 0 ? Number(transaction.refund_amount) : brandPaid;
  const isBrandView = Boolean(isBrand);
  const go = (to) => { onClose?.(); try { window.history.pushState(null, "", to); window.dispatchEvent(new PopStateEvent("popstate")); } catch { /* ignore */ } };

  const docs = {
    receipt: () => downloadInvoicePDF({ ...transaction, brand_name: payer }, isBrand, payee)?.catch?.(() => {}),
    payout: () => downloadInvoicePDF({ ...transaction, brand_name: payer }, false, payee)?.catch?.(() => {}),
    refund: () => downloadRefundPDF({ ...transaction, brand_name: payer }, payee)?.catch?.(() => {}),
    invoice: () => downloadDealInvoicePDF({ ...transaction, brand_name: payer }, { payee, approvedAt, campaignRef, deliverable, campaignName })?.catch?.(() => {}),
  };
  const share = async (what) => {
    const text = what === "invoice"
      ? `Invoice ${nums.invoice} · ${payee} → ${payer} · ${money(amount)} · ${campaignName} (via Ybex)`
      : what === "refund" ? `Ybex refund ${nums.refund} · ${money(refundAmt)} refunded · ${campaignName}`
        : what === "payout" ? `Ybex payout ${nums.payout} · ${money(netAmount)} sent · UTR ${utr || "—"}`
          : `Ybex payment receipt ${nums.receipt} · ${money(showBrandFee ? brandPaid : amount)} paid to ${payee} for ${campaignName}`;
    try { if (navigator.share) { await navigator.share({ title: "Ybex", text }); return; } } catch { return; }
    try { await navigator.clipboard.writeText(text); toast.success("Copied — paste it anywhere"); } catch { toast.error("Couldn't share right now."); }
  };

  // ── what each tab shows ──
  const tone = stage === "cancelled" ? "refund" : isBrandView ? "brand" : "payout";
  const title = stage === "cancelled" ? "Refund" : isBrandView ? "Payment" : "Payout";
  let content = null; let buttons = null;
  const dl = (label, fn, t = tone) => (
    <button type="button" onClick={fn} data-testid="doc-download" style={{ flex: 1.7, height: 52, borderRadius: 16, border: 0, background: `linear-gradient(135deg,${TONES[t].g1},${TONES[t].g2})`, color: "#fff", font: font(700, 15), display: "flex", alignItems: "center", justifyContent: "center", gap: 8, boxShadow: `0 10px 22px -10px ${TONES[t].shadow}`, cursor: "pointer" }}>
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12M7 10l5 5 5-5M5 21h14" /></svg>{label}
    </button>
  );
  const shareBtn = (what) => (
    <button type="button" onClick={() => share(what)} style={{ flex: 1, height: 52, borderRadius: 16, border: "1px solid #E4E4EB", background: "#fff", color: "#0A0A0A", font: font(700, 15), display: "flex", alignItems: "center", justifyContent: "center", gap: 8, cursor: "pointer" }}>
      <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#0A0A0A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 15V3M7 8l5-5 5 5M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6" /></svg>Share
    </button>
  );
  const plain = (label, fn) => <button type="button" onClick={fn} style={{ flex: 1, height: 52, borderRadius: 16, border: "1px solid #E4E4EB", background: "#fff", color: "#0A0A0A", font: font(700, 15), cursor: "pointer" }}>{label}</button>;
  const invoiceDoc = (
    <InvoiceDoc
      heading={isBrandView ? `Invoice from ${payee}` : `Your invoice to ${brandShort}`}
      subheading={isBrandView ? "Made through Ybex when you approved the work" : "Ybex shares this with the brand for you"}
      note={isBrandView ? "Made when you approved the work. Use it for your books / GST." : "Your PAN and bank details are never shown on this invoice."}
      noteTone={isBrandView ? "purple" : "green"}
      payee={payee} payer={payer} payerGstin={transaction.brand_gstin} creatorGstin={transaction.creator_gstin}
      approvedAt={approvedAt} paidAt={paidAt} campaignRef={campaignRef}
      itemTitle={`${deliverable} × 1`} itemSub={`${campaignName} · SAC 998361 · usage as per brief`}
      amount={amount} gst={Number(transaction.creator_gst_amount || 0)} nums={nums}
    />
  );

  if (stage === "cancelled") {
    if (tab === "receipt") {
      content = (
        <Card shadow={TONES.refund.shadow}>
          <Hero tone="refund" badge="REFUND RECEIPT" line={transaction.refund_method ? `Refunded to your ${transaction.refund_method}` : "Refunded to you"}
            icon={<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#334155" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14L4 9l5-5" /><path d="M4 9h11a5 5 0 0 1 0 10h-3" /></svg>}
            amount={refundAmt} sub={[fmtDate(transaction.refunded_at, true), refundAmt >= brandPaid ? "full amount" : "part refund"].filter(Boolean).join(" · ")} />
          <Body>
            <ItemRow title={campaignName} sub={kindLine} amount={money(amount)} />
            <Dash />
            {transaction.refund_reason ? <div style={{ display: "flex", flexDirection: "column", gap: 4, padding: "12px 14px", borderRadius: 14, background: "#F7F7FA" }}><span style={{ font: font(700, 11), letterSpacing: ".1em", color: "#6B7280" }}>REASON</span><span style={{ font: font(600, 13.5), color: "#0A0A0A" }}>{transaction.refund_reason}</span></div> : null}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}><Line label="You paid" value={money(brandPaid)} /><Line label="Deductions" value={money(Math.max(0, brandPaid - refundAmt))} /></div>
            <TotalBox label="Refunded" value={money(refundAmt)} tone="refund" />
            <div style={{ display: "flex", gap: 10, padding: "12px 14px", borderRadius: 16, background: "#FFFBEB" }}><span style={{ font: font(500, 12.5), color: "#78350F" }}>UPI refunds usually reach in a few hours. Bank / card can take 5–7 working days.</span></div>
            <IdBoxes items={[["REFUND NO", nums.refund], ["REFUND ID", transaction.refund_reference || transaction.refund_id]]} />
            <span style={{ textAlign: "center", font: font(500, 11.5), color: "#6B7280" }}>Original payment: {nums.receipt} · Ybex Media, Jaipur</span>
          </Body>
        </Card>
      );
      buttons = <>{shareBtn("refund")}{dl("Download receipt", docs.refund, "refund")}</>;
    } else {
      content = <StatusCard iconBg="#F1F5F9" icon={<svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#475569" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 3h9l4 4v14H6z" /><path d="M9 12l6 6M15 12l-6 6" /></svg>}
        title="No invoice for this deal" text="The deal was cancelled before the work was approved, so nothing was billed. Your refund receipt is in the Receipt tab." />;
      buttons = plain(isBrandView ? "Back to payments" : "Close", () => onClose?.());
    }
  } else if (isBrandView) {
    if (tab === "receipt") {
      content = (
        <Card shadow={TONES.brand.shadow}>
          <Hero tone="brand" badge="PAYMENT RECEIPT" icon={<Tick color="#6D28D9" size={18} w={3.2} />}
            line={stage === "paid" ? "Paid · held safely in escrow" : stage === "approved" ? "Paid · work approved" : "Paid · creator paid out"}
            amount={showBrandFee ? brandPaid : amount} sub={[fmtDate(paidAt, true), method].filter(Boolean).join(" · ")} />
          <Body>
            <Parties payer={payer} payee={payee} handle={handle} />
            <ItemRow title={campaignName} sub={kindLine} amount={amount > 0 ? money(amount) : "—"} />
            <Dash />
            {showBrandFee && (brandFee > 0 || unsplitFee > 0) ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }} data-testid="invoice-brand-fee">
                <Line labelNode={<FeeInfo label={unsplitFee > 0 ? "Convenience fee & GST" : "Convenience fee"} withGstLine={feeGst > 0 && unsplitFee === 0} />} value={money(unsplitFee > 0 ? unsplitFee : feeGst > 0 ? feeOnly : brandFee)} />
                {feeGst > 0 && unsplitFee === 0 && <Line testid="invoice-brand-fee-gst" label="GST on convenience fee" value={money(feeGst)} />}
                {transaction.coupon_code && <span style={{ font: font(500, 12.5), color: "#047857" }}>Coupon {transaction.coupon_code} applied</span>}
              </div>
            ) : (
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}><div style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ font: font(600, 14), color: "#0A0A0A" }}>Convenience fee</span><span style={{ font: font(500, 12.5), color: "#047857" }}>Free for brands</span></div><span style={{ font: font(600, 14), color: "#0A0A0A" }}>₹0.00</span></div>
            )}
            <TotalBox label="Total paid" value={money(showBrandFee ? brandPaid : amount)} tone="brand" />
            <div style={{ display: "flex", gap: 10, padding: "12px 14px", borderRadius: 16, background: "#ECFDF5" }}><ShieldIcon /><div style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ font: font(700, 13.5), color: "#065F46" }}>Protected by Ybex escrow</span><span style={{ font: font(500, 12.5, 1.45), color: "#065F46" }}>{stage === "paid" ? "Creator gets paid only after you approve the live link." : "Released to the creator after you approved the work."}</span></div></div>
            <IdBoxes items={[["RECEIPT NO", nums.receipt], ["TRANSACTION ID", txnRef]]} />
            {!transaction.brand_gstin ? (
              <button type="button" onClick={() => go("/brand/kyc")} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", borderRadius: 14, border: "1px solid #ECECF0", background: "#fff", textAlign: "left", cursor: "pointer" }}>
                <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ font: font(700, 13.5), color: "#0A0A0A" }}>Need a GST invoice?</span><span style={{ font: font(500, 12), color: "#6B7280" }}>Add your GSTIN once, all invoices update</span></span>
                <span style={{ font: font(700, 13), color: "#6D28D9" }}>Add GSTIN</span>
              </button>
            ) : null}
            <span style={{ textAlign: "center", font: font(500, 11.5), color: "#6B7280" }}>Computer-generated receipt · Ybex Media, Jaipur{tax.gstRegistered ? ` · GSTIN ${tax.gstin}` : ""} · ybexmedia.in</span>
          </Body>
        </Card>
      );
      buttons = <>{shareBtn("receipt")}{dl("Download receipt", docs.receipt, "brand")}</>;
    } else if (stage === "paid") {
      content = (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <StatusCard iconBg="#F5F3FF" icon={<LockIcon />} title="Invoice not ready yet" text="It's made when you approve the creator's live link. Till then your money stays safe in escrow." />
          <Timeline title="WHERE THIS DEAL IS" steps={[
            { state: "done", t: `You paid ${money(showBrandFee ? brandPaid : amount).replace(".00", "")}`, s: `${shortDate(paidAt)} · receipt in the Receipt tab` },
            { state: "now", t: `${payee} posts & shares the live link`, s: "Waiting for creator" },
            { state: "next", t: "You approve the work", s: "Invoice is made here" },
            { state: "next", t: "Ybex pays the creator", s: "1–2 working days after approval" },
          ]} />
        </div>
      );
      buttons = <>{shareBtn("receipt")}{dl("Download receipt", docs.receipt, "brand")}</>;
    } else {
      content = invoiceDoc;
      buttons = <>{shareBtn("invoice")}{dl("Download invoice", docs.invoice, "brand")}</>;
    }
  } else {
    // creator
    if (tab === "invoice") {
      if (stage === "paid") {
        content = <StatusCard iconBg="#F5F3FF" icon={<LockIcon />} title="Invoice not ready yet" text={`It's made when ${brandShort} approves your live link. Ybex makes it for you — nothing to fill.`} />;
        buttons = plain("Close", () => onClose?.());
      } else {
        content = invoiceDoc;
        buttons = <>{shareBtn("invoice")}{dl("Download invoice", docs.invoice, "payout")}</>;
      }
    } else if (stage === "paid_out") {
      content = (
        <Card shadow={TONES.payout.shadow}>
          <Hero tone="payout" badge="PAYOUT RECEIPT" icon={<Tick color="#1E6A4C" size={18} w={3.2} />} line="Sent to your bank" amount={netAmount}
            sub={[fmtDate(payoutAt, true), bank !== "your bank" ? bank : ""].filter(Boolean).join(" · ")} />
          <Body>
            <Parties payer={payer} payee={payee} handle={handle} />
            <ItemRow title={campaignName} sub={kindLine} amount={money(amount)} />
            <Dash />
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <Line label="Deal amount" value={money(amount)} />
              <Line testid="invoice-creator-fee" label={"Convenience fee & TDS"} value={`${platformFee > 0 ? "− " : ""}${money(platformFee)}`} valueColor="#4B5563" />
            </div>
            <TotalBox label="You received" value={money(netAmount)} tone="payout" />
            <div style={{ display: "flex", flexDirection: "column", padding: "4px 14px", borderRadius: 16, border: "1px solid #ECECF0" }}>
              {[["Brand paid into escrow", shortDate(paidAt)], ["Live link approved", shortDate(approvedAt)], ["Sent to your bank · reaches in a few minutes", shortDate(payoutAt)]].map(([t, d], i) => (
                <div key={t} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderTop: i ? "1px solid #F1F1F5" : "none" }}><span style={{ width: 8, height: 8, borderRadius: 4, background: "#10B981", flexShrink: 0 }} /><span style={{ flex: 1, font: font(500, 13), color: "#0A0A0A" }}>{t}</span><span style={{ font: font(500, 12), color: "#6B7280" }}>{d}</span></div>
              ))}
            </div>
            <IdBoxes items={[["RECEIPT NO", nums.payout], ["UTR (BANK REF)", utr]]} />
            <div style={{ padding: "12px 14px", borderRadius: 14, background: "#F7F7FA", font: font(500, 12.5, 1.45), color: "#4B5563" }}>Not in your account after 24 hrs? Share the UTR with your bank or contact Ybex support.</div>
            <span style={{ textAlign: "center", font: font(500, 11.5), color: "#6B7280" }}>Computer-generated receipt · Ybex Media, Jaipur</span>
          </Body>
        </Card>
      );
      buttons = <>{shareBtn("payout")}{dl("Download receipt", docs.payout, "payout")}</>;
    } else if (stage === "approved") {
      content = (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <StatusCard iconBg="#FEF3C7" icon={<ClockIcon />} title="Payout on the way" big={money(netAmount)} text="Reaches your bank / UPI in 1–2 working days. We'll notify you the moment it's sent." />
          <Timeline title="WHERE YOUR MONEY IS" steps={[
            { state: "done", t: `${brandShort} paid ${money(amount).replace(".00", "")} into escrow`, s: shortDate(paidAt) },
            { state: "done", t: "Your live link was approved", s: `${shortDate(approvedAt)} · invoice ready in the Invoice tab`.replace(/^ · /, "") },
            { state: "now", t: `Sending to ${bank}`, s: "In progress" },
            { state: "next", t: "Payout receipt", s: "Shows here once the money is sent" },
          ]} />
        </div>
      );
      buttons = plain("Close", () => onClose?.());
    } else {
      content = (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <StatusCard iconBg="#ECFDF5" icon={<ShieldIcon size={26} />} title="Brand paid, money is safe" big={money(netAmount)} text={`${brandShort} paid into Ybex escrow. You get it after they approve your live link.`} />
          <Timeline title="WHERE YOUR MONEY IS" steps={[
            { state: "done", t: `${brandShort} paid ${money(amount).replace(".00", "")} into escrow`, s: shortDate(paidAt) },
            { state: "now", t: "You post & share the live link", s: "Then the brand approves it" },
            { state: "next", t: "Invoice + payout", s: "1–2 working days after approval" },
          ]} />
        </div>
      );
      buttons = plain("Close", () => onClose?.());
    }
  }

  return createPortal(
    <PopupBackdrop className="fixed inset-0 z-[99999] bg-slate-900/60 backdrop-blur-[3px] flex items-end sm:items-center justify-center sm:p-4" onClick={onClose /* v415: click outside closes */}>
      <motion.div
        onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal="true" aria-label={stage === "cancelled" ? "Refund receipt" : isBrandView ? "Payment receipt" : "Payout receipt"}
        initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }}
        transition={{ type: "spring", duration: 0.4, bounce: 0 }}
        className="w-full sm:max-w-[420px] h-[100dvh] sm:h-[min(860px,calc(100dvh-32px))] sm:rounded-[32px] overflow-hidden relative flex flex-col"
        style={{ background: "#F2F2F7", fontFamily: F }}
        data-testid="invoice-modal"
      >
        <div style={{ padding: "max(14px, env(safe-area-inset-top)) 16px 10px", display: "flex", flexDirection: "column", gap: 12, background: "rgba(242,242,247,.94)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingTop: 8 }}>
            <button type="button" aria-label="Close" onClick={onClose} style={{ width: 36, height: 36, borderRadius: 18, border: 0, background: "#fff", boxShadow: "0 1px 3px rgba(20,20,40,.12)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", padding: 0 }}>
              <svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#374151" strokeWidth="3" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
            <span style={{ font: font(700, 16), color: "#0A0A0A" }}>{title}</span>
            <span style={{ width: 36 }} />
          </div>
          <div role="tablist" style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", padding: 4, borderRadius: 14, background: "#E4E4EB" }}>
            {[["receipt", "Receipt"], ["invoice", "Invoice"]].map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} data-testid={`doc-tab-${k}`} onClick={() => setTab(k)}
                style={{ height: 36, border: 0, borderRadius: 10, cursor: "pointer", font: font(700, 14), background: tab === k ? "#fff" : "transparent", color: tab === k ? "#0A0A0A" : "#6B7280", boxShadow: tab === k ? "0 1px 3px rgba(20,20,40,.12)" : "none" }}>{l}</button>
            ))}
          </div>
        </div>
        <div className="overscroll-contain" style={{ flex: 1, overflowY: "auto", padding: "6px 16px 16px" }}>{content}</div>
        <div className="no-print" style={{ display: "flex", gap: 10, padding: "12px 16px max(16px, env(safe-area-inset-bottom))", background: "rgba(242,242,247,.96)" }}>{buttons}</div>
      </motion.div>
    </PopupBackdrop>,
    document.body
  );
}

// Session 37: stays mounted for its closing animation.
export default function InvoiceModal(props) {
  return <Presence>{props.transaction && <InvoiceModalBody key="invoicemodal" {...props} />}</Presence>;
}
