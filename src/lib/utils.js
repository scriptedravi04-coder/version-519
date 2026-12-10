import { clsx } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

/** v425 (dev fixes B3): one read-time rule for the blog list and the post page — 200 words a minute. Pure.
 *  (v489: moved here from utils/readTime.js to stay inside the 999-file zip.) */
export function readTime(html) {
  const words = String(html || "").replace(/<[^>]*>/g, " ").trim().split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}

// ═══ v529 (Ravi, 8 Dec: blog SEO + free tools) ═══════════════════════════════════════════════════════════════
const plainText = (h) => String(h || "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/\s+/g, " ").replace(/\s+([.,;:!?])/g, "$1").trim();

/** The FAQ of a blog post: the questions (h3 / h4) under a "FAQ" / "Frequently asked questions" heading, each with the
 *  text up to the next question. [] when the post has none. Max 12. Pure (no DOM — the server uses it too). */
export function faqFromHtml(html) {
  const s = String(html || "");
  const head = /<h([23])[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m, start = -1, level = 2;
  while ((m = head.exec(s))) {
    if (/\bfaqs?\b|frequently asked|common questions/i.test(plainText(m[2]))) { start = head.lastIndex; level = Number(m[1]); break; }
  }
  if (start < 0) return [];
  let part = s.slice(start);
  const stop = new RegExp(`<h[1-${level}][^>]*>`, "i").exec(part);
  if (stop) part = part.slice(0, stop.index);
  const out = [];
  const q = /<h([3-5])[^>]*>([\s\S]*?)<\/h\1>/gi;
  const hits = [];
  while ((m = q.exec(part))) hits.push({ text: plainText(m[2]), from: q.lastIndex, at: m.index });
  hits.forEach((h, i) => {
    const answer = plainText(part.slice(h.from, i + 1 < hits.length ? hits[i + 1].at : part.length));
    if (h.text.length >= 5 && answer.length >= 2) out.push({ q: h.text.slice(0, 300), a: answer.slice(0, 1500) });
  });
  return out.slice(0, 12);
}

/** schema.org FAQPage for a list of { q, a } — null when empty. Pure. */
export function faqPageLd(faqs) {
  const list = (faqs || []).filter((f) => f && f.q && f.a);
  if (!list.length) return null;
  return { "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: list.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) };
}

/** Engagement rate % = (avg likes + avg comments) ÷ followers × 100, 2 decimals. null when it can't be worked out. Pure. */
export function engagementRate(followers, likes, comments = 0) {
  const f = Number(followers), l = Number(likes) || 0, c = Number(comments) || 0;
  if (!(f > 0) || (l + c) < 0) return null;
  return Math.round(((l + c) / f) * 10000) / 100;
}

/** Typical Instagram engagement for an account of this size (India, Reels-era rough ranges). Pure. */
export function erBenchmark(followers) {
  const f = Number(followers) || 0;
  if (f < 10000) return { tier: "Nano (under 10K)", low: 3, high: 6 };
  if (f < 50000) return { tier: "Micro (10K–50K)", low: 2, high: 4 };
  if (f < 500000) return { tier: "Mid-tier (50K–500K)", low: 1.3, high: 2.5 };
  return { tier: "Macro (500K+)", low: 0.8, high: 1.6 };
}

/** "Low" / "Average" / "Good" / "Very high" for an engagement rate against its size band. Pure. */
export function erVerdict(er, followers) {
  if (er == null) return null;
  const b = erBenchmark(followers);
  if (er < b.low * 0.5) return "Very low";
  if (er < b.low) return "Low";
  if (er <= b.high) return "Average";
  if (er <= b.high * 2.5) return "Good";
  return "Very high";
}

/** Estimated audience quality (0–100) from public numbers — an ESTIMATE of how real the audience looks, not an audit.
 *  Signals: engagement vs the size band, comments per 100 likes, views vs followers. Returns { score, label, signals }. Pure. */
export function audienceQuality({ followers, likes, comments, views } = {}) {
  const f = Number(followers) || 0;
  if (!(f > 0)) return null;
  const l = Number(likes) || 0, c = Number(comments) || 0, v = Number(views) || 0;
  const er = engagementRate(f, l, c) || 0;
  const b = erBenchmark(f);
  const signals = [];
  let score = 70;
  if (er < b.low * 0.5) { score -= 30; signals.push({ ok: false, text: `Engagement ${er}% is far below the usual ${b.low}–${b.high}% for ${b.tier} accounts — a common sign of bought or inactive followers.` }); }
  else if (er < b.low) { score -= 15; signals.push({ ok: false, text: `Engagement ${er}% is a little below the usual ${b.low}–${b.high}% for ${b.tier} accounts.` }); }
  else if (er > b.high * 4) { score -= 15; signals.push({ ok: false, text: `Engagement ${er}% is unusually high — can mean bought likes or one viral post. Check a few posts by hand.` }); }
  else { score += 15; signals.push({ ok: true, text: `Engagement ${er}% is in a healthy range for ${b.tier} accounts (${b.low}–${b.high}%).` }); }
  if (l > 0) {
    const cpl = (c / l) * 100;
    if (cpl < 0.3) { score -= 12; signals.push({ ok: false, text: `Very few comments for the likes (${cpl.toFixed(1)} per 100 likes) — likes may be bought.` }); }
    else if (cpl > 25) { score -= 8; signals.push({ ok: false, text: `Lots of comments for the likes (${cpl.toFixed(0)} per 100) — check for comment pods or giveaway comments.` }); }
    else { score += 8; signals.push({ ok: true, text: `Comments and likes look balanced (${cpl.toFixed(1)} comments per 100 likes).` }); }
  }
  if (v > 0) {
    const vr = (v / f) * 100;
    if (vr < 5) { score -= 10; signals.push({ ok: false, text: `Reels reach only ${vr.toFixed(1)}% of followers on average — many followers may not be active.` }); }
    else { score += 7; signals.push({ ok: true, text: `Reels reach ${vr.toFixed(0)}% of followers on average.` }); }
  }
  score = Math.max(5, Math.min(98, Math.round(score)));
  const label = score >= 75 ? "Looks real" : score >= 50 ? "Mostly real — check a few posts" : "Many followers may be fake or inactive";
  return { score, label, er, signals };
}

/** v529: the two free tool pages — text shared by the server HTML (Google) and the app page. */
export const FREE_TOOLS = {
  "engagement-rate-calculator": {
    path: "/tools/engagement-rate-calculator",
    title: "Instagram Engagement Rate Calculator (Free) | Ybex",
    description: "Free Instagram engagement rate calculator. Enter a username or the numbers and see the engagement rate, how it compares to accounts of the same size in India, and what it means.",
    h1: "Instagram Engagement Rate Calculator",
    intro: "Check any Instagram creator's engagement rate in seconds — free, no sign-up. Type a public business or creator username, or enter followers, average likes and comments yourself.",
    faqs: [
      { q: "How is Instagram engagement rate calculated?", a: "Engagement rate = (average likes + average comments per post) ÷ followers × 100. For example, 600 likes and 20 comments on an account with 20,000 followers is (600 + 20) ÷ 20,000 × 100 = 3.1%." },
      { q: "What is a good engagement rate on Instagram in India?", a: "It depends on size. Nano accounts (under 10K) usually get 3–6%, micro (10K–50K) 2–4%, mid-tier (50K–500K) 1.3–2.5% and macro (500K+) about 0.8–1.6%. Above the range is good; far below it can mean inactive or fake followers." },
      { q: "Why do smaller creators have higher engagement?", a: "Smaller accounts have closer, more active audiences who know the creator, so a bigger share of followers like and comment. That is why many brands get better results from several micro creators than from one big one." },
      { q: "Can I check a private account?", a: "No. The username check works for public Instagram business and creator accounts. For any other account, enter the numbers by hand." },
    ],
  },
  "fake-follower-checker": {
    path: "/tools/fake-follower-checker",
    title: "Fake Follower Checker for Instagram (Free) | Ybex",
    description: "Free Instagram fake follower checker. See an estimated audience quality score from engagement, comments and Reel views — before you pay an influencer.",
    h1: "Instagram Fake Follower Checker",
    intro: "Before you pay an influencer, check if their audience looks real. Enter a public business or creator username, or type the numbers, and get an estimated audience quality score with the reasons behind it.",
    faqs: [
      { q: "How does the fake follower checker work?", a: "It compares the account's engagement with normal ranges for its size, checks how many comments it gets for its likes, and how many followers actually watch its Reels. Bought followers don't like, comment or watch, so these numbers drop." },
      { q: "Is the score exact?", a: "No — it is an estimate from public numbers, not an audit of every follower. Use it to spot red flags, then open a few posts and read the comments before you decide." },
      { q: "What are the signs of fake Instagram followers?", a: "Engagement far below normal for the account size, very few comments compared with likes, generic comments like 'Nice pic', Reel views much lower than followers, and sudden jumps in follower count." },
      { q: "How do I find creators with real audiences?", a: "On Ybex every creator's numbers are pulled from Instagram and checked by the team, so brands can compare real reach and engagement before sending a brief." },
    ],
  },
};

/** v529 (Ravi: "page load ke baad blog ka meta description site ka generic ho jata hai"): an app page sets its own
 *  title / description / canonical / Open Graph and JSON-LD in <head>. Returns a function that puts the old ones back. */
export function applyPageMeta({ title, description, canonical, image, jsonLd } = {}) {
  if (typeof document === "undefined") return () => {};
  const undo = [];
  const setMeta = (attr, key, value) => {
    if (!value) return;
    let el = document.head.querySelector(`meta[${attr}="${key}"]`);
    const created = !el;
    if (!el) { el = document.createElement("meta"); el.setAttribute(attr, key); document.head.appendChild(el); }
    const old = el.getAttribute("content");
    el.setAttribute("content", value);
    undo.push(() => { if (created) el.remove(); else el.setAttribute("content", old || ""); });
  };
  if (title) { const old = document.title; document.title = title; undo.push(() => { document.title = old; }); }
  setMeta("name", "description", description);
  setMeta("property", "og:title", title); setMeta("property", "og:description", description);
  setMeta("name", "twitter:title", title); setMeta("name", "twitter:description", description);
  setMeta("property", "og:url", canonical); setMeta("property", "og:image", image); setMeta("name", "twitter:image", image);
  if (canonical) {
    let link = document.head.querySelector('link[rel="canonical"]');
    const created = !link;
    if (!link) { link = document.createElement("link"); link.setAttribute("rel", "canonical"); document.head.appendChild(link); }
    const old = link.getAttribute("href");
    link.setAttribute("href", canonical);
    undo.push(() => { if (created) link.remove(); else link.setAttribute("href", old || ""); });
  }
  const list = (Array.isArray(jsonLd) ? jsonLd : [jsonLd]).filter(Boolean);
  if (list.length) {
    // the server already put this page's JSON-LD in the HTML — replace it, never duplicate it
    const PAGE_TYPES = /"@type":"(BlogPosting|FAQPage|BreadcrumbList|Blog|WebPage|WebApplication|Article)"/;
    const old = Array.from(document.head.querySelectorAll('script[type="application/ld+json"]')).filter((n) => PAGE_TYPES.test(String(n.textContent || "").replace(/\s/g, "")));
    old.forEach((n) => n.remove());
    const added = list.map((o) => {
      const sc = document.createElement("script");
      sc.type = "application/ld+json"; sc.setAttribute("data-yb-page", "1");
      sc.textContent = JSON.stringify(o).replace(/</g, "\\u003c");
      document.head.appendChild(sc);
      return sc;
    });
    undo.push(() => { added.forEach((n) => n.remove()); old.forEach((n) => document.head.appendChild(n)); });
  }
  return () => { undo.reverse().forEach((f) => { try { f(); } catch { /* ignore */ } }); };
}
