import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Clock, Copy, PauseCircle, PlayCircle, Plus, Sparkles, Tag, Trash2 } from 'lucide-react';
import type { Enrollment, PromoCode } from '../../types';
import {
  fmtUSD,
  formatPromoRemaining,
  isPromoExpired,
  makeAccessCode,
  makeId,
  normalizePromoCode,
} from '../../utils/format';

interface AdminPromotionsPanelProps {
  promotions: PromoCode[];
  enrollments: Enrollment[];
  onSavePromotions: (nextPromotions: PromoCode[]) => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

function toDatetimeLocalValue(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultExpiryLocal(hoursAhead = 72): string {
  const target = new Date(Date.now() + hoursAhead * 3_600_000);
  return toDatetimeLocalValue(target.toISOString());
}

export const AdminPromotionsPanel: React.FC<AdminPromotionsPanelProps> = ({
  promotions,
  enrollments,
  onSavePromotions,
  onToast,
}) => {
  const [code, setCode] = useState('');
  const [discountType, setDiscountType] = useState<'percent' | 'fixed'>('percent');
  const [discountValue, setDiscountValue] = useState('15');
  const [minSpendUSD, setMinSpendUSD] = useState('');
  const [expiresLocal, setExpiresLocal] = useState(() => defaultExpiryLocal(72));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [copiedCode, setCopiedCode] = useState('');
  const [deleteArmId, setDeleteArmId] = useState('');

  const redemptionMap = useMemo(() => {
    const map = new Map<string, { count: number; totalDiscount: number }>();
    for (const enr of enrollments) {
      if (!enr.promoCode) continue;
      const key = normalizePromoCode(enr.promoCode);
      const prev = map.get(key) || { count: 0, totalDiscount: 0 };
      prev.count += 1;
      prev.totalDiscount += Number(enr.promoDiscountUSD || 0);
      map.set(key, prev);
    }
    return map;
  }, [enrollments]);

  const applyPresetHours = (hours: number) => {
    setExpiresLocal(defaultExpiryLocal(hours));
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizePromoCode(code);
    if (cleanCode.length < 3) {
      onToast('Promo code must be at least 3 letters/numbers (e.g. VRS20).', 'err');
      return;
    }
    if (promotions.some((p) => normalizePromoCode(p.code) === cleanCode)) {
      onToast(`Promo code ${cleanCode} already exists.`, 'err');
      return;
    }

    const numVal = Number(discountValue);
    if (!Number.isFinite(numVal) || numVal <= 0) {
      onToast('Enter a valid positive discount amount.', 'err');
      return;
    }
    if (discountType === 'percent' && numVal > 95) {
      onToast('Percentage discount cannot exceed 95%.', 'err');
      return;
    }

    const parsedExpMs = Date.parse(expiresLocal);
    if (!expiresLocal || !Number.isFinite(parsedExpMs)) {
      onToast('Choose a valid expiration date and time.', 'err');
      return;
    }
    if (parsedExpMs <= Date.now()) {
      onToast('Expiration date must be in the future.', 'err');
      return;
    }

    const minUsdNum = minSpendUSD.trim() ? Math.max(0, Number(minSpendUSD)) : 0;
    const newPromo: PromoCode = {
      id: makeId('PRM'),
      code: cleanCode,
      discountType,
      discountValue: Number(numVal.toFixed(2)),
      ...(minUsdNum > 0 ? { minSpendUSD: Number(minUsdNum.toFixed(2)) } : {}),
      expiresAt: new Date(parsedExpMs).toISOString(),
      active: true,
      ...(note.trim() ? { note: note.trim().slice(0, 120) } : {}),
      createdAtIso: new Date().toISOString(),
    };

    setSaving(true);
    try {
      await onSavePromotions([newPromo, ...promotions]);
      setCode('');
      setNote('');
      setMinSpendUSD('');
      onToast(`Promotion code ${cleanCode} published.`);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (promo: PromoCode) => {
    setSaving(true);
    try {
      const next = promotions.map((p) =>
        p.id === promo.id ? { ...p, active: !p.active } : p
      );
      await onSavePromotions(next);
      onToast(`${promo.code} ${promo.active ? 'paused' : 'resumed'}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleExtendHours = async (promo: PromoCode, hours: number) => {
    const baseMs = Math.max(Date.now(), Date.parse(promo.expiresAt) || Date.now());
    const nextIso = new Date(baseMs + hours * 3_600_000).toISOString();
    setSaving(true);
    try {
      const next = promotions.map((p) =>
        p.id === promo.id ? { ...p, expiresAt: nextIso, active: true } : p
      );
      await onSavePromotions(next);
      onToast(`Extended ${promo.code} by ${hours >= 24 ? `${hours / 24}d` : `${hours}h`}.`);
    } finally {
      setSaving(false);
    }
  };

  const handleExpireNow = async (promo: PromoCode) => {
    setSaving(true);
    try {
      const next = promotions.map((p) =>
        p.id === promo.id ? { ...p, expiresAt: new Date().toISOString(), active: false } : p
      );
      await onSavePromotions(next);
      onToast(`Promotion ${promo.code} ended.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (promo: PromoCode) => {
    if (deleteArmId !== promo.id) {
      setDeleteArmId(promo.id);
      window.setTimeout(() => setDeleteArmId((prev) => (prev === promo.id ? '' : prev)), 4000);
      return;
    }
    setSaving(true);
    try {
      await onSavePromotions(promotions.filter((p) => p.id !== promo.id));
      setDeleteArmId('');
      onToast(`Deleted promotion ${promo.code}.`);
    } finally {
      setSaving(false);
    }
  };

  const activeCount = promotions.filter((p) => p.active && !isPromoExpired(p)).length;

  return (
    <div className="space-y-6 text-xs">
      {/* Create Promotion Form */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[#11141B] dark:text-white flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#9A7412] dark:text-[#D4AF37]" />
              Create Promotion Code
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
              Published promo codes are redeemable by students inside the Enrollment Checkout flow until their expiration date.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full font-mono-num text-[11px] font-bold bg-[#D4AF37]/15 text-[#9A7412] dark:text-[#D4AF37]">
            {activeCount} Active / {promotions.length} Total
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">
              Promo Code
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(normalizePromoCode(e.target.value))}
                placeholder="e.g. VRS20"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num font-bold uppercase tracking-wider"
              />
              <button
                type="button"
                onClick={() => setCode(`VRS${makeAccessCode(5)}`)}
                title="Generate random promo code"
                className="vrs-btn-secondary h-9 px-2.5 text-[11px] shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">
              Discount Type
            </label>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as 'percent' | 'fixed')}
              className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-semibold"
            >
              <option value="percent">Percentage (%)</option>
              <option value="fixed">Fixed USD ($)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">
              {discountType === 'percent' ? 'Discount (%)' : 'Discount (USD)'}
            </label>
            <input
              type="number"
              min={1}
              max={discountType === 'percent' ? 95 : 10000}
              step="any"
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
              placeholder={discountType === 'percent' ? 'e.g. 20' : 'e.g. 50'}
              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num font-bold"
            />
          </div>

          <div>
            <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1">
              Min Tuition (USD, Optional)
            </label>
            <input
              type="number"
              min={0}
              step="any"
              value={minSpendUSD}
              onChange={(e) => setMinSpendUSD(e.target.value)}
              placeholder="e.g. 100 (or 0)"
              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-5 space-y-1.5">
            <label className="block text-slate-600 dark:text-slate-400 font-semibold">
              Expiration Date &amp; Time
            </label>
            <input
              type="datetime-local"
              value={expiresLocal}
              onChange={(e) => setExpiresLocal(e.target.value)}
              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: '24h', hrs: 24 },
                { label: '3 Days', hrs: 72 },
                { label: '7 Days', hrs: 24 * 7 },
                { label: '14 Days', hrs: 24 * 14 },
                { label: '30 Days', hrs: 24 * 30 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPresetHours(preset.hrs)}
                  className="px-2 py-0.5 rounded border border-black/10 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] hover:border-[#D4AF37] font-mono-num text-[10px] font-semibold"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4">
            <label className="block text-slate-600 dark:text-slate-400 font-semibold mb-1.5">
              Campaign Label / Note (Optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. New Cohort Early Bird"
              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>

          <div className="lg:col-span-3">
            <button
              type="submit"
              disabled={saving}
              className="vrs-btn-primary w-full h-9 px-4 text-xs disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {saving ? 'Publishing...' : 'Publish Promo Code'}
            </button>
          </div>
        </div>
      </form>

      {/* Existing Promo Codes */}
      <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="font-display text-sm font-bold text-[#11141B] dark:text-white">
            Configured Promotions ({promotions.length})
          </h4>
        </div>

        {promotions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-black/15 dark:border-white/15 py-10 text-center text-slate-600 dark:text-slate-400">
            No promotion codes configured yet. Create one above to allow discount redemptions during tuition checkout.
          </div>
        ) : (
          <div className="space-y-3">
            {promotions.map((promo) => {
              const expired = isPromoExpired(promo);
              const live = promo.active && !expired;
              const stats = redemptionMap.get(normalizePromoCode(promo.code)) || {
                count: 0,
                totalDiscount: 0,
              };
              const remainingLabel = formatPromoRemaining(promo.expiresAt);
              const expPretty = promo.expiresAt
                ? new Date(promo.expiresAt).toLocaleString()
                : 'No expiry';

              return (
                <div
                  key={promo.id}
                  className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono-num text-sm font-extrabold px-2.5 py-0.5 rounded bg-[#D4AF37]/15 text-[#9A7412] dark:text-[#D4AF37] border border-[#D4AF37]/35">
                        {promo.code}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(promo.code);
                          setCopiedCode(promo.id);
                          onToast(`Copied code ${promo.code}`);
                          window.setTimeout(() => setCopiedCode(''), 1500);
                        }}
                        aria-label={`Copy ${promo.code}`}
                        className="p-1 rounded border border-black/10 dark:border-white/15 hover:border-[#D4AF37]"
                      >
                        {copiedCode === promo.id ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-500" />
                        )}
                      </button>

                      <span className="font-mono-num font-bold text-[#11141B] dark:text-white">
                        {promo.discountType === 'percent'
                          ? `${promo.discountValue}% OFF`
                          : `${fmtUSD(promo.discountValue)} OFF`}
                      </span>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          live
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30'
                            : expired
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30'
                        }`}
                      >
                        <Clock className="w-3 h-3" />
                        {live ? remainingLabel : expired ? 'Expired' : 'Paused'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="w-3.5 h-3.5" />
                        Expires: <strong className="font-mono-num">{expPretty}</strong>
                      </span>
                      {Number(promo.minSpendUSD || 0) > 0 && (
                        <span className="font-mono-num">
                          Min tuition: <strong>{fmtUSD(promo.minSpendUSD || 0)}</strong>
                        </span>
                      )}
                      <span className="font-mono-num">
                        Redemptions: <strong>{stats.count}</strong> ({fmtUSD(stats.totalDiscount)} saved)
                      </span>
                      {promo.note && <span>· {promo.note}</span>}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {!expired && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleToggleActive(promo)}
                        className="vrs-btn-secondary h-8 px-2.5 text-[11px]"
                      >
                        {promo.active ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5" /> Pause
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5" /> Resume
                          </>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleExtendHours(promo, 24)}
                      className="vrs-btn-secondary h-8 px-2.5 text-[11px] font-mono-num"
                    >
                      +24h
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleExtendHours(promo, 24 * 7)}
                      className="vrs-btn-secondary h-8 px-2.5 text-[11px] font-mono-num"
                    >
                      +7d
                    </button>
                    {live && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleExpireNow(promo)}
                        className="vrs-btn-secondary h-8 px-2.5 text-[11px] text-amber-700 dark:text-amber-300"
                      >
                        End Now
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleDelete(promo)}
                      className="vrs-btn-danger h-8 px-2.5 text-[11px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {deleteArmId === promo.id ? 'Confirm?' : 'Delete'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
