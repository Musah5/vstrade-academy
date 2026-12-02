import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Check, ChevronRight, Eye, Info, Percent, RotateCcw, Settings, TrendingUp, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import type {
  ManagedPortfolio,
  ManagedRequest,
  PortfolioLogEntry,
  SiteConfig,
  UsdtOrder,
} from '../../types';
import { fmtDate, fmtGHS, fmtNGN, fmtUSD, makeId, todayIso } from '../../utils/format';
import { CopyButton } from '../CopyButton';
import { PortfolioEquityChart } from '../PortfolioEquityChart';

interface AdminManagedUsdtPanelProps {
  mode: 'managed' | 'usdt';
  cfg: SiteConfig;
  requests: ManagedRequest[];
  portfolios: ManagedPortfolio[];
  usdtOrders: UsdtOrder[];
  previewMode?: boolean;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
  onPreviewReceipt: (src: string) => void;
  onOpenSettingsPayments?: () => void;
}

export const AdminManagedUsdtPanel: React.FC<AdminManagedUsdtPanelProps> = ({
  mode,
  cfg,
  requests,
  portfolios,
  usdtOrders,
  previewMode = false,
  onToast,
  onPreviewReceipt,
  onOpenSettingsPayments,
}) => {
  const [selectedUid, setSelectedUid] = useState('');
  const [entryMode, setEntryMode] = useState<'profit' | 'loss' | 'deposit' | 'withdrawal'>('profit');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryNote, setEntryNote] = useState('');

  // Admin types both Client % and Desk % himself per pending application & active portfolio
  const [reqShareDrafts, setReqShareDrafts] = useState<Record<string, number>>({});
  const [reqShareAdminDrafts, setReqShareAdminDrafts] = useState<Record<string, number>>({});
  const [pfShareInput, setPfShareInput] = useState<number>(cfg.managed.shareClient || 70);
  const [pfShareAdminInput, setPfShareAdminInput] = useState<number>(cfg.managed.shareAdmin || 30);
  const [etaDrafts, setEtaDrafts] = useState<Record<string, string>>({});

  const activePf = portfolios.find((p) => p.uid === selectedUid) || null;

  useEffect(() => {
    if (activePf) {
      const cShare = activePf.shareClient ?? cfg.managed.shareClient;
      setPfShareInput(cShare);
      setPfShareAdminInput(activePf.shareAdmin ?? cfg.managed.shareAdmin ?? Math.max(0, 100 - cShare));
    }
  }, [activePf, cfg.managed.shareClient, cfg.managed.shareAdmin]);

  const approveManaged = async (req: ManagedRequest) => {
    const clientShare = Math.min(
      100,
      Math.max(0, Math.round(reqShareDrafts[req.uid] ?? cfg.managed.shareClient))
    );
    const adminShare = Math.min(
      100,
      Math.max(0, Math.round(reqShareAdminDrafts[req.uid] ?? cfg.managed.shareAdmin))
    );
    if (previewMode) {
      onToast(
        `Preview mode: Approved ${req.name} with ${clientShare}% / ${adminShare}% split. Sign in as Owner to save live.`
      );
      return;
    }
    try {
      await updateDoc(doc(db, 'managedRequests', req.uid), {
        status: 'approved',
        paymentStatus: 'verified',
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'managedPortfolios', req.uid), {
        uid: req.uid,
        name: req.name,
        whatsapp: req.whatsapp,
        capital: req.capital,
        adj: 0,
        pl: 0,
        equity: req.capital,
        plPct: 0,
        status: 'active',
        managedBy: cfg.founderName,
        shareClient: clientShare,
        shareAdmin: adminShare,
        note: `Portfolio initialized by desk (${clientShare}% / ${adminShare}% split).`,
        log: [],
        history: [{ date: todayIso(), equity: req.capital }],
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSelectedUid(req.uid);
      onToast(`Approved Managed Portfolio for ${req.name} (${clientShare}% / ${adminShare}% split).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `managedPortfolios/${req.uid}`);
    }
  };

  const declineManaged = async (req: ManagedRequest) => {
    if (previewMode) {
      onToast(`Preview mode: Declined request for ${req.name}. Sign in as Owner to save live.`);
      return;
    }
    try {
      await updateDoc(doc(db, 'managedRequests', req.uid), {
        status: 'declined',
        updatedAt: serverTimestamp(),
      });
      onToast(`Declined request for ${req.name}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `managedRequests/${req.uid}`);
    }
  };

  const savePortfolioSplit = async () => {
    if (!activePf) return;
    const cleanShare = Math.min(100, Math.max(0, Math.round(Number(pfShareInput) || 0)));
    const cleanAdminShare = Math.min(100, Math.max(0, Math.round(Number(pfShareAdminInput) || 0)));
    if (previewMode) {
      onToast(
        `Preview mode: Updated ${activePf.name} profit split to ${cleanShare}% / ${cleanAdminShare}%.`
      );
      return;
    }
    try {
      await updateDoc(doc(db, 'managedPortfolios', activePf.uid), {
        shareClient: cleanShare,
        shareAdmin: cleanAdminShare,
        updatedAt: serverTimestamp(),
      });
      onToast(`Profit split updated to ${cleanShare}% Client / ${cleanAdminShare}% Desk.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `managedPortfolios/${activePf.uid}`);
    }
  };

  const togglePortfolioStatus = async () => {
    if (!activePf) return;
    const nextStatus = activePf.status === 'active' ? 'paused' : 'active';
    if (previewMode) {
      onToast(`Preview mode: Portfolio ${activePf.name} status set to ${nextStatus.toUpperCase()}.`);
      return;
    }
    try {
      await updateDoc(doc(db, 'managedPortfolios', activePf.uid), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      onToast(`Portfolio status set to ${nextStatus.toUpperCase()}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `managedPortfolios/${activePf.uid}`);
    }
  };

  const computePreviewAdjustment = () => {
    if (!activePf) return null;
    const raw = Number(entryAmount);
    if (!Number.isFinite(raw) || raw === 0) return null;

    let delta = 0;
    let mappedType: PortfolioLogEntry['type'] = 'trade';
    if (entryMode === 'profit') {
      delta = Math.abs(raw);
      mappedType = 'trade';
    } else if (entryMode === 'loss') {
      delta = -Math.abs(raw);
      mappedType = 'trade';
    } else if (entryMode === 'deposit') {
      delta = Math.abs(raw);
      mappedType = 'deposit';
    } else {
      delta = -Math.abs(raw);
      mappedType = 'withdrawal';
    }

    const nextEquity = Math.max(0, Number((activePf.equity + delta).toFixed(2)));
    const appliedDelta = Number((nextEquity - activePf.equity).toFixed(2));
    const nextCapital =
      mappedType === 'deposit'
        ? Number((activePf.capital + Math.abs(appliedDelta)).toFixed(2))
        : mappedType === 'withdrawal'
        ? Math.max(0, Number((activePf.capital - Math.abs(appliedDelta)).toFixed(2)))
        : activePf.capital;
    const nextPl =
      mappedType === 'trade'
        ? Number((activePf.pl + appliedDelta).toFixed(2))
        : activePf.pl;
    const nextPct = nextCapital > 0 ? Number(((nextPl / nextCapital) * 100).toFixed(2)) : 0;

    return {
      mappedType,
      appliedDelta,
      nextCapital,
      nextPl,
      nextEquity,
      nextPct,
    };
  };

  const previewSync = computePreviewAdjustment();

  const logPortfolioAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePf) return;
    const calc = computePreviewAdjustment();
    if (!calc || calc.appliedDelta === 0) {
      onToast('Enter a non-zero USD profit, loss, deposit, or withdrawal amount.', 'err');
      return;
    }

    const { mappedType, appliedDelta, nextCapital, nextPl, nextEquity, nextPct } = calc;

    if (previewMode) {
      setEntryAmount('');
      setEntryNote('');
      onToast(
        `Preview mode: Synced ${appliedDelta >= 0 ? 'profit' : 'loss'} (${appliedDelta >= 0 ? '+' : ''}${fmtUSD(appliedDelta)}) → Balance ${fmtUSD(nextEquity)}.`
      );
      return;
    }

    const defaultLabel =
      entryMode === 'profit'
        ? 'Trade Profit'
        : entryMode === 'loss'
        ? 'Trade Loss'
        : entryMode === 'deposit'
        ? 'Capital Deposit'
        : 'Capital Withdrawal';

    const entry: PortfolioLogEntry = {
      id: makeId('LOG'),
      type: mappedType,
      amount: appliedDelta,
      note: entryNote.trim() || defaultLabel,
      date: todayIso(),
      equityAfter: nextEquity,
    };

    const existingHistory =
      activePf.history && activePf.history.length > 0
        ? activePf.history
        : [{ date: todayIso(), equity: activePf.capital }];

    try {
      await updateDoc(doc(db, 'managedPortfolios', activePf.uid), {
        capital: nextCapital,
        pl: nextPl,
        equity: nextEquity,
        plPct: nextPct,
        log: [...activePf.log.slice(-290), entry],
        history: [...existingHistory.slice(-55), { date: todayIso(), equity: nextEquity }],
        updatedAt: serverTimestamp(),
      });
      setEntryAmount('');
      setEntryNote('');
      onToast(
        `Synced ${appliedDelta >= 0 ? '+' : ''}${fmtUSD(appliedDelta)} → New Balance ${fmtUSD(nextEquity)}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `managedPortfolios/${activePf.uid}`);
    }
  };

  const undoLastEntry = async () => {
    if (!activePf || activePf.log.length === 0) return;
    if (previewMode) {
      onToast('Preview mode: Reverted last entry locally.');
      return;
    }
    const last = activePf.log[activePf.log.length - 1];
    const nextLog = activePf.log.slice(0, -1);
    const nextHistory = activePf.history.length > 1 ? activePf.history.slice(0, -1) : activePf.history;
    const nextCapital =
      last.type === 'deposit'
        ? Math.max(0, activePf.capital - Math.abs(last.amount))
        : last.type === 'withdrawal'
        ? activePf.capital + Math.abs(last.amount)
        : activePf.capital;
    const nextPl = last.type === 'trade' ? activePf.pl - last.amount : activePf.pl;
    const nextEquity = Math.max(0, Number((activePf.equity - last.amount).toFixed(2)));
    const nextPct = nextCapital > 0 ? Number(((nextPl / nextCapital) * 100).toFixed(2)) : 0;
    try {
      await updateDoc(doc(db, 'managedPortfolios', activePf.uid), {
        capital: nextCapital,
        pl: Number(nextPl.toFixed(2)),
        equity: nextEquity,
        plPct: nextPct,
        log: nextLog,
        history: nextHistory,
        updatedAt: serverTimestamp(),
      });
      onToast('Reverted last ledger entry.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `managedPortfolios/${activePf.uid}`);
    }
  };

  const updateUsdtStatus = async (order: UsdtOrder, nextStatus: UsdtOrder['status']) => {
    const eta = etaDrafts[order.id] ?? order.eta ?? '';
    if (previewMode) {
      onToast(`Preview mode: Order ${order.id} marked ${nextStatus}.`);
      return;
    }
    try {
      await updateDoc(doc(db, 'usdtOrders', order.id), {
        status: nextStatus,
        eta,
        updatedAt: serverTimestamp(),
      });
      onToast(`Order ${order.id} marked ${nextStatus}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `usdtOrders/${order.id}`);
    }
  };

  if (mode === 'managed') {
    const pendingReqs = requests.filter((r) => r.status === 'pending');
    const processedReqs = requests.filter((r) => r.status !== 'pending');
    return (
      <div className="space-y-6">
        <div className="rounded-xl border border-amber-500/35 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-amber-500">
              Pending Managed Applications ({pendingReqs.length})
            </h3>
            <span className="text-[11px] font-mono-num text-slate-500">
              {pendingReqs.length > 0 ? 'Swipe / Scroll ← → · ' : ''}
              Total: {requests.length} · Processed: {processedReqs.length}
            </span>
          </div>

          {pendingReqs.length === 0 ? (
            <p className="text-xs text-slate-500">
              No pending managed account requests right now. New submissions from students appear here immediately.
            </p>
          ) : (
            <div className="flex flex-nowrap gap-3.5 overflow-x-auto overscroll-x-contain snap-x snap-mandatory pb-2.5">
              {pendingReqs.map((r) => {
                const chosenShare = reqShareDrafts[r.uid] ?? cfg.managed.shareClient;
                const chosenAdminShare = reqShareAdminDrafts[r.uid] ?? cfg.managed.shareAdmin;
                const hasProof = Boolean(r.receipt || r.txn || r.paymentStatus === 'proof_submitted');
                return (
                  <div
                    key={r.uid}
                    className="w-[305px] sm:w-[345px] shrink-0 snap-start rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1]/50 dark:bg-[#090B0E]/60 p-4 flex flex-col justify-between gap-3 text-xs"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-bold text-sm text-[#11141B] dark:text-white block truncate">
                            {r.name}
                          </span>
                          {r.email && <span className="text-[11px] text-slate-500 block truncate">{r.email}</span>}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded font-mono-num text-[10px] font-bold uppercase shrink-0 ${
                            hasProof
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {hasProof ? 'Proof Attached' : 'No Proof'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-500">
                          Capital: <strong className="font-mono-num text-[#D4AF37]">{fmtUSD(r.capital)}</strong>
                        </span>
                        <span className="text-slate-400 font-mono-num text-[10px]">
                          {fmtDate(r.updatedAt || r.createdAt, true)}
                        </span>
                      </div>

                      {/* Essential Copyable Fields Only: WhatsApp + UID */}
                      <div className="space-y-1 font-mono-num text-[11px] text-slate-500">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate">{r.whatsapp}</span>
                          <CopyButton value={r.whatsapp} label="WhatsApp" variant="compact" onToast={onToast} />
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                          <span className="truncate">UID: {r.uid}</span>
                          <CopyButton value={r.uid} label="UID" variant="compact" onToast={onToast} />
                        </div>
                      </div>

                      {r.payMethod && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                          Channel: <strong>{r.payMethod}</strong>
                          {r.txn ? ` · ${r.txn}` : ''}
                        </div>
                      )}
                      {r.brokerDetails && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300 break-words">
                          Broker / Account: <strong>{r.brokerDetails}</strong>
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-black/10 dark:border-white/10">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-500">Split (C/D):</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={chosenShare}
                            onChange={(e) =>
                              setReqShareDrafts((p) => ({
                                ...p,
                                [r.uid]: Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0))),
                              }))
                            }
                            aria-label="Client share percentage"
                            className="w-12 h-7 px-1.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-center font-bold text-[#11141B] dark:text-white"
                          />
                          <span className="text-slate-400 font-bold">/</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={chosenAdminShare}
                            onChange={(e) =>
                              setReqShareAdminDrafts((p) => ({
                                ...p,
                                [r.uid]: Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0))),
                              }))
                            }
                            aria-label="Desk share percentage"
                            className="w-12 h-7 px-1.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-center font-bold text-[#11141B] dark:text-white"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => void approveManaged(r)}
                            className="vrs-btn-emerald h-8 px-2.5 text-[11px]"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => void declineManaged(r)}
                            className="vrs-btn-danger h-8 px-2.5 text-[11px]"
                          >
                            Decline
                          </button>
                        </div>
                        {r.receipt && (
                          <button
                            type="button"
                            onClick={() => onPreviewReceipt(r.receipt || '')}
                            className="vrs-btn-gold-outline h-8 px-2.5 text-[11px]"
                          >
                            <Eye className="w-3 h-3" /> Receipt
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {processedReqs.length > 0 && (
            <div className="pt-3 border-t border-black/10 dark:border-white/10 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <span>Processed Applications ({processedReqs.length})</span>
                <span className="font-mono-num font-normal">Swipe ← →</span>
              </div>
              <div className="flex flex-nowrap gap-2.5 overflow-x-auto pb-1.5">
                {processedReqs.slice(0, 10).map((r) => (
                  <div
                    key={r.uid}
                    className="w-[270px] shrink-0 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1]/50 dark:bg-[#090B0E]/60 px-3 py-2 text-xs space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold truncate">{r.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded font-mono-num text-[10px] font-bold uppercase shrink-0 ${
                          r.status === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-rose-500/15 text-rose-500'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5 text-[11px] text-slate-500 font-mono-num">
                      <span className="truncate">
                        {fmtUSD(r.capital)} · {r.whatsapp}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <CopyButton value={r.whatsapp} label="WhatsApp" variant="compact" onToast={onToast} />
                        <CopyButton value={r.uid} label="UID" variant="compact" onToast={onToast} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {portfolios.length === 0 ? (
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-8 text-center text-sm text-slate-500">
            No active managed portfolios yet.
          </div>
        ) : (
          <div className="space-y-4">
            {/* Clean Compact Managed Client List (Tap Client to View & Edit Only That Account) */}
            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] overflow-hidden">
              <div className="px-4 py-3 border-b border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#11141B] dark:text-white">
                    Managed Clients ({portfolios.length})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Tap any client to open and edit their balance, P/L, profit split &amp; status.
                  </p>
                </div>
                {activePf && (
                  <button
                    type="button"
                    onClick={() => setSelectedUid('')}
                    className="vrs-btn-secondary h-8 px-3 text-[11px]"
                  >
                    <X className="w-3.5 h-3.5" /> Collapse Editor
                  </button>
                )}
              </div>

              <div className="divide-y divide-black/8 dark:divide-white/8">
                {portfolios.map((pf) => {
                  const splitClient = pf.shareClient ?? cfg.managed.shareClient;
                  const splitAdmin = pf.shareAdmin ?? cfg.managed.shareAdmin ?? Math.max(0, 100 - splitClient);
                  const isSelected = activePf?.uid === pf.uid;
                  return (
                    <button
                      key={pf.uid}
                      type="button"
                      onClick={() => setSelectedUid((curr) => (curr === pf.uid ? '' : pf.uid))}
                      aria-expanded={isSelected}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors ${
                        isSelected
                          ? 'bg-[#D4AF37]/12 border-l-4 border-l-[#D4AF37]'
                          : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm text-[#11141B] dark:text-white truncate">
                            {pf.name}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-mono-num text-[10px] font-bold uppercase ${
                              pf.status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-[#22E6B8]'
                                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {pf.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-num mt-0.5">
                          Split: {splitClient}% / {splitAdmin}% · P/L: {pf.pl >= 0 ? '+' : ''}
                          {fmtUSD(pf.pl)}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right font-mono-num">
                          <div className="text-sm font-extrabold text-[#D4AF37]">
                            {fmtUSD(pf.equity)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {isSelected ? 'Editing' : 'Tap to edit'}
                          </div>
                        </div>
                        <ChevronRight
                          className={`w-4 h-4 text-slate-400 transition-transform ${
                            isSelected ? 'rotate-90 text-[#D4AF37]' : ''
                          }`}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {activePf && (
              <div className="rounded-xl border-2 border-[#D4AF37]/45 bg-[#F3F5F8] dark:bg-[#11151B] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-4">
                  <div>
                    <h3 className="font-display text-lg font-bold flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[#D4AF37]" /> {activePf.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 font-mono-num mt-0.5">
                      <span>{activePf.whatsapp || 'Managed Account'} · Status: {activePf.status.toUpperCase()}</span>
                      {activePf.whatsapp && (
                        <CopyButton value={activePf.whatsapp} label="WhatsApp" variant="compact" onToast={onToast} />
                      )}
                      <CopyButton value={activePf.uid} label="UID" variant="compact" onToast={onToast} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void togglePortfolioStatus()}
                      className={`inline-flex items-center justify-center h-8 px-3 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                        activePf.status === 'active'
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20'
                          : 'border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20'
                      }`}
                    >
                      {activePf.status === 'active' ? 'Active' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void undoLastEntry()}
                      disabled={activePf.log.length === 0}
                      className="vrs-btn-secondary h-8 px-3 text-xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Undo Last
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedUid('')}
                      aria-label="Close client editor"
                      className="vrs-btn-secondary w-8 h-8 !p-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Live Synced Balance / Equity KPI Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-[#D4AF37]/35 bg-[#E9ECF1] dark:bg-[#090B0E] p-3.5">
                    <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                      Current Balance (Equity)
                    </span>
                    <div className="font-mono-num text-xl font-extrabold text-[#D4AF37] mt-0.5">
                      {fmtUSD(activePf.equity)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-3.5">
                    <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                      Deposited Capital
                    </span>
                    <div className="font-mono-num text-xl font-extrabold text-[#11141B] dark:text-white mt-0.5">
                      {fmtUSD(activePf.capital)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-3.5">
                    <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                      Net Profit / Loss
                    </span>
                    <div
                      className={`font-mono-num text-xl font-extrabold mt-0.5 ${
                        activePf.pl >= 0 ? 'text-emerald-600 dark:text-[#22E6B8]' : 'text-rose-500'
                      }`}
                    >
                      {activePf.pl >= 0 ? '+' : ''}
                      {fmtUSD(activePf.pl)}
                      <span className="text-xs ml-1.5 font-semibold">
                        ({activePf.capital > 0 ? `${((activePf.pl / activePf.capital) * 100).toFixed(1)}%` : '0%'})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Live Equity & P/L Line Chart (Moves Up on Profit, Down on Loss) */}
                <PortfolioEquityChart
                  points={activePf.history || []}
                  capital={activePf.capital}
                  equity={activePf.equity}
                  pl={activePf.pl}
                  previewEquity={previewSync ? previewSync.nextEquity : null}
                  title={`Manager Performance Line Chart · ${activePf.name}`}
                />

                {/* Admin Profit / Loss Entry Form (Automatically Syncs Current Balance & Student Chart) */}
                <form
                  onSubmit={logPortfolioAdjustment}
                  className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#11141B] dark:text-white">
                      Update Profit / Loss (Auto-Syncs Current Balance &amp; Student View)
                    </span>
                    <div className="inline-flex flex-wrap rounded-lg border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-0.5 gap-0.5">
                      {(
                        [
                          ['profit', 'Profit (+)', 'bg-emerald-600 text-white'],
                          ['loss', 'Loss (-)', 'bg-rose-600 text-white'],
                          ['deposit', 'Deposit (+)', 'bg-[#D4AF37] text-[#090B0E]'],
                          ['withdrawal', 'Withdraw (-)', 'bg-amber-600 text-white'],
                        ] as const
                      ).map(([modeKey, modeLabel, activeClass]) => (
                        <button
                          key={modeKey}
                          type="button"
                          onClick={() => setEntryMode(modeKey)}
                          className={`px-2.5 py-1.5 rounded-md text-[11px] font-bold transition-colors ${
                            entryMode === modeKey
                              ? activeClass
                              : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
                          }`}
                        >
                          {modeLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        {entryMode === 'profit'
                          ? 'Profit Amount (USD)'
                          : entryMode === 'loss'
                          ? 'Loss Amount (USD)'
                          : entryMode === 'deposit'
                          ? 'Deposit Amount (USD)'
                          : 'Withdrawal Amount (USD)'}
                      </label>
                      <div className="relative">
                        <span
                          aria-hidden="true"
                          className={`absolute left-3 top-1/2 -translate-y-1/2 font-mono-num text-xs font-extrabold ${
                            entryMode === 'loss' || entryMode === 'withdrawal'
                              ? 'text-rose-500'
                              : 'text-emerald-600 dark:text-[#22E6B8]'
                          }`}
                        >
                          {entryMode === 'loss' || entryMode === 'withdrawal' ? '-$' : '+$'}
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          placeholder={entryMode === 'loss' ? '45' : '150'}
                          value={entryAmount}
                          onChange={(e) => setEntryAmount(e.target.value)}
                          required
                          className="w-full h-10 pl-9 pr-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num text-xs font-bold"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                        Pair or Session Note
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. XAUUSD NY Session"
                        value={entryNote}
                        onChange={(e) => setEntryNote(e.target.value)}
                        className="w-full h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] text-xs"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="submit"
                        className={`w-full h-10 px-4 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                          entryMode === 'loss'
                            ? 'vrs-btn-danger'
                            : entryMode === 'profit'
                            ? 'vrs-btn-emerald'
                            : 'vrs-btn-primary'
                        }`}
                      >
                        {entryMode === 'profit'
                          ? 'Record Profit'
                          : entryMode === 'loss'
                          ? 'Record Loss'
                          : entryMode === 'deposit'
                          ? 'Add Deposit'
                          : 'Log Withdrawal'}
                      </button>
                    </div>
                  </div>

                  {previewSync && (
                    <div className="pt-2 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num">
                      <span className="text-slate-600 dark:text-slate-300">
                        Auto-Sync Preview:{' '}
                        <strong
                          className={
                            previewSync.appliedDelta >= 0
                              ? 'text-emerald-600 dark:text-[#22E6B8]'
                              : 'text-rose-500'
                          }
                        >
                          {previewSync.appliedDelta >= 0 ? '+' : ''}
                          {fmtUSD(previewSync.appliedDelta)}
                        </strong>
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        New Balance:{' '}
                        <strong className="text-[#D4AF37]">{fmtUSD(previewSync.nextEquity)}</strong>
                        {' · '}Total P/L:{' '}
                        <strong
                          className={
                            previewSync.nextPl >= 0
                              ? 'text-emerald-600 dark:text-[#22E6B8]'
                              : 'text-rose-500'
                          }
                        >
                          {previewSync.nextPl >= 0 ? '+' : ''}
                          {fmtUSD(previewSync.nextPl)} ({previewSync.nextPct}%)
                        </strong>
                      </span>
                    </div>
                  )}
                </form>

                {/* Admin Profit Percentage Control */}
                <div className="rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Percent className="w-4 h-4 text-[#D4AF37]" />
                      <span>
                        <strong>Profit Split:</strong>{' '}
                        <span className="font-mono-num text-[#D4AF37] font-bold">
                          {pfShareInput}% Client / {pfShareAdminInput}% Desk
                        </span>
                      </span>
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-500 pl-6">
                      Est. Profit Payouts: Client{' '}
                      <strong className="text-emerald-500">
                        {fmtUSD(activePf.pl > 0 ? (activePf.pl * pfShareInput) / 100 : 0)}
                      </strong>{' '}
                      · Desk{' '}
                      <strong className="text-[#D4AF37]">
                        {fmtUSD(activePf.pl > 0 ? (activePf.pl * pfShareAdminInput) / 100 : 0)}
                      </strong>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      Client %
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={pfShareInput}
                        onChange={(e) =>
                          setPfShareInput(
                            Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)))
                          )
                        }
                        aria-label="Client profit share percentage"
                        className="w-16 h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-center font-bold text-[#11141B] dark:text-white"
                      />
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                      Desk %
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={pfShareAdminInput}
                        onChange={(e) =>
                          setPfShareAdminInput(
                            Math.min(100, Math.max(0, Math.round(Number(e.target.value) || 0)))
                          )
                        }
                        aria-label="Desk profit share percentage"
                        className="w-16 h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-center font-bold text-[#11141B] dark:text-white"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void savePortfolioSplit()}
                      className="vrs-btn-emerald h-8 px-3.5 text-xs"
                    >
                      Save Split
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {[...activePf.log].reverse().map((l) => (
                    <div
                      key={l.id}
                      className="flex items-center justify-between text-xs border-b border-black/5 dark:border-white/5 pb-2"
                    >
                      <span>
                        <strong className="uppercase mr-2">[{l.type}]</strong>
                        {l.note} ({l.date})
                      </span>
                      <span
                        className={`font-mono-num font-bold ${
                          l.amount >= 0 ? 'text-emerald-500' : 'text-rose-500'
                        }`}
                      >
                        {l.amount >= 0 ? '+' : ''}
                        {fmtUSD(l.amount)} &rarr; {fmtUSD(l.equityAfter)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // USDT Desk Manager View
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#D4AF37]/30 bg-[#D4AF37]/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-2.5">
          <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-[#11141B] dark:text-white block">
              USDT Desk Queue &amp; Order Verification Guide
            </span>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
              1) Click <strong>View</strong> to inspect payment receipt or check the TX hash. 2) Type a clear <strong>ETA note</strong> (e.g. &quot;Sending in 5 mins&quot;). 3) Click <strong>Process</strong> while sending, then <strong>Complete</strong> once settled.
            </p>
          </div>
        </div>
        {onOpenSettingsPayments && (
          <button
            type="button"
            onClick={onOpenSettingsPayments}
            className="vrs-btn-gold-outline h-8 px-3 text-xs shrink-0 self-start sm:self-center"
          >
            <Settings className="w-3.5 h-3.5" /> Edit USDT Rates &amp; Wallets
          </button>
        )}
      </div>

      <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-black/10 dark:border-white/10 text-slate-500 uppercase">
            <tr>
              <th className="py-3 px-4">Order</th>
              <th className="py-3 px-4">Client</th>
              <th className="py-3 px-4">Amount &amp; Destination</th>
              <th className="py-3 px-4">Proof</th>
              <th className="py-3 px-4">Status &amp; ETA Note</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/5 dark:divide-white/5">
            {usdtOrders.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 px-4 text-center text-slate-500">
                  No Buy or Sell USDT orders yet. Configure your MoMo, OPay, Bank &amp; TRC20/BEP20/ERC20 wallets under Site Settings &rarr; Rates, Payments &amp; USDT.
                </td>
              </tr>
            ) : (
              usdtOrders.map((o) => {
                const payoutAmtFormatted = o.cur === 'GHS' ? fmtGHS(o.total) : fmtNGN(o.total);
                return (
                  <tr key={o.id} className="align-top hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 space-y-1.5 min-w-[205px]">
                      <div className="font-mono-num font-bold text-[#D4AF37]">
                        {o.side.toUpperCase()} {o.amount} USDT
                      </div>
                      <div className="font-mono-num text-[11px] text-slate-600 dark:text-slate-300">
                        {payoutAmtFormatted} · {o.network}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono-num text-[10px] text-slate-500">
                        <span>{o.id}</span>
                        <CopyButton
                          value={o.id}
                          label="Order ID"
                          variant="compact"
                          onToast={onToast}
                        />
                        <span>· {fmtDate(o.createdAt, true)}</span>
                      </div>
                    </td>

                    <td className="py-3.5 px-4 space-y-1.5 min-w-[180px]">
                      <div className="font-semibold text-[#11141B] dark:text-white">{o.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 font-mono-num">
                        <span>{o.whatsapp}</span>
                        <CopyButton
                          value={o.whatsapp}
                          label="WhatsApp"
                          variant="compact"
                          onToast={onToast}
                        />
                      </div>
                      {o.email && (
                        <div className="text-[11px] text-slate-500 truncate max-w-[175px]">
                          {o.email}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 min-w-[265px] max-w-[330px] space-y-2">
                      {o.side === 'buy' ? (
                        <div className="rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/8 p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-[#9A7412] dark:text-[#F3CE68]">
                              Send USDT To ({o.network})
                            </span>
                            <CopyButton
                              value={o.wallet || ''}
                              label="Copy Wallet"
                              variant="prominent"
                              onToast={onToast}
                            />
                          </div>
                          <code className="block font-mono-num text-[11px] font-bold text-[#11141B] dark:text-white break-all">
                            {o.wallet || 'No wallet provided'}
                          </code>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/8 p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-[#22E6B8]">
                                Cash Payout ({payoutAmtFormatted})
                              </span>
                              <CopyButton
                                value={o.payout || ''}
                                label="Copy Account"
                                variant="prominent"
                                onToast={onToast}
                              />
                            </div>
                            <div className="font-mono-num text-[11px] font-bold text-[#11141B] dark:text-white break-words">
                              {o.payout || 'No payout details provided'}
                            </div>
                          </div>
                          {o.wallet && (
                            <div className="text-[10px] text-slate-500 font-mono-num truncate max-w-[260px]">
                              From wallet: {o.wallet}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 space-y-1.5">
                      {o.receipt && (
                        <button
                          type="button"
                          onClick={() => onPreviewReceipt(o.receipt || '')}
                          className="vrs-btn-gold-outline h-8 px-2.5 text-xs"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                      )}
                      {o.txn ? (
                        <div className="font-mono-num text-[11px] text-slate-500 truncate max-w-[120px]" title={o.txn}>
                          {o.txn}
                        </div>
                      ) : !o.receipt ? (
                        <span className="text-slate-400 font-mono-num text-[11px]">None</span>
                      ) : null}
                    </td>

                    <td className="py-3.5 px-4 space-y-1">
                      <span className="uppercase font-bold block">{o.status}</span>
                      <input
                        type="text"
                        aria-label={`ETA note for ${o.name}`}
                        value={etaDrafts[o.id] ?? o.eta ?? ''}
                        onChange={(e) => setEtaDrafts((p) => ({ ...p, [o.id]: e.target.value }))}
                        placeholder="e.g. 5–15 mins"
                        className="h-7 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-[11px] w-32"
                      />
                    </td>

                    <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => void updateUsdtStatus(o, 'processing')}
                        className="inline-flex items-center justify-center h-8 px-2.5 rounded-lg border border-sky-500/40 text-sky-500 hover:bg-sky-500/10 text-xs font-semibold cursor-pointer transition-colors"
                      >
                        Process
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateUsdtStatus(o, 'completed')}
                        className="vrs-btn-emerald h-8 px-3 text-xs"
                      >
                        <Check className="w-3 h-3" /> Complete
                      </button>
                      <button
                        type="button"
                        onClick={() => void updateUsdtStatus(o, 'declined')}
                        className="vrs-btn-danger h-8 px-2.5 text-xs"
                      >
                        Decline
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
