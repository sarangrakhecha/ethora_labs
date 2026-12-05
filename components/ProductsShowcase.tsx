import { products } from "@/lib/products";
import Reveal from "./Reveal";
import ExpandingPanels, { type Panel } from "./ExpandingPanels";

const panels: Panel[] = [
  ...products.map((p) => ({
    key: p.slug,
    icon: p.slug === "culprit" ? "target" : p.slug === "recurr" ? "loop" : "phone",
    art: p.art,
    title: p.name,
    subtitle: p.tagline,
    detail: p.summary,
    chip: { label: p.status.available ? "Available" : "In development", highlight: p.status.available },
    href: `/products/${p.slug}`,
    cta: `About ${p.name}`,
  })),
  {
    key: "view-all",
    icon: "layers",
    title: "Why we build",
    subtitle: "Our product philosophy.",
    detail: "Why Ethora builds products alongside consulting, how we think about what's worth building, and what we've made so far.",
    href: "/products",
    cta: "See our philosophy",
  },
];

/** Products showcase for the home page. Consulting stays in its own sections. */
export default function ProductsShowcase() {
  return (
    <section id="products" className="bg-navy-deep">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24 lg:px-8">
        <Reveal>
          <h2 className="font-serif text-4xl sm:text-5xl">Our Products</h2>
          <span className="gold-rule mt-5" />
          <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-dark">
            Beyond consulting, we build and maintain our own products.
          </p>
        </Reveal>

        <Reveal delay={80} className="mt-12 block">
          <ExpandingPanels heightClass="xl:h-[36rem]" panels={panels} />
        </Reveal>
      </div>
    </section>
  );
}
