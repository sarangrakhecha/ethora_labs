import type { Metadata } from "next";
import { share } from "@/lib/share";
import Link from "next/link";
import { stages } from "@/lib/content";
import { noWidow } from "@/lib/typography";
import PageHero, { CtaBand } from "@/components/PageHero";
import Reveal from "@/components/Reveal";
import { Icon } from "@/components/Icons";

// How an engagement runs, end to end. Complements the four stages above: those are
// how we think about a problem; this is the order things happen when we work with you.
const engagement = [
  { icon: "target", title: "Understand", body: "Go beyond the brief to the product, the constraints and what the business actually needs." },
  { icon: "pen", title: "Shape", body: "Design the solution around reliability, security and long-term maintainability." },
  { icon: "layers", title: "Plan", body: "Break the work into tasks, map the dependencies and agree realistic milestones." },
  { icon: "code", title: "Build", body: "Disciplined engineering, with code review and tests written alongside the code." },
  { icon: "shield", title: "Test", body: "Automated checks and real-world scenarios, run continuously rather than at the end." },
  { icon: "loop", title: "Evolve", body: "Refine and improve as your product and your needs change." },
] as const;

const principles = [
  { title: "Engineering first", body: "Effort goes to the parts of the system that matter most." },
  { title: "Continuous alignment", body: "Decisions are guided by your business priorities, not ours." },
  { title: "Honest trade-offs", body: "We say what a choice costs, not just what it gains." },
  { title: "Learning-driven", body: "What we learn on one stage feeds straight into the next." },
] as const;

const title = "Ethora Labs | Our Approach";
const description = "A problem-first, engineering-led approach to software: how Ethora Labs moves from an unclear problem to a working, reliable system.";

export const metadata: Metadata = {
  title, description,
  alternates: { canonical: "https://ethoralabs.co/approach/" },
  ...share({ path: "/approach/", title, description, card: "approach" }),
};

export default function ApproachPage() {
  return (
    <>
      <PageHero
        breadcrumb={[{ label: "Home", href: "/" }]}
        breadcrumbCurrent="Approach"
        eyebrow="Approach"
        title="Good engineering starts with the right decisions."
        intro="We don't start with a technology choice or a deadline — we start with the problem itself. Every engagement moves through the same four stages below, each one feeding evidence into the next, so decisions stay grounded in what we've actually learned rather than what we assumed at the start."
      />

      <section className="on-light bg-ivory text-ink">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <div className="mb-10 flex items-center gap-4">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-gold-deep font-serif text-xl text-ivory" aria-hidden="true">1</span>
            <h2 className="font-serif text-3xl sm:text-4xl">How we think</h2>
          </div>
          {/* Equal-height rows for every step but the last, so the circles stay evenly
              spaced even when one description wraps to an extra line. */}
          <ol className="grid" style={{ gridTemplateRows: `repeat(${stages.length - 1}, 1fr) auto` }}>
            {stages.map((s, i) => {
              const last = i === stages.length - 1;
              return (
                <li key={s.id} className="grid grid-cols-[2.5rem_1fr] gap-x-5 sm:grid-cols-[3rem_1fr] sm:gap-x-8">
                  <div className="flex flex-col items-center" aria-hidden="true">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold-deep bg-ivory font-serif text-lg text-gold-deep sm:h-12 sm:w-12 sm:text-xl">{i + 1}</span>
                    {!last && <span className="w-px flex-1 bg-gold-deep/40" />}
                  </div>
                  <Reveal className={last ? "" : "pb-12"}>
                    <div className="grid gap-2 md:grid-cols-[14rem_1fr] md:gap-10">
                      <div>
                        <h2 className="font-serif text-3xl leading-tight">{s.title}</h2>
                        <p className="mt-1 text-sm font-medium text-gold-deep">{noWidow(s.short)}</p>
                      </div>
                      <div className="max-w-2xl">
                        <p className="leading-relaxed text-ink">{noWidow(s.long)}</p>
                        <p className="mt-3 leading-relaxed text-muted-light">{noWidow(s.detail)}</p>
                        {/* Concrete and scannable, rather than one more paragraph of prose. */}
                        <ul className="mt-4 space-y-2.5">
                          {s.points.map((point) => (
                            <li key={point} className="flex gap-3 leading-relaxed text-muted-light">
                              <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-deep" aria-hidden="true" />
                              {noWidow(point)}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </Reveal>
                </li>
              );
            })}
          </ol>
          <p className="mt-10 border-t border-gold-deep/30 pt-6 text-muted-light">
            See how this plays out across a specific engagement on our{" "}
            <Link href="/#capabilities" className="text-gold-deep underline underline-offset-4">capability pages</Link>.
          </p>
        </div>
      </section>

      <section className="bg-navy">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-20 lg:px-8">
          <Reveal>
            <div className="flex items-center gap-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-md bg-gold font-serif text-xl text-navy-deep" aria-hidden="true">2</span>
              <h2 className="font-serif text-3xl sm:text-4xl">How we work with you</h2>
            </div>
            <p className="mt-5 max-w-2xl leading-relaxed text-muted-dark">
              {noWidow("Once we start, we work as an extension of your team: aligned on your goals, and sharing ownership of the outcome.")}
            </p>
          </Reveal>

          {/* Connected steps: a line runs behind the icons on wide screens; stacked on small ones. */}
          <Reveal delay={80}>
            <ol className="relative mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-6 lg:gap-4">
              <span className="absolute left-[8.33%] right-[8.33%] top-7 hidden h-px bg-gold/30 lg:block" aria-hidden="true" />
              {engagement.map((e, i) => (
                <li key={e.title} className="relative flex items-start gap-4 sm:flex-col sm:items-center sm:gap-0 sm:text-center">
                  <span className="relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-gold/60 bg-navy text-gold">
                    <Icon name={e.icon} className="h-6 w-6" />
                  </span>
                  <div className="sm:mt-4">
                    <p className="text-sm font-medium text-gold">{i + 1}</p>
                    <h3 className="font-serif text-xl">{e.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-dark sm:px-1">{noWidow(e.body)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Reveal>

          <Reveal delay={120} className="mt-16">
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-slate">What makes this effective</p>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {principles.map((x) => (
                <li key={x.title} className="rounded-lg border border-ivory/15 p-5">
                  <h3 className="font-medium">{x.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-dark">{noWidow(x.body)}</p>
                </li>
              ))}
            </ul>
            <p className="mt-8 rounded-lg border border-gold/30 bg-navy-deep px-6 py-5 text-center font-serif text-xl sm:text-2xl">
              We aim to build systems that stay <em className="text-gold">reliable</em>, <em className="text-gold">maintainable</em> and <em className="text-gold">relevant</em> over time.
            </p>
          </Reveal>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
