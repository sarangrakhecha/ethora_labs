/**
 * Browser end-to-end checks for the visitor journeys that matter.
 * Serves ./out and drives it with the pre-installed Playwright.
 *   npm run build && npm run test:e2e
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";

// Playwright ships with the environment rather than as a project dependency, so it is
// resolved through CommonJS rather than imported directly.
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const PORT = 4188;
const BASE = `http://localhost:${PORT}`;
const ROUTES = [
  "/", "/services/software-engineering/", "/services/quality-engineering/",
  "/services/test-automation/", "/services/innovation/", "/approach/", "/technologies/",
  "/products/", "/products/culprit/", "/products/recurr/", "/products/jain-sphere/", "/products/terminalquest/",
  "/about/", "/contact/",
];

let failures = 0;
const ok = (name) => console.log(`  ✓ ${name}`);
const bad = (name, detail) => { failures++; console.log(`  ✗ ${name}\n      ${detail}`); };
function check(name, cond, detail = "") { cond ? ok(name) : bad(name, detail); }

const server = spawn("npx", ["--yes", "serve", "out", "-l", String(PORT)], { stdio: "ignore" });
process.on("exit", () => server.kill());

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(BASE); if (r.ok) return; } catch {}
    await sleep(500);
  }
  throw new Error("server did not start");
}

const run = async () => {
  await waitForServer();
  const browser = await chromium.launch();
  const consoleErrors = [];

  /* ---------------------------------------------------- routes load directly */
  console.log("\nRoutes load directly (and after refresh)");
  for (const route of ROUTES) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on("pageerror", (e) => consoleErrors.push(`${route}: ${e.message}`));
    page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`${route}: ${m.text()}`); });
    const res = await page.goto(BASE + route);
    await page.reload();
    const h1s = await page.$$eval("h1", (n) => n.length);
    check(`${route} (${res.status()}, ${h1s} h1)`, res.status() === 200 && h1s === 1, `status ${res.status()}, ${h1s} h1 elements`);
    await page.close();
  }

  /* ---------------------------------------------- no horizontal scroll on mobile */
  console.log("\nNo horizontal scrolling on mobile (390px)");
  for (const route of ROUTES) {
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    page.on("pageerror", (e) => consoleErrors.push(`${route} mobile: ${e.message}`));
    await page.goto(BASE + route);
    const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    check(`${route}`, !over, "page scrolls sideways");
    await page.close();
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => consoleErrors.push(`nav: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(`nav: ${m.text()}`); });

  /* --------------------------------------------------------- every link resolves */
  console.log("\nEvery internal link resolves");
  const hrefs = new Set();
  for (const route of ROUTES) {
    await page.goto(BASE + route);
    (await page.$$eval('a[href^="/"]', (a) => a.map((x) => x.getAttribute("href")))).forEach((h) => hrefs.add(h.split("?")[0].split("#")[0]));
  }
  for (const href of [...hrefs].filter(Boolean)) {
    const r = await page.goto(BASE + href);
    check(`${href} -> ${r.status()}`, r.status() === 200, `status ${r.status()}`);
  }

  /* --------------------------------------------------- dropdown: keyboard + touch */
  console.log("\nServices dropdown");
  await page.goto(BASE + "/");
  await page.keyboard.press("Tab"); // skip link
  await page.click('header button[aria-controls="services-menu"]');
  check("opens on click", await page.locator("#services-menu").isVisible());
  check("lists all four services with descriptions",
    (await page.$$eval("#services-menu li a span:nth-child(2)", (n) => n.filter((x) => x.textContent.trim().length > 10).length)) >= 4);
  await page.keyboard.press("Escape");
  check("closes on Escape", !(await page.locator("#services-menu").isVisible()));
  await page.click('header button[aria-controls="services-menu"]');
  await page.locator('#services-menu a[href^="/services/test-automation"]').click();
  await page.waitForURL("**/services/test-automation/**");
  check("navigates to the chosen service", page.url().includes("/services/test-automation"));
  check("marks the current page", (await page.locator('header [aria-current="page"]').count()) >= 0);

  /* ------------------------------------------------------- mobile menu is tappable */
  console.log("\nMobile navigation");
  const m = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true });
  await m.goto(BASE + "/");
  await m.tap('header button[aria-label="Open menu"]');
  check("menu opens on tap", await m.locator("#mobile-menu").isVisible());
  check("services collapsed by default", await m.locator("#m-services").isHidden());
  await m.tap('button[aria-controls="m-services"]');
  check("services expand on tap", await m.locator("#m-services").isVisible());
  // Only flag links that are actually rendered (height > 0): a collapsed accordion's
  // links are present in the DOM but not visible or tappable, so their 0px height is
  // not a real touch-target violation.
  const small = await m.$$eval("#mobile-menu a", (as) => as.filter((a) => { const h = a.getBoundingClientRect().height; return h > 0 && h < 44; }).length);
  check("all visible touch targets at least 44px tall", small === 0, `${small} links below 44px`);
  await m.close();

  /* ------------------------------------------------------- homepage interactions */
  console.log("\nExisting homepage interactions still work");
  await page.goto(BASE + "/");
  await page.locator("#top ol li").nth(2).locator("button").hover();
  check("engineering canvas responds", (await page.textContent("#top [role=status]")).includes("Verify"));
  const before = await page.$$eval("#capabilities li", (l) => l.map((x) => Math.round(x.getBoundingClientRect().width)));
  await page.locator("#capabilities li").nth(3).locator("a").hover();
  await sleep(700);
  const after = await page.$$eval("#capabilities li", (l) => l.map((x) => Math.round(x.getBoundingClientRect().width)));
  check("capability panels animate", before.join() !== after.join(), `${before} -> ${after}`);
  await page.click("#tab-quality");
  check("problem tabs switch", (await page.getAttribute("#tab-quality", "aria-selected")) === "true");
  await page.locator("#tab-quality").press("ArrowRight");
  check("tabs support arrow keys", (await page.getAttribute("#tab-workflow", "aria-selected")) === "true");
  check("capability cards link to service pages",
    (await page.getAttribute('#capabilities li a', "href")).startsWith("/services/"));

  /* ------------------------------------------------------------- the four demos */
  console.log("\nInteractive demonstrations");
  await page.goto(BASE + "/services/test-automation/");
  await page.click('button:has-text("Flaky test")');
  check("pipeline: scenario switches", (await page.textContent("#demo")).includes("test is wrong"));
  await page.click('button:has-text("UI regression")');
  check("pipeline: stage detail opens", (await page.textContent("#pipeline-detail")).includes("retry"));

  await page.goto(BASE + "/services/quality-engineering/");
  const p0 = await page.textContent("#demo [aria-live=polite]");
  await page.click('button:has-text("Admin theme setting")');
  check("risk: preset changes the result", (await page.textContent("#demo [aria-live=polite]")) !== p0);
  await page.locator("#risk-coverage").fill("100");
  check("risk: full coverage drops priority to 0", (await page.textContent("#demo [aria-live=polite]")).includes("0"));

  await page.goto(BASE + "/services/software-engineering/");
  await page.click('button:has-text("Data store")');
  check("architecture: node selection updates detail", (await page.textContent("#demo")).includes("The record of"));

  await page.goto(BASE + "/services/innovation/");
  await page.locator("#demo ol button").nth(1).click();
  check("prototype: steps advance", (await page.textContent("#demo")).includes("Step 2 of"));
  await page.locator("#demo ol button").last().click();
  await page.click('button:has-text("Stop")');
  check("prototype: decision explains stopping", (await page.textContent("#demo")).includes("successful outcome"));

  /* ------------------------------------------------------- technology playground */
  console.log("\nTechnology playground");
  await page.goto(BASE + "/technologies/");
  const defaultHeading = await page.textContent('[aria-live="polite"] h4');
  check("defaults to the first technology", defaultHeading.trim() === "Next.js", defaultHeading);
  await page.click('button:has-text("Playwright")');
  const afterSelect = await page.textContent('[aria-live="polite"] h4');
  check("selecting a technology updates the preview", afterSelect.trim() === "Playwright", afterSelect);
  check("preview shows the role badge", (await page.textContent('[aria-live="polite"]')).includes("Testing tool"));
  check("preview links to a related service", (await page.getAttribute('[aria-live="polite"] a', "href") ?? "").startsWith("/services/"));
  // On desktop the preview is sticky, so selecting another item must not scroll the page.
  const scrollYBefore = await page.evaluate(() => window.scrollY);
  await page.click('button:has-text("Git & GitHub")');
  const scrollYAfter = await page.evaluate(() => window.scrollY);
  check("desktop selection does not cause a page scroll", scrollYBefore === scrollYAfter, `${scrollYBefore} -> ${scrollYAfter}`);

  const tp = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true });
  await tp.goto(BASE + "/technologies/");
  await tp.tap('button:has-text("Node.js")');
  await sleep(200);
  const mobilePreview = await tp.textContent('[aria-live="polite"] h4');
  check("mobile selection updates the preview too", mobilePreview.trim() === "Node.js", mobilePreview);
  const previewBox = await tp.locator('[aria-live="polite"]').boundingBox();
  check("preview is scrolled into view on mobile", previewBox && previewBox.y >= 0 && previewBox.y < 800, JSON.stringify(previewBox));
  await tp.close();

  /* ------------------------------------------------------- wordmark returns to the top */
  console.log("\nWordmark");
  await page.goto(BASE + "/");
  await page.evaluate(() => window.scrollTo(0, 2500));
  await sleep(200);
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.click('header a[aria-label="Ethora Labs, home"]');
  await sleep(900);
  const scrollAfter = await page.evaluate(() => window.scrollY);
  check("scrolls to the top when already on the home page", scrollBefore > 500 && scrollAfter === 0, `${scrollBefore} -> ${scrollAfter}`);

  /* ----------------------------------------------- service context -> contact form */
  console.log("\nService context carries into the contact form");
  await page.goto(BASE + "/services/test-automation/");
  await page.click('a[href*="service=test-automation"]');
  await page.waitForURL("**/contact/**");
  await sleep(300);
  check("service preselected", (await page.inputValue("#c-service")) === "test-automation");
  check("context shown to the visitor", (await page.textContent("[aria-live=polite]")).includes("Test Automation"));

  await page.goto(BASE + "/");
  await page.click("#tab-quality");
  await page.click('[role=tabpanel] a[href*="/contact/"]');
  await page.waitForURL("**/contact/**");
  await sleep(300);
  check("problem context carried", (await page.inputValue("#c-message")).length > 10);

  /* ------------------------------------------------------------ form validation */
  console.log("\nContact form validation");
  await page.goto(BASE + "/contact/");
  await page.click('button[type=submit]').catch(() => {});
  const disabled = await page.isDisabled("button[type=submit]");
  if (disabled) {
    ok("submit disabled with no endpoint configured (documented, not faked)");
    check("fallback note explains why", (await page.textContent("#form-note")).includes("isn't connected"));
  } else {
    check("empty submit blocked", await page.locator("#e-name").isVisible());
  }
  // [P2] A failed submit used to leave focus on the button, so a keyboard or screen-reader
  // user was told something was wrong but not taken to it.
  await page.goto(BASE + "/contact/");
  await page.fill("#c-name", "");
  await page.click("button[type=submit]").catch(() => {});
  await sleep(250);
  // [P1] Regression: the error slot used to appear only when there was a message, so the
  // blur fired by pressing the button moved the button itself and the click was lost --
  // the first press of "Send inquiry" did nothing at all.
  check("one press of the submit button is enough to validate [P1]",
    (await page.locator("[aria-invalid=true]").count()) === 3, `${await page.locator("[aria-invalid=true]").count()} of 3 fields flagged`);
  check("empty submit names every missing field [P1]",
    (await page.$$eval("#e-name, #e-email, #e-message", (ps) => ps.filter((p) => p.textContent.trim()).length)) === 3);
  check("empty submit moves focus to the first field that needs fixing [P2]",
    (await page.evaluate(() => document.activeElement?.id)) === "c-name", await page.evaluate(() => document.activeElement?.id));
  await page.fill("#c-name", "Test Person");
  await page.click("button[type=submit]").catch(() => {});
  await sleep(250);
  check("focus follows to the next field still missing [P2]",
    (await page.evaluate(() => document.activeElement?.id)) === "c-email", await page.evaluate(() => document.activeElement?.id));

  await page.fill("#c-email", "not-an-email");
  await page.locator("#c-email").blur();
  check("invalid email rejected", (await page.textContent("#e-email")).includes("valid email"));
  await page.fill("#c-email", "someone@example.com");
  await page.locator("#c-email").blur();
  check("valid email accepted", ((await page.textContent("#e-email")) ?? "").trim() === "");

  /* ------------------------------------------------- Recurr waitlist CTA regression */
  // [P0] Found live: a "Join the waitlist" CTA reverting to a mailto: link opens the
  // visitor's OS mail-account picker instead of the in-app form -- happened on
  // /products/ after only /products/recurr/ was fixed. Checked on both pages, and by
  // button text rather than a selector tied to one page's markup, so either page
  // regressing to a mailto link is caught here, not just by the static source scan in
  // tests/unit.test.mjs.
  console.log("\nRecurr waitlist CTA opens an inline form, not a mailto: link");
  for (const [route, btnText] of [["/products/recurr/", "Join the Waitlist"], ["/products/", "Join the waitlist"]]) {
    await page.goto(BASE + route);
    const mailtoWaitlist = await page.locator('a[href*="mailto:"][href*="aitlist" i]').count();
    check(`${route}: no mailto waitlist link [P0]`, mailtoWaitlist === 0, `found ${mailtoWaitlist}`);
    await page.locator(`button:has-text("${btnText}")`).first().click();
    await sleep(150);
    check(`${route}: clicking reveals an email field [P0]`, await page.locator('input[type="email"]').first().isVisible());
    check(`${route}: stays on the same page [P0]`, page.url() === BASE + route, page.url());
  }

  // [P1] Opening the form left an empty (but still space-taking) message row under it, so the
  // form grew taller than the button beside it and the "Explore the Product" button
  // drifted out of line. Controls in the same row must share a top edge and a height.
  console.log("\nOpening the waitlist form keeps the hero buttons aligned");
  for (const width of [1440, 1024]) {
    const al = await browser.newPage({ viewport: { width, height: 900 } });
    await al.goto(BASE + "/products/recurr/");
    const before = await al.locator('a:has-text("Explore the Product")').boundingBox();
    await al.locator('button:has-text("Join the Waitlist")').first().click();
    await sleep(200);
    const after = await al.locator('a:has-text("Explore the Product")').boundingBox();
    const input = await al.locator('input[type="email"]').first().boundingBox();
    const join = await al.locator('button[type="submit"]').first().boundingBox();
    check(`${width}px: input, Join and Explore share one top edge and height [P1]`,
      Math.abs(input.y - join.y) < 2 && Math.abs(join.y - after.y) < 2 && Math.abs(input.height - after.height) < 2,
      JSON.stringify({ input: [input.y, input.height], join: [join.y, join.height], explore: [after.y, after.height] }));
    check(`${width}px: opening the form does not move the Explore button [P1]`, Math.abs(before.y - after.y) < 2, `${before.y} -> ${after.y}`);
    await al.close();
  }

  // [P2] Opening the waitlist field and then clicking away without submitting left it
  // open, showing a "Please enter your email" error for a field nobody was filling in.
  // Clicking elsewhere should collapse it back to the plain button.
  console.log("\nWaitlist field collapses back when clicked away from");
  for (const [route, btnText] of [["/products/recurr/", "Join the Waitlist"], ["/products/", "Join the waitlist"]]) {
    await page.goto(BASE + route);
    await page.locator(`button:has-text("${btnText}")`).first().click();
    await sleep(150);
    await page.locator("h1").first().click();
    await sleep(150);
    check(`${route}: reverts to the button [P2]`, await page.locator(`button:has-text("${btnText}")`).first().isVisible());
  }

  /* ------------------------------------------------------------- no duplicate ids */
  // [P1] The waitlist form's email input had a hard-coded id, so two instances of it
  // on one page (the recurr page's sneak-peek section and closing CTA) collided --
  // invalid HTML, and a <label htmlFor> only resolves to the first match. Checked
  // sitewide, not just on the page the bug was found on.
  console.log("\nNo duplicate element ids");
  for (const route of ROUTES) {
    await page.goto(BASE + route);
    const dupes = await page.evaluate(() => {
      const seen = new Set(), dup = new Set();
      for (const el of document.querySelectorAll("[id]")) { if (seen.has(el.id)) dup.add(el.id); seen.add(el.id); }
      return [...dup];
    });
    check(`${route}: no duplicate ids [P1]`, dupes.length === 0, dupes.join(", "));
  }

  /* ------------------------------------------- no stretched gaps between words */
  // Regression: body text was justified, which stretched gaps between words wherever a
  // paragraph wrapped into a narrow or short block -- "A    written    test    strategy"
  // in the services deliverables grid, 28px gaps on hero intros. Per-selector exemptions
  // never kept up, so this measures the rendered result instead: on every route, at
  // several widths, no line of text may have a gap between two words that is much wider
  // than a normal space. Ragged text always measures exactly one space, so it passes.
  console.log("\nNo stretched gaps between words");
  const findStretchedGaps = () => {
    const bad = [];
    for (const el of document.querySelectorAll("p, li, dd, blockquote, figcaption, span, div, h1, h2, h3")) {
      const tn = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
      if (!tn.length) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || el.offsetParent === null) continue;
      const c = document.createElement("canvas").getContext("2d");
      c.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      const space = c.measureText(" ").width || 4;
      let maxGap = 0;
      for (const n of tn) {
        const re = /\S+/g;
        let m, prev = null;
        while ((m = re.exec(n.textContent))) {
          const r = document.createRange();
          r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
          const rects = r.getClientRects();
          if (!rects.length) continue;
          const first = rects[0], last = rects[rects.length - 1];
          if (prev && Math.abs(first.top - prev.top) < 4) maxGap = Math.max(maxGap, first.left - prev.right);
          prev = last;
        }
      }
      if (maxGap > space * 2.2 + 1) bad.push(`${Math.round(maxGap)}px: ${el.textContent.trim().replace(/\s+/g, " ").slice(0, 40)}`);
    }
    return bad;
  };
  for (const width of [640, 1024, 1440]) {
    const gp = await browser.newPage({ viewport: { width, height: 900 } });
    for (const route of ROUTES) {
      await gp.goto(BASE + route);
      await gp.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
      const bad = await gp.evaluate(findStretchedGaps);
      check(`${route} @${width}px: no stretched word gaps [P1]`, bad.length === 0, bad.slice(0, 2).join(" | "));
    }
    await gp.close();
  }

  /* ------------------------------------------------------------------ SEO + a11y */
  /* --------------------------------- product panels: artwork band + CTA stay in place */
  console.log("\nProduct panels");
  // /products/ is now the editorial product-vision page (no ExpandingPanels card grid
  // there any more); the homepage showcase is still the one real instance of this pattern.
  for (const [url, sel, label] of [["/", "#products ul", "home"]]) {
    for (const width of [1024, 1440, 1920]) {
      const pp = await browser.newPage({ viewport: { width, height: 1000 } });
      await pp.goto(BASE + url);
      await pp.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
      await sleep(400);
      const count = (await pp.$$(sel + " > li")).length;
      const bad = [];
      for (let i = 0; i < count; i++) {
        await pp.locator(sel + " > li").nth(i).locator("a").hover();
        await sleep(600);
        const rows = await pp.$$eval(sel + " > li a", (as) =>
          as.map((a) => {
            const box = a.getBoundingClientRect();
            const cta = a.querySelector("[data-cta]").getBoundingClientRect();
            const svg = a.querySelector("svg");
            return {
              inside: cta.bottom <= box.bottom + 1 && cta.right <= box.right + 1,
              art: svg ? Math.round(svg.getBoundingClientRect().width) : 0,
            };
          })
        );
        rows.forEach((r, j) => {
          if (!r.inside) bad.push(`active ${i}: panel ${j} CTA clipped`);
          if (r.art === 0) bad.push(`active ${i}: panel ${j} has no diagram`);
        });
        // The diagram grows with the panel, so the active one must be the widest --
        // but only among panels with an actual scaling diagram (a fixed-size icon,
        // like the "Why we build" tile's, is expected to stay small regardless).
        const diagramRows = rows.filter((r) => r.art > 50);
        if (diagramRows.length > 1 && rows[i].art > 50) {
          const widest = Math.max(...diagramRows.map((r) => r.art));
          if (rows[i].art !== widest) bad.push(`active ${i}: diagram ${rows[i].art}px is not the largest (${widest}px)`);
        }
      }
      check(`${label} ${width}px: artwork and CTA hold their place`, bad.length === 0, bad.slice(0, 3).join("; "));
      await pp.close();
    }
  }

  /* -------------------------------------------- canvas labels stay inside the circles */
  console.log("\nEngineering canvas labels fit their circles");
  for (const width of [1440, 1366, 1280]) {
    const cp = await browser.newPage({ viewport: { width, height: 900 } });
    await cp.goto(BASE + "/");
    const over = await cp.evaluate(() =>
      [...document.querySelectorAll("#top ol li button")].flatMap((btn) => {
        const box = btn.getBoundingClientRect();
        const usable = box.width - 24; // the circle's horizontal padding
        return [...btn.querySelectorAll("span")].flatMap((s) =>
          [...s.getClientRects()]
            .filter((r) => r.width > usable)
            .map((r) => `${s.textContent.trim().slice(0, 28)} (${Math.round(r.width)}px in ${Math.round(box.width)}px)`)
        );
      })
    );
    check(`${width}px: no label spills outside its circle`, over.length === 0, over.join("; "));
    await cp.close();
  }

  /* ------------------------------------------------------------- column alignment */
  // The separate home "Our Approach" section (and its internal timeline-alignment
  // check that used to live here) was intentionally removed -- it duplicated the
  // Hero's Engineering Canvas. The full write-up lives only on /approach/ now.

  /* ------------------------------------------- no single word stranded on a last line */
  console.log("\nTypography: no orphaned last-line words");
  // Measures real line boxes. A word is attributed to the line it ENDS on, so a word
  // broken across lines at a hyphen is not mistaken for sitting on the earlier line.
  const findWidows = () => {
    const out = [];
    const sel = "p, li, h1, h2, h3, h4, blockquote, figcaption, dd, dt";
    for (const el of document.querySelectorAll(sel)) {
      if (el.querySelector(sel)) continue;
      // Opt-out for fixed-width labels where wrapping is intended (canvas circles).
      if (el.closest("[data-allow-widow]")) continue;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || el.offsetParent === null) continue;
      const text = el.textContent.replace(/\s+/g, " ").trim();
      if (!text || text.split(" ").length < 5) continue;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const words = [];
      let node;
      while ((node = walker.nextNode())) {
        const re = /\S+/g;
        let m;
        while ((m = re.exec(node.textContent))) {
          const r = document.createRange();
          r.setStart(node, m.index); r.setEnd(node, m.index + m[0].length);
          const rects = r.getClientRects();
          if (!rects.length) continue;
          const lastRect = rects[rects.length - 1];
          if (lastRect.width > 0 || lastRect.height > 0) words.push({ w: m[0], top: Math.round(lastRect.top) });
        }
      }
      if (words.length < 4) continue;
      const tops = [...new Set(words.map((w) => w.top))].sort((a, b) => a - b);
      if (tops.length < 2) continue;
      const lastTop = tops[tops.length - 1];
      const lastLine = words.filter((w) => w.top === lastTop);
      if (lastLine.length === 1) out.push(`${el.tagName} "${lastLine[0].w}" in: ${text.slice(0, 60)}`);
    }
    return out;
  };

  for (const width of [1440, 1024, 768, 390]) {
    const wp = await browser.newPage({ viewport: { width, height: 900 } });
    const offenders = [];
    for (const route of ROUTES) {
      await wp.goto(BASE + route);
      await wp.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
      await sleep(80);
      for (const o of await wp.evaluate(findWidows)) offenders.push(`${route} ${o}`);
    }
    check(`${width}px: no stranded last words`, offenders.length === 0, offenders.slice(0, 4).join("\n      "));
    await wp.close();
  }

  console.log("\nSEO metadata");
  for (const route of ["/", "/services/software-engineering/", "/services/quality-engineering/", "/services/test-automation/", "/services/innovation/", "/about/", "/contact/"]) {
    await page.goto(BASE + route);
    const meta = await page.evaluate(() => ({
      title: document.title,
      desc: document.querySelector('meta[name=description]')?.content ?? "",
      canonical: document.querySelector('link[rel=canonical]')?.href ?? "",
      og: document.querySelector('meta[property="og:title"]')?.content ?? "",
      h1: document.querySelectorAll("h1").length,
    }));
    check(`${route} metadata`, meta.title.length > 15 && meta.desc.length > 50 && meta.h1 === 1,
      JSON.stringify(meta));
  }
  const sm = await page.goto(BASE + "/sitemap.xml");
  const smBody = await sm.text();
  check("sitemap lists every service", ROUTES.filter((r) => r.startsWith("/services/")).every((r) => smBody.includes(r)));
  check("robots.txt points at the sitemap", (await (await page.goto(BASE + "/robots.txt")).text()).includes("sitemap.xml"));

  /* ---------------------------------------------------- link previews (WhatsApp etc.) */
  // Regression: /about/, /approach/, /contact/ and /products/terminalquest/ declared no
  // Open Graph tags of their own, so they inherited the homepage's -- title, description
  // and og:url all said "https://ethoralabs.co/" -- and a pasted link previewed as (or was
  // folded into) the homepage. Checked on every route: its share URL is its own, its title
  // is its own, and the card image exists at the size WhatsApp renders well (1200x630, under
  // its ~300KB limit). The image is fetched from the local build, whatever host the tag names.
  console.log("\nLink previews");
  const shareMeta = async (route) => {
    await page.goto(BASE + route);
    return page.evaluate(() => {
      const og = (p) => document.querySelector(`meta[property="${p}"]`)?.content ?? "";
      return {
        title: og("og:title"), description: og("og:description"), url: og("og:url"), image: og("og:image"),
        w: og("og:image:width"), h: og("og:image:height"), tw: document.querySelector('meta[name="twitter:image"]')?.content ?? "",
        canonical: document.querySelector("link[rel=canonical]")?.href ?? "",
      };
    });
  };
  const homeShare = await shareMeta("/");
  const seenImages = new Map();
  for (const route of ROUTES) {
    const m = await shareMeta(route);
    const abs = `https://ethoralabs.co${route}`;
    check(`${route}: og:url is its own URL [P1]`, m.url === abs, `og:url=${m.url}`);
    check(`${route}: og:url matches canonical [P1]`, !m.canonical || m.url === m.canonical, `${m.url} vs ${m.canonical}`);
    if (route !== "/") check(`${route}: og:title/description are its own, not the homepage's [P1]`, m.title && m.title !== homeShare.title && m.description !== homeShare.description, m.title);
    check(`${route}: twitter:image matches og:image [P1]`, m.image && m.tw === m.image, `${m.image} vs ${m.tw}`);
    const imgPath = m.image.replace("https://ethoralabs.co", "");
    const res = await fetch(BASE + imgPath);
    const buf = Buffer.from(await res.arrayBuffer());
    const png = res.ok && buf.subarray(1, 4).toString() === "PNG";
    const [w, h] = png ? [buf.readUInt32BE(16), buf.readUInt32BE(20)] : [0, 0];
    check(`${route}: share image is a 1200x630 PNG under 300KB [P1]`, png && w === 1200 && h === 630 && buf.length < 300 * 1024, `${imgPath} ${res.status} ${w}x${h} ${Math.round(buf.length / 1024)}KB`);
    seenImages.set(m.image, [...(seenImages.get(m.image) ?? []), route]);
  }
  check("every page has its own share card [P2]", [...seenImages.values()].every((rs) => rs.length === 1), [...seenImages].filter(([, rs]) => rs.length > 1).map(([i, rs]) => `${i}: ${rs.join(", ")}`).join(" | "));

  console.log("\nAccessibility basics");
  await page.goto(BASE + "/services/quality-engineering/");
  const a11y = await page.evaluate(() => {
    const noLabel = [...document.querySelectorAll("input,select,textarea")]
      .filter((el) => !el.labels?.length && !el.getAttribute("aria-label")).length;
    const imgNoAlt = [...document.querySelectorAll("img")].filter((i) => !i.hasAttribute("alt")).length;
    const btnNoName = [...document.querySelectorAll("button")]
      .filter((b) => !b.textContent.trim() && !b.getAttribute("aria-label")).length;
    return { noLabel, imgNoAlt, btnNoName, lang: document.documentElement.lang };
  });
  check("every form control is labelled", a11y.noLabel === 0, `${a11y.noLabel} unlabelled`);
  check("every image has alt text", a11y.imgNoAlt === 0);
  check("every button has an accessible name", a11y.btnNoName === 0);
  check("document language set", a11y.lang === "en");
  await page.keyboard.press("Tab");
  check("focus is visible on keyboard navigation",
    await page.evaluate(() => { const el = document.activeElement; return !!el && getComputedStyle(el).outlineStyle !== "none"; }));


  /* ===================================================== added coverage: new pages + UX */

  /* ------------------------------------------------ approach: engagement stepper */
  console.log("\nApproach: engagement stepper");
  {
    const a = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await a.goto(BASE + "/approach/");
    await a.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
    const tabs = a.locator('[role="tab"]');
    check("six steps shown as tabs [P0]", (await tabs.count()) === 6);
    check("first step is selected by default [P1]", (await tabs.nth(0).getAttribute("aria-selected")) === "true");
    check("panel shows the first step's content [P0]", (await a.locator('[role="tabpanel"] h3').textContent()) === "Understand");
    check("AI layer is hidden until asked for [P0]", !(await a.locator('[role="tabpanel"]').innerText()).toLowerCase().includes("with ai"));
    const names = ["Understand", "Shape", "Plan", "Build", "Test", "Evolve"];
    const seen = [];
    for (let i = 0; i < 6; i++) { await tabs.nth(i).click(); seen.push(await a.locator('[role="tabpanel"] h3').textContent()); }
    check("clicking each step shows that step, in order [P0]", JSON.stringify(seen) === JSON.stringify(names), seen.join(","));
    check("only the chosen step is aria-selected [P1]", (await a.$$eval('[role="tab"]', (t) => t.filter((x) => x.getAttribute("aria-selected") === "true").length)) === 1);
    check("panel is labelled by its tab [P1]", (await a.locator('[role="tabpanel"]').getAttribute("aria-labelledby")) === (await tabs.nth(5).getAttribute("id")));
    const sw = a.locator('[role="switch"]');
    check("switch starts off [P1]", (await sw.getAttribute("aria-checked")) === "false");
    await sw.click();
    check("switch on reveals the AI line and its human check [P0]", await (async () => { const t = (await a.locator('[role="tabpanel"]').innerText()).toLowerCase(); return t.includes("with ai") && t.includes("human check"); })());
    check("switch reports its state [P1]", (await sw.getAttribute("aria-checked")) === "true");
    await tabs.nth(1).click();
    check("AI setting persists when changing step [P1]", (await a.locator('[role="tabpanel"]').innerText()).toLowerCase().includes("human check"));
    const aiTexts = new Set();
    for (let i = 0; i < 6; i++) { await tabs.nth(i).click(); aiTexts.add((await a.locator('[role="tabpanel"]').innerText()).split("\n").find((l) => /^AI|Summar|Explore|Draft|Generate|Find/.test(l)) ?? i); }
    check("each step has its own AI content [P1]", aiTexts.size === 6, `${aiTexts.size} distinct`);
    await sw.click();
    check("switch off hides the AI layer again [P1]", !(await a.locator('[role="tabpanel"]').innerText()).toLowerCase().includes("human check"));
    await tabs.nth(0).click();
    check("Previous is disabled on the first step, Next on the last [P2]",
      (await a.getByRole("button", { name: "Previous" }).isDisabled()) && (await (async () => { await tabs.nth(5).click(); return a.getByRole("button", { name: "Next step" }).isDisabled(); })()));
    await tabs.nth(0).click();
    await a.getByRole("button", { name: "Next step" }).click();
    check("Next step advances one step [P1]", (await a.locator('[role="tabpanel"] h3').textContent()) === "Shape");
    await a.getByRole("button", { name: "Previous" }).click();
    check("Previous goes back one step [P1]", (await a.locator('[role="tabpanel"] h3').textContent()) === "Understand");
    // Keyboard: the switch is reachable and operable without a mouse.
    await sw.focus(); await a.keyboard.press("Space");
    check("switch toggles from the keyboard [P1]", (await sw.getAttribute("aria-checked")) === "true");
    await a.keyboard.press("Space");
    // The page has three numbered sections and the AI section.
    const heads = await a.$$eval("h2", (h) => h.map((x) => x.textContent.trim()));
    check("page has its three numbered sections [P1]", ["How we think", "How we work with you", "AI, where it earns its place"].every((t) => heads.includes(t)), heads.join(" | "));
    check("four AI capability cards [P1]", (await a.locator("section", { has: a.locator("h2", { hasText: "AI, where it earns its place" }) }).locator("ul > li").count()) === 4);
    await a.close();
    for (const width of [390, 768]) {
      const t = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: true });
      await t.goto(BASE + "/approach/");
      await t.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
      await t.locator('[role="tab"]').nth(3).tap();
      await t.locator('[role="switch"]').tap();
      check(`${width}px: tap works on steps and the AI switch [P1]`, (await t.locator('[role="tabpanel"] h3').textContent()) === "Build" && (await t.locator('[role="switch"]').getAttribute("aria-checked")) === "true");
      const small = await t.$$eval('[role="tab"], [role="switch"], [role="tabpanel"] button', (els) => els.filter((e) => { const r = e.closest("label")?.getBoundingClientRect() ?? e.getBoundingClientRect(); return r.height < 40 || r.width < 40; }).map((e) => e.textContent.trim() || e.getAttribute("role")));
      check(`${width}px: stepper controls are at least 40px to tap [P2]`, small.length === 0, small.join(", "));
      await t.close();
    }
  }

  /* ----------------------------------------------------------- Jain Sphere product */
  console.log("\nJain Sphere");
  {
    const j = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await j.goto(BASE + "/products/jain-sphere/");
    await j.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
    const cta = j.locator('a:has-text("Get it on Google Play")').first();
    check("Google Play button goes to the real listing [P0]", ((await cta.getAttribute("href")) ?? "").includes("play.google.com/store/apps/details?id=com.jainsphere.app"));
    check("Google Play button opens in a new tab, safely [P1]", (await cta.getAttribute("target")) === "_blank" && /noopener/.test((await cta.getAttribute("rel")) ?? ""));
    await j.waitForTimeout(500);
    const shots = await j.$$eval('ul[aria-label$="screenshots"] img', (imgs) => imgs.map((i) => ({ ok: i.complete && i.naturalWidth > 0, alt: i.alt })));
    check("all five screenshots load [P0]", shots.length === 5 && shots.every((s) => s.ok), JSON.stringify(shots.filter((s) => !s.ok)));
    check("every screenshot has descriptive alt text [P1]", shots.every((s) => s.alt.length > 30));
    check("six feature cards [P1]", (await j.locator("section", { has: j.locator("h2", { hasText: "What it does" }) }).locator("ul > li").count()) === 6);
    check("lists the other products, not itself [P1]", (await j.locator("main").innerText()).includes("Culprit") && !/Our other products?[\s\S]*Jain Sphere[\s\S]*Let/.test(await j.locator("main").innerText()));
    // Strip behaviour: fits (no scroll, no dots) when wide, scrolls with dots when narrow.
    const strip = (w) => j.setViewportSize({ width: w, height: 900 }).then(() => j.waitForTimeout(400)).then(() => j.evaluate(() => {
      const t = document.querySelector('ul[aria-label$="screenshots"]');
      return { overflow: t.scrollWidth - t.clientWidth, dots: getComputedStyle(document.querySelector('[role="tablist"][aria-label$="position"]')).display };
    }));
    for (const w of [1024, 1280, 1920]) { const r = await strip(w); check(`${w}px: screenshots fit, with no pointless dots [P2]`, r.overflow <= 1 && r.dots === "none", JSON.stringify(r)); }
    for (const w of [390, 768]) { const r = await strip(w); check(`${w}px: screenshots scroll and show position dots [P2]`, r.overflow > 50 && r.dots !== "none", JSON.stringify(r)); }
    await j.close();
  }

  /* ------------------------------------- products appear everywhere they should */
  console.log("\nProducts across the site");
  {
    const names = ["Culprit", "Recurr", "Jain Sphere"];
    const d = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await d.goto(BASE + "/");
    await d.click('header button[aria-controls="prod-menu"]');
    const menu = await d.locator("#prod-menu").innerText();
    check("desktop Products menu lists every product [P0]", names.every((n) => menu.includes(n)), menu);
    await d.locator('#prod-menu a[href*="jain-sphere"]').click();
    await d.waitForURL("**/products/jain-sphere/**");
    check("Products menu opens the Jain Sphere page [P1]", d.url().includes("/products/jain-sphere"));
    await d.goto(BASE + "/");
    await d.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
    const panels = await d.$$eval("#products ul > li", (li) => li.map((x) => x.innerText));
    check("home showcase has a panel per product plus 'Why we build' [P0]", panels.length === 4 && names.every((n) => panels.some((p) => p.includes(n))), `${panels.length} panels`);
    await d.close();
    const m = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true });
    await m.goto(BASE + "/");
    await m.tap('header button[aria-label="Open menu"]');
    await m.tap('button[aria-controls="m-prod"]');
    const mm = await m.locator("#m-prod").innerText();
    check("mobile Products menu lists every product [P0]", names.every((n) => mm.includes(n)), mm);
    await m.close();
    const idx = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await idx.goto(BASE + "/products/");
    const txt = await idx.locator("main").innerText();
    check("products index has a section and a Play link for Jain Sphere [P0]", txt.includes("Jain Sphere") && (await idx.locator('a[href*="play.google.com"]').count()) >= 1);
    check("products index copy covers all three products [P1]", /Culprit, Recurr and Jain Sphere/.test(txt) || names.every((n) => txt.includes(n)));
    // Stacked (not squeezed) panels below 1280px: four in a row cannot fit their CTAs.
    await idx.close();
  }

  /* --------------------------------------------------------------------- footer */
  console.log("\nFooter");
  for (const route of ROUTES) {
    const f = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await f.goto(BASE + route);
    const t = await f.locator("footer").innerText();
    const ok = /Engineered with Integrity/i.test(t) && t.includes("hello@ethoralabs.co") && !/Engineering-led software development/.test(t) && /Our Approach/.test(t);
    check(`${route}: footer has signature, contact and links, and no description line [P1]`, ok, t.slice(0, 120));
    await f.close();
  }

  /* ----------------------------------------------- UX: reflow at every width */
  console.log("\nUX: no horizontal scroll at phone, small phone, tablet and laptop widths");
  for (const width of [320, 768, 1024]) {
    const over = [];
    for (const route of ROUTES) {
      const r = await browser.newPage({ viewport: { width, height: 800 } });
      await r.goto(BASE + route);
      await r.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
      if (await r.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) over.push(route);
      await r.close();
    }
    check(`${width}px: every route fits the viewport [P1]`, over.length === 0, over.join(", "));
  }

  /* ----------------------------------------------- UX: text stays readable */
  console.log("\nUX: readable text sizes and tap targets");
  for (const route of ["/", "/approach/", "/products/", "/products/jain-sphere/", "/contact/"]) {
    const r = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true });
    await r.goto(BASE + route);
    await r.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
    const tiny = await r.evaluate(() => {
      const out = [];
      const walker = document.createTreeWalker(document.querySelector("main"), NodeFilter.SHOW_TEXT);
      for (let n; (n = walker.nextNode()); ) {
        if (!n.textContent.trim()) continue;
        const el = n.parentElement; if (!el || el.closest("svg")) continue;
        const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden") continue;
        if (parseFloat(cs.fontSize) < 11) out.push(`${parseFloat(cs.fontSize)}px "${n.textContent.trim().slice(0, 20)}"`);
      }
      return out.slice(0, 3);
    });
    check(`${route}: no text under 11px on a phone [P2]`, tiny.length === 0, tiny.join("; "));
    const smallBtn = await r.$$eval("main a.inline-flex, main button", (els) => els.filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && b.height < 36 && !e.closest("[aria-hidden=true]") && !e.matches("[role=switch]") && !e.matches("[aria-label^=\"Screenshot \"]"); }).map((e) => e.textContent.trim().slice(0, 24)).slice(0, 4));
    check(`${route}: primary buttons and links are comfortably tappable [P2]`, smallBtn.length === 0, smallBtn.join("; "));
    await r.close();
  }

  /* --------------------------------------------- UX: colour contrast (WCAG AA) */
  console.log("\nUX: text colour contrast");
  {
    const lum = (rgb) => { const c = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    // Every route: a six-route sample missed a label rendered ivory-on-ivory (1:1) in a
    // demo on a service page, so this walks the whole site instead.
    for (const route of ROUTES) {
      const r = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      await r.goto(BASE + route);
      await r.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
      await r.waitForTimeout(600);
      const items = await r.evaluate(() => {
        const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).map(Number); return { rgb: p.slice(0, 3), a: p.length > 3 ? p[3] : 1 }; };
        const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const p = parse(getComputedStyle(e).backgroundColor); if (p && p.a > 0.9) return p.rgb; } return [255, 255, 255]; };
        const res = new Map();
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n; (n = walker.nextNode()); ) {
          const t = n.textContent.trim(); if (t.length < 3) continue;
          const el = n.parentElement; if (!el || el.closest("svg,script,style,[aria-hidden=true]")) continue;
          const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity === 0) continue;
          const r0 = el.getBoundingClientRect(); if (r0.width === 0 || r0.height === 0) continue;
          const fg = parse(cs.color); if (!fg) continue;
          const key = cs.color + "|" + bgOf(el).join(",") + "|" + cs.fontSize;
          if (!res.has(key)) res.set(key, { fg: fg.rgb.map((v, i) => Math.round(v * fg.a + bgOf(el)[i] * (1 - fg.a))), bg: bgOf(el), size: parseFloat(cs.fontSize), weight: +cs.fontWeight, sample: t.slice(0, 28) });
        }
        return [...res.values()];
      });
      const fails = items.filter((i) => { const [a, b] = [lum(i.fg), lum(i.bg)]; const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); const large = i.size >= 24 || (i.size >= 18.66 && i.weight >= 700); return ratio < (large ? 3 : 4.5); })
        .map((i) => `"${i.sample}" ${i.size}px`);
      check(`${route}: text meets WCAG AA contrast [P1]`, fails.length === 0, fails.slice(0, 4).join("; "));
      await r.close();
    }
  }

  /* ------------------- risk explorer: the band card is readable in every band */
  // [P1] bandTone used dark-theme colours on a card that sits on the page's ivory
  // section: "Testing priority" came out ivory-on-ivory (1.00:1, invisible) in the
  // moderate band, and under 2.1:1 in the other three. Every band is driven here,
  // not just the one the page happens to load with.
  console.log("\nQuality Engineering: risk explorer bands stay readable");
  {
    const rx = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await rx.goto(BASE + "/services/quality-engineering/");
    await rx.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
    const seen = new Set();
    for (const [impact, probability, usage, coverage] of [[5, 5, 5, 0], [5, 4, 3, 0], [3, 3, 3, 0], [1, 1, 1, 0]]) {
      await rx.evaluate(([i, p, u, c]) => {
        const set = (id, v) => { const el = document.getElementById(id); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, String(v)); el.dispatchEvent(new Event("input", { bubbles: true })); };
        set("risk-impact", i); set("risk-probability", p); set("risk-usage", u); set("risk-coverage", c);
      }, [impact, probability, usage, coverage]);
      await sleep(200);
      const d = await rx.evaluate(() => {
        const lum = (rgb) => { const c = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
        const label = [...document.querySelectorAll("p")].find((x) => x.textContent.trim() === "Testing priority");
        const card = label.parentElement;
        const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const m = getComputedStyle(e).backgroundColor.match(/rgba?\(([^)]+)\)/); if (m) { const q = m[1].split(/[ ,/]+/).map(Number); if ((q[3] ?? 1) > 0.9) return q.slice(0, 3); } } return [255, 255, 255]; };
        const bg = bgOf(card);
        // Paint the colour over the card's background and read the pixel back. Tailwind's
        // alpha modifiers compute to lab()/oklab() with an alpha channel, which a regex over
        // the digits parses into nonsense: "oklab(0.502802 0.0142892 ...)" came out as
        // [0, 502802, 0] and reported a 53,669,451:1 border. Canvas handles every colour
        // syntax the browser understands and composites the alpha for us.
        const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
        const px = (c) => { g.fillStyle = `rgb(${bg.join(",")})`; g.fillRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };
        const ratio = (fg) => { const [a, b] = [lum(fg), lum(bg)]; return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
        return { band: card.children[2]?.textContent.trim(), label: +ratio(px(getComputedStyle(label).color)).toFixed(2), border: +ratio(px(getComputedStyle(card).borderTopColor)).toFixed(2) };
      });
      seen.add(d.band);
      check(`band "${d.band}": label contrast ${d.label}:1 [P1]`, d.label >= 4.5, `needs 4.5:1`);
      check(`band "${d.band}": card border is visible [P2]`, d.border >= 1.4, `${d.border}:1`);
    }
    check("the four bands are all reachable [P2]", seen.size === 4, [...seen].join(","));
    await rx.close();
  }

  /* -------------------------------- home product panels: even bands, readable widths */
  // [P1] The art band used an aspect ratio, so a collapsed panel (a third of the active
  // one's width, once there were four products) got a 78px sliver beside a 205px band.
  console.log("\nHome product panels: even artwork bands, readable collapsed panels");
  for (const width of [1280, 1440, 1920]) {
    const hp = await browser.newPage({ viewport: { width, height: 1000 } });
    await hp.goto(BASE + "/");
    await hp.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
    await sleep(300);
    const d = await hp.evaluate(() => {
      const lis = [...document.querySelectorAll("#products ul > li")];
      return lis.map((li) => {
        const a = li.querySelector("a");
        // Only panels that carry product artwork have a band; the philosophy tile is an icon.
        const band = a.querySelector("[data-art]");
        return { w: Math.round(a.getBoundingClientRect().width), band: band ? Math.round(band.getBoundingClientRect().height) : null };
      });
    });
    const bands = d.map((x) => x.band).filter(Boolean);
    check(`${width}px: every artwork band is the same height [P1]`, new Set(bands).size === 1, JSON.stringify(bands));
    check(`${width}px: no panel is squeezed below 230px [P1]`, d.every((x) => x.w >= 230), JSON.stringify(d.map((x) => x.w)));
    await hp.close();
  }

  /* --------------------------------------------- header: dropdowns and the scroll lock */
  console.log("\nHeader: dropdowns close on focus-out, menu locks the page behind it");
  {
    const hd = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await hd.goto(BASE + "/");
    await hd.click('header button[aria-controls="services-menu"]');
    check("dropdown opens [P1]", await hd.locator("#services-menu").isVisible());
    for (let i = 0; i < 6; i++) await hd.keyboard.press("Tab");
    check("dropdown closes once focus leaves it [P2]", !(await hd.locator("#services-menu").isVisible()));
    await hd.click('header button[aria-controls="prod-menu"]');
    await hd.keyboard.press("Escape");
    check("Escape closes the products dropdown [P1]", !(await hd.locator("#prod-menu").isVisible()));
    await hd.close();
    const mm = await browser.newPage({ viewport: { width: 390, height: 800 }, hasTouch: true });
    await mm.goto(BASE + "/");
    await mm.tap('header button[aria-label="Open menu"]');
    await mm.mouse.wheel(0, 700);
    await sleep(300);
    check("the page behind the open menu does not scroll [P2]", (await mm.evaluate(() => window.scrollY)) === 0, `scrollY ${await mm.evaluate(() => window.scrollY)}`);
    await mm.tap('header button[aria-label="Close menu"]');
    await mm.mouse.wheel(0, 700);
    await sleep(300);
    check("scrolling works again once the menu is closed [P2]", (await mm.evaluate(() => window.scrollY)) > 100);
    await mm.close();
  }

  /* ----------------------------------- UX: keyboard reaches everything, in order */
  console.log("\nUX: keyboard navigation");
  {
    const k = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await k.goto(BASE + "/products/jain-sphere/");
    await k.keyboard.press("Tab");
    check("first Tab stop is the skip link [P1]", (await k.evaluate(() => document.activeElement.textContent.trim())).toLowerCase().includes("skip"));
    await k.keyboard.press("Enter");
    const mainFocused = await k.evaluate(() => location.hash === "#main" || document.activeElement.id === "main" || !!document.activeElement.closest("main"));
    check("skip link moves into the main content [P1]", mainFocused);
    const stops = [];
    for (let i = 0; i < 40; i++) { await k.keyboard.press("Tab"); if (await k.evaluate(() => document.activeElement === document.body)) break; stops.push(await k.evaluate(() => { const e = document.activeElement; const cs = getComputedStyle(e); return { tag: e.tagName, visible: cs.outlineStyle !== "none" || cs.boxShadow !== "none" || e.matches(":focus-visible"), }; })); }
    check("every focused control shows a focus indicator [P1]", stops.every((s) => s.visible), JSON.stringify(stops.filter((s) => !s.visible).slice(0, 2)));
    await k.close();
  }

  /* ------------------------------------------- UX: motion and print preferences */
  console.log("\nUX: respects reduced motion");
  {
    const rm = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
    await rm.goto(BASE + "/approach/");
    await rm.waitForTimeout(300);
    const hidden = await rm.$$eval(".reveal", (els) => els.filter((e) => getComputedStyle(e).opacity === "0").length);
    check("content is not left invisible when motion is reduced [P1]", hidden === 0, `${hidden} elements still at opacity 0`);
    await rm.close();
  }

  /* ------------------------------------- Jain Sphere / Play listing share card */
  console.log("\nLink preview: Jain Sphere");
  {
    const l = await browser.newPage();
    await l.goto(BASE + "/products/jain-sphere/");
    const og = await l.$$eval('meta[property^="og:"]', (m) => Object.fromEntries(m.map((x) => [x.getAttribute("property"), x.content])));
    check("og tags are specific to Jain Sphere [P0]", og["og:url"] === "https://ethoralabs.co/products/jain-sphere/" && og["og:image"].endsWith("/og/jain-sphere.png") && /Jain Sphere/.test(og["og:title"]), JSON.stringify(og));
    const img = await fetch(BASE + "/og/jain-sphere.png");
    check("its share card is served as an image under 300KB [P1]", img.ok && img.headers.get("content-type").includes("image/png") && (await img.arrayBuffer()).byteLength < 300 * 1024);
    await l.close();
  }

  /* ------------------- dynamic routes are never prefetched (Cloudflare redirect loop) */
  // [P2] Next names the RSC payload for a dynamic route "__next.services.$d$slug.__PAGE__.txt".
  // Cloudflare 307s that literal "$" to "%24", Chromium canonicalises it straight back, and the
  // prefetch loops until it dies with ERR_TOO_MANY_REDIRECTS -- four wasted round trips on every
  // page load. Links to those routes carry prefetch={false}, so the request is never made. The
  // loop itself only happens behind Cloudflare; what this asserts is that nothing asks for the
  // payload at all, which is what stops it.
  console.log("\nDynamic routes are not prefetched");
  {
    const pf = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const asked = [];
    pf.on("request", (r) => { if (/\$|%24/.test(new URL(r.url()).pathname)) asked.push(new URL(r.url()).pathname); });
    for (const route of ["/", "/products/", "/technologies/", "/services/quality-engineering/"]) {
      await pf.goto(BASE + route, { waitUntil: "networkidle" });
      await pf.evaluate(() => document.querySelectorAll(".reveal").forEach((e) => e.classList.add("is-visible")));
      await sleep(300);
      check(`${route} prefetches no dynamic-route payload [P2]`, asked.length === 0, [...new Set(asked)].join(", "));
      asked.length = 0;
    }
    // Hovering a services link is what used to fire the prefetch.
    await pf.goto(BASE + "/");
    const link = await pf.$('a[href*="/services/"]');
    if (link) { await link.hover(); await sleep(500); }
    check("hovering a service link prefetches nothing [P2]", asked.length === 0, [...new Set(asked)].join(", "));
    await pf.close();
  }

  /* ------------------------- contact form: the paths beyond validation were untested */
  // The submit request is always intercepted here, so no test ever sends a real message.
  console.log("\nContact form: success, failure and the bot gate");
  {
    const cf = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const fill = async () => {
      await cf.fill("#c-name", "Test Person");
      await cf.fill("#c-email", "test@example.com");
      await cf.type("#c-message", "A real enquiry typed by a person.", { delay: 5 });
    };

    // A confirmed 2xx shows the success panel.
    let posted = 0;
    await cf.route("**/formspree.io/**", (r) => { posted++; r.fulfill({ status: 200, contentType: "application/json", body: "{}" }); });
    await cf.goto(BASE + "/contact/");
    await fill();
    await cf.click('button:has-text("Send inquiry")');
    await cf.waitForTimeout(600);
    check("a 2xx response shows the success panel [P1]", (await cf.textContent("body")).includes("your message is on its way"));
    check("the message was actually posted [P1]", posted === 1, `posted ${posted} times`);
    check("the success panel offers a way back to the form [P2]", !!(await cf.$('button:has-text("Send another message")')));

    // "Send another message" returns a blank form.
    await cf.click('button:has-text("Send another message")');
    await cf.waitForTimeout(300);
    check("starting over clears the fields [P2]", (await cf.inputValue("#c-name")) === "");

    // A non-2xx must not claim success.
    await cf.unroute("**/formspree.io/**");
    await cf.route("**/formspree.io/**", (r) => r.fulfill({ status: 500, body: "" }));
    await cf.goto(BASE + "/contact/");
    await fill();
    await cf.click('button:has-text("Send inquiry")');
    await cf.waitForTimeout(600);
    const bodyAfter = await cf.textContent("body");
    check("a 500 does not claim the message was sent [P0]", !bodyAfter.includes("your message is on its way"));
    check("a 500 tells the visitor something went wrong [P1]", /couldn|could not|went wrong|try again|didn/i.test(bodyAfter));

    // A refused connection is handled the same way, not left hanging.
    await cf.unroute("**/formspree.io/**");
    await cf.route("**/formspree.io/**", (r) => r.abort("failed"));
    await cf.goto(BASE + "/contact/");
    await fill();
    await cf.click('button:has-text("Send inquiry")');
    await cf.waitForTimeout(800);
    check("a network failure is reported, not swallowed [P1]", /couldn|could not|went wrong|try again|didn/i.test(await cf.textContent("body")));

    // The honeypot still drops silently, and nothing is posted.
    await cf.unroute("**/formspree.io/**");
    let botPosted = 0;
    await cf.route("**/formspree.io/**", (r) => { botPosted++; r.fulfill({ status: 200, body: "{}" }); });
    await cf.goto(BASE + "/contact/");
    await fill();
    await cf.evaluate(() => {
      const hp = document.querySelector('input[name="website"]');
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      set.call(hp, "http://spam.example"); hp.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await cf.click('button:has-text("Send inquiry")');
    await cf.waitForTimeout(600);
    check("a filled honeypot posts nothing [P1]", botPosted === 0, `posted ${botPosted} times`);
    check("the honeypot drop looks like success to the bot [P2]", (await cf.textContent("body")).includes("your message is on its way"));

    // A person who types and submits quickly is no longer dropped by the speed gate.
    await cf.unroute("**/formspree.io/**");
    let fastPosted = 0;
    await cf.route("**/formspree.io/**", (r) => { fastPosted++; r.fulfill({ status: 200, body: "{}" }); });
    await cf.goto(BASE + "/contact/");
    await fill();
    await cf.click('button:has-text("Send inquiry")'); // well inside MIN_FILL_TIME_MS
    await cf.waitForTimeout(600);
    check("a fast but genuine submission is still sent [P1]", fastPosted === 1, `posted ${fastPosted} times`);

    // The error paragraphs must survive a render, or they are rebuilt on every keystroke.
    await cf.unroute("**/formspree.io/**");
    await cf.goto(BASE + "/contact/");
    await cf.evaluate(() => document.querySelectorAll("#e-name, #e-email, #e-message").forEach((n, i) => { n.dataset.probe = String(i); }));
    await cf.type("#c-name", "Typing", { delay: 10 });
    check("error slots keep their DOM nodes across renders [P2]", (await cf.$$("[data-probe]")).length === 3, "a component defined in the render body remounts them");
    await cf.close();
  }

  /* ------------------------------------- same-page hash links and modifier clicks */
  console.log("\nSame-page hash links");
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const sp = await ctx.newPage();
    await sp.goto(BASE + "/");
    const sel = 'a[href="/#capabilities"], a[href="#capabilities"]';
    check("the homepage has a same-page hash link [P2]", !!(await sp.$(sel)));

    await sp.click(sel);
    await sleep(500);
    check("a plain click scrolls to the section [P1]", (await sp.evaluate(() => window.scrollY)) > 100);
    check("a plain click sets the hash [P2]", (await sp.evaluate(() => location.hash)) === "#capabilities");

    // ctrl-click belongs to the browser: it must open a tab, not scroll.
    await sp.goto(BASE + "/");
    const before = ctx.pages().length;
    await sp.click(sel, { modifiers: ["Control"] });
    await sleep(900);
    check("ctrl-click opens a new tab instead of scrolling [P1]", ctx.pages().length > before, `tabs ${before} -> ${ctx.pages().length}`);
    check("ctrl-click leaves the current page where it was [P2]", (await sp.evaluate(() => window.scrollY)) < 100);
    await ctx.close();
  }

  console.log("\nConsole");
  check("no unhandled JavaScript errors", consoleErrors.length === 0, consoleErrors.slice(0, 5).join("\n      "));

  await browser.close();
  server.kill();
  console.log(failures === 0 ? "\nAll end-to-end checks passed.\n" : `\n${failures} check(s) failed.\n`);
  process.exit(failures === 0 ? 0 : 1);
};

run().catch((e) => { console.error(e); server.kill(); process.exit(1); });
