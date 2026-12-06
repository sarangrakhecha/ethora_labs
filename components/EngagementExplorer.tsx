"use client";
import { useState } from "react";
import { Icon } from "./Icons";
import { noWidow } from "@/lib/typography";

export type EngagementStep = {
  icon: string; title: string; body: string; deliverable: string; ai: string; check: string;
};

/**
 * The six steps of an engagement as a stepper you can walk through. Each step shows what
 * we do and what you get; a switch layers on where AI helps at that step and the human
 * check that stays in place -- so AI is shown as a tool inside the process, not a claim.
 */
export default function EngagementExplorer({ steps }: { steps: readonly EngagementStep[] }) {
  const [i, setI] = useState(0);
  const [ai, setAi] = useState(false);
  const s = steps[i];
  const progress = (i / (steps.length - 1)) * 100;

  return (
    <div>
      <div role="tablist" aria-label="Engagement steps" className="relative grid grid-cols-3 gap-y-6 sm:grid-cols-6">
        {/* Track and fill: the line advances as you move through the steps. */}
        <span className="absolute left-[8.33%] right-[8.33%] top-7 hidden h-px bg-ivory/15 sm:block" aria-hidden="true" />
        <span className="absolute left-[8.33%] top-7 hidden h-px bg-gold transition-[width] duration-500 sm:block" style={{ width: `${progress * 0.8333}%` }} aria-hidden="true" />
        {steps.map((st, n) => (
          <button key={st.title} type="button" role="tab" id={`eng-tab-${n}`} aria-selected={n === i} aria-controls="eng-panel"
            onClick={() => setI(n)}
            className="group relative z-10 flex flex-col items-center gap-2 text-center focus-visible:outline-none">
            <span className={`flex h-14 w-14 items-center justify-center rounded-full border transition-colors group-focus-visible:ring-2 group-focus-visible:ring-gold ${
              n === i ? "border-gold bg-gold text-navy-deep" : n < i ? "border-gold/70 bg-navy text-gold" : "border-ivory/25 bg-navy text-muted-dark group-hover:border-gold/60"
            }`}>
              <Icon name={st.icon} className="h-6 w-6" />
            </span>
            <span className={`text-sm ${n === i ? "font-medium text-ivory" : "text-muted-dark"}`}>
              <span className="text-gold">{n + 1}</span> {st.title}
            </span>
          </button>
        ))}
      </div>

      <div id="eng-panel" role="tabpanel" aria-labelledby={`eng-tab-${i}`} className="mt-10 rounded-xl border border-ivory/15 bg-navy-deep p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <h3 className="font-serif text-2xl sm:text-3xl">{s.title}</h3>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <span className={ai ? "text-gold" : "text-muted-dark"}>Show where AI helps</span>
            <button type="button" role="switch" aria-checked={ai} onClick={() => setAi(!ai)}
              className={`relative h-6 w-11 rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-gold ${ai ? "border-gold bg-gold/90" : "border-ivory/30 bg-navy"}`}>
              <span className={`absolute top-0.5 h-4.5 w-4.5 rounded-full transition-all ${ai ? "left-[1.375rem] bg-navy-deep" : "left-0.5 bg-ivory/70"}`} style={{ height: "1.125rem", width: "1.125rem" }} />
            </button>
          </label>
        </div>
        <div className="mt-5 grid gap-6 md:grid-cols-2">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-slate">What we do</p>
            <p className="mt-2 leading-relaxed text-ivory">{noWidow(s.body)}</p>
          </div>
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-slate">What you get</p>
            <p className="mt-2 leading-relaxed text-ivory">{noWidow(s.deliverable)}</p>
          </div>
        </div>
        {ai && (
          <div className="mt-6 grid gap-6 rounded-lg border border-gold/30 bg-gold/[0.06] p-5 md:grid-cols-2">
            <div>
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-gold"><Icon name="bolt" className="h-4 w-4" /> With AI</p>
              <p className="mt-2 leading-relaxed text-ivory">{noWidow(s.ai)}</p>
            </div>
            <div>
              <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-gold"><Icon name="shield" className="h-4 w-4" /> Human check</p>
              <p className="mt-2 leading-relaxed text-ivory">{noWidow(s.check)}</p>
            </div>
          </div>
        )}
        <div className="mt-6 flex items-center justify-between text-sm">
          <button type="button" onClick={() => setI(Math.max(0, i - 1))} disabled={i === 0} className="min-h-11 px-2 text-gold underline-offset-4 hover:underline disabled:opacity-30">Previous</button>
          <button type="button" onClick={() => setI(Math.min(steps.length - 1, i + 1))} disabled={i === steps.length - 1} className="min-h-11 px-2 text-gold underline-offset-4 hover:underline disabled:opacity-30">Next step</button>
        </div>
      </div>
    </div>
  );
}
