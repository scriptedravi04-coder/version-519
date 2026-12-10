import { sanitizeHtml } from "./htmlSanitize"; // Session 58: also unquoted on*= and javascript: links
// v295 (Ravi): "agar app live hai aur blogs likhna shuru karein, to kya Google crawl karega? organic reach milegi?"
// Audit finding: the app is a React single-page app. Every URL (/blog, /blog/<slug>) returned the SAME empty
// index.html, so Google, WhatsApp, LinkedIn and X saw one generic title/description for every article, there was
// no robots.txt, no main sitemap, the blog sitemap used a different domain than the rest of the app, and a wrong
// /blog/<anything> answered "200 OK" (a soft 404).
// This file fixes that on the server, with NO database change and NO change to the React pages:
//   • GET /robots.txt, GET /sitemap.xml (home + blog + every published post)
//   • GET /blog        → index.html with the blog's own title / description / canonical / JSON-LD + a plain list of articles
//   • GET /blog/:slug  → index.html with THAT post's title, description, canonical, Open Graph / Twitter card,
//                        Article + Breadcrumb JSON-LD and the article text (for crawlers that do not run JavaScript)
//   • unknown or unpublished slug → HTTP 404 + noindex (never a soft 404, never a draft)
// The React app still loads on top exactly as before.
import express from "express";
import fs from "fs";
import path from "path";
import { CHALLENGE_ID, datesFrom, phaseAt } from "../src/lib/diwaliChallenge"; // v494: /offer closed when no offer runs
import { faqFromHtml, faqPageLd, FREE_TOOLS } from "../src/lib/utils"; // v529: FAQ schema + free tool pages

export const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function stripHtml(html: string): string {
  return String(html || "")
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function truncate(text: string, max: number): string {
  const t = String(text || "").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:–—-]+$/, "")}…`;
}

/** The public address the pages are served on. SITE_URL if set; APP_URL only when it is a real domain; else the
 *  request's address. v376 (live test): APP_URL = https://ybexapp.ai.studio made robots.txt, sitemap.xml and every
 *  blog canonical point Google at the AI Studio address instead of ybexmedia.in. The hosting addresses
 *  (*.ai.studio, *.run.app) are never the public site — ybexmedia.in is. */
const HOSTING_ADDRESS = /(\.ai\.studio|\.run\.app)(\/|$)/i;
export function siteUrlFor(req?: express.Request): string {
  const site = String(process.env.SITE_URL || "").trim().replace(/\/+$/, "");
  if (site) return site;
  const app = String(process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (app && !HOSTING_ADDRESS.test(app)) return app;
  if (app) return "https://ybexmedia.in";
  if (req) {
    const proto = String(req.get("x-forwarded-proto") || req.protocol || "https").split(",")[0].trim();
    const host = String(req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
    if (host) return `${proto}://${host}`;
  }
  return "https://ybexmedia.in";
}

const NOINDEX_ALL = () => process.env.SEO_NOINDEX === "1";

export type PageMeta = {
  title: string;
  description: string;
  canonical: string;
  image?: string;
  type?: "website" | "article";
  noindex?: boolean;
  follow?: boolean; // v505: with noindex → "noindex, follow" (Google still follows the links on the page)
  jsonLd?: unknown[];
  bodyHtml?: string; // shown only when JavaScript is off (<noscript>)
  rootHtml?: string; // v493: real text inside <div id="root"> — what Google reads first; the app replaces it when it starts
  publishedTime?: string;
  modifiedTime?: string;
  section?: string;
  tags?: string[];
};

const ldScript = (obj: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "")}</script>`;

/** Put one page's own SEO tags into the built index.html (replaces the generic ones, adds canonical + JSON-LD). */
export function injectMeta(indexHtml: string, m: PageMeta): string {
  let html = String(indexHtml || "");
  const strip = (rx: RegExp) => { html = html.replace(rx, ""); };
  strip(/<meta\s+name=["']description["'][^>]*>\s*/gi);
  strip(/<meta\s+name=["']robots["'][^>]*>\s*/gi);
  strip(/<link\s+rel=["']canonical["'][^>]*>\s*/gi);
  strip(/<meta\s+property=["']og:(title|description|url|image|image:secure_url|image:type|image:width|image:height|image:alt|type)["'][^>]*>\s*/gi);
  strip(/<meta\s+name=["']twitter:(title|description|image|card)["'][^>]*>\s*/gi);
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(m.title)}</title>`);

  const tags: string[] = [
    `<meta name="description" content="${esc(m.description)}" />`,
    `<link rel="canonical" href="${esc(m.canonical)}" />`,
    NOINDEX_ALL() ? `<meta name="robots" content="noindex, nofollow" />` : m.noindex ? `<meta name="robots" content="noindex, ${m.follow ? "follow" : "nofollow"}" />` : `<meta name="robots" content="index, follow, max-image-preview:large" />`,
    `<meta property="og:site_name" content="Ybex" />`,
    `<meta property="og:type" content="${m.type || "website"}" />`,
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    `<meta property="og:url" content="${esc(m.canonical)}" />`,
  ];
  if (m.image) tags.push(`<meta property="og:image" content="${esc(m.image)}" />`, `<meta property="og:image:alt" content="${esc(m.title)}" />`);
  if (m.type === "article") {
    if (m.publishedTime) tags.push(`<meta property="article:published_time" content="${esc(m.publishedTime)}" />`);
    if (m.modifiedTime) tags.push(`<meta property="article:modified_time" content="${esc(m.modifiedTime)}" />`);
    if (m.section) tags.push(`<meta property="article:section" content="${esc(m.section)}" />`);
    for (const t of (m.tags || []).slice(0, 8)) tags.push(`<meta property="article:tag" content="${esc(t)}" />`);
  }
  tags.push(
    `<meta name="twitter:card" content="${m.image ? "summary_large_image" : "summary"}" />`,
    `<meta name="twitter:title" content="${esc(m.title)}" />`,
    `<meta name="twitter:description" content="${esc(m.description)}" />`,
  );
  if (m.image) tags.push(`<meta name="twitter:image" content="${esc(m.image)}" />`);
  for (const j of m.jsonLd || []) tags.push(ldScript(j));

  html = html.replace(/<\/head>/i, `    ${tags.join("\n    ")}\n  </head>`);
  if (m.bodyHtml) html = html.replace(/(<div id="root"><\/div>)/i, `$1\n    <noscript>${m.bodyHtml}</noscript>`);
  if (m.rootHtml) html = html.replace(/<div id="root"><\/div>/i, `<div id="root">${m.rootHtml}</div>`);
  return html;
}

const authorOf = (tags: any): string => {
  const t = Array.isArray(tags) ? tags.find((x: string) => String(x).startsWith("__author_name:")) : null;
  return t ? String(t).replace("__author_name:", "").trim() || "Ravi Sharma" : "Ravi Sharma"; // v533 (Ravi): author "Ravi Sharma"
};
const publicTags = (tags: any): string[] => (Array.isArray(tags) ? tags.filter((t: string) => !String(t).startsWith("__")) : []);
const absUrl = (base: string, u?: string | null) => {
  const s = String(u || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("//")) return `https:${s}`;
  return `${base}${s.startsWith("/") ? "" : "/"}${s}`;
};

/** v451 (Ravi: titles were cut at 60 with "…"): every post gets its own short SEO title — the admin's meta_title when
 *  set, else the headline without its subtitle (after ":" / " — " / " | " / " - "), else cut at a word. Never "…".
 *  " | YBEX" is added only when the whole thing still fits in 60. Pure. */
export const SEO_TITLE_MAX = 60;
export function shortSeoTitle(raw: any, max = SEO_TITLE_MAX): string {
  let t = String(raw || "").replace(/\s+/g, " ").trim().replace(/\s*[|—–-]\s*YBEX(\s+(Blog|Journal))?$/i, "");
  if (t.length <= max) return t;
  const head = t.split(/\s*(?::|\s[—–|-]\s)\s*/)[0].trim();
  if (head.length >= 20 && head.length <= max) return head;
  const words = t.slice(0, max + 1).split(" ");
  words.pop();
  t = words.join(" ").replace(/[\s,.;:–—|&-]+$/, "").replace(/\s+(a|an|the|of|for|to|in|on|and|or|with|your|how|why|what)$/i, "");
  return t || String(raw).slice(0, max);
}
export function seoTitle(post: any): string {
  const own = String(post?.meta_title || "").trim();
  const t = shortSeoTitle(own || post?.title || "Ybex");
  return t.length + 7 <= SEO_TITLE_MAX ? `${t} | Ybex` : t;
}

export function postMeta(post: any, base: string): PageMeta {
  const url = `${base}/blog/${post.slug}`;
  const text = stripHtml(post.content || "");
  const description = truncate(String(post.meta_description || post.excerpt || text).trim(), 160);
  const title = seoTitle(post); // v451: own short SEO title, never cut with "…"
  const image = absUrl(base, post.cover_image_url) || `${base}/og-image.jpg`;
  const published = post.published_at ? new Date(post.published_at).toISOString() : undefined;
  const modified = post.updated_at ? new Date(post.updated_at).toISOString() : published;
  const article = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    headline: truncate(String(post.title || ""), 110),
    description,
    image: [image],
    datePublished: published,
    dateModified: modified,
    articleSection: post.category || undefined,
    keywords: publicTags(post.tags).join(", ") || undefined,
    wordCount: text ? text.split(" ").length : undefined,
    author: { "@type": "Person", name: authorOf(post.tags) },
    publisher: { "@type": "Organization", name: "Ybex", logo: { "@type": "ImageObject", url: `${base}/pwa-512x512.png` } },
  };
  const crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Ybex", item: `${base}/` },
      { "@type": "ListItem", position: 2, name: "Journal", item: `${base}/blog` },
      { "@type": "ListItem", position: 3, name: String(post.title || ""), item: url },
    ],
  };
  return {
    title, description, canonical: url, image, type: "article", publishedTime: published, modifiedTime: modified,
    // v529 (Ravi): a post with a FAQ section also gets FAQPage (Google's FAQ answers)
    section: post.category || undefined, tags: publicTags(post.tags), jsonLd: [article, crumbs, faqPageLd(faqFromHtml(post.content))].filter(Boolean),
    bodyHtml: `<article><h1>${esc(post.title)}</h1>${post.excerpt ? `<p>${esc(post.excerpt)}</p>` : ""}${sanitizeHtml(post.content)}</article><p><a href="${esc(base)}/blog">All articles</a></p>`,
  };
}

export function blogIndexMeta(posts: any[], base: string): PageMeta {
  const url = `${base}/blog`;
  const description = "Guides, playbooks and updates on influencer marketing, UGC and the creator economy in India — from the Ybex team.";
  return {
    title: "Ybex Journal — Creator Economy & Influencer Marketing",
    description, canonical: url, image: `${base}/og-image.jpg`,
    jsonLd: [{
      "@context": "https://schema.org", "@type": "Blog", name: "Ybex Journal", url, description,
      blogPost: posts.slice(0, 20).map((p) => ({ "@type": "BlogPosting", headline: p.title, url: `${base}/blog/${p.slug}`, datePublished: p.published_at || undefined })),
    }],
    bodyHtml: `<h1>Ybex Journal</h1><p>${esc(description)}</p><ul>${posts.map((p) => `<li><a href="${esc(base)}/blog/${esc(p.slug)}">${esc(p.title)}</a>${p.excerpt ? ` — ${esc(truncate(p.excerpt, 140))}` : ""}</li>`).join("")}</ul>`,
  };
}

export function robotsTxt(base: string): string {
  if (NOINDEX_ALL()) return "User-agent: *\nDisallow: /\n";
  return [
    "User-agent: *",
    "Allow: /",
    "Disallow: /api/",
    // v470 (SEO): Googlebot renders the blog with JS and must read these public APIs, else every post is a "Soft 404"
    "Allow: /api/blog/", "Allow: /api/system-status",
    // v493 (Search Console: /creators, /ugc, /offer were "Soft 404" — Google could not read the public lists these pages
    // load, so it saw an error screen). Only these read-only public answers are opened; everything else in /api stays closed.
    "Allow: /api/creators/explore", "Allow: /api/creators/featured", "Allow: /api/ugc/showcase",
    "Allow: /api/ugc-orders$", "Allow: /api/ugc/closed-briefs", "Allow: /api/ugc/briefs/available", "Allow: /api/campaigns$",
    "Allow: /api/public/", "Allow: /api/landing-", "Allow: /api/hiw-videos", "Allow: /api/platform/fee-config",
    // v493 (Ravi): blog search result pages are thin duplicates — not crawled (they also carry noindex)
    "Disallow: /blog?search=", "Disallow: /blog?q=", "Disallow: /*?search=", // v505 (Search Console: ~40 search URLs)
    "Disallow: /admin",
    // v388 (QA: the old "Disallow: /creator/" + "/brand/" also hid the PUBLIC profile pages /creator/<id> and /brand/<id> from Google):
    // only the private app screens are blocked now.
    "Disallow: /creator/dashboard", "Disallow: /creator/refer", "Disallow: /creator/profile", "Disallow: /creator/settings",
    "Disallow: /creator/inbox", "Disallow: /creator/notifications", "Disallow: /creator/kyc", "Disallow: /creator/ugc", "Disallow: /creator/deals",
    "Disallow: /brand/ugc", "Disallow: /brand/profile", "Disallow: /brand/settings", "Disallow: /brand/account", "Disallow: /brand/dashboard",
    "Disallow: /brand/discover", "Disallow: /brand/campaigns", "Disallow: /brand/inbox", "Disallow: /brand/notifications",
    "Disallow: /brand/payments", "Disallow: /brand/kyc",
    "Disallow: /chat",
    "",
    `Sitemap: ${base}/sitemap.xml`,
    "",
  ].join("\n");
}

// Public pages that need no login (apart from the blog, which is added from the database).
// v505 (Search Console): only real public pages — the app lists (/explore, /creators, /campaigns, /ugc-orders) are noindex
// now, so they are not in the sitemap. /offer is added only while an offer is running (else it redirects to Home).
const STATIC_PAGES: Array<[string, string, string]> = [
  ["/", "weekly", "1.0"], ["/blog", "daily", "0.9"], ["/ugc", "weekly", "0.6"],
  ["/help", "monthly", "0.5"], ["/info/terms", "yearly", "0.3"], ["/privacy-policy", "yearly", "0.3"],
  ...Object.values(FREE_TOOLS).map((t: any) => [t.path, "monthly", "0.8"] as [string, string, string]), // v529
];

/** v505: old blog addresses Google still knows → the live post that replaced them (301, only while the old one isn't published). */
export const BLOG_REDIRECTS: Record<string, string> = {
  "bhuvanbam": "how-to-earn-money-from-instagram-india",
  "influencer-marketing-small-business": "influencer-rates-india",
};

/** v505 (Search Console soft 404s): which page addresses Google may index. Everything else (app screens, login,
 *  lists, chat, settings …) gets "X-Robots-Tag: noindex, follow". Public creator / brand profiles stay indexable. Pure. */
const PRIVATE_PROFILE_WORDS = new Set(["dashboard", "refer", "profile", "settings", "account", "inbox", "notifications", "kyc", "ugc", "deals", "discover", "campaigns", "payments"]);
export function isIndexablePath(pathname: string): boolean {
  const p = (String(pathname || "/").split("?")[0].replace(/\/+$/, "") || "/").toLowerCase();
  if (["/", "/blog", "/ugc", "/help", "/privacy-policy", "/privacy", "/terms", "/offer", "/offers", "/challenge", "/get-app"].includes(p)) return true;
  if (Object.values(FREE_TOOLS).some((t: any) => t.path === p)) return true; // v529
  if (/^\/blog\/[^/]+$/.test(p) || /^\/help\/category\/[^/]+$/.test(p) || /^\/info\/[^/]+$/.test(p)) return true;
  const m = p.match(/^\/(creator|brand|brands)\/([^/]+)$/);
  return !!m && !PRIVATE_PROFILE_WORDS.has(m[2]);
}

export function sitemapXml(base: string, posts: Array<{ slug: string; updated_at?: string; published_at?: string }>, extra: Array<[string, string, string]> = []): string {
  const day = (d?: string) => { try { return d ? new Date(d).toISOString().split("T")[0] : ""; } catch { return ""; } };
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;
  for (const [p, freq, pr] of [...STATIC_PAGES, ...extra]) xml += `  <url>\n    <loc>${esc(base + p)}</loc>\n    <changefreq>${freq}</changefreq>\n    <priority>${pr}</priority>\n  </url>\n`;
  for (const p of posts) {
    const lm = day(p.updated_at || p.published_at);
    xml += `  <url>\n    <loc>${esc(`${base}/blog/${p.slug}`)}</loc>\n${lm ? `    <lastmod>${lm}</lastmod>\n` : ""}    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
  }
  return `${xml}</urlset>\n`;
}

/** Register the SEO routes. Call in production BEFORE the catch-all that serves index.html. */
/** v493: server text for the public app pages Google saw as empty ("Soft 404"). Title, description, heading and a few
 *  paragraphs are in the HTML itself (inside #root), so the page has real content before any JavaScript runs. Pure. */
export const PUBLIC_PAGE_SEO: Record<string, { title: string; description: string; h1: string; paras: string[]; links: Array<[string, string]> }> = {
  "/creators": {
    title: "Explore Verified Indian Creators & Influencers | Ybex",
    description: "Browse verified Instagram creators across India by niche, city and followers. See real reach and engagement, then send a brief or start a paid collab on Ybex.",
    h1: "Explore verified creators on Ybex",
    paras: [
      "Ybex lists Instagram creators and influencers from across India — fashion, beauty, food, tech, fitness, travel, lifestyle and finance. Every profile shows real numbers pulled from Instagram: followers, average views, likes and engagement rate, so brands can shortlist on facts, not screenshots.",
      "Filter by niche, city and audience size to find creators near your store or in your category. Open a profile to see past work and rates, then send a brief or invite the creator to a campaign in a few taps.",
      "Payments for every collab are held safely on Ybex and released to the creator only after the brand approves the content — so brands get the video they paid for and creators get paid on time.",
    ],
    links: [["/campaigns", "Live brand campaigns"], ["/ugc-orders", "Live UGC video orders"], ["/blog", "Ybex Journal"]],
  },
  "/ugc": {
    title: "UGC Videos by Verified Creators — Live UGC Orders | Ybex",
    description: "Order original UGC product videos from verified Indian creators. Post a brief, a creator claims it and delivers a mobile-ready review video — paid safely through Ybex.",
    h1: "UGC video orders on Ybex",
    paras: [
      "UGC (user-generated content) videos are short, authentic product videos made by real creators — perfect for Instagram Reels, ads and product pages. On Ybex, brands post a UGC brief with the product, the style they want and the budget.",
      "Verified creators claim the brief, film the video and deliver it inside the app. The brand reviews it, asks for changes if needed and approves — only then is the creator paid from the amount held safely on Ybex.",
      "Browse recent UGC work from Ybex creators below, or post your first brief to get original videos without hiring an agency.",
    ],
    links: [["/ugc-orders", "Open UGC orders"], ["/creators", "Explore creators"], ["/blog", "Ybex Journal"]],
  },
  "/ugc-orders": {
    title: "Live UGC Video Orders for Creators | Ybex",
    description: "Open UGC video briefs from brands on Ybex. Creators claim a brief, deliver an original product video and get paid safely after approval.",
    h1: "Live UGC video orders",
    paras: [
      "Brands on Ybex post paid UGC briefs — short product videos for Reels and ads. Each brief shows the brand, the product, the video length and the budget.",
      "Creators claim an open brief, make the video and deliver it in the app. Payment is held on Ybex and released after the brand approves the video.",
      "New briefs are added every week. Join Ybex as a creator to get notified the moment a new order opens.",
    ],
    links: [["/ugc", "About UGC on Ybex"], ["/creators", "Explore creators"], ["/campaigns", "Live campaigns"]],
  },
};
PUBLIC_PAGE_SEO["/explore"] = PUBLIC_PAGE_SEO["/creators"];
// v529 (Ravi): free tool pages — server text + FAQ for Google (the app shows the working calculator on top)
for (const t of Object.values(FREE_TOOLS) as any[]) {
  PUBLIC_PAGE_SEO[t.path] = { title: t.title, description: t.description, h1: t.h1, paras: [t.intro, ...t.faqs.map((f: any) => `${f.q} ${f.a}`)], links: [["/creators", "Find creators with real audiences"], ["/blog", "Ybex Journal"]] };
}
// v505 (Ravi, Search Console): the app lists are not for Google — noindex, follow (the server text stays, so no soft 404).
const NOINDEX_LISTS = new Set(["/creators", "/explore", "/ugc-orders"]);
/** v529: a free tool page's own schema — WebApplication (free) + its FAQPage. [] for other pages. Pure. */
function toolLd(pathname: string, url: string): any[] {
  const t: any = Object.values(FREE_TOOLS).find((x: any) => x.path === pathname);
  if (!t) return [];
  return [{ "@context": "https://schema.org", "@type": "WebApplication", name: t.h1, url, applicationCategory: "BusinessApplication", operatingSystem: "Any", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "INR" }, description: t.description },
    faqPageLd(t.faqs)].filter(Boolean);
}
export function publicPageMeta(pathname: string, base: string): PageMeta | null {
  const p = PUBLIC_PAGE_SEO[pathname];
  if (!p) return null;
  const canonPath = pathname === "/explore" ? "/creators" : pathname;
  const url = `${base}${canonPath}`;
  const body = `<h1>${esc(p.h1)}</h1>${p.paras.map((x) => `<p>${esc(x)}</p>`).join("")}<p>${p.links.map(([h, t]) => `<a href="${esc(base + h)}">${esc(t)}</a>`).join(" · ")}</p>`;
  return {
    title: p.title, description: p.description, canonical: url, image: `${base}/og-image.jpg`,
    ...(NOINDEX_LISTS.has(pathname) ? { noindex: true, follow: true } : {}),
    jsonLd: [{ "@context": "https://schema.org", "@type": "WebPage", name: p.title, url, description: p.description, isPartOf: { "@type": "WebSite", name: "Ybex", url: base } }, ...toolLd(pathname, url)],
    rootHtml: `<main style="max-width:760px;margin:0 auto;padding:96px 20px 40px;font-family:system-ui,-apple-system,sans-serif;color:#1f1f29;line-height:1.6">${body}</main>`,
  };
}
/** v494: is an offer / challenge running (soon, open, judging or results)? Reads the admin dates; cached 60 s. */
let offerCache: { at: number; on: boolean } | null = null;
export function offerOnAt(now: number, config: any): boolean {
  return phaseAt(now, datesFrom(config)) !== "over";
}
async function offerRunning(getClient: () => any): Promise<boolean> {
  if (offerCache && Date.now() - offerCache.at < 60_000) return offerCache.on;
  let config: any = null;
  try {
    const sb = getClient();
    if (sb) { const { data } = await sb.from("ybex_ephemeral").select("value").eq("key", `challengecfg:${CHALLENGE_ID}`).maybeSingle(); config = data?.value || null; }
  } catch { /* defaults */ }
  const on = offerOnAt(Date.now(), config);
  offerCache = { at: Date.now(), on };
  return on;
}

/** v493: blog search / filter result pages are not indexed (thin duplicates of /blog). Pure. */
export function isBlogSearch(query: any): boolean {
  const q = query || {};
  return ["search", "q", "query"].some((k) => String(q[k] ?? "").trim() !== "");
}

export function setupBlogSeoRoutes(app: express.Application, opts: { getClient: () => any; distPath: string }) {
  let cached: { mtime: number; html: string } | null = null;
  const shell = (): string => {
    const file = path.join(opts.distPath, "index.html");
    const mtime = fs.statSync(file).mtimeMs;
    if (!cached || cached.mtime !== mtime) cached = { mtime, html: fs.readFileSync(file, "utf8") };
    return cached.html;
  };
  const publishedList = async (limit = 1000) => {
    const { data, error } = await opts.getClient()
      .from("blog_posts").select("slug, title, excerpt, updated_at, published_at")
      .eq("status", "published").order("published_at", { ascending: false }).limit(limit);
    if (error) throw error;
    return (data || []) as any[];
  };
  const sendHtml = (res: express.Response, html: string, status = 200) => {
    res.status(status).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }).send(html);
  };

  // v505: every app screen that isn't a public page says noindex in the response header (the SPA serves one index.html)
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api/") && !/\.[a-z0-9]{2,5}$/i.test(req.path) && !isIndexablePath(req.path)) {
      res.setHeader("X-Robots-Tag", "noindex, follow");
    }
    next();
  });

  app.get("/robots.txt", (req, res) => {
    res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(robotsTxt(siteUrlFor(req)));
  });

  app.get("/sitemap.xml", async (req, res) => {
    let posts: any[] = [];
    try { posts = await publishedList(); } catch (e) { console.error("[Sitemap] posts failed — serving pages only:", (e as any)?.message || e); }
    let extra: Array<[string, string, string]> = [];
    try { if (await offerRunning(opts.getClient)) extra = [["/offer", "daily", "0.7"]]; } catch { /* pages only */ }
    res.type("application/xml").set("Cache-Control", "public, max-age=900").send(sitemapXml(siteUrlFor(req), posts, extra));
  });

  app.get("/blog", async (req, res, next) => {
    try {
      let posts: any[] = [];
      try { posts = await publishedList(100); } catch { /* the page still loads — the React app fetches its own list */ }
      const meta = blogIndexMeta(posts, siteUrlFor(req));
      sendHtml(res, injectMeta(shell(), isBlogSearch(req.query) ? { ...meta, noindex: true, follow: true } : meta)); // v493/v505: search pages → 200 + noindex, follow
    } catch (e) { next(e); }
  });

  // v494 (Ravi: "challenge proper band kar do abhi ke liye"): while no offer runs, /offer, /offers and /challenge
  // send everyone (and Google) to Home on the server — no Diwali page, no flash. Opens again by itself when an admin
  // sets new dates for an offer (Admin → Challenge entries → dates).
  app.get(["/offer", "/offers", "/challenge"], async (req, res, next) => {
    try {
      if (await offerRunning(opts.getClient)) return next();
      const qs = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
      res.set("Cache-Control", "no-store");
      return res.redirect(302, `/${qs}`);
    } catch { return next(); }
  });

  // v493: public app pages get their own title / description / canonical and real text in the HTML
  app.get(Object.keys(PUBLIC_PAGE_SEO), (req, res, next) => {
    try {
      const m = publicPageMeta(req.path.replace(/\/+$/, "") || "/", siteUrlFor(req));
      if (!m) return next();
      sendHtml(res, injectMeta(shell(), m));
    } catch (e) { next(e); }
  });

  app.get("/blog/:slug", async (req, res, next) => {
    try {
      const slug = String(req.params.slug || "");
      const base = siteUrlFor(req);
      let post: any = null;
      try {
        const { data, error } = await opts.getClient().from("blog_posts").select("*").eq("slug", slug).eq("status", "published").maybeSingle();
        if (error) throw error;
        post = data;
      } catch (e) {
        // The database is unreachable: do NOT tell Google the article is gone — answer 503 so it comes back later.
        console.error("[Blog SEO] lookup failed:", (e as any)?.message || e);
        return sendHtml(res, injectMeta(shell(), { title: "Ybex Journal", description: "Temporarily unavailable.", canonical: `${base}/blog/${slug}`, noindex: true }), 503);
      }
      if (!post) {
        // v505: an old address Google still knows → its replacement post (permanent)
        const to = BLOG_REDIRECTS[slug.toLowerCase()];
        if (to) { res.set("Cache-Control", "public, max-age=3600"); return res.redirect(301, `/blog/${to}`); }
        return sendHtml(res, injectMeta(shell(), { title: "Article not found — Ybex Journal", description: "This article does not exist or is no longer published.", canonical: `${base}/blog`, noindex: true }), 404);
      }
      sendHtml(res, injectMeta(shell(), postMeta(post, base)));
    } catch (e) { next(e); }
  });
}
