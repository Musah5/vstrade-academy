import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Download, Info, Plus, Power, RefreshCw, Save, Trash2 } from 'lucide-react';
import type { Lead, PaymentMethod, SiteConfig } from '../../types';
import {
  DEFAULT_NEGOTIATION_DECLINED_MESSAGE,
  downloadCsv,
  fmtDate,
  fmtGHS,
  fmtNGN,
  fmtUSD,
  getNegotiableRange,
  makeId,
} from '../../utils/format';
import { computeEffectiveConfig, type LiveFxSnapshot } from '../../utils/fx';
import { compressImageToDataUrl } from '../../utils/image';
import {
  getResolvedUsdtNetworks,
  normalizeUsdtNetworkName,
  syncUsdtNetworkConfigs,
} from '../../utils/usdtNetworks';

type SettingsTab =
  | 'programs'
  | 'payments'
  | 'managed'
  | 'mentor'
  | 'faqs'
  | 'contact'
  | 'visibility';

interface AdminSettingsPanelProps {
  cfg: SiteConfig;
  liveFx: LiveFxSnapshot | null;
  leads: Lead[];
  initialSub?: SettingsTab;
  onRefreshLiveFx: () => Promise<void>;
  onSaveCfg: (nextCfg: SiteConfig) => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export const AdminSettingsPanel: React.FC<AdminSettingsPanelProps> = ({
  cfg,
  liveFx,
  leads,
  initialSub = 'programs',
  onRefreshLiveFx,
  onSaveCfg,
  onToast,
}) => {
  const [sub, setSub] = useState<SettingsTab>(initialSub);
  const [draft, setDraft] = useState<SiteConfig>(cfg);
  const [saving, setSaving] = useState(false);
  const [syncingFx, setSyncingFx] = useState(false);
  const [showProgramSpreads, setShowProgramSpreads] = useState(false);
  const [showAdvancedUsdt, setShowAdvancedUsdt] = useState(false);
  const [expandedPaymentId, setExpandedPaymentId] = useState<string | null>(null);
  const [expandedManagedPayId, setExpandedManagedPayId] = useState<string | null>(null);
  const [newNetName, setNewNetName] = useState('');
  const [newNetAddr, setNewNetAddr] = useState('');
  const [newNetHint, setNewNetHint] = useState('');

  useEffect(() => {
    setDraft(cfg);
  }, [cfg]);

  useEffect(() => {
    setSub(initialSub);
  }, [initialSub]);

  const rateMode = draft.rates.mode === 'manual' ? 'manual' : 'auto';
  const preview = computeEffectiveConfig(draft, liveFx);

  const handleSave = async () => {
    setSaving(true);
    const normalizedClasses = draft.classes.map((cls) => {
      if (!cls.negotiable) return cls;
      const range = getNegotiableRange(cls);
      return {
        ...cls,
        minPrice: range.min,
        maxPrice: range.max,
        negotiationDeclinedMessage:
          (cls.negotiationDeclinedMessage || '').trim() || DEFAULT_NEGOTIATION_DECLINED_MESSAGE,
      };
    });
    const rawPayments = (
      draft.payments && draft.payments.length > 0 ? draft.payments : draft.paymentMethods || []
    ).slice(0, 12);
    const syncedUsdt = syncUsdtNetworkConfigs(
      draft.usdt,
      getResolvedUsdtNetworks(draft.usdt)
    );
    const nextToSave: SiteConfig = {
      ...draft,
      classes: normalizedClasses,
      payments: rawPayments,
      paymentMethods: rawPayments,
      managed: {
        ...draft.managed,
        paymentMethods: (draft.managed.paymentMethods || []).slice(0, 12),
      },
      usdt: syncedUsdt,
      rates: {
        ...draft.rates,
        mode: rateMode,
        lastLiveGHS: liveFx?.ghs || draft.rates.lastLiveGHS || draft.rates.ghs,
        lastLiveNGN: liveFx?.ngn || draft.rates.lastLiveNGN || draft.rates.ngn,
        ...(liveFx?.fetchedAt ? { lastFetchedAt: liveFx.fetchedAt } : {}),
      },
    };
    await onSaveCfg(nextToSave);
    setSaving(false);
  };

  const handleSyncFx = async () => {
    setSyncingFx(true);
    await onRefreshLiveFx();
    setSyncingFx(false);
  };

  return (
    <div className="space-y-6 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-black/10 dark:border-white/10 pb-1">
        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
          {(
            [
              ['programs', 'Programs'],
              ['payments', 'Rates & USDT'],
              ['managed', 'Managed Split'],
              ['mentor', 'Mentor & Stats'],
              ['faqs', `FAQs & Leads (${leads.length})`],
              ['contact', 'Location & Contact'],
              ['visibility', 'Visibility'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSub(k)}
              className={`pb-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-colors ${
                sub === k
                  ? 'border-[#D4AF37] text-[#B48A14] dark:text-[#E7C65E]'
                  : 'border-transparent text-slate-500 hover:text-[#11141B] dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="vrs-btn-emerald h-9 px-4 text-xs shrink-0 self-start sm:self-center mb-1"
        >
          <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save & Publish'}
        </button>
      </div>

      {/* 1. Programs */}
      {sub === 'programs' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 px-4 py-3 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-300">
            <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <span>
              Edit each mentorship tier shown on the homepage &amp; checkout. Prices are entered in <strong>USD</strong> — local <strong>GHS</strong> and <strong>NGN</strong> amounts convert automatically using your Rate Engine settings. Click <strong>Save &amp; Publish</strong> when done.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {draft.classes.map((cls, idx) => (
              <div
                key={cls.id}
                className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 space-y-3"
              >
                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Program Name</label>
                  <input
                    type="text"
                    value={cls.name}
                    placeholder="e.g. Zero to Pro Mentorship"
                    onChange={(e) => {
                      const next = [...draft.classes];
                      next[idx] = { ...cls, name: e.target.value };
                      setDraft({ ...draft, classes: next });
                    }}
                    className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-bold"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Price (USD)</label>
                    <input
                      type="number"
                      min={0}
                      value={cls.price}
                      placeholder="e.g. 300"
                      onChange={(e) => {
                        const next = [...draft.classes];
                        next[idx] = { ...cls, price: Number(e.target.value) };
                        setDraft({ ...draft, classes: next });
                      }}
                      className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Duration</label>
                    <input
                      type="text"
                      value={cls.duration}
                      placeholder="e.g. 8 Weeks"
                      onChange={(e) => {
                        const next = [...draft.classes];
                        next[idx] = { ...cls, duration: e.target.value };
                        setDraft({ ...draft, classes: next });
                      }}
                      className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Badge Tag</label>
                    <input
                      type="text"
                      value={cls.tag}
                      placeholder="e.g. Most Popular"
                      onChange={(e) => {
                        const next = [...draft.classes];
                        next[idx] = { ...cls, tag: e.target.value };
                        setDraft({ ...draft, classes: next });
                      }}
                      className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Delivery / Location</label>
                    <input
                      type="text"
                      value={cls.mode}
                      placeholder="e.g. Live Online + Desk"
                      onChange={(e) => {
                        const next = [...draft.classes];
                        next[idx] = { ...cls, mode: e.target.value };
                        setDraft({ ...draft, classes: next });
                      }}
                      className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-500 font-semibold mb-1">Short Description</label>
                  <textarea
                    rows={3}
                    value={cls.desc}
                    placeholder="What the student learns in this track..."
                    onChange={(e) => {
                      const next = [...draft.classes];
                      next[idx] = { ...cls, desc: e.target.value };
                      setDraft({ ...draft, classes: next });
                    }}
                    className="w-full p-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                  />
                </div>

                <div>
                  <label className="block text-slate-500 font-semibold mb-1">
                    Included Features (one bullet per line)
                  </label>
                  <textarea
                    rows={3}
                    value={cls.features.join('\n')}
                    placeholder={'Live chart reviews\nWeekly trade breakdown\nDirect WhatsApp mentor Q&A'}
                    onChange={(e) => {
                      const next = [...draft.classes];
                      next[idx] = {
                        ...cls,
                        features: e.target.value
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      };
                      setDraft({ ...draft, classes: next });
                    }}
                    className="w-full p-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                  />
                </div>

                <label className="flex items-center gap-2 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={cls.negotiable}
                    onChange={(e) => {
                      const next = [...draft.classes];
                      const enabled = e.target.checked;
                      const range = getNegotiableRange({ ...cls, negotiable: true });
                      next[idx] = {
                        ...cls,
                        negotiable: enabled,
                        ...(enabled
                          ? {
                              minPrice: cls.minPrice ?? range.min,
                              maxPrice: cls.maxPrice ?? range.max,
                            }
                          : {}),
                      };
                      setDraft({ ...draft, classes: next });
                    }}
                  />
                  Allow Negotiable Offer at Checkout
                </label>

                {cls.negotiable && (
                  <div className="rounded-lg border border-[#D4AF37]/30 bg-[#E9ECF1] dark:bg-[#090B0E] p-3 space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-slate-400 font-semibold mb-1">
                          Floor Price (Min USD)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cls.minPrice ?? getNegotiableRange(cls).min}
                          onChange={(e) => {
                            const next = [...draft.classes];
                            next[idx] = { ...cls, minPrice: Math.max(1, Number(e.target.value)) };
                            setDraft({ ...draft, classes: next });
                          }}
                          className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-600 dark:text-slate-400 font-semibold mb-1">
                          Ceiling Price (Max USD)
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={cls.maxPrice ?? getNegotiableRange(cls).max}
                          onChange={(e) => {
                            const next = [...draft.classes];
                            next[idx] = { ...cls, maxPrice: Math.max(1, Number(e.target.value)) };
                            setDraft({ ...draft, classes: next });
                          }}
                          className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-600 dark:text-slate-400 font-semibold mb-1">
                        Custom &lsquo;Negotiation Declined&rsquo; Message (Shown Below Floor)
                      </label>
                      <textarea
                        rows={2}
                        maxLength={320}
                        value={cls.negotiationDeclinedMessage ?? DEFAULT_NEGOTIATION_DECLINED_MESSAGE}
                        placeholder={DEFAULT_NEGOTIATION_DECLINED_MESSAGE}
                        onChange={(e) => {
                          const next = [...draft.classes];
                          next[idx] = { ...cls, negotiationDeclinedMessage: e.target.value };
                          setDraft({ ...draft, classes: next });
                        }}
                        className="w-full p-2 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] text-[11px]"
                      />
                    </div>
                    <p className="text-[10px] font-mono-num text-emerald-700 dark:text-emerald-400">
                      Hidden range ({fmtUSD(getNegotiableRange(cls).min)} – {fmtUSD(getNegotiableRange(cls).max)}): withheld from public pages; offers below {fmtUSD(getNegotiableRange(cls).min)} trigger Negotiation Declined instead of creating or updating an enrollment.
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2B. Managed Account Default Profit Split & Terms */}
      {sub === 'managed' && (
        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-3">
            <div>
              <h4 className="font-display text-sm font-bold">Managed Account Internal Starting Split &amp; Terms</h4>
              <p className="text-[11px] text-slate-500">
                Internal starting preset used when approving a new request in the Managed Accounts tab. Public pages do not advertise a fixed percentage so account managers can decide each client&apos;s exact profit split individually.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={draft.managed.enabled}
                onChange={(e) =>
                  setDraft({ ...draft, managed: { ...draft.managed, enabled: e.target.checked } })
                }
              />
              Enable Managed Accounts
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Client Profit Share (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 70"
                value={draft.managed.shareClient}
                onChange={(e) => {
                  const clientPct = Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)));
                  setDraft({
                    ...draft,
                    managed: {
                      ...draft.managed,
                      shareClient: clientPct,
                    },
                  });
                }}
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num font-bold"
              />
              <span className="text-[10px] text-slate-400">Share kept by the investor (e.g. 70%).</span>
            </div>

            <div>
              <label className="block text-slate-500 font-semibold mb-1">Desk Profit Share (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 30"
                value={draft.managed.shareAdmin}
                onChange={(e) => {
                  const adminPct = Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)));
                  setDraft({
                    ...draft,
                    managed: {
                      ...draft.managed,
                      shareAdmin: adminPct,
                    },
                  });
                }}
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num font-bold"
              />
              <span className="text-[10px] text-slate-400">Performance fee earned by VRSTRADE (e.g. 30%).</span>
            </div>

            <div>
              <label className="block text-slate-500 font-semibold mb-1">Minimum Capital (USD)</label>
              <input
                type="number"
                min={50}
                step={50}
                placeholder="e.g. 500"
                value={draft.managed.minCapital}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    managed: { ...draft.managed, minCapital: Math.max(0, Number(e.target.value)) },
                  })
                }
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
              />
              <span className="text-[10px] text-slate-400">Smallest starting deposit allowed (e.g. $500).</span>
            </div>
          </div>

          <div>
            <label className="block text-slate-500 font-semibold mb-1">Program Summary</label>
            <textarea
              rows={2}
              placeholder="Briefly describe how clients fund and track their managed account..."
              value={draft.managed.summary}
              onChange={(e) =>
                setDraft({ ...draft, managed: { ...draft.managed, summary: e.target.value } })
              }
              className="w-full p-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>
          <div>
            <label className="block text-slate-500 font-semibold mb-1">Risk Guardrails &amp; Settlement Terms</label>
            <textarea
              rows={3}
              placeholder="e.g. Max daily drawdown 3%, profits settled every Friday..."
              value={draft.managed.terms}
              onChange={(e) =>
                setDraft({ ...draft, managed: { ...draft.managed, terms: e.target.value } })
              }
              className="w-full p-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>

          {/* Dedicated Managed Account Funding Payment Channels (Dropdown Options) */}
          <div className="pt-4 border-t border-black/10 dark:border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-sm font-bold">
                  Managed Account Payment Details (Step 2 Dropdown)
                </h4>
                <p className="text-[11px] text-slate-500">
                  Choose which accounts/wallets clients see in the Step 2 payment dropdown when funding a Managed Account. You can keep separate accounts from tuition or copy them.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const cloned = draft.payments.slice(0, 12).map((pm, idx) => ({
                      ...pm,
                      id: `mng-${pm.id}-${idx + 1}`,
                    }));
                    setDraft({
                      ...draft,
                      managed: { ...draft.managed, paymentMethods: cloned },
                    });
                    onToast('Copied tuition payment channels into Managed Accounts. Click Save & Publish to persist.');
                  }}
                  className="vrs-btn-secondary h-8 px-3 text-xs shrink-0"
                >
                  Copy Tuition Methods
                </button>
                <button
                  type="button"
                  disabled={(draft.managed.paymentMethods || []).length >= 12}
                  onClick={() => {
                    const newId = makeId('MNGPAY');
                    const current = draft.managed.paymentMethods || [];
                    setDraft({
                      ...draft,
                      managed: {
                        ...draft.managed,
                        paymentMethods: [
                          ...current,
                          {
                            id: newId,
                            label: 'New Managed Payment Channel',
                            type: 'momo',
                            network: 'MTN Mobile Money',
                            accountName: 'VRSTRADE Enterprise',
                            accountNumber: '',
                            note: 'Include your full name and upload receipt screenshot.',
                            active: true,
                          },
                        ],
                      },
                    });
                    setExpandedManagedPayId(newId);
                  }}
                  className="vrs-btn-primary h-8 px-3 text-xs shrink-0 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Channel
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {(draft.managed.paymentMethods || []).length === 0 ? (
                <div className="rounded-lg border border-dashed border-black/15 dark:border-white/15 p-4 text-center text-[11px] text-slate-500">
                  No dedicated managed payment channels set — click <strong>Add Channel</strong> or <strong>Copy Tuition Methods</strong> above.
                </div>
              ) : (
                (draft.managed.paymentMethods || []).map((pm, idx) => {
                  const isOpen = expandedManagedPayId === pm.id;
                  const currentList = draft.managed.paymentMethods || [];
                  return (
                    <div
                      key={pm.id}
                      className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-[#11141B] dark:text-white truncate">
                            {pm.label}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-num truncate">
                            {pm.accountNumber || 'No account set'} ·{' '}
                            <span className={pm.active ? 'text-emerald-500' : 'text-slate-400'}>
                              {pm.active ? 'Active in Dropdown' : 'Hidden'}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...currentList];
                              next[idx] = { ...pm, active: !pm.active };
                              setDraft({ ...draft, managed: { ...draft.managed, paymentMethods: next } });
                            }}
                            className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wide border transition-colors ${
                              pm.active
                                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
                                : 'border-black/15 dark:border-white/15 bg-black/5 dark:bg-white/5 text-slate-500 hover:text-[#11141B] dark:hover:text-white'
                            }`}
                          >
                            {pm.active ? 'Active' : 'Hidden'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedManagedPayId(isOpen ? null : pm.id)}
                            className="text-xs font-semibold text-[#D4AF37] hover:underline px-1.5 py-1"
                          >
                            {isOpen ? 'Done' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${pm.label}`}
                            onClick={() =>
                              setDraft({
                                ...draft,
                                managed: {
                                  ...draft.managed,
                                  paymentMethods: currentList.filter((x) => x.id !== pm.id),
                                },
                              })
                            }
                            className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="pt-2.5 border-t border-black/10 dark:border-white/10 space-y-2.5">
                          <div className="flex items-end justify-between gap-2">
                            <div className="flex-1">
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">
                                Dropdown Label
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. MTN MoMo (GHS)"
                                value={pm.label}
                                onChange={(e) => {
                                  const next = [...currentList];
                                  next[idx] = { ...pm, label: e.target.value };
                                  setDraft({ ...draft, managed: { ...draft.managed, paymentMethods: next } });
                                }}
                                className="w-full h-8 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-semibold"
                              />
                            </div>
                            <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer h-8 px-2">
                              <input
                                type="checkbox"
                                checked={pm.active}
                                onChange={(e) => {
                                  const next = [...currentList];
                                  next[idx] = { ...pm, active: e.target.checked };
                                  setDraft({ ...draft, managed: { ...draft.managed, paymentMethods: next } });
                                }}
                              />
                              Active
                            </label>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">Type</label>
                              <select
                                value={pm.type}
                                onChange={(e) => {
                                  const next = [...currentList];
                                  next[idx] = { ...pm, type: e.target.value as PaymentMethod['type'] };
                                  setDraft({ ...draft, managed: { ...draft.managed, paymentMethods: next } });
                                }}
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B]"
                              >
                                <option value="momo">MoMo (GHS)</option>
                                <option value="bank">Bank / OPay</option>
                                <option value="crypto">USDT Wallet</option>
                                <option value="cash">Cash Desk</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">Network / Bank</label>
                              <input
                                type="text"
                                value={pm.network || ''}
                                onChange={(e) => {
                                  const next = [...currentList];
                                  next[idx] = { ...pm, network: e.target.value };
                                  setDraft({ ...draft, managed: { ...draft.managed, paymentMethods: next } });
                                }}
                                placeholder="e.g. MTN MoMo / OPay"
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">Account Name</label>
                              <input
                                type="text"
                                value={pm.accountName}
                                onChange={(e) => {
                                  const next = [...currentList];
                                  next[idx] = { ...pm, accountName: e.target.value };
                                  setDraft({ ...draft, managed: { ...draft.managed, paymentMethods: next } });
                                }}
                                placeholder="e.g. VRSTRADE Enterprise"
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B]"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">
                                Account Number / Wallet
                              </label>
                              <input
                                type="text"
                                value={pm.accountNumber}
                                onChange={(e) => {
                                  const next = [...currentList];
                                  next[idx] = { ...pm, accountNumber: e.target.value };
                                  setDraft({ ...draft, managed: { ...draft.managed, paymentMethods: next } });
                                }}
                                placeholder="e.g. 054 123 4567"
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">
                                Payment Instructions (Optional)
                              </label>
                              <input
                                type="text"
                                value={pm.note || ''}
                                onChange={(e) => {
                                  const next = [...currentList];
                                  next[idx] = { ...pm, note: e.target.value };
                                  setDraft({ ...draft, managed: { ...draft.managed, paymentMethods: next } });
                                }}
                                placeholder="e.g. Upload screenshot after transfer"
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B]"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. Simple Payments, Live FX & USDT */}
      {sub === 'payments' && (
        <div className="space-y-5">
          <div className="rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 px-4 py-3 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-300">
            <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <span>
              <strong>Quick Setup:</strong> Just enter (1) how much you add/deduct on USDT trades, (2) your MoMo/OPay/Bank details, and (3) your TRC20 wallet address. Everything else already has safe defaults — click <strong>Save &amp; Publish</strong> when finished.
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Left column: Layman 3-Step USDT & FX Setup */}
            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-5">
              {/* Step 1: Exchange Rates */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-display text-sm font-bold">Step 1 · Exchange Rates (1 USDT = ?)</h4>
                    <p className="text-[11px] text-slate-500">
                      Automatic mode syncs live CoinGecko USDT/GHS every 60s across Crypto, Forex, Stocks, Indices &amp; Tuition.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={syncingFx}
                    onClick={() => void handleSyncFx()}
                    className="text-xs font-semibold text-[#D4AF37] hover:underline inline-flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncingFx ? 'animate-spin' : ''}`} />
                    {syncingFx ? 'Refreshing...' : 'Refresh Rate'}
                  </button>
                </div>

                {/* Simple Mode Selector */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-[#090B0E] border border-black/10 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, rates: { ...draft.rates, mode: 'auto' } })}
                    className={`py-2 rounded-md font-bold cursor-pointer transition-colors ${
                      rateMode === 'auto'
                        ? 'bg-[#D4AF37] text-[#090B0E]'
                        : 'text-slate-500 hover:text-[#11141B] dark:hover:text-white'
                    }`}
                  >
                    Auto Live Rate (60s)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraft({ ...draft, rates: { ...draft.rates, mode: 'manual' } })}
                    className={`py-2 rounded-md font-bold cursor-pointer transition-colors ${
                      rateMode === 'manual'
                        ? 'bg-[#D4AF37] text-[#090B0E]'
                        : 'text-slate-500 hover:text-[#11141B] dark:hover:text-white'
                    }`}
                  >
                    Manual Rate Lock
                  </button>
                </div>

                {/* Today's Rate Banner */}
                <div className="rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37] block">
                      {preview.rateSourceLabel}
                    </span>
                    <span className="font-mono-num font-bold text-[#11141B] dark:text-white">
                      Live Base: 1 USDT = {fmtGHS(preview.baseGHS)} · {fmtNGN(preview.baseNGN)}
                    </span>
                  </div>
                  {liveFx?.fetchedAt && (
                    <span className="text-[10px] text-slate-500">
                      Updated {new Date(liveFx.fetchedAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>

                {rateMode === 'auto' ? (
                  <div className="space-y-3">
                    <p className="text-[11px] text-slate-500">
                      Fixed profit margin added on Buys and deducted on Sells automatically as live USDT/GHS moves:
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-500 font-semibold mb-1">
                          Buy USDT Profit (+ GHS)
                        </label>
                        <input
                          type="number"
                          step="0.05"
                          placeholder="e.g. 0.30"
                          value={draft.rates.spreadUsdtBuyGHS ?? 0.3}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              rates: { ...draft.rates, spreadUsdtBuyGHS: Number(e.target.value) },
                            })
                          }
                          className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                        />
                        <span className="text-[10px] text-emerald-500 font-mono-num">
                          Buyers pay: {fmtGHS(preview.effectiveCfg.usdt.buyGHS)}
                        </span>
                      </div>
                      <div>
                        <label className="block text-slate-500 font-semibold mb-1">
                          Sell USDT Margin (- GHS)
                        </label>
                        <input
                          type="number"
                          step="0.05"
                          placeholder="e.g. -0.20"
                          value={draft.rates.spreadUsdtSellGHS ?? -0.2}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              rates: { ...draft.rates, spreadUsdtSellGHS: Number(e.target.value) },
                            })
                          }
                          className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                        />
                        <span className="text-[10px] text-emerald-500 font-mono-num">
                          You pay sellers: {fmtGHS(preview.effectiveCfg.usdt.sellGHS)}
                        </span>
                      </div>
                      <div>
                        <label className="block text-slate-500 font-semibold mb-1">
                          Buy USDT Profit (+ NGN)
                        </label>
                        <input
                          type="number"
                          step="5"
                          placeholder="e.g. 30"
                          value={draft.rates.spreadUsdtBuyNGN ?? 30}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              rates: { ...draft.rates, spreadUsdtBuyNGN: Number(e.target.value) },
                            })
                          }
                          className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                        />
                        <span className="text-[10px] text-emerald-500 font-mono-num">
                          Buyers pay: {fmtNGN(preview.effectiveCfg.usdt.buyNGN)}
                        </span>
                      </div>
                      <div>
                        <label className="block text-slate-500 font-semibold mb-1">
                          Sell USDT Margin (- NGN)
                        </label>
                        <input
                          type="number"
                          step="5"
                          placeholder="e.g. -25"
                          value={draft.rates.spreadUsdtSellNGN ?? -25}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              rates: { ...draft.rates, spreadUsdtSellNGN: Number(e.target.value) },
                            })
                          }
                          className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                        />
                        <span className="text-[10px] text-emerald-500 font-mono-num">
                          You pay sellers: {fmtNGN(preview.effectiveCfg.usdt.sellNGN)}
                        </span>
                      </div>
                    </div>

                    {/* Optional Program Tuition Dollar Adjustment */}
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowProgramSpreads((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-[#D4AF37]"
                      >
                        {showProgramSpreads ? (
                          <ChevronDown className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" />
                        )}
                        Optional: Adjust Academy Program Dollar Rate (Course Tuition)
                      </button>
                      {showProgramSpreads && (
                        <div className="grid grid-cols-2 gap-3 mt-2.5 p-3 rounded-lg bg-[#E9ECF1] dark:bg-[#090B0E] border border-black/10 dark:border-white/10">
                          <div>
                            <label className="block text-slate-500 font-semibold mb-1">
                              Course Dollar Extra (+ GHS)
                            </label>
                            <input
                              type="number"
                              step="0.05"
                              placeholder="0"
                              value={draft.rates.spreadProgramGHS ?? 0}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  rates: { ...draft.rates, spreadProgramGHS: Number(e.target.value) },
                                })
                              }
                              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num"
                            />
                            <span className="text-[10px] text-emerald-500 font-mono-num">
                              Course $1 = {fmtGHS(preview.effectiveCfg.rates.ghs)}
                            </span>
                          </div>
                          <div>
                            <label className="block text-slate-500 font-semibold mb-1">
                              Course Dollar Extra (+ NGN)
                            </label>
                            <input
                              type="number"
                              step="5"
                              placeholder="0"
                              value={draft.rates.spreadProgramNGN ?? 0}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  rates: { ...draft.rates, spreadProgramNGN: Number(e.target.value) },
                                })
                              }
                              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num"
                            />
                            <span className="text-[10px] text-emerald-500 font-mono-num">
                              Course $1 = {fmtNGN(preview.effectiveCfg.rates.ngn)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-500 font-semibold mb-1">Course 1 USD in GHS</label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="e.g. 15.80"
                        value={draft.rates.ghs}
                        onChange={(e) => setDraft({ ...draft, rates: { ...draft.rates, ghs: Number(e.target.value) } })}
                        className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 font-semibold mb-1">Course 1 USD in NGN</label>
                      <input
                        type="number"
                        step="1"
                        placeholder="e.g. 1650"
                        value={draft.rates.ngn}
                        onChange={(e) => setDraft({ ...draft, rates: { ...draft.rates, ngn: Number(e.target.value) } })}
                        className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 font-semibold mb-1">Buy 1 USDT Price (GHS)</label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="e.g. 16.10"
                        value={draft.usdt.buyGHS}
                        onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, buyGHS: Number(e.target.value) } })}
                        className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 font-semibold mb-1">Sell 1 USDT Price (GHS)</label>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="e.g. 15.50"
                        value={draft.usdt.sellGHS}
                        onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, sellGHS: Number(e.target.value) } })}
                        className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 font-semibold mb-1">Buy 1 USDT Price (NGN)</label>
                      <input
                        type="number"
                        step="1"
                        placeholder="e.g. 1680"
                        value={draft.usdt.buyNGN}
                        onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, buyNGN: Number(e.target.value) } })}
                        className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 font-semibold mb-1">Sell 1 USDT Price (NGN)</label>
                      <input
                        type="number"
                        step="1"
                        placeholder="e.g. 1610"
                        value={draft.usdt.sellNGN}
                        onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, sellNGN: Number(e.target.value) } })}
                        className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Where Customers Send Cash */}
              <div className="pt-4 border-t border-black/10 dark:border-white/10 space-y-3">
                <div>
                  <h4 className="font-display text-sm font-bold">
                    Step 2 · Where Customers Pay Cash (Buy USDT)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Buyers copy these account details before sending MoMo, OPay, or Bank transfer.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Your Ghana MoMo Number</label>
                    <input
                      type="text"
                      value={draft.usdt.momoNumber}
                      onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, momoNumber: e.target.value } })}
                      placeholder="e.g. 054 123 4567"
                      className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Name on MoMo</label>
                    <input
                      type="text"
                      value={draft.usdt.momoName}
                      onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, momoName: e.target.value } })}
                      placeholder="e.g. VRSTRADE Enterprise"
                      className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Your OPay Number (Nigeria)</label>
                    <input
                      type="text"
                      value={draft.usdt.opayNumber || ''}
                      onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, opayNumber: e.target.value } })}
                      placeholder="e.g. 8031234567"
                      className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Name on OPay</label>
                    <input
                      type="text"
                      value={draft.usdt.opayName || ''}
                      onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, opayName: e.target.value } })}
                      placeholder="e.g. VRSTRADE NGN Desk"
                      className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Bank Name &amp; Account No.</label>
                    <input
                      type="text"
                      value={draft.usdt.bankDetails}
                      onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, bankDetails: e.target.value } })}
                      placeholder="e.g. Access Bank · 0123456789"
                      className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 font-semibold mb-1">Name on Bank Account</label>
                    <input
                      type="text"
                      value={draft.usdt.bankAccountName || ''}
                      onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, bankAccountName: e.target.value } })}
                      placeholder="e.g. VRSTRADE Ventures Ltd"
                      className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                    />
                  </div>
                </div>
              </div>

              {/* Step 3: Supported USDT Networks & Deposit Wallets */}
              <div className="pt-4 border-t border-black/10 dark:border-white/10 space-y-3">
                <div>
                  <h4 className="font-display text-sm font-bold">
                    Step 3 · Supported USDT Networks &amp; Deposit Wallets
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Toggle networks on/off for the public USDT Desk (BEP20 is disabled by default), edit your deposit addresses, or add custom chains like SOL or TON.
                  </p>
                </div>

                {(() => {
                  const resolvedNetworks = getResolvedUsdtNetworks(draft.usdt);
                  const updateNetworksList = (nextList: typeof resolvedNetworks) => {
                    setDraft({
                      ...draft,
                      usdt: syncUsdtNetworkConfigs(draft.usdt, nextList),
                    });
                  };
                  const coreIds = new Set(['TRC20', 'BEP20', 'ERC20']);

                  return (
                    <div className="space-y-2.5">
                      {resolvedNetworks.map((net) => (
                        <div
                          key={net.id}
                          className={`rounded-lg border p-3 space-y-2 transition-colors ${
                            net.enabled
                              ? 'border-[#D4AF37]/35 bg-[#E9ECF1] dark:bg-[#090B0E]'
                              : 'border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.02] opacity-80'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono-num text-xs font-extrabold text-[#11141B] dark:text-white">
                                {net.name}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded border font-mono-num text-[10px] font-bold uppercase leading-none ${
                                  net.enabled
                                    ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                    : 'border-slate-500/30 bg-slate-500/10 text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {net.enabled ? 'Active' : 'Disabled'}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  updateNetworksList(
                                    resolvedNetworks.map((item) =>
                                      item.id === net.id ? { ...item, enabled: !item.enabled } : item
                                    )
                                  )
                                }
                                className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                  net.enabled
                                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                                    : 'border-slate-500/35 bg-slate-500/10 text-slate-600 dark:text-slate-300 hover:border-[#D4AF37]/60'
                                }`}
                              >
                                <Power className="w-3 h-3" />
                                {net.enabled ? 'Enabled' : 'Enable'}
                              </button>
                              {!coreIds.has(net.id) && (
                                <button
                                  type="button"
                                  aria-label={`Remove network ${net.name}`}
                                  onClick={() =>
                                    updateNetworksList(
                                      resolvedNetworks.filter((item) => item.id !== net.id)
                                    )
                                  }
                                  className="vrs-btn-danger w-7 h-7 !p-0"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                            <div className="sm:col-span-8">
                              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                                Deposit Wallet Address ({net.name})
                              </label>
                              <input
                                type="text"
                                value={net.depositAddress}
                                onChange={(e) =>
                                  updateNetworksList(
                                    resolvedNetworks.map((item) =>
                                      item.id === net.id
                                        ? { ...item, depositAddress: e.target.value }
                                        : item
                                    )
                                  )
                                }
                                placeholder={
                                  net.name === 'TRC20'
                                    ? 'Starts with T... (e.g. TXy8a9B...)'
                                    : net.name === 'ERC20' || net.name === 'BEP20'
                                    ? 'Starts with 0x...'
                                    : `Enter ${net.name} deposit address`
                                }
                                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num text-[11px]"
                              />
                            </div>
                            <div className="sm:col-span-4">
                              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                                Speed / Fee Hint
                              </label>
                              <input
                                type="text"
                                value={net.hint || ''}
                                onChange={(e) =>
                                  updateNetworksList(
                                    resolvedNetworks.map((item) =>
                                      item.id === net.id ? { ...item, hint: e.target.value } : item
                                    )
                                  )
                                }
                                placeholder="e.g. Fast · ~$1 fee"
                                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] text-[11px]"
                              />
                            </div>
                          </div>
                        </div>
                      ))}

                      {/* Add Custom Network */}
                      <div className="rounded-lg border border-dashed border-black/15 dark:border-white/15 bg-[#E9ECF1]/60 dark:bg-[#090B0E]/60 p-3 space-y-2">
                        <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                          + Add Custom USDT Network
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                          <input
                            type="text"
                            value={newNetName}
                            onChange={(e) => setNewNetName(e.target.value)}
                            placeholder="Network (e.g. SOL, TON)"
                            className="sm:col-span-3 h-8 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num text-[11px] uppercase"
                          />
                          <input
                            type="text"
                            value={newNetAddr}
                            onChange={(e) => setNewNetAddr(e.target.value)}
                            placeholder="Deposit wallet address"
                            className="sm:col-span-5 h-8 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num text-[11px]"
                          />
                          <input
                            type="text"
                            value={newNetHint}
                            onChange={(e) => setNewNetHint(e.target.value)}
                            placeholder="Optional note (e.g. Instant)"
                            className="sm:col-span-2 h-8 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cleanName = normalizeUsdtNetworkName(newNetName);
                              if (!cleanName) {
                                onToast('Enter a network code (e.g. SOL, TON, POLYGON).', 'err');
                                return;
                              }
                              if (
                                resolvedNetworks.some(
                                  (n) => normalizeUsdtNetworkName(n.name) === cleanName
                                )
                              ) {
                                onToast(`${cleanName} is already in your network list.`, 'err');
                                return;
                              }
                              updateNetworksList([
                                ...resolvedNetworks,
                                {
                                  id: cleanName,
                                  name: cleanName,
                                  depositAddress: newNetAddr.trim(),
                                  hint: newNetHint.trim(),
                                  enabled: true,
                                },
                              ]);
                              setNewNetName('');
                              setNewNetAddr('');
                              setNewNetHint('');
                              onToast(`${cleanName} added. Click Save & Publish to apply.`);
                            }}
                            className="sm:col-span-2 vrs-btn-secondary h-8 px-2.5 text-[11px]"
                          >
                            <Plus className="w-3 h-3" /> Add
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Collapsible Advanced USDT Settings */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowAdvancedUsdt((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-[#D4AF37]"
                  >
                    {showAdvancedUsdt ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                    Order Limits, Delivery Speed &amp; Desk Status
                  </button>

                  {showAdvancedUsdt && (
                    <div className="mt-3 p-3.5 rounded-lg bg-[#E9ECF1] dark:bg-[#090B0E] border border-black/10 dark:border-white/10 space-y-3">
                      <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.usdt.enabled}
                          onChange={(e) =>
                            setDraft({ ...draft, usdt: { ...draft.usdt, enabled: e.target.checked } })
                          }
                        />
                        Enable Public USDT Desk
                      </label>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-slate-500 font-semibold mb-1">Minimum Order (USDT)</label>
                          <input
                            type="number"
                            min={1}
                            value={draft.usdt.minUSDT}
                            onChange={(e) =>
                              setDraft({ ...draft, usdt: { ...draft.usdt, minUSDT: Math.max(1, Number(e.target.value)) } })
                            }
                            className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-500 font-semibold mb-1">Maximum Order (USDT)</label>
                          <input
                            type="number"
                            min={10}
                            value={draft.usdt.maxUSDT}
                            onChange={(e) =>
                              setDraft({ ...draft, usdt: { ...draft.usdt, maxUSDT: Math.max(10, Number(e.target.value)) } })
                            }
                            className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-500 font-semibold mb-1">Buy Delivery Time</label>
                          <input
                            type="text"
                            value={draft.usdt.buyEta}
                            onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, buyEta: e.target.value } })}
                            className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B]"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-500 font-semibold mb-1">Sell Payout Time</label>
                          <input
                            type="text"
                            value={draft.usdt.sellEta}
                            onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, sellEta: e.target.value } })}
                            className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B]"
                          />
                        </div>
                        <div className="col-span-2">
                          <label className="block text-slate-500 font-semibold mb-1">How-To Video Link</label>
                          <input
                            type="url"
                            value={draft.usdt.videoUrl || ''}
                            onChange={(e) => setDraft({ ...draft, usdt: { ...draft.usdt, videoUrl: e.target.value } })}
                            placeholder="https://youtube.com/..."
                            className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B]"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Right column: Compact Tuition Checkout Payment Channels */}
            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3 h-fit">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-sm font-bold">Academy Class Tuition Methods</h4>
                  <p className="text-[11px] text-slate-500">
                    Toggle Active/Hidden to switch checkout dropdown channels, or tap Edit to update account details.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const newId = makeId('PAY');
                    const baseList =
                      draft.payments.length > 0 ? draft.payments : draft.paymentMethods || [];
                    const nextList: PaymentMethod[] = [
                      ...baseList,
                      {
                        id: newId,
                        label: 'New Payment Channel',
                        type: 'momo',
                        network: 'MTN Mobile Money',
                        accountName: 'VRSTRADE Enterprise',
                        accountNumber: '',
                        note: '',
                        active: true,
                      },
                    ];
                    setDraft({
                      ...draft,
                      payments: nextList,
                      paymentMethods: nextList,
                    });
                    setExpandedPaymentId(newId);
                  }}
                  className="vrs-btn-primary h-8 px-3 text-xs shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </div>

              <div className="space-y-2">
                {(draft.payments.length > 0 ? draft.payments : draft.paymentMethods || []).map((pm, idx, list) => {
                  const isOpen = expandedPaymentId === pm.id;
                  const updatePaymentsList = (nextList: PaymentMethod[]) => {
                    setDraft({ ...draft, payments: nextList, paymentMethods: nextList });
                  };
                  return (
                    <div
                      key={pm.id}
                      className="rounded-lg border border-black/10 dark:border-white/10 p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-xs text-[#11141B] dark:text-white truncate">
                            {pm.label}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-num truncate">
                            {pm.accountNumber || 'No account set'} ·{' '}
                            <span className={pm.active ? 'text-emerald-500' : 'text-slate-400'}>
                              {pm.active ? 'Active in Checkout' : 'Hidden'}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...list];
                              next[idx] = { ...pm, active: !pm.active };
                              updatePaymentsList(next);
                            }}
                            className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wide border transition-colors ${
                              pm.active
                                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25'
                                : 'border-black/15 dark:border-white/15 bg-black/5 dark:bg-white/5 text-slate-500 hover:text-[#11141B] dark:hover:text-white'
                            }`}
                          >
                            {pm.active ? 'Active' : 'Hidden'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedPaymentId(isOpen ? null : pm.id)}
                            className="text-xs font-semibold text-[#D4AF37] hover:underline px-1.5 py-1"
                          >
                            {isOpen ? 'Done' : 'Edit'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${pm.label}`}
                            onClick={() => updatePaymentsList(list.filter((x) => x.id !== pm.id))}
                            className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="pt-2.5 border-t border-black/10 dark:border-white/10 space-y-2.5">
                          <div className="flex items-end justify-between gap-2">
                            <div className="flex-1">
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">
                                Display Label
                              </label>
                              <input
                                type="text"
                                placeholder="e.g. MTN MoMo (Ghana)"
                                value={pm.label}
                                onChange={(e) => {
                                  const next = [...list];
                                  next[idx] = { ...pm, label: e.target.value };
                                  updatePaymentsList(next);
                                }}
                                className="w-full h-8 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-semibold"
                              />
                            </div>
                            <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer h-8 px-2">
                              <input
                                type="checkbox"
                                checked={pm.active}
                                onChange={(e) => {
                                  const next = [...list];
                                  next[idx] = { ...pm, active: e.target.checked };
                                  updatePaymentsList(next);
                                }}
                              />
                              Active
                            </label>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">Type</label>
                              <select
                                value={pm.type}
                                onChange={(e) => {
                                  const next = [...list];
                                  next[idx] = { ...pm, type: e.target.value as PaymentMethod['type'] };
                                  updatePaymentsList(next);
                                }}
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                              >
                                <option value="momo">MoMo (GHS)</option>
                                <option value="bank">Bank / OPay</option>
                                <option value="crypto">USDT Wallet</option>
                                <option value="cash">Cash Desk</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">Network / Bank</label>
                              <input
                                type="text"
                                value={pm.network || ''}
                                onChange={(e) => {
                                  const next = [...list];
                                  next[idx] = { ...pm, network: e.target.value };
                                  updatePaymentsList(next);
                                }}
                                placeholder="e.g. MTN MoMo / OPay"
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">Account Name</label>
                              <input
                                type="text"
                                value={pm.accountName}
                                onChange={(e) => {
                                  const next = [...list];
                                  next[idx] = { ...pm, accountName: e.target.value };
                                  updatePaymentsList(next);
                                }}
                                placeholder="e.g. VRSTRADE Enterprise"
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">
                                Account Number / Wallet
                              </label>
                              <input
                                type="text"
                                value={pm.accountNumber}
                                onChange={(e) => {
                                  const next = [...list];
                                  next[idx] = { ...pm, accountNumber: e.target.value };
                                  updatePaymentsList(next);
                                }}
                                placeholder="e.g. 054 123 4567"
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-slate-500 font-semibold mb-1">
                                Note (Optional)
                              </label>
                              <input
                                type="text"
                                value={pm.note || ''}
                                onChange={(e) => {
                                  const next = [...list];
                                  next[idx] = { ...pm, note: e.target.value };
                                  updatePaymentsList(next);
                                }}
                                placeholder="e.g. Use your name as reference"
                                className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Mentor & Trust */}
      {sub === 'mentor' && (
        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Lead Mentor / Founder Name</label>
              <input
                type="text"
                value={draft.founderName}
                onChange={(e) => setDraft({ ...draft, founderName: e.target.value })}
                placeholder="e.g. Yaw VRSTRADE"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Mentor Title / Role</label>
              <input
                type="text"
                value={draft.founderTitle}
                onChange={(e) => setDraft({ ...draft, founderTitle: e.target.value })}
                placeholder="e.g. Head Trader & Founder"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-500 font-semibold mb-1">Short Mentor Bio</label>
            <textarea
              rows={2}
              value={draft.founderBio}
              onChange={(e) => setDraft({ ...draft, founderBio: e.target.value })}
              placeholder="Brief overview of trading background and mentorship focus..."
              className="w-full p-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Story Step 1: The Early Struggle</label>
              <textarea
                rows={3}
                value={draft.storyStruggle}
                onChange={(e) => setDraft({ ...draft, storyStruggle: e.target.value })}
                placeholder="How you started and early lessons learned..."
                className="w-full p-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Story Step 2: The Breakthrough</label>
              <textarea
                rows={3}
                value={draft.storyBreakthrough}
                onChange={(e) => setDraft({ ...draft, storyBreakthrough: e.target.value })}
                placeholder="What changed your trading consistency..."
                className="w-full p-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Story Step 3: Execution Rulebook</label>
              <textarea
                rows={3}
                value={draft.storyPhilosophy}
                onChange={(e) => setDraft({ ...draft, storyPhilosophy: e.target.value })}
                placeholder="Core discipline rules taught to students..."
                className="w-full p-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-500 font-semibold mb-1">
              Update Mentor Portrait Photo (JPG / PNG)
            </label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  void compressImageToDataUrl(f, 900, 260_000)
                    .then((url) => setDraft((p) => ({ ...p, mentorPhoto: url })))
                    .catch((err) => onToast(err instanceof Error ? err.message : 'Image error', 'err'));
                }
              }}
            />
          </div>

          <div>
            <label className="block text-slate-500 font-semibold mb-2">
              Homepage Trust Stats (Shown Above Reviews &amp; Media Strip)
            </label>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {draft.stats.map((st, idx) => (
                <div key={idx} className="space-y-1.5 rounded-lg border border-black/10 dark:border-white/10 p-2.5">
                  <label className="block text-[10px] text-slate-400">Stat Value #{idx + 1}</label>
                  <input
                    type="text"
                    placeholder="e.g. 1,400+"
                    value={st.value}
                    onChange={(e) => {
                      const next = [...draft.stats];
                      next[idx] = { ...st, value: e.target.value };
                      setDraft({ ...draft, stats: next });
                    }}
                    className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-bold"
                  />
                  <label className="block text-[10px] text-slate-400">Stat Label #{idx + 1}</label>
                  <input
                    type="text"
                    placeholder="e.g. Students Mentored"
                    value={st.label}
                    onChange={(e) => {
                      const next = [...draft.stats];
                      next[idx] = { ...st, label: e.target.value };
                      setDraft({ ...draft, stats: next });
                    }}
                    className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. FAQs & Free Guide Leads */}
      {sub === 'faqs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold">FAQs</h4>
              <button
                type="button"
                onClick={() =>
                  setDraft({ ...draft, faqs: [...draft.faqs, { q: 'New Question', a: 'Answer...' }] })
                }
                className="vrs-btn-primary h-8 px-3 text-xs"
              >
                <Plus className="w-3.5 h-3.5" /> Add FAQ
              </button>
            </div>
            {draft.faqs.map((f, idx) => (
              <div key={idx} className="space-y-2 border-b border-black/5 dark:border-white/5 pb-3">
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-[10px] text-slate-500 font-semibold mb-1">Question</label>
                    <input
                      type="text"
                      placeholder="e.g. How do I start with $100?"
                      value={f.q}
                      onChange={(e) => {
                        const next = [...draft.faqs];
                        next[idx] = { ...f, q: e.target.value };
                        setDraft({ ...draft, faqs: next });
                      }}
                      className="w-full h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-semibold"
                    />
                  </div>
                  <button
                    type="button"
                    aria-label="Delete FAQ"
                    onClick={() => setDraft({ ...draft, faqs: draft.faqs.filter((_, i) => i !== idx) })}
                    className="vrs-btn-danger w-8 h-8 !p-0 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-500 font-semibold mb-1">Answer</label>
                  <textarea
                    rows={2}
                    placeholder="Clear answer shown when visitor expands this FAQ..."
                    value={f.a}
                    onChange={(e) => {
                      const next = [...draft.faqs];
                      next[idx] = { ...f, a: e.target.value };
                      setDraft({ ...draft, faqs: next });
                    }}
                    className="w-full p-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3 h-fit">
            <div className="flex items-center justify-between">
              <h4 className="font-display text-sm font-bold">Free Guide Leads ({leads.length})</h4>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    'vrstrade-leads.csv',
                    ['ID', 'Name', 'Email', 'Date'],
                    leads.map((l) => [l.id, l.name, l.email, fmtDate(l.createdAt, true)])
                  )
                }
                className="vrs-btn-secondary h-8 px-3 text-xs"
              >
                <Download className="w-3 h-3" /> Export CSV
              </button>
            </div>
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {leads.length === 0 ? (
                <p className="text-slate-500 text-xs">No free guide downloads recorded yet.</p>
              ) : (
                leads.map((l) => (
                  <div key={l.id} className="flex justify-between border-b border-black/5 dark:border-white/5 pb-1.5">
                    <span>
                      <strong>{l.name}</strong> · {l.email}
                    </span>
                    <span className="text-slate-400">{fmtDate(l.createdAt)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. Location, Contact & Terms */}
      {sub === 'contact' && (
        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Academy Location / Venue (Admin Controlled)</label>
              <input
                type="text"
                value={draft.venue}
                onChange={(e) => setDraft({ ...draft, venue: e.target.value })}
                placeholder="e.g. Online Worldwide or Physical Address"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Operating Desk Hours</label>
              <input
                type="text"
                value={draft.hours}
                onChange={(e) => setDraft({ ...draft, hours: e.target.value })}
                placeholder="e.g. Mon – Sat · 09:00 – 19:00 GMT"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-500 font-semibold mb-1">WhatsApp Number (Include Country Code)</label>
              <input
                type="text"
                value={draft.whatsapp}
                onChange={(e) => setDraft({ ...draft, whatsapp: e.target.value })}
                placeholder="e.g. +233540000000"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Direct Phone</label>
              <input
                type="text"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                placeholder="e.g. +233 54 000 0000"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Support Email</label>
              <input
                type="email"
                value={draft.email}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                placeholder="e.g. support@vrstrade.com"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Instagram URL</label>
              <input
                type="url"
                value={draft.instagram}
                onChange={(e) => setDraft({ ...draft, instagram: e.target.value })}
                placeholder="https://instagram.com/..."
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Telegram Channel URL</label>
              <input
                type="url"
                value={draft.telegram}
                onChange={(e) => setDraft({ ...draft, telegram: e.target.value })}
                placeholder="https://t.me/..."
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">X (Twitter) URL</label>
              <input
                type="url"
                value={draft.x}
                onChange={(e) => setDraft({ ...draft, x: e.target.value })}
                placeholder="https://x.com/..."
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">YouTube Channel URL</label>
              <input
                type="url"
                value={draft.youtube}
                onChange={(e) => setDraft({ ...draft, youtube: e.target.value })}
                placeholder="https://youtube.com/@..."
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Facebook Page URL</label>
              <input
                type="url"
                value={draft.facebook}
                onChange={(e) => setDraft({ ...draft, facebook: e.target.value })}
                placeholder="https://facebook.com/..."
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Free Guide Lead Headline</label>
              <input
                type="text"
                value={draft.guideTitle}
                onChange={(e) => setDraft({ ...draft, guideTitle: e.target.value })}
                placeholder="e.g. Free Institutional Trading Playbook"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Trust Strip Tagline</label>
              <input
                type="text"
                value={draft.mediaText}
                onChange={(e) => setDraft({ ...draft, mediaText: e.target.value })}
                placeholder="Tagline below homepage stats"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 font-semibold mb-1">Checkout Receipt Notice</label>
              <input
                type="text"
                value={draft.payNote}
                onChange={(e) => setDraft({ ...draft, payNote: e.target.value })}
                placeholder="e.g. Upload a clear screenshot after transfer"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-500 font-semibold mb-1">Terms &amp; Conditions (Start lines with # for section headings)</label>
            <textarea
              rows={8}
              value={draft.terms}
              onChange={(e) => setDraft({ ...draft, terms: e.target.value })}
              className="w-full p-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
            />
          </div>
        </div>
      )}

      {/* 6. Section Visibility */}
      {sub === 'visibility' && (
        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {(Object.keys(draft.show) as (keyof SiteConfig['show'])[]).map((key) => (
            <label key={key} className="flex items-center gap-2.5 p-3 rounded-lg border border-black/10 dark:border-white/10 capitalize cursor-pointer">
              <input
                type="checkbox"
                checked={draft.show[key]}
                onChange={(e) =>
                  setDraft({ ...draft, show: { ...draft.show, [key]: e.target.checked } })
                }
              />
              <span>Show {key}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
};
