import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';

interface AnimatedActionButtonProps {
  label: string;
  workingLabel?: string;
  completedLabel?: string;
  icon?: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'emerald' | 'gold-outline';
  className?: string;
  disabled?: boolean;
  resetAfterMs?: number;
  onAction: () => boolean | void | Promise<boolean | void>;
}

export const AnimatedActionButton: React.FC<AnimatedActionButtonProps> = ({
  label,
  workingLabel = 'Preparing...',
  completedLabel = 'Done',
  icon,
  variant = 'primary',
  className = '',
  disabled = false,
  resetAfterMs = 2600,
  onAction,
}) => {
  const [phase, setPhase] = useState<'idle' | 'working' | 'done'>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const baseClass =
    variant === 'emerald'
      ? 'vrs-btn-emerald'
      : variant === 'secondary'
      ? 'vrs-btn-secondary'
      : variant === 'gold-outline'
      ? 'vrs-btn-gold-outline'
      : 'vrs-btn-primary';

  const handleClick = async () => {
    if (disabled || phase === 'working') return;
    if (timerRef.current) window.clearTimeout(timerRef.current);

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    setPhase('working');
    try {
      const result = await onAction();
      if (result === false) {
        setPhase('idle');
        return;
      }
      if (!reducedMotion) {
        await new Promise((r) => window.setTimeout(r, 260));
      }
      setPhase('done');
      if (resetAfterMs > 0) {
        timerRef.current = window.setTimeout(() => {
          setPhase('idle');
        }, resetAfterMs);
      }
    } catch {
      setPhase('idle');
    }
  };

  const isDone = phase === 'done';
  const isWorking = phase === 'working';

  return (
    <button
      type="button"
      disabled={disabled || isWorking}
      onClick={() => void handleClick()}
      className={`${baseClass} relative overflow-hidden transition-all duration-200 ${
        isDone
          ? '!bg-emerald-600 !border-emerald-400/60 !text-white !bg-none shadow-[0_0_18px_rgba(16,185,129,0.38)]'
          : ''
      } ${className}`}
    >
      {isWorking ? (
        <>
          <span
            aria-hidden="true"
            className="w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0"
          />
          <span>{workingLabel}</span>
        </>
      ) : isDone ? (
        <>
          <span className="vrs-check-pop w-4 h-4 rounded-full bg-white/20 flex items-center justify-center shrink-0">
            <Check className="w-3 h-3 stroke-[3]" />
          </span>
          <span>{completedLabel}</span>
        </>
      ) : (
        <>
          {icon}
          <span>{label}</span>
        </>
      )}
    </button>
  );
};
