import React, { useState } from 'react';
import { BRAND_LOGO } from '../defaults';

interface KineticLogoProps {
  subtitle?: string;
  onClick?: () => void;
}

const PREFIX_CHARS = ['V', 'R', 'S'];
const SUFFIX_CHARS = ['T', 'R', 'A', 'D', 'E'];

export const KineticLogo: React.FC<KineticLogoProps> = ({
  subtitle,
  onClick,
}) => {
  const [replaySeed, setReplaySeed] = useState(0);

  const handleClick = () => {
    setReplaySeed((prev) => prev + 1);
    if (typeof window !== 'undefined') {
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    }
    onClick?.();
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="VRSTRADE Home — Replay kinetic mark and scroll to top"
      className="vrs-kinetic-lockup group relative flex items-center gap-3 text-left shrink-0 whitespace-nowrap rounded-xl px-1.5 py-1 -ml-1.5 transition-transform duration-200 hover:scale-[1.015] active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-[#D4AF37]"
    >
      <div className="relative w-9 h-9 rounded-[10px] overflow-hidden border border-[#D4AF37]/45 shadow-sm shrink-0 bg-[#0B0E11]">
        <img
          src={BRAND_LOGO}
          alt="VRSTRADE mark"
          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <span
          aria-hidden="true"
          className="vrs-kinetic-shimmer pointer-events-none absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent opacity-0"
        />
      </div>

      <div key={replaySeed} className="relative flex flex-col justify-center">
        <div className="relative flex items-center font-display text-base font-extrabold tracking-tight leading-none overflow-hidden pr-1">
          {PREFIX_CHARS.map((ch, idx) => (
            <span
              key={`p-${idx}`}
              className="vrs-kinetic-letter text-[#11141B] dark:text-white"
              style={{ animationDelay: `${0.18 + idx * 0.045}s` }}
            >
              {ch}
            </span>
          ))}
          {SUFFIX_CHARS.map((ch, idx) => (
            <span
              key={`s-${idx}`}
              className="vrs-kinetic-letter vrs-accent-gold"
              style={{ animationDelay: `${0.32 + idx * 0.045}s` }}
            >
              {ch}
            </span>
          ))}
          {subtitle && (
            <span className="ml-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {subtitle}
            </span>
          )}
          {/* Hover Shimmer Sweep */}
          <span
            aria-hidden="true"
            className="vrs-kinetic-shimmer pointer-events-none absolute inset-y-0 w-8 bg-gradient-to-r from-transparent via-white/50 to-transparent opacity-0"
          />
        </div>

        {/* Sleek Bounce Bar + Drop Dot Track */}
        <div className="relative mt-1 h-1.5 w-full flex items-center gap-1">
          <span
            aria-hidden="true"
            className="vrs-kinetic-bar block h-[2.5px] flex-1 rounded-full bg-gradient-to-r from-[#8E6B0C] via-[#E8B93F] to-[#047857] dark:from-[#F3CE68] dark:via-[#E8B93F] dark:to-[#22E6B8]"
          />
          <span
            aria-hidden="true"
            className="vrs-kinetic-dot block w-1.5 h-1.5 rounded-full bg-[#047857] dark:bg-[#22E6B8] shadow-[0_0_8px_rgba(34,230,184,0.65)] group-hover:-translate-y-0.5 transition-transform duration-200"
          />
        </div>
      </div>
    </button>
  );
};
