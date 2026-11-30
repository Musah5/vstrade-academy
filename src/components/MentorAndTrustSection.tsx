import React, { useState } from 'react';
import { Award, Compass, Handshake, ShieldCheck, TrendingUp } from 'lucide-react';
import { DEFAULT_MENTOR_IMAGE } from '../defaults';
import type { SiteConfig } from '../types';
import { Reveal } from './Reveal';

interface MentorAndTrustSectionProps {
  cfg: SiteConfig;
}

export const MentorAndTrustSection: React.FC<MentorAndTrustSectionProps> = ({ cfg }) => {
  const [imgError, setImgError] = useState(false);
  const mentorSrc = cfg.mentorPhoto || DEFAULT_MENTOR_IMAGE;

  return (
    <>
      {cfg.show.trust && (
        <section id="trust" className="py-14 border-b border-black/10 dark:border-white/10 bg-[#ECEFF3] dark:bg-[#0D1016]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              {cfg.stats.map((st, idx) => (
                <Reveal key={idx} delayMs={idx * 90}>
                  <div className="vrs-card-lift rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 text-center sm:text-left">
                    <div className="font-mono-num text-2xl sm:text-3xl font-extrabold text-[#9A7412] dark:text-[#D4AF37]">
                      {st.value}
                    </div>
                    <div className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 mt-1.5">
                      {st.label}
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
            {cfg.mediaText && (
              <Reveal delayMs={220}>
                <p className="text-center text-xs font-medium tracking-wide uppercase text-slate-500 dark:text-slate-400 mt-8">
                  {cfg.mediaText}
                </p>
              </Reveal>
            )}
          </div>
        </section>
      )}

      {cfg.show.mentor && (
        <section id="mentor" className="py-16 sm:py-24 border-b border-black/10 dark:border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              {/* 3:4 Portrait with Caption Overlay */}
              <Reveal className="lg:col-span-5">
                <div className="aspect-[3/4] max-w-md mx-auto overflow-hidden rounded-2xl border border-black/10 dark:border-white/15 bg-[#0D1117] relative shadow-2xl">
                  {!imgError ? (
                    <img
                      src={mentorSrc}
                      alt={cfg.founderName}
                      referrerPolicy="no-referrer"
                      onError={() => setImgError(true)}
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center bg-[radial-gradient(circle_at_50%_30%,rgba(212,175,55,0.22),transparent_65%),linear-gradient(180deg,#121720,#090B0E)] p-8 text-center">
                      <span className="font-display text-4xl font-extrabold text-[#D4AF37]">
                        {(cfg.founderName || 'VRS').slice(0, 3).toUpperCase()}
                      </span>
                      <span className="text-xs uppercase tracking-widest text-slate-400 mt-2">
                        {cfg.founderName}
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-4 pt-8 pb-3.5">
                    <span className="block font-mono-num text-[10px] uppercase tracking-[0.16em] text-[#D4AF37]">
                      {cfg.founderName} &middot; Lead Market Strategist
                    </span>
                  </div>
                </div>
              </Reveal>

              {/* Narrative Column with Original Credential Badges & Left-Border Story Blocks */}
              <Reveal delayMs={120} className="lg:col-span-7 space-y-6">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                    Meet the Mentor
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#11141B] dark:text-white mt-2 [text-wrap:balance]">
                    Learn Directly From a Disciplined Market Strategist.
                  </h2>
                  <p className="text-sm font-semibold text-[#D4AF37] mt-1.5">
                    {cfg.founderName} &mdash; {cfg.founderTitle}
                  </p>
                  <p className="mt-4 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                    {cfg.founderBio}
                  </p>
                </div>

                {/* Mentor Credentials */}
                <div className="flex flex-wrap gap-2.5">
                  {[
                    { icon: Compass, label: 'Rule-Based Strategy' },
                    { icon: ShieldCheck, label: 'Risk Management First' },
                    { icon: Handshake, label: '1-on-1 Guidance' },
                  ].map((b) => {
                    const BIcon = b.icon;
                    return (
                      <span
                        key={b.label}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-black/10 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] text-xs font-semibold text-[#11141B] dark:text-slate-100"
                      >
                        <BIcon className="w-3.5 h-3.5 text-[#9A7412] dark:text-[#D4AF37]" />
                        {b.label}
                      </span>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
                  {[
                    {
                      num: '01',
                      icon: TrendingUp,
                      heading: 'Early Struggle',
                      body: cfg.storyStruggle,
                      highlight: false,
                    },
                    {
                      num: '02',
                      icon: ShieldCheck,
                      heading: 'Breakthrough',
                      body: cfg.storyBreakthrough,
                      highlight: false,
                    },
                    {
                      num: '03',
                      icon: Award,
                      heading: 'Execution Rulebook',
                      body: cfg.storyPhilosophy,
                      highlight: true,
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.heading}
                        className={`vrs-card-lift rounded-xl border p-4 space-y-2.5 ${
                          card.highlight
                            ? 'border-[#D4AF37]/45 bg-[#F6F4EC] dark:bg-[#121720]'
                            : 'border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-[#9A7412] dark:text-[#D4AF37]">
                          <span className="flex items-center gap-2">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{card.heading}</span>
                          </span>
                          <span className="font-mono-num text-[11px] text-slate-400">
                            {card.num}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {card.body}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </Reveal>
            </div>
          </div>
        </section>
      )}
    </>
  );
};
