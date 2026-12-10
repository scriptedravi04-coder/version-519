import React, { useEffect, useState } from "react";
import { Users, Loader2, Check, Snowflake, LayoutList, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { api } from "../../lib/api";

/**
 * v397 (Ravi: "admin panel ke andar bhi option de de limit lagane ki"): the minimum Instagram followers a NEW creator
 * needs to finish sign-up. Below it they see the "Every big creator started small" page and can send a work link
 * (Admin → Waitlist filter "Below min · work shared"). 0 = no limit. Already-joined creators are never affected.
 */
export default function FollowerLimitCard() {
  const [min, setMin] = useState(null);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api.get("admin/follower-gate").then((r) => { const n = Number(r.data?.min); setMin(n); setValue(String(n)); }).catch(() => setMin(500));
  }, []);
  const dirty = min !== null && value.trim() !== "" && Number(value) !== min;
  const save = async () => {
    if (!dirty || saving) return;
    setSaving(true);
    try {
      const { data } = await api.post("admin/follower-gate", { min: value });
      setMin(Number(data.min)); setValue(String(data.min));
      toast.success(Number(data.min) === 0 ? "Follower limit turned off — anyone can join." : `Saved — new creators need ${Number(data.min).toLocaleString("en-IN")}+ followers.`);
    } catch (e) {
      toast.error(e?.response?.data?.error || "Couldn't save. Please try again.");
    } finally { setSaving(false); }
  };
  return (
    <div data-testid="follower-limit-card" className="bg-[var(--bg-card)] border border-[var(--border-default)] rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="flex items-start gap-3 flex-1 min-w-0">
        <div className="w-9 h-9 rounded-xl bg-[#F5F0FF] text-[#7C3AED] flex items-center justify-center shrink-0"><Users size={17} /></div>
        <div className="min-w-0">
          <div className="text-sm font-bold text-[var(--text-primary)]">Minimum followers to join</div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
            New creators below this see the "Every big creator started small" page and can send a work link. 0 = no limit. Already-joined creators are not affected.
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <input data-testid="follower-limit-input" type="text" inputMode="numeric" aria-label="Minimum followers to join"
          value={min === null ? "" : value} disabled={min === null}
          onChange={(e) => setValue(e.target.value.replace(/[^\d]/g, "").slice(0, 6))}
          onKeyDown={(e) => { if (e.key === "Enter") save(); }}
          className="w-28 h-10 rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 text-[16px] sm:text-sm font-bold text-[var(--text-primary)] text-right focus:outline-none focus:border-[var(--violet)]" />
        <button type="button" data-testid="follower-limit-save" onClick={save} disabled={!dirty || saving}
          className={`h-10 px-4 rounded-xl text-sm font-bold inline-flex items-center gap-1.5 ${dirty ? "bg-[#7C3AED] text-white cursor-pointer" : "bg-[var(--bg-elevated)] text-[var(--text-tertiary)] border border-[var(--border-default)]"}`}>
          {saving ? <Loader2 size={15} className="animate-spin" /> : dirty ? "Save" : <><Check size={15} /> Saved</>}
        </button>
      </div>
    </div>
  );
}

/**
 * v489 (Ravi, "Winter Wave" Home): the season header on Creator + Brand Home. Auto by date (phone's clock):
 * Winter from 1 Dec · Christmas 20–27 Dec 7:59 PM · New Year 27 Dec 8 PM – 5 Jan · then Winter again, until switched off.
 */
export function SeasonSkinCard() {
  const [cfg, setCfg] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api.get("admin/season-skin").then((r) => setCfg(r.data || {})).catch(() => setCfg({ on: true, phase: "auto", vibrate: true, creator_line: "", brand_line: "", ends_at: null }));
  }, []);
  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));
  const save = async (next = cfg) => {
    if (saving) return;
    setSaving(true);
    try {
      const { data } = await api.post("admin/season-skin", next);
      setCfg(data);
      toast.success(data.on ? "Saved — Home theme updates on phones within a few minutes." : "Home theme turned off.");
    } catch (e) { toast.error(e?.response?.data?.error || "Couldn't save. Please try again."); }
    finally { setSaving(false); }
  };
  if (!cfg) return <div className="rounded-2xl border border-[var(--border-default)] p-5 text-sm text-[var(--text-secondary)]"><Loader2 size={14} className="inline animate-spin mr-2" />Loading Home theme…</div>;
  const field = "w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#7C3AED]";
  const lab = "block text-[11px] font-bold uppercase tracking-wide text-[var(--text-secondary)] mb-1.5";
  return (
    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 space-y-4" data-testid="season-skin-card">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#E0F2FE] text-[#0369A1] flex items-center justify-center shrink-0"><Snowflake size={18} /></div>
          <div>
            <h3 className="font-bold text-[var(--text-primary)]">Home theme — Winter Wave</h3>
            <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">Snow header and frosted tiles on Creator + Brand Home. Auto by date: Winter from 1 Dec, Christmas 20–27 Dec, New Year 27 Dec 8 PM – 5 Jan, then Winter again.</p>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={cfg.on} data-testid="season-skin-on" onClick={() => save({ ...cfg, on: !cfg.on })}
          className={`relative w-12 h-7 rounded-full shrink-0 transition-colors ${cfg.on ? "bg-[#16A34A]" : "bg-gray-300"}`}>
          <span className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all ${cfg.on ? "left-6" : "left-1"}`} />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block"><span className={lab}>Season</span>
          <select value={cfg.phase || "auto"} onChange={(e) => set("phase", e.target.value)} className={field} data-testid="season-skin-phase">
            <option value="auto">Auto by date (recommended)</option><option value="Winter">Always Winter</option><option value="Christmas">Always Christmas</option><option value="New Year">Always New Year</option>
          </select>
        </label>
        <label className="block"><span className={lab}>Turn off by itself on (optional)</span>
          <input type="date" value={cfg.ends_at ? String(cfg.ends_at).slice(0, 10) : ""} onChange={(e) => set("ends_at", e.target.value ? `${e.target.value}T23:59:59+05:30` : null)} className={field} />
        </label>
        <label className="block"><span className={lab}>Line under the title — creators</span>
          <input value={cfg.creator_line || ""} maxLength={48} onChange={(e) => set("creator_line", e.target.value)} placeholder="Blank = ZERO COMMISSION · KEEP 100% (only while creators pay 0%)" className={field} data-testid="season-skin-creator-line" />
          <span className="block text-[11px] text-[var(--text-secondary)] mt-1">Left blank and creators pay a fee (Fees settings) → it shows “PAID COLLABS · SAFE PAYMENTS”, so the header never promises 0%.</span>
        </label>
        <label className="block"><span className={lab}>Line under the title — brands</span>
          <input value={cfg.brand_line || ""} maxLength={48} onChange={(e) => set("brand_line", e.target.value)} placeholder="WINTER COLLABS · VERIFIED CREATORS" className={field} />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => save()} disabled={saving} className="h-10 px-5 rounded-xl bg-[#7C3AED] text-white text-sm font-bold disabled:opacity-60 inline-flex items-center gap-2" data-testid="season-skin-save">
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save
        </button>
        <span className="text-[12px] text-[var(--text-secondary)]">Preview any season on a phone: open Home with <b>?season=christmas</b> or <b>?season=newyear</b>.</span>
      </div>
    </div>
  );
}


/* v496 (Ravi): "home, explore, offers screens server driven — order, banners, colors, text admin se JSON me".
 * Apple-safe: only sections the app already has can be moved / hidden; cards are pictures or notices; no feature switches. */
const SCREEN_NAMES = { creator_home: "Creator Home", brand_home: "Brand Home", explore: "Explore creators (brands)", offers: "Campaigns (creators)" };
export const SCREEN_EXAMPLE = {
  creator_home: { order: ["deals", "invites", "top_creators"], hide: ["get_app"], theme: { page_bg: "#F4F4F8" }, text: { top_creators_title: "Meet our top creators" },
    blocks: [{ id: "winter-offer", type: "notice", title: "New brand deals this week", body: "Fresh paid campaigns just went live. Apply before they fill up.", cta: "See campaigns", link: "/campaigns", after: "invites", bg: "#EEF2FF", fg: "#1E1B4B", accent: "#4F46E5" }] },
  brand_home: { order: ["actions", "active_briefs", "match_card"], hide: [], blocks: [{ id: "eva", type: "notice", title: "Ask Eva to find creators", body: "Type what you need — Eva shortlists creators for you.", after: "top" }] },
  explore: { blocks: [{ id: "top-banner", type: "banner", image: "https://ybexmedia.in/og-image.jpg", link: "/brand/campaigns/create", after: "top" }] },
  offers: { blocks: [{ id: "tip", type: "notice", title: "Tip: complete your profile", body: "Brands pick creators with a full profile first.", cta: "Open profile", link: "/creator/profile", after: "top" }] },
};
export function ScreenLayoutCard() {
  const [screen, setScreen] = useState("creator_home");
  const [info, setInfo] = useState(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const load = (sc) => {
    setInfo(null);
    api.get(`admin/screen-layout?screen=${sc}`).then((r) => {
      setInfo(r.data || {});
      const l = r.data?.layout;
      setText(l ? JSON.stringify({ order: l.order, hide: l.hide, theme: l.theme, text: l.text, blocks: l.blocks }, null, 2) : "");
    }).catch(() => setInfo({ error: true }));
  };
  useEffect(() => { load(screen); }, [screen]);
  const save = async (reset = false) => {
    if (busy) return;
    let layout = null;
    if (!reset) {
      try { layout = text.trim() ? JSON.parse(text) : null; } catch (e) { toast.error(`JSON is not valid: ${e.message}`); return; }
    }
    setBusy(true);
    try {
      const { data } = await api.post("admin/screen-layout", { screen, layout });
      const l = data.layout;
      setText(l ? JSON.stringify({ order: l.order, hide: l.hide, theme: l.theme, text: l.text, blocks: l.blocks }, null, 2) : "");
      toast.success(reset || !l ? "Back to the app's own layout." : `Saved — ${SCREEN_NAMES[screen]} updates on phones within a minute. Anything unsafe was removed.`);
    } catch (e) { toast.error(e?.response?.data?.error || "Couldn't save. Please try again."); }
    finally { setBusy(false); }
  };
  const field = "w-full rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#7C3AED]";
  return (
    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 space-y-4" data-testid="screen-layout-card">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#F3E8FF] text-[#7C3AED] flex items-center justify-center shrink-0"><LayoutList size={18} /></div>
        <div>
          <h3 className="font-bold text-[var(--text-primary)]">Screen layouts</h3>
          <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">Change a screen without an app update: move or hide its sections, add picture / notice cards, page colour and a few headings. Only what the app already has can be shown — no new features (App Store rule).</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {Object.entries(SCREEN_NAMES).map(([k, v]) => (
          <button key={k} type="button" onClick={() => setScreen(k)} data-testid={`screen-${k}`}
            className={`px-3 py-2 rounded-xl text-[13px] font-semibold border ${screen === k ? "bg-[#7C3AED] border-[#7C3AED] text-white" : "bg-[var(--bg-elevated)] border-[var(--border-default)] text-[var(--text-primary)]"}`}>{v}</button>
        ))}
      </div>
      {!info ? <div className="text-sm text-[var(--text-secondary)]"><Loader2 size={14} className="inline animate-spin mr-2" />Loading…</div> : (
        <>
          <div className="rounded-xl bg-[var(--bg-elevated)] p-3 text-[12px] leading-relaxed text-[var(--text-secondary)]">
            {info.sections?.length ? <div><b>Sections you can order / hide:</b> {info.sections.join(", ")}</div> : <div>This screen has no movable sections — you can add cards at <b>top</b> or <b>bottom</b>.</div>}
            {info.text_keys?.length > 0 && <div><b>Headings you can change (text):</b> {info.text_keys.join(", ")}</div>}
            <div><b>Card types:</b> banner (image, link) · notice (title, body, cta, link, bg, fg, accent). <b>after:</b> top, bottom{info.sections?.length ? ", or a section name" : ""}. Colours as #rrggbb. Links: /app-path or https://… Max 8 cards.</div>
            <div>Empty box + Save = the app's own layout.</div>
          </div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={14} spellCheck={false} data-testid="screen-layout-json"
            placeholder='{ "order": [...], "hide": [...], "blocks": [...] }' className={`${field} font-mono text-[12px]`} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => save(false)} disabled={busy} data-testid="screen-layout-save" className="px-4 py-2.5 rounded-xl bg-[#7C3AED] text-white text-sm font-bold disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
            <button type="button" onClick={() => setText(JSON.stringify(SCREEN_EXAMPLE[screen], null, 2))} className="px-4 py-2.5 rounded-xl border border-[var(--border-default)] text-sm font-semibold text-[var(--text-primary)]">Fill example</button>
            <button type="button" onClick={() => save(true)} disabled={busy} className="px-4 py-2.5 rounded-xl border border-[var(--border-default)] text-sm font-semibold text-[var(--text-primary)] disabled:opacity-60">Reset to app default</button>
          </div>
        </>
      )}
    </div>
  );
}

/* v496 (Ravi, after the App Store 5.6 reject): the iPhone build waiting for Apple's review gets no live update. */
export function AppUpdateCard() {
  const [cfg, setCfg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api.get("admin/app-update-settings").then((r) => setCfg(r.data || {})).catch(() => setCfg({ review_build: "", review_approved: false })); }, []);
  const save = async (next) => {
    if (busy) return;
    setBusy(true);
    try { const { data } = await api.post("admin/app-update-settings", next); setCfg(data); toast.success("Saved."); }
    catch (e) { toast.error(e?.response?.data?.error || "Couldn't save. Please try again."); }
    finally { setBusy(false); }
  };
  if (!cfg) return <div className="rounded-2xl border border-[var(--border-default)] p-5 text-sm text-[var(--text-secondary)]"><Loader2 size={14} className="inline animate-spin mr-2" />Loading…</div>;
  return (
    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-5 space-y-4" data-testid="app-update-card">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] text-[#047857] flex items-center justify-center shrink-0"><Smartphone size={18} /></div>
        <div>
          <h3 className="font-bold text-[var(--text-primary)]">iPhone live updates (OTA)</h3>
          <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5">The build Apple is reviewing gets no live update, so the reviewer sees exactly what was submitted. Tick "Approved" only after Apple approves it. Send only UI fixes by live update — new features go through the App Store. (OTA is off in the current iPhone build; this applies from 1.0.1.)</p>
        </div>
      </div>
      <label className="block">
        <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--text-secondary)] mb-1.5">Build under review (build number like 8, or version like 1.0.1)</span>
        <input value={cfg.review_build || ""} onChange={(e) => setCfg((c) => ({ ...c, review_build: e.target.value, review_approved: false }))} data-testid="ota-review-build"
          className="w-full max-w-[220px] rounded-xl border border-[var(--border-default)] bg-[var(--bg-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:border-[#7C3AED]" />
      </label>
      <label className="flex items-center gap-2 text-sm text-[var(--text-primary)]">
        <input type="checkbox" checked={Boolean(cfg.review_approved)} onChange={(e) => setCfg((c) => ({ ...c, review_approved: e.target.checked }))} data-testid="ota-review-approved" />
        Apple approved this build — live updates can reach it
      </label>
      <button type="button" onClick={() => save(cfg)} disabled={busy} className="px-4 py-2.5 rounded-xl bg-[#7C3AED] text-white text-sm font-bold disabled:opacity-60">{busy ? "Saving…" : "Save"}</button>
    </div>
  );
}
