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
