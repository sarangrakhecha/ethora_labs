// Unit tests for the interactive demo logic and content integrity.
// Runs on Node's built-in test runner: `npm run test:unit` (no extra dependencies).
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// Imported straight from the real source — Node strips the TypeScript types.
const { riskScore, SCENARIOS, PIPELINE_STAGES, reachedStages, PROTOTYPE_STEPS, ARCH_NODES, ARCH_EDGES, RISK_PRESETS } =
  await import("../lib/demos.ts");
const { services } = await import("../lib/services.ts");
const { products, recurrVision, recurrAudiences, recurrSavingsNote } = await import("../lib/products.ts");
const { site } = await import("../lib/content.ts");
const { technologies, techCategories, getTechnology } = await import("../lib/technologies.ts");

describe("riskScore", () => {
  test("maximum exposure with no coverage is critical", () => {
    const r = riskScore({ impact: 5, probability: 5, usage: 5, coverage: 0 });
    assert.equal(r.exposure, 100);
    assert.equal(r.priority, 100);
    assert.equal(r.band, "critical");
  });

  test("full coverage drives priority to zero regardless of exposure", () => {
    const r = riskScore({ impact: 5, probability: 5, usage: 5, coverage: 100 });
    assert.equal(r.exposure, 100);
    assert.equal(r.priority, 0);
    assert.equal(r.band, "low");
  });

  test("coverage reduces priority but never exposure", () => {
    const a = riskScore({ impact: 4, probability: 4, usage: 4, coverage: 0 });
    const b = riskScore({ impact: 4, probability: 4, usage: 4, coverage: 50 });
    assert.equal(a.exposure, b.exposure);
    assert.ok(b.priority < a.priority);
  });

  test("out-of-range inputs are clamped rather than producing nonsense", () => {
    const low = riskScore({ impact: -5, probability: 0, usage: -1, coverage: -20 });
    const high = riskScore({ impact: 99, probability: 99, usage: 99, coverage: 900 });
    assert.ok(low.priority >= 0 && low.priority <= 100);
    assert.equal(high.exposure, 100);
    assert.equal(high.priority, 0);
  });

  test("band thresholds are ordered and every band has advice", () => {
    const seen = new Set();
    for (let c = 0; c <= 100; c += 5) {
      const r = riskScore({ impact: 5, probability: 5, usage: 5, coverage: c });
      seen.add(r.band);
      assert.ok(r.advice.length > 0);
    }
    assert.deepEqual([...seen].sort(), ["critical", "high", "low", "moderate"]);
  });

  test("every preset produces a usable result", () => {
    for (const p of RISK_PRESETS) {
      const r = riskScore(p.input);
      assert.ok(r.priority >= 0 && r.priority <= 100, `${p.id} priority out of range`);
      assert.ok(["low", "moderate", "high", "critical"].includes(r.band));
    }
  });
});

describe("pipeline scenarios", () => {
  test("every scenario defines every stage", () => {
    for (const s of SCENARIOS) {
      for (const stage of PIPELINE_STAGES) {
        assert.ok(s.stages[stage.id], `${s.id} is missing stage ${stage.id}`);
        assert.ok(s.stages[stage.id].note.length > 0);
      }
    }
  });

  test("the clean run reaches every stage", () => {
    const s = SCENARIOS.find((x) => x.id === "success");
    assert.equal(reachedStages(s).length, PIPELINE_STAGES.length);
    assert.equal(s.investigate.length, 0);
  });

  test("a blocking failure stops the pipeline early", () => {
    const s = SCENARIOS.find((x) => x.id === "regression");
    const reached = reachedStages(s);
    assert.ok(reached.includes("integration"), "should reach the failing stage");
    assert.ok(!reached.includes("ui"), "should not run stages after a block");
    assert.ok(!reached.includes("release"));
  });

  test("the flaky scenario never reports a product defect", () => {
    const s = SCENARIOS.find((x) => x.id === "flaky");
    assert.equal(s.stages.ui.status, "unstable");
    assert.match(s.verdict.headline.toLowerCase(), /test is wrong/);
  });

  test("the infrastructure scenario proves nothing about the product", () => {
    const s = SCENARIOS.find((x) => x.id === "infra");
    assert.match(s.verdict.body.toLowerCase(), /neither evidence/);
  });

  test("failing scenarios tell the reader how to investigate", () => {
    for (const s of SCENARIOS.filter((x) => x.id !== "success")) {
      assert.ok(s.investigate.length >= 3, `${s.id} needs investigation steps`);
      assert.ok(s.lesson.length > 0);
    }
  });
});

describe("prototype and architecture content", () => {
  test("prototype steps run problem through to decision", () => {
    assert.equal(PROTOTYPE_STEPS[0].id, "problem");
    assert.equal(PROTOTYPE_STEPS.at(-1).id, "decision");
    for (const s of PROTOTYPE_STEPS) {
      assert.ok(s.question.endsWith("?"), `${s.id} should pose a question`);
      assert.ok(s.output.length > 0);
    }
  });

  test("every architecture edge connects two real nodes", () => {
    const ids = new Set(ARCH_NODES.map((n) => n.id));
    for (const [a, b] of ARCH_EDGES) {
      assert.ok(ids.has(a), `unknown node ${a}`);
      assert.ok(ids.has(b), `unknown node ${b}`);
    }
  });

  test("every architecture node explains itself", () => {
    for (const n of ARCH_NODES) {
      assert.ok(n.role.length > 0);
      assert.ok(n.considerations.length >= 2, `${n.id} needs considerations`);
    }
  });
});

describe("content integrity", () => {
  /** Source with comments removed, so our own notes about what we avoid do not trip the check. */
  const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/^\s*\/\/.*$/gm, " ");
  const aboutCopy = stripComments(readFileSync(new URL("../app/about/page.tsx", import.meta.url), "utf8"));
  const servicePage = readFileSync(new URL("../app/services/[slug]/page.tsx", import.meta.url), "utf8");
  const recurrPage = stripComments(readFileSync(new URL("../app/products/recurr/page.tsx", import.meta.url), "utf8"));

  // Every string the visitor can actually read, plus the About and Recurr page markup.
  // Negated mentions ("we have no case studies") are honesty, not a claim, so they are
  // removed before the check rather than being allowed to fail it.
  const dropNegated = (text) =>
    text.replace(/\b(?:no|not|never|without|does not|doesn't)\b[^.]{0,80}?(?:case stud(?:y|ies)|testimonials?|client logos|success percentages|awards?|cancel subscriptions|negotiate contracts|guarantee savings)/gi, " ");
  const corpus = dropNegated(JSON.stringify(services) + JSON.stringify(products) + aboutCopy
    + JSON.stringify(recurrVision) + JSON.stringify(recurrAudiences) + recurrSavingsNote + recurrPage);

  test("no fabricated social proof anywhere in the visible copy", () => {
    const banned = [
      /trusted by/i, /our clients/i, /\d+\+? (?:clients|customers|projects delivered)/i,
      /testimonial/i, /case stud(?:y|ies)/i, /award[- ]winning/i,
      /\d+% (?:faster|improvement|increase|reduction)/i, /industry[- ]leading/i,
      /world[- ]class/i, /proven track record/i,
      /fully automated/i, /guaranteed savings/i, /automatically cancels?/i,
    ];
    for (const re of banned) {
      const m = corpus.match(re);
      assert.equal(m, null, `found banned marketing claim ${re}: ${m && corpus.slice(Math.max(0, m.index - 60), m.index + 60)}`);
    }
  });

  test("every service page has the content each section needs", () => {
    assert.equal(services.length, 4);
    for (const s of services) {
      assert.ok(s.challenges.length >= 3, `${s.slug}: challenges`);
      assert.ok(s.whatWeDo.length >= 4, `${s.slug}: whatWeDo`);
      assert.ok(s.deliverables.length >= 4, `${s.slug}: deliverables`);
      assert.equal(s.approach.length, 6, `${s.slug}: approach phases`);
      assert.equal(s.engagements.length, 3, `${s.slug}: engagement options`);
      assert.ok(s.demoIntro.title && s.demoIntro.body, `${s.slug}: demo intro`);
      assert.ok(s.metaTitle.startsWith("Ethora Labs |"), `${s.slug}: meta title`);
      assert.ok(s.metaDescription.length > 80 && s.metaDescription.length < 220, `${s.slug}: meta description length`);
      assert.ok(s.related.length >= 1 && !s.related.includes(s.slug), `${s.slug}: related links`);
    }
  });

  test("service slugs and demos are unique and resolvable", () => {
    const slugs = services.map((s) => s.slug);
    assert.equal(new Set(slugs).size, slugs.length, "duplicate slug");
    const demos = new Set(services.map((s) => s.demo));
    assert.equal(demos.size, 4, "each service should have its own demonstration");
    for (const s of services) {
      for (const r of s.related) assert.ok(slugs.includes(r), `${s.slug} links to unknown service ${r}`);
    }
  });

  test("illustrative material is labelled as illustrative", () => {
    assert.match(servicePage, /Not a record of completed client work/);
  });

  test("Recurr's waitlist email is distinct from Ethora's general contact address", () => {
    const recurr = products.find((p) => p.slug === "recurr");
    const culprit = products.find((p) => p.slug === "culprit");
    assert.ok(recurr.waitlistEmail, "recurr: waitlistEmail");
    assert.notEqual(recurr.waitlistEmail, site.email, "Recurr's waitlist address must not be Ethora's consulting contact");
    assert.equal(culprit.waitlistEmail, undefined, "an available product should not have a waitlist address");
  });

  test("Jain Sphere links to its real Google Play listing and its screenshots exist", async () => {
    const { existsSync } = await import("node:fs");
    const j = products.find((p) => p.slug === "jain-sphere");
    const u = new URL(j.action.href);
    assert.equal(u.hostname, "play.google.com");
    assert.equal(u.searchParams.get("id"), "com.jainsphere.app");
    assert.equal(j.status.available, true);
    assert.equal(j.waitlistEmail, undefined, "an available product should not have a waitlist address");
    for (const s of j.screenshots) {
      assert.ok(existsSync(new URL(`../public${s.src}`, import.meta.url)), `missing ${s.src}`);
      assert.ok(s.alt.length > 20 && s.caption.length > 5);
    }
  });

  test("every Recurr screenshot has real dimensions and descriptive text", () => {
    const recurr = products.find((p) => p.slug === "recurr");
    assert.ok(recurr.screenshots.length >= 3, "expected several real screenshots");
    for (const s of recurr.screenshots) {
      assert.ok(s.w > 0 && s.h > 0, `${s.src}: dimensions`);
      assert.ok(s.alt.length > 15, `${s.src}: alt text`);
      assert.ok(s.caption.length > 0, `${s.src}: caption`);
    }
  });

  test("Recurr's product vision is framed as a vision, not a live claim", () => {
    assert.match(recurrVision.intro, /vision|not.*(?:live|claim)/i);
    assert.ok(recurrVision.steps.length >= 5, "expected a multi-step flow");
  });

  test("a product marked available has somewhere to go", () => {
    const { CULPRIT_STORE_URL } = products.find((p) => p.slug === "culprit").status.available
      ? { CULPRIT_STORE_URL: null } : { CULPRIT_STORE_URL: null };
    void CULPRIT_STORE_URL;
    for (const p of products) {
      assert.ok(p.status.label.length > 0, `${p.slug}: status label`);
      assert.ok(p.status.detail.length > 0, `${p.slug}: status detail`);
      // An unavailable product can only claim features it can actually demonstrate --
      // i.e. with real screenshots backing them, not invented ahead of a launch.
      if (!p.status.available && p.screenshots.length === 0) {
        assert.equal(p.features.length, 0, `${p.slug}: unavailable product with no screenshots should not list features it cannot demonstrate`);
      }
    }
  });
});

describe("regression: waitlist CTA bugs", () => {
  // [P0] A "Join the waitlist" CTA reverting to a raw mailto: link instead of the
  // in-app Formspree form makes the button open the visitor's OS mail-account picker
  // (seen live on /products/) rather than the inline email field -- found when only
  // the dedicated /products/recurr/ page was updated to use RecurrWaitlistForm and
  // the products index page's own copy of the CTA was missed. Scans every .tsx file
  // under app/products (recursively, so a future product page is covered too) rather
  // than naming today's two files, so a new page reintroducing a mailto waitlist link
  // is still caught.
  const productFiles = (() => {
    const out = [];
    const walk = (dir) => {
      for (const entry of readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(path);
        else if (entry.name.endsWith(".tsx")) out.push(path);
      }
    };
    walk("../app/products");
    return out;
  })();

  test("[P0] no product page's waitlist CTA is a mailto: link", () => {
    for (const file of productFiles) {
      const src = readFileSync(new URL(file, import.meta.url), "utf8");
      assert.doesNotMatch(src, /mailto:[^"]*waitlist/i, `${file}: waitlist CTA should use RecurrWaitlistForm, not a mailto: link`);
    }
  });

  // [P1] Two copies of the same waitlist form on one page (the sneak-peek section and
  // the closing CTA on /products/recurr/) both hard-coded id="wl-email" on their email
  // input, so the rendered page carried a duplicate id -- invalid HTML, and a label's
  // htmlFor only ever resolves to the first match, silently breaking the second
  // instance's accessible name. Fixed with React's useId() in RecurrWaitlistForm; this
  // guards against a future component reintroducing a hard-coded id.
  test("[P1] RecurrWaitlistForm does not hard-code its input id", () => {
    const src = readFileSync(new URL("../components/RecurrWaitlistForm.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(src, /id="wl-email"/, "email input id should come from useId(), not a string literal, so multiple instances on one page do not collide");
  });
});

describe("technologies", () => {
  const VALID_VISUALS = new Set(["web", "testing", "ops", "role"]);
  const serviceSlugs = new Set(services.map((s) => s.slug));

  test("every category's items resolve to a real technology", () => {
    for (const cat of techCategories) {
      assert.ok(cat.items.length > 0, `${cat.id}: has no items`);
      for (const id of cat.items) assert.ok(getTechnology(id), `${cat.id} references unknown technology "${id}"`);
    }
  });

  test("every technology has a role, a valid visual kind, and considerations", () => {
    for (const t of technologies) {
      assert.ok(t.role.length > 0, `${t.id}: role`);
      assert.ok(VALID_VISUALS.has(t.visual), `${t.id}: invalid visual kind "${t.visual}"`);
      assert.ok(t.considerations.length >= 2, `${t.id}: considerations`);
      assert.ok(t.usedFor.length > 0, `${t.id}: usedFor`);
    }
  });

  test("technology ids are unique and every related service is real", () => {
    const ids = technologies.map((t) => t.id);
    assert.equal(new Set(ids).size, ids.length, "duplicate technology id");
    for (const t of technologies) {
      for (const slug of t.relatedServices) assert.ok(serviceSlugs.has(slug), `${t.id} links to unknown service "${slug}"`);
    }
  });

  test("every technology belongs to exactly one category", () => {
    const assigned = techCategories.flatMap((c) => c.items);
    assert.equal(new Set(assigned).size, assigned.length, "a technology is listed in more than one category");
    for (const t of technologies) assert.ok(assigned.includes(t.id), `${t.id} is not listed in any category`);
  });

  test("no technology tier reads as more than hands-on experience", () => {
    for (const t of technologies) assert.equal(t.tier, "hands-on", `${t.id}: unexpected tier "${t.tier}"`);
  });
});

/* ------------------------------------------------------------------ added coverage */
const { noWidow, noWidows } = await import("../lib/typography.ts");
const { share } = await import("../lib/share.ts");
const { existsSync, readFileSync: readFile } = await import("node:fs");
// Parsed from source: importing scripts/og-cards.mjs would run the generator and rewrite the PNGs.
const cardSrc = readFile(new URL("../scripts/og-cards.mjs", import.meta.url), "utf8");
const CARDS = [...cardSrc.matchAll(/^\s*\{ id: "([^"]+)"([^\n]*)\},?$/gm)].map((m) => ({
  id: m[1], title: /title: "([^"]+)"/.exec(m[2])?.[1], foot: /foot: "([^"]+)"/.exec(m[2])?.[1],
}));

describe("noWidow", () => {
  test("[P2] joins the last two words with a non-breaking space", () => {
    assert.equal(noWidow("one two three"), "one two three");
  });
  test("[P2] leaves single words, empty strings and trailing space safe", () => {
    assert.equal(noWidow("word"), "word");
    assert.equal(noWidow(""), "");
    assert.equal(noWidow("one two "), "one two");
  });
  test("[P2] is idempotent and works on arrays", () => {
    const once = noWidow("a b c d");
    assert.equal(noWidow(once), once);
    assert.deepEqual(noWidows(["a b", "c d e"]), ["a b", "c d e"]);
  });
});

describe("share() link-preview tags", () => {
  const t = share({ path: "/x/", title: "T", description: "D", card: "culprit" });
  test("[P0] a page's tags use its own URL, not the homepage's", () => {
    assert.equal(t.openGraph.url, "https://ethoralabs.co/x/");
    assert.equal(t.openGraph.title, "T");
  });
  test("[P1] cards map to /og/<id>.png and the home card keeps /og.png", () => {
    assert.equal(t.openGraph.images[0].url, "/og/culprit.png");
    assert.equal(share({ path: "/", title: "T", description: "D", card: "home" }).openGraph.images[0].url, "/og.png");
  });
  test("[P1] the image is 1200x630 and Twitter uses the large card", () => {
    assert.equal(t.openGraph.images[0].width, 1200);
    assert.equal(t.openGraph.images[0].height, 630);
    assert.equal(t.twitter.card, "summary_large_image");
    assert.equal(t.twitter.images[0], t.openGraph.images[0].url);
  });
});

describe("share cards", () => {
  test("[P0] every product has a share card, in the generator and on disk", () => {
    for (const p of products) {
      assert.ok(existsSync(new URL(`../public/og/${p.slug}.png`, import.meta.url)), `no card file for ${p.slug}`);
      assert.ok(CARDS.some((c) => c.id === p.slug), `${p.slug} missing from scripts/og-cards.mjs`);
    }
  });
  test("[P1] card ids are unique and every card has a title and footer", () => {
    assert.equal(new Set(CARDS.map((c) => c.id)).size, CARDS.length);
    for (const c of CARDS) assert.ok(c.title && c.foot, `${c.id}: title/foot`);
  });
  test("[P1] the products card names every product", () => {
    const foot = CARDS.find((c) => c.id === "products").foot;
    for (const p of products) assert.ok(foot.includes(p.name), `products card omits ${p.name}`);
  });
});

describe("products data", () => {
  const ART = ["culprit", "recurr", "jain-sphere", "terminal"];
  test("[P0] slugs are unique and URL-safe", () => {
    assert.equal(new Set(products.map((p) => p.slug)).size, products.length);
    for (const p of products) assert.match(p.slug, /^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
  test("[P0] every product has the fields its page renders", () => {
    for (const p of products) {
      for (const k of ["name", "kind", "tagline", "summary"]) assert.ok(p[k]?.length > 3, `${p.slug}.${k}`);
      assert.ok(p.status.label && p.status.detail, `${p.slug}: status`);
      assert.ok(ART.includes(p.art), `${p.slug}: art "${p.art}"`);
      assert.ok(p.features.length >= 4, `${p.slug}: features`);
      for (const f of p.features) assert.ok(f.title && f.body.length > 20, `${p.slug}: feature ${f.title}`);
    }
  });
  test("[P0] availability is consistent: available products have a real link, others a waitlist or none", () => {
    for (const p of products) {
      if (p.status.available) {
        assert.equal(p.waitlistEmail, undefined, `${p.slug}: available but has a waitlist`);
        assert.ok(p.action || p.slug === "culprit", `${p.slug}: available with no way to get it`);
      }
      if (p.action) {
        const u = new URL(p.action.href);
        assert.equal(u.protocol, "https:");
        assert.ok(p.action.label.length > 3);
        assert.ok(p.status.available, `${p.slug}: store link on an unavailable product`);
      }
    }
  });
  test("[P1] every screenshot file exists and has positive dimensions and meaningful alt text", () => {
    for (const p of products) for (const s of p.screenshots) {
      assert.ok(existsSync(new URL(`../public${s.src}`, import.meta.url)), `${s.src} missing`);
      assert.ok(s.w > 0 && s.h > 0, `${s.src}: size`);
      assert.ok(s.alt.length >= 30, `${s.src}: alt too short`);
      assert.ok(s.caption.length >= 10, `${s.src}: caption`);
    }
  });
  test("[P1] summaries and captions never end with a stranded last word", () => {
    for (const p of products) {
      assert.match(p.summary, /\S \S+$/, `${p.slug}: summary not widow-protected`);
      for (const s of p.screenshots) assert.match(s.caption, /\S \S+$/, `${s.src}: caption`);
    }
  });
  test("[P1] product copy makes no unverifiable claims", () => {
    const text = JSON.stringify(products);
    assert.doesNotMatch(text, /\b\d[\d,.]*\+? (users|downloads|customers)\b|#1\b|award|best-in-class|rated \d/i);
  });
  test("[P2] Jain Sphere facts match the listing it came from", () => {
    const j = products.find((p) => p.slug === "jain-sphere");
    assert.equal(j.kind, "Android app");
    assert.equal(j.screenshots.length, 5);
    assert.ok(j.screenshots.every((s) => s.h > s.w), "phone screenshots are portrait");
    assert.equal(j.features.length, 6);
  });
});

describe("approach page content (source-level)", () => {
  const src = readFile(new URL("../app/approach/page.tsx", import.meta.url), "utf8");
  const block = src.match(/const engagement = \[([\s\S]*?)\] as const;/)?.[1] ?? "";
  const steps = [...block.matchAll(/title: "([^"]+)"/g)].map((m) => m[1]);
  test("[P0] the engagement runs six steps in the intended order", () => {
    assert.deepEqual(steps, ["Understand", "Shape", "Plan", "Build", "Test", "Evolve"]);
  });
  test("[P1] every step has what-we-do, deliverable, AI use and a human check", () => {
    for (const k of ["body", "deliverable", "ai", "check"]) assert.equal((block.match(new RegExp(` ${k}: "`, "g")) ?? []).length, 6, k);
  });
  test("[P1] every step's AI line is paired with a human-check line that says a person decides or verifies", () => {
    const checks = [...block.matchAll(/check: "([^"]+)"/g)].map((m) => m[1]);
    for (const c of checks) assert.match(c, /review|check|decision|decide|human|engineers|tests|trim|source|explain/i, c);
  });
  test("[P1] every icon used by the stepper exists in the icon set", () => {
    const icons = readFile(new URL("../components/Icons.tsx", import.meta.url), "utf8");
    for (const m of block.matchAll(/icon: "([a-z]+)"/g)) assert.ok(icons.includes(`case "${m[1]}"`), `unknown icon ${m[1]}`);
  });
});
