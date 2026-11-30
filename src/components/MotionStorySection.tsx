import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Coins,
  Pause,
  Play,
  TrendingUp,
} from 'lucide-react';
import type { AppRoute, SiteConfig } from '../types';
import { fmtGHS, fmtNGN } from '../utils/format';
import { Reveal } from './Reveal';

interface MotionStorySectionProps {
  cfg: SiteConfig;
  onNavigate: (route: AppRoute, sectionId?: string) => void;
}

interface StoryBeat {
  id: string;
  step: string;
  tag: string;
  title: string;
  subtitle: string;
  metricLabel: string;
  metricValue: string;
  secondaryMetricLabel: string;
  secondaryMetricValue: string;
  accentHex: string;
  lightAccentClass: string;
  ctaLabel: string;
  ctaAction: () => void;
  icon: React.ComponentType<{ className?: string }>;
}

export const MotionStorySection: React.FC<MotionStorySectionProps> = ({ cfg, onNavigate }) => {
  const [activeIdx, setActiveIdx] = useState(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => {
      setPrefersReducedMotion(mq.matches);
      if (mq.matches) setPlaying(false);
    };
    syncMotion();
    mq.addEventListener('change', syncMotion);
    return () => mq.removeEventListener('change', syncMotion);
  }, []);

  const beats: StoryBeat[] = [
    {
      id: 'mentorship',
      step: '01',
      tag: 'Mentorship & Risk Discipline',
      title: 'Institutional Structure Before Execution',
      subtitle:
        'Learn how liquidity sweeps, session structure, and a strict 1% risk cap work together before taking live positions.',
      metricLabel: 'Risk Rulebook',
      metricValue: '1.00% MAX',
      secondaryMetricLabel: 'Training Modules',
      secondaryMetricValue: '30 Lessons',
      accentHex: '#E8B93F',
      lightAccentClass: 'text-[#9A7412] dark:text-[#E8B93F]',
      ctaLabel: 'Explore Programs',
      ctaAction: () => onNavigate('home', 'programs'),
      icon: TrendingUp,
    },
    {
      id: 'otc',
      step: '02',
      tag: 'Verified Liquidity Desk',
      title: 'Live-Synced USDT Buy & Sell Settlement',
      subtitle: `Convert between USDT and GHS MoMo, NGN OPay, or Bank Transfer across ${(
        cfg.usdt.networks || ['TRC20', 'BEP20', 'ERC20']
      ).join(' · ')} with manual verification receipts.`,
      metricLabel: 'Buy USDT Quote',
      metricValue: fmtGHS(cfg.usdt.buyGHS),
      secondaryMetricLabel: 'NGN Rate',
      secondaryMetricValue: fmtNGN(cfg.usdt.buyNGN),
      accentHex: '#36D6FF',
      lightAccentClass: 'text-[#0369A1] dark:text-[#36D6FF]',
      ctaLabel: 'Open USDT Desk',
      ctaAction: () => onNavigate('home', 'usdt'),
      icon: Coins,
    },
    {
      id: 'managed',
      step: '03',
      tag: 'Portfolio Management',
      title: 'Flexible Profit-Split Managed Accounts',
      subtitle:
        'Busy schedule? Eligible portfolios operate on a flexible profit split agreed individually with our account management desk, with live equity and trade ledger updates.',
      metricLabel: 'Profit Split',
      metricValue: 'Flexible / Custom',
      secondaryMetricLabel: 'Qualifying Capital',
      secondaryMetricValue: `$${cfg.managed.minCapital}+`,
      accentHex: '#22E6B8',
      lightAccentClass: 'text-[#047857] dark:text-[#22E6B8]',
      ctaLabel: 'View Managed Desk',
      ctaAction: () => onNavigate('home', 'managed-account'),
      icon: Briefcase,
    },
    {
      id: 'graduation',
      step: '04',
      tag: 'Verified Credentials',
      title: 'Student IDs, Graduation Seals & Desk Support',
      subtitle:
        'Approved enrollees receive an official Student ID, graduation certificate print hub, and direct escalation through our Support Desk.',
      metricLabel: 'Verification',
      metricValue: 'STUDENT ID',
      secondaryMetricLabel: 'Support SLA',
      secondaryMetricValue: 'Direct Desk',
      accentHex: '#22E6B8',
      lightAccentClass: 'text-[#047857] dark:text-[#22E6B8]',
      ctaLabel: 'Enroll in Mentorship',
      ctaAction: () => onNavigate('enroll'),
      icon: Award,
    },
  ];

  const beatCount = beats.length;

  useEffect(() => {
    if (!playing || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % beatCount);
    }, 5600);
    return () => window.clearInterval(timer);
  }, [playing, prefersReducedMotion, beatCount]);

  const current = beats[activeIdx] || beats[0];

  const handleStep = (nextIdx: number) => {
    setActiveIdx(((nextIdx % beatCount) + beatCount) % beatCount);
  };

  return (
    <section
      id="story"
      aria-label="VRSTRADE Interactive Story"
      className="py-12 sm:py-16 border-b border-black/10 dark:border-white/10 bg-[#ECEFF3] dark:bg-[#0B0E11]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <Reveal>
          <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#12161B] shadow-[0_14px_40px_-20px_rgba(15,23,42,0.18)] dark:shadow-[0_22px_54px_-24px_rgba(0,0,0,0.85)] overflow-hidden">
            {/* Top Motion Story Control Strip */}
            <div className="px-5 sm:px-7 py-3.5 border-b border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-[#080A0E]/65 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`w-2 h-2 rounded-full ${
                    playing && !prefersReducedMotion
                      ? 'bg-emerald-600 dark:bg-[#22E6B8] vrs-story-pulse'
                      : 'bg-[#9A7412] dark:bg-[#E8B93F]'
                  }`}
                />
                <span className="font-mono-num text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7412] dark:text-[#E8B93F]">
                  How VRSTRADE Works
                </span>
                <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                  {current.step} / 0{beatCount}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  aria-label={playing ? 'Pause story animation' : 'Play story animation'}
                  className="vrs-btn-secondary h-8 px-3 text-xs"
                >
                  {playing && !prefersReducedMotion ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      Play
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleStep(activeIdx - 1)}
                  aria-label="Previous story step"
                  className="vrs-btn-secondary w-8 h-8 !p-0"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => handleStep(activeIdx + 1)}
                  aria-label="Next story step"
                  className="vrs-btn-secondary w-8 h-8 !p-0"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Interactive Split Stage */}
            <div className="p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
              {/* Left: Narrative Beat */}
              <div key={current.id} className="lg:col-span-6 space-y-5 vrs-story-beat-enter">
                <div className="space-y-2.5">
                  <div className={`inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] ${current.lightAccentClass}`}>
                    <current.icon className="w-4 h-4 shrink-0" />
                    <span>{current.tag}</span>
                  </div>
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#11141B] dark:text-white [text-wrap:balance]">
                    {current.title}
                  </h2>
                  <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                    {current.subtitle}
                  </p>
                </div>

                {/* Telemetry Metrics */}
                <div className="grid grid-cols-2 gap-3 max-w-md">
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] px-4 py-3">
                    <span className="block font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {current.metricLabel}
                    </span>
                    <span className={`block font-mono-num text-base sm:text-lg font-extrabold mt-0.5 ${current.lightAccentClass}`}>
                      {current.metricValue}
                    </span>
                  </div>
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] px-4 py-3">
                    <span className="block font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {current.secondaryMetricLabel}
                    </span>
                    <span className="block font-mono-num text-base sm:text-lg font-extrabold text-[#11141B] dark:text-white mt-0.5">
                      {current.secondaryMetricValue}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={current.ctaAction}
                    className="vrs-btn-primary h-10 px-5 text-xs sm:text-sm"
                  >
                    {current.ctaLabel}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('privacy')}
                    className="vrs-btn-secondary h-10 px-4 text-xs"
                  >
                    Transparency &amp; Rules
                  </button>
                </div>
              </div>

              {/* Right: Animated Vector Motion Canvas (Always dark obsidian trading canvas for high graphic legibility) */}
              <div className="lg:col-span-6">
                <div className="relative rounded-xl border border-black/15 dark:border-white/10 bg-[#080A0E] text-white p-4 sm:p-5 overflow-hidden shadow-inner">
                  {/* Subtle Ambient Desk Grid */}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 opacity-20 pointer-events-none"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
                      backgroundSize: '28px 28px',
                    }}
                  />
                  {/* Soft Radial Glow */}
                  <div
                    aria-hidden="true"
                    className="absolute -top-14 -right-14 w-48 h-48 rounded-full blur-3xl opacity-25 pointer-events-none"
                    style={{ backgroundColor: current.accentHex }}
                  />

                  <div className="relative z-10 space-y-3">
                    {/* Terminal Sub-Header */}
                    <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-400 border-b border-white/10 pb-2.5">
                      <span className="flex items-center gap-2">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: current.accentHex }}
                        />
                        VRSTRADE · DESK ENGINE {current.step}
                      </span>
                      <span className="text-[#22E6B8]">VERIFIED FLOW</span>
                    </div>

                    {/* Beat-Specific Vector Motion Graphics */}
                    {activeIdx === 0 && (
                      <div key="svg-0" className="vrs-story-beat-enter">
                        <svg
                          viewBox="0 0 420 200"
                          className="w-full h-44 sm:h-48"
                          role="img"
                          aria-label="Animated market structure and liquidity sweep diagram"
                        >
                          {/* Liquidity Reference Zone */}
                          <rect x="18" y="138" width="384" height="24" rx="4" fill="rgba(232,185,63,0.10)" stroke="rgba(232,185,63,0.35)" strokeDasharray="4 4" />
                          <text x="26" y="153" fill="#E8B93F" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                            SESSION LIQUIDITY SWEEP · 1% RISK ZONE
                          </text>

                          {/* Target R:R Zone */}
                          <rect x="210" y="26" width="192" height="28" rx="4" fill="rgba(34,230,184,0.10)" stroke="rgba(34,230,184,0.38)" />
                          <text x="220" y="43" fill="#22E6B8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                            1:3 TARGET EXPANSION
                          </text>

                          {/* Candlestick Structure */}
                          <g strokeWidth="2">
                            <line x1="48" y1="68" x2="48" y2="112" stroke="#36D6FF" />
                            <rect x="42" y="76" width="12" height="26" rx="1.5" fill="#36D6FF" />

                            <line x1="82" y1="84" x2="82" y2="130" stroke="#FB7185" />
                            <rect x="76" y="92" width="12" height="26" rx="1.5" fill="#FB7185" />

                            <line x1="116" y1="108" x2="116" y2="156" stroke="#FB7185" />
                            <rect x="110" y="114" width="12" height="30" rx="1.5" fill="#FB7185" />

                            {/* Reversal Engulfing */}
                            <line x1="154" y1="104" x2="154" y2="154" stroke="#22E6B8" />
                            <rect x="148" y="112" width="12" height="32" rx="1.5" fill="#22E6B8" />

                            <line x1="194" y1="82" x2="194" y2="124" stroke="#22E6B8" />
                            <rect x="188" y="88" width="12" height="28" rx="1.5" fill="#22E6B8" />

                            <line x1="238" y1="62" x2="238" y2="102" stroke="#22E6B8" />
                            <rect x="232" y="68" width="12" height="26" rx="1.5" fill="#22E6B8" />

                            <line x1="284" y1="48" x2="284" y2="86" stroke="#22E6B8" />
                            <rect x="278" y="54" width="12" height="24" rx="1.5" fill="#22E6B8" />

                            <line x1="334" y1="30" x2="334" y2="68" stroke="#E8B93F" />
                            <rect x="328" y="36" width="12" height="22" rx="1.5" fill="#E8B93F" />
                          </g>

                          {/* Animated Execution Trajectory */}
                          <path
                            d="M 48 92 L 116 144 L 160 118 L 238 78 L 334 40 L 386 34"
                            fill="none"
                            stroke="#E8B93F"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="vrs-story-draw"
                          />
                          <circle cx="154" cy="128" r="5" fill="#22E6B8" className="vrs-story-pulse" />
                        </svg>
                      </div>
                    )}

                    {activeIdx === 1 && (
                      <div key="svg-1" className="vrs-story-beat-enter">
                        <svg
                          viewBox="0 0 420 200"
                          className="w-full h-44 sm:h-48"
                          role="img"
                          aria-label="Animated USDT OTC settlement flow diagram"
                        >
                          {/* Connector Rails */}
                          <line x1="124" y1="74" x2="178" y2="74" stroke="rgba(54,214,255,0.45)" strokeWidth="2" strokeDasharray="4 4" />
                          <line x1="242" y1="74" x2="296" y2="74" stroke="rgba(34,230,184,0.45)" strokeWidth="2" strokeDasharray="4 4" />

                          {/* Animated Traveling Liquidity Pulse */}
                          <circle cx="126" cy="74" r="4" fill="#36D6FF" className="vrs-story-packet" />
                          <circle cx="240" cy="74" r="4" fill="#22E6B8" className="vrs-story-packet" />

                          {/* Node 1: MoMo / OPay / Bank */}
                          <rect x="14" y="40" width="110" height="68" rx="10" fill="#12161B" stroke="rgba(54,214,255,0.5)" />
                          <text x="69" y="64" textAnchor="middle" fill="#36D6FF" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            FIAT RAIL
                          </text>
                          <text x="69" y="81" textAnchor="middle" fill="#EBF0F6" fontSize="10" fontFamily="DM Sans, sans-serif">
                            MoMo · OPay · Bank
                          </text>
                          <text x="69" y="96" textAnchor="middle" fill="#94A3B8" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                            GHS / NGN
                          </text>

                          {/* Node 2: VRSTRADE Desk */}
                          <rect x="155" y="34" width="110" height="80" rx="12" fill="#161C24" stroke="#E8B93F" strokeWidth="1.5" />
                          <circle cx="210" cy="53" r="5" fill="#E8B93F" className="vrs-story-pulse" />
                          <text x="210" y="75" textAnchor="middle" fill="#FFFFFF" fontSize="10.5" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
                            OTC DESK
                          </text>
                          <text x="210" y="91" textAnchor="middle" fill="#E8B93F" fontSize="9" fontFamily="JetBrains Mono, monospace">
                            {cfg.usdt.buyEta || '5–20 mins'}
                          </text>
                          <text x="210" y="104" textAnchor="middle" fill="#94A3B8" fontSize="8" fontFamily="JetBrains Mono, monospace">
                            LIVE COINGECKO SYNC
                          </text>

                          {/* Node 3: Crypto Networks */}
                          <rect x="296" y="40" width="110" height="68" rx="10" fill="#12161B" stroke="rgba(34,230,184,0.5)" />
                          <text x="351" y="64" textAnchor="middle" fill="#22E6B8" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            USDT WALLET
                          </text>
                          <text x="351" y="81" textAnchor="middle" fill="#EBF0F6" fontSize="10" fontFamily="DM Sans, sans-serif">
                            TRC20 · BEP20
                          </text>
                          <text x="351" y="96" textAnchor="middle" fill="#94A3B8" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
                            ERC20 SUPPORTED
                          </text>

                          {/* Bottom Verification Bar */}
                          <rect x="14" y="132" width="392" height="44" rx="8" fill="#12161B" stroke="rgba(255,255,255,0.10)" />
                          <text x="28" y="150" fill="#94A3B8" fontSize="9" fontFamily="JetBrains Mono, monospace">
                            LIVE DESK SPREAD QUOTE
                          </text>
                          <text x="28" y="166" fill="#22E6B8" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            BUY {fmtGHS(cfg.usdt.buyGHS)} · SELL {fmtGHS(cfg.usdt.sellGHS)} / USDT
                          </text>
                        </svg>
                      </div>
                    )}

                    {activeIdx === 2 && (
                      <div key="svg-2" className="vrs-story-beat-enter">
                        <svg
                          viewBox="0 0 420 200"
                          className="w-full h-44 sm:h-48"
                          role="img"
                          aria-label="Animated managed portfolio equity and split breakdown diagram"
                        >
                          <defs>
                            <linearGradient id="vrsEqGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#22E6B8" stopOpacity="0.28" />
                              <stop offset="100%" stopColor="#22E6B8" stopOpacity="0" />
                            </linearGradient>
                          </defs>

                          {/* Area Fill */}
                          <path
                            d="M 24 148 L 84 134 L 144 138 L 204 102 L 268 88 L 332 54 L 392 38 L 392 162 L 24 162 Z"
                            fill="url(#vrsEqGrad)"
                          />

                          {/* Animated Equity Curve */}
                          <path
                            d="M 24 148 L 84 134 L 144 138 L 204 102 L 268 88 L 332 54 L 392 38"
                            fill="none"
                            stroke="#22E6B8"
                            strokeWidth="3"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="vrs-story-draw"
                          />

                          <circle cx="204" cy="102" r="4" fill="#36D6FF" />
                          <circle cx="332" cy="54" r="4" fill="#E8B93F" />
                          <circle cx="392" cy="38" r="5.5" fill="#22E6B8" className="vrs-story-pulse" />

                          {/* Split Bar at Bottom */}
                          <rect x="24" y="168" width="368" height="18" rx="5" fill="#12161B" stroke="rgba(255,255,255,0.12)" />
                          <rect
                            x="26"
                            y="170"
                            width="210"
                            height="14"
                            rx="4"
                            fill="#22E6B8"
                          />
                          <text x="34" y="180" fill="#080A0E" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            CLIENT SHARE · AGREED
                          </text>
                          <text x="382" y="180" textAnchor="end" fill="#E8B93F" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            DESK SPLIT · CUSTOM
                          </text>
                        </svg>
                      </div>
                    )}

                    {activeIdx === 3 && (
                      <div key="svg-3" className="vrs-story-beat-enter">
                        <svg
                          viewBox="0 0 420 200"
                          className="w-full h-44 sm:h-48"
                          role="img"
                          aria-label="Animated Student ID and graduation certificate seal diagram"
                        >
                          <rect x="34" y="18" width="352" height="164" rx="12" fill="#12161B" stroke="rgba(232,185,63,0.55)" strokeWidth="1.5" />
                          <rect x="44" y="28" width="332" height="144" rx="8" fill="none" stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />

                          {/* Shimmer Bar */}
                          <rect x="48" y="32" width="76" height="136" fill="rgba(232,185,63,0.06)" className="vrs-story-shimmer" />

                          <text x="62" y="54" fill="#E8B93F" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            VRSTRADE OFFICIAL CREDENTIAL
                          </text>
                          <text x="62" y="78" fill="#FFFFFF" fontSize="15" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
                            Verified Student Certificate
                          </text>
                          <text x="62" y="98" fill="#94A3B8" fontSize="10" fontFamily="DM Sans, sans-serif">
                            Issued upon approved mentorship completion
                          </text>

                          {/* Verification Badges */}
                          <rect x="62" y="118" width="118" height="28" rx="6" fill="rgba(34,230,184,0.12)" stroke="rgba(34,230,184,0.4)" />
                          <text x="121" y="135" textAnchor="middle" fill="#22E6B8" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            STUDENT ID ACTIVE
                          </text>

                          <rect x="190" y="118" width="106" height="28" rx="6" fill="rgba(54,214,255,0.12)" stroke="rgba(54,214,255,0.4)" />
                          <text x="243" y="135" textAnchor="middle" fill="#36D6FF" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            PRINT READY
                          </text>

                          {/* Embossed Seal */}
                          <circle cx="338" cy="128" r="24" fill="rgba(232,185,63,0.14)" stroke="#E8B93F" strokeWidth="1.5" />
                          <circle cx="338" cy="128" r="15" fill="none" stroke="#22E6B8" strokeWidth="1.5" className="vrs-story-pulse" />
                          <text x="338" y="131" textAnchor="middle" fill="#E8B93F" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                            VRS
                          </text>
                        </svg>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Segmented Step Selector & Progress Track */}
            <div className="px-5 sm:px-7 pb-5 sm:pb-6 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {beats.map((b, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => handleStep(idx)}
                    aria-pressed={isActive}
                    className={`relative overflow-hidden text-left rounded-xl border px-3.5 py-2.5 transition-colors ${
                      isActive
                        ? 'border-[#E8B93F]/75 bg-[#EAE5D7] dark:bg-[#191F27]'
                        : 'border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] hover:border-black/25 dark:hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#9A7412] dark:text-[#E8B93F]">
                        Beat {b.step}
                      </span>
                      {isActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-[#22E6B8]" />
                      )}
                    </div>
                    <span className="block text-xs font-bold text-[#11141B] dark:text-white truncate mt-0.5">
                      {b.tag}
                    </span>
                    <div className="mt-2 h-0.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: isActive ? '100%' : '0%',
                          backgroundColor: b.accentHex,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
};
