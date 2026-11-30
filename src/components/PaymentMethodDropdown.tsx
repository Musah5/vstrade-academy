import React, { useEffect, useRef, useState } from 'react';
import {
  Banknote,
  Building2,
  Check,
  ChevronDown,
  Coins,
  Smartphone,
  Wallet,
} from 'lucide-react';

export interface PaymentDropdownOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  kind?: 'momo' | 'opay' | 'bank' | 'crypto' | 'cash' | 'network';
}

interface PaymentMethodDropdownProps {
  id: string;
  labelId?: string;
  ariaLabel?: string;
  value: string;
  options: PaymentDropdownOption[];
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}

function getKindMeta(kind?: PaymentDropdownOption['kind']) {
  switch (kind) {
    case 'momo':
      return {
        Icon: Smartphone,
        iconBox:
          'border-[#D4AF37]/40 bg-[#D4AF37]/12 text-[#9A7412] dark:text-[#F3CE68]',
        badgeTone:
          'border-[#D4AF37]/35 bg-[#D4AF37]/10 text-[#9A7412] dark:text-[#F3CE68]',
      };
    case 'opay':
      return {
        Icon: Wallet,
        iconBox:
          'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-[#22E6B8]',
        badgeTone:
          'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-[#22E6B8]',
      };
    case 'crypto':
    case 'network':
      return {
        Icon: Coins,
        iconBox:
          'border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-[#22E6B8]',
        badgeTone:
          'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-[#22E6B8]',
      };
    case 'cash':
      return {
        Icon: Banknote,
        iconBox:
          'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300',
        badgeTone:
          'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
      };
    case 'bank':
    default:
      return {
        Icon: Building2,
        iconBox:
          'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-[#36D6FF]',
        badgeTone:
          'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-[#36D6FF]',
      };
  }
}

export const PaymentMethodDropdown: React.FC<PaymentMethodDropdownProps> = ({
  id,
  labelId,
  ariaLabel,
  value,
  options,
  placeholder = 'Select payment method',
  disabled = false,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value) || options[0] || null;
  const selectedMeta = getKindMeta(selected?.kind);
  const SelectedIcon = selectedMeta.Icon;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        disabled={disabled || options.length === 0}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={labelId}
        aria-label={!labelId ? ariaLabel || placeholder : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full min-h-[48px] px-3 py-2 rounded-xl border text-left transition-all flex items-center justify-between gap-2.5 disabled:opacity-55 ${
          open
            ? 'border-[#D4AF37] bg-[#F3F5F8] dark:bg-[#11151B] ring-2 ring-[#D4AF37]/20 shadow-md'
            : 'border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] hover:border-[#D4AF37]/60'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            aria-hidden="true"
            className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${selectedMeta.iconBox}`}
          >
            <SelectedIcon className="w-4 h-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-[#11141B] dark:text-white truncate leading-tight">
              {selected ? selected.label : placeholder}
            </div>
            {selected?.sublabel && (
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 leading-tight">
                {selected.sublabel}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {selected?.badge && (
            <span
              className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded-md border font-mono-num text-[10px] font-bold uppercase tracking-wider ${selectedMeta.badgeTone}`}
            >
              {selected.badge}
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-500 dark:text-slate-400 transition-transform duration-200 ${
              open ? 'rotate-180 text-[#9A7412] dark:text-[#F3CE68]' : ''
            }`}
          />
        </div>
      </button>

      {open && options.length > 0 && (
        <div
          role="listbox"
          aria-labelledby={labelId}
          aria-label={!labelId ? ariaLabel || placeholder : undefined}
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-[65] rounded-xl border border-[#D4AF37]/40 bg-[#F3F5F8] dark:bg-[#11151B] shadow-[0_18px_40px_rgba(0,0,0,0.28)] dark:shadow-[0_20px_48px_rgba(0,0,0,0.7)] p-1.5 space-y-1 max-h-72 overflow-y-auto overscroll-contain"
        >
          {options.map((opt) => {
            const isSelected = opt.value === selected?.value;
            const meta = getKindMeta(opt.kind);
            const OptIcon = meta.Icon;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`w-full rounded-lg border px-2.5 py-2 text-left transition-all flex items-center justify-between gap-2.5 ${
                  isSelected
                    ? 'border-[#D4AF37]/60 bg-[#D4AF37]/12 dark:bg-[#E8B93F]/14'
                    : 'border-transparent hover:border-black/10 dark:hover:border-white/10 hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span
                    aria-hidden="true"
                    className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${meta.iconBox}`}
                  >
                    <OptIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className={`text-xs sm:text-sm font-semibold truncate leading-tight ${
                        isSelected
                          ? 'text-[#7C5B08] dark:text-[#F3CE68]'
                          : 'text-[#11141B] dark:text-white'
                      }`}
                    >
                      {opt.label}
                    </div>
                    {opt.sublabel && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 leading-tight">
                        {opt.sublabel}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {opt.badge && (
                    <span
                      className={`px-2 py-0.5 rounded-md border font-mono-num text-[10px] font-bold uppercase tracking-wider ${meta.badgeTone}`}
                    >
                      {opt.badge}
                    </span>
                  )}
                  <span
                    className={`w-5 h-5 rounded-md flex items-center justify-center ${
                      isSelected
                        ? 'bg-[#E8B93F] text-[#080A0E]'
                        : 'text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
