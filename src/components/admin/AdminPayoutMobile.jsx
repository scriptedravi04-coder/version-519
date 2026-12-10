import React, { useState, useMemo } from "react";
import { QRCodeSVG } from "qrcode.react";
import { isPaidOut, isRefunded as isRefundedTx } from "../../../backend/adminMoney";
import { Check, Copy, Search, Clock, ShieldCheck, X, ChevronRight, Zap, ArrowUpRight, QrCode, Lock } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";
import { payableAfterRefund } from "../../utils/payoutAfterRefund"; // v431

import { Presence, PopupBackdrop, PopupPanel } from "../common/Popup";
import SettleDealModal from "./SettleDealModal"; // v348
import { ListSkeleton } from "../common/ContentSkeletons"; // v457: skeleton instead of "Loading…" text
/** Session 43 (Ravi: "QR galat hai, apni marzi se generate mat karo"): a real UPI payment QR /
 *  link built ONLY from the creator's registered UPI ID and the exact net amount. No valid UPI ID
 *  → no QR (bank transfer instead). */
export function upiPayUrl(deal) {
  const vpa = String(deal?.upiId || "").trim();
  if (!/^[a-z0-9._-]{2,256}@[a-z][a-z0-9.-]{1,63}$/i.test(vpa)) return null;
  const amount = Number(deal?.netAmount);
  if (!(amount > 0)) return null;
  const q = new URLSearchParams({ pa: vpa, pn: String(deal?.creatorName || "Creator").slice(0, 40), am: amount.toFixed(2), cu: "INR", tn: "Ybex payout" });
  return `upi://pay?${q.toString()}`;
}

/** v497 (Ravi's video: "phone pe / paytm pe click karne par WhatsApp khulta hai"): a plain upi:// link opens whichever
 *  app claims it on the phone — on his iPhone that was WhatsApp. Each button now opens its own app: iPhone by the app's
 *  own scheme, Android by package (falls back to the UPI chooser). Same pa / am / tn as the QR. */
export const UPI_APPS = {
  GPay: { ios: "tez://upi/pay", pkg: "com.google.android.apps.nbu.paisa.user" },
  PhonePe: { ios: "phonepe://pay", pkg: "com.phonepe.app" },
  Paytm: { ios: "paytmmp://pay", pkg: "net.one97.paytm" },
  BHIM: { ios: "bhim://upi/pay", pkg: "in.org.npci.upiapp" },
};
export function upiAppUrl(deal, app, ua = typeof navigator !== "undefined" ? navigator.userAgent : "") {
  const base = upiPayUrl(deal);
  if (!base) return null;
  const meta = UPI_APPS[app];
  if (!meta) return base;
  const qs = base.slice(base.indexOf("?"));
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua))) return `${meta.ios}${qs}`;
  if (/Android/i.test(ua)) return `intent://pay${qs}#Intent;scheme=upi;package=${meta.pkg};S.browser_fallback_url=${encodeURIComponent(base)};end`;
  return base;
}

export default function AdminPayoutMobile({
  transactions = [],
  vaultHeld = 0,
  readyToPayAmount = 0,
  paidTodayAmount = 0,
  growthPercent = null,
  onPayoutCompleted = null,
  loading = false, // v330
  loadError = false, // v330
  onRetry = null, // v330
}) {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("ready"); // 'ready' | 'production' | 'transferred' | 'refunds'
  const [selectedDisbursalDeal, setSelectedDisbursalDeal] = useState(null);
  const [paidIds, setPaidIds] = useState([]); // server said "already paid" — move them out at once
  const [utrInput, setUtrInput] = useState("");
  const [disbursalNote, setDisbursalNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completedSettlement, setCompletedSettlement] = useState(null);
  const [showQrModal, setShowQrModal] = useState(null);
  const [settleTxId, setSettleTxId] = useState(null); // v348: manual settle / refund sheet

  // Normalize queue items
  const queueItems = useMemo(() => {
    const list = [];

    (transactions || []).forEach((t, index) => {
      // Session 56: a UGC brief deposit is paid out per creator order, never from this queue.
      if (t?.is_brief_deposit) return;
      // Same lifecycle rules as the desktop escrow desk (EscrowDashboard.jsx isTxDisbursed /
      // isTxRefunded / isTxApprovedByBrand). Mobile used statuses the server never writes, so
      // real brand-approved payouts never showed as "ready" here (session 23).
      // Session 43 (Ravi: paid payouts still in "Ready to release", every tap said "already marked
      // paid"): the SAME rule the server uses to refuse a second payout (backend/adminMoney.ts).
      // Mobile needed UTR *and* a status, so anything with only one of them stayed "ready".
      const isPaid = isPaidOut(t) || paidIds.includes(String(t.id));
      const isRefunded = isRefundedTx(t);
      const isReady = !isPaid && !isRefunded && (
        t.payout_requested === true || t.is_brand_approved === true ||
        t.payout_status === "READY_FOR_RELEASE" || t.payout_status === "PAYOUT_PENDING_ADMIN" ||
        ["COMPLETED", "APPROVED", "CONTENT_APPROVED", "PAYOUT_REQUESTED"].includes(t.deal_status)
      );
      const isProduction = !isPaid && !isRefunded && !isReady;

      // The server's own numbers. The old fallback invented a 12.5% fee and left GST out of the
      // creator's net — the admin could transfer the wrong amount.
      const gross = Number(t.gross_amount || t.amount || 0);
      const fee = Number(t.platform_fee_amount || t.fee_amount || 0);
      const gst = Number(t.gst_amount || 0);
      // v431 (audit #38): what is still owed after a part refund (server payable_net, else the desktop rule)
      const baseNet = Number(t.creator_net_amount) || Math.max(0, gross - fee - gst);
      const net = t.payable_net !== undefined && t.payable_net !== null && t.payable_net !== "" ? Math.max(0, Number(t.payable_net) || 0) : payableAfterRefund(t, baseNet);

      list.push({
        id: t.id,
        // dealId is for DISPLAY only (last 7 chars). It used to be sent to release-payout too —
        // a truncated id matches no deal. The full ids travel in rawObj.
        dealId: t.ugc_order_id && !t.deal_id ? `UGC ${String(t.ugc_order_id).replace(/^ugcord_/i, "").slice(-6)}` : (String(t.deal_id || t.contract_id || t.id || "").slice(-7) || "—"), // v491: "#gcord_9" → "#UGC 9"
        creatorName: t.creator_name || (t.users && t.users.name) || "Creator Partner",
        brandName: t.brand_name || "Brand Partner",
        deliverableType: t.deliverable_type || t.campaign_title || "UGC edited",
        grossAmount: gross,
        feeAmount: fee,
        netAmount: net,
        type: isPaid ? "transferred" : isRefunded ? "refunds" : isReady ? "ready" : "production",
        // v332: "Ready for disbursal" was shown on in-production and refunded cards too
        timeNotice: isPaid 
          ? `Disbursed · UTR ${t.utr_number || t.payout_reference || 'Confirmed'}` 
          : isRefunded ? "Refunded to brand" : isReady ? "Ready for disbursal" : "Waiting for brand approval",
        utr: t.utr_number || t.payout_reference,
        upiId: t.upi_id || t.creator_upi || (t.payment_details && t.payment_details.upi_id) || "",
        // Session 58 (bug hunt): the overview sends bank_account_no / bank_ifsc / bank_name / bank_holder_name — bank
        // details were always blank here, so bank-only creators couldn't be paid from a phone.
        bankInfo: t.bank_info
          || (t.bank_account_no ? `${t.bank_holder_name ? `${t.bank_holder_name} · ` : ""}${t.bank_name || "Bank"} ${t.bank_account_no}${t.bank_ifsc ? ` · ${t.bank_ifsc}` : ""}` : "")
          || (t.payment_details && t.payment_details.account_number ? `${t.payment_details.bank_name || 'Bank'} ${t.payment_details.account_number} · ${t.payment_details.ifsc || ''}` : ""),
        rawObj: t
      });
    });

    return list;
  }, [transactions, paidIds]);

  const countReady = queueItems.filter((i) => i.type === "ready").length;
  const countProd = queueItems.filter((i) => i.type === "production").length;
  const countTransferred = queueItems.filter((i) => i.type === "transferred").length;
  const countRefunds = queueItems.filter((i) => i.type === "refunds").length;
  const heldCount = countReady + countProd;

  // v491 (Ravi: "admin mobile mein payout sahi se kaam nahi kar rahe"): the same server check the phone Payments
  // list runs BEFORE the pay sheet opens (KYC, payout freeze, refund, already paid) — nobody sends money from the
  // bank app and then gets refused — and the amount shown is what the server will record.
  const [checking, setChecking] = useState(null);
  const startPay = async (item) => {
    const t = item.rawObj || {};
    setChecking(item.id);
    try {
      const { data } = await api.get("admin/escrow/payout-check", { params: { transaction_id: t.id || undefined, deal_id: t.deal_id || undefined, ugc_order_id: t.ugc_order_id || undefined }, bypassCache: true });
      if (data && data.ok === false) {
        if (data.code === "ALREADY_PAID") {
          setPaidIds((ids) => [...new Set([...ids, String(t.id)])]);
          toast.info("This payout is already marked paid. Moved to Transferred.");
          if (onPayoutCompleted) onPayoutCompleted();
          return;
        }
        toast.error(data.error || "Don't send this payout yet — the server can't record it right now.", { duration: 7000 });
        return;
      }
      const payable = Number(data?.payable);
      setSelectedDisbursalDeal(Number.isFinite(payable) && payable > 0 && Math.abs(payable - item.netAmount) >= 0.5 ? { ...item, netAmount: payable } : item);
      setUtrInput("");
    } catch (e) {
      toast.error(e?.response?.data?.error || "Couldn't check this payout. Try again before sending money.");
    } finally { setChecking(null); }
  };

  // v491: "Details" on the phone Payments list opens THAT payout here (…&open=<deal / order / payment id>)
  const openedRef = React.useRef(false);
  React.useEffect(() => {
    if (openedRef.current || !queueItems.length) return;
    let want = "";
    try { want = new URLSearchParams(window.location.search).get("open") || ""; } catch { /* no url */ }
    if (!want) return;
    const hit = queueItems.find((i) => [i.id, i.rawObj?.deal_id, i.rawObj?.ugc_order_id, i.rawObj?.campaign_deal_id].map((x) => String(x || "")).includes(want));
    openedRef.current = true;
    if (!hit) return;
    setActiveTab(hit.type);
    if (hit.type === "ready") startPay(hit);
    else setTimeout(() => document.querySelector(`[data-pay-item="${hit.id}"]`)?.scrollIntoView({ block: "center" }), 300);
  }, [queueItems]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredItems = useMemo(() => {
    let res = queueItems;
    if (activeTab === "ready") res = res.filter((i) => i.type === "ready");
    if (activeTab === "production") res = res.filter((i) => i.type === "production");
    if (activeTab === "transferred") res = res.filter((i) => i.type === "transferred");
    if (activeTab === "refunds") res = res.filter((i) => i.type === "refunds");

    if (search.trim()) {
      const q = search.toLowerCase();
      res = res.filter(
        (i) =>
          i.creatorName.toLowerCase().includes(q) ||
          i.brandName.toLowerCase().includes(q) ||
          i.dealId.toLowerCase().includes(q) ||
          (i.utr && String(i.utr).toLowerCase().includes(q)) // v332: numeric UTRs crashed search
      );
    }
    return res;
  }, [queueItems, activeTab, search]);

  const copyDetails = (item) => {
    const text = [`Beneficiary: ${item.creatorName}`, `Amount: ₹${item.netAmount.toLocaleString("en-IN")}`, item.upiId ? `UPI ID: ${item.upiId}` : "", item.bankInfo ? `Bank: ${item.bankInfo}` : ""].filter(Boolean).join("\n");
    // v491: the copy failed silently on some phones (no clipboard permission) and still said "copied"
    Promise.resolve().then(() => navigator.clipboard.writeText(text))
      .then(() => toast.success("Payout details copied"))
      .catch(() => toast.error("Couldn't copy — long-press the UPI / bank details to select them."));
  };

  const handlePasteUtr = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setUtrInput(text.trim().toUpperCase());
        toast.success("UTR pasted!");
      }
    } catch (e) {
      toast.error("Please enter or paste the UTR manually.");
    }
  };

  const handleConfirmDisbursal = async () => {
    if (!utrInput || utrInput.trim().length < 6) {
      toast.error("Please enter the bank UTR / reference ID (at least 6 characters)."); // v332: matched the real rule
      return;
    }

    try {
      setIsSubmitting(true);
      const deal = selectedDisbursalDeal;

      // Records the payout on the same route the desktop secure payment hold desk uses. The mobile screen used
      // to call admin/payouts/mark-disbursed (no such route), swallow the 404 and announce
      // "disbursed successfully" anyway — nothing was recorded.
      // Same payload as the desktop secure payment hold desk (EscrowDashboard.jsx), with the FULL ids.
      const tx = deal.rawObj || {};
      const targetId = String(tx.deal_id || tx.ugc_order_id || tx.id || "");
      if (!targetId) {
        toast.error("This payout has no deal reference. Use the desktop secure payment hold desk.");
        return;
      }
      const payload = {
        utr_number: utrInput.trim(),
        reason: disbursalNote || "Payout released by admin (mobile)",
        transaction_id: tx.id,
        deal_id: tx.deal_id,
        ugc_order_id: tx.ugc_order_id,
        creator_id: tx.creator_id,
        creator_net_amount: tx.creator_net_amount,
        gross_amount: tx.gross_amount,
        platform_fee_amount: tx.platform_fee_amount, // v491: same payload as the phone Payments list
      };
      try {
        await api.post(`admin/escrow/${encodeURIComponent(targetId)}/release-payout`, payload);
      } catch (err) {
        if (err?.response?.data?.code === "ALREADY_PAID") {
          toast.info(err.response.data.error || "This payout was already paid. Moved to Transferred.");
          setPaidIds((ids) => [...new Set([...ids, String(tx.id)])]);
          setSelectedDisbursalDeal(null);
          setUtrInput("");
          if (onPayoutCompleted) onPayoutCompleted();
          return;
        }
        toast.error(err?.response?.data?.error || err?.response?.data?.detail || "Could not record this payout. Nothing was marked as paid.");
        return;
      }

      toast.success(`₹${deal.netAmount.toLocaleString("en-IN")} marked paid to ${deal.creatorName} · UTR saved`);
      setPaidIds((ids) => [...new Set([...ids, String(tx.id)])]); // v491: leaves "Ready" at once, not after the reload
      
      setCompletedSettlement({
        ...deal,
        recordedUtr: utrInput.trim(),
        recordedNote: disbursalNote.trim(), // v330: shown on the receipt sheet
      });
      setSelectedDisbursalDeal(null);
      setUtrInput("");
      setDisbursalNote("");

      if (onPayoutCompleted) onPayoutCompleted();
    } catch (e) {
      toast.error("Couldn't record this payout. Nothing was marked as paid — please try again."); // v332
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full min-h-screen bg-[#F2F2F7] flex flex-col font-sans" style={{ paddingBottom: "calc(6rem + env(safe-area-inset-bottom))" }}>{/* v332: last card no longer hides under the bottom nav / home bar */}
      {/* 01 ADMIN TOP HEADER */}
      <header className="bg-white border-b border-[#ECECF0] px-4 pt-3 pb-3 sticky top-0 z-20">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-[19px] font-bold tracking-tight text-[#0A0A0A] leading-tight">
            Payout operations
          </h1>
          <div className="h-[26px] px-2.5 rounded-[8px] bg-[#7C3AED] flex items-center gap-1.5 shrink-0">
            <ShieldCheck className="w-3 h-3 text-white stroke-[2.2]" />
            <span className="text-[10px] font-bold tracking-wider text-white">FINANCE</span>
          </div>
        </div>

        {/* SEARCH BAR */}
        <div className="mt-3 relative">
          <Search className="w-4 h-4 text-[#ABABAB] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Creator, brand, UTR or deal ID"
            // v330: 16px so iOS does not zoom the page on focus
            className="w-full h-[42px] rounded-[13px] bg-[#F2F2F7] pl-10 pr-3 text-[16px] text-[#0A0A0A] placeholder-[#ABABAB] focus:outline-none focus:ring-1 focus:ring-[#7C3AED]"
          />
        </div>
      </header>

      {/* v456 (admin UI review #60): plain dark summary card — no fake rising graph, no blur blobs */}
      <div className="p-4">
        <div className="relative overflow-hidden rounded-[20px] bg-[#17122B] p-[18px] text-white">

          <div className="relative z-10">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[10.5px] font-medium tracking-wider uppercase text-white/75">
                  Held in escrow
                </div>
                <div className="text-[30px] font-bold tracking-tight text-white mt-0.5 leading-none">
                  ₹{Number(vaultHeld || 0).toLocaleString("en-IN")}
                </div>
                <div className="text-[10.5px] text-white/60 mt-1">
                  {/* v332: "28-day flow" — the curve behind is decoration, not real data; and "1 briefs" */}
                  {/* v491: counted only the payments still held (paid / refunded ones said "across 3") */}
                  Across {heldCount} payment{heldCount === 1 ? "" : "s"} not paid out yet
                </div>
              </div>

              {growthPercent ? (
                <div className="h-[26px] px-2.5 rounded-[9px] bg-white/10 flex items-center gap-1 shrink-0">
                  <ArrowUpRight className="w-3 h-3 text-[#D9FBE9] stroke-[2.8]" />
                  <span className="text-[11px] font-bold text-[#EAFBF2]">{growthPercent}</span>
                </div>
              ) : null}
            </div>

            {/* Sub metrics */}
            <div className="mt-3.5 flex gap-2.5">
              <div className="flex-1 p-2.5 rounded-[14px] bg-white/10 border border-white/10">
                <div className="text-[9.5px] text-white/70">Ready to pay · {countReady}</div>
                <div className="text-[14px] font-bold text-white mt-0.5">
                  ₹{Number(readyToPayAmount || 0).toLocaleString("en-IN")}
                </div>
              </div>
              <div className="flex-1 p-2.5 rounded-[14px] bg-white/5 border border-white/10">
                <div className="text-[9.5px] text-white/70">Paid today</div>
                <div className="text-[14px] font-bold text-white mt-0.5">
                  ₹{Number(paidTodayAmount || 0).toLocaleString("en-IN")}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* FILTER TABS */}
      <div className="px-4 pb-2 flex gap-1.5 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab("ready")}
          className={`h-8 px-3 rounded-[10px] text-[12px] font-semibold shrink-0 transition-all cursor-pointer ${
            activeTab === "ready" ? "bg-[#7C3AED] text-white" : "bg-white border border-[#E2E8F0] text-[#4B5563]"
          }`}
        >
          Ready to release · {countReady}
        </button>
        <button
          onClick={() => setActiveTab("production")}
          className={`h-8 px-3 rounded-[10px] text-[12px] font-semibold shrink-0 transition-all cursor-pointer ${
            activeTab === "production" ? "bg-[#7C3AED] text-white" : "bg-white border border-[#E2E8F0] text-[#4B5563]"
          }`}
        >
          In production · {countProd}
        </button>
        <button
          onClick={() => setActiveTab("transferred")}
          className={`h-8 px-3 rounded-[10px] text-[12px] font-semibold shrink-0 transition-all cursor-pointer ${
            activeTab === "transferred" ? "bg-[#7C3AED] text-white" : "bg-white border border-[#E2E8F0] text-[#4B5563]"
          }`}
        >
          Transferred · {countTransferred}
        </button>
        <button
          onClick={() => setActiveTab("refunds")}
          className={`h-8 px-3 rounded-[10px] text-[12px] font-semibold shrink-0 transition-all cursor-pointer ${
            activeTab === "refunds" ? "bg-[#7C3AED] text-white" : "bg-white border border-[#E2E8F0] text-[#4B5563]"
          }`}
        >
          Refunds · {countRefunds}
        </button>
      </div>

      {/* ADMIN QUEUE LIST */}
      <div className="px-4 pt-2 flex-1 flex flex-col gap-3">
        {/* v330: loading and failed loads no longer look like an empty queue */}
        {loading && queueItems.length === 0 ? (
          <ListSkeleton rows={4} label="Loading payouts" />
        ) : loadError && queueItems.length === 0 ? (
          <div className="bg-white rounded-[18px] border border-[#FECACA] p-8 text-center text-[#5F6672]">
            <p className="text-sm font-medium text-[#B91C1C]">Could not load payouts</p>
            {onRetry && (
              <button type="button" onClick={onRetry} className="mt-3 h-10 px-4 rounded-[12px] bg-[#7C3AED] text-white text-[13px] font-semibold cursor-pointer">Try again</button>
            )}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-white rounded-[18px] border border-[#E2E8F0] p-8 text-center text-[#5F6672]">
            <p className="text-sm font-medium">No payouts matching filter</p>
          </div>
        ) : (
          filteredItems.map((item) => (
            <div
              key={item.id}
              data-pay-item={item.id}
              className="bg-white border border-[#E2E8F0] rounded-[18px] overflow-hidden shadow-xs"
            >
              {/* Top row */}
              <div className="p-3 bg-[#FBFBFD] border-b border-[#EEF1F5] flex items-center gap-2">
                <span className="font-bold text-[11px] text-[#0A0A0A]">#{item.dealId}</span>
                <span className="w-1 h-1 rounded-full bg-[#C4C4CC]" />
                <span className="text-[11px] text-[#5F6672] truncate flex-1">{item.brandName}</span>
                {/* v330: long deliverable / campaign titles no longer push the row off a 320px screen */}
                <div className="h-5 px-2 rounded-[6px] bg-[#F2F2F7] text-[10px] font-semibold text-[#4B5563] flex items-center max-w-[45%] min-w-0 shrink">
                  <span className="truncate">{item.deliverableType}</span>
                </div>
              </div>

              {/* Middle row */}
              <div className="p-3.5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-[12px] bg-gradient-to-br from-[#CBD3E8] to-[#2B3348] shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {/* v330: truncate long creator names */}
                      <span className="font-semibold text-[14px] text-[#0A0A0A] truncate">{item.creatorName}</span>{/* v332: removed a green "verified" tick shown for everyone */}
                    </div>
                    <div className="text-[11px] font-medium text-[#5F6672] truncate mt-0.5">
                      {/* v330: no blank "UPI " when the creator has only a bank account */}
                      {item.upiId ? `UPI ${item.upiId}` : item.bankInfo ? "Bank transfer" : "No payout account added"}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-[16px] font-bold text-[#059669]">
                      ₹{item.netAmount.toLocaleString("en-IN")}
                    </div>
                    <div className="text-[10px] text-[#5F6672]">fee ₹{item.feeAmount.toLocaleString("en-IN")}{/* v330: en-IN */}</div>
                  </div>
                </div>

                <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-medium text-[#B45309]">
                  <Clock className="w-3 h-3" />
                  <span>{item.timeNotice}</span>
                </div>

                {/* Action Buttons */}
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => copyDetails(item)}
                    className="h-11 px-3.5 rounded-[13px] bg-[#F2F2F7] hover:bg-[#E5E7EB] text-[#0A0A0A] font-semibold text-[12.5px] flex items-center gap-1.5 shrink-0 active:scale-95 transition-all cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy details
                  </button>

                  {item.type === "ready" ? (
                    <button
                      onClick={() => startPay(item)}
                      disabled={checking === item.id}
                      className="flex-1 h-11 rounded-[13px] bg-[#7C3AED] hover:bg-[#6D28D9] text-white font-semibold text-[13.5px] flex items-center justify-center gap-1.5 shadow-md active:scale-[0.99] transition-all cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 fill-white" />
                      {checking === item.id ? "Checking…" : <>Pay &amp; release ₹{item.netAmount.toLocaleString("en-IN")}</>}
                    </button>
                  ) : item.type === "production" && item.rawObj?.deal_id && !item.rawObj?.ugc_order_id ? (
                    // v348: a deal still in production can be settled / refunded by hand (admin decides the split)
                    <button
                      onClick={() => setSettleTxId(item.id)}
                      className="flex-1 h-11 rounded-[13px] border-[1.5px] border-[#C4B5FD] text-[#6D28D9] font-semibold text-[13px] flex items-center justify-center active:scale-[0.99] transition-all cursor-pointer"
                    >
                      Settle / Refund
                    </button>
                  ) : (
                    <div className="flex-1 h-11 rounded-[13px] bg-[#F2F2F7] text-[#5F6672] font-semibold text-[12px] flex items-center justify-center">
                      {item.type === "transferred" ? `Settled (${item.utr || 'UTR saved'})` : item.type === "refunds" ? "Refunded" : "In production"}{/* v332 */}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* SCREEN 02: DISBURSAL SHEET & UTR ENTRY BOTTOM SHEET */}
      <Presence>{selectedDisbursalDeal && (
        <PopupBackdrop className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[3px] flex flex-col justify-end">
          {/* v330: dvh so the bottom isn't hidden behind the iOS browser bar */}
          <PopupPanel kind="sheet" onClose={() => setSelectedDisbursalDeal(null)} style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }} /* v330: clears the iPhone home bar */ className="bg-white rounded-t-[24px] p-5 max-h-[90dvh] overflow-y-auto shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-3" />

            {/* Creator and Amount Header */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-[12px] bg-gradient-to-br from-[#CBD3E8] to-[#2B3348] shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="text-[15px] font-bold text-[#0A0A0A] truncate">{/* v330: truncate */}
                    {selectedDisbursalDeal.creatorName}
                  </h3>{/* v332: no fake verified tick */}
                </div>
                <p className="text-[11px] text-[#5F6672]">
                  #{selectedDisbursalDeal.dealId}
                </p>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[22px] font-bold text-[#059669]">
                  ₹{selectedDisbursalDeal.netAmount.toLocaleString("en-IN")}
                </div>
                <div className="text-[10px] text-[#7C3AED] font-medium">Fee ₹{selectedDisbursalDeal.feeAmount.toLocaleString("en-IN")}{/* v330: en-IN */}</div>
              </div>
            </div>

            {/* Registered Destination */}
            <div className="mt-3.5 rounded-[14px] border border-[#E2E8F0] p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">{/* v330: lets long bank details truncate instead of overflowing */}
                <div className="text-[9.5px] font-medium tracking-wider uppercase text-[#5F6672]">
                  Registered Destination
                </div>
                <div className="text-[12.5px] font-semibold text-[#0A0A0A] mt-0.5 break-all">
                  {selectedDisbursalDeal.upiId || "No UPI ID"}{/* v330: no empty line */}
                </div>
                <div className="text-[11px] text-[#5F6672] mt-0.5 truncate">
                  {selectedDisbursalDeal.bankInfo}
                </div>
              </div>
              <button
                onClick={() => copyDetails(selectedDisbursalDeal)}
                aria-label="Copy payout details"
                className="w-10 h-10 rounded-[11px] bg-[#F2F2F7] flex items-center justify-center text-[#0A0A0A] shrink-0 cursor-pointer"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>

            {/* 1-Tap UPI Launch / Scan */}
            <div className="mt-3.5 flex gap-3">
              <div
                onClick={() => setShowQrModal(selectedDisbursalDeal)}
                role="button" tabIndex={0} aria-label="Show UPI QR code"
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setShowQrModal(selectedDisbursalDeal); } }}
                className="w-[94px] h-[94px] rounded-[14px] border border-[#E2E8F0] bg-white p-1.5 flex flex-col items-center justify-center shrink-0 cursor-pointer hover:border-violet-300"
              >
                <div className="w-full h-full rounded-[8px] bg-slate-900 flex flex-col items-center justify-center text-white p-2">
                  <QrCode className="w-9 h-9" />
                  <span className="text-[10px] font-semibold text-slate-500 mt-0.5">TAP QR</span>
                </div>
              </div>

              <div className="flex-1 min-w-0 flex flex-col gap-2">
                <div className="text-[9.5px] font-medium tracking-wider uppercase text-[#5F6672]">
                  Scan or launch · ₹{selectedDisbursalDeal.netAmount.toLocaleString("en-IN")} pre-filled
                </div>
                {/* v332: with no valid UPI ID these four links had no href and did nothing when tapped */}
                <div className="grid grid-cols-2 gap-1.5">
                  {["GPay", "PhonePe", "Paytm", "BHIM"].map((app) => {
                    const url = upiAppUrl(selectedDisbursalDeal, app); // v497: opens that app, not "whatever claims upi://"
                    return (
                      <a
                        key={app}
                        href={url || undefined}
                        aria-disabled={!url}
                        onClick={(e) => { if (!url) { e.preventDefault(); toast.error("No valid UPI ID for this creator. Pay by bank transfer."); } }}
                        className={`h-8.5 rounded-[10px] border border-[#E2E8F0] flex items-center justify-center text-[11.5px] font-semibold active:scale-95 transition-all ${url ? "text-[#0A0A0A] hover:bg-[var(--bg-elevated)]" : "text-[#C4C4CC]"}`}
                      >
                        {app}
                      </a>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* 12-digit UTR Input */}
            <div className="mt-4">
              <div className="flex items-center gap-1">
                <span className="text-[11px] font-semibold text-[#0A0A0A]">
                  12-digit bank UTR / reference ID
                </span>
                <span className="text-[#DC2626] font-bold">*</span>
              </div>

              <div className="mt-2 h-[50px] rounded-[14px] border-[1.5px] border-[#7C3AED] bg-white flex items-center px-3 gap-2">
                <input
                  type="text"
                  value={utrInput}
                  onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
                  placeholder="CMS000000000"
                  // v330: 16px stops iOS zoom; min-w-0 keeps Paste button on screen at 320px
                  className="flex-1 min-w-0 font-bold text-[16px] tracking-wider text-[#0A0A0A] placeholder-[#C4C4CC] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handlePasteUtr}
                  className="h-[38px] px-3 rounded-[11px] bg-[#F5F0FF] text-[#7C3AED] text-[12px] font-bold flex items-center gap-1.5 active:scale-95 transition-all shrink-0 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  Paste
                </button>
              </div>

              <input
                type="text"
                value={disbursalNote}
                onChange={(e) => setDisbursalNote(e.target.value)}
                placeholder="Disbursal note — e.g. IMPS HDFC"
                // v330: 16px so iOS does not zoom
                className="mt-2.5 w-full h-11 rounded-[14px] border border-[#E2E8F0] bg-[#FBFBFD] px-3.5 text-[16px] text-[#0A0A0A] placeholder-[#ABABAB] focus:outline-none"
              />
            </div>

            {/* Actions */}
            <div className="mt-4 flex gap-2.5">
              <button
                onClick={() => {
                  // v348: opens the manual settle sheet (admin decides brand / creator / Ybex fee + UTRs)
                  const raw = selectedDisbursalDeal?.rawObj || {};
                  if (!raw.deal_id || raw.ugc_order_id) { toast.info("UGC money is refunded from Admin → Escrow → UGC Refunds."); return; }
                  setSettleTxId(selectedDisbursalDeal.id);
                  setSelectedDisbursalDeal(null);
                }}
                className="h-[52px] px-4 rounded-[14px] border-[1.5px] border-[#FCA5A5] text-[#DC2626] font-semibold text-[13px] shrink-0 cursor-pointer"
              >
                Settle / Refund
              </button>

              <button
                disabled={!utrInput || utrInput.trim().length < 6 || isSubmitting}
                onClick={handleConfirmDisbursal}
                className={`flex-1 h-[52px] rounded-[14px] font-semibold text-[14.5px] flex items-center justify-center transition-all cursor-pointer ${
                  !utrInput || utrInput.trim().length < 6 || isSubmitting
                    ? "bg-[#D1D5DB] text-white cursor-not-allowed"
                    : "bg-[#7C3AED] text-white shadow-lg active:scale-[0.99]"
                }`}
              >
                {isSubmitting ? "Recording..." : `Confirm & disburse ₹${selectedDisbursalDeal.netAmount.toLocaleString("en-IN")}`}
              </button>
            </div>

            <div className="mt-2 text-center text-[10.5px] text-[#5F6672]">
              Enter the UTR to enable disbursal
            </div>
          </PopupPanel>
        </PopupBackdrop>
      )}</Presence>

      {/* SCREEN 03: SETTLEMENT & AUDIT TRAIL CONFIRMATION */}
      <Presence>{completedSettlement && (
        <PopupBackdrop className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[3px] flex flex-col justify-end">
          {/* v330: dvh so the bottom isn't hidden behind the iOS browser bar */}
          <PopupPanel kind="sheet" onClose={() => setCompletedSettlement(null)} style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }} /* v330: clears the iPhone home bar */ className="bg-white rounded-t-[24px] p-5 max-h-[85dvh] overflow-y-auto shadow-2xl">
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-3" />

            <div className="flex flex-col items-center text-center">
              <div className="w-16 h-16 rounded-full bg-[#ECFDF5] flex items-center justify-center">
                <div className="w-11 h-11 rounded-full bg-[#059669] flex items-center justify-center text-white">
                  <Check className="w-6 h-6 stroke-[3]" />
                </div>
              </div>
              <div className="text-[22px] font-bold text-[#0A0A0A] mt-3 leading-tight">
                ₹{completedSettlement.netAmount.toLocaleString("en-IN")} disbursed
              </div>
              <div className="text-[11.5px] text-[#5F6672] mt-1">
                {completedSettlement.creatorName} · #{completedSettlement.dealId}{completedSettlement.recordedNote ? ` · ${completedSettlement.recordedNote}` : ""}{/* v330: was a hard-coded "IMPS HDFC" */}
              </div>
            </div>

            {/* Locked UTR Card */}
            <div className="mt-4 rounded-[16px] border border-[#E2E8F0] overflow-hidden">
              <div className="p-3 bg-[#FBFBFD] border-b border-[#EEF1F5] flex items-center justify-between">
                <div>
                  <div className="text-[9.5px] font-medium tracking-wider uppercase text-[#5F6672]">
                    UTR recorded &amp; locked
                  </div>
                  <div className="text-[14px] font-bold text-[#0A0A0A] mt-0.5 break-all">
                    {completedSettlement.recordedUtr}
                  </div>
                </div>
                <Lock className="w-4 h-4 text-[#059669]" />
              </div>

              <div className="p-3 flex flex-col gap-2.5 text-[11.5px] text-[#4B5563]">
                <div className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#059669] stroke-[3] shrink-0 mt-0.5" />
                  <span>Creator notified — chat message and push sent</span>
                </div>
                <div className="flex items-start gap-2">
                  <Check className="w-3.5 h-3.5 text-[#059669] stroke-[3] shrink-0 mt-0.5" />
                  <span>
                    Escrow vault debited ₹{completedSettlement.netAmount.toLocaleString("en-IN")} · ₹{completedSettlement.feeAmount.toLocaleString("en-IN")} fee moved to revenue
                  </span>
                </div>
                {/* v330: removed a fake "Tax invoice auto-generated · #INV-2026-904" line — no invoice is made here */}
              </div>
            </div>

            {/* Next Payout button — v332: hidden when nothing is left (it used to say "0 remaining" and just close) */}
            {(() => { const left = queueItems.filter((i) => i.type === "ready" && i.id !== completedSettlement.id).length; return left > 0 ? (
            <button
              onClick={() => {
                setCompletedSettlement(null);
                const nextDeal = queueItems.find((i) => i.type === "ready" && i.id !== completedSettlement.id);
                if (nextDeal) {
                  setSelectedDisbursalDeal(nextDeal);
                  setUtrInput("");
                }
              }}
              className="mt-4 w-full h-[52px] rounded-[14px] bg-[#7C3AED] text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] transition-all cursor-pointer"
            >
              <span>Next payout · {left} remaining</span>
              <ChevronRight className="w-4 h-4" />
            </button>
            ) : null; })()}

            <button
              onClick={() => setCompletedSettlement(null)}
              className="mt-2.5 w-full h-11 rounded-[14px] bg-[#F2F2F7] text-[#0A0A0A] font-semibold text-[13.5px] cursor-pointer"
            >
              Close
            </button>
          </PopupPanel>
        </PopupBackdrop>
      )}</Presence>

      {/* QR Code Pop-up Modal */}
      <Presence>{showQrModal && (
        <PopupBackdrop className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[3px] flex items-center justify-center p-4">
          <PopupPanel kind="modal" className="bg-white rounded-[20px] p-5 w-full max-w-xs text-center shadow-2xl">
            <div className="flex justify-between items-center pb-2 border-b border-gray-100">
              <span className="text-[13px] font-bold text-gray-900">Scan &amp; Pay UPI</span>
              <button onClick={() => setShowQrModal(null)} aria-label="Close" className="w-9 h-9 -mr-2 flex items-center justify-center text-[#5F6672] hover:text-gray-600">{/* v330: label + bigger tap target */}
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="my-4 flex justify-center">
              {upiPayUrl(showQrModal) ? (
                <div className="p-3 bg-white rounded-[14px] border border-gray-200" data-testid="payout-upi-qr">
                  <QRCodeSVG value={upiPayUrl(showQrModal)} size={192} level="M" includeMargin={false} />
                </div>
              ) : (
                <div className="w-48 rounded-[14px] bg-amber-50 border border-amber-200 p-4 text-[12px] text-amber-800">
                  No valid UPI ID on this creator's payout account. Pay by bank transfer.
                </div>
              )}
            </div>
            <div className="text-[14px] font-bold text-gray-900">₹{showQrModal.netAmount.toLocaleString("en-IN")}</div>
            <div className="text-[11.5px] text-[#5F6672] mt-0.5">{showQrModal.upiId}</div>
            <button
              onClick={() => setShowQrModal(null)}
              className="mt-4 w-full h-10 rounded-[12px] bg-[#7C3AED] text-white text-[12px] font-semibold cursor-pointer"
            >
              Done
            </button>
          </PopupPanel>
        </PopupBackdrop>
      )}</Presence>
      {settleTxId && <SettleDealModal transactionId={settleTxId} onClose={() => setSettleTxId(null)} onSuccess={() => onPayoutCompleted?.()} />}
    </div>
  );
}
