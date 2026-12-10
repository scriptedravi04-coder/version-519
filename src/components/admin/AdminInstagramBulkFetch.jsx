import React, { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { api } from "../../lib/api";
import { appConfirm } from "../common/Popup"; // v509
import SocialLogo from "../common/SocialLogo"; // v364: real platform logos

// v354 (Ravi: "admin panel se ek button — sab creators + unclaimed + waitlist ka Instagram fetch ho jaaye; photo sirf
// unka jinki uploaded nahi hai").
// v363 (Ravi: "waitlist mai fetch hi nahi kar raha"): the server can't keep a job running between requests on our
// hosting, so this screen now drives the run — it asks POST /admin/creators/instagram-bulk/step for the next few again
// and again until nothing is left. Pending waitlist goes first. Keep this page open while it runs.

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

// v487 (Ravi: "jitne filter pe select kar rakhe hain, sirf unpe refresh — jaise private wale, kya pata khul jaye; koi
// filter nahi to sab"): the parent passes `targets` = keys of the rows its filters show ("w:<waitlist id>" /
// "c:<user id>"). With a filter on, the button fetches only those again (even if fetched recently); a small switch
// goes back to everyone. No filter → the old behaviour.
export default function AdminInstagramBulkFetch({ compact = false, onProgress, targets = null }) {
  const [cfg, setCfg] = useState(null);
  const [force, setForce] = useState(false);
  const [scope, setScope] = useState("filtered"); // v487
  const [run, setRun] = useState(null); // { running, total, fresh, remaining, done, failed, photos, errors, waiting_until }
  const stopRef = useRef(false);

  useEffect(() => {
    let alive = true;
    api.get("admin/creators/instagram-bulk", { bypassCache: true }).then(({ data }) => { if (alive) setCfg(data); }).catch(() => { if (alive) setCfg({ configured: false }); });
    return () => { alive = false; stopRef.current = true; };
  }, []);

  const start = async () => {
    stopRef.current = false;
    const since = Date.now();
    const skip = [];
    const only = useFiltered ? targets.slice(0, 5000) : null; // v487
    const st = { running: true, total: 0, fresh: 0, remaining: null, done: 0, failed: 0, photos: 0, errors: [], waiting_until: null };
    setRun({ ...st });
    let rounds = 0;
    try {
      while (!stopRef.current && rounds < 2000) {
        rounds += 1;
        let data;
        try { ({ data } = await api.post("admin/creators/instagram-bulk/step", { mode: force ? "old" : "new", since, skip, ...(only ? { only } : {}) }, { timeout: 60000 })); } // v373: new only, unless "refresh old" is ticked
        catch (e) {
          if (e?.response?.status === 503 || e?.response?.status === 403) { toast.error(e?.response?.data?.error || "Couldn't start."); break; }
          st.errors = [...st.errors, "Network hiccup — retrying…"].slice(-6); setRun({ ...st }); await sleep(4000); continue;
        }
        st.total = data.total; st.fresh = data.fresh; st.remaining = data.remaining;
        st.done += data.done?.length || 0; st.photos += data.photos || 0;
        for (const f of data.failed || []) { skip.push(f.key); st.failed += 1; st.errors = [...st.errors, `@${f.who}: ${f.error}`].slice(-8); }
        st.waiting_until = data.waiting_until || null; st.reserved = Boolean(data.reserved);
        setRun({ ...st });
        if (rounds % 8 === 0) onProgress?.();
        if (!data.remaining) break;
        if (data.waiting_until) { await sleep(Math.min(Math.max(Date.parse(data.waiting_until) - Date.now(), 15000), 5 * 60 * 1000)); continue; }
        await sleep(400);
      }
    } finally {
      st.running = false; st.waiting_until = null; setRun({ ...st });
      onProgress?.();
      if (!stopRef.current) toast.success(`Instagram fetch done · ${st.done} updated${st.failed ? ` · ${st.failed} failed` : ""}`);
    }
  };

  const hasTargets = Array.isArray(targets) && targets.length > 0;
  const useFiltered = hasTargets && scope === "filtered";
  if (!cfg) return null;
  const total = run?.total || 0;
  const handled = total ? total - (run?.remaining ?? total) : 0;
  const pct = total ? Math.round((handled / total) * 100) : 0;
  const waiting = run?.running && run?.waiting_until ? new Date(run.waiting_until).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : null;

  // v419 (Ravi: "itna bada box koi nahi padhta — Upload CSV ke bagal mein chhota sa button + tick"): one small row.
  // Auto refresh now = only creators who use the app, 50 a day in turns (server); this button = never-fetched ones,
  // the tick also redoes ones fetched 7+ days ago.
  return (
    <div className="inline-flex flex-col items-end gap-1" data-testid="admin-ig-bulk">
      <div className="inline-flex items-center gap-2">
        {run?.running ? (
          <button type="button" onClick={() => { stopRef.current = true; }} title="Stop fetching"
            className="h-9 px-3 rounded-xl bg-white border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
            <RefreshCw size={13} className="animate-spin" /> {total ? `${handled}/${total}` : "…"} · Stop
          </button>
        ) : (
          <button type="button" onClick={start} disabled={!cfg.configured} data-testid="ig-fetch-btn"
            title={cfg.configured ? "Fetch Instagram numbers + photo for usernames never fetched" : "Add IG_GRAPH_TOKEN and IG_BUSINESS_ID in server settings first"}
            className="h-9 px-3 rounded-xl bg-white border border-pink-200 text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 hover:border-pink-400 disabled:opacity-40 cursor-pointer">
            <SocialLogo platform="instagram" size={16} variant="tile" /> {useFiltered ? `Update Instagram · ${targets.length} filtered` : "Update Instagram numbers"}
          </button>
        )}
        {hasTargets && (
          <div className="inline-flex rounded-lg border border-slate-200 overflow-hidden text-[11px] font-bold" role="group" aria-label="Which creators" data-testid="ig-scope">
            {[["filtered", `Filtered (${targets.length})`], ["all", "Everyone"]].map(([k, t]) => (
              <button key={k} type="button" disabled={run?.running} onClick={() => setScope(k)} aria-pressed={scope === k}
                className={`px-2 h-7 cursor-pointer ${scope === k ? "bg-slate-900 text-white" : "bg-white text-slate-600"}`}>{t}</button>
            ))}
          </div>
        )}
        {!useFiltered && (
          <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 font-semibold cursor-pointer" title="Also fetch again the ones fetched 7+ days ago">
            <input type="checkbox" checked={force} disabled={run?.running} onChange={(e) => setForce(e.target.checked)} className="w-3.5 h-3.5" data-testid="ig-fetch-old" /> Redo older than 7 days
          </label>
        )}
      </div>
      {run && !run.running && <div className="text-[11px] text-[#5F6672] font-semibold">Done · {run.done} updated{run.failed ? ` · ${run.failed} failed` : ""}</div>}
      {waiting && <div className="text-[11px] text-amber-700 font-semibold">Paused till ~{waiting} (Instagram limit) — keep page open</div>}
      {run?.errors?.length > 0 && !run.running && (
        <details className="text-[11px] text-[#5F6672] max-w-xs"><summary className="cursor-pointer font-semibold">Why some failed</summary>
          <ul className="mt-1 space-y-0.5">{run.errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

/* v509 (Ravi): AI screening — AI looks at each pending creator's Instagram (photo, bio, last 9 posts) and scores the
 * content + presentation (not followers). Good ones are approved at night by themselves; flagged / weak ones wait here.
 * Same for creator KYC (PAN photo vs typed PAN + name, UPI QR vs typed UPI, bank details) — only after the profile is
 * approved. "Test" only scores (nothing is approved), "Run now" applies the rules. */
// v521 (Ravi: "AI screening ka UI mja nahi aaya, sab messy hai"): one clear screen — status on top, the result
// counts as big tappable tiles, two buttons, a clean card per creator (score ring, reason, quick Approve), and the
// rarely-touched settings folded away.
const VERDICT = {
  approve: { label: "Ready to approve", short: "Good", tone: "#16A34A", bg: "#ECFDF3" },
  review: { label: "Check by hand", short: "Check", tone: "#D97706", bg: "#FFF7E6" },
  low: { label: "Weak / personal", short: "Weak", tone: "#EA580C", bg: "#FFF1E8" },
  flag: { label: "Not brand-safe", short: "Unsafe", tone: "#DC2626", bg: "#FEF0F0" },
  no_access: { label: "Can't see Instagram", short: "Private", tone: "#6B7280", bg: "#F3F4F6" },
  error: { label: "Error — will retry", short: "Error", tone: "#6B7280", bg: "#F3F4F6" },
  waiting_profile: { label: "Profile not approved", short: "Waiting", tone: "#6B7280", bg: "#F3F4F6" },
};
const ORDER = ["approve", "review", "low", "flag", "no_access", "waiting_profile", "error"];
const hourLabel = (h) => { const n = ((Number(h) % 24) + 24) % 24; return `${n % 12 || 12} ${n < 12 ? "AM" : "PM"}`; };
function Switch({ on, onChange, label, hint, testid }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} onClick={() => onChange(!on)} data-testid={testid} className="w-full flex items-center justify-between gap-3 py-2.5 text-left">
      <span className="min-w-0"><span className="block text-sm font-semibold text-[#1A1033]">{label}</span>{hint ? <span className="block text-xs text-[#6B6880] mt-0.5">{hint}</span> : null}</span>
      <span className={`relative shrink-0 w-11 h-6 rounded-full transition-colors ${on ? "bg-[#7C3AED]" : "bg-[#D9D6E3]"}`}><span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} /></span>
    </button>
  );
}
function ScoreRing({ score, tone }) {
  const v = Math.max(0, Math.min(100, Number(score) || 0));
  const has = score != null;
  return (
    <div className="relative w-12 h-12 shrink-0" aria-label={has ? `Score ${v}` : "No score"}>
      <svg viewBox="0 0 36 36" className="w-12 h-12 -rotate-90"><circle cx="18" cy="18" r="15.5" fill="none" stroke="#EEEAF6" strokeWidth="3.5" />{has ? <circle cx="18" cy="18" r="15.5" fill="none" stroke={tone} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${(v / 100) * 97.4} 97.4`} /> : null}</svg>
      <span className="absolute inset-0 flex items-center justify-center text-[13px] font-extrabold" style={{ color: has ? tone : "#A3A0B5" }}>{has ? v : "–"}</span>
    </div>
  );
}
export function AiScreenPanel({ onChanged, settingsOnly = false }) {
  const [d, setD] = useState(null);
  const [tab, setTab] = useState("waitlist");
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [showSettings, setShowSettings] = useState(settingsOnly);
  const [acting, setActing] = useState("");
  const load = () => api.get("admin/ai-screen", { bypassCache: true }).then((r) => setD(r.data || {})).catch(() => setD({ error: true }));
  useEffect(() => { load(); }, []);
  const cfg = d?.cfg || {};
  const save = async (patch) => {
    setD((x) => ({ ...x, cfg: { ...(x?.cfg || {}), ...patch } })); // instant on screen
    try { const { data } = await api.post("admin/ai-screen/settings", { ...cfg, ...patch }); setD((x) => ({ ...x, cfg: data.cfg })); toast.success("Saved"); }
    catch (e) { toast.error(e?.response?.data?.detail || "Couldn't save"); load(); }
  };
  const check = async () => {
    setBusy("check");
    try { const { data } = await api.post("admin/ai-screen/check", {}); data.ok ? toast.success(`AI is working (${data.provider === "claude" ? "Claude" : "Gemini backup"})`) : toast.error(`AI not working: ${data.error}`); }
    catch { toast.error("Couldn't check"); } finally { setBusy(""); }
  };
  const run = async (dry) => {
    setBusy(dry ? "test" : "run");
    try {
      const { data } = await api.post("admin/ai-screen/run", { kind: tab, dry, max: dry ? 5 : 20 }, { timeout: 70000 });
      const n = data?.results?.length || 0;
      toast.success(n ? `${n} checked${dry ? " — test, nothing approved" : ""}` : "Nothing new to check");
      load(); if (!dry) onChanged?.();
    } catch (e) { toast.error(e?.response?.data?.error || e?.response?.data?.detail || "AI run failed"); }
    finally { setBusy(""); }
  };
  const approveOne = async (r) => {
    if (!(await appConfirm(`Approve ${r.name || "@" + r.handle}? They get the "You're approved" email.`))) return;
    setActing(r.id);
    try { await api.post(`/admin/waitlist/${r.id}/approve`); toast.success("Approved"); setD((x) => ({ ...x, waitlist: (x.waitlist || []).map((w) => (w.id === r.id ? { ...w, action: "approved", status: "Approved" } : w)) })); onChanged?.(); }
    catch (e) { toast.error(e?.response?.data?.detail || "Couldn't approve"); } finally { setActing(""); }
  };
  if (!d) return <div className="rounded-3xl border border-[#ECEAF3] bg-white p-6 text-sm text-[#6B6880]">Loading AI screening…</div>;
  if (d.error) return <div className="rounded-3xl border border-[#ECEAF3] bg-white p-6 text-sm text-red-600">Couldn't load AI screening. <button type="button" onClick={load} className="underline font-semibold">Try again</button></div>;
  const list = (tab === "kyc" ? d.kyc : d.waitlist) || [];
  const counts = list.reduce((a, r) => ({ ...a, [r.verdict]: (a[r.verdict] || 0) + 1 }), {});
  const needle = q.trim().toLowerCase();
  const shown = list.filter((r) => (filter === "all" || r.verdict === filter) && (!needle || `${r.name} ${r.handle}`.toLowerCase().includes(needle)));
  const nightOn = tab === "kyc" ? cfg.kyc_on : cfg.on;
  const aiOk = d.key?.claude || d.key?.gemini;
  return (
    <div className="rounded-3xl border border-[#ECEAF3] bg-white overflow-hidden" data-testid="ai-screen-panel">
      {/* Top: what it is + live status */}
      <div className="p-5 md:p-6 bg-gradient-to-br from-[#F6F1FF] to-white border-b border-[#ECEAF3]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2"><span className="w-9 h-9 rounded-xl bg-[#7C3AED] text-white flex items-center justify-center text-lg">✦</span><h3 className="text-xl font-extrabold text-[#1A1033]">AI screening</h3></div>
            <p className="text-sm text-[#6B6880] mt-2 max-w-xl">{tab === "kyc" ? "Checks PAN photo vs typed PAN, name, UPI QR and bank details. KYC is approved only when the creator's profile is approved." : "Looks at each pending creator's Instagram — photo, bio and last 9 posts — and scores content and presentation. Followers don't count."}</p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className={`px-3 py-1.5 rounded-full ${aiOk ? "bg-[#ECFDF3] text-[#15803D]" : "bg-[#FEF0F0] text-[#B91C1C]"}`}>● {d.key?.claude ? "Claude ready" : d.key?.gemini ? "Gemini only" : "No AI key"}</span>
            <span className={`px-3 py-1.5 rounded-full ${nightOn ? "bg-[#F1EBFF] text-[#6D28D9]" : "bg-[#F3F4F6] text-[#6B7280]"}`}>🌙 Night run {nightOn ? `on · ${hourLabel(cfg.night_start)}–${hourLabel(cfg.night_end)}` : "off"}</span>
            {d.ig_pause_until && <span data-testid="ai-ig-pause" className="px-3 py-1.5 rounded-full bg-[#FEF3C7] text-[#92400E] font-semibold">Instagram limit hit — AI waits till {new Date(d.ig_pause_until).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}</span>}{/* v533 */}
            <span className="px-3 py-1.5 rounded-full bg-[#F3F4F6] text-[#4B4860]">Today {d.usage?.checks || 0} checks · ~₹{Math.round((d.usage?.usd || 0) * 88)}</span>
          </div>
        </div>
        {/* Waitlist / KYC */}
        <div className="mt-5 inline-flex p-1 rounded-2xl bg-white border border-[#ECEAF3]">
          {[["waitlist", "Waitlist", (d.waitlist || []).length], ["kyc", "KYC", (d.kyc || []).length]].map(([k, l, n]) => (
            <button key={k} type="button" onClick={() => { setTab(k); setFilter("all"); }} className={`h-9 px-5 rounded-xl text-sm font-bold transition-colors ${tab === k ? "bg-[#1A1033] text-white" : "text-[#4B4860]"}`}>{l} <span className="opacity-60 font-semibold">{n}</span></button>
          ))}
        </div>
      </div>

      <div className="p-5 md:p-6 space-y-5">
        {/* Result tiles = filters */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <button type="button" onClick={() => setFilter("all")} className={`rounded-2xl p-3 text-left border-2 transition ${filter === "all" ? "border-[#1A1033]" : "border-transparent bg-[#F7F6FB]"}`}>
            <div className="text-2xl font-extrabold text-[#1A1033]">{list.length}</div><div className="text-xs font-semibold text-[#6B6880]">All checked</div>
          </button>
          {ORDER.filter((k) => counts[k]).map((k) => (
            <button key={k} type="button" onClick={() => setFilter(filter === k ? "all" : k)} className="rounded-2xl p-3 text-left border-2 transition" style={{ background: VERDICT[k].bg, borderColor: filter === k ? VERDICT[k].tone : "transparent" }} data-testid={`ai-tile-${k}`}>
              <div className="text-2xl font-extrabold" style={{ color: VERDICT[k].tone }}>{counts[k]}</div><div className="text-xs font-semibold text-[#4B4860]">{VERDICT[k].label}</div>
            </button>
          ))}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {settingsOnly ? <span className="flex-1" /> : <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or @handle" className="h-10 flex-1 min-w-[180px] px-3.5 rounded-xl border border-[#E3E0EC] text-sm outline-none focus:border-[#7C3AED]" />}
          <button type="button" onClick={() => run(true)} disabled={!!busy} className="h-10 px-4 rounded-xl border-2 border-[#7C3AED] text-[#7C3AED] text-sm font-bold disabled:opacity-50" data-testid="ai-test">{busy === "test" ? "Testing…" : "Test 5"}</button>
          <button type="button" onClick={async () => { if (await appConfirm(`Run AI on the next ${tab === "kyc" ? "KYCs" : "creators"} now and apply your rules${cfg.auto_approve ? " (auto-approve on)" : ""}?`)) run(false); }} disabled={!!busy} className="h-10 px-5 rounded-xl bg-[#7C3AED] text-white text-sm font-bold shadow-[0_6px_16px_rgba(124,58,237,.28)] disabled:opacity-50" data-testid="ai-run">{busy === "run" ? "Running…" : "Run now"}</button>
          <button type="button" onClick={check} disabled={!!busy} className="h-10 px-3 rounded-xl text-sm font-semibold text-[#4B4860] hover:bg-[#F3F1F8] disabled:opacity-50">{busy === "check" ? "Checking…" : "Check AI"}</button>
          <button type="button" onClick={load} aria-label="Refresh" className="h-10 w-10 rounded-xl text-[#4B4860] hover:bg-[#F3F1F8] flex items-center justify-center"><RefreshCw size={16} /></button>
        </div>

        {/* Results (v522: in the Waitlist itself now — this list only when the panel is used on its own) */}
        {settingsOnly ? null : <div className="space-y-2 max-h-[560px] overflow-auto pr-1">
          {shown.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#DAD6E6] p-8 text-center">
              <div className="text-3xl">✦</div>
              <p className="mt-2 text-sm font-semibold text-[#1A1033]">{list.length ? "Nothing in this group" : "Nothing checked yet"}</p>
              <p className="text-xs text-[#6B6880] mt-1">{list.length ? "Pick another tile above." : "Press \"Test 5\" to see how the AI judges — nothing gets approved."}</p>
            </div>
          ) : shown.map((r) => {
            const v = VERDICT[r.verdict] || VERDICT.error;
            const done = r.action === "approved" || r.action === "rejected";
            const canApprove = tab === "waitlist" && !done && (r.verdict === "approve" || r.verdict === "review") && !/approved/i.test(String(r.status || ""));
            return (
              <div key={r.id} className="rounded-2xl border border-[#ECEAF3] p-3.5 flex items-start gap-3 hover:border-[#D9D2EE] transition-colors">
                <ScoreRing score={r.score} tone={v.tone} />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="font-bold text-[#1A1033] truncate max-w-[220px]">{r.name || "—"}</span>
                    {r.handle ? <a href={`https://instagram.com/${r.handle}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-[#7C3AED] hover:underline">@{r.handle}</a> : null}
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ background: v.bg, color: v.tone }}>{v.short}</span>
                    {r.category && r.category !== "Other" ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F3F1F8] text-[#4B4860]">{r.category}</span> : null}
                  </div>
                  <p className="text-[13px] text-[#4B4860] mt-1 leading-snug">{r.reason}{r.red_flags?.length ? <span className="text-red-600"> · {r.red_flags.join(", ")}</span> : null}</p>
                  {r.content_quality != null || r.presentation != null ? (
                    <div className="flex gap-4 mt-1.5 text-[11px] text-[#6B6880]">
                      {r.content_quality != null ? <span>Content <b className="text-[#1A1033]">{r.content_quality}/10</b></span> : null}
                      {r.presentation != null ? <span>On camera <b className="text-[#1A1033]">{r.presentation}/10</b></span> : null}
                    </div>
                  ) : null}
                  {r.raw ? <details className="mt-1"><summary className="text-[11px] text-[#8A86A0] cursor-pointer">What the AI said</summary><p className="text-[11px] text-[#8A86A0] break-words mt-1">{r.raw}</p></details> : null}
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1.5">
                  {done ? <span className={`text-xs font-bold ${r.action === "approved" ? "text-[#16A34A]" : "text-[#DC2626]"}`}>{r.action === "approved" ? "✓ Approved" : "✗ Rejected"}</span>
                    : canApprove ? <button type="button" onClick={() => approveOne(r)} disabled={acting === r.id} className="h-8 px-3 rounded-lg bg-[#16A34A] text-white text-xs font-bold disabled:opacity-50">{acting === r.id ? "…" : "Approve"}</button>
                    : <span className="text-[11px] font-semibold text-[#8A86A0]">{r.action === "test" ? "Test only" : "Waiting"}</span>}
                  {r.at ? <span className="text-[10px] text-[#A3A0B5]">{new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</span> : null}
                </div>
              </div>
            );
          })}
        </div>}

        {/* v523: how often the AI matched your own approve / reject (learns the best approve line) */}
        {tab === "waitlist" && d.agreement ? (
          <div className="rounded-2xl border border-[#ECEAF3] p-4" data-testid="ai-agreement">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-bold text-[#1A1033]">AI vs your decisions</p>
              <p className="text-xl font-extrabold tabular-nums text-[#1A1033]">{d.agreement.agree_pct == null ? "—" : `${d.agreement.agree_pct}%`}</p>
            </div>
            <p className="text-xs text-[#6B6880] mt-1">
              {d.agreement.decided ? `Matched you on ${d.agreement.decided} creators you approved or rejected yourself` : "Approve or reject a few AI-checked creators — the AI's match rate shows here"}
              {d.agreement.wrong_approvals ? ` · ${d.agreement.wrong_approvals} it would have approved that you rejected` : ""}
            </p>
            {d.agreement.suggested_approve_min != null ? (
              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-[#F6F4FB] px-3 py-2">
                <p className="text-xs font-semibold text-[#1A1033]">Your decisions fit best with approve from <b>{d.agreement.suggested_approve_min}+</b> (now {cfg.approve_min ?? 70}+)</p>
                <button type="button" onClick={() => save({ approve_min: d.agreement.suggested_approve_min })} className="h-8 px-3 rounded-lg bg-[var(--violet)] text-white text-xs font-bold shrink-0">Use {d.agreement.suggested_approve_min}+</button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Settings (rarely changed) */}
        <div className="rounded-2xl border border-[#ECEAF3]">
          <button type="button" onClick={() => setShowSettings((x) => !x)} className="w-full flex items-center justify-between px-4 h-12 text-sm font-bold text-[#1A1033]" aria-expanded={showSettings}>
            <span>⚙️ Rules & night run</span><span className="text-[#8A86A0]">{showSettings ? "Hide" : "Show"}</span>
          </button>
          {showSettings ? (
            <div className="px-4 pb-4 grid md:grid-cols-2 gap-x-8 divide-y md:divide-y-0">
              <div className="divide-y divide-[#F1EFF6]">
                <Switch on={cfg.on} onChange={(x) => save({ on: x })} label="Waitlist — run every night" hint={`Between ${hourLabel(cfg.night_start)} and ${hourLabel(cfg.night_end)} (IST)`} testid="ai-sw-on" />
                <Switch on={cfg.kyc_on} onChange={(x) => save({ kyc_on: x })} label="KYC — run every night" hint="Only for creators whose profile is approved" testid="ai-sw-kyc" />
                <Switch on={cfg.auto_approve} onChange={(x) => save({ auto_approve: x })} label={`Auto-approve at score ${cfg.approve_min ?? 70}+`} hint="Off = AI only suggests, you approve" testid="ai-sw-approve" />
                <Switch on={cfg.auto_reject} onChange={(x) => save({ auto_reject: x })} label={`Auto-reject unsafe / score ${cfg.reject_max ?? 30} or less`} hint="The rejection email waits in the queue" testid="ai-sw-reject" />
              </div>
              <div className="pt-2 md:pt-0 space-y-3">
                {[["approve_min", "Approve from score", 0, 100], ["reject_max", "Reject up to score", 0, 100], ["daily_max", "Max checks a day", 1, 2000]].map(([k, l, lo, hi]) => (
                  <label key={k} className="flex items-center justify-between gap-3 text-sm py-1"><span className="font-semibold text-[#1A1033]">{l}</span>
                    <input type="number" inputMode="numeric" min={lo} max={hi} defaultValue={cfg[k]} key={`${k}-${cfg[k]}`} onBlur={(e) => { const n = Number(e.target.value); if (n !== cfg[k]) save({ [k]: n }); }} className="w-24 h-9 px-3 rounded-xl border border-[#E3E0EC] text-right font-semibold" /></label>
                ))}
                <label className="flex items-center justify-between gap-3 text-sm py-1"><span className="font-semibold text-[#1A1033]">Night window (IST)</span>
                  <span className="flex items-center gap-1.5">
                    <select value={cfg.night_start ?? 1} onChange={(e) => save({ night_start: Number(e.target.value) })} className="h-9 px-2 rounded-xl border border-[#E3E0EC] font-semibold">{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</select>
                    <span className="text-[#8A86A0]">to</span>
                    <select value={cfg.night_end ?? 7} onChange={(e) => save({ night_end: Number(e.target.value) })} className="h-9 px-2 rounded-xl border border-[#E3E0EC] font-semibold">{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}</select>
                  </span></label>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}


/* ── v522 (Ravi: "AI screening alag tab mat bana — Waitlist ke andar hi score dikhe, 70+ auto-approve hote rahenge") ── */
export function useAiScreen(enabled = true) {
  const [data, setData] = useState(null);
  const reload = () => api.get("admin/ai-screen", { bypassCache: true }).then((r) => setData(r.data || {})).catch(() => setData((x) => x || {}));
  useEffect(() => { if (enabled) reload(); }, [enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = {};
  for (const r of data?.waitlist || []) byId[r.id] = r;
  return { data, byId, reload };
}
/** Pure: the band a score falls in (for the colour + filter). */
export function aiBand(r) {
  if (!r) return "none";
  if (r.verdict === "flag") return "unsafe";
  if (r.verdict === "no_access") return "private";
  if (r.score == null) return r.verdict === "error" ? "none" : "check";
  if (r.score >= 70) return "good";
  if (r.score >= 40) return "check";
  return "weak";
}
/** v531 (Ravi, 9 Dec): what the AI suggests to the team. "auto" = already approved by itself (90+). Pure. */
export function aiSuggestion(r, autoMin = 90) {
  if (!r) return null;
  if (r.action === "approved") return "auto";
  if (r.verdict === "flag" || r.verdict === "low") return "reject";
  if (r.verdict === "no_access" || r.score == null) return "unsure";
  if (r.score >= autoMin) return "approve";
  if (r.verdict === "approve" || r.score >= 60) return "approve";
  if (r.score < 40) return "reject";
  return "unsure";
}
const BAND = {
  good: { tone: "#16A34A", bg: "#ECFDF3", label: "Good" }, check: { tone: "#D97706", bg: "#FFF7E6", label: "Check" },
  weak: { tone: "#EA580C", bg: "#FFF1E8", label: "Weak" }, unsafe: { tone: "#DC2626", bg: "#FEF0F0", label: "Unsafe" },
  private: { tone: "#6B7280", bg: "#F3F4F6", label: "Private IG" }, none: { tone: "#A3A0B5", bg: "#F7F6FB", label: "Not checked" },
};
/** Small score chip for a waitlist row: "82 · Good". Hover / long-press shows the AI's reason. */
export function AiScoreBadge({ r, compact = false }) {
  const b = BAND[aiBand(r)];
  const title = r ? `${r.reason || ""}${r.content_quality != null ? ` · Content ${r.content_quality}/10 · On camera ${r.presentation ?? "–"}/10` : ""}` : "AI hasn't checked this creator yet";
  return (
    <span title={title} data-testid="wl-ai-score" className="inline-flex items-center gap-1 rounded-full font-bold whitespace-nowrap" style={{ background: b.bg, color: b.tone, fontSize: compact ? 10.5 : 11.5, padding: compact ? "2px 7px" : "3px 9px" }}>
      {r?.score != null ? <span className="font-extrabold">{r.score}</span> : null}{r?.score != null ? <span aria-hidden="true">·</span> : null}<span>{b.label}</span>
    </span>
  );
}
/** The AI result inside a creator's detail page. */
export function AiDetailCard({ r }) {
  if (!r) return <div className="rounded-2xl border border-dashed border-[#DAD6E6] p-4 text-sm text-[#6B6880]">✦ AI hasn't checked this creator yet — it runs every night, or press "AI auto-check → Test 5".</div>;
  const b = BAND[aiBand(r)];
  return (
    <div className="rounded-2xl border border-[#ECEAF3] p-4 flex items-start gap-4" data-testid="wl-ai-detail">
      <ScoreRing score={r.score} tone={b.tone} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2"><span className="font-bold text-[#1A1033]">AI check</span><AiScoreBadge r={r} compact />{r.category && r.category !== "Other" ? <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#F3F1F8] text-[#4B4860]">{r.category}</span> : null}</div>
        <p className="text-sm text-[#4B4860] mt-1">{r.reason}{r.red_flags?.length ? <span className="text-red-600"> · {r.red_flags.join(", ")}</span> : null}</p>
        {r.content_quality != null ? <div className="flex gap-4 mt-1 text-xs text-[#6B6880]"><span>Content <b className="text-[#1A1033]">{r.content_quality}/10</b></span><span>On camera <b className="text-[#1A1033]">{r.presentation ?? "–"}/10</b></span></div> : null}
      </div>
    </div>
  );
}
/** One small button in the Waitlist header → AI rules, Test 5 / Run now, in a popup (not a separate tab). */
export function AiSettingsButton({ onChanged, data }) {
  const [open, setOpen] = useState(false);
  const on = data?.cfg?.on;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="h-9 px-3.5 rounded-xl text-sm font-semibold border border-[var(--violet)] text-[var(--violet)] inline-flex items-center gap-2" data-testid="waitlist-ai">
        <span className={`w-2 h-2 rounded-full ${on ? "bg-[#16A34A]" : "bg-[#C4C0D3]"}`} />AI auto-check{on ? ` · ${data?.cfg?.approve_min ?? 70}+ approve` : " · off"}
      </button>
      {open ? (
        <div className="fixed inset-0 z-[80] flex items-start justify-center p-4 md:p-10 overflow-auto" role="dialog" aria-modal="true" aria-label="AI auto-check">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="relative w-full max-w-3xl">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute -top-2 -right-2 z-10 w-9 h-9 rounded-full bg-white shadow flex items-center justify-center text-lg">×</button>
            <AiScreenPanel settingsOnly onChanged={onChanged} />
          </div>
        </div>
      ) : null}
    </>
  );
}
