/**
 * Share-card generator: one branded 1200x630 image per page, used for the link preview
 * WhatsApp, LinkedIn, Slack, iMessage and X draw when someone pastes an ethoralabs.co URL.
 *
 *   npm run og           regenerates public/og.png and public/og/*.png
 *
 * To add or change a card, edit CARDS below and re-run. A page picks its card by id via
 * share() in lib/share.ts. The text here is share-card copy, deliberately short; it does
 * not need to match the page word for word, but should say the same thing.
 *
 * Keep each PNG well under WhatsApp's ~300KB preview limit; the script fails if one is not.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Playwright ships with the environment rather than as a project dependency.
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const assets = join(root, "scripts", "og");
const MAX_BYTES = 300 * 1024;

// id -> file. "home" is the sitewide default and keeps its long-standing /og.png path.
export const CARDS = [
  { id: "home", file: "og.png", title: "Every great product starts with a question.", accent: "What if it could work better?", foot: "Software engineering · Quality · Test automation" },
  { id: "about", eyebrow: "About", title: "We design, build, test, and ship software.", foot: "An engineering-led technology consultancy" },
  { id: "approach", eyebrow: "Approach", title: "Good engineering starts with the right decisions.", foot: "Design · Build · Verify · Improve" },
  { id: "technologies", eyebrow: "Technologies", title: "The right technology.", accent: "For the right problem.", foot: "The stack we genuinely work with" },
  { id: "contact", eyebrow: "Contact", title: "Let’s start a conversation.", accent: "Tell us about the problem.", foot: "hello@ethoralabs.co" },
  { id: "products", eyebrow: "Products", title: "We don’t just solve problems.", accent: "We build what we wish existed.", foot: "Culprit · Recurr · Jain Sphere · TerminalQuest" },
  { id: "culprit", eyebrow: "Chrome extension", title: "Culprit", accent: "Every failure leaves a clue.", foot: "A product by Ethora Labs" },
  { id: "recurr", eyebrow: "Renewal management", title: "Recurr", accent: "Know what’s renewing. Decide before it does.", foot: "A product by Ethora Labs · recurr.fyi" },
  { id: "jain-sphere", eyebrow: "Android app", title: "Jain Sphere", accent: "Daily Jain practice, in your pocket.", foot: "A product by Ethora Labs · Google Play" },
  { id: "terminalquest", eyebrow: "Open source", title: "TerminalQuest", accent: "Learn the terminal by saving a ship.", foot: "Free, open source, by Ethora Labs" },
  { id: "software-engineering", eyebrow: "Software Engineering", title: "Software built around your business.", accent: "Not the other way around.", foot: "Applications, APIs and integrations" },
  { id: "quality-engineering", eyebrow: "Quality Engineering", title: "Find what matters.", accent: "Before it becomes a problem.", foot: "Testing strategy and release confidence" },
  { id: "test-automation", eyebrow: "Test Automation & CI/CD", title: "Automation that helps teams move forward.", foot: "Automation frameworks and pipelines" },
  { id: "innovation", eyebrow: "Engineering & Innovation", title: "Explore the idea.", accent: "Validate the possibility.", foot: "Prototyping and technical exploration" },
];

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
// Embedded as data URIs: a page set via setContent() cannot load file:// fonts.
const font = (name) => `data:font/woff2;base64,${readFileSync(join(assets, "fonts", name)).toString("base64")}`;
const symbol = readFileSync(join(assets, "symbol.svg"), "utf8").replace("<svg ", '<svg width="58" height="62" ');

// Shorter titles get larger type. A title with a second (gold) line steps down sooner,
// so title + accent + footer never crowd each other.
const titleSize = (c) => (c.title.length <= 18 ? 118 : c.accent && c.title.length > 28 ? 72 : c.title.length <= 40 ? 86 : 74);

const html = (c) => `<!doctype html><html><head><meta charset="utf-8"><style>
@font-face{font-family:IS;font-style:normal;src:url(${font("instrument-serif.woff2")})}
@font-face{font-family:IS;font-style:italic;src:url(${font("instrument-serif-italic.woff2")})}
@font-face{font-family:DM;font-weight:100 1000;src:url(${font("dm-sans.woff2")})}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;position:relative;overflow:hidden;background:#101c2a;color:#f6f3ec;font-family:DM,sans-serif}
.glow{position:absolute;inset:0;background:radial-gradient(circle at 92% 108%,rgba(196,167,122,.20),transparent 52%)}
.br{position:absolute;width:44px;height:44px;border:0 solid rgba(196,167,122,.32)}
.tl{left:40px;top:40px;border-left-width:1px;border-top-width:1px}.tr{right:40px;top:40px;border-right-width:1px;border-top-width:1px}
.bl{left:40px;bottom:40px;border-left-width:1px;border-bottom-width:1px}.brr{right:40px;bottom:40px;border-right-width:1px;border-bottom-width:1px}
.brand{position:absolute;left:92px;top:78px;display:flex;align-items:center;gap:20px;font-size:23px;font-weight:500;letter-spacing:.3em}
.brand b{color:#c4a77a;font-weight:500}
.main{position:absolute;left:92px;right:92px;top:196px}
.eyebrow{font-size:21px;font-weight:500;letter-spacing:.3em;text-transform:uppercase;color:#c4a77a;margin-bottom:22px}
.rule{width:64px;height:1px;background:#c4a77a;margin-bottom:26px}
h1{font:400 ${titleSize(c)}px/1.06 IS,serif;letter-spacing:-.005em}
h1 em{display:block;margin-top:6px;font-style:italic;color:#c4a77a;font-size:${c.title.length <= 18 ? 56 : 58}px;line-height:1.12}
.foot{position:absolute;left:92px;right:92px;bottom:78px;display:flex;justify-content:space-between;font-size:24px;color:#b4bfc6}
.foot span:last-child{color:#83929b;letter-spacing:.04em}
</style></head><body>
<div class="glow"></div><i class="br tl"></i><i class="br tr"></i><i class="br bl"></i><i class="br brr"></i>
<div class="brand">${symbol}<span>ETHORA <b>LABS</b></span></div>
<div class="main">${c.eyebrow ? `<div class="eyebrow">${esc(c.eyebrow)}</div>` : ""}<div class="rule"></div>
<h1>${esc(c.title)}${c.accent ? `<em>${esc(c.accent)}</em>` : ""}</h1></div>
<div class="foot"><span>${esc(c.foot)}</span><span>ethoralabs.co</span></div>
</body></html>`;

const only = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
mkdirSync(join(root, "public", "og"), { recursive: true });
let failed = 0;
for (const c of CARDS) {
  if (only.length && !only.includes(c.id)) continue;
  await page.setContent(html(c), { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  const out = join(root, "public", c.file ?? `og/${c.id}.png`);
  await page.screenshot({ path: out });
  const kb = Math.round(statSync(out).size / 1024);
  const bad = statSync(out).size > MAX_BYTES;
  if (bad) failed++;
  console.log(`${bad ? "TOO BIG " : "ok      "}${c.id.padEnd(22)} ${kb}KB  ${out.replace(root + "/", "")}`);
}
await browser.close();
process.exit(failed ? 1 : 0);
