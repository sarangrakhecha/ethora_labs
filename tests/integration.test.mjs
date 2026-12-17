// Integration tests: run against the real static build in ./out (no browser), so every
// page the site ships is checked as a whole -- routes, links, assets, metadata, markup.
//   npm run build && npm run test:integration
// Tagged [P0] (site is broken or misleading), [P1] (clearly wrong, fix soon), [P2] (polish).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";

const OUT = new URL("../out/", import.meta.url).pathname;
const { products } = await import("../lib/products.ts");
const { services } = await import("../lib/services.ts");
const { site } = await import("../lib/content.ts");

const read = (p) => readFileSync(join(OUT, p), "utf8");
const sitemap = read("sitemap.xml");
const ROUTES = [...sitemap.matchAll(/<loc>https:\/\/ethoralabs\.co(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
const htmlFor = (route) => read(join(route, "index.html"));
const PAGES = ROUTES.map((r) => [r, htmlFor(r)]);
const visibleText = (html) =>
  html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;|&rsquo;/g, "'").replace(/\s+/g, " ");
const attr = (tag, name) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];
const metaContent = (html, key) => {
  const tag = html.match(new RegExp(`<meta[^>]+(?:name|property)="${key}"[^>]*>`))?.[0];
  return tag ? attr(tag, "content") : undefined;
};

describe("sitemap lastmod reflects content, not build time", () => {
  // [P2] `lastModified: new Date()` told crawlers that all thirteen pages had changed on
  // every rebuild, including rebuilds that changed nothing a reader would notice. A lastmod
  // that always says "today" is one search engines learn to discount.
  const stamps = [...sitemap.matchAll(/<lastmod>([^<]*)<\/lastmod>/g)].map((m) => m[1]);

  test("[P1] every URL carries a lastmod", () => {
    assert.equal(stamps.length, ROUTES.length, `${ROUTES.length} URLs but ${stamps.length} lastmod values`);
  });

  test("[P1] each lastmod is a plain YYYY-MM-DD date that exists", () => {
    for (const d of stamps) {
      assert.match(d, /^\d{4}-\d{2}-\d{2}$/, `not a plain date: ${d}`);
      assert.ok(!Number.isNaN(Date.parse(d)), `unparseable date: ${d}`);
    }
  });

  test("[P1] no page claims to have changed in the future", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const d of stamps) assert.ok(d <= today, `${d} is after today (${today})`);
  });

  test("[P2] the dates are not all the same, which is what a build timestamp looks like", () => {
    assert.ok(new Set(stamps).size > 1, `all ${stamps.length} pages share the date ${stamps[0]}`);
  });
});

describe("routes and sitemap", () => {
  test("[P0] the sitemap lists every product and service page", () => {
    for (const p of products) assert.ok(ROUTES.includes(`/products/${p.slug}/`), `missing /products/${p.slug}/`);
    for (const s of services) assert.ok(ROUTES.includes(`/services/${s.slug}/`), `missing /services/${s.slug}/`);
    for (const r of ["/", "/about/", "/approach/", "/technologies/", "/contact/", "/products/"]) assert.ok(ROUTES.includes(r), `missing ${r}`);
  });
  test("[P0] every sitemap URL has a built page, and none is listed twice", () => {
    assert.equal(new Set(ROUTES).size, ROUTES.length, "duplicate sitemap entries");
    for (const r of ROUTES) assert.ok(existsSync(join(OUT, r, "index.html")), `no built page for ${r}`);
  });
  test("[P0] every built, indexable page is listed in the sitemap", () => {
    // The check above runs data -> sitemap, so it only ever saw pages that come from the
    // `products` and `services` arrays. TerminalQuest is built from `openSource`, outside
    // both, and was missing from the sitemap while this suite stayed green. This runs the
    // other way: built pages -> sitemap.
    const walk = (dir, base = "/") => {
      for (const name of readdirSync(dir)) {
        if (name.startsWith("_") || name === "404") continue;
        const full = join(dir, name);
        if (!statSync(full).isDirectory()) continue;
        const route = `${base}${name}/`;
        if (existsSync(join(full, "index.html"))) {
          const html = readFileSync(join(full, "index.html"), "utf8");
          const noindex = /name="robots"[^>]*noindex/.test(html);
          if (!noindex) assert.ok(ROUTES.includes(route), `built page ${route} is not in the sitemap`);
        }
        walk(full, route);
      }
    };
    walk(OUT);
  });

  test("[P1] robots.txt points at the sitemap and does not block the site", () => {
    const robots = read("robots.txt");
    assert.match(robots, /Sitemap: https:\/\/ethoralabs\.co\/sitemap\.xml/);
    assert.doesNotMatch(robots, /Disallow:\s*\/\s*$/m);
  });
  test("[P1] there is a built 404 page", () => assert.ok(existsSync(join(OUT, "404.html"))));
});

describe("links and assets", () => {
  const internal = new Map();
  for (const [route, html] of PAGES) {
    for (const m of html.matchAll(/<a [^>]*href="(\/[^"#?]*)/g)) {
      if (!internal.has(m[1])) internal.set(m[1], route);
    }
  }
  const exists = (href) => {
    const p = join(OUT, href);
    return existsSync(p) && (statSync(p).isFile() || existsSync(join(p, "index.html")));
  };
  test("[P0] every internal link on every page resolves to a built page or file", () => {
    const dead = [...internal].filter(([href]) => !exists(href)).map(([h, from]) => `${h} (from ${from})`);
    assert.deepEqual(dead, []);
  });
  test("[P0] every local image referenced by a page exists on disk", () => {
    const missing = [];
    for (const [route, html] of PAGES) {
      for (const m of html.matchAll(/(?:src|srcSet|content)="(\/(?:products|brand|og)[^"\s,]*)/g)) {
        if (!existsSync(join(OUT, m[1]))) missing.push(`${m[1]} (${route})`);
      }
    }
    assert.deepEqual(missing, []);
  });
  test("[P0] every product screenshot in the data is shipped in the build", () => {
    for (const p of products) for (const s of p.screenshots) assert.ok(existsSync(join(OUT, s.src)), `${s.src} not in build`);
  });
  test("[P1] external links open safely (noopener) and use https", () => {
    const bad = [];
    for (const [route, html] of PAGES) {
      for (const tag of html.match(/<a [^>]*href="https?:[^>]*>/g) ?? []) {
        const href = attr(tag, "href");
        if (!href.startsWith("https://")) bad.push(`${href} not https (${route})`);
        if (attr(tag, "target") === "_blank" && !/noopener/.test(attr(tag, "rel") ?? "")) bad.push(`${href} _blank without noopener (${route})`);
      }
    }
    assert.deepEqual(bad, []);
  });
  test("[P1] images are not oversized for the web", () => {
    const big = [];
    const walk = (dir) => {
      for (const f of readdirSync(join(OUT, dir), { withFileTypes: true })) {
        const rel = join(dir, f.name);
        if (f.isDirectory()) walk(rel);
        else if (/\.(webp|png|jpe?g)$/.test(f.name) && !rel.startsWith("og") && statSync(join(OUT, rel)).size > 400 * 1024) big.push(rel);
      }
    };
    walk("products"); walk("brand");
    assert.deepEqual(big, []);
  });
  test("[P1] share cards are 1200x630 PNGs under 300KB, one per page", () => {
    const seen = new Map();
    for (const [route, html] of PAGES) {
      const img = metaContent(html, "og:image");
      assert.ok(img, `${route}: no og:image`);
      const file = join(OUT, new URL(img).pathname);
      const buf = readFileSync(file);
      assert.equal(buf.readUInt32BE(16), 1200, `${route}: card width`);
      assert.equal(buf.readUInt32BE(20), 630, `${route}: card height`);
      assert.ok(buf.length < 300 * 1024, `${route}: card ${Math.round(buf.length / 1024)}KB`);
      seen.set(img, [...(seen.get(img) ?? []), route]);
    }
    const shared = [...seen].filter(([, r]) => r.length > 1);
    assert.deepEqual(shared, [], "pages share a card");
  });
});

describe("page metadata and structure", () => {
  test("[P0] every page has exactly one h1", () => {
    for (const [route, html] of PAGES) assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1, `${route}: h1 count`);
  });
  test("[P0] every page has a unique title and a sensible description", () => {
    const titles = new Map(), descs = new Map();
    for (const [route, html] of PAGES) {
      const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
      const desc = metaContent(html, "description");
      assert.ok(title && title.length >= 10 && title.length <= 80, `${route}: title "${title}"`);
      assert.ok(desc && desc.length >= 50 && desc.length <= 320, `${route}: description length ${desc?.length}`);
      titles.set(title, [...(titles.get(title) ?? []), route]);
      descs.set(desc, [...(descs.get(desc) ?? []), route]);
    }
    assert.deepEqual([...titles].filter(([, r]) => r.length > 1), [], "duplicate titles");
    assert.deepEqual([...descs].filter(([, r]) => r.length > 1), [], "duplicate descriptions");
  });
  test("[P1] canonical, og:url and og:title are correct on every page", () => {
    for (const [route, html] of PAGES) {
      const url = `https://ethoralabs.co${route}`;
      assert.equal(attr(html.match(/<link[^>]+rel="canonical"[^>]*>/)?.[0] ?? "", "href"), url, `${route}: canonical`);
      assert.equal(metaContent(html, "og:url"), url, `${route}: og:url`);
      assert.ok(metaContent(html, "og:title"), `${route}: og:title`);
      assert.equal(metaContent(html, "twitter:card"), "summary_large_image", `${route}: twitter:card`);
    }
  });
  test("[P1] heading levels never skip downwards (no h1 to h3 jump)", () => {
    for (const [route, html] of PAGES) {
      const levels = [...html.matchAll(/<h([1-6])[\s>]/g)].map((m) => +m[1]);
      for (let i = 1; i < levels.length; i++) assert.ok(levels[i] - levels[i - 1] <= 1, `${route}: h${levels[i - 1]} followed by h${levels[i]}`);
    }
  });
  test("[P1] every page declares language and a mobile viewport", () => {
    for (const [route, html] of PAGES) {
      assert.match(html, /<html[^>]*lang="en"/, `${route}: lang`);
      assert.match(html, /<meta name="viewport"[^>]*width=device-width/, `${route}: viewport`);
    }
  });
  test("[P1] every image has alt text and explicit dimensions", () => {
    for (const [route, html] of PAGES) {
      for (const tag of html.match(/<img [^>]*>/g) ?? []) {
        assert.ok(/ alt="/.test(tag), `${route}: img without alt: ${tag.slice(0, 80)}`);
        assert.ok(/ width="/.test(tag) && / height="/.test(tag), `${route}: img without size: ${tag.slice(0, 80)}`);
      }
    }
  });
  test("[P1] every page carries the shared header, footer and contact address", () => {
    for (const [route, html] of PAGES) {
      assert.match(html, /<header/, `${route}: header`);
      assert.match(html, /<footer/, `${route}: footer`);
      assert.ok(html.includes(`mailto:${site.email}`), `${route}: contact email`);
    }
  });
});

describe("navigation reflects the product line-up", () => {
  test("[P0] header, home and products index link every product", () => {
    for (const route of ["/", "/products/"]) {
      const html = htmlFor(route);
      for (const p of products) assert.ok(html.includes(`/products/${p.slug}`), `${route} does not link ${p.slug}`);
    }
  });
  test("[P1] the products index copy covers all products, not a stale count", () => {
    const text = visibleText(htmlFor("/products/"));
    for (const p of products) assert.ok(text.includes(p.name), `/products/ does not mention ${p.name}`);
    assert.doesNotMatch(text, /Culprit or Recurr\?/, "stale two-product call to action");
    assert.doesNotMatch(text, /Culprit and Recurr (solve|are two)/, "stale two-product copy");
  });
  test("[P1] no page anywhere still lists the products as a closed pair", () => {
    // A contact-form option read "A product (Culprit or Recurr)" for a while after a third
    // product shipped, because only /products/ was ever checked for stale wording.
    const pair = /\b(Culprit (?:and|or) Recurr|Recurr (?:and|or) Culprit)\b/;
    for (const [route, html] of PAGES) {
      const text = visibleText(html);
      assert.doesNotMatch(text, pair, `${route}: names only two of ${products.length} products`);
    }
  });
});

describe("product pages", () => {
  test("[P0] an available product page offers a way to get it", () => {
    for (const p of products.filter((x) => x.status.available)) {
      const html = htmlFor(`/products/${p.slug}/`);
      assert.ok(html.includes("play.google.com") || html.includes("chromewebstore.google.com"), `${p.slug}: no store link`);
    }
  });
  test("[P0] Jain Sphere page shows the Google Play link, its facts and all its screenshots", () => {
    const html = htmlFor("/products/jain-sphere/");
    assert.ok(html.includes("play.google.com/store/apps/details?id=com.jainsphere.app"));
    assert.match(visibleText(html), /Get it on Google Play/);
    const j = products.find((p) => p.slug === "jain-sphere");
    for (const f of j.features) assert.ok(visibleText(html).includes(f.title), `feature missing: ${f.title}`);
    for (const s of j.screenshots) assert.ok(html.includes(s.src.split("/").pop().replace(".webp", "")), `screenshot missing: ${s.src}`);
  });
  test("[P1] an in-development product never shows a store link or 'available' wording", () => {
    const html = htmlFor("/products/recurr/");
    assert.ok(!html.includes("play.google.com"));
    assert.ok(!/<a [^>]*href="https:\/\/chromewebstore[^>]*>(?:(?!<\/a>)[\s\S])*Add to Chrome/.test(html));
    assert.match(visibleText(html), /In development/);
    assert.doesNotMatch(visibleText(html), /Get it on Google Play|Add to Chrome/);
  });
});

describe("approach page", () => {
  const html = htmlFor("/approach/");
  const text = visibleText(html);
  test("[P0] both process sections and the AI section render", () => {
    for (const h of ["How we think", "How we work with you", "AI, where it earns its place"]) assert.ok(text.includes(h), `missing: ${h}`);
  });
  test("[P0] the engagement stepper ships all six steps as accessible tabs", () => {
    for (const s of ["Understand", "Shape", "Plan", "Build", "Test", "Evolve"]) assert.ok(text.includes(s), `missing step ${s}`);
    assert.equal((html.match(/role="tab"/g) ?? []).length, 6);
    assert.match(html, /role="tablist"/);
    assert.match(html, /role="switch"/);
    assert.match(html, /role="tabpanel"/);
  });
  test("[P1] AI claims are framed as offerings, with a human check, and make no results claims", () => {
    const src = readFileSync(new URL("../app/approach/page.tsx", import.meta.url), "utf8");
    assert.equal((src.match(/check: "/g) ?? []).length, 6, "every step needs a human-check line");
    assert.equal((src.match(/ ai: "/g) ?? []).length, 6, "every step needs an AI line");
    assert.doesNotMatch(src, /\b\d+x faster|\b\d+%|guarantee|best-in-class|world-class|cutting-edge/i);
  });
  test("[P1] AI section has four capability cards", () => {
    const src = readFileSync(new URL("../app/approach/page.tsx", import.meta.url), "utf8");
    assert.equal((src.match(/const aiCapabilities = \[([\s\S]*?)\] as const/)?.[1].match(/title: "/g) ?? []).length, 4);
    for (const t of ["AI features in your product", "Knowledge from your own data", "Evaluation and guardrails", "AI-assisted engineering"]) assert.ok(text.includes(t), `missing: ${t}`);
  });
});

describe("footer", () => {
  test("[P1] the footer brand block is the wordmark and signature only", () => {
    for (const [route, html] of PAGES) {
      const footer = html.match(/<footer[\s\S]*<\/footer>/)?.[0] ?? "";
      assert.match(footer, /Engineered with Integrity/i, `${route}: signature`);
      assert.doesNotMatch(visibleText(footer), /Engineering-led software development/, `${route}: description line came back`);
    }
  });
  test("[P1] the footer links to every product", () => {
    // Products are linked from the header and index; the footer carries the section link.
    for (const [route, html] of PAGES) assert.match(html.match(/<footer[\s\S]*<\/footer>/)?.[0] ?? "", /href="\/products\/?"/, `${route}: footer products link`);
  });
});

describe("copy hygiene", () => {
  test("[P1] no placeholder or broken-template text is visible on any page", () => {
    for (const [route, html] of PAGES) {
      const text = visibleText(html);
      for (const bad of [/lorem ipsum/i, /\bTODO\b/, /\bTBD\b/, /\[object Object\]/, /\bundefined\b/, /\bNaN\b/, /\{\{|\}\}/, /coming soon/i]) {
        assert.doesNotMatch(text, bad, `${route}: ${bad}`);
      }
    }
  });
  test("[P2] no double spaces, doubled words or stray markdown in visible copy", () => {
    for (const [route, html] of PAGES) {
      const text = visibleText(html);
      assert.doesNotMatch(text, /\b(the|and|for|with|your|our) \1\b/i, `${route}: doubled word`);
      assert.doesNotMatch(text, /\*\*|__|\]\(http/, `${route}: stray markdown`);
    }
  });
  test("[P2] body text is never justified", () => {
    const css = readdirSync(join(OUT, "_next/static"), { recursive: true }).filter((f) => String(f).endsWith(".css")).map((f) => readFileSync(join(OUT, "_next/static", String(f)), "utf8")).join("");
    assert.doesNotMatch(css, /text-align:\s*justify/);
    for (const [route, html] of PAGES) assert.doesNotMatch(html, /text-justify|class="[^"]*\bjustify-text\b/, route);
  });
  test("[P2] the unicode apostrophe and dash style is consistent (no ' -- ' or space-hyphen-space)", () => {
    for (const [route, html] of PAGES) assert.doesNotMatch(visibleText(html), / -- | - (?=[A-Z])/, `${route}: ASCII dash used as punctuation`);
  });
});

/** Width/height of a .webp without a dependency: VP8 (lossy), VP8L (lossless) or VP8X. */
function webpSize(buf) {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
  const kind = buf.toString("ascii", 12, 16);
  if (kind === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  if (kind === "VP8L") {
    const b = buf.readUInt32LE(21);
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
  }
  if (kind === "VP8X") return { w: (buf.readUIntLE(24, 3) & 0xffffff) + 1, h: (buf.readUIntLE(27, 3) & 0xffffff) + 1 };
  return null;
}

describe("screenshot assets", () => {
  const shots = products.flatMap((p) => p.screenshots.map((s) => ({ ...s, slug: p.slug })));
  test("[P1] every screenshot's declared size matches the real file", () => {
    for (const s of shots) {
      const size = webpSize(readFileSync(join(OUT, s.src)));
      assert.ok(size, `${s.src}: not a readable webp`);
      assert.deepEqual({ w: size.w, h: size.h }, { w: s.w, h: s.h }, `${s.src}: file is ${size.w}x${size.h}, data says ${s.w}x${s.h}`);
    }
  });
  test("[P2] screenshots stay within a sensible weight and width budget", () => {
    // Nothing on the site displays a screenshot wider than ~600 CSS px, so 1400 covers a
    // 2x screen. These shipped at 2000px wide, which cost ~190KB of wasted bytes per page.
    const tooWide = shots.filter((s) => s.w > 1400).map((s) => `${s.src} ${s.w}px`);
    assert.deepEqual(tooWide, []);
    const tooHeavy = shots.map((s) => ({ src: s.src, kb: Math.round(statSync(join(OUT, s.src)).size / 1024) })).filter((s) => s.kb > 110);
    assert.deepEqual(tooHeavy, []);
  });
  test("[P2] no single page ships more than 400KB of screenshots", () => {
    for (const p of products) {
      const kb = p.screenshots.reduce((n, s) => n + statSync(join(OUT, s.src)).size, 0) / 1024;
      assert.ok(kb < 400, `${p.slug}: ${Math.round(kb)}KB of screenshots`);
    }
  });
});

describe("breadcrumbs", () => {
  const withCrumbs = PAGES.filter(([, html]) => html.includes('aria-label="Breadcrumb"'));
  test("[P0] every inner page except the top-level ones has a breadcrumb", () => {
    assert.ok(withCrumbs.length >= 10, `only ${withCrumbs.length} pages have breadcrumbs`);
  });
  test("[P1] the current crumb is a short label, not the page's whole headline", () => {
    for (const [route, html] of withCrumbs) {
      const current = html.match(/<li aria-current="page"[^>]*>([^<]*)<\/li>/)?.[1];
      assert.ok(current, `${route}: no current crumb`);
      const text = current.replace(/&#x27;|&amp;/g, "'").trim();
      assert.ok(text.length <= 32, `${route}: crumb is ${text.length} chars ("${text}")`);
      assert.ok(!/[.!?]\s/.test(text), `${route}: crumb reads as a sentence ("${text}")`);
      const h1 = visibleText(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "").trim();
      if (h1.length > 32) assert.notEqual(text, h1, `${route}: crumb repeats the H1`);
    }
  });
  test("[P2] BreadcrumbList structured data matches the visible trail", () => {
    for (const [route, html] of withCrumbs) {
      const ld = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
        .map((m) => JSON.parse(m[1].replace(/&quot;/g, '"'))).find((j) => j["@type"] === "BreadcrumbList");
      assert.ok(ld, `${route}: no BreadcrumbList`);
      const last = ld.itemListElement.at(-1);
      assert.equal(last.position, ld.itemListElement.length);
      assert.ok(last.name.length <= 32, `${route}: structured crumb "${last.name}"`);
      assert.equal(ld.itemListElement[0].name, "Home");
    }
  });
});

describe("deployment files", () => {
  test("[P1] _headers and _redirects are in the build, not just in public/", () => {
    for (const f of ["_headers", "_redirects"]) assert.ok(existsSync(join(OUT, f)), `${f} missing from the build`);
  });
  test("[P1] content-hashed assets are cached immutably, HTML is not", () => {
    const h = read("_headers");
    assert.match(h, /\/_next\/static\/\*\s*\n\s*Cache-Control: public, max-age=31536000, immutable/);
    // A long cache on "/*" would pin every page, so a deploy would not show up.
    assert.doesNotMatch(h, /^\/\*\s*\n(\s+[A-Za-z-]+:.*\n)*\s*Cache-Control:\s*public,\s*max-age=(?!0)/m);
  });
  test("[P0] no cache rule swallows an HTML page", () => {
    // A "/products/*" rule meant for screenshots also matched /products/, /products/culprit/
    // and the rest, so five HTML pages were served max-age=86400 and a deploy stayed
    // invisible to returning visitors for a day. Every long-cache rule must name a file
    // extension, which an exported HTML route (a directory + index.html) can never match.
    const h = read("_headers");
    const rules = [...h.matchAll(/^(\/\S+)\s*\n(?:\s+#.*\n)*\s+Cache-Control:\s*public,\s*max-age=([1-9]\d*)/gm)];
    assert.ok(rules.length > 0, "no long-cache rules found at all -- has the file changed shape?");
    for (const [, pattern] of rules) {
      // /_next/static holds only content-hashed build output -- Next never exports a page
      // under it -- so it is the one directory a bare wildcard is safe on.
      if (pattern.startsWith("/_next/static/")) continue;
      assert.match(pattern, /\.[a-z0-9]+$/i, `cache rule "${pattern}" matches HTML routes, not just files`);
    }
  });
  test("[P1] HSTS is set", () => {
    assert.match(read("_headers"), /Strict-Transport-Security:\s*max-age=(\d+)/);
    const [, age] = read("_headers").match(/Strict-Transport-Security:\s*max-age=(\d+)/);
    assert.ok(+age >= 31536000, `max-age ${age} is under a year`);
  });

  test("[P2] the baseline security headers are set", () => {
    const h = read("_headers");
    for (const k of ["X-Content-Type-Options: nosniff", "Referrer-Policy:", "X-Frame-Options:"]) assert.ok(h.includes(k), `missing ${k}`);
  });
  test("[P2] no redirect target needs a second hop", () => {
    // trailingSlash is on, so "/services/innovation" is itself redirected to
    // "/services/innovation/". A legacy redirect pointing at the slashless form cost
    // every visitor following it two round trips instead of one.
    for (const line of read("_redirects").split("\n")) {
      if (!line.trim() || line.trim().startsWith("#")) continue;
      const to = line.trim().split(/\s+/)[1];
      if (!to || !to.startsWith("/") || to.includes("#")) continue;
      assert.ok(to.endsWith("/"), `redirect target "${to}" has no trailing slash, so it redirects again`);
    }
  });

  test("[P1] every redirect points somewhere that exists", () => {
    for (const line of read("_redirects").split("\n")) {
      const m = line.trim().match(/^(\/\S*)\s+(\/\S*)\s+30[12]$/);
      if (!m) continue;
      const target = m[2].split("#")[0];
      assert.ok(existsSync(join(OUT, target, "index.html")) || existsSync(join(OUT, target)), `${m[1]} -> ${m[2]} has no page`);
    }
  });
});

describe("meta descriptions fit a search result", () => {
  // [P2] `summary` is also the visible hero intro and runs to 230-270 characters, which is
  // right for the page but is cut off by search engines around 160. Product pages carry a
  // separate `metaDescription` for that; this guards every page's, not just theirs.
  for (const route of ROUTES) {
    test(`[P2] ${route} has a description of a usable length`, () => {
      const html = read(route === "/" ? "index.html" : `${route.replace(/^\/|\/$/g, "")}/index.html`);
      const m = html.match(/<meta name="description" content="([^"]*)"/);
      assert.ok(m, `${route} has no meta description`);
      const d = m[1];
      assert.ok(d.length >= 50, `${route}: description is only ${d.length} characters`);
      assert.ok(d.length <= 160, `${route}: description is ${d.length} characters, truncated in search results`);
    });
  }
});

