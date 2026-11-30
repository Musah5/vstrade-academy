import React, { useEffect } from 'react';
import { CheckCircle2, Lock, ShieldAlert, X } from 'lucide-react';

export interface ConfirmationSummaryItem {
  label: string;
  value: string;
  highlight?: boolean;
  mono?: boolean;
}

interface ConfirmationDialogProps {
  open: boolean;
  title: string;
  subtitle?: string;
  summaryItems: ConfirmationSummaryItem[];
  destinationWarning?: string;
  acknowledgeLabel?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({
  open,
  title,
  subtitle,
  summaryItems,
  destinationWarning,
  acknowledgeLabel = 'By clicking confirm below, you verify all numbers and addresses above are accurate and understand this transaction cannot be reversed.',
  confirmLabel = 'Confirm & Proceed',
  cancelLabel = 'Go Back & Edit',
  busy = false,
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vrs-confirm-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          onCancel();
        }
      }}
      className="fixed inset-0 z-[75] overflow-y-auto overscroll-contain bg-black/75 p-4 flex items-start sm:items-center justify-center"
    >
      <div className="my-auto max-h-[90dvh] overflow-y-auto overscroll-contain max-w-lg w-full rounded-2xl border border-[#D4AF37]/40 bg-[#F3F5F8] dark:bg-[#11151B] p-6 sm:p-7 shadow-2xl space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7412] dark:text-[#D4AF37]">
                Final Verification Required
              </p>
              <h3
                id="vrs-confirm-title"
                className="font-display text-lg sm:text-xl font-bold text-[#11141B] dark:text-white mt-0.5"
              >
                {title}
              </h3>
              {subtitle && (
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="vrs-btn-secondary w-9 h-9 !p-0 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary Card */}
        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-4 space-y-2.5 text-xs">
          {summaryItems.map((item) => (
            <div
              key={item.label}
              className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 border-b border-black/5 dark:border-white/5 pb-2 last:border-0 last:pb-0"
            >
              <span className="text-slate-500 dark:text-slate-400 shrink-0">{item.label}</span>
              <span
                className={`sm:text-right break-all ${
                  item.mono ? 'font-mono-num' : ''
                } ${
                  item.highlight
                    ? 'font-extrabold text-sm text-[#9A7412] dark:text-[#D4AF37]'
                    : 'font-semibold text-[#11141B] dark:text-white'
                }`}
              >
                {item.value}
              </span>
            </div>
          ))}
        </div>

        {/* Non-Reversible Notice */}
        <div className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-4 text-xs text-amber-950 dark:text-amber-200 space-y-1.5">
          <div className="font-bold flex items-center gap-2 text-amber-800 dark:text-amber-300">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Notice: This transaction cannot be reversed.</span>
          </div>
          <p className="leading-relaxed pl-6">
            {destinationWarning ||
              'Once funds or crypto are sent to a wallet address or cash payout account, transfers cannot be traced back or reversed. Always save your receipt or TxID and contact Support immediately if any discrepancy appears.'}
          </p>
        </div>

        <p className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-3.5 text-xs text-slate-700 dark:text-slate-200 leading-relaxed font-medium">
          {acknowledgeLabel}
        </p>

        {/* Actions */}
        <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="vrs-btn-secondary h-11 px-4 text-xs sm:w-auto w-full"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onConfirm()}
            className="vrs-btn-primary flex-1 h-11 px-5 text-sm disabled:opacity-45"
          >
            <CheckCircle2 className="w-4 h-4" />
            {busy ? 'Processing Request...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
