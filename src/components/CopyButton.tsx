import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyTextWithFallback } from '../utils/clipboard';

interface CopyButtonProps {
  value?: string | null;
  label?: string;
  copiedLabel?: string;
  toastText?: string;
  onToast?: (msg: string, tone?: 'ok' | 'err') => void;
  variant?: 'default' | 'prominent' | 'compact';
  className?: string;
  title?: string;
  ariaLabel?: string;
  stopPropagation?: boolean;
}

export const CopyButton: React.FC<CopyButtonProps> = ({
  value,
  label = 'Copy',
  copiedLabel = 'Copied ✓',
  toastText,
  onToast,
  variant = 'default',
  className = '',
  title,
  ariaLabel,
  stopPropagation = false,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const cleanValue = String(value ?? '').trim();
  if (!cleanValue) return null;

  const handleClick = async (e: React.MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) e.stopPropagation();
    const ok = await copyTextWithFallback(cleanValue);
    if (ok) {
      setCopied(true);
      onToast?.(toastText || `${label} copied ✓`);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1800);
    } else {
      onToast?.('Clipboard unavailable — please select and copy manually.', 'err');
    }
  };

  const baseVariant =
    variant === 'prominent'
      ? copied
        ? 'inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-[#22E6B8] font-bold text-xs whitespace-nowrap transition-colors'
        : 'inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/12 hover:bg-[#D4AF37]/20 text-[#8E6B0C] dark:text-[#F3CE68] font-bold text-xs whitespace-nowrap transition-colors'
      : variant === 'compact'
      ? copied
        ? 'inline-flex items-center justify-center gap-1 h-6 px-2 rounded-md border border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-[#22E6B8] font-mono-num text-[10px] font-bold whitespace-nowrap transition-colors'
        : 'inline-flex items-center justify-center gap-1 h-6 px-2 rounded-md border border-black/12 dark:border-white/15 bg-black/[0.03] dark:bg-white/[0.04] hover:border-[#D4AF37]/60 text-slate-700 dark:text-slate-200 font-mono-num text-[10px] font-semibold whitespace-nowrap transition-colors'
      : copied
      ? 'inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-[#22E6B8] font-bold text-xs whitespace-nowrap transition-colors'
      : 'vrs-btn-secondary h-8 px-2.5 text-xs whitespace-nowrap';

  return (
    <button
      type="button"
      onClick={(e) => void handleClick(e)}
      title={title || `Copy ${label}`}
      aria-label={ariaLabel || `Copy ${label}`}
      className={`${baseVariant} ${className}`.trim()}
    >
      {copied ? (
        <>
          <Check className="w-3 h-3 shrink-0" />
          <span>{copiedLabel}</span>
        </>
      ) : (
        <>
          <Copy className="w-3 h-3 shrink-0" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
};
