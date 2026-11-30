import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  GraduationCap,
  HeadphonesIcon,
  Shield,
} from 'lucide-react';
import { DEFAULT_HERO_IMAGE } from '../defaults';
import type { AppRoute, HeroSlide, SiteConfig } from '../types';
import { fmtUSD } from '../utils/format';

interface HeroSectionProps {
  cfg: SiteConfig;
  slides: HeroSlide[];
  isLoggedIn?: boolean;
  onNavigate: (route: AppRoute, sectionId?: string) => void;
  onSelectClass: (classId: string) => void;
}

const LEARNING_PATH_MODULES = [
  { title: 'Market structure basics', status: 'Included', state: 'done' as const },
  { title: 'Reading candlesticks', status: 'Included', state: 'done' as const },
  { title: 'Risk and position sizing', status: 'Included', state: 'done' as const },
  { title: 'Building a trade plan', status: 'Included', state: 'done' as const },
  { title: 'Journaling and review', status: 'Included', state: 'done' as const },
];

function renderFormattedHeroTitle(raw: string): React.ReactNode {
  const parts = raw.split(/(\*[^*]+\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <span key={idx} className="text-[#D4AF37]">
          {part.slice(1, -1)}
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  cfg,
  slides,
  isLoggedIn = false,
  onNavigate,
  onSelectClass,
}) => {
  const activeSlides = slides.filter((s) => s.active && s.src);
  const gallery = activeSlides.length > 0 ? activeSlides.map((s) => s.src) : [DEFAULT_HERO_IMAGE];

  const [idx, setIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [cardTab, setCardTab] = useState<'path' | 'tracks'>('path');
  const [progressReady, setProgressReady] = useState(false);

  useEffect(() => {
    const t = window.setTimeout(() => setProgressReady(true), 220);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    setImgFailed(false);
  }, [idx, gallery.length]);

  useEffect(() => {
    if (gallery.length <= 1) return;
    const ms = Math.max(3, Number(cfg.hero.slideIntervalSec || 6)) * 1000;
    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % gallery.length);
    }, ms);
    return () => window.clearInterval(timer);
  }, [gallery.length, cfg.hero.slideIntervalSec]);

  const currentSrc = gallery[idx % gallery.length] || DEFAULT_HERO_IMAGE;
  const overlayAlpha = Math.min(0.84, Math.max(0.35, Number(cfg.hero.overlayOpacity ?? 0.68)));

  return (
    <section
      id="top"
      className="border-b border-black/10 dark:border-white/10 bg-[#080A0E] text-white"
    >
      {/* Full-Bleed Background Picture Banner */}
      <div className="relative overflow-hidden min-h-[540px] sm:min-h-[600px] lg:min-h-[650px] flex items-center">
        {!imgFailed ? (
          <img
            src={currentSrc}
            alt="VRSTRADE Mentorship & Live Market Execution"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-1000"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(circle_at_75%_25%,rgba(232,185,63,0.20),transparent_50%),radial-gradient(circle_at_20%_80%,rgba(34,230,184,0.12),transparent_45%),linear-gradient(135deg,#080A0E_0%,#12161B_100%)]"
          />
        )}

        {/* Measured Directional Contrast Scrim */}
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{
            background: `linear-gradient(95deg, rgba(8,10,14,${Math.min(0.92, overlayAlpha + 0.16)}) 0%, rgba(8,10,14,${Math.max(0.45, overlayAlpha - 0.08)}) 48%, rgba(8,10,14,0.16) 100%), linear-gradient(180deg, rgba(8,10,14,0.22) 0%, transparent 45%, rgba(8,10,14,0.68) 100%)`,
          }}
        />

        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 py-16 sm:py-24">
          <div className="max-w-2xl">
            <p className="hero-anim hero-delay-1 text-xs font-semibold uppercase tracking-[0.22em] text-[#E8B93F] mb-4">
              {cfg.hero.eyebrow}
            </p>
            <h1 className="hero-anim hero-delay-2 font-display text-[clamp(2.2rem,4.6vw,3.5rem)] font-extrabold tracking-tight leading-[1.06] text-white [text-wrap:balance] drop-shadow-sm">
              {renderFormattedHeroTitle(cfg.hero.title)}
            </h1>
            <p className="hero-anim hero-delay-3 mt-5 text-base sm:text-lg text-slate-200 leading-relaxed max-w-xl drop-shadow-sm">
              {cfg.hero.subtitle}
            </p>

            <div className="hero-anim hero-delay-4 mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={() => onNavigate('enroll')}
                className="vrs-btn-primary h-12 px-7 text-sm"
              >
                {cfg.hero.ctaLabel || 'Enroll in Mentorship'}
                <ArrowRight className="w-4 h-4" />
              </button>

              {cfg.show.usdt && cfg.usdt.enabled && (
                <button
                  type="button"
                  onClick={() => onNavigate('home', 'usdt')}
                  className="vrs-btn-hero-glass h-12 px-6 text-sm"
                >
                  {cfg.hero.secondaryLabel || 'Open USDT Desk'}
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate('home', 'programs')}
                className="vrs-btn-hero-glass h-12 px-5 text-sm"
              >
                View Programs
              </button>
            </div>

            <p className="hero-anim hero-delay-5 mt-6 font-mono-num text-xs text-slate-300/90 tracking-wide">
              One-on-one or in person &middot; Prices in USD with GHS and NGN conversions &middot; Pay by MoMo, bank or OPay
            </p>
          </div>

          {/* Subtle Slideshow Navigation Controls when Admin uploads multiple hero photos */}
          {gallery.length > 1 && (
            <div className="mt-10 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                {gallery.map((_, sIdx) => (
                  <button
                    key={sIdx}
                    type="button"
                    aria-label={`Hero slide ${sIdx + 1}`}
                    onClick={() => setIdx(sIdx)}
                    className={`h-1.5 rounded-full transition-all ${
                      idx % gallery.length === sIdx
                        ? 'w-8 bg-[#E8B93F]'
                        : 'w-2.5 bg-white/40 hover:bg-white/70'
                    }`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous hero photo"
                  onClick={() => setIdx((prev) => (prev - 1 + gallery.length) % gallery.length)}
                  className="vrs-btn-hero-glass w-9 h-9 !p-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next hero photo"
                  onClick={() => setIdx((prev) => (prev + 1) % gallery.length)}
                  className="vrs-btn-hero-glass w-9 h-9 !p-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Structured Curriculum Strip & Quick Actions Below Hero Background Canvas */}
      <div className="bg-[#ECEFF3] dark:bg-[#0B0E11] text-[#11141B] dark:text-white border-t border-black/10 dark:border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
          {cfg.hero.showPathCard ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-7">
                <div className="h-full rounded-2xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#12161B] shadow-xl overflow-hidden">
                  <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
                    <span className="inline-flex items-center gap-2 font-mono-num text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300">
                      <GraduationCap className="w-4 h-4 text-[#9A7412] dark:text-[#E8B93F]" />
                      VRSTRADE Curriculum Overview
                    </span>
                    <span className="font-mono-num text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#22E6B8]">
                      {isLoggedIn ? 'Full Curriculum' : 'All 5 Modules Included'}
                    </span>
                  </div>

                  <div className="p-5 space-y-4">
                    <div className="inline-flex w-full rounded-lg border border-black/10 dark:border-white/10 bg-[#E6E9EE] dark:bg-black/35 p-1 text-xs gap-1">
                      <button
                        type="button"
                        onClick={() => setCardTab('path')}
                        className={`flex-1 py-2 px-3 rounded-md font-semibold transition whitespace-nowrap ${
                          cardTab === 'path'
                            ? 'bg-[#D4AF37] text-[#090B0E] font-bold'
                            : 'text-slate-700 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        5-Module Curriculum
                      </button>
                      <button
                        type="button"
                        onClick={() => setCardTab('tracks')}
                        className={`flex-1 py-2 px-3 rounded-md font-semibold transition whitespace-nowrap ${
                          cardTab === 'tracks'
                            ? 'bg-[#D4AF37] text-[#090B0E] font-bold'
                            : 'text-slate-700 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        Program Tracks
                      </button>
                    </div>

                    {cardTab === 'path' ? (
                      <>
                        <div>
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-display font-bold text-sm text-[#11141B] dark:text-white">
                              Complete Training Path
                            </span>
                            <span className="font-mono-num text-xl font-bold text-emerald-700 dark:text-[#22E6B8]">
                              100%
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-[#D4AF37] dark:from-[#22E6B8] dark:to-[#D4AF37] transition-[width] duration-[1400ms] ease-out"
                              style={{ width: progressReady ? '100%' : '0%' }}
                            />
                          </div>
                        </div>

                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {LEARNING_PATH_MODULES.map((m) => (
                            <li
                              key={m.title}
                              className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E]/80 text-[#11141B] dark:text-slate-100 text-xs sm:text-[13px]"
                            >
                              <span className="w-5 h-5 rounded-full bg-emerald-600 dark:bg-[#22E6B8] text-white dark:text-[#090B0E] flex items-center justify-center shrink-0">
                                <Check className="w-3 h-3 stroke-[3]" />
                              </span>
                              <span className="truncate">{m.title}</span>
                              <span className="ml-auto font-mono-num text-[10px] uppercase tracking-wider text-emerald-700 dark:text-[#22E6B8] shrink-0">
                                {m.status}
                              </span>
                            </li>
                          ))}
                        </ul>

                        <div className="grid grid-cols-3 gap-2">
                          <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E]/80 px-2.5 py-2">
                            <b className="block font-mono-num text-sm text-[#11141B] dark:text-white">30/30</b>
                            <span className="font-mono-num text-[9px] uppercase tracking-wider text-slate-600 dark:text-slate-400">
                              Lessons
                            </span>
                          </div>
                          <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E]/80 px-2.5 py-2">
                            <b className="block font-mono-num text-sm text-emerald-700 dark:text-[#22E6B8]">5/5</b>
                            <span className="font-mono-num text-[9px] uppercase tracking-wider text-slate-600 dark:text-slate-400">
                              Modules
                            </span>
                          </div>
                          <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E]/80 px-2.5 py-2">
                            <b className="block font-mono-num text-sm text-[#9A7412] dark:text-[#D4AF37]">1:1</b>
                            <span className="font-mono-num text-[9px] uppercase tracking-wider text-slate-600 dark:text-slate-400">
                              Live mentor
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2.5">
                        {cfg.classes.slice(0, 3).map((cls) => (
                          <button
                            key={cls.id}
                            type="button"
                            onClick={() => {
                              onSelectClass(cls.id);
                              onNavigate('enroll');
                            }}
                            className="w-full text-left rounded-lg border border-black/10 dark:border-white/12 bg-[#E9ECF1] dark:bg-white/[0.04] hover:border-[#D4AF37] hover:bg-[#EFECE3] dark:hover:bg-white/[0.08] px-4 py-3 transition flex items-center justify-between gap-3 group"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-sm text-[#11141B] dark:text-white truncate">
                                  {cls.name}
                                </span>
                                {cls.negotiable && (
                                  <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                    Negotiable
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                                {cls.duration} &middot; {cls.mode}
                              </p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-mono-num text-sm font-bold text-[#9A7412] dark:text-[#D4AF37]">
                                {fmtUSD(cls.price)}
                              </span>
                              <span className="block text-[11px] text-slate-600 dark:text-slate-300 group-hover:text-[#9A7412] dark:group-hover:text-[#D4AF37] transition">
                                Select &rarr;
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="pt-3 border-t border-black/10 dark:border-white/10 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                        Verified Student ID
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#9A7412] dark:text-[#D4AF37]" />
                        Graduation Certificate
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-3 content-start">
                {[
                  {
                    label: 'Enroll Now',
                    sub: 'Pick a program and pay',
                    icon: GraduationCap,
                    action: () => onNavigate('enroll'),
                  },
                  {
                    label: 'Buy / Sell USDT',
                    sub: 'Live rates, fast payout',
                    icon: ArrowRight,
                    action: () => onNavigate('home', 'usdt'),
                  },
                  {
                    label: 'Training Programs',
                    sub: 'Mentorship & capital desk',
                    icon: Compass,
                    action: () => onNavigate('home', 'programs'),
                  },
                  {
                    label: 'Risk & Support',
                    sub: 'Lot calculator & help desk',
                    icon: cfg.show.calculator ? Calculator : HeadphonesIcon,
                    action: () =>
                      cfg.show.calculator
                        ? onNavigate('home', 'risk-calculator')
                        : onNavigate('support'),
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.action}
                      className="vrs-card-lift text-left flex items-center justify-between gap-3 px-4 py-4 rounded-xl border border-black/10 dark:border-white/12 bg-[#F3F5F8] dark:bg-[#10141B] hover:bg-[#EFECE3] dark:hover:bg-[#151B24]"
                    >
                      <div>
                        <span className="block font-display text-sm font-bold text-[#11141B] dark:text-white">
                          {item.label}
                        </span>
                        <span className="block text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{item.sub}</span>
                      </div>
                      <Icon className="w-4 h-4 text-[#9A7412] dark:text-[#D4AF37] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  label: 'Enroll Now',
                  sub: 'Pick a program and pay',
                  icon: GraduationCap,
                  action: () => onNavigate('enroll'),
                },
                {
                  label: 'Buy / Sell USDT',
                  sub: 'Live rates, fast payout',
                  icon: ArrowRight,
                  action: () => onNavigate('home', 'usdt'),
                },
                {
                  label: 'Training Programs',
                  sub: 'Mentorship & capital desk',
                  icon: Compass,
                  action: () => onNavigate('home', 'programs'),
                },
                {
                  label: 'Risk & Support',
                  sub: 'Lot calculator & help desk',
                  icon: cfg.show.calculator ? Calculator : HeadphonesIcon,
                  action: () =>
                    cfg.show.calculator
                      ? onNavigate('home', 'risk-calculator')
                      : onNavigate('support'),
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    type="button"
                    onClick={item.action}
                    className="vrs-card-lift text-left flex items-center justify-between gap-3 px-4 py-3.5 rounded-xl border border-black/10 dark:border-white/12 bg-[#F3F5F8] dark:bg-[#10141B] hover:bg-[#EFECE3] dark:hover:bg-[#151B24]"
                  >
                    <div>
                      <span className="block font-display text-sm font-bold text-[#11141B] dark:text-white">
                        {item.label}
                      </span>
                      <span className="block text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">{item.sub}</span>
                    </div>
                    <Icon className="w-4 h-4 text-[#9A7412] dark:text-[#D4AF37] shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
