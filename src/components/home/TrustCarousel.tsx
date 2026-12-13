"use client";

import { useState } from "react";
import { ArrowRight } from "@/components/site/Icons";

export type Slide = { title: string; body: string; chips: { label: string; href?: string }[]; coin: { big: string; small: string } };

/* The reference's dark carousel: text and chips left, the glowing coin right, round arrows at the sides, dots below. */
export function TrustCarousel({ slides }: { slides: Slide[] }) {
  const [i, setI] = useState(0);
  const s = slides[i];
  const go = (d: number) => setI((v) => (v + d + slides.length) % slides.length);
  return (
    <div className="relative lg:px-20" data-testid="trust-carousel">
      <div key={i} className="cs-fade-enter grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
        <div className="min-w-0">
          <h2 className="cs-h2xl">{s.title}</h2>
          <p className="mt-6 max-w-[620px] text-[18px] leading-8 text-white/80 md:text-[20px]">{s.body}</p>
          <div className="mt-8 flex flex-wrap gap-2">
            {s.chips.map((c) =>
              c.href ? (
                <a key={c.label} href={c.href} target="_blank" rel="noreferrer" className="cs-chip hover:border-white">
                  {c.label}
                </a>
              ) : (
                <span key={c.label} className="cs-chip">
                  {c.label}
                </span>
              ),
            )}
          </div>
          <div className="mt-10 flex flex-wrap gap-4">
            <a href="/method" className="cs-btn cs-btn-light">
              How a reading is built
            </a>
            <a href="/pools" className="cs-btn cs-btn-outline">
              See the pools <ArrowRight size={16} />
            </a>
          </div>
        </div>
        <div className="relative grid place-items-center py-6">
          <div className="relative">
            <div className="cs-halo" />
            <div className="cs-coin">
              <div className="text-center">
                <p className="cs-num text-[40px] font-light leading-none md:text-[48px]">{s.coin.big}</p>
                <p className="mt-3 max-w-[200px] text-[13px] leading-5 text-white/70">{s.coin.small}</p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <button type="button" className="cs-round absolute left-0 top-1/2 hidden -translate-y-1/2 lg:inline-grid" aria-label="Previous" onClick={() => go(-1)} data-testid="trust-prev">
        <ArrowRight size={18} className="rotate-180" />
      </button>
      <button type="button" className="cs-round absolute right-0 top-1/2 hidden -translate-y-1/2 lg:inline-grid" aria-label="Next" onClick={() => go(1)} data-testid="trust-next">
        <ArrowRight size={18} />
      </button>
      <div className="mt-10 flex items-center justify-center gap-6">
        <button type="button" className="cs-round border border-white/20 lg:hidden" aria-label="Previous slide" onClick={() => go(-1)}>
          <ArrowRight size={16} className="rotate-180" />
        </button>
        <div className="cs-dots flex items-center gap-2">
          {slides.map((x, k) => (
            <button key={x.title} type="button" aria-label={`Slide ${k + 1}`} aria-current={k === i ? "true" : undefined} onClick={() => setI(k)} />
          ))}
        </div>
        <button type="button" className="cs-round border border-white/20 lg:hidden" aria-label="Next slide" onClick={() => go(1)}>
          <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}
