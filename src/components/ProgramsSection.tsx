import React, { useEffect, useRef, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageCircle,
  Send,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AppRoute,
  AppUser,
  ManagedPortfolio,
  ManagedRequest,
  PaymentMethod,
  SiteConfig,
  UserProfile,
} from '../types';
import { copyTextWithFallback } from '../utils/clipboard';
import {
  buildWhatsAppLink,
  convFromUSD,
  fmtDate,
  fmtGHS,
  fmtNGN,
  fmtUSD,
  getOrCreateVisitorUid,
  scrollToFirstError,
} from '../utils/format';
import { ConfirmationDialog } from './ConfirmationDialog';
import { PaymentMethodDropdown } from './PaymentMethodDropdown';
import { PortfolioEquityChart } from './PortfolioEquityChart';
import { ReceiptUploader } from './ReceiptUploader';
import { Reveal } from './Reveal';

function resolveManagedChannelTotal(
  method: PaymentMethod | undefined,
  usd: number,
  ghs: number,
  ngn: number
): { label: string; value: string } {
  if (!method) return { label: 'Converted Capital', value: `${fmtGHS(ghs)} / ${fmtNGN(ngn)}` };
  const hay = `${method.id} ${method.label} ${method.network || ''}`.toLowerCase();
  if (method.type === 'momo' || hay.includes('ghs') || hay.includes('momo')) {
    return { label: 'Exact Capital to Send (GHS)', value: fmtGHS(ghs) };
  }
  if (hay.includes('opay') || hay.includes('ngn') || method.type === 'bank') {
    return { label: 'Exact Capital to Send (NGN / Local)', value: `${fmtNGN(ngn)} (${fmtGHS(ghs)})` };
  }
  if (method.type === 'crypto' || hay.includes('usdt')) {
    return { label: 'Exact Capital to Send (USDT)', value: `${usd} USDT (${fmtUSD(usd)})` };
  }
  return { label: 'Capital Funding Equivalent', value: `${fmtUSD(usd)} · ${fmtGHS(ghs)} · ${fmtNGN(ngn)}` };
}

interface ProgramsSectionProps {
  cfg: SiteConfig;
  user: AppUser | null;
  profile: UserProfile | null;
  myManagedReq: ManagedRequest | null;
  myPortfolio: ManagedPortfolio | null;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
  onSelectClass: (classId: string) => void;
  onNavigate: (route: AppRoute, sectionId?: string) => void;
}

export const ProgramsSection: React.FC<ProgramsSectionProps> = ({
  cfg,
  user,
  profile,
  myManagedReq,
  myPortfolio,
  onToast,
  onSelectClass,
  onNavigate,
}) => {
  const [balance, setBalance] = useState(1000);
  const [riskPct, setRiskPct] = useState(1);
  const [stopPips, setStopPips] = useState(25);

  // Interactive Program Card Golden Highlight (Desktop hover + Mobile scroll-focus)
  const defaultFeaturedId =
    cfg.classes.find((c) => c.featured)?.id || cfg.classes[0]?.id || '';
  const [hoveredProgramId, setHoveredProgramId] = useState<string | null>(null);
  const [mobileFocusedProgramId, setMobileFocusedProgramId] = useState<string | null>(null);
  const [isTouchViewport, setIsTouchViewport] = useState(false);
  const programCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: none), (max-width: 767px)');
    const syncViewportMode = () => setIsTouchViewport(mq.matches);
    syncViewportMode();
    mq.addEventListener('change', syncViewportMode);
    return () => mq.removeEventListener('change', syncViewportMode);
  }, []);

  useEffect(() => {
    if (!isTouchViewport || typeof window === 'undefined' || !('IntersectionObserver' in window)) {
      setMobileFocusedProgramId(null);
      return;
    }

    const ratios = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const id = entry.target.getAttribute('data-program-id');
          if (!id) return;
          ratios.set(id, entry.isIntersecting ? entry.intersectionRatio : 0);
        });

        let bestId: string | null = null;
        let bestRatio = 0.25;
        ratios.forEach((ratio, id) => {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestId = id;
          }
        });
        if (bestId) {
          setMobileFocusedProgramId(bestId);
        }
      },
      {
        rootMargin: '-22% 0px -24% 0px',
        threshold: [0.15, 0.35, 0.55, 0.75, 0.9],
      }
    );

    Object.values(programCardRefs.current).forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [isTouchViewport, cfg.classes]);

  const highlightedProgramId = isTouchViewport
    ? mobileFocusedProgramId || defaultFeaturedId
    : hoveredProgramId || defaultFeaturedId;

  const activeManagedMethods = (() => {
    const dedicated = (cfg.managed.paymentMethods || []).filter((p) => p.active);
    if (dedicated.length > 0) return dedicated;
    return (cfg.payments || []).filter((p) => p.active);
  })();

  // Managed Account Application Modal state (2-Step: Details -> Payment & Proof)
  const [managedOpen, setManagedOpen] = useState(false);
  const [mStep, setMStep] = useState<1 | 2>(1);
  const [mName, setMName] = useState(profile?.name || user?.displayName || '');
  const [mWa, setMWa] = useState(profile?.whatsapp || '');
  const [mEmail, setMEmail] = useState(profile?.email || user?.email || '');
  const [mCapital, setMCapital] = useState(String(cfg.managed.minCapital || 500));
  const [mBroker, setMBroker] = useState('');
  const [mPayMethodId, setMPayMethodId] = useState(activeManagedMethods[0]?.id || '');
  const [mTxn, setMTxn] = useState('');
  const [mReceipt, setMReceipt] = useState('');
  const [mReceiptThumb, setMReceiptThumb] = useState('');
  const [mCopiedId, setMCopiedId] = useState('');
  const [mSubmitting, setMSubmitting] = useState(false);
  const [mSubmitted, setMSubmitted] = useState(false);
  const [mConfirmOpen, setMConfirmOpen] = useState(false);
  const [mErrors, setMErrors] = useState<Record<string, string>>({});

  const mNameRef = useRef<HTMLDivElement>(null);
  const mWaRef = useRef<HTMLDivElement>(null);
  const mEmailRef = useRef<HTMLDivElement>(null);
  const mCapitalRef = useRef<HTMLDivElement>(null);
  const mProofRef = useRef<HTMLDivElement>(null);

  const selectedManagedMethod =
    activeManagedMethods.find((p) => p.id === mPayMethodId) || activeManagedMethods[0];
  const mCapNumeric = Math.max(0, Number(mCapital) || 0);
  const mConv = convFromUSD(mCapNumeric, cfg.rates);
  const managedChannelTotal = resolveManagedChannelTotal(
    selectedManagedMethod,
    mCapNumeric,
    mConv.ghs,
    mConv.ngn
  );

  const clearManagedError = (key: string) => {
    setMErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const riskUsd = Math.max(0, (balance * riskPct) / 100);
  const lotSize = stopPips > 0 ? riskUsd / (stopPips * 10) : 0;

  const openManagedModal = (initialStep: 1 | 2 = 1) => {
    setMName(myManagedReq?.name || profile?.name || user?.displayName || '');
    setMWa(myManagedReq?.whatsapp || profile?.whatsapp || '');
    setMEmail(myManagedReq?.email || profile?.email || user?.email || '');
    setMCapital(String(myManagedReq?.capital || cfg.managed.minCapital || 500));
    setMBroker(myManagedReq?.brokerDetails || '');
    setMPayMethodId(myManagedReq?.payMethodId || activeManagedMethods[0]?.id || '');
    setMTxn(myManagedReq?.txn || '');
    setMReceipt(myManagedReq?.receipt || '');
    setMReceiptThumb(myManagedReq?.receiptThumb || '');
    setMStep(initialStep);
    setMSubmitted(false);
    setMErrors({});
    setMConfirmOpen(false);
    setManagedOpen(true);
  };

  const handleCopyManagedDetail = async (val: string, id: string) => {
    const ok = await copyTextWithFallback(val);
    if (ok) {
      setMCopiedId(id);
      onToast('Payment details copied ✓');
      window.setTimeout(() => setMCopiedId(''), 1800);
    } else {
      onToast('Unable to copy automatically — please copy manually.', 'err');
    }
  };

  const validateManagedStep1 = (): boolean => {
    const cleanName = mName.trim();
    const cleanWa = mWa.trim();
    const cleanEmail = mEmail.trim();
    const numCap = Number(mCapital);

    const nextErrors: Record<string, string> = {};
    const orderedErrorEls: Array<HTMLElement | null> = [];

    if (!cleanName) {
      nextErrors.mName = 'Enter your full name.';
      orderedErrorEls.push(mNameRef.current);
    }
    if (cleanWa.replace(/[^\d]/g, '').length < 7) {
      nextErrors.mWa = 'Enter a valid WhatsApp number (at least 7 digits).';
      orderedErrorEls.push(mWaRef.current);
    }
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      nextErrors.mEmail = 'Enter a valid email address.';
      orderedErrorEls.push(mEmailRef.current);
    }
    if (!Number.isFinite(numCap) || numCap < cfg.managed.minCapital) {
      nextErrors.mCapital = `Minimum qualifying equity is ${fmtUSD(cfg.managed.minCapital)}.`;
      orderedErrorEls.push(mCapitalRef.current);
    }

    if (Object.keys(nextErrors).length > 0) {
      setMErrors(nextErrors);
      const firstKey = Object.keys(nextErrors)[0];
      onToast(nextErrors[firstKey], 'err');
      scrollToFirstError(orderedErrorEls);
      return false;
    }
    setMErrors({});
    return true;
  };

  const handleManagedStepOneNext = () => {
    if (!validateManagedStep1()) return;
    if (!mPayMethodId && activeManagedMethods[0]) {
      setMPayMethodId(activeManagedMethods[0].id);
    }
    setMStep(2);
  };

  const handleManagedPreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mStep === 1) {
      handleManagedStepOneNext();
      return;
    }
    if (!validateManagedStep1()) {
      setMStep(1);
      return;
    }

    if (activeManagedMethods.length > 0 && !selectedManagedMethod) {
      setMErrors({ mPayMethod: 'Select an admin payment channel from the dropdown.' });
      onToast('Select an admin payment channel first.', 'err');
      return;
    }

    const isCashChannel = selectedManagedMethod?.type === 'cash';
    if (!isCashChannel && !mReceipt && !mTxn.trim()) {
      setMErrors({
        mProof:
          'Send your capital to the selected admin account and attach your receipt or Transaction Ref / TxID before submitting.',
      });
      onToast('Attach your payment receipt or Transaction Ref before submitting.', 'err');
      scrollToFirstError([mProofRef.current]);
      return;
    }

    setMErrors({});
    setMConfirmOpen(true);
  };

  const executeManagedSubmit = async () => {
    const cleanName = mName.trim();
    const cleanWa = mWa.trim();
    const cleanEmail = mEmail.trim();
    const cleanBroker = mBroker.trim().slice(0, 300);
    const numCap = Number(mCapital);
    const hasProof = Boolean(mReceipt || mTxn.trim());
    const paymentStatus: ManagedRequest['paymentStatus'] = hasProof
      ? 'proof_submitted'
      : 'awaiting_payment';

    const clientUid = user?.uid || getOrCreateVisitorUid();

    setMSubmitting(true);
    const reqRef = doc(db, 'managedRequests', clientUid);
    const conv = convFromUSD(numCap, cfg.rates);
    const payloadCommon = {
      name: cleanName,
      whatsapp: cleanWa,
      email: cleanEmail,
      capital: numCap,
      ...(cleanBroker ? { brokerDetails: cleanBroker } : {}),
      ...(selectedManagedMethod
        ? {
            payMethodId: selectedManagedMethod.id,
            payMethod: selectedManagedMethod.label,
            payAccount: selectedManagedMethod.accountNumber,
          }
        : {}),
      amountGHS: conv.ghs,
      amountNGN: conv.ngn,
      ...(mTxn.trim() ? { txn: mTxn.trim() } : {}),
      ...(mReceipt ? { receipt: mReceipt } : {}),
      ...(mReceiptThumb ? { receiptThumb: mReceiptThumb } : {}),
      paymentStatus,
      agreed: true as const,
      status: 'pending' as const,
      updatedAt: serverTimestamp(),
    };

    try {
      const existingSnap = await getDoc(reqRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as ManagedRequest;
        if (existingData.status === 'approved') {
          setMSubmitting(false);
          setMConfirmOpen(false);
          setManagedOpen(false);
          onToast('Your Managed Account is already approved and active below.');
          return;
        }
        await updateDoc(reqRef, payloadCommon);
      } else {
        await setDoc(reqRef, {
          uid: clientUid,
          ...payloadCommon,
          createdAt: serverTimestamp(),
        });
      }
      setMConfirmOpen(false);
      setMSubmitted(true);
      onToast(
        hasProof
          ? 'Payment proof submitted · Verification pending with account manager.'
          : 'Request saved · Awaiting capital payment verification.'
      );
    } catch (err) {
      onToast('Could not submit application. Check your connection and try again.', 'err');
      handleFirestoreError(err, OperationType.WRITE, `managedRequests/${clientUid}`);
    } finally {
      setMSubmitting(false);
    }
  };

  // Client portfolio breakdown numbers when approved
  const pfClientShare = myPortfolio
    ? myPortfolio.shareClient ?? cfg.managed.shareClient
    : cfg.managed.shareClient;
  const pfAdminShare = myPortfolio
    ? myPortfolio.shareAdmin ?? cfg.managed.shareAdmin ?? Math.max(0, 100 - pfClientShare)
    : cfg.managed.shareAdmin;
  const pfRoiPct =
    myPortfolio && myPortfolio.capital > 0
      ? Number(((myPortfolio.pl / myPortfolio.capital) * 100).toFixed(2))
      : 0;
  const pfClientProfitUsd =
    myPortfolio && myPortfolio.pl > 0
      ? Number(((myPortfolio.pl * pfClientShare) / 100).toFixed(2))
      : 0;
  const pfDeskShareUsd =
    myPortfolio && myPortfolio.pl > 0
      ? Number(((myPortfolio.pl * pfAdminShare) / 100).toFixed(2))
      : 0;
  const pfConv = myPortfolio ? convFromUSD(myPortfolio.equity, cfg.rates) : null;

  return (
    <>
      {cfg.show.programs && (
        <section id="programs" className="py-16 sm:py-24 border-b border-black/10 dark:border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <Reveal>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                    Mentorship &amp; Capital Services
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#11141B] dark:text-white mt-2 [text-wrap:balance]">
                    Structured Trading Programs
                  </h2>
                  <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl">
                    Transparent USD pricing with live GHS &amp; NGN conversion ({fmtGHS(cfg.rates.ghs)} / {fmtNGN(cfg.rates.ngn)} per $1).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('enroll')}
                  className="vrs-btn-gold-outline h-10 px-4 text-xs self-start md:self-auto"
                >
                  Compare &amp; Enroll Now <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </Reveal>

            <div
              className="grid grid-cols-1 md:grid-cols-3 gap-6"
              onMouseLeave={() => setHoveredProgramId(null)}
            >
              {cfg.classes.map((cls, idx) => {
                const conv = convFromUSD(cls.price, cfg.rates);
                const isGoldenActive = cls.id === highlightedProgramId;
                return (
                  <Reveal key={cls.id} delayMs={idx * 90} className="h-full">
                    <div
                      ref={(el) => {
                        programCardRefs.current[cls.id] = el;
                      }}
                      data-program-id={cls.id}
                      onMouseEnter={() => {
                        if (!isTouchViewport) setHoveredProgramId(cls.id);
                      }}
                      onFocus={() => {
                        if (!isTouchViewport) setHoveredProgramId(cls.id);
                      }}
                      className={`vrs-card-lift h-full rounded-xl border p-6 flex flex-col justify-between transition-all duration-300 ${
                        isGoldenActive
                          ? 'border-[#E8B93F] bg-[#F7F3E6] dark:bg-[#151A22] shadow-[0_18px_40px_-14px_rgba(232,185,63,0.28)] ring-1 ring-[#E8B93F]/40 md:-translate-y-1'
                          : 'border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B]'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-4">
                          <span
                            className={`text-[11px] font-semibold uppercase tracking-widest transition-colors ${
                              isGoldenActive
                                ? 'text-[#8E6B0C] dark:text-[#F3CE68]'
                                : 'text-[#9A7412] dark:text-[#D4AF37]'
                            }`}
                          >
                            {cls.tag}
                          </span>
                          {cls.negotiable && (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                              Negotiable Offer
                            </span>
                          )}
                        </div>

                        <h3 className="font-display text-xl font-bold text-[#11141B] dark:text-white">
                          {cls.name}
                        </h3>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                          {cls.duration} · {cls.mode}
                        </p>

                        <div
                          className={`mt-5 pb-5 border-b transition-colors ${
                            isGoldenActive
                              ? 'border-[#E8B93F]/30'
                              : 'border-black/10 dark:border-white/10'
                          }`}
                        >
                          <div className="font-mono-num text-3xl font-extrabold text-[#11141B] dark:text-white">
                            {fmtUSD(cls.price)}
                          </div>
                          <div className="font-mono-num text-xs text-slate-600 dark:text-slate-400 mt-1">
                            &asymp; {fmtGHS(conv.ghs)} · {fmtNGN(conv.ngn)}
                          </div>
                        </div>

                        <p className="mt-5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {cls.desc}
                        </p>

                        <ul className="mt-5 space-y-2.5">
                          {cls.features.map((feat, fIdx) => (
                            <li key={fIdx} className="flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
                              <Check
                                className={`w-4 h-4 shrink-0 mt-0.5 transition-colors ${
                                  isGoldenActive ? 'text-[#E8B93F]' : 'text-[#D4AF37]'
                                }`}
                              />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onSelectClass(cls.id);
                          onNavigate('enroll');
                        }}
                        className={`mt-7 w-full h-11 px-4 text-sm transition-all ${
                          isGoldenActive ? 'vrs-btn-primary' : 'vrs-btn-secondary'
                        }`}
                      >
                        Enroll in {cls.name.split(' ')[0]}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </Reveal>
                );
              })}
            </div>

            <p className="mt-6 text-center font-mono-num text-xs text-slate-500 dark:text-slate-400">
              All mentorship fees are quoted in USD with live GHS &amp; NGN conversions · Custom commitment offers reviewed by desk
            </p>

            {/* Premium Managed Accounts Card & Live Client Portfolio Tracker */}
            {cfg.managed.enabled && (
              <Reveal delayMs={180}>
                <div
                  id="managed-account"
                  className="vrs-card-lift-cyan relative overflow-hidden mt-8 rounded-2xl border-2 border-[#0284C7]/55 dark:border-[#36D6FF]/60 bg-gradient-to-br from-[#EAF5FC] via-[#F2F8FB] to-[#EAF9F4] dark:from-[#0A1722] dark:via-[#0E1824] dark:to-[#0A1D1B] shadow-[0_18px_42px_-14px_rgba(2,132,199,0.2)] dark:shadow-[0_24px_54px_-14px_rgba(54,214,255,0.25)] ring-1 ring-[#0284C7]/20 dark:ring-[#36D6FF]/25 p-6 sm:p-8 space-y-6"
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0284C7] via-[#36D6FF] to-[#10B981] dark:from-[#38BDF8] dark:via-[#36D6FF] dark:to-[#22E6B8]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none -top-24 -right-24 absolute w-72 h-72 rounded-full bg-[radial-gradient(circle_at_center,rgba(2,132,199,0.16),rgba(16,185,129,0.08)_50%,transparent_72%)] dark:bg-[radial-gradient(circle_at_center,rgba(54,214,255,0.18),rgba(34,230,184,0.09)_50%,transparent_72%)] blur-2xl"
                  />
                  <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                    <div className="max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold uppercase tracking-[0.16em]">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#0284C7]/45 dark:border-[#36D6FF]/50 bg-[#0284C7]/12 dark:bg-[#36D6FF]/15 text-[#0369A1] dark:text-[#36D6FF] font-mono-num text-[10px] font-extrabold whitespace-nowrap shrink-0">
                          <Briefcase className="w-3.5 h-3.5" />
                          MANAGED DESK · ACCOUNT MANAGEMENT
                        </span>
                        {myPortfolio ? (
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold whitespace-nowrap shrink-0 ${
                              myPortfolio.status === 'active'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#22E6B8] border border-emerald-500/35'
                                : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/35'
                            }`}
                          >
                            Live Portfolio · {myPortfolio.status.toUpperCase()}
                          </span>
                        ) : myManagedReq?.status === 'pending' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/35 whitespace-nowrap shrink-0">
                            Pending Desk Review
                          </span>
                        ) : myManagedReq?.status === 'declined' ? (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/35 whitespace-nowrap shrink-0">
                            Application Declined
                          </span>
                        ) : (
                          <span className="font-mono-num text-[10px] font-bold text-[#047857] dark:text-[#22E6B8]">
                            Done-For-You Capital Desk (Separate from Classes)
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-xl sm:text-2xl font-bold text-[#11141B] dark:text-white mt-2.5">
                        {myPortfolio
                          ? `Institutional Portfolio Management (${pfClientShare}% Client / ${pfAdminShare}% Desk)`
                          : 'Institutional Portfolio Management (Flexible Profit Split)'}
                      </h3>
                      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {cfg.managed.summary} Minimum qualifying equity:{' '}
                        <span className="font-mono-num font-bold text-[#0369A1] dark:text-[#36D6FF]">
                          {fmtUSD(cfg.managed.minCapital)}
                        </span>.
                      </p>
                    </div>

                    {!myPortfolio && (
                      <button
                        type="button"
                        onClick={() => openManagedModal(1)}
                        className="inline-flex items-center justify-center gap-2 rounded-[0.65rem] border border-[#0369A1] dark:border-[#36D6FF]/60 bg-[#0369A1] hover:bg-[#0284C7] dark:bg-[#36D6FF]/15 dark:hover:bg-[#36D6FF]/25 text-white dark:text-[#36D6FF] shadow-[0_8px_20px_-6px_rgba(2,132,199,0.45)] dark:shadow-[0_8px_22px_-6px_rgba(54,214,255,0.28)] font-semibold h-11 px-5 text-sm whitespace-nowrap shrink-0 transition-colors"
                      >
                        {myManagedReq?.status === 'pending'
                          ? 'View / Update Funding Proof'
                          : myManagedReq?.status === 'declined'
                          ? 'Edit & Re-apply'
                          : 'Apply for Managed Account'}
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Pending or Declined Application Tracker (Never marks as paid before manager approval) */}
                  {!myPortfolio && myManagedReq && (() => {
                    const hasSubmittedProof = Boolean(
                      myManagedReq.receipt ||
                        myManagedReq.txn ||
                        myManagedReq.paymentStatus === 'proof_submitted'
                    );
                    return (
                      <div className="relative rounded-xl border border-[#0284C7]/30 dark:border-[#36D6FF]/30 bg-[#E9ECF1]/90 dark:bg-[#090B0E]/90 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#11141B] dark:text-white">
                            <Clock className="w-4 h-4 text-amber-500" />
                            <span>
                              {myManagedReq.status === 'pending'
                                ? hasSubmittedProof
                                  ? 'Payment Proof Submitted · Pending Manager Verification'
                                  : 'Awaiting Payment · Unverified Capital Request'
                                : 'Previous Application Was Declined'}
                            </span>
                            {myManagedReq.status === 'pending' && (
                              <span
                                className={`px-2 py-0.5 rounded font-mono-num text-[10px] font-bold uppercase ${
                                  hasSubmittedProof
                                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                }`}
                              >
                                {hasSubmittedProof ? 'Unverified Proof' : 'Payment Not Verified'}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 font-mono-num">
                            Requested Capital:{' '}
                            <strong className="text-[#0369A1] dark:text-[#36D6FF]">{fmtUSD(myManagedReq.capital)}</strong>
                            {myManagedReq.payMethod ? ` · Channel: ${myManagedReq.payMethod}` : ''}
                            {myManagedReq.txn ? ` · Ref: ${myManagedReq.txn}` : ''}
                            {' · '}Updated {fmtDate(myManagedReq.updatedAt || myManagedReq.createdAt, true)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {myManagedReq.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => openManagedModal(2)}
                              className="vrs-btn-secondary h-9 px-3.5 text-xs"
                            >
                              {hasSubmittedProof ? 'Update Proof' : 'Pay / Attach Proof'}
                            </button>
                          )}
                          <a
                            href={buildWhatsAppLink(
                              cfg.whatsapp,
                              `Hello VRSTRADE Desk, following up on my Managed Account request for ${myManagedReq.name} (Requested Capital: ${fmtUSD(myManagedReq.capital)}${myManagedReq.payMethod ? `, Channel: ${myManagedReq.payMethod}` : ''}).`
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="vrs-btn-emerald h-9 px-4 text-xs"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Confirm on WhatsApp
                          </a>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Approved Live Client Portfolio Performance & Profit Ledger */}
                  {myPortfolio && (
                    <div className="pt-5 border-t border-black/10 dark:border-white/10 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#D4AF37] flex items-center gap-1.5">
                            <TrendingUp className="w-3.5 h-3.5" />
                            Your Live Managed Portfolio · {myPortfolio.name}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            Managed by <strong className="text-[#11141B] dark:text-white">{myPortfolio.managedBy || cfg.founderName}</strong> · Agreed Profit Split:{' '}
                            <span className="font-mono-num font-semibold text-[#D4AF37]">
                              {pfClientShare}% Client / {pfAdminShare}% Desk
                            </span>
                          </p>
                        </div>
                        <a
                          href={buildWhatsAppLink(
                            cfg.whatsapp,
                            `Hello ${myPortfolio.managedBy || cfg.founderName}, checking in regarding my Managed Account (${myPortfolio.name}, Equity ${fmtUSD(myPortfolio.equity)}).`
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="vrs-btn-emerald h-9 px-4 text-xs"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          Message Account Manager
                        </a>
                      </div>

                      {/* 4 Key Performance Metrics */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                        <div className="rounded-xl border border-[#D4AF37]/35 bg-[#E9ECF1] dark:bg-[#090B0E] p-4">
                          <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                            Current Balance (Equity)
                          </span>
                          <div className="font-mono-num text-2xl font-extrabold text-[#D4AF37] mt-1">
                            {fmtUSD(myPortfolio.equity)}
                          </div>
                          {pfConv && (
                            <span className="block font-mono-num text-[11px] text-slate-500 mt-0.5">
                              &asymp; {fmtGHS(pfConv.ghs)} · {fmtNGN(pfConv.ngn)}
                            </span>
                          )}
                        </div>

                        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-4">
                          <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                            Capital Deposited
                          </span>
                          <div className="font-mono-num text-2xl font-extrabold text-[#11141B] dark:text-white mt-1">
                            {fmtUSD(myPortfolio.capital)}
                          </div>
                          <span className="block text-[11px] text-slate-500 mt-0.5">
                            Principal Base
                          </span>
                        </div>

                        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-4">
                          <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                            Total Profit / Loss (P/L)
                          </span>
                          <div
                            className={`font-mono-num text-2xl font-extrabold mt-1 ${
                              myPortfolio.pl >= 0 ? 'text-emerald-500' : 'text-rose-500'
                            }`}
                          >
                            {myPortfolio.pl >= 0 ? '+' : ''}
                            {fmtUSD(myPortfolio.pl)}
                          </div>
                          <span
                            className={`block font-mono-num text-[11px] font-semibold mt-0.5 ${
                              pfRoiPct >= 0 ? 'text-emerald-500' : 'text-rose-500'
                            }`}
                          >
                            {pfRoiPct >= 0 ? '+' : ''}
                            {pfRoiPct}% Total Return
                          </span>
                        </div>

                        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                          <span className="block text-[11px] uppercase tracking-wider text-slate-500">
                            Your Profit Share ({pfClientShare}%)
                          </span>
                          <div className="font-mono-num text-2xl font-extrabold text-emerald-500 mt-1">
                            +{fmtUSD(pfClientProfitUsd)}
                          </div>
                          <span className="block font-mono-num text-[11px] text-slate-500 mt-0.5">
                            Desk Fee ({pfAdminShare}%): {fmtUSD(pfDeskShareUsd)}
                          </span>
                        </div>
                      </div>

                      {myPortfolio.note && (
                        <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                          <strong className="text-[#D4AF37]">Desk Note:</strong> {myPortfolio.note}
                        </div>
                      )}

                      <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 flex items-start gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          <strong>Deposit &amp; Withdrawal Safety:</strong> Always verify your payout account or official VRSTRADE wallet before transferring capital or requesting profit withdrawals. Transfers cannot be traced back or reversed once sent. Keep all receipts and contact the desk immediately if any issue occurs.
                        </span>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        <div className="lg:col-span-6">
                          <PortfolioEquityChart
                            points={myPortfolio.history || []}
                            capital={myPortfolio.capital}
                            equity={myPortfolio.equity}
                            pl={myPortfolio.pl}
                            title="Live Balance & P/L Line Chart"
                          />
                        </div>

                        <div className="lg:col-span-6 rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-4 space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-bold text-[#11141B] dark:text-white border-b border-black/10 dark:border-white/10 pb-2">
                            <span>Trade, Deposit &amp; Profit Ledger ({myPortfolio.log.length})</span>
                            <span className="font-mono-num text-[11px] text-slate-500">
                              Newest First
                            </span>
                          </div>
                          {myPortfolio.log.length === 0 ? (
                            <p className="text-xs text-slate-500 py-4 text-center">
                              Portfolio approved and initialized — awaiting your first logged desk trade update.
                            </p>
                          ) : (
                            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                              {[...myPortfolio.log].reverse().map((entry) => (
                                <div
                                  key={entry.id}
                                  className="flex items-center justify-between gap-3 text-xs border-b border-black/5 dark:border-white/5 pb-2 last:border-0 last:pb-0"
                                >
                                  <div>
                                    <span
                                      className={`inline-block font-mono-num text-[10px] font-bold uppercase px-1.5 py-0.5 rounded mr-2 ${
                                        entry.type === 'trade'
                                          ? 'bg-[#D4AF37]/15 text-[#D4AF37]'
                                          : entry.type === 'deposit'
                                          ? 'bg-emerald-500/15 text-emerald-500'
                                          : 'bg-rose-500/15 text-rose-500'
                                      }`}
                                    >
                                      {entry.type}
                                    </span>
                                    <span className="font-medium text-[#11141B] dark:text-slate-200">
                                      {entry.note}
                                    </span>
                                    <span className="block font-mono-num text-[10px] text-slate-500 mt-0.5">
                                      {entry.date}
                                    </span>
                                  </div>
                                  <div className="text-right font-mono-num shrink-0">
                                    <div
                                      className={`font-bold ${
                                        entry.amount >= 0 ? 'text-emerald-500' : 'text-rose-500'
                                      }`}
                                    >
                                      {entry.amount >= 0 ? '+' : ''}
                                      {fmtUSD(entry.amount)}
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      Bal {fmtUSD(entry.equityAfter)}
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </Reveal>
            )}
          </div>
        </section>
      )}

      {/* Added Value Feature: Interactive Position Size & Risk Calculator */}
      {cfg.show.calculator && (
        <section
          id="risk-calculator"
          className="py-14 border-b border-black/10 dark:border-white/10 bg-[#ECEFF3] dark:bg-[#0D1016]"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6 sm:p-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-5">
                  <div>
                    <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#D4AF37]">
                      <Calculator className="w-4 h-4" />
                      Academy Execution Tool
                    </div>
                    <h2 className="font-display text-2xl font-bold text-[#11141B] dark:text-white mt-1.5">
                      Position Size &amp; Risk Calculator
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                      Calculate exact lot sizing before entering any trade. Rule #1 at VRSTRADE is capping downside per setup.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label htmlFor="vrs-calc-balance" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Account Balance (USD)
                      </label>
                      <input
                        id="vrs-calc-balance"
                        type="number"
                        min={10}
                        step={50}
                        value={balance}
                        onChange={(e) => setBalance(Math.max(0, Number(e.target.value)))}
                        className="w-full h-11 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label htmlFor="vrs-calc-risk" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Risk Per Trade (%)
                      </label>
                      <input
                        id="vrs-calc-risk"
                        type="number"
                        min={0.1}
                        max={20}
                        step={0.25}
                        value={riskPct}
                        onChange={(e) => setRiskPct(Math.max(0, Number(e.target.value)))}
                        className="w-full h-11 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label htmlFor="vrs-calc-pips" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                        Stop Loss Distance (Pips)
                      </label>
                      <input
                        id="vrs-calc-pips"
                        type="number"
                        min={1}
                        step={1}
                        value={stopPips}
                        onChange={(e) => setStopPips(Math.max(1, Number(e.target.value)))}
                        className="w-full h-11 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  </div>
                </div>

                {/* Output Readout */}
                <div className="lg:col-span-5 rounded-xl border border-[#D4AF37]/30 bg-[#E9ECF1] dark:bg-[#090B0E] p-6 space-y-4">
                  <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10 pb-3">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Recommended Size
                    </span>
                    <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                  </div>

                  <div>
                    <div className="font-mono-num text-4xl font-extrabold text-[#D4AF37]">
                      {lotSize.toFixed(2)}{' '}
                      <span className="text-base font-semibold text-slate-500 dark:text-slate-400">
                        Lots
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Strict fractional risk allocation on {stopPips} pips stop loss
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-3 pt-2 border-t border-black/10 dark:border-white/10">
                    <div>
                      <span className="block text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Max Risk
                      </span>
                      <span className="font-mono-num text-sm font-bold text-rose-500">
                        -{fmtUSD(riskUsd)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        1:2 Target
                      </span>
                      <span className="font-mono-num text-sm font-bold text-emerald-500">
                        +{fmtUSD(riskUsd * 2)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        1:3 Target
                      </span>
                      <span className="font-mono-num text-sm font-bold text-emerald-500">
                        +{fmtUSD(riskUsd * 3)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Managed Account Application Modal */}
      {managedOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setManagedOpen(false);
          }}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/75 p-4 flex items-start sm:items-center justify-center"
        >
          <div className="my-auto max-h-[90dvh] overflow-y-auto overscroll-contain max-w-lg w-full rounded-2xl border border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] p-6 sm:p-7 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#D4AF37]">
                  Portfolio Management Desk
                </p>
                <h3 className="font-display text-xl font-bold text-[#11141B] dark:text-white mt-0.5">
                  {myManagedReq?.status === 'pending'
                    ? 'Update Managed Account Application'
                    : 'Apply for Managed Account'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Profit Split: Determined per account by Desk · Min Capital {fmtUSD(cfg.managed.minCapital)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManagedOpen(false)}
                aria-label="Close Managed Account modal"
                className="vrs-btn-secondary w-9 h-9"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {mSubmitted ? (
              <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-5 text-center space-y-3">
                <Clock className="w-9 h-9 text-amber-500 mx-auto" />
                <span className="inline-block text-[10px] font-bold uppercase tracking-[0.18em] text-amber-700 dark:text-amber-300">
                  {mReceipt || mTxn.trim() ? 'Payment Verification Pending' : 'Awaiting Payment Verification'}
                </span>
                <h4 className="font-display text-base font-bold text-[#11141B] dark:text-white">
                  Request Received &mdash; Capital Not Yet Verified
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  Hello <strong>{mName.trim()}</strong>, your Managed Account request for{' '}
                  <strong>{fmtUSD(Number(mCapital) || cfg.managed.minCapital)}</strong>
                  {selectedManagedMethod ? ` via ${selectedManagedMethod.label}` : ''} is with our account manager for payment confirmation. Your live portfolio will only activate after the manager verifies receipt of your funds.
                </p>
                <button
                  type="button"
                  onClick={() => setManagedOpen(false)}
                  className="vrs-btn-primary h-10 px-5 text-xs"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleManagedPreSubmit} noValidate className="space-y-4">
                {/* 2-Step Progress Indicator */}
                <div className="grid grid-cols-2 gap-2 text-[11px] font-bold uppercase tracking-wider">
                  <button
                    type="button"
                    onClick={() => setMStep(1)}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      mStep === 1
                        ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#9A7412] dark:text-[#D4AF37]'
                        : 'border-black/10 dark:border-white/10 text-slate-500'
                    }`}
                  >
                    1. Details &amp; Capital
                  </button>
                  <button
                    type="button"
                    onClick={handleManagedStepOneNext}
                    className={`rounded-lg border px-3 py-2 text-left transition ${
                      mStep === 2
                        ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#9A7412] dark:text-[#D4AF37]'
                        : 'border-black/10 dark:border-white/10 text-slate-500'
                    }`}
                  >
                    2. Payment Details &amp; Proof
                  </button>
                </div>

                {mStep === 1 ? (
                  <>
                    <p className="text-xs text-slate-600 dark:text-slate-300 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-3 leading-relaxed">
                      {cfg.managed.terms}
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div ref={mNameRef}>
                        <label htmlFor="vrs-managed-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                          Full Name
                        </label>
                        <input
                          id="vrs-managed-name"
                          type="text"
                          value={mName}
                          onChange={(e) => {
                            setMName(e.target.value);
                            clearManagedError('mName');
                          }}
                          placeholder="Your Full Name"
                          aria-invalid={Boolean(mErrors.mName)}
                          className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                            mErrors.mName
                              ? 'border-rose-500 focus:border-rose-500'
                              : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                          }`}
                        />
                        {mErrors.mName && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{mErrors.mName}</span>
                          </p>
                        )}
                      </div>
                      <div ref={mWaRef}>
                        <label htmlFor="vrs-managed-wa" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                          WhatsApp Number (All Countries)
                        </label>
                        <input
                          id="vrs-managed-wa"
                          type="tel"
                          value={mWa}
                          onChange={(e) => {
                            setMWa(e.target.value);
                            clearManagedError('mWa');
                          }}
                          placeholder="+233..., +44..., +1... (any country)"
                          aria-invalid={Boolean(mErrors.mWa)}
                          className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                            mErrors.mWa
                              ? 'border-rose-500 focus:border-rose-500'
                              : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                          }`}
                        />
                        {mErrors.mWa && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{mErrors.mWa}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div ref={mEmailRef}>
                        <label htmlFor="vrs-managed-email" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                          Email Address
                        </label>
                        <input
                          id="vrs-managed-email"
                          type="email"
                          value={mEmail}
                          onChange={(e) => {
                            setMEmail(e.target.value);
                            clearManagedError('mEmail');
                          }}
                          placeholder="you@example.com"
                          aria-invalid={Boolean(mErrors.mEmail)}
                          className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                            mErrors.mEmail
                              ? 'border-rose-500 focus:border-rose-500'
                              : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                          }`}
                        />
                        {mErrors.mEmail && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{mErrors.mEmail}</span>
                          </p>
                        )}
                      </div>

                      <div ref={mCapitalRef}>
                        <label htmlFor="vrs-managed-capital" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                          Capital Commitment (USD)
                        </label>
                        <input
                          id="vrs-managed-capital"
                          type="number"
                          min={cfg.managed.minCapital}
                          step={50}
                          value={mCapital}
                          onChange={(e) => {
                            setMCapital(e.target.value);
                            clearManagedError('mCapital');
                          }}
                          aria-invalid={Boolean(mErrors.mCapital)}
                          className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none ${
                            mErrors.mCapital
                              ? 'border-rose-500 focus:border-rose-500'
                              : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                          }`}
                        />
                        {mErrors.mCapital && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{mErrors.mCapital}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="vrs-managed-broker" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                        Broker / Account Details (Optional)
                      </label>
                      <input
                        id="vrs-managed-broker"
                        type="text"
                        maxLength={300}
                        value={mBroker}
                        onChange={(e) => setMBroker(e.target.value)}
                        placeholder="e.g. Exness / IC Markets / MT5 login or preference (Optional)"
                        className="w-full h-11 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>

                    <p className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      By continuing to payment details, you confirm your contact and capital details are accurate, understand trading capital carries market risk, and will send funds using the verified admin payment details in Step 2.
                    </p>

                    <div className="flex gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setManagedOpen(false)}
                        className="vrs-btn-secondary h-11 px-4 text-xs"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleManagedStepOneNext}
                        className="vrs-btn-primary flex-1 h-11 px-5 text-sm"
                      >
                        Continue to Payment Details
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {/* Step 2: Admin Payment Details Dropdown + Capital Funding Proof */}
                    <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                          Intended Capital
                        </span>
                        <span className="font-mono-num font-bold text-[#D4AF37] text-sm">
                          {fmtUSD(mCapNumeric)}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-500 ml-2">
                          ({fmtGHS(mConv.ghs)} · {fmtNGN(mConv.ngn)})
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setMStep(1)}
                        className="text-xs font-semibold text-[#9A7412] dark:text-[#D4AF37] hover:underline inline-flex items-center gap-1"
                      >
                        <ArrowLeft className="w-3 h-3" /> Edit Details
                      </button>
                    </div>

                    <div>
                      <label
                        id="vrs-managed-pay-select-label"
                        htmlFor="vrs-managed-pay-select"
                        className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
                      >
                        Select Admin Payment Details (MoMo / OPay / Bank / Crypto)
                      </label>
                      {activeManagedMethods.length === 0 ? (
                        <p className="text-xs text-rose-600 dark:text-rose-400">
                          No active payment channels configured yet. Contact the desk on WhatsApp.
                        </p>
                      ) : (
                        <PaymentMethodDropdown
                          id="vrs-managed-pay-select"
                          labelId="vrs-managed-pay-select-label"
                          value={selectedManagedMethod?.id || ''}
                          onChange={(val) => {
                            setMPayMethodId(val);
                            clearManagedError('mPayMethod');
                          }}
                          options={activeManagedMethods.map((m) => ({
                            value: m.id,
                            label: m.label,
                            sublabel: `${m.network ? `${m.network} · ` : ''}${m.accountName}`,
                            badge: m.type.toUpperCase(),
                            kind: m.id.toLowerCase().includes('opay')
                              ? 'opay'
                              : m.type === 'momo'
                              ? 'momo'
                              : m.type === 'crypto'
                              ? 'crypto'
                              : m.type === 'cash'
                              ? 'cash'
                              : 'bank',
                          }))}
                        />
                      )}
                      {mErrors.mPayMethod && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{mErrors.mPayMethod}</span>
                        </p>
                      )}
                    </div>

                    {selectedManagedMethod && (
                      <div className="rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/5 p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                            <Building2 className="w-3.5 h-3.5" />
                            Admin Payment Details
                          </span>
                          <div className="text-right">
                            <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                              {managedChannelTotal.label}
                            </span>
                            <span className="font-mono-num text-sm font-extrabold text-[#11141B] dark:text-white">
                              {managedChannelTotal.value}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                          <div>
                            <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                              Network / Bank
                            </span>
                            <span className="font-semibold text-[#11141B] dark:text-white">
                              {selectedManagedMethod.network || selectedManagedMethod.label}
                            </span>
                          </div>
                          <div>
                            <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                              Account Name
                            </span>
                            <span className="font-semibold text-[#11141B] dark:text-white">
                              {selectedManagedMethod.accountName}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] px-3 py-2">
                          <div className="min-w-0">
                            <span className="block text-[10px] uppercase tracking-wider text-slate-500">
                              Account Number / Wallet
                            </span>
                            <code className="font-mono-num text-xs font-bold text-[#D4AF37] break-all">
                              {selectedManagedMethod.accountNumber}
                            </code>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyManagedDetail(
                                selectedManagedMethod.accountNumber,
                                `mng-${selectedManagedMethod.id}`
                              )
                            }
                            className="vrs-btn-secondary h-8 px-3 text-xs shrink-0"
                          >
                            {mCopiedId === `mng-${selectedManagedMethod.id}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {mCopiedId === `mng-${selectedManagedMethod.id}` ? 'Copied' : 'Copy'}
                          </button>
                        </div>

                        {selectedManagedMethod.note && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">
                            {selectedManagedMethod.note}
                          </p>
                        )}
                      </div>
                    )}

                    <div ref={mProofRef} className="space-y-3">
                      <div>
                        <label htmlFor="vrs-managed-txn" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">
                          Transaction Reference / TxID Hash
                        </label>
                        <input
                          id="vrs-managed-txn"
                          type="text"
                          value={mTxn}
                          onChange={(e) => {
                            setMTxn(e.target.value);
                            clearManagedError('mProof');
                          }}
                          placeholder="Paste MoMo Ref, OPay Session ID, Bank Ref, or TxID"
                          className="w-full h-11 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>

                      <ReceiptUploader
                        receipt={mReceipt}
                        thumb={mReceiptThumb}
                        onChange={(d, t) => {
                          setMReceipt(d);
                          setMReceiptThumb(t);
                          clearManagedError('mProof');
                        }}
                        onError={(m) => onToast(m, 'err')}
                        label="Upload Capital Deposit Receipt (Screenshot / PDF)"
                        listenPaste={false}
                      />

                      {mErrors.mProof && (
                        <p className="flex items-start gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>{mErrors.mProof}</span>
                        </p>
                      )}
                    </div>

                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        <strong>Verify Account &amp; Network Before Sending:</strong> Transfers cannot be traced back or reversed. Submitting this form does not mark your capital as paid until the manager verifies receipt of funds.
                      </span>
                    </div>

                    <div className="flex gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setMStep(1)}
                        className="vrs-btn-secondary h-11 px-4 text-xs"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" /> Back
                      </button>
                      <button
                        type="submit"
                        disabled={mSubmitting}
                        className="vrs-btn-primary flex-1 h-11 px-5 text-sm disabled:opacity-50"
                      >
                        <Send className="w-4 h-4" />
                        {mSubmitting
                          ? 'Submitting...'
                          : myManagedReq?.status === 'pending'
                          ? 'Review & Update Funding Proof'
                          : 'Review & Submit Request'}
                      </button>
                    </div>
                  </>
                )}
              </form>
            )}
          </div>
        </div>
      )}

      <ConfirmationDialog
        open={mConfirmOpen}
        title="Confirm Managed Account Funding Request"
        subtitle="Verify your applicant details, selected admin payment channel, and uploaded proof before sending to the desk."
        summaryItems={[
          { label: 'Applicant Name', value: mName.trim() },
          { label: 'WhatsApp Number', value: mWa.trim(), mono: true },
          { label: 'Email Address', value: mEmail.trim() },
          ...(mBroker.trim()
            ? [{ label: 'Broker / Account Details', value: mBroker.trim() }]
            : []),
          {
            label: 'Intended Capital',
            value: `${fmtUSD(mCapNumeric)} (${fmtGHS(mConv.ghs)} · ${fmtNGN(mConv.ngn)})`,
            mono: true,
            highlight: true,
          },
          ...(selectedManagedMethod
            ? [
                {
                  label: 'Payment Channel',
                  value: `${selectedManagedMethod.label}${
                    selectedManagedMethod.network ? ` (${selectedManagedMethod.network})` : ''
                  }`,
                },
                {
                  label: 'Admin Account / Wallet',
                  value: selectedManagedMethod.accountNumber,
                  mono: true,
                },
              ]
            : []),
          {
            label: 'Payment Proof Status',
            value:
              mReceipt || mTxn.trim()
                ? `Submitted (${mTxn.trim() || 'Receipt attached'}) — Pending Verification`
                : 'Awaiting Payment Verification',
          },
          {
            label: 'Profit Split Terms',
            value: 'Flexible — finalized with account manager upon review',
          },
        ]}
        destinationWarning="Verify the Admin Account / Wallet above before sending money. Completed transfers cannot be traced back or reversed, and your account remains unverified until the manager confirms receipt."
        confirmLabel={
          myManagedReq?.status === 'pending'
            ? 'Confirm & Update Request'
            : 'Confirm & Submit Request'
        }
        busy={mSubmitting}
        onCancel={() => setMConfirmOpen(false)}
        onConfirm={executeManagedSubmit}
      />
    </>
  );
};
