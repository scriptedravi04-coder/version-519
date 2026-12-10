import React, { useEffect, useRef, useState, useCallback } from "react";
import { api } from "../../../lib/api"; // v530: Share script
import { toast } from "sonner";
import { X } from "lucide-react";
import { motion, useMotionValue, animate as animateValue } from "framer-motion";
import { backdropMotion, sheetMotion, installSheetSwipe } from "../../../lib/motion";
import useBackToClose from "../../../lib/popupRules";
import { acquireSocket } from "../../../lib/sharedSocket";
import useDealPayoutRow from "../../../hooks/useDealPayoutRow"; // v533: brand invoice link
import InvoiceModal from "../../payments/InvoiceModal";
import { Presence } from "../../common/Popup"; // v531: delete for everyone (keeps the locked chat hook untouched)

// Session 37: shared motion settings (lib/motion.js) + drag the top of the sheet down to close.
// Session 41: `fixed` — pin to the screen. On a long page (campaign detail) an absolute sheet sat
// at the bottom of the whole page, so the page footer and the Apply bar showed under it.
export default function MobileSheet({ onClose, children, fixed = false }) {
  // v513 (report #68): pull down from anywhere on the sheet (content at the top), not only the small grip
  const boxRef = useRef(null);
  const dragY = useMotionValue(0);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    if (!onClose) return undefined;
    return installSheetSwipe(boxRef.current, {
      onMove: (dy) => dragY.set(dy),
      onEnd: (close) => { if (close) closeRef.current?.(); else animateValue(dragY, 0, { type: "spring", stiffness: 520, damping: 42 }); },
    });
  }, [Boolean(onClose), dragY]); // eslint-disable-line react-hooks/exhaustive-deps
  useBackToClose(typeof onClose === "function", onClose); // v426: phone Back closes the sheet, not the page
  // v415: Escape closes the sheet (keyboard / desktop-width phones)
  useEffect(() => {
    if (!onClose) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" style={{ position: fixed ? "fixed" : "absolute", inset: 0, zIndex: fixed ? 60 : 30, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <motion.div
        {...backdropMotion}
        style={{
          position: "absolute",
          inset: 0,
          // Session 41: no blur behind sheets — fading a blurred layer is what made sheets stutter
          // on phones. A slightly darker plain layer looks the same and stays smooth.
          background: "rgba(18,18,26,.55)",
          willChange: "opacity",
        }}
        onClick={onClose}
      />
      <motion.div
        {...sheetMotion}
        ref={boxRef}
        style={{
          translateY: dragY,
          position: "relative",
          zIndex: 31,
          background: "#fff",
          borderRadius: "22px 22px 0 0",
          padding: "10px 20px calc(24px + env(safe-area-inset-bottom, 0px))", // v330: clear the iPhone home bar
          boxShadow: "0 -18px 44px -16px rgba(18,18,26,.3)",
          maxHeight: "88%",
          overflowY: "auto",
          willChange: "transform",
          backfaceVisibility: "hidden",
          WebkitBackfaceVisibility: "hidden",
          overscrollBehavior: "contain",
        }}
      >
        <div
          data-testid="sheet-grip"
          style={{ padding: "8px 0 14px", margin: "-10px auto 2px", width: 120, cursor: onClose ? "grab" : "default" }}
        >
          <div style={{ height: 5, width: 44, borderRadius: 3, background: "#E5E5EA", margin: "0 auto" }} />
        </div>
        {children}
      </motion.div>
    </div>
  );
}

export function SheetHeader({ title, subtitle, onClose }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
      <div style={{ minWidth: 0, overflowWrap: "anywhere" }}>{/* v330: long names/titles wrap instead of pushing the X off-screen */}
        <div style={{ font: "600 17px 'DM Sans',sans-serif", letterSpacing: "-.3px", color: "#0A0A0A" }}>{title}</div>
        {subtitle && <div style={{ marginTop: 4, font: "400 13px/1.5 'DM Sans',sans-serif", color: "#5F6672" }}>{subtitle}</div>}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close" /* v330: icon-only button had no label; 28px → 32px tap target */
        style={{ width: 40, height: 40, borderRadius: 20 /* v332 · v415: 40px close button */, background: "#F2F2F7", border: "none", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, cursor: "pointer" }}
      >
        <X size={12} color="#5F6672" strokeWidth={2.6} />
      </button>
    </div>
  );
}


// ═══ v530 (Ravi, 8 Dec): "Share script" — after both sides sign (and the brand pays), the brand sends the script in
// its own box (offer numbers are fine there; the chat's number filter does not apply). Used by mobile + desktop chat.
const SCRIPT_PURPLE = "#7C3AED";
const scriptFont = "'DM Sans',sans-serif";
const fmtScriptTime = (iso) => { try { return new Date(iso).toLocaleString("en-IN", { hour: "numeric", minute: "2-digit", day: "numeric", month: "short", timeZone: "Asia/Kolkata" }); } catch { return ""; } };

export function useThreadScript(threadId, enabled) {
  const [state, setState] = useState({ versions: [], latest: null, loaded: false, contactFilterOff: false });
  const reload = useCallback(async () => {
    if (!threadId || !enabled) return;
    try {
      const { data } = await api.get(`threads/${encodeURIComponent(threadId)}/script`, { bypassCache: true });
      setState({ versions: data?.versions || [], latest: data?.latest || null, loaded: true, contactFilterOff: data?.contact_filter_off === true });
    } catch { setState((s) => ({ ...s, loaded: true })); }
  }, [threadId, enabled]);
  useEffect(() => {
    if (!threadId || !enabled) return undefined;
    reload();
    const t = setInterval(reload, 30000);
    return () => clearInterval(t);
  }, [threadId, enabled, reload]);
  return { ...state, reload, setState };
}

const scriptBox = { width: "100%", border: "1.5px solid #E5E2EE", borderRadius: 14, padding: 12, font: `400 14px/1.5 ${scriptFont}`, color: "#1F1F29", background: "#FBFAFE", outline: "none", resize: "vertical" };

export function ShareScriptSheet({ threadId, campaignTitle, latest, onClose, onSaved, fixed = false }) {
  const [script, setScript] = useState(latest?.script || "");
  const [note, setNote] = useState(latest?.note || "");
  const [file, setFile] = useState(latest?.file_url ? { url: latest.file_url, name: latest.file_name } : null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fileRef = useRef(null);
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) { setErr("That file is too big (max 20 MB)."); return; }
    setErr(""); setFile({ uploading: true, name: f.name });
    try {
      const fd = new FormData(); fd.append("file", f);
      const { data } = await api.post("upload", fd, { headers: { "Content-Type": "multipart/form-data" } });
      const url = data?.public_url || data?.url || data?.fileUrl;
      if (!url) throw new Error("no url");
      setFile({ url, name: f.name });
    } catch { setFile(null); setErr("Couldn't attach that file. Try a PDF or a smaller file."); }
  };
  const send = async () => {
    if (busy) return;
    if (script.trim().length < 5 && !file?.url) { setErr("Write the script (or attach a file)."); return; }
    setBusy(true); setErr("");
    try {
      const { data } = await api.post(`threads/${encodeURIComponent(threadId)}/script`, { script, note, file_url: file?.url || "", file_name: file?.name || "" });
      onSaved?.(data);
      toast.success(latest ? "Updated script sent to the creator" : "Script sent to the creator");
      onClose?.();
    } catch (e2) {
      setErr(e2?.response?.data?.detail || "Couldn't send the script. Try again.");
    } finally { setBusy(false); }
  };
  return (
    <MobileSheet onClose={busy ? undefined : onClose} fixed={fixed}>
      <div data-testid="share-script-sheet">
        <SheetHeader title={latest ? `Update script (v${latest.v + 1})` : "Share script"} subtitle={campaignTitle || ""} onClose={onClose} />
        <div style={{ font: `700 14px ${scriptFont}`, margin: "14px 0 6px" }}>Script</div>
        <textarea value={script} onChange={(e) => { setScript(e.target.value); setErr(""); }} rows={7} maxLength={8000} placeholder={"Hook, lines, CTA…\nOffer codes, prices and % off are fine here."} style={scriptBox} data-testid="script-text" />
        <div style={{ font: `700 14px ${scriptFont}`, margin: "12px 0 6px" }}>Note for the creator <span style={{ fontWeight: 400, color: "#9A97A8" }}>(optional)</span></div>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={1500} placeholder="Shoot in daylight, 9:16, 30–45 sec…" style={scriptBox} data-testid="script-note" />
        <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,image/*" onChange={pick} style={{ display: "none" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "12px 0" }}>
          <button type="button" onClick={() => fileRef.current?.click()} style={{ background: "none", border: "none", padding: 0, color: SCRIPT_PURPLE, font: `600 14px ${scriptFont}`, cursor: "pointer" }} data-testid="script-attach">
            📎 {file?.uploading ? `Attaching ${file.name}…` : file?.url ? "Change file" : "Attach file (PDF / Doc)"}
          </button>
          {file?.url ? <span style={{ font: `400 13px ${scriptFont}`, color: "#5F6672", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>{file.name} <button type="button" onClick={() => setFile(null)} aria-label="Remove file" style={{ border: "none", background: "none", color: "#9A97A8", cursor: "pointer" }}>✕</button></span> : null}
        </div>
        <div style={{ font: `400 12px/1.45 ${scriptFont}`, color: "#6B6878", marginBottom: 12 }}>Numbers in offers are fine. Phone numbers and WhatsApp links can't be shared.</div>
        {err ? <div role="alert" style={{ font: `500 13px ${scriptFont}`, color: "#B42318", marginBottom: 10 }} data-testid="script-error">{err}</div> : null}
        <button type="button" onClick={send} disabled={busy || file?.uploading} style={{ width: "100%", height: 50, borderRadius: 14, border: "none", background: SCRIPT_PURPLE, color: "#fff", font: `700 15px ${scriptFont}`, opacity: busy || file?.uploading ? 0.6 : 1, cursor: "pointer" }} data-testid="script-send">
          {busy ? "Sending…" : latest ? "Send updated script" : "Send script"}
        </button>
      </div>
    </MobileSheet>
  );
}

export function ScriptViewSheet({ versions = [], onClose, fixed = false }) {
  const [idx, setIdx] = useState(Math.max(0, versions.length - 1));
  const s = versions[idx] || null;
  return (
    <MobileSheet onClose={onClose} fixed={fixed}>
      <div data-testid="script-view-sheet">
        <SheetHeader title="Script" subtitle={s ? `Version ${s.v} · ${fmtScriptTime(s.at)}` : ""} onClose={onClose} />
        {versions.length > 1 ? (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 12 }}>
            {versions.map((v, i) => (
              <button key={v.v} type="button" onClick={() => setIdx(i)} style={{ height: 30, padding: "0 12px", borderRadius: 15, border: `1.5px solid ${i === idx ? SCRIPT_PURPLE : "#E5E2EE"}`, background: i === idx ? "#F3EEFF" : "#fff", color: i === idx ? SCRIPT_PURPLE : "#5F6672", font: `600 12px ${scriptFont}`, cursor: "pointer" }}>v{v.v}{i === versions.length - 1 ? " · latest" : ""}</button>
            ))}
          </div>
        ) : null}
        {s ? (
          <>
            {s.script ? <div style={{ marginTop: 14, whiteSpace: "pre-wrap", font: `400 15px/1.6 ${scriptFont}`, color: "#1F1F29", userSelect: "text" }} data-testid="script-view-text">{s.script}</div> : null}
            {s.note ? <div style={{ marginTop: 14, padding: 12, borderRadius: 12, background: "#F6F5FA", font: `400 14px/1.5 ${scriptFont}`, color: "#3F3D4A", whiteSpace: "pre-wrap" }}><b>Note:</b> {s.note}</div> : null}
            {s.file_url ? <a href={s.file_url} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 14, color: SCRIPT_PURPLE, font: `600 14px ${scriptFont}` }}>📎 {s.file_name || "Open file"}</a> : null}
            {s.script ? (
              <button type="button" onClick={() => { try { navigator.clipboard?.writeText(s.script); } catch { /* ignore */ } }} style={{ display: "block", width: "100%", marginTop: 18, height: 46, borderRadius: 14, border: "1.5px solid #E2D9FB", background: "#F7F3FF", color: SCRIPT_PURPLE, font: `700 14px ${scriptFont}`, cursor: "pointer" }}>Copy script</button>
            ) : null}
          </>
        ) : <div style={{ marginTop: 14, font: `400 14px ${scriptFont}`, color: "#5F6672" }}>No script yet.</div>}
      </div>
    </MobileSheet>
  );
}

/** The card in the chat: brand → "Next step: share the script" (or "Script shared · Update"); creator → "Script received". */
export function ScriptCard({ isBrand, latest, onShare, onView }) {
  if (!isBrand && !latest) return null;
  const green = !isBrand;
  return (
    <div data-testid="script-card" style={{ background: "#fff", borderRadius: 22, padding: 16, margin: "6px 2px", border: `1.5px solid ${green ? "#BDEBD5" : "#E2D9FB"}`, boxShadow: "0 2px 10px rgba(30,20,60,.06)", fontFamily: scriptFont }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <div style={{ font: `700 11px ${scriptFont}`, letterSpacing: ".12em", color: green ? "#047857" : SCRIPT_PURPLE }}>
          {green ? "SCRIPT RECEIVED 📝" : latest ? "SCRIPT SHARED 📝" : "NEXT STEP · SHARE SCRIPT 📝"}
        </div>
        {latest ? <div style={{ font: `400 12px ${scriptFont}`, color: "#6B6878" }}>v{latest.v} · {fmtScriptTime(latest.at)}</div> : null}
      </div>
      {latest ? (
        <div style={{ font: `400 14px/1.5 ${scriptFont}`, color: "#1F1F29", margin: "10px 0 12px", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", whiteSpace: "pre-wrap" }}>{latest.script || latest.note || latest.file_name}</div>
      ) : (
        <>
          <div style={{ font: `700 17px ${scriptFont}`, margin: "8px 0 4px", color: "#0A0A0A" }}>Send the script to the creator</div>
          <div style={{ font: `400 14px/1.45 ${scriptFont}`, color: "#5F6672", marginBottom: 12 }}>Offer codes, prices and % off are fine here.</div>
        </>
      )}
      {latest?.file_url ? <div style={{ font: `400 13px ${scriptFont}`, color: "#5F6672", marginBottom: 12 }}>📎 {latest.file_name || "Attachment"}</div> : null}
      <div style={{ display: "flex", gap: 8 }}>
        {latest ? <button type="button" onClick={onView} style={{ flex: 1, height: 46, borderRadius: 14, border: "1.5px solid #E2D9FB", background: "#F7F3FF", color: SCRIPT_PURPLE, font: `700 14px ${scriptFont}`, cursor: "pointer" }} data-testid="script-card-view">Read full script</button> : null}
        {isBrand ? <button type="button" onClick={onShare} style={{ flex: 1, height: 46, borderRadius: 14, border: "none", background: SCRIPT_PURPLE, color: "#fff", font: `700 14px ${scriptFont}`, cursor: "pointer" }} data-testid="script-card-share">{latest ? "Update script" : "📝 Share script"}</button> : null}
      </div>
    </div>
  );
}

/** Desktop chat: the script card + its two sheets in one place (ChatBox.jsx has a size limit). */
export function ScriptChatBlock({ show, isBrand, info, sheet, setSheet, threadId, campaignTitle }) {
  return (
    <>
      {show && info.loaded && (isBrand || info.latest) ? (
        <div className="max-w-md ml-auto mr-auto my-3"><ScriptCard isBrand={isBrand} latest={info.latest} onShare={() => setSheet("share")} onView={() => setSheet("view")} /></div>
      ) : null}
      {sheet === "share" ? (
        <ShareScriptSheet fixed threadId={threadId} campaignTitle={campaignTitle} latest={info.latest} onClose={() => setSheet(null)} onSaved={() => info.reload()} />
      ) : null}
      {sheet === "view" ? <ScriptViewSheet fixed versions={info.versions} onClose={() => setSheet(null)} /> : null}
    </>
  );
}


// ═══ v531 (Ravi, 9 Dec): "Delete for everyone" — sender only, plain text / file messages only. The message stays as
// "This message was deleted by the brand / creator" for both sides (server: POST chat/messages/:id/delete-for-everyone).
export function canDeleteForEveryone(message, isMine) {
  if (!isMine || !message || message.metadata?.deleted) return false;
  const id = String(message.message_id || message.id || "");
  if (!id || id.startsWith("temp")) return false;
  if (message.status === "sending" || message.status === "failed") return false;
  const t = String(message.message_type || "text");
  return t === "text" || t === "attachment";
}
export function isDeletedMessage(message) { return Boolean(message?.metadata?.deleted); }
/** Put the server's updated row in place of the old one (same id). Pure. */
export function replaceMessage(list, updated) {
  const id = updated?.message_id || updated?.id;
  if (!id) return list;
  let hit = false;
  const next = (list || []).map((m) => ((m.message_id || m.id) === id ? (hit = true, { ...m, ...updated, id: m.id || id, content: updated.text ?? updated.content }) : m));
  return hit ? next : list;
}

export function DeleteMessageSheet({ message, onClose, onDeleted, fixed = false }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!message) return null;
  const preview = String(message.content || message.text || "").slice(0, 120) || "Attachment";
  const go = async () => {
    if (busy) return;
    setBusy(true); setErr("");
    try {
      const { data } = await api.post(`chat/messages/${encodeURIComponent(message.message_id || message.id)}/delete-for-everyone`, {});
      onDeleted?.(data?.message);
      toast.success("Message deleted for everyone");
      onClose?.();
    } catch (e) {
      setErr(e?.response?.data?.detail || "Couldn't delete it. Try again.");
    } finally { setBusy(false); }
  };
  return (
    <MobileSheet onClose={busy ? undefined : onClose} fixed={fixed}>
      <div data-testid="delete-message-sheet" style={{ fontFamily: scriptFont }}>
        <SheetHeader title="Delete message?" subtitle="It will be removed for you and the other person." onClose={onClose} />
        <div style={{ margin: "14px 0", padding: "10px 12px", borderRadius: 14, background: "#F6F5FA", font: `400 14px/1.45 ${scriptFont}`, color: "#3F3D4A", overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical" }}>{preview}</div>
        <div style={{ font: `400 12px/1.45 ${scriptFont}`, color: "#6B6878", marginBottom: 14 }}>The chat will show "This message was deleted". Offers, payments and agreement updates can't be deleted.</div>
        {err ? <div role="alert" style={{ font: `500 13px ${scriptFont}`, color: "#B42318", marginBottom: 10 }}>{err}</div> : null}
        <button type="button" onClick={go} disabled={busy} data-testid="delete-for-everyone" style={{ width: "100%", height: 50, borderRadius: 14, border: "none", background: "#DC2626", color: "#fff", font: `700 15px ${scriptFont}`, opacity: busy ? 0.6 : 1, cursor: "pointer" }}>{busy ? "Deleting…" : "Delete for everyone"}</button>
        <button type="button" onClick={onClose} disabled={busy} style={{ width: "100%", height: 46, marginTop: 8, borderRadius: 14, border: "1.5px solid #E5E2EE", background: "#fff", color: "#3F3D4A", font: `600 14px ${scriptFont}`, cursor: "pointer" }}>Cancel</button>
      </div>
    </MobileSheet>
  );
}

// v531: "message_updated" (delete for everyone) on top of the chat list — the locked thread hook stays as it is.
export function useUpdatedMessages(threadId, userId, rawMessages) {
  const [over, setOver] = useState({});
  useEffect(() => {
    if (!threadId) return undefined;
    const lease = acquireSocket(userId || null);
    lease.on("message_updated", (m) => {
      if (!m?.id || (m.thread_id !== threadId && m.conversation_id !== threadId)) return;
      setOver((o) => ({ ...o, [m.id]: m }));
    });
    return () => lease.release();
  }, [threadId, userId]);
  const list = Array.isArray(rawMessages) ? rawMessages : [];
  const messages = Object.keys(over).length ? list.map((m) => (m && over[m.id] ? { ...m, ...over[m.id] } : m)) : list;
  const apply = useCallback((m) => { if (m?.id) setOver((o) => ({ ...o, [m.id]: m })); }, []);
  return { messages, apply };
}

// v533 (Ravi 9 Dec: "niche brand ko download invoice ka option bhi de" → "payment ki jagah receipt"): once the brand
// has paid, a small "Invoice" link sits under the chat's action bar — it opens the same invoice (with Download PDF) the
// Payments page shows. Nothing shows before a payment is recorded.
/** v533: a recorded brand payment (the invoice exists). Pure. */
export function invoiceRowReady(row) {
  return Boolean(row) && /^(success|paid|captured|completed|held|funded)$/i.test(String(row.status || row.payment_status || ""));
}
export function BrandInvoiceLink({ thread }) {
  const { row } = useDealPayoutRow(thread, { skip: !thread?.id, fetcher: () => api.get("transactions") });
  const [open, setOpen] = useState(false);
  if (!invoiceRowReady(row)) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="brand-invoice-link"
        style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", height: 40, marginTop: 12, borderRadius: 12, border: "1px solid #DDD3FB", background: "#FFFFFF", color: "#6D28D9", font: "700 12.5px 'DM Sans',sans-serif", cursor: "pointer" }}>
        <span aria-hidden>🧾</span> View &amp; download receipt
      </button>
      <Presence>{open && (
        <InvoiceModal key="brand-invoice" transaction={row} isBrand
          creatorName={thread?.creator?.profile?.full_name || thread?.creator?.profile?.name || thread?.creator?.name || "Creator"}
          brandName={thread?.brand?.profile?.company_name || thread?.brand?.company_name || thread?.brand?.name || "Brand"}
          onClose={() => setOpen(false)} />
      )}</Presence>
    </>
  );
}
