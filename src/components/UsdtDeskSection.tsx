import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeftRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  HelpCircle,
  MessageCircle,
  PlayCircle,
  Search,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AppRoute, SiteConfig, UsdtOrder, UserProfile } from '../types';
import { copyTextWithFallback } from '../utils/clipboard';
import {
  buildWhatsAppLink,
  fmtDate,
  fmtGHS,
  fmtNGN,
  makeId,
  scrollToFirstError,
  toYoutubeEmbed,
  validatePayoutDestination,
  validateWalletAddress,
} from '../utils/format';
import { getEnabledUsdtNetworks, normalizeUsdtNetworkName } from '../utils/usdtNetworks';
import { ConfirmationDialog, type ConfirmationSummaryItem } from './ConfirmationDialog';
import { PaymentMethodDropdown } from './PaymentMethodDropdown';
import { ReceiptUploader } from './ReceiptUploader';
import { Reveal } from './Reveal';

interface UsdtDeskSectionProps {
  cfg: SiteConfig;
  user: User | null;
  profile: UserProfile | null;
  orders: UsdtOrder[];
  onSignIn: () => void;
  onNavigate?: (route: AppRoute, sectionId?: string) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

type LocalRail = 'momo' | 'opay' | 'bank';

export const UsdtDeskSection: React.FC<UsdtDeskSectionProps> = ({
  cfg,
  user,
  profile,
  orders,
  onSignIn,
  onNavigate,
  onToast,
}) => {
  const [side, setSide] = useState<'buy' | 'sell'>('buy');
  const [cur, setCur] = useState<'GHS' | 'NGN'>('GHS');
  const [localRail, setLocalRail] = useState<LocalRail>('momo');
  const enabledNetworks = useMemo(() => getEnabledUsdtNetworks(cfg.usdt), [cfg.usdt]);
  const [amount, setAmount] = useState<number>(100);
  const [network, setNetwork] = useState<string>(enabledNetworks[0]?.name || 'TRC20');
  const [wallet, setWallet] = useState('');
  const [payout, setPayout] = useState('');
  const [txn, setTxn] = useState('');
  const [name, setName] = useState(profile?.name || user?.displayName || '');
  const [email, setEmail] = useState(profile?.email || user?.email || '');
  const [whatsapp, setWhatsapp] = useState(profile?.whatsapp || '');
  const [receipt, setReceipt] = useState('');
  const [receiptThumb, setReceiptThumb] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');
  const [trackQuery, setTrackQuery] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submittedNotice, setSubmittedNotice] = useState<{
    id: string;
    side: 'buy' | 'sell';
    amount: number;
    cur: 'GHS' | 'NGN';
    total: number;
    network: string;
    eta: string;
    name: string;
    whatsapp: string;
  } | null>(null);

  const noticeRef = useRef<HTMLDivElement>(null);
  const amountRef = useRef<HTMLDivElement>(null);
  const walletRef = useRef<HTMLDivElement>(null);
  const payoutRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLDivElement>(null);
  const whatsappRef = useRef<HTMLDivElement>(null);
  const proofRef = useRef<HTMLDivElement>(null);

  const walletCheck = useMemo(() => validateWalletAddress(wallet, network), [wallet, network]);
  const payoutCheck = useMemo(() => validatePayoutDestination(payout), [payout]);

  useEffect(() => {
    if (enabledNetworks.length === 0) {
      if (network !== '') setNetwork('');
      return;
    }
    if (!enabledNetworks.some((n) => normalizeUsdtNetworkName(n.name) === normalizeUsdtNetworkName(network))) {
      setNetwork(enabledNetworks[0].name);
    }
  }, [enabledNetworks, network]);

  if (!cfg.show.usdt || !cfg.usdt.enabled) return null;

  const rate =
    side === 'buy'
      ? cur === 'GHS'
        ? Number(cfg.usdt.buyGHS || 0)
        : Number(cfg.usdt.buyNGN || 0)
      : cur === 'GHS'
      ? Number(cfg.usdt.sellGHS || 0)
      : Number(cfg.usdt.sellNGN || 0);

  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const totalLocal = safeAmount * rate;
  const rateUnavailable = !(rate > 0);
  const networksUnavailable = enabledNetworks.length === 0;
  const eta = side === 'buy' ? cfg.usdt.buyEta : cfg.usdt.sellEta;

  const selectedNetObj = enabledNetworks.find(
    (n) => normalizeUsdtNetworkName(n.name) === normalizeUsdtNetworkName(network)
  );
  const depositAddress =
    selectedNetObj?.depositAddress ||
    (network === 'TRC20'
      ? cfg.usdt.trc20Address
      : network === 'BEP20'
      ? cfg.usdt.bep20Address
      : cfg.usdt.erc20Address);

  const clearError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleCurrencyChange = (nextCur: 'GHS' | 'NGN') => {
    setCur(nextCur);
    setLocalRail(nextCur === 'GHS' ? 'momo' : 'opay');
  };

  const selectedRailValue = `${localRail}-${cur}`;

  const handlePaymentRailSelect = (val: string) => {
    const [rail, nextCur] = val.split('-') as [LocalRail, 'GHS' | 'NGN'];
    if (nextCur === 'GHS' || nextCur === 'NGN') {
      setCur(nextCur);
    }
    if (rail === 'momo' || rail === 'opay' || rail === 'bank') {
      setLocalRail(rail);
    }
  };

  const paymentMethodOptions = [
    {
      value: 'momo-GHS',
      label: 'MTN Mobile Money (GHS)',
      sublabel: 'Instant Ghana MoMo settlement',
      badge: 'GHS',
      kind: 'momo' as const,
    },
    {
      value: 'opay-NGN',
      label: 'OPay Digital Bank (NGN)',
      sublabel: 'Instant Nigeria OPay transfer',
      badge: 'NGN',
      kind: 'opay' as const,
    },
    {
      value: 'bank-GHS',
      label: 'Ghana Bank Transfer (GHS)',
      sublabel: 'Local Ghanaian bank transfer',
      badge: 'GHS',
      kind: 'bank' as const,
    },
    {
      value: 'bank-NGN',
      label: 'Nigerian Bank Transfer (NGN)',
      sublabel: 'Local Nigerian bank transfer',
      badge: 'NGN',
      kind: 'bank' as const,
    },
  ];

  // Resolve active settlement destination for Buy side
  const activeBuyChannel =
    localRail === 'momo'
      ? {
          networkLabel: 'MTN Mobile Money (GHS)',
          accountName: cfg.usdt.momoName || 'VRSTRADE Enterprise',
          accountNumber: cfg.usdt.momoNumber || '+233 54 000 0000',
        }
      : localRail === 'opay'
      ? {
          networkLabel: 'OPay Digital Bank (NGN)',
          accountName: cfg.usdt.opayName || cfg.usdt.momoName || 'VRSTRADE Enterprise',
          accountNumber: cfg.usdt.opayNumber || '9000000000',
        }
      : {
          networkLabel: cur === 'GHS' ? 'Ghana Bank Transfer' : 'Nigerian Bank Transfer',
          accountName: cfg.usdt.bankAccountName || cfg.usdt.momoName || 'VRSTRADE Academy Desk',
          accountNumber: cfg.usdt.bankDetails || 'Request Bank Tag via WhatsApp',
        };

  const handleCopy = async (val: string, key: string) => {
    const ok = await copyTextWithFallback(val);
    if (ok) {
      setCopiedKey(key);
      onToast('Copied ✓');
      window.setTimeout(() => setCopiedKey(''), 1800);
    } else {
      onToast('Unable to copy automatically — please copy manually.', 'err');
    }
  };

  const cleanName = (name || profile?.name || user?.displayName || '').trim();
  const cleanEmail = (email || profile?.email || user?.email || '').trim();
  const cleanWa = (whatsapp || profile?.whatsapp || '').trim();

  const handlePreSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (networksUnavailable || !network) {
      onToast('No USDT networks are currently active on the desk.', 'err');
      return;
    }
    if (rateUnavailable) {
      onToast(`${cur} ${side} rate is currently paused by the desk.`, 'err');
      return;
    }

    const nextErrors: Record<string, string> = {};
    const orderedErrorEls: Array<HTMLElement | null> = [];

    if (safeAmount < cfg.usdt.minUSDT || safeAmount > cfg.usdt.maxUSDT) {
      nextErrors.amount = `Order amount must be between ${cfg.usdt.minUSDT} and ${cfg.usdt.maxUSDT} USDT.`;
      orderedErrorEls.push(amountRef.current);
    }

    if (!walletCheck.valid) {
      nextErrors.wallet = walletCheck.reason;
      orderedErrorEls.push(walletRef.current);
    }

    if (side === 'sell' && !payoutCheck.valid) {
      nextErrors.payout = payoutCheck.reason;
      orderedErrorEls.push(payoutRef.current);
    }

    if (!cleanName) {
      nextErrors.name = 'Enter your full name.';
      orderedErrorEls.push(nameRef.current);
    }

    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      nextErrors.email = 'Enter a valid email address.';
      orderedErrorEls.push(emailRef.current);
    }

    if (cleanWa.replace(/[^\d]/g, '').length < 7) {
      nextErrors.whatsapp = 'Enter a valid WhatsApp number (at least 7 digits).';
      orderedErrorEls.push(whatsappRef.current);
    }

    if (!receipt && !txn.trim()) {
      nextErrors.proof = 'Attach a payment screenshot or paste your transaction reference / TxID hash.';
      orderedErrorEls.push(proofRef.current);
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      const firstKey = Object.keys(nextErrors)[0];
      onToast(nextErrors[firstKey], 'err');
      scrollToFirstError(orderedErrorEls);
      return;
    }

    setFieldErrors({});
    if (!user) {
      onSignIn();
      return;
    }

    setConfirmOpen(true);
  };

  const executeSubmitOrder = async () => {
    if (!user) {
      setConfirmOpen(false);
      onSignIn();
      return;
    }

    setSubmitting(true);
    const id = makeId('USDT');
    try {
      await setDoc(doc(db, 'usdtOrders', id), {
        id,
        ownerUid: user.uid,
        side,
        amount: safeAmount,
        cur,
        rate,
        total: Number(totalLocal.toFixed(2)),
        network,
        wallet: walletCheck.normalized,
        ...(side === 'sell' ? { payout: payoutCheck.normalized } : {}),
        ...(txn.trim() ? { txn: txn.trim() } : {}),
        ...(receipt ? { receipt } : {}),
        ...(receiptThumb ? { receiptThumb } : {}),
        name: cleanName,
        email: cleanEmail,
        whatsapp: cleanWa,
        eta,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setConfirmOpen(false);
      setSubmittedNotice({
        id,
        side,
        amount: safeAmount,
        cur,
        total: Number(totalLocal.toFixed(2)),
        network,
        eta,
        name: cleanName,
        whatsapp: cleanWa,
      });
      onToast(`Verification pending · Order ${id} received.`);
      setTxn('');
      setReceipt('');
      setReceiptThumb('');
      setFieldErrors({});
      window.setTimeout(() => {
        noticeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'usdtOrders');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedRailLabel =
    paymentMethodOptions.find((o) => o.value === selectedRailValue)?.label ||
    activeBuyChannel.networkLabel;

  const confirmSummaryItems: ConfirmationSummaryItem[] = [
    { label: 'Order Type', value: `${side.toUpperCase()} USDT (${network})`, highlight: true },
    { label: 'USDT Quantity', value: `${safeAmount} USDT`, mono: true },
    {
      label: side === 'buy' ? 'Total to Transfer' : 'Expected Payout',
      value: `${cur === 'GHS' ? fmtGHS(totalLocal) : fmtNGN(totalLocal)} (@ ${rate})`,
      mono: true,
      highlight: true,
    },
    ...(side === 'buy'
      ? [
          { label: 'Payment Method', value: selectedRailLabel },
          { label: 'Your Receiving Wallet', value: walletCheck.normalized, mono: true },
          {
            label: 'Sending To VRSTRADE',
            value: `${activeBuyChannel.networkLabel} · ${activeBuyChannel.accountNumber}`,
            mono: true,
          },
        ]
      : [
          { label: 'Payout Method', value: selectedRailLabel },
          { label: 'Your Cash Payout Account', value: payoutCheck.normalized },
          { label: 'Your Sending / Refund Wallet', value: walletCheck.normalized, mono: true },
          { label: `Deposit Address (${network})`, value: depositAddress, mono: true },
        ]),
    { label: 'Contact WhatsApp', value: cleanWa, mono: true },
  ];

  const embedUrl = toYoutubeEmbed(cfg.usdt.videoUrl);
  const filteredOrders = orders.filter((o) =>
    !trackQuery.trim()
      ? true
      : o.id.toLowerCase().includes(trackQuery.toLowerCase()) ||
        o.status.toLowerCase().includes(trackQuery.toLowerCase())
  );

  const walletHasInput = wallet.trim().length > 0;
  const walletShowInvalid = Boolean(fieldErrors.wallet) || (walletHasInput && !walletCheck.valid);
  const payoutHasInput = payout.trim().length > 0;
  const payoutShowInvalid = Boolean(fieldErrors.payout) || (payoutHasInput && !payoutCheck.valid);

  return (
    <section id="usdt" className="py-16 sm:py-24 border-b border-black/10 dark:border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <Reveal>
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                Verified Liquidity Desk
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#11141B] dark:text-white mt-2 [text-wrap:balance]">
                USDT Buy &amp; Sell Desk
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
                Instant GHS Mobile Money &amp; NGN OPay/Bank conversions on{' '}
                {enabledNetworks.length > 0
                  ? enabledNetworks.map((n) => n.name).join(', ')
                  : 'desk-enabled networks'}
                . Min {cfg.usdt.minUSDT} USDT.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="vrs-btn-secondary h-10 px-4 text-sm self-start md:self-auto"
            >
              <HelpCircle className="w-4 h-4 text-[#D4AF37]" />
              How USDT Desk Works
            </button>
          </div>
        </Reveal>

        {/* Live Rates Matrix */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          {[
            { title: 'Buy USDT (GHS)', val: fmtGHS(cfg.usdt.buyGHS), sub: cfg.usdt.buyEta },
            { title: 'Sell USDT (GHS)', val: fmtGHS(cfg.usdt.sellGHS), sub: cfg.usdt.sellEta },
            { title: 'Buy USDT (NGN)', val: fmtNGN(cfg.usdt.buyNGN), sub: cfg.usdt.buyEta },
            { title: 'Sell USDT (NGN)', val: fmtNGN(cfg.usdt.sellNGN), sub: cfg.usdt.sellEta },
          ].map((r, rIdx) => (
            <Reveal key={r.title} delayMs={rIdx * 70}>
              <div className="vrs-card-lift rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{r.title}</span>
                <div className="font-mono-num text-xl font-bold text-[#11141B] dark:text-white mt-1">
                  {r.val}
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-1">
                  <Clock className="w-3 h-3 text-[#D4AF37]" /> {r.sub}
                </span>
              </div>
            </Reveal>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Order Form */}
          <form
            onSubmit={handlePreSubmit}
            noValidate
            className="lg:col-span-7 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6 space-y-5"
          >
            {submittedNotice && (
              <div
                ref={noticeRef}
                role="status"
                className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="inline-block text-[10px] font-bold uppercase tracking-[0.18em] text-amber-700 dark:text-amber-300">
                        Verification Pending
                      </span>
                      <h3 className="font-display text-base font-bold text-[#11141B] dark:text-white mt-0.5">
                        Order {submittedNotice.id} Received &mdash; Awaiting Desk Verification
                      </h3>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSubmittedNotice(null)}
                    aria-label="Dismiss verification notice"
                    className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/5 text-slate-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  Hello <strong>{submittedNotice.name}</strong>, we have received your{' '}
                  <strong>
                    {submittedNotice.side.toUpperCase()} {submittedNotice.amount} USDT ({submittedNotice.network})
                  </strong>{' '}
                  order for{' '}
                  <strong className="font-mono-num">
                    {submittedNotice.cur === 'GHS'
                      ? fmtGHS(submittedNotice.total)
                      : fmtNGN(submittedNotice.total)}
                  </strong>
                  . Your payment verification is currently pending with our settlement desk (ETA:{' '}
                  <strong>{submittedNotice.eta}</strong>). Confirmation will be sent to{' '}
                  <span className="font-mono-num">{submittedNotice.whatsapp}</span> once verified.
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleCopy(submittedNotice.id, 'notice-id')}
                    className="vrs-btn-secondary h-8 px-3 text-xs"
                  >
                    {copiedKey === 'notice-id' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Copy Order ID
                  </button>
                  <a
                    href={buildWhatsAppLink(
                      cfg.whatsapp,
                      `Hello VRSTRADE Desk, confirming my ${submittedNotice.side.toUpperCase()} order ${submittedNotice.id} (${submittedNotice.amount} USDT).`
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="vrs-btn-emerald h-8 px-3 text-xs"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    Follow Up on WhatsApp
                  </a>
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400 border-b border-black/10 dark:border-white/10 pb-2">
              <span className="font-mono-num text-[#D4AF37]">01.</span>
              <span>Select Trade Side, Currency &amp; Live Quote</span>
            </div>

            {/* Side Toggle + Currency */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-lg border border-black/10 dark:border-white/10 p-1 bg-slate-100 dark:bg-[#090B0E]">
                {(['buy', 'sell'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setSide(s);
                      setFieldErrors({});
                    }}
                    className={`px-4 py-2 rounded-md text-xs font-bold uppercase tracking-wider transition ${
                      side === s
                        ? 'bg-[#D4AF37] text-[#090B0E]'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {s} USDT
                  </button>
                ))}
              </div>

              <div className="inline-flex rounded-lg border border-black/10 dark:border-white/10 p-1 bg-slate-100 dark:bg-[#090B0E]">
                {(['GHS', 'NGN'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => handleCurrencyChange(c)}
                    className={`px-3 py-1.5 rounded-md text-xs font-bold transition ${
                      cur === c
                        ? 'bg-[#F3F5F8] dark:bg-[#161B23] text-[#11141B] dark:text-white shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {rateUnavailable && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-600 dark:text-amber-300">
                {cur} {side.toUpperCase()} settlement is temporarily paused (rate set to 0). Switch currency or side.
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div ref={amountRef} className="md:col-span-3">
                <label
                  htmlFor="vrs-usdt-amount"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  USDT Amount
                </label>
                <input
                  id="vrs-usdt-amount"
                  type="number"
                  min={cfg.usdt.minUSDT}
                  max={cfg.usdt.maxUSDT}
                  step="any"
                  value={amount}
                  onChange={(e) => {
                    setAmount(Number(e.target.value));
                    clearError('amount');
                  }}
                  aria-invalid={Boolean(fieldErrors.amount)}
                  className={`w-full h-12 px-3.5 rounded-xl border bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none ${
                    fieldErrors.amount
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
                {fieldErrors.amount && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.amount}</span>
                  </p>
                )}
              </div>

              <div className="md:col-span-4">
                <label
                  id="vrs-usdt-network-label"
                  htmlFor="vrs-usdt-network"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  Network
                </label>
                <PaymentMethodDropdown
                  id="vrs-usdt-network"
                  labelId="vrs-usdt-network-label"
                  value={network}
                  disabled={networksUnavailable}
                  placeholder="No Active Networks"
                  onChange={(val) => {
                    setNetwork(val);
                    clearError('wallet');
                  }}
                  options={enabledNetworks.map((n) => ({
                    value: n.name,
                    label: n.name,
                    sublabel: n.hint || 'Active settlement chain',
                    badge: 'USDT',
                    kind: 'network',
                  }))}
                />
              </div>

              <div className="md:col-span-5">
                <label
                  id="vrs-usdt-rail-label"
                  htmlFor="vrs-usdt-rail"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  {side === 'buy' ? 'Payment Method' : 'Payout Method'}
                </label>
                <PaymentMethodDropdown
                  id="vrs-usdt-rail"
                  labelId="vrs-usdt-rail-label"
                  value={selectedRailValue}
                  onChange={handlePaymentRailSelect}
                  options={paymentMethodOptions}
                />
              </div>
            </div>

            {/* Live Conversion Quote Box */}
            <div className="rounded-lg border border-[#D4AF37]/30 bg-[#D4AF37]/5 px-4 py-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <ArrowLeftRight className="w-4 h-4 text-[#D4AF37]" />
                <span>
                  {side === 'buy' ? 'Total to Transfer' : 'Expected Payout'} ({cur} @ {rate})
                </span>
              </div>
              <div className="font-mono-num text-xl font-extrabold text-[#11141B] dark:text-white">
                {cur === 'GHS' ? fmtGHS(totalLocal) : fmtNGN(totalLocal)}
              </div>
            </div>

            {/* Wallet Address Validator (Applies to BOTH Buy Receiving & Sell Sending/Refund Wallet) */}
            <div ref={walletRef}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label
                  htmlFor="vrs-usdt-wallet"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                >
                  {side === 'buy'
                    ? `Your Receiving ${network} Wallet Address`
                    : `Your Sending / Refund ${network} Wallet Address`}
                </label>
                {walletHasInput && (
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                      walletCheck.valid
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {walletCheck.valid ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" /> Valid {network} Format
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5" /> Check {network} Format
                      </>
                    )}
                  </span>
                )}
              </div>
              <div className="relative">
                <input
                  id="vrs-usdt-wallet"
                  type="text"
                  value={wallet}
                  onChange={(e) => {
                    setWallet(e.target.value);
                    clearError('wallet');
                  }}
                  placeholder={
                    side === 'buy'
                      ? `Paste your ${network} wallet address (${network === 'TRC20' ? 'starts with T...' : 'starts with 0x...'})`
                      : `Paste your ${network} wallet address you are sending from`
                  }
                  aria-invalid={walletShowInvalid}
                  className={`w-full h-11 pl-3.5 pr-10 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none transition-colors ${
                    walletShowInvalid
                      ? 'border-rose-500 focus:border-rose-500'
                      : walletCheck.valid
                      ? 'border-emerald-500/70 focus:border-emerald-500'
                      : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
                {walletHasInput && (
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                    {walletCheck.valid ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-500" />
                    )}
                  </span>
                )}
              </div>
              {walletShowInvalid ? (
                <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{fieldErrors.wallet || walletCheck.reason}</span>
                </p>
              ) : walletCheck.valid ? (
                <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{walletCheck.reason}</span>
                </p>
              ) : (
                <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {walletCheck.expectedHint}
                </p>
              )}
            </div>

            {side === 'sell' && (
              <div ref={payoutRef}>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="vrs-usdt-payout"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    Your Payout Destination (MoMo Number &amp; Name / OPay / Bank Account)
                  </label>
                  {payoutHasInput && (
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                        payoutCheck.valid
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {payoutCheck.valid ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" /> Complete Details
                        </>
                      ) : (
                        <>
                          <AlertCircle className="w-3.5 h-3.5" /> Incomplete Account
                        </>
                      )}
                    </span>
                  )}
                </div>
                <input
                  id="vrs-usdt-payout"
                  type="text"
                  value={payout}
                  onChange={(e) => {
                    setPayout(e.target.value);
                    clearError('payout');
                  }}
                  placeholder={
                    selectedRailValue === 'momo-GHS'
                      ? 'e.g. MTN MoMo 0541234567 · John Doe'
                      : selectedRailValue === 'opay-NGN'
                      ? 'e.g. OPay 9012345678 · John Doe'
                      : 'e.g. Bank Name 0012345678 · John Doe'
                  }
                  aria-invalid={payoutShowInvalid}
                  className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-base sm:text-sm focus:outline-none transition-colors ${
                    payoutShowInvalid
                      ? 'border-rose-500 focus:border-rose-500'
                      : payoutCheck.valid
                      ? 'border-emerald-500/70 focus:border-emerald-500'
                      : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
                {payoutShowInvalid ? (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{fieldErrors.payout || payoutCheck.reason}</span>
                  </p>
                ) : payoutCheck.valid ? (
                  <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{payoutCheck.reason}</span>
                  </p>
                ) : (
                  <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {payoutCheck.expectedHint}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div ref={nameRef}>
                <input
                  type="text"
                  aria-label="Full Name"
                  placeholder="Full Name"
                  value={name || profile?.name || user?.displayName || ''}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearError('name');
                  }}
                  aria-invalid={Boolean(fieldErrors.name)}
                  className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                    fieldErrors.name
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
                {fieldErrors.name && (
                  <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {fieldErrors.name}
                  </p>
                )}
              </div>
              <div ref={emailRef}>
                <input
                  type="email"
                  aria-label="Email Address"
                  placeholder="Email Address"
                  value={email || profile?.email || user?.email || ''}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearError('email');
                  }}
                  aria-invalid={Boolean(fieldErrors.email)}
                  className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                    fieldErrors.email
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
                {fieldErrors.email && (
                  <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {fieldErrors.email}
                  </p>
                )}
              </div>
              <div ref={whatsappRef}>
                <input
                  type="tel"
                  aria-label="WhatsApp number with country code"
                  placeholder="WhatsApp (with country code)"
                  value={whatsapp || profile?.whatsapp || ''}
                  onChange={(e) => {
                    setWhatsapp(e.target.value);
                    clearError('whatsapp');
                  }}
                  aria-invalid={Boolean(fieldErrors.whatsapp)}
                  className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                    fieldErrors.whatsapp
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
                {fieldErrors.whatsapp && (
                  <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {fieldErrors.whatsapp}
                  </p>
                )}
              </div>
            </div>

            <div ref={proofRef} className="space-y-4">
              <div>
                <label
                  htmlFor="vrs-usdt-txn"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5"
                >
                  Transaction Reference / TxID Hash (Optional if Receipt Uploaded)
                </label>
                <input
                  id="vrs-usdt-txn"
                  type="text"
                  value={txn}
                  onChange={(e) => {
                    setTxn(e.target.value);
                    clearError('proof');
                  }}
                  placeholder="Paste payment reference or blockchain TxID"
                  aria-invalid={Boolean(fieldErrors.proof)}
                  className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none ${
                    fieldErrors.proof
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
              </div>

              {/* Dynamic Exact Settlement Details & Converted Total Directly Above Receipt Uploader */}
              <div className="rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/5 p-4 space-y-3">
                {side === 'buy' ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                        <Building2 className="w-3.5 h-3.5" />
                        Payment Account Details
                      </span>
                      <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        {activeBuyChannel.networkLabel}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs pt-1 border-t border-black/10 dark:border-white/10">
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Network / Bank
                        </span>
                        <span className="font-semibold text-[#11141B] dark:text-white">
                          {activeBuyChannel.networkLabel}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Account Name
                        </span>
                        <span className="font-semibold text-[#11141B] dark:text-white">
                          {activeBuyChannel.accountName}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Calculated Total
                        </span>
                        <span className="font-mono-num font-extrabold text-[#11141B] dark:text-white">
                          {cur === 'GHS' ? fmtGHS(totalLocal) : fmtNGN(totalLocal)}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] px-3 py-2">
                      <div className="min-w-0">
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Account Number
                        </span>
                        <code className="font-mono-num text-xs sm:text-sm font-bold text-[#D4AF37] break-all">
                          {activeBuyChannel.accountNumber}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopy(activeBuyChannel.accountNumber, 'pay')}
                        className="vrs-btn-secondary h-8 px-3 text-xs shrink-0"
                      >
                        {copiedKey === 'pay' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'pay' ? 'Copied ✓' : 'Copy'}
                      </button>
                    </div>

                    {/* Non-Reversible Payment & Wallet Warning */}
                    <div className="rounded-lg border border-amber-500/45 bg-amber-500/10 p-3 text-[11px] text-amber-900 dark:text-amber-200 space-y-1.5">
                      <div className="flex items-start gap-2 font-bold">
                        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          Check Your {network} Wallet Before Paying &mdash; Crypto Transfers Cannot Be Traced or Reversed
                        </span>
                      </div>
                      <p className="leading-relaxed pl-6">
                        Once USDT is sent to your wallet address, it <strong>cannot be traced back or reversed</strong>. Confirm you pasted the exact <strong>{network}</strong> address before sending money.
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                        Send {safeAmount} USDT ({network}) To
                      </span>
                      <span className="font-mono-num text-xs font-extrabold text-[#11141B] dark:text-white">
                        Payout: {cur === 'GHS' ? fmtGHS(totalLocal) : fmtNGN(totalLocal)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] px-3 py-2">
                      <code className="font-mono-num text-xs break-all text-[#D4AF37]">{depositAddress}</code>
                      <button
                        type="button"
                        onClick={() => void handleCopy(depositAddress, 'addr')}
                        className="vrs-btn-secondary h-8 px-3 text-xs shrink-0"
                      >
                        {copiedKey === 'addr' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === 'addr' ? 'Copied ✓' : 'Copy'}
                      </button>
                    </div>

                    {/* Non-Reversible Payout & Crypto Deposit Warning */}
                    <div className="rounded-lg border border-amber-500/45 bg-amber-500/10 p-3 text-[11px] text-amber-900 dark:text-amber-200 space-y-1.5">
                      <div className="flex items-start gap-2 font-bold">
                        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          Check Your Payout Account &amp; {network} Network &mdash; Transfers Cannot Be Reversed
                        </span>
                      </div>
                      <p className="leading-relaxed pl-6">
                        Verify your MoMo, OPay, or Bank number and account name above, and make sure you send strictly on <strong>{network}</strong>. Wrong payouts or wrong-network transfers <strong>cannot be traced back or recovered</strong>.
                      </p>
                    </div>
                  </>
                )}
              </div>

              <ReceiptUploader
                receipt={receipt}
                thumb={receiptThumb}
                onChange={(d, t) => {
                  setReceipt(d);
                  setReceiptThumb(t);
                  clearError('proof');
                }}
                onError={(m) => onToast(m, 'err')}
                listenPaste={false}
              />

              {fieldErrors.proof && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{fieldErrors.proof}</span>
                </p>
              )}
            </div>

            {/* Destination Double-Check Summary & Urgent Recovery Guide */}
            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-4 space-y-3">
              <div className="text-[11px] space-y-1">
                <span className="block font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {side === 'buy' ? 'Confirm Receiving Wallet Address' : 'Confirm Receiving Cash Account & Refund Wallet'}
                </span>
                <div className="font-mono-num text-xs font-bold text-[#11141B] dark:text-white break-all bg-[#F3F5F8] dark:bg-[#11151B] border border-black/10 dark:border-white/10 rounded-lg px-3 py-2">
                  {side === 'buy'
                    ? wallet.trim()
                      ? `${network}: ${wallet.trim()}`
                      : `Enter your ${network} wallet address above first`
                    : payout.trim() || wallet.trim()
                    ? `${payout.trim() || 'Payout needed'} · Wallet (${network}): ${wallet.trim() || 'Needed'}`
                    : 'Enter your cash payout account and sending wallet above first'}
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {side === 'buy' ? (
                  <>
                    Verify your <strong>{network} wallet address</strong> above before submitting &mdash; blockchain transfers <strong>cannot be traced or reversed</strong> once released.
                  </>
                ) : (
                  <>
                    Verify your <strong>payout account number &amp; name</strong> and <strong>{network} wallet address</strong> &mdash; transfers cannot be traced or reversed once sent.
                  </>
                )}
              </p>

              <div className="pt-2 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  <strong className="text-[#11141B] dark:text-white">Money delayed or mistake made?</strong> Keep your receipt/TxID &amp; contact the desk immediately before release.
                </span>
                <a
                  href={buildWhatsAppLink(
                    cfg.whatsapp,
                    `Hello VRSTRADE Desk, I need urgent help verifying a ${side.toUpperCase()} USDT transfer.`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400 hover:underline shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  Urgent Support
                </a>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || rateUnavailable || networksUnavailable}
              className="vrs-btn-primary w-full h-12 px-5 text-sm disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {user
                ? submitting
                  ? 'Submitting Order...'
                  : `Review & Submit ${side.toUpperCase()} Order`
                : 'Sign In with Google to Submit Order'}
            </button>

            {onNavigate && (
              <p className="text-[11px] text-center text-slate-500 dark:text-slate-400">
                By submitting an OTC order, you agree to our{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('terms')}
                  className="text-[#9A7412] dark:text-[#E8B93F] underline font-semibold"
                >
                  Terms of Service
                </button>{' '}
                and{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('privacy')}
                  className="text-[#9A7412] dark:text-[#E8B93F] underline font-semibold"
                >
                  Privacy Policy
                </button>
                .
              </p>
            )}
          </form>

          {/* Right Column: Live Order Tracker & Steps */}
          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6">
              <div className="flex items-center justify-between gap-2 mb-4">
                <h3 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                  My Recent USDT Orders
                </h3>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    aria-label="Filter recent USDT orders by ID"
                    value={trackQuery}
                    onChange={(e) => setTrackQuery(e.target.value)}
                    placeholder="Filter ID..."
                    className="h-8 pl-8 pr-2.5 rounded-md border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>
              </div>

              {!user ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                  Sign in with Google to view and track your personal USDT order history.
                </p>
              ) : filteredOrders.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                  No USDT orders found yet.
                </p>
              ) : (
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {filteredOrders.map((o) => (
                    <div
                      key={o.id}
                      className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-num font-bold text-[#11141B] dark:text-white">
                          {o.side.toUpperCase()} {o.amount} USDT
                        </span>
                        <span
                          className={`font-semibold uppercase tracking-wider ${
                            o.status === 'completed'
                              ? 'text-emerald-500'
                              : o.status === 'declined'
                              ? 'text-rose-500'
                              : o.status === 'processing'
                              ? 'text-sky-400'
                              : 'text-amber-500'
                          }`}
                        >
                          {o.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                        <span className="font-mono-num">
                          {o.cur === 'GHS' ? fmtGHS(o.total) : fmtNGN(o.total)} · {o.network}
                        </span>
                        <span>{fmtDate(o.createdAt, true)}</span>
                      </div>
                      <div className="font-mono-num text-[11px] text-slate-400">ID: {o.id}</div>
                      {(o.status === 'pending' || o.status === 'processing') && (
                        <div className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                          <span>
                            Verification pending &mdash; our desk is reviewing your payment ({o.eta}).
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6">
              <h3 className="font-display text-base font-bold text-[#11141B] dark:text-white mb-3">
                Desk Execution Checklist
              </h3>
              <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
                {cfg.usdt.guideSteps.map((step, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <span className="font-mono-num text-xs font-bold text-[#D4AF37] mt-0.5">
                      0{idx + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>

      {/* Help / Video Modal */}
      {helpOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setHelpOpen(false);
          }}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/70 p-4 flex items-start sm:items-center justify-center"
        >
          <div className="my-auto max-h-[90dvh] overflow-y-auto overscroll-contain max-w-lg w-full rounded-xl border border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-bold text-lg">
                <PlayCircle className="w-5 h-5 text-[#D4AF37]" />
                USDT Desk Guide
              </div>
              <button
                type="button"
                onClick={() => setHelpOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {embedUrl && (
              <div className="aspect-video w-full overflow-hidden rounded-lg border border-black/10 dark:border-white/10">
                <iframe
                  src={embedUrl}
                  title="USDT Desk Walkthrough"
                  className="w-full h-full"
                  allowFullScreen
                />
              </div>
            )}
            <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300">
              {cfg.usdt.guideSteps.map((s, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="font-mono-num text-xs font-bold text-[#D4AF37] mt-0.5">
                    0{i + 1}
                  </span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={confirmOpen}
        title={`Confirm ${side.toUpperCase()} USDT Order`}
        subtitle="Verify every figure, network, and destination below before sending your request to the desk."
        summaryItems={confirmSummaryItems}
        destinationWarning={
          side === 'buy'
            ? `Once USDT is released to ${walletCheck.normalized || 'your wallet'}, crypto transfers cannot be traced back or reversed. Double-check your ${network} address and keep your transfer receipt.`
            : `Verify your payout account (${payoutCheck.normalized}) and send strictly on ${network}. Wrong payouts or wrong-network deposits cannot be reversed.`
        }
        confirmLabel={`Confirm & Submit ${side.toUpperCase()} Order`}
        busy={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={executeSubmitOrder}
      />
    </section>
  );
};

