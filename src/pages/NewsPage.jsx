// v487 (Ravi, design handoff "Ybex News Page" + landing "In the news", 27 Nov 2026): the press coverage of the launch.
//  • /news — Newsroom: logo strip, launch story card, all coverage (search + Show more), journalists contact.
//  • PressStrip + PressSection — used on the landing page (tilted purple ticker + "We've been featured on…" card wall).
// Logos come from ONE picture (public/press/logos.webp, 200 logos, 10 per row, 200×56 each) to keep the file count low.
import React, { useMemo, useState } from "react";

export const PRESS_DATE = "27 Nov 2026";
export const PRESS_TITLE = "Ybex Enters India's Creator Economy With a Platform Connecting Brands and Influencers Directly";
export const PRESS_SLUG = "/ybex-enters-indias-creator-economy-with-a-platform-connecting-brands-and-influencers-directly/";
export const PRESS_SITES_TOTAL = 351; // Ravi's PR report — published on 351 sites (200 of them listed here with logos)
export const pressUrl = (o) => `https://${o[2]}${PRESS_SLUG}`;
const SPRITE = "/press/logos.webp";
const TILE_W = 200, TILE_H = 56, COLS = 10, ROWS = 20;

/** One outlet logo out of the sprite. h = height in px. */
export function PressLogo({ n, h = 30, title = "", style = {} }) {
  const i = Math.max(0, Number(n) - 1);
  const s = h / TILE_H;
  return (
    <span role={title ? "img" : undefined} aria-label={title || undefined} aria-hidden={title ? undefined : true}
      style={{ display: "block", flexShrink: 0, width: Math.round(TILE_W * s), height: h, backgroundImage: `url(${SPRITE})`, backgroundRepeat: "no-repeat",
        backgroundSize: `${TILE_W * COLS * s}px ${TILE_H * ROWS * s}px`, backgroundPosition: `${-(i % COLS) * TILE_W * s}px ${-Math.floor(i / COLS) * TILE_H * s}px`, borderRadius: 6, ...style }} />
  );
}

const KEYFRAMES = "@keyframes yp-up{from{transform:translateY(0)}to{transform:translateY(-50%)}}@keyframes yp-down{from{transform:translateY(-50%)}to{transform:translateY(0)}}@keyframes yp-tick{from{transform:translateX(0)}to{transform:translateX(-50%)}}@keyframes yp-blink{to{opacity:.2}}@media (prefers-reduced-motion: reduce){.yp-anim{animation:none!important}}";

/** Landing: the tilted purple "IN THE NEWS" ticker. */
export function PressStrip({ compact = false }) {
  const list = PRESS_OUTLETS.slice(0, 12);
  const item = (o, k) => (
    <a key={k} href={pressUrl(o)} target="_blank" rel="noopener" style={{ display: "flex", alignItems: "center", gap: compact ? 10 : 14, padding: compact ? "0 18px" : "0 28px", whiteSpace: "nowrap", color: "#fff", fontSize: compact ? 13 : 15, fontWeight: 700, textDecoration: "none" }}>
      <span style={{ background: "#fff", borderRadius: 6, padding: "2px 4px" }}><PressLogo n={o[0]} h={compact ? 22 : 26} /></span>
      <span>{o[1]}</span><span style={{ color: "#DDD6FE" }} aria-hidden="true">✦</span>
    </a>
  );
  return (
    <div data-testid="press-strip" style={{ position: "relative", zIndex: 2, transform: "rotate(-2deg)", margin: "0 -40px", background: "linear-gradient(90deg,#7C3AED,#9333EA 55%,#A855F7)", boxShadow: "0 20px 50px -22px rgba(124,58,237,.65)", display: "flex", alignItems: "center", height: compact ? 48 : 58, overflow: "hidden" }}>
      <style>{KEYFRAMES}</style>
      <span style={{ flex: "0 0 auto", height: "100%", padding: compact ? "0 14px 0 52px" : "0 22px 0 56px", background: "linear-gradient(90deg,#5B21B6,#6D28D9)", boxShadow: "14px 0 18px 4px #6D28D9", position: "relative", color: "#fff", fontSize: compact ? 11.5 : 13, fontWeight: 900, letterSpacing: "1.6px", display: "flex", alignItems: "center", gap: 8, zIndex: 2 }}>
        <span className="yp-anim" style={{ width: 8, height: 8, borderRadius: 4, background: "#EF4444", boxShadow: "0 0 0 3px rgba(239,68,68,.35)", animation: "yp-blink 1s steps(2) infinite" }} />IN THE NEWS
      </span>
      <div className="yp-anim" style={{ display: "flex", alignItems: "center", width: "max-content", animation: "yp-tick 40s linear infinite" }}>
        {list.map((o, i) => item(o, `a${i}`))}{list.map((o, i) => item(o, `b${i}`))}
      </div>
    </div>
  );
}

function StoryCard({ o }) {
  return (
    <a href={pressUrl(o)} target="_blank" rel="noopener" className="yp-card"
      style={{ width: "100%", flexShrink: 0, borderRadius: 20, background: "#fff", border: "1px solid #ECE6FA", padding: 22, boxSizing: "border-box", display: "flex", flexDirection: "column", gap: 14, color: "#0A0A0A", textDecoration: "none", boxShadow: "0 18px 40px -26px rgba(76,29,149,.45)" }}>
      <span style={{ height: 30, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <PressLogo n={o[0]} h={30} title={o[1]} /><span style={{ fontSize: 13, fontWeight: 600, color: "#7C3AED", whiteSpace: "nowrap" }}>Read ↗</span>
      </span>
      <span style={{ fontSize: 17, lineHeight: 1.32, letterSpacing: "-.01em", fontWeight: 700 }}>{PRESS_TITLE}</span>
      <span style={{ fontSize: 12.5, fontWeight: 500, color: "#9CA3AF" }}>{o[1]} · {PRESS_DATE}</span>
    </a>
  );
}

/** Landing: "We've been featured on India's top news publishers" + the moving, tilted wall of story cards. */
export function PressSection({ mobile = false }) {
  const cols = [[1, 2, 3], [4, 5, 6], [6, 7, 8, 9, 10, 11, 12, 1]].map((ns) => ns.map((n) => PRESS_OUTLETS[n - 1]));
  const anims = ["yp-up 30s", "yp-down 37s", "yp-up 44s"];
  const wall = (
    <div aria-hidden={false} style={{ flex: mobile ? "none" : "1 1 0", minWidth: 0, width: mobile ? "100%" : undefined, height: mobile ? 380 : 600, perspective: 1400, overflow: "hidden", marginRight: mobile ? 0 : -40,
      WebkitMaskImage: "linear-gradient(transparent,#000 14%,#000 86%,transparent),linear-gradient(90deg,transparent,#000 12%,#000 84%,transparent)", WebkitMaskComposite: "source-in", maskImage: "linear-gradient(transparent,#000 14%,#000 86%,transparent),linear-gradient(90deg,transparent,#000 12%,#000 84%,transparent)", maskComposite: "intersect" }}>
      <div style={{ height: "140%", marginTop: "-20%", display: "flex", gap: 16, transform: mobile ? "rotateX(18deg) rotateZ(-8deg) scale(.82)" : "rotateX(22deg) rotateY(-10deg) rotateZ(-9deg) scale(1.08)", transformStyle: "preserve-3d", padding: "0 10px", width: "max-content" }}>
        {cols.map((c, ci) => (
          <div key={ci} style={{ flex: "0 0 auto", width: 280 }}>
            <div className="yp-anim" style={{ display: "flex", flexDirection: "column", gap: 16, animation: `${anims[ci]} linear infinite` }}>
              {[...c, ...c].map((o, i) => <StoryCard key={i} o={o} />)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <section id={mobile ? "m-press" : "press"} data-testid="press-section" style={{ position: "relative", overflow: "hidden", padding: mobile ? "36px 0 24px" : "clamp(56px,7cqw,96px) 20px", background: "radial-gradient(45% 55% at 75% 55%,rgba(167,139,250,.35),rgba(167,139,250,0) 70%)" }}>
      <style>{KEYFRAMES + ".yp-card:hover{border-color:#C4B5FD!important;background:#FBFAFF!important}"}</style>
      <PressStrip compact={mobile} />
      <div style={{ maxWidth: 1120, margin: mobile ? "40px auto 0" : "64px auto 0", display: "flex", flexDirection: mobile ? "column" : "row", alignItems: mobile ? "stretch" : "center", gap: mobile ? 8 : 48 }}>
        <div style={{ flex: mobile ? "none" : "0 1 420px", display: "flex", flexDirection: "column", alignItems: "flex-start", textAlign: "left", gap: mobile ? 12 : 16, padding: mobile ? "0 20px" : 0 }}>
          <span style={{ height: 30, padding: "0 14px", borderRadius: 15, background: "#F3EDFF", color: "#6D28D9", fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}><span style={{ width: 6, height: 6, borderRadius: 3, background: "#7C3AED" }} />Ybex in the news</span>
          <h2 style={{ margin: 0, fontSize: mobile ? 30 : "clamp(36px,4.4cqw,54px)", lineHeight: 1.12, letterSpacing: "-.02em", fontWeight: 800, textWrap: "balance", color: "#0A0A0A" }}>We’ve been featured on India’s <span style={{ color: "#7C3AED" }}>top news publishers</span></h2>
          <p style={{ margin: 0, fontSize: mobile ? 15 : 17, lineHeight: 1.5, fontWeight: 500, color: "#6B6680" }}>Read the stories.</p>
          <a href="/news" data-testid="press-see-all" style={{ marginTop: 6, height: 50, padding: "0 22px", borderRadius: 14, background: "#7C3AED", color: "#fff", fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 10, textDecoration: "none", boxShadow: "0 4px 15px rgba(124,58,237,.3)" }}>See all news <span aria-hidden="true">→</span></a>
        </div>
        {wall}
      </div>
    </section>
  );
}

const nav = [["Live Campaigns", "/campaigns"], ["Explore Creators", "/creators"], ["UGC Orders", "/ugc-orders"]];

/** /news — the Newsroom page. */
export default function NewsPage() {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(24);
  React.useEffect(() => {
    try { document.title = "Ybex in the news · Newsroom"; } catch { /* fine */ }
  }, []);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? PRESS_OUTLETS.filter((o) => o[1].toLowerCase().includes(t) || o[2].toLowerCase().includes(t)) : PRESS_OUTLETS;
  }, [q]);
  const feat = [["Escrow payments", "Secured through Razorpay"], ["Eva, the AI assistant", "For profiles, briefs and campaigns"], ["Map-based discovery", "Find creators in your city"], ["3,000+ creators", "and eight brands within weeks of launch"]];
  const first = PRESS_OUTLETS[0];
  return (
    <div data-testid="news-page" style={{ minHeight: "100vh", background: "#F6F4FC", color: "#0F0B1F", fontFamily: "'DM Sans', sans-serif", position: "relative", overflowX: "hidden" }}>
      <style>{KEYFRAMES + "@keyframes nw-logos{from{transform:translateX(0)}to{transform:translateX(-50%)}}.nw-card:hover{border-color:#C4B5FD!important;transform:translateY(-2px)}.nw-nav a:hover{background:rgba(124,58,237,.08)}.nw-grid{display:grid;gap:14px;grid-template-columns:repeat(4,minmax(0,1fr))}@media (max-width:900px){.nw-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}@media (max-width:640px){.nw-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.nw-card{padding:12px!important}}.nw-cut{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"}</style>
      <div aria-hidden="true" style={{ position: "absolute", inset: "0 0 auto 0", height: 900, pointerEvents: "none", background: "radial-gradient(40% 40% at 20% 10%,rgba(167,139,250,.35),transparent 70%),radial-gradient(40% 40% at 80% 5%,rgba(196,181,253,.4),transparent 70%)" }} />
      <nav className="nw-nav" style={{ position: "sticky", top: 0, zIndex: 20, padding: "12px 16px" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto", padding: "0 10px 0 18px", height: 60, display: "flex", alignItems: "center", gap: 16, borderRadius: 30, background: "rgba(255,255,255,.7)", backdropFilter: "blur(22px) saturate(1.6)", WebkitBackdropFilter: "blur(22px) saturate(1.6)", border: "1px solid rgba(255,255,255,.8)", boxShadow: "0 10px 40px -20px rgba(60,30,120,.35)" }}>
          <a href="/" style={{ fontSize: 24, fontWeight: 900, letterSpacing: "-.04em", color: "#0A0A0A", textDecoration: "none" }}>Ybex</a>
          <div className="hidden md:flex" style={{ flex: 1, justifyContent: "center", gap: 4 }}>
            {nav.map(([l, h]) => <a key={h} href={h} style={{ whiteSpace: "nowrap", padding: "8px 16px", borderRadius: 12, fontSize: 13, fontWeight: 600, color: "#4B4660", textDecoration: "none" }}>{l}</a>)}
          </div>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
            <a href="/login" style={{ height: 38, padding: "0 14px", borderRadius: 12, color: "#4B4660", fontSize: 13, fontWeight: 600, display: "flex", alignItems: "center", textDecoration: "none" }}>Sign In</a>
            <a href="/signup" style={{ height: 40, padding: "0 18px", borderRadius: 12, background: "#7C3AED", color: "#fff", fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", textDecoration: "none", boxShadow: "0 4px 15px rgba(124,58,237,.3)" }}>Get Ybex</a>
          </div>
        </div>
      </nav>

      <header style={{ position: "relative", padding: "clamp(48px,7vw,88px) 20px clamp(28px,4vw,44px)", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 16 }}>
        <span style={{ height: 34, padding: "0 14px", borderRadius: 17, background: "rgba(255,255,255,.8)", border: "1px solid #ECE8F6", display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 600 }}><span style={{ width: 7, height: 7, borderRadius: 4, background: "#7C3AED" }} />Ybex Newsroom</span>
        <h1 style={{ margin: 0, fontSize: "clamp(38px,6.4vw,72px)", lineHeight: 1.06, letterSpacing: "-.025em", fontWeight: 800 }}>Ybex <span style={{ background: "linear-gradient(90deg,#7C3AED,#A855F7)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>in the news</span></h1>
        <p style={{ margin: 0, maxWidth: 540, fontSize: "clamp(15px,1.6vw,18px)", lineHeight: 1.6, color: "#4B4660" }}>Stories about Ybex from news sites across India. Tap any outlet to read the full article.</p>
      </header>

      <section style={{ position: "relative", padding: "0 0 clamp(40px,5vw,64px)" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto", padding: "0 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}><span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "1.6px", color: "#7C3AED" }}>AS FEATURED IN</span><span style={{ flex: 1, height: 1, background: "#E4DDF2" }} /></div>
          <div style={{ borderRadius: 24, background: "rgba(255,255,255,.78)", border: "1px solid #ECE8F6", overflow: "hidden", WebkitMaskImage: "linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)", maskImage: "linear-gradient(90deg,transparent,#000 8%,#000 92%,transparent)" }}>
            <div className="yp-anim" style={{ display: "flex", gap: 14, padding: "22px 0", width: "max-content", animation: "nw-logos 60s linear infinite" }}>
              {[...PRESS_OUTLETS.slice(0, 24), ...PRESS_OUTLETS.slice(0, 24)].map((o, i) => <a key={i} href={pressUrl(o)} target="_blank" rel="noopener" title={o[1]} style={{ flexShrink: 0 }}><PressLogo n={o[0]} h={42} title={o[1]} /></a>)}
            </div>
          </div>
        </div>
      </section>

      {/* launch story */}
      <section style={{ padding: "0 20px clamp(48px,6vw,80px)" }}>
        <div data-testid="news-launch" style={{ maxWidth: 1120, margin: "0 auto", borderRadius: 28, background: "#fff", border: "1px solid #ECE8F6", overflow: "hidden", display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,420px),1fr))", boxShadow: "0 30px 80px -50px rgba(76,29,149,.5)" }}>
          <div aria-hidden="true" style={{ position: "relative", minHeight: 300, overflow: "hidden", background: "linear-gradient(135deg,#EDE9FE,#F5F3FF 60%,#FAF5FF)" }}>
            <div style={{ position: "absolute", inset: "-20%", display: "grid", gridTemplateColumns: "repeat(5, max-content)", gap: "14px 18px", transform: "rotate(-12deg)", alignContent: "center", justifyContent: "center" }}>
              {PRESS_OUTLETS.slice(0, 60).map((o) => <PressLogo key={o[0]} n={o[0]} h={34} style={{ boxShadow: "0 6px 16px -10px rgba(76,29,149,.5)" }} />)}
            </div>
          </div>
          <div style={{ padding: "clamp(24px,4vw,44px)", display: "flex", flexDirection: "column", gap: 14 }}>
            <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: "1.4px", color: "#7C3AED" }}>LAUNCH STORY · {PRESS_DATE.toUpperCase()}</span>
            <h2 style={{ margin: 0, fontSize: "clamp(24px,2.6vw,32px)", lineHeight: 1.18, letterSpacing: "-.02em", fontWeight: 800 }}>{PRESS_TITLE}</h2>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: "#4B4660" }}>Noida-based startup introduces escrow-based payments, AI-powered campaign tools and location-based influencer discovery to simplify brand-creator collaborations.</p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {feat.map(([a, b]) => <div key={a} style={{ borderRadius: 14, background: "#F6F4FC", padding: "12px 14px" }}><div style={{ fontSize: 13.5, fontWeight: 700 }}>{a}</div><div style={{ fontSize: 12.5, color: "#6B6680", marginTop: 2 }}>{b}</div></div>)}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 }}>
              <a href={pressUrl(first)} target="_blank" rel="noopener" style={{ height: 46, padding: "0 20px", borderRadius: 14, background: "#7C3AED", color: "#fff", fontSize: 14.5, fontWeight: 700, display: "flex", alignItems: "center", textDecoration: "none", boxShadow: "0 4px 15px rgba(124,58,237,.3)" }}>Read the full story ↗</a>
              <a href="#coverage" style={{ height: 46, padding: "0 18px", borderRadius: 14, background: "#F3EDFF", color: "#6D28D9", fontSize: 14.5, fontWeight: 700, display: "flex", alignItems: "center", textDecoration: "none" }}>See all coverage</a>
            </div>
          </div>
        </div>
      </section>

      {/* all coverage */}
      <section id="coverage" style={{ padding: "0 20px clamp(48px,6vw,80px)" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto" }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 16, marginBottom: 20 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "1.6px", color: "#7C3AED" }}>ALL COVERAGE</div>
              <h2 style={{ margin: "6px 0 0", fontSize: "clamp(26px,3vw,36px)", letterSpacing: "-.02em", fontWeight: 800 }}>Published on {PRESS_SITES_TOTAL} news sites so far</h2>
            </div>
            <label style={{ position: "relative", width: "min(100%,320px)" }}>
              <span aria-hidden="true" style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "#9CA3AF" }}>⌕</span>
              <input value={q} onChange={(e) => { setQ(e.target.value); setShown(24); }} placeholder="Search outlet or state" aria-label="Search outlet or state" data-testid="news-search"
                style={{ width: "100%", height: 42, padding: "0 14px 0 36px", borderRadius: 14, border: "1px solid #E4DDF2", background: "#fff", fontSize: 16, outline: "none", boxSizing: "border-box" }} />
            </label>
          </div>
          {list.length === 0 ? <div style={{ padding: "40px 0", textAlign: "center", color: "#6B6680" }}>No outlet matches “{q}”.</div> : (
            <div className="nw-grid">
              {list.slice(0, shown).map((o) => (
                <a key={o[0]} href={pressUrl(o)} target="_blank" rel="noopener" className="nw-card" data-testid="news-outlet"
                  style={{ borderRadius: 18, background: "#fff", border: "1px solid #ECE8F6", padding: 16, display: "flex", flexDirection: "column", gap: 10, textDecoration: "none", color: "#0F0B1F", transition: "transform .15s, border-color .15s" }}>
                  <span style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}><PressLogo n={o[0]} h={34} title={o[1]} /><span aria-hidden="true" style={{ width: 30, height: 30, borderRadius: 15, background: "#F3EDFF", color: "#7C3AED", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>↗</span></span>
                  <span><span className="nw-cut" style={{ display: "block", fontSize: 15, fontWeight: 700 }}>{o[1]}</span><span className="nw-cut" style={{ display: "block", fontSize: 12.5, color: "#9CA3AF", marginTop: 2 }}>{o[2]}</span></span>
                  <span style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #F0EDF7", paddingTop: 10, fontSize: 12.5 }}><span style={{ color: "#6B6680" }}>{PRESS_DATE}</span><span style={{ color: "#7C3AED", fontWeight: 700, whiteSpace: "nowrap" }}>Read ↗</span></span>
                </a>
              ))}
            </div>
          )}
          {shown < list.length && (
            <div style={{ display: "flex", justifyContent: "center", marginTop: 22 }}>
              <button type="button" onClick={() => setShown((s) => s + 24)} data-testid="news-more" style={{ height: 44, padding: "0 22px", borderRadius: 14, border: "1px solid #E4DDF2", background: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>Show more</button>
            </div>
          )}
        </div>
      </section>

      {/* journalists */}
      <section style={{ padding: "0 20px clamp(48px,6vw,80px)" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto", borderRadius: 28, padding: "clamp(26px,4vw,44px)", background: "linear-gradient(135deg,#7C3AED,#6D28D9)", color: "#fff", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 18, boxShadow: "0 30px 70px -40px rgba(76,29,149,.7)" }}>
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: "1.6px", opacity: .8 }}>FOR JOURNALISTS</div>
            <div style={{ fontSize: "clamp(24px,2.8vw,32px)", fontWeight: 800, letterSpacing: "-.02em", marginTop: 6 }}>Writing about Ybex?</div>
            <div style={{ fontSize: 14.5, opacity: .85, marginTop: 6 }}>Email us for founder interviews, data and images.</div>
          </div>
          <a href="mailto:support@ybexmedia.in" style={{ height: 46, padding: "0 20px", borderRadius: 14, background: "#fff", color: "#6D28D9", fontSize: 14.5, fontWeight: 800, display: "flex", alignItems: "center", textDecoration: "none" }}>support@ybexmedia.in</a>
        </div>
      </section>

      <footer style={{ padding: "0 20px 40px" }}>
        <div style={{ maxWidth: 1180, margin: "0 auto", borderRadius: 28, background: "#fff", border: "1px solid #ECE8F6", padding: "clamp(24px,4vw,40px)", display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 28 }}>
            <div style={{ flex: "1 1 260px", display: "flex", flexDirection: "column", gap: 10 }}>
              <span style={{ fontSize: 26, fontWeight: 900, letterSpacing: "-.04em" }}>Ybex</span>
              <span style={{ fontSize: 14, color: "#6B6680" }}>Brands and creators, working together safely.</span>
              <a href="mailto:support@ybexmedia.in" style={{ alignSelf: "flex-start", padding: "8px 14px", borderRadius: 12, background: "#F3EDFF", color: "#6D28D9", fontSize: 13.5, fontWeight: 700, textDecoration: "none" }}>support@ybexmedia.in</a>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(140px,auto))", gap: "8px clamp(28px,5vw,72px)" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 14 }}><b style={{ fontSize: 11.5, letterSpacing: "1.4px" }}>YBEX</b>
                <a href="/creators" style={{ color: "#4B4660", textDecoration: "none" }}>Explore creators</a><a href="/signup?role=brand" style={{ color: "#4B4660", textDecoration: "none" }}>For brands</a><a href="/apply-creator" style={{ color: "#7C3AED", fontWeight: 600, textDecoration: "none" }}>Form for creators</a><a href="/blog" style={{ color: "#4B4660", textDecoration: "none" }}>Blog</a><a href="/news" style={{ color: "#0A0A0A", fontWeight: 700, textDecoration: "none" }}>News</a></div>
              <div style={{ display: "flex", flexDirection: "column", gap: 10, fontSize: 14 }}><b style={{ fontSize: 11.5, letterSpacing: "1.4px" }}>HELP &amp; POLICIES</b>
                <a href="/help" style={{ color: "#4B4660", textDecoration: "none" }}>Help center</a><a href="/info/terms" style={{ color: "#4B4660", textDecoration: "none" }}>Terms of use</a><a href="/privacy-policy" style={{ color: "#4B4660", textDecoration: "none" }}>Privacy policy</a><a href="/info/refunds" style={{ color: "#4B4660", textDecoration: "none" }}>Refund policy</a></div>
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10, paddingTop: 16, borderTop: "1px solid #F0EDF7", fontSize: 12.5, color: "#9CA3AF" }}><span>© 2026 Ybex Media. All rights reserved.</span><a href="https://instagram.com/ybex.in" style={{ color: "#0A0A0A", fontWeight: 600, textDecoration: "none" }}>@ybex.in</a></div>
        </div>
      </footer>
    </div>
  );
}
export const PRESS_OUTLETS = [
  [1, "India Global Live", "indiagloballive.co.in"],
  [2, "Indian Press Wire", "indianpresswire.co.in"],
  [3, "Brief Buzz", "briefbuzz.in"],
  [4, "Insightful News", "insightfulnews.in"],
  [5, "India Times Online", "indiatimesonline.co.in"],
  [6, "The India Watch", "theindiawatch.co.in"],
  [7, "Village Voice News", "villagevoicenews.in"],
  [8, "Karnataka News Network", "karnatakanewsnetwork.in"],
  [9, "Delhi News Daily", "delhinewsdaily.in"],
  [10, "Gossip Today", "gossiptoday24.in"],
  [11, "Standard Today News", "standardtodaynews.in"],
  [12, "Traveller News India", "travllernewsindia.in"],
  [13, "India Buzz News", "indiabuzznews.co.in"],
  [14, "Andhra News Digest", "andhranewsdigest.in"],
  [15, "Latest News Today", "latestnewstoday.in"],
  [16, "India Latest News", "indialatestnews.co.in"],
  [17, "Latest News Himachal", "latestnewshimachal.in"],
  [18, "India Live News Feed", "indialivenewsfeed.co.in"],
  [19, "Indian Press Coverage", "indianpresscoverage.co.in"],
  [20, "India Tribune Times", "indiatribunetimes.co.in"],
  [21, "India Breaking Buzz", "indiabreakingbuzz.co.in"],
  [22, "Newz Today 24", "newztoday24.in"],
  [23, "News India Connectivity", "newsindiaconnectivity.co.in"],
  [24, "District Daily News", "districtdailynews.in"],
  [25, "Media Minds", "mediasminds.in"],
  [26, "News Indian Bulletin", "newsindianbulletin.co.in"],
  [27, "Odisha News Hour", "odishanewshour.in"],
  [28, "Quick News Now", "quicknewsnow.in"],
  [29, "India Brief Update", "indiabriefupdate.co.in"],
  [30, "India Press Dispatch", "indiapressdispatch.co.in"],
  [31, "Uttarakhand News Wire", "uttarakhandnewswire.in"],
  [32, "Sandwich", "sandwich.co.in"],
  [33, "Goa New Time", "goanewstime.in"],
  [34, "India Bulletin News", "indiabulletinnews.co.in"],
  [35, "India Today Times", "indiatodaytimes.co.in"],
  [36, "India Wire News", "indiawirenews.co.in"],
  [37, "News India", "newsindias.in"],
  [38, "Indian Pulse Media", "indianpulsemedia.co.in"],
  [39, "India Mirror News", "indiamirrornews.co.in"],
  [40, "India Career Week", "indiacareerweek.in"],
  [41, "India Bulletin Live", "indiabulletinlive.co.in"],
  [42, "Maharashtra Portal", "maharastraportal.in"],
  [43, "Reach News", "reachnews.in"],
  [44, "Trend stellers", "trendstellers.in"],
  [45, "India Buzz Feednews", "indiabuzzfeednews.co.in"],
  [46, "The Daily Glimpse", "thedailyglimpse.in"],
  [47, "Gujarat Watch", "gujaratwatch.co.in"],
  [48, "Indian Headline Buzz", "indianheadlinebuzz.co.in"],
  [49, "Jharkhand India News Agency", "jharkhandindianewsagency.in"],
  [50, "Rajasthan Headlines", "rajasthanheadlines.in"],
  [51, "India Latest News Feed", "indialatestnewsfeed.co.in"],
  [52, "India Flash Bulletin", "indiaflashbulletin.co.in"],
  [53, "Express Times News", "expresstimesnews.in"],
  [54, "The Indian Post", "theindianpost.co.in"],
  [55, "Indian News Daily Update", "indiannewsdailyupdate.co.in"],
  [56, "The Quick Update", "thequickupdate.in"],
  [57, "News India Network", "newsindianetwork.co.in"],
  [58, "Patrolling Wire News", "patrollingwirenews.in"],
  [59, "The Hindustan Express", "thehindustanexpress.co.in"],
  [60, "Chronicle Today News", "chronicletodaynews.in"],
  [61, "India Pulse Update", "indiapulseupdate.co.in"],
  [62, "India press Coverage", "indiapresscoverage.co.in"],
  [63, "Indian Former", "indiainformer.co.in"],
  [64, "News India Web", "newsindiaweb.co.in"],
  [65, "News Today99", "newstoday99.in"],
  [66, "Karnataka News Room", "karnatakanewsroom.in"],
  [67, "Indsider India Times", "insiderindiatimes.in"],
  [68, "India Flash News", "indiaflashnews.co.in"],
  [69, "India Briefings", "indiabriefings.co.in"],
  [70, "News Wave India", "newswaveindia.co.in"],
  [71, "India News Junction", "indianewsjunction.co.in"],
  [72, "Indian Daily Press", "indiandailypress.co.in"],
  [73, "India Current Affairs", "indiacurrentaffairs.co.in"],
  [74, "The News Net", "thenewsnet.in"],
  [75, "Tripura News Central", "tripuranewscentral.in"],
  [76, "Report Today", "reporttoday.in"],
  [77, "Story India", "stroyindia.in"],
  [78, "India Today Updates", "indiatodayupdates.co.in"],
  [79, "India News Break", "indianewsbreak.co.in"],
  [80, "Indian News Channel", "indiannewschannel.co.in"],
  [81, "Times Of India Daily", "timesofindiadaily.in"],
  [82, "Daily India Updates", "dailyindiaupdates.in"],
  [83, "India Current Update", "indiacurrentupdate.co.in"],
  [84, "Standard News Wire", "standardnewswire.in"],
  [85, "News Economic India", "newseconomicindia.in"],
  [86, "India News Connect", "indianewsconnect.co.in"],
  [87, "Business Line Print", "businesslineprint.in"],
  [88, "Scroll India News", "scrollindianews.in"],
  [89, "Daily News India Online", "dailynewsindiaonline.co.in"],
  [90, "Madhya Pradesh News Tribune", "madhyapradeshnewstribune.in"],
  [91, "News India Live", "newsindialive.co.in"],
  [92, "India Live News", "indialivenews.co.in"],
  [93, "Odisha News Voice", "odishanewsvoice.in"],
  [94, "Report World", "reportworld.in"],
  [95, "Nagaland News Watch", "nagalandnewswatch.in"],
  [96, "India News Wire", "indianewswire.co.in"],
  [97, "Report News", "reportnews.in"],
  [98, "News India Point", "newsindiapoint.co.in"],
  [99, "Telangana News Spot", "telangananewsspot.in"],
  [100, "India News Nation", "indianewsnation.in"],
  [101, "The India Talks", "theindiatalks.co.in"],
  [102, "India Flashnewsfeed", "indiaflashnewsfeed.co.in"],
  [103, "Tech Times News", "techtimesnews.in"],
  [104, "India Buzz Times", "indiabuzztimes.com"],
  [105, "India Reporter Live", "indiareporterlive.co.in"],
  [106, "Punjab News Network", "punjabnewsnetwork.in"],
  [107, "Now Report", "nowreport.in"],
  [108, "News India Times", "newsindiatimes.co.in"],
  [109, "India Press Buzz", "indiapressbuzz.co.in"],
  [110, "The Report Net", "thereportnet.in"],
  [111, "India Times News", "indiatimesnews.co.in"],
  [112, "New India 24x7", "newsindia24x7.co.in"],
  [113, "Nagaland News 24x7", "nagalandnews24x7.in"],
  [114, "News Indian Update", "newsindianupdate.co.in"],
  [115, "Bihar News Watch", "biharnewswatch.in"],
  [116, "Indian World News", "indianworldnews.in"],
  [117, "India Wire Channel", "indiawirechannel.co.in"],
  [118, "Himachal Pradesh News Flash", "himachalpradeshnewsflash.in"],
  [119, "Tripura News Point", "tripuranewspoint.in"],
  [120, "Punjab News Update", "panjabnewsupdate.in"],
  [121, "India Post Daily", "indiapostdaily.co.in"],
  [122, "The Report World", "thereportworld.in"],
  [123, "Tamilnadu News Update", "tamilnadunewsupdate.in"],
  [124, "Mizoram News Pulse", "mizoramnewspulse.in"],
  [125, "Maharashtra NewsFlash", "maharashtranewsflash.in"],
  [126, "India Today Daily", "indiatodaydaily.co.in"],
  [127, "Himachal News Report", "himachalnewsreport.in"],
  [128, "Daily Indiane", "dailyindiane.co.in"],
  [129, "India 24x7 News", "india24x7news.co.in"],
  [130, "Post Times News", "posttimenews.in"],
  [131, "Rabale", "rabale.com"],
  [132, "Mizoram News Voice", "mizoramnewsvoice.in"],
  [133, "India Globe Today", "indiaglobetoday.co.in"],
  [134, "India News Portal", "indianewsportal.co.in"],
  [135, "India Watch Daily", "indiawatchdaily.co.in"],
  [136, "India Today Live Update", "indiatodayliveupdate.co.in"],
  [137, "News Indian Line", "newsindianline.co.in"],
  [138, "Indian Headline News", "indianheadlinenews.co.in"],
  [139, "Goa News Online", "goanewsonline.in"],
  [140, "Indian News Views", "indiannewsviews.co.in"],
  [141, "Indian News Update", "indiannewsupdate.co.in"],
  [142, "News Today Pro", "newstodaypro.in"],
  [143, "Latest News Karnataka", "latestnewskarnataka.in"],
  [144, "Indian For Media", "indiainformedia.co.in"],
  [145, "The News India Now", "thenewsindianow.co.in"],
  [146, "Indian Express Newsfeed", "indianexpressnewsfeed.co.in"],
  [147, "Jammu and Kashmir News Report", "jammuandkashmirnewsreport.in"],
  [148, "Indian News Beat", "indiannewsbeat.com"],
  [149, "India Watch Live", "indiawatchlive.co.in"],
  [150, "News India Headline", "newsindiaheadline.in"],
  [151, "Rajasthan News Time", "rajasthannewstime.in"],
  [152, "India Live News Today", "indialivenewstoday.co.in"],
  [153, "Jharkhand News Hub", "jharkhandnewshub.in"],
  [154, "Indian press Connect", "indianpressconnect.co.in"],
  [155, "The India Brief", "theindiabrief.co.in"],
  [156, "Indian Express News", "indianexpressnews.co.in"],
  [157, "India World News", "indiaworldnews.in"],
  [158, "Chhattisgarh NewsLine", "chhattisgarhnewsline.in"],
  [159, "News Indian Link", "newsindianlink.co.in"],
  [160, "India Buzz Channel", "indiabuzzchannel.co.in"],
  [161, "News Pulse India", "newspulseindia.co.in"],
  [162, "News Eagle India", "newseagleindia.in"],
  [163, "India latest News Update", "indialatestnewsupdate.co.in"],
  [164, "India Press Journal", "indiapressjournal.co.in"],
  [165, "Mizoram News Buzz", "mizoramnewsbuzz.in"],
  [166, "News India Talks", "newsindiatalks.co.in"],
  [167, "Weekly News Report", "weeklynewsreport.in"],
  [168, "India Vibes Media", "indiavibesmedia.co.in"],
  [169, "The India Times Online", "theindiatimesonline.co.in"],
  [170, "India Today Headline", "indiatodayheadlines.co.in"],
  [171, "Indian Express Daily", "indianexpressdaily.com"],
  [172, "India Live New Update", "indialivenewsupdate.co.in"],
  [173, "Indian Express Update", "indianexpressupdate.co.in"],
  [174, "India Wire Media", "indiawiremedia.com"],
  [175, "Haryana News Line", "haryananewsline.co.in"],
  [176, "India Today Newsflash", "indiatodaynewsflash.co.in"],
  [177, "News Mirror", "newsmirror.in"],
  [178, "India Global News", "indiaglobalnews.co.in"],
  [179, "Manipur News World", "manipurnewsworld.in"],
  [180, "News Wires", "newswires.in"],
  [181, "The Indian Post Online", "theindianpostonline.co.in"],
  [182, "India Forbes News", "indiaforbesnews.in"],
  [183, "My News Today", "mynewstoday24.in"],
  [184, "State Newz", "statenewz.in"],
  [185, "India state News", "indiastatenews.co.in"],
  [186, "Indian Focus News", "indianfocusnews.co.in"],
  [187, "India Story Line", "indiastoryline.co.in"],
  [188, "State News Today", "statenewstoday.in"],
  [189, "News Indian Pulse", "newsindianpulse.co.in"],
  [190, "Sikkim News Update", "sikkimnewsupdate.in"],
  [191, "India Globalnews", "indiaglobalnews.in"],
  [192, "Report India", "reportindia.in"],
  [193, "Rapid Report", "rapidreport.in"],
  [194, "India Breaking News Line", "indiabreakingnewsline.co.in"],
  [195, "Meghalaya News Daily", "meghalayanewsdaily.in"],
  [196, "India Viral Newsnow", "indiaviralnewsnow.co.in"],
  [197, "News India Connect", "newsindiaconnect.co.in"],
  [198, "Nagpur Project News", "nagpurprojectnews.in"],
  [199, "Kerala News Journal", "keralanewsjournal.in"],
  [200, "Haryana News Time", "haryananewstime.in"]
];
