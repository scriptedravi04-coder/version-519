import React, { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { toast } from "sonner";
import { Upload, AlertTriangle, Search, Clock, ExternalLink, ArrowLeft, Play, ShieldAlert, XCircle, ShieldCheck } from "lucide-react";
import AdminSignedContractModal from "./AdminSignedContractModal";
import UniversalPreviewModal from "../shared/UniversalPreviewModal";


import { Presence, PopupBackdrop, PopupPanel } from "../common/Popup";


// v487 (Ravi: "page kisi kaam ka nahi, messy, operational nahi"): the page now answers, per order, WHO has to act
// (creator / brand / Ybex), since when, how late, and gives the fix right there: Remind, Give more time, Upload for
// creator, Watch video. Rows come from /admin/ugc/ops (server works out the stage); the drawer + upload stay.
const WHO = { creator: { t: "Creator", c: "#B45309", bg: "#FEF3C7" }, brand: { t: "Brand", c: "#1D4ED8", bg: "#DBEAFE" }, ybex: { t: "You (Ybex)", c: "#7C3AED", bg: "#EDE9FE" } };
const hrs = (h) => (h >= 48 ? `${Math.floor(h / 24)} days` : `${h}h`);
const agoText = (iso) => { const t = iso ? new Date(iso).getTime() : NaN; if (!Number.isFinite(t)) return ""; const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `${Math.max(1, m)} min ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
export function ugcTiming(r) {
  if (r.group === "closed" || r.group === "done") return { text: r.since ? new Date(r.since).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }) : "—", late: false };
  if (r.who === "brand" && r.waitD != null) return { text: `Waiting ${r.waitD} day${r.waitD === 1 ? "" : "s"}`, late: r.lateH > 0 };
  if (r.lateH > 0) return { text: `${hrs(r.lateH)} late`, late: true };
  if (r.leftH != null) return { text: `Due in ${hrs(r.leftH)}`, late: false };
  return { text: r.waitD != null ? `Waiting ${r.waitD === 0 ? "since today" : `${r.waitD} day${r.waitD > 1 ? "s" : ""}`}` : "—", late: false };
}
const TABS = [["action", "Needs action"], ["open", "All open"], ["done", "Done"], ["closed", "Cancelled"], ["all", "All"]];


// v487 (Ravi: "kisne kya upload kiya, kis brand ke liye, kaun se creator ne accept kiya, video aaya ki nahi — sab yahin
// dikhe, aur yahin se creator ko personal message / mail"). The whole story of one order + contact, in one drawer.
const fmt = (d) => { const t = d ? new Date(d) : null; return t && !isNaN(t) ? t.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—"; };
const EV = { system: "📋", ugc_order_claimed: "🤝", content_proof_submitted: "🎥", revision_requested: "✏️", admin_injection: "🛡️", text: "💬" };
const evIcon = (e) => EV[e.action] || EV[e.type] || (e.video ? "🎥" : e.who === "Ybex" ? "🛡️" : "💬");
const waLink = (p) => { const d = String(p || "").replace(/\D/g, ""); return d ? `https://wa.me/${d.length === 10 ? "91" + d : d}` : null; };

function PersonCard({ label, p, onMessage }) {
  if (!p?.user_id) return null;
  const wa = waLink(p.phone);
  return (
    <div className="p-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] min-w-0" data-testid={`story-${label.toLowerCase()}`}>
      <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">{label}</div>
      <div className="text-sm font-bold text-[var(--text-primary)] truncate">{p.name || "—"}</div>
      <div className="text-[11px] text-[var(--text-secondary)] truncate">{p.email || "No email"}{p.phone ? ` · ${p.phone}` : ""}</div>
      <div className="flex flex-wrap gap-1.5 mt-2">
        <button type="button" onClick={() => onMessage(p, label)} className="px-2.5 py-1 rounded-lg bg-[var(--violet)] text-white text-[11px] font-bold cursor-pointer">Message</button>
        {p.phone && <a href={`tel:${p.phone}`} className="px-2.5 py-1 rounded-lg border border-[var(--border-default)] text-[11px] font-bold">Call</a>}
        {wa && <a href={wa} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-lg border border-[var(--border-default)] text-[11px] font-bold">WhatsApp</a>}
      </div>
    </div>
  );
}

export function OrderStory({ orderId, onClose, onUpload, onWatch, onContract }) {
  const [s, setS] = useState(null);
  const [err, setErr] = useState(false);
  const [compose, setCompose] = useState(null); // { p, label }
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [viaEmail, setViaEmail] = useState(false);
  const [sending, setSending] = useState(false);
  const load = () => { setErr(false); api.get(`admin/ugc/orders/${orderId}/story`).then((r) => setS(r.data)).catch(() => setErr(true)); };
  useEffect(() => { load(); }, [orderId]);
  const o = s?.order || {};
  const b = s?.brief || null;
  const startMsg = (p, label) => { setCompose({ p, label }); setSubject(`About your ${o.product || "UGC"} order`); setText(""); setViaEmail(false); };
  const send = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    try {
      const { data } = await api.post("/admin/support/message-user", { user_id: compose.p.user_id, subject: subject.trim(), message: text.trim(), email: viaEmail, order_id: orderId });
      toast.success(`Sent to ${compose.p.name || compose.label} — in-app + phone${data?.emailed ? " + email" : viaEmail ? " (email failed)" : ""}`);
      setCompose(null); load();
    } catch (e) { toast.error(e?.response?.data?.error || "Couldn't send the message."); }
    finally { setSending(false); }
  };
  return (
    <PopupBackdrop className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[3px]">
      <PopupPanel kind="drawer" className="w-full max-w-2xl bg-[var(--bg-card)] border-l border-[var(--border-default)] h-full overflow-y-auto flex flex-col shadow-2xl relative">
        <div className="p-5 border-b border-[var(--border-default)] flex items-center justify-between bg-[var(--bg-card)] sticky top-0 z-10">
          <button onClick={onClose} className="flex items-center gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] font-medium text-sm cursor-pointer"><ArrowLeft size={16} /> Close</button>
          <span className="text-[10px] font-mono text-[var(--text-tertiary)]">{orderId}</span>
        </div>
        {err ? <div className="p-8 text-center text-sm text-red-600">Couldn't load this order. <button onClick={load} className="underline font-bold cursor-pointer">Try again</button></div>
          : !s ? <div className="p-8 text-center text-sm text-[var(--text-tertiary)]">Loading…</div> : (
          <div className="p-5 space-y-5 flex-1" data-testid="order-story">
            <div>
              <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">{o.product}</h2>
              <p className="text-sm text-[var(--text-secondary)]">{o.brand} → {o.creator} · ₹{(o.budget || 0).toLocaleString("en-IN")}</p>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <span className="text-xs font-bold">{o.stage}</span>
                <span className={`text-[11px] font-bold ${ugcTiming(o).late ? "text-[var(--red)]" : "text-[var(--text-tertiary)]"}`}>{ugcTiming(o).text}</span>
              </div>
              {o.next && <p className="text-[11px] text-[var(--text-secondary)] mt-1">{o.next}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <PersonCard label="Creator" p={s.creator} onMessage={startMsg} />
              <PersonCard label="Brand" p={s.brand} onMessage={startMsg} />
            </div>

            {compose && (
              <div className="p-4 rounded-xl border-2 border-[var(--violet-border)] bg-[var(--violet-soft)] space-y-2" data-testid="story-compose">
                <div className="text-xs font-bold text-[var(--text-primary)]">Message to {compose.p.name || compose.label} <span className="font-normal text-[var(--text-secondary)]">— private, only they see it (Help + bell + phone)</span></div>
                <input value={subject} onChange={(e) => setSubject(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] text-[16px] sm:text-sm" placeholder="Subject" />
                <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-card)] text-[16px] sm:text-sm" placeholder="Write your message…" />
                <label className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer">
                  <input type="checkbox" checked={viaEmail} onChange={(e) => setViaEmail(e.target.checked)} disabled={!compose.p.email} />
                  Also send this exact text by email{compose.p.email ? ` (${compose.p.email})` : " — no email on file"}
                </label>
                <div className="flex gap-2 justify-end">
                  <button type="button" onClick={() => setCompose(null)} className="px-3 py-1.5 rounded-lg border border-[var(--border-default)] text-xs font-bold cursor-pointer">Cancel</button>
                  <button type="button" disabled={!text.trim() || sending} onClick={send} className="px-3 py-1.5 rounded-lg bg-[var(--violet)] text-white text-xs font-bold cursor-pointer disabled:opacity-50">{sending ? "Sending…" : "Send"}</button>
                </div>
              </div>
            )}

            {b && (
              <div className="p-4 rounded-xl border border-[var(--border-default)] space-y-1.5" data-testid="story-brief">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-tertiary)]">The campaign the brand posted</div>
                <div className="text-sm font-bold">{b.title || b.product_name}</div>
                <div className="text-[11px] text-[var(--text-secondary)]">Posted {fmt(b.created_at)} · {b.claimed_count ?? "?"}/{b.max_creators ?? "?"} creators · {b.delivery_hours ? `${b.delivery_hours}h to deliver` : "delivery time not set"}{b.video_duration ? ` · ${b.video_duration}` : ""}</div>
                {(b.detailed_requirements || b.product_description) && <p className="text-xs text-[var(--text-primary)] whitespace-pre-wrap line-clamp-6">{b.detailed_requirements || b.product_description}</p>}
                {b.sample_content_url && <a href={b.sample_content_url} target="_blank" rel="noreferrer" className="text-xs font-bold text-[var(--violet)] inline-flex items-center gap-1">Sample video <ExternalLink size={11} /></a>}
                {s.others?.length > 0 && <div className="text-[11px] text-[var(--text-secondary)] pt-1">Other creators on this campaign: {s.others.map((x) => `${x.creator || "Creator"} (${prettyStatusOf(x.status)})`).join(", ")}</div>}
              </div>
            )}

            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-tertiary)] mb-2">What happened</div>
              <ol className="space-y-2" data-testid="story-events">
                <li className="flex gap-2 text-xs"><span>🤝</span><span><b>{o.creator}</b> accepted the order · <span className="text-[var(--text-tertiary)]">{fmt(s.raw?.created_at)}</span></span></li>
                {s.events.filter((e) => e.action !== "ugc_order_claimed").map((e, i) => (
                  <li key={i} className="flex gap-2 text-xs">
                    <span>{evIcon(e)}</span>
                    <div className="min-w-0">
                      <div><b>{e.who}</b> <span className="text-[var(--text-tertiary)]">· {fmt(e.at)}</span></div>
                      <div className="text-[var(--text-primary)] whitespace-pre-wrap break-words line-clamp-4">{e.type === "text" ? e.text : (e.text || "").split("\n")[0]}</div>
                      {e.notes && e.type !== "text" && <div className="text-[var(--text-secondary)] italic line-clamp-3">"{e.notes}"</div>}
                      {e.video && <button type="button" onClick={() => onWatch(e.video)} className="mt-1 text-[11px] font-bold text-[var(--violet)] inline-flex items-center gap-1 cursor-pointer"><Play size={11} /> Watch this video</button>}
                    </div>
                  </li>
                ))}
                {!s.raw?.video_url && !o.group?.startsWith?.("closed") && <li className="flex gap-2 text-xs text-[var(--text-secondary)]"><span>⏳</span><span>No video yet{s.raw?.internal_deadline ? ` — due ${fmt(s.raw.internal_deadline)}` : ""}</span></li>}
              </ol>
            </div>

            {s.messages?.length > 0 && (
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-tertiary)] mb-1">Messages you sent about this order</div>
                {s.messages.map((t) => <div key={t.ticket_id} className="text-xs py-1 border-b border-[var(--border-default)]">{t.subject} · <span className="text-[var(--text-tertiary)]">{fmt(t.created_at)} · {prettyStatusOf(t.status)}</span> — replies show in Support &amp; safety → Helpdesk</div>)}
              </div>
            )}
          </div>
        )}
        <div className="p-4 border-t border-[var(--border-default)] bg-[var(--bg-card)] sticky bottom-0 flex flex-wrap gap-2" style={{ paddingBottom: "max(1rem, calc(env(safe-area-inset-bottom) + 0.75rem))" }}>
          {s?.raw?.video_url && <button type="button" onClick={() => onWatch(s.raw.video_url)} className="px-3 py-2 rounded-xl border border-[var(--border-default)] text-xs font-bold flex items-center gap-1 cursor-pointer"><Play size={13} /> Latest video</button>}
          <button type="button" onClick={onContract} className="px-3 py-2 rounded-xl border border-[var(--border-default)] text-xs font-bold flex items-center gap-1 cursor-pointer"><ShieldCheck size={13} /> Signed contract</button>
          {o.canUpload && <button type="button" onClick={onUpload} className="px-3 py-2 rounded-xl bg-[var(--violet)] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"><Upload size={13} /> Upload for creator</button>}
        </div>
      </PopupPanel>
    </PopupBackdrop>
  );
}
const prettyStatusOf = (x) => (x ? String(x).replace(/_/g, " ").toLowerCase() : "—");

export default function AdminUgcManager() {
  const [orders, setOrders] = useState([]);
  const [ops, setOps] = useState({ rows: [], summary: null, job: null });
  const [tab, setTab] = useState("action");
  const [busy, setBusy] = useState("");
  const [extendFor, setExtendFor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [uploadingOrder, setUploadingOrder] = useState(null);
  const [viewingContractOrder, setViewingContractOrder] = useState(null);
  const [simulatedVideoUrl, setSimulatedVideoUrl] = useState("");
  const [teamNotes, setTeamNotes] = useState("");
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewModalUrl, setPreviewModalUrl] = useState("");
  const [loadError, setLoadError] = useState(false); // v330: failed load is not "no orders"
  const [uploadingBusy, setUploadingBusy] = useState(false); // v330: no double team upload
  // v330: readable status instead of raw enums like IN_PROGRESS; IST date + time for deadlines
  const istDateTime = (d) => { const t = d ? new Date(d) : null; return t && !isNaN(t) ? t.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—"; };

  const loadData = () => {
    setLoading(true);
    setLoadError(false);
    Promise.all([api.get("admin/ugc/ops"), api.get("admin/ugc/orders").catch(() => ({ data: [] }))])
      .then(([o, res]) => {
        const rows = o?.data?.rows || [];
        const byId = new Map(rows.map((r) => [r.id, r]));
        setOps({ rows, summary: o?.data?.summary || null, job: o?.data?.job || null });
        setOrders((res.data || []).map((x) => {
          const r = byId.get(x.id) || {};
          return { ...x, brand_name: x.brand_name || r.brand, brand_logo: x.brand_logo || r.brand_logo, product_name: x.product_name || r.product, creator_name: x.creator_name || r.creator, budget: Number(x.budget) ? x.budget : r.budget };
        }));
        setLoading(false);
      })
      .catch(() => { toast.error("Couldn't load UGC orders. Please refresh."); setLoadError(true); setLoading(false); });
  };

  useEffect(() => {
    loadData();
  }, []);

  const orderFor = (r) => orders.find((x) => x.id === r.id) || { id: r.id, product_name: r.product, brand_name: r.brand, creator_name: r.creator, budget: r.budget, status: r.status };

  const nudge = async (r) => {
    if (busy) return;
    setBusy(r.id + ":nudge");
    try {
      const { data } = await api.post(`/admin/ugc/orders/${r.id}/nudge`, {});
      toast.success(`Reminder sent to the ${data?.who === "brand" ? "brand" : "creator"}${data?.pushed ? " (phone + bell)" : " (bell)"}`);
      loadData();
    } catch (e) { toast.error(e?.response?.data?.error || "Couldn't send the reminder."); }
    finally { setBusy(""); }
  };
  const extend = async (r, hours) => {
    if (busy) return;
    setBusy(r.id + ":extend"); setExtendFor(null);
    try {
      const { data } = await api.post(`/admin/ugc/orders/${r.id}/extend`, { hours });
      toast.success(`New deadline: ${istDateTime(data?.deadline)}. Creator told.`);
      loadData();
    } catch (e) { toast.error(e?.response?.data?.error || "Couldn't change the deadline."); }
    finally { setBusy(""); }
  };

  const handleTeamUpload = async (id) => {
    let cleanUrl = simulatedVideoUrl.trim();
    if (!cleanUrl) {
      toast.error("Please enter a valid video URL");
      return;
    }
    // Clean concatenated URLs (e.g. if user accidentally pasted https://...https://...)
    if (cleanUrl.includes('https://') && cleanUrl.indexOf('https://', 8) !== -1) {
      const parts = cleanUrl.split('https://').filter(Boolean);
      cleanUrl = 'https://' + parts[parts.length - 1];
    } else if (cleanUrl.includes('http://') && cleanUrl.indexOf('http://', 7) !== -1) {
      const parts = cleanUrl.split('http://').filter(Boolean);
      cleanUrl = 'http://' + parts[parts.length - 1];
    }
    if (uploadingBusy) return; // v330
    setUploadingBusy(true);
    toast.loading("Uploading the video…", { id: "up" });
    try {
      await api.post(`/admin/ugc/orders/${id}/team-upload`, {
        video_url: cleanUrl,
        videoUrl: cleanUrl, // v332: the server reads "videoUrl"
        notes: teamNotes.trim()
      });
      toast.success("Video uploaded for the creator — sent to the brand to review.", { id: "up" });
      setUploadingOrder(null);
      setSelectedOrder(null);
      loadData();
    } catch (err) {
      const m = err?.response?.data?.error; toast.error(typeof m === "string" && m && m.length < 160 ? m : "Couldn't upload the video. Please try again.", { id: "up" });
    } finally {
      setUploadingBusy(false);
    }
  };

  const q = searchTerm.trim().toLowerCase();
  const inTab = (r) => tab === "all" ? true : tab === "action" ? r.group === "action" : tab === "open" ? (r.group === "open" || r.group === "action") : r.group === tab;
  const rows = ops.rows
    .filter(inTab)
    .filter((r) => !q || [r.id, r.brand, r.creator, r.product].some((v) => String(v || "").toLowerCase().includes(q)))
    .sort((a, b) => (b.lateH - a.lateH) || ((b.waitD || 0) - (a.waitD || 0)));
  const S = ops.summary || {};
  const count = (k) => ops.rows.filter((r) => (k === "open" ? (r.group === "open" || r.group === "action") : k === "all" ? true : r.group === k)).length;
  const card = (label, value, hint, onClick, tone) => (
    <button type="button" onClick={onClick} className="text-left bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-4 hover:border-[var(--violet-border)] transition-colors cursor-pointer">
      <div className="text-2xl font-black tracking-tight" style={{ color: tone || "var(--text-primary)" }}>{loading && !ops.rows.length ? "…" : value}</div>
      <div className="text-xs font-bold text-[var(--text-primary)] mt-0.5">{label}</div>
      <div className="text-[11px] text-[var(--text-tertiary)] mt-0.5">{hint}</div>
    </button>
  );
  const btn = "px-3 py-1.5 text-xs font-bold rounded-lg transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50 border";

  return (
    <div className="space-y-5 w-full animate-in fade-in duration-200">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-gray-900 tracking-tight">UGC Orders</h2>
          <p className="text-sm text-[#5F6672] font-medium mt-1">Who has to act on each order — and the fix, right here.</p>
        </div>
        <button onClick={loadData} disabled={loading} className="disabled:opacity-50 px-4 py-2 bg-[var(--violet)] hover:opacity-90 text-white rounded-xl text-xs font-bold cursor-pointer">{loading ? "Refreshing…" : "Refresh"}</button>
      </div>

      {!loading && (!ops.job ? (
        <div data-testid="ugc-job-off" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <b>Automatic deadline check hasn't run yet.</b> It starts 30 minutes after a deploy, then runs every 15 minutes: reminds creators before the deadline, reminds brands to review, and cancels an order with no video after its deadline (slot goes back up). Give late creators more time below before that if you want.
        </div>
      ) : (
        <div data-testid="ugc-job-on" className={`text-[11px] font-semibold ${ops.job.ok ? "text-[var(--text-tertiary)]" : "text-[var(--red)]"}`}>
          {ops.job.ok ? `Automatic deadline check is on · last ran ${agoText(ops.job.at)}` : `Automatic deadline check failed ${agoText(ops.job.at)} — tell the developer`}
        </div>
      ))}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {card("Need you now", S.action ?? 0, "Late, or Ybex has to act", () => setTab("action"), (S.action || 0) > 0 ? "var(--red)" : undefined)}
        {card("Creator late", S.creatorLate ?? 0, "Video past its deadline", () => setTab("action"), (S.creatorLate || 0) > 0 ? "#B45309" : undefined)}
        {card("Brand not reviewing", S.brandLate ?? 0, "Video waiting 2+ days", () => setTab("action"), (S.brandLate || 0) > 0 ? "#1D4ED8" : undefined)}
        {card("Money in open orders", `₹${(S.moneyHeld || 0).toLocaleString("en-IN")}`, `${S.open || 0} open · ${S.done || 0} done`, () => setTab("open"))}
      </div>

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {TABS.map(([k, t]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border cursor-pointer ${tab === k ? "bg-[var(--violet)] text-white border-transparent" : "bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-default)]"}`}>
              {t} <span className="opacity-70">{count(k)}</span>
            </button>
          ))}
        </div>
        <div className="relative w-full md:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]" size={16} />
          <input type="text" placeholder="Search brand, creator, product…" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl focus:border-[var(--violet)] focus:outline-none text-[16px] sm:text-sm" />
        </div>
      </div>

      <div className="space-y-2.5">
        {loading && !ops.rows.length ? (
          <div className="py-12 text-center text-[var(--text-tertiary)] text-sm">Loading UGC orders…</div>
        ) : loadError ? (
          <div className="py-12 text-center text-red-600 text-sm">Couldn't load UGC orders. <button type="button" onClick={loadData} className="underline font-bold cursor-pointer">Try again</button></div>
        ) : rows.length === 0 ? (
          <div className="py-12 text-center text-sm text-[var(--text-secondary)]" data-testid="ugc-empty">
            {tab === "action" ? "All caught up — nothing needs you right now. 🎉" : "No orders here."}
          </div>
        ) : rows.map((r) => {
          const tm = ugcTiming(r);
          const w = r.who === "brand" && /ybex/i.test(r.brand || "") ? WHO.ybex : r.who ? WHO[r.who] : null; // Ybex as the brand = you
          return (
            <div key={r.id} data-testid="ugc-op-row" className={`bg-[var(--bg-card)] border rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center gap-3 ${tm.late ? "border-rose-200" : "border-[var(--border-default)]"}`}>
              <div className="flex items-center gap-3 min-w-0 lg:w-[30%]">
                {r.brand_logo ? <img src={r.brand_logo} alt="" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className="w-9 h-9 rounded-lg object-cover border border-[var(--border-default)] shrink-0" />
                  : <span className="w-9 h-9 rounded-lg bg-[var(--violet-soft)] text-[var(--violet)] font-bold flex items-center justify-center shrink-0">{(r.brand || "B")[0]}</span>}
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--text-primary)] truncate">{r.product}</div>
                  <div className="text-xs text-[var(--text-secondary)] truncate">{r.brand} → {r.creator} · ₹{(r.budget || 0).toLocaleString("en-IN")}</div>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[var(--text-primary)]">{r.stage}</span>
                  {w && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold" style={{ color: w.c, background: w.bg }}>Waiting on {w.t}</span>}
                  <span data-testid="ugc-timing" className={`text-[11px] font-bold ${tm.late ? "text-[var(--red)]" : "text-[var(--text-tertiary)]"}`}>{tm.text}</span>
                </div>
                {r.next && <div className="text-[11px] text-[var(--text-secondary)] mt-1">{r.next}</div>}
                {r.lastNudge && <div className="text-[10px] text-[var(--text-tertiary)] mt-0.5">Reminded {agoText(r.lastNudge)}{r.reminders > 1 ? ` · ${r.reminders} times` : ""}</div>}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 lg:justify-end relative">
                {r.canNudge && (
                  <button type="button" disabled={Boolean(busy)} onClick={() => nudge(r)} className={`${btn} bg-[var(--violet)] text-white border-transparent`}>
                    {busy === r.id + ":nudge" ? "Sending…" : `Remind ${r.who === "brand" ? "brand" : "creator"}`}
                  </button>
                )}
                {r.canExtend && (
                  <span className="relative">
                    <button type="button" disabled={Boolean(busy)} onClick={() => setExtendFor(extendFor === r.id ? null : r.id)} className={`${btn} bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-default)]`}>
                      <Clock size={12} /> Give more time
                    </button>
                    {extendFor === r.id && (
                      <span className="absolute right-0 top-full mt-1 z-20 bg-[var(--bg-card)] border border-[var(--border-default)] rounded-xl shadow-lg p-1 flex flex-col min-w-[120px]">
                        {[24, 48, 72].map((h) => <button key={h} type="button" onClick={() => extend(r, h)} className="text-left px-3 py-1.5 text-xs font-semibold rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer">+{h / 24} day{h > 24 ? "s" : ""}</button>)}
                      </span>
                    )}
                  </span>
                )}
                {r.canUpload && (
                  <button type="button" onClick={() => { setUploadingOrder(orderFor(r)); setSelectedOrder(null); }} className={`${btn} bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-default)]`}><Upload size={12} /> Upload for creator</button>
                )}
                {r.video && (
                  <button type="button" onClick={() => { setPreviewModalUrl(r.video); setShowPreviewModal(true); }} className={`${btn} bg-[var(--bg-elevated)] text-[var(--text-primary)] border-[var(--border-default)]`}><Play size={12} /> Watch video</button>
                )}
                <button type="button" onClick={() => setSelectedOrder(orderFor(r))} className={`${btn} bg-transparent text-[var(--text-secondary)] border-[var(--border-default)]`}>Details</button>
              </div>
            </div>
          );
        })}
      </div>

      {/* v487: the order's whole story + contact (replaces the old details drawer) */}
      <Presence>{selectedOrder && (
        <OrderStory
          orderId={selectedOrder.id}
          onClose={() => setSelectedOrder(null)}
          onWatch={(u) => { setPreviewModalUrl(u); setShowPreviewModal(true); }}
          onContract={() => setViewingContractOrder(selectedOrder)}
          onUpload={() => { setUploadingOrder(selectedOrder); setSelectedOrder(null); }}
        />
      )}</Presence>

      {/* TEAM INTERVENTION UPLOAD OVERLAY DIALOG */}
      <Presence>{uploadingOrder && (
        <PopupBackdrop className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-[3px] p-4">
          <PopupPanel kind="modal" className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl w-full max-w-lg shadow-2xl relative animate-scale-in max-h-[90dvh] overflow-y-auto">{/* v330: scrolls on short phones */}
            
            <div className="p-5 border-b border-[var(--border-default)] flex items-center justify-between bg-[var(--bg-card)]">
              <h3 className="font-sans font-bold text-lg text-[var(--text-primary)] flex items-center gap-2">
                <ShieldAlert className="text-red-500" size={20} /> Upload for the creator
              </h3>
              <button onClick={() => setUploadingOrder(null)} aria-label="Close" /* v332 */ className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] cursor-pointer">
                <XCircle size={20} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="bg-rose-50 border border-rose-100 rounded-xl p-3.5 flex items-start gap-3 text-xs text-[var(--red)]">
                <AlertTriangle size={20} className="shrink-0 mt-0.5 text-red-500" />
                <div>
                  <strong className="font-semibold block mb-0.5">Ybex team upload</strong>
                  You are completing <strong className="text-rose-900">"{uploadingOrder.product_name || uploadingOrder.title || "this order"}"</strong>{/* v332: no "undefined" */} on behalf of <strong className="text-rose-900">{uploadingOrder.creator_name || "the creator"}</strong>. The video goes to the brand for review in place of the creator's draft.
                </div>
              </div>

              {/* Video URL Input */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className={'text-[10px] font-bold uppercase tracking-wider'}>Video link *</label>
                  {simulatedVideoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewModalUrl(simulatedVideoUrl);
                        setShowPreviewModal(true);
                      }}
                      className="text-xs font-bold text-[var(--violet)] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Play size={13} /> Universal Preview
                    </button>
                  )}
                </div>
                <input 
                  type="text"
                  placeholder="https://drive.google.com/... or https://.../video.mp4"
                  value={simulatedVideoUrl}
                  onChange={(e) => setSimulatedVideoUrl(e.target.value)}
                  className="w-full px-4 py-3 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl focus:border-[var(--violet)] focus:outline-none text-[var(--text-primary)] text-[16px] sm:text-sm" /* v332: no iOS zoom */
                />
                <span className="text-[10px] text-[var(--text-tertiary)] mt-1.5 block">
                  Provide Google Drive, YouTube, MP4, or cloud video asset link.
                </span>
              </div>

              {/* Notes Input */}
              <div>
                <label className={'text-[10px] font-bold uppercase tracking-wider'}>Why are we uploading? *</label>
                <textarea
                  rows={3}
                  value={teamNotes}
                  onChange={(e) => setTeamNotes(e.target.value)}
                  placeholder="State the reason of intervention (e.g., Creator missed 24h final deadline)"
                  className="w-full p-4 bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-xl focus:border-[var(--violet)] focus:outline-none text-[var(--text-primary)] text-[16px] sm:text-sm" /* v332: no iOS zoom */
                />
              </div>
            </div>

            <div className="p-5 bg-[var(--bg-card)] border-t border-[var(--border-default)] flex gap-3 justify-end items-center">
              <button 
                onClick={() => setUploadingOrder(null)} 
                className="px-5 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 font-semibold text-sm transition-all cursor-pointer"
              >
                Cancel
              </button>
              <button 
                disabled={uploadingBusy || !simulatedVideoUrl.trim() || !teamNotes.trim()} // v330: busy
                onClick={() => handleTeamUpload(uploadingOrder.id)} 
                className="px-5 py-2.5 rounded-xl bg-[#7C3AED] hover:from-[#6D28D9] hover:to-[#6D28D9] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Upload size={16} /> Upload video
              </button>
            </div>

          </PopupPanel>
        </PopupBackdrop>
      )}</Presence>

      {/* Admin Signed Contract Viewer Modal */}
      {viewingContractOrder && (
        <AdminSignedContractModal 
          order={viewingContractOrder}
          onClose={() => setViewingContractOrder(null)}
        />
      )}

      {/* Admin Universal Video Preview Modal */}
      <UniversalPreviewModal
        isOpen={showPreviewModal}
        onClose={() => setShowPreviewModal(false)}
        url={previewModalUrl}
        title="UGC video"
        notes={teamNotes}
      />
    </div>
  );
}
