import type { MetadataRoute } from "next";
import { services } from "@/lib/services";
import { openSource, products } from "@/lib/products";

const BASE = "https://ethoralabs.co";

export const dynamic = "force-static";

/**
 * When each page's content last actually changed, as a plain YYYY-MM-DD date.
 *
 * This used to be `new Date()` at build time, which told crawlers that all thirteen pages
 * had changed every time anyone rebuilt the site -- including rebuilds that changed nothing
 * a reader would notice. A lastmod that always says "just now" is one search engines learn
 * to ignore, which costs the signal on the occasions when a page really has changed.
 *
 * These are maintained by hand, because "the content changed" is a judgement no file
 * timestamp makes for us: adding prefetch={false} to a link touches a page's source without
 * changing a word on it. Update the entry for a page when you change what it says. A date
 * that is a little stale is still worth far more than one that is always today.
 */
const LAST_MODIFIED: Record<string, string> = {
  "/": "2026-12-07",
  "/approach/": "2026-12-06",
  "/technologies/": "2026-12-07",
  "/products/": "2026-12-07",
  "/products/culprit/": "2026-12-16",
  "/products/recurr/": "2026-12-16",
  "/products/terminalquest/": "2026-12-16",
  "/products/jain-sphere/": "2026-12-16",
  "/about/": "2026-12-03",
  "/contact/": "2026-12-07",
  ...Object.fromEntries(services.map((s) => [`/services/${s.slug}/`, "2026-12-07"])),
};

/** Fails the build rather than quietly emitting a page with no date, or today's. */
function lastModified(path: string): string {
  const d = LAST_MODIFIED[path];
  if (!d) throw new Error(`sitemap: no lastModified for ${path} -- add one to LAST_MODIFIED.`);
  return d;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const entry = (path: string, changeFrequency: "monthly" | "yearly", priority: number) =>
    ({ url: `${BASE}${path}`, lastModified: lastModified(path), changeFrequency, priority });

  return [
    entry("/", "monthly", 1),
    entry("/approach/", "yearly", 0.7),
    entry("/technologies/", "monthly", 0.7),
    ...services.map((s) => entry(`/services/${s.slug}/`, "monthly", 0.8)),
    entry("/products/", "monthly", 0.8),
    ...products.map((p) => entry(`/products/${p.slug}/`, "monthly", 0.7)),
    // TerminalQuest sits outside `products` (it is open source, not one of ours to sell),
    // so mapping over that array alone left its page -- indexable, linked and canonical --
    // out of the sitemap entirely. It is listed here explicitly.
    entry(`/products/${openSource.slug}/`, "yearly", 0.6),
    entry("/about/", "yearly", 0.7),
    entry("/contact/", "yearly", 0.7),
  ];
}
