import type { Metadata } from "next";

const BASE = "https://ethoralabs.co";

/**
 * Open Graph + Twitter tags for one page: what WhatsApp, LinkedIn, Slack and iMessage
 * read to draw a link preview. `path` is the page's own canonical path (with trailing
 * slash) and `card` an id from scripts/og-cards.mjs, which renders the image. A page
 * that sets openGraph replaces the layout's wholesale rather than merging with it, so
 * every page must call this -- otherwise it shares the homepage's title and URL.
 */
export function share({ path, title, description, card }: { path: string; title: string; description: string; card: string }): Pick<Metadata, "openGraph" | "twitter"> {
  const image = card === "home" ? "/og.png" : `/og/${card}.png`;
  return {
    openGraph: { title, description, url: `${BASE}${path}`, siteName: "Ethora Labs", locale: "en_IN", type: "website", images: [{ url: image, width: 1200, height: 630, alt: title }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
