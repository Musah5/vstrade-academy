import React, { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, ArrowLeft, Building2, Check, CheckCircle2, Copy, Lock, Send, ShieldAlert, Tag, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AppRoute, AppUser, PaymentMethod, SiteConfig, UserProfile } from '../types';
import { copyTextWithFallback } from '../utils/clipboard';
import {
  buildWhatsAppLink,
  computePromoDiscount,
  convFromUSD,
  evaluateNegotiationOffer,
  fmtGHS,
  fmtNGN,
  fmtUSD,
  formatPromoRemaining,
  getOrCreateVisitorUid,
  makeId,
  normalizePromoCode,
  scrollToFirstError,
} from '../utils/format';
import { ConfirmationDialog } from './ConfirmationDialog';
import { PaymentMethodDropdown } from './PaymentMethodDropdown';
import { ReceiptUploader } from './ReceiptUploader';

interface EnrollCheckoutProps {
  cfg: SiteConfig;
  selectedClassId: string;
  onSelectClass: (id: string) => void;
  user: AppUser | null;
  profile: UserProfile | null;
  onNavigate: (route: AppRoute, sectionId?: string) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

function resolveChannelTotal(
  method: PaymentMethod | undefined,
  usd: number,
  ghs: number,
  ngn: number
): { label: string; value: string } {
  if (!method) return { label: 'Converted Total', value: `${fmtGHS(ghs)} / ${fmtNGN(ngn)}` };
  const hay = `${method.id} ${method.label} ${method.network || ''}`.toLowerCase();
  if (method.type === 'momo' || hay.includes('ghs') || hay.includes('momo')) {
    return { label: 'Exact Amount to Send (GHS)', value: fmtGHS(ghs) };
  }
  if (hay.includes('opay') || hay.includes('ngn') || method.type === 'bank') {
    return { label: 'Exact Amount to Send (NGN / Local)', value: `${fmtNGN(ngn)} (${fmtGHS(ghs)})` };
  }
  if (method.type === 'crypto' || hay.includes('usdt')) {
    return { label: 'Exact Amount to Send (USDT)', value: `${usd} USDT (${fmtUSD(usd)})` };
  }
  if (hay.includes('usd') || hay.includes('intl') || hay.includes('international') || hay.includes('wise')) {
    return { label: 'Exact Amount to Send (USD International)', value: `${fmtUSD(usd)} (≈ ${fmtGHS(ghs)})` };
  }
  return { label: 'Total Tuition Equivalent', value: `${fmtUSD(usd)} · ${fmtGHS(ghs)} · ${fmtNGN(ngn)}` };
}

export const EnrollCheckout: React.FC<EnrollCheckoutProps> = ({
  cfg,
  selectedClassId,
  onSelectClass,
  user,
  profile,
  onNavigate,
  onToast,
}) => {
  const cls = cfg.classes.find((c) => c.id === selectedClassId) || cfg.classes[0];
  const configuredMethods =
    cfg.paymentMethods && cfg.paymentMethods.length > 0 ? cfg.paymentMethods : cfg.payments;
  const activeMethods = configuredMethods.filter((p) => p.active);

  const [name, setName] = useState(profile?.name || user?.displayName || '');
  const [email, setEmail] = useState(profile?.email || user?.email || '');
  const [whatsapp, setWhatsapp] = useState(profile?.whatsapp || '');
  const [phone2, setPhone2] = useState('');
  const [proposedPrice, setProposedPrice] = useState<string>('');
  const [payMethodId, setPayMethodId] = useState(activeMethods[0]?.id || '');
  const [txn, setTxn] = useState('');
  const [receipt, setReceipt] = useState('');
  const [receiptThumb, setReceiptThumb] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [paymentPhase, setPaymentPhase] = useState<'idle' | 'securing' | 'success'>('idle');
  const [copiedId, setCopiedId] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [promoInput, setPromoInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoError, setPromoError] = useState('');
  const [negotiationDeclined, setNegotiationDeclined] = useState<{
    title: string;
    message: string;
    offeredUSD: number;
  } | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<{
    id: string;
    className: string;
    amountUSD: number;
    amountGHS: number;
    amountNGN: number;
    promoCode?: string;
    promoDiscountUSD?: number;
    status: string;
  } | null>(null);

  const proposedRef = useRef<HTMLDivElement>(null);
  const proposedInputRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLDivElement>(null);
  const emailRef = useRef<HTMLDivElement>(null);
  const whatsappRef = useRef<HTMLDivElement>(null);

  const clearError = (key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  useEffect(() => {
    if (profile) {
      if (!name) setName(profile.name);
      if (!email) setEmail(profile.email);
      if (!whatsapp) setWhatsapp(profile.whatsapp);
    } else if (user) {
      if (!name && user.displayName) setName(user.displayName);
      if (!email && user.email) setEmail(user.email);
    }
  }, [profile, user, name, email, whatsapp]);

  useEffect(() => {
    setProposedPrice('');
    setNegotiationDeclined(null);
    setFieldErrors((prev) => {
      if (!prev.proposedPrice) return prev;
      const next = { ...prev };
      delete next.proposedPrice;
      return next;
    });
  }, [selectedClassId]);

  const negotiationEval = evaluateNegotiationOffer(cls, proposedPrice);
  const prePromoUSD =
    negotiationEval.status === 'accepted' ? negotiationEval.effectiveUsd : cls.price;

  const matchedPromo = appliedPromoCode
    ? (cfg.promotions || []).find((p) => normalizePromoCode(p.code) === normalizePromoCode(appliedPromoCode))
    : undefined;
  const promoEval = matchedPromo
    ? computePromoDiscount(matchedPromo, prePromoUSD)
    : { valid: false, discountUSD: 0, finalUSD: prePromoUSD };

  const finalUSD = promoEval.valid ? promoEval.finalUSD : prePromoUSD;

  const conv = convFromUSD(finalUSD, cfg.rates);
  const selectedMethod = activeMethods.find((p) => p.id === payMethodId) || activeMethods[0];
  const channelTotal = resolveChannelTotal(selectedMethod, finalUSD, conv.ghs, conv.ngn);

  useEffect(() => {
    if (activeMethods.length === 0) {
      if (payMethodId) setPayMethodId('');
      return;
    }
    if (!activeMethods.some((m) => m.id === payMethodId)) {
      setPayMethodId(activeMethods[0].id);
    }
  }, [activeMethods, payMethodId]);

  const handleApplyPromo = () => {
    const clean = normalizePromoCode(promoInput);
    if (!clean) {
      setPromoError('Enter a promotion code first.');
      return;
    }
    const found = (cfg.promotions || []).find((p) => normalizePromoCode(p.code) === clean);
    if (!found) {
      setAppliedPromoCode('');
      setPromoError('Promotion code not recognized.');
      onToast('Promotion code not found.', 'err');
      return;
    }
    const res = computePromoDiscount(found, prePromoUSD);
    if (!res.valid) {
      setAppliedPromoCode('');
      setPromoError(res.reason || 'Promotion code cannot be applied.');
      onToast(res.reason || 'Promotion code cannot be applied.', 'err');
      return;
    }
    setPromoError('');
    setAppliedPromoCode(found.code);
    setPromoInput(found.code);
    onToast(`Promotion ${found.code} applied (-${fmtUSD(res.discountUSD)})!`);
  };

  const handleRemovePromo = () => {
    setAppliedPromoCode('');
    setPromoInput('');
    setPromoError('');
  };

  const handleCopy = async (val: string, id: string) => {
    const ok = await copyTextWithFallback(val);
    if (ok) {
      setCopiedId(id);
      onToast('Account details copied ✓');
      window.setTimeout(() => setCopiedId(''), 1800);
    } else {
      onToast('Unable to copy automatically — please copy manually.', 'err');
    }
  };

  const handlePreSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanWa = whatsapp.trim();

    const nextErrors: Record<string, string> = {};
    const orderedErrorEls: Array<HTMLElement | null> = [];
    const evalOffer = evaluateNegotiationOffer(cls, proposedPrice);

    if (evalOffer.status === 'invalid') {
      setNegotiationDeclined(null);
      nextErrors.proposedPrice = evalOffer.message || 'Enter a valid USD amount, or leave blank for standard tuition.';
      orderedErrorEls.push(proposedRef.current);
    } else if (evalOffer.status === 'declined_below_floor') {
      const declinedTitle = evalOffer.declinedTitle || 'Negotiation Declined';
      const declinedMsg =
        evalOffer.message ||
        'Your proposed offer falls below our acceptable tuition floor for this program. Please submit a higher offer or leave the field blank to enroll at standard tuition.';
      setNegotiationDeclined({
        title: declinedTitle,
        message: declinedMsg,
        offeredUSD: Number(proposedPrice),
      });
      nextErrors.proposedPrice = `${declinedTitle}: ${declinedMsg}`;
      orderedErrorEls.push(proposedRef.current);
    } else if (evalOffer.status === 'above_ceiling') {
      setNegotiationDeclined(null);
      nextErrors.proposedPrice =
        evalOffer.message ||
        "We can't accept that amount — it exceeds the acceptable tuition range for this program. Please lower your offer or leave blank for standard tuition.";
      orderedErrorEls.push(proposedRef.current);
    } else {
      setNegotiationDeclined(null);
    }

    if (!cleanName) {
      nextErrors.name = 'Enter your full name for certificate records.';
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

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      const firstKey = Object.keys(nextErrors)[0];
      onToast(nextErrors[firstKey], 'err');
      scrollToFirstError(orderedErrorEls);
      return;
    }

    setFieldErrors({});
    setConfirmOpen(true);
  };

  const executeEnrollSubmit = async () => {

    const evalOffer = evaluateNegotiationOffer(cls, proposedPrice);
    if (
      evalOffer.status === 'declined_below_floor' ||
      evalOffer.status === 'above_ceiling' ||
      evalOffer.status === 'invalid'
    ) {
      setConfirmOpen(false);
      if (evalOffer.status === 'declined_below_floor') {
        const declinedTitle = evalOffer.declinedTitle || 'Negotiation Declined';
        const declinedMsg =
          evalOffer.message ||
          'Your proposed offer falls below our acceptable tuition floor for this program. Please submit a higher offer or leave the field blank to enroll at standard tuition.';
        setNegotiationDeclined({
          title: declinedTitle,
          message: declinedMsg,
          offeredUSD: Number(proposedPrice),
        });
        setFieldErrors((prev) => ({ ...prev, proposedPrice: `${declinedTitle}: ${declinedMsg}` }));
        onToast(`${declinedTitle}: ${declinedMsg}`, 'err');
      } else {
        setFieldErrors((prev) => ({
          ...prev,
          proposedPrice: evalOffer.message || 'Enter a valid offer within the acceptable range.',
        }));
        onToast(evalOffer.message || 'Enter a valid offer within the acceptable range.', 'err');
      }
      scrollToFirstError([proposedRef.current]);
      return;
    }

    const cleanName = name.trim();
    const cleanEmail = email.trim();
    const cleanWa = whatsapp.trim();

    setSubmitting(true);
    setConfirmOpen(false);
    setPaymentPhase('securing');
    const id = makeId('ENR');
    const status = receipt || txn.trim() ? 'pending' : 'unverified';
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const ownerUid = user?.uid || getOrCreateVisitorUid();

    try {
      if (user) {
        await setDoc(
          doc(db, 'users', user.uid),
          {
            uid: user.uid,
            name: cleanName,
            email: cleanEmail,
            whatsapp: cleanWa,
            createdAt: profile?.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }

      await setDoc(doc(db, 'enrollments', id), {
        id,
        ownerUid,
        name: cleanName,
        email: cleanEmail,
        whatsapp: cleanWa,
        ...(phone2.trim() ? { phone2: phone2.trim() } : {}),
        classId: cls.id,
        className: cls.name,
        listPrice: cls.price,
        ...(cls.negotiable && proposedPrice.trim() ? { proposedPrice: prePromoUSD } : {}),
        ...(promoEval.valid && matchedPromo
          ? { promoCode: matchedPromo.code, promoDiscountUSD: promoEval.discountUSD }
          : {}),
        amountUSD: finalUSD,
        amountGHS: conv.ghs,
        amountNGN: conv.ngn,
        ...(selectedMethod
          ? {
              payMethodId: selectedMethod.id,
              payMethod: selectedMethod.label,
              payAccount: selectedMethod.accountNumber,
            }
          : {}),
        ...(txn.trim() ? { txn: txn.trim() } : {}),
        ...(receipt ? { receipt } : {}),
        ...(receiptThumb ? { receiptThumb } : {}),
        ...(message.trim() ? { message: message.trim() } : {}),
        source: 'online',
        status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (!reducedMotion) {
        await new Promise((r) => window.setTimeout(r, 650));
      }
      setPaymentPhase('success');
      if (!reducedMotion) {
        await new Promise((r) => window.setTimeout(r, 1050));
      }
      setPaymentPhase('idle');

      setSubmittedOrder({
        id,
        className: cls.name,
        amountUSD: finalUSD,
        amountGHS: conv.ghs,
        amountNGN: conv.ngn,
        ...(promoEval.valid && matchedPromo
          ? { promoCode: matchedPromo.code, promoDiscountUSD: promoEval.discountUSD }
          : {}),
        status,
      });
      onToast(`Verification pending · Enrollment ${id} submitted!`);
      window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    } catch (err) {
      setPaymentPhase('idle');
      handleFirestoreError(err, OperationType.CREATE, 'enrollments');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-12 sm:py-16">
      <div className="max-w-5xl mx-auto px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate('home', 'programs')}
          className="vrs-btn-secondary h-9 px-3.5 text-xs mb-6"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Programs
        </button>

        {paymentPhase !== 'idle' ? (
          <div className="max-w-xl mx-auto vrs-glass-heavy rounded-[24px] p-3 shadow-2xl">
            <div className="rounded-[12px] bg-[#0B0E14]/95 border border-white/10 p-8 sm:p-12 text-center space-y-5">
              {paymentPhase === 'securing' ? (
                <>
                  <div className="w-16 h-16 rounded-2xl bg-[#E8B93F]/15 border border-[#E8B93F]/45 flex items-center justify-center mx-auto relative">
                    <Lock className="w-7 h-7 text-[#F3CE68]" />
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-2xl border-2 border-[#E8B93F]/60 border-t-transparent animate-spin"
                    />
                  </div>
                  <div className="space-y-2">
                    <span className="font-mono-num text-[11px] font-bold uppercase tracking-[0.2em] text-[#F3CE68]">
                      Encrypted Submission
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                      Securing your payment
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300 max-w-sm mx-auto">
                      Validating channel reference, converting tuition totals, and logging your verification ticket on our desk...
                    </p>
                  </div>
                  <div className="max-w-xs mx-auto h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#F3CE68] to-[#22E6B8] vrs-securing-bar" />
                  </div>
                </>
              ) : (
                <>
                  <div className="vrs-check-pop w-16 h-16 rounded-2xl bg-emerald-500/15 border border-[#22E6B8]/50 flex items-center justify-center mx-auto shadow-[0_0_28px_rgba(34,230,184,0.35)]">
                    <CheckCircle2 className="w-9 h-9 text-[#22E6B8]" />
                  </div>
                  <div className="space-y-1.5">
                    <span className="font-mono-num text-[11px] font-bold uppercase tracking-[0.2em] text-[#22E6B8]">
                      Payment Successful
                    </span>
                    <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                      You&apos;re all set
                    </h2>
                    <p className="text-xs sm:text-sm text-slate-300">
                      Opening your enrollment reference &amp; verification ticket...
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : submittedOrder ? (
          <div className="max-w-2xl mx-auto rounded-2xl border border-[#D4AF37]/40 bg-[#F3F5F8] dark:bg-[#11151B] p-8 sm:p-10 text-center space-y-5 shadow-xl">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8 text-emerald-500" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-amber-600 dark:text-amber-400">
                Verification Pending
              </span>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#11141B] dark:text-white mt-1.5">
                Your Application Is in Verification
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 max-w-md mx-auto">
                Hello <strong>{name.trim()}</strong>, we received your enrollment{' '}
                <strong className="font-mono-num">{submittedOrder.id}</strong> ({submittedOrder.className}). Your payment verification is currently pending with our finance desk &mdash; once Admin approves your payment, your <strong>Student ID and Access Code</strong> will be issued to you via WhatsApp (<span className="font-mono-num">{whatsapp.trim()}</span>) for the Student Portal.
              </p>
            </div>

            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-5 text-left space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Enrollment ID</span>
                <span className="font-mono-num font-bold text-[#D4AF37]">{submittedOrder.id}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Program</span>
                <span className="font-semibold text-[#11141B] dark:text-white">{submittedOrder.className}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Agreed Tuition</span>
                <span className="font-mono-num font-bold text-[#11141B] dark:text-white">
                  {fmtUSD(submittedOrder.amountUSD)} ({fmtGHS(submittedOrder.amountGHS)} / {fmtNGN(submittedOrder.amountNGN)})
                </span>
              </div>
              {submittedOrder.promoCode && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Promo Applied</span>
                  <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                    {submittedOrder.promoCode} (-{fmtUSD(submittedOrder.promoDiscountUSD || 0)})
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500">Verification Status</span>
                <span className="uppercase font-bold text-amber-500">
                  {submittedOrder.status === 'pending'
                    ? 'Verification Pending'
                    : 'Awaiting Receipt / Verification'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleCopy(submittedOrder.id, 'submitted-id')}
                className="vrs-btn-secondary h-11 px-4 text-xs"
              >
                {copiedId === 'submitted-id' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                Copy Enrollment ID
              </button>
              <a
                href={buildWhatsAppLink(
                  cfg.whatsapp,
                  `Hello VRSTRADE Desk, I just submitted enrollment ${submittedOrder.id} for ${submittedOrder.className}.`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="vrs-btn-emerald h-11 px-5 text-xs"
              >
                Confirm on WhatsApp
              </a>
              <button
                type="button"
                onClick={() => onNavigate('home', 'top')}
                className="vrs-btn-primary h-11 px-5 text-xs"
              >
                Return to Academy
              </button>
            </div>
          </div>
        ) : (

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left: Form */}
          <form
            onSubmit={handlePreSubmit}
            noValidate
            className="lg:col-span-7 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6 sm:p-8 space-y-5"
          >
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                Official Tuition Checkout
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#11141B] dark:text-white mt-1 [text-wrap:balance]">
                Enroll in VRSTRADE Academy
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                Worldwide Enrollment Open &middot; USD Tuition with Live GHS, NGN &amp; International USDT Settlement.
              </p>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400 border-b border-black/10 dark:border-white/10 pb-2">
              <span className="font-mono-num text-[#D4AF37]">01.</span>
              <span>Program &amp; Student Information</span>
            </div>

            {/* Track Select */}
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Selected Training Program
              </label>
              <select
                value={cls.id}
                onChange={(e) => {
                  onSelectClass(e.target.value);
                  setProposedPrice('');
                  clearError('proposedPrice');
                }}
                className="w-full h-11 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-sm font-medium focus:outline-none focus:border-[#D4AF37]"
              >
                {cfg.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} — {fmtUSD(c.price)} {c.negotiable ? '(Negotiable)' : '(Fixed)'}
                  </option>
                ))}
              </select>
            </div>

            {/* Negotiable Offer Input (Threshold kept private) */}
            {cls.negotiable && (
              <div
                ref={proposedRef}
                className={`rounded-lg border p-4 space-y-2.5 ${
                  negotiationDeclined || fieldErrors.proposedPrice
                    ? 'border-rose-500 bg-rose-500/5'
                    : 'border-[#D4AF37]/40 bg-[#D4AF37]/5'
                }`}
              >
                <label className="block text-xs font-bold uppercase tracking-wider text-[#9A7412] dark:text-[#D4AF37]">
                  Propose Custom / Negotiable Tuition Offer (USD)
                </label>
                <input
                  ref={proposedInputRef}
                  type="number"
                  min={1}
                  step="any"
                  value={proposedPrice}
                  onChange={(e) => {
                    setProposedPrice(e.target.value);
                    if (negotiationDeclined) setNegotiationDeclined(null);
                    clearError('proposedPrice');
                  }}
                  aria-invalid={Boolean(fieldErrors.proposedPrice || negotiationDeclined)}
                  placeholder={`Leave blank for standard ${fmtUSD(cls.price)} tuition`}
                  className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none ${
                    negotiationDeclined || fieldErrors.proposedPrice
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
                {negotiationDeclined ? (
                  <div
                    role="alert"
                    aria-live="assertive"
                    className="rounded-lg border border-rose-500/50 bg-rose-500/10 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-rose-700 dark:text-rose-300">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        {negotiationDeclined.title}
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-rose-700 dark:text-rose-300">
                        Offer: {fmtUSD(negotiationDeclined.offeredUSD)}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-rose-900 dark:text-rose-200">
                      {negotiationDeclined.message}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => proposedInputRef.current?.focus()}
                        className="vrs-btn-secondary h-8 px-3 text-[11px]"
                      >
                        Adjust Offer
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setProposedPrice('');
                          setNegotiationDeclined(null);
                          clearError('proposedPrice');
                        }}
                        className="vrs-btn-gold-outline h-8 px-3 text-[11px]"
                      >
                        Use Standard Tuition ({fmtUSD(cls.price)})
                      </button>
                    </div>
                  </div>
                ) : fieldErrors.proposedPrice ? (
                  <p className="flex items-start gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{fieldErrors.proposedPrice}</span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Propose your commitment offer in USD. Offers within our acceptable desk range are accepted directly at checkout even when no agent is online.
                  </p>
                )}
              </div>
            )}

            {/* Promotion Code Redemption */}
            <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="vrs-promo-input"
                  className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
                >
                  <Tag className="w-3.5 h-3.5 text-[#9A7412] dark:text-[#D4AF37]" />
                  Promotion Code (Optional)
                </label>
                {promoEval.valid && matchedPromo && (
                  <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    {matchedPromo.code} · -{fmtUSD(promoEval.discountUSD)}
                  </span>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  id="vrs-promo-input"
                  type="text"
                  value={promoInput}
                  onChange={(e) => {
                    setPromoInput(normalizePromoCode(e.target.value));
                    if (promoError) setPromoError('');
                  }}
                  placeholder="Enter promo code (e.g. VRS20)"
                  className="flex-1 h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num text-sm uppercase tracking-wider focus:outline-none focus:border-[#D4AF37]"
                />
                {appliedPromoCode ? (
                  <button
                    type="button"
                    onClick={handleRemovePromo}
                    className="vrs-btn-secondary h-10 px-3.5 text-xs shrink-0"
                  >
                    <X className="w-3.5 h-3.5" /> Remove
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleApplyPromo}
                    className="vrs-btn-gold-outline h-10 px-4 text-xs shrink-0"
                  >
                    Apply
                  </button>
                )}
              </div>

              {promoError && (
                <p className="flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{promoError}</span>
                </p>
              )}

              {!promoError && matchedPromo && promoEval.valid && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                  Applied <strong>{matchedPromo.code}</strong> ({matchedPromo.discountType === 'percent' ? `${matchedPromo.discountValue}% off` : `${fmtUSD(matchedPromo.discountValue)} off`}) · {formatPromoRemaining(matchedPromo.expiresAt)}.
                </p>
              )}

              {!promoError && matchedPromo && !promoEval.valid && (
                <p className="text-[11px] text-amber-700 dark:text-amber-400 font-medium">
                  {promoEval.reason}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div ref={nameRef}>
                <label htmlFor="vrs-enroll-name" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                  Full Name (For Certificate)
                </label>
                <input
                  id="vrs-enroll-name"
                  type="text"
                  value={name}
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
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.name}</span>
                  </p>
                )}
              </div>
              <div ref={emailRef}>
                <label htmlFor="vrs-enroll-email" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                  Email Address
                </label>
                <input
                  id="vrs-enroll-email"
                  type="email"
                  value={email}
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
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.email}</span>
                  </p>
                )}
              </div>
              <div ref={whatsappRef}>
                <label htmlFor="vrs-enroll-whatsapp" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                  Primary WhatsApp Number (All Countries)
                </label>
                <input
                  id="vrs-enroll-whatsapp"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => {
                    setWhatsapp(e.target.value);
                    clearError('whatsapp');
                  }}
                  placeholder="+233..., +44..., +1... (any country)"
                  aria-invalid={Boolean(fieldErrors.whatsapp)}
                  className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                    fieldErrors.whatsapp
                      ? 'border-rose-500 focus:border-rose-500'
                      : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                  }`}
                />
                {fieldErrors.whatsapp && (
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{fieldErrors.whatsapp}</span>
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="vrs-enroll-phone2" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                  Backup Phone (Optional)
                </label>
                <input
                  id="vrs-enroll-phone2"
                  type="tel"
                  value={phone2}
                  onChange={(e) => setPhone2(e.target.value)}
                  placeholder="Optional backup number (any country)"
                  className="w-full h-11 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400 border-b border-black/10 dark:border-white/10 pb-2 pt-2">
              <span className="font-mono-num text-[#D4AF37]">02.</span>
              <span>Tuition Settlement &amp; Payment Proof</span>
            </div>

            {/* Dynamic Payment Method Dropdown Pulling From Admin paymentMethods */}
            <div className="space-y-3 pt-1">
              <div>
                <label
                  id="vrs-enroll-pay-method-label"
                  htmlFor="vrs-enroll-pay-method"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
                >
                  Select Active Payment Channel ({activeMethods.length} Available)
                </label>
                {activeMethods.length === 0 ? (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                    No active payment channels are currently enabled by the admin. Please contact the support desk on WhatsApp before sending tuition.
                  </div>
                ) : (
                  <PaymentMethodDropdown
                    id="vrs-enroll-pay-method"
                    labelId="vrs-enroll-pay-method-label"
                    value={selectedMethod?.id || ''}
                    onChange={(val) => setPayMethodId(val)}
                    options={activeMethods.map((m) => ({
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
              </div>

              {selectedMethod && (
                  <div className="rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/5 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-2.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#D4AF37]">
                        <Building2 className="w-3.5 h-3.5" />
                        Settlement Details
                      </span>
                      <div className="text-right">
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          {channelTotal.label}
                        </span>
                        <span className="font-mono-num text-sm sm:text-base font-extrabold text-[#11141B] dark:text-white">
                          {channelTotal.value}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Network / Bank
                        </span>
                        <span className="font-semibold text-[#11141B] dark:text-white">
                          {selectedMethod.network || selectedMethod.label}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Account Name
                        </span>
                        <span className="font-semibold text-[#11141B] dark:text-white">
                          {selectedMethod.accountName}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] px-3 py-2.5">
                      <div className="min-w-0">
                        <span className="block text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Account Number / Wallet
                        </span>
                        <code className="font-mono-num text-xs sm:text-sm font-bold text-[#D4AF37] break-all">
                          {selectedMethod.accountNumber}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(selectedMethod.accountNumber, `form-${selectedMethod.id}`)}
                        className="vrs-btn-secondary h-8 px-3 text-xs shrink-0"
                      >
                        {copiedId === `form-${selectedMethod.id}` ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedId === `form-${selectedMethod.id}` ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    {selectedMethod.note && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        {selectedMethod.note}
                      </p>
                    )}

                    <div className="rounded-lg border border-amber-500/45 bg-amber-500/10 p-3 text-[11px] text-amber-900 dark:text-amber-200 space-y-1">
                      <div className="flex items-start gap-2 font-bold">
                        <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <span>
                          Verify Account, Network &amp; Amount Before Paying &mdash; Cannot Be Reversed
                        </span>
                      </div>
                      <p className="leading-relaxed pl-6">
                        Check that the Account Number / Wallet, Network (<strong>{selectedMethod.network || selectedMethod.label}</strong>), and total (<strong>{channelTotal.value}</strong>) match before sending. Completed transfers cannot be traced back or reversed. Keep your receipt or TxID and contact Support immediately if a payment issue occurs.
                      </p>
                    </div>
                  </div>
                )}
            </div>

            <div>
              <label htmlFor="vrs-enroll-txn" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Transaction Reference / Payment ID (Optional)
              </label>
              <input
                id="vrs-enroll-txn"
                type="text"
                value={txn}
                onChange={(e) => setTxn(e.target.value)}
                placeholder="Paste Mobile Money Ref, OPay Session ID, or TxID"
                className="w-full h-11 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <ReceiptUploader
              receipt={receipt}
              thumb={receiptThumb}
              onChange={(d, t) => {
                setReceipt(d);
                setReceiptThumb(t);
              }}
              onError={(m) => onToast(m, 'err')}
            />

            <div>
              <label htmlFor="vrs-enroll-note" className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Note to Mentor Desk (Optional)
              </label>
              <textarea
                id="vrs-enroll-note"
                rows={2}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Preferred session time or schedule notes..."
                className="w-full p-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1.5">
              <p>
                <strong className="text-[#11141B] dark:text-white">Strict No-Refund / Reschedule-Only Policy:</strong> All mentorship tuition payments are final and non-refundable once submitted and confirmed. If your availability changes, classes and 1:1 sessions may be rescheduled with the desk.
              </p>
              <p>
                By submitting your enrollment, you confirm you checked the settlement account/network details before transferring (transfers cannot be traced or reversed) and agree to our{' '}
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
                . Once Admin verifies your payment, your Student ID &amp; Access Code will be issued.
              </p>
            </div>

            {negotiationDeclined && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/50 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2"
              >
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <strong className="uppercase tracking-wider">{negotiationDeclined.title}:</strong>{' '}
                  {negotiationDeclined.message}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="vrs-btn-primary w-full h-12 px-5 text-sm disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {submitting ? 'Submitting Enrollment...' : 'Review & Complete Enrollment'}
            </button>
          </form>

          {/* Right: Live Interactive Order Preview Card & Channel Directory */}
          <div className="lg:col-span-5 space-y-6">
            {/* Live Interactive Payment Card */}
            <div className="rounded-[20px] p-2.5 vrs-glass-heavy border-[#D4AF37]/40">
              <div className="rounded-[12px] bg-[#0B0E14] text-white p-5 space-y-4 border border-white/10">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] text-[#22E6B8]">
                    Live Order Preview
                  </span>
                  <span className="font-mono-num text-[10px] px-2 py-0.5 rounded bg-white/10 text-[#F3CE68] font-semibold">
                    {selectedMethod ? selectedMethod.type.toUpperCase() : 'DESK'}
                  </span>
                </div>

                <div>
                  <div className="text-[11px] text-slate-400 truncate">{cls.name}</div>
                  <div className="font-mono-num text-3xl font-extrabold text-[#F3CE68] mt-0.5">
                    {fmtUSD(finalUSD)}
                  </div>
                  <div className="font-mono-num text-[11px] text-slate-300 mt-1">
                    {channelTotal.value}
                  </div>
                </div>

                <div className="rounded-lg border border-white/10 bg-white/[0.04] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Student</span>
                    <span className="font-semibold text-white truncate max-w-[180px]">
                      {name.trim() || 'Enter full name'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Channel</span>
                    <span className="font-semibold text-[#36D6FF] truncate max-w-[180px]">
                      {selectedMethod?.label || 'Select method'}
                    </span>
                  </div>
                  {selectedMethod && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Destination</span>
                      <span className="font-mono-num text-[#F3CE68] truncate max-w-[180px]">
                        {selectedMethod.accountNumber}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400">Proof Status</span>
                    <span
                      className={`font-mono-num font-bold ${
                        receipt || txn.trim() ? 'text-[#22E6B8]' : 'text-amber-300'
                      }`}
                    >
                      {receipt
                        ? 'Receipt Attached'
                        : txn.trim()
                        ? 'Ref Entered'
                        : 'Pending Upload'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#D4AF37]/35 bg-[#F3F5F8] dark:bg-[#11151B] p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                Settlement Breakdown
              </h2>
              <div className="flex items-baseline justify-between border-b border-black/10 dark:border-white/10 pb-4">
                <span className="text-sm text-slate-600 dark:text-slate-400">Total Tuition</span>
                <span className="font-mono-num text-3xl font-extrabold vrs-accent-gold">
                  {fmtUSD(finalUSD)}
                </span>
              </div>
              {promoEval.valid && matchedPromo && (
                <div className="space-y-1.5 text-xs border-b border-black/10 dark:border-white/10 pb-3">
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-400">
                    <span>Subtotal</span>
                    <span className="font-mono-num">{fmtUSD(prePromoUSD)}</span>
                  </div>
                  <div className="flex items-center justify-between vrs-accent-emerald font-semibold">
                    <span>Promo ({matchedPromo.code})</span>
                    <span className="font-mono-num">-{fmtUSD(promoEval.discountUSD)}</span>
                  </div>
                </div>
              )}
              <div className="space-y-2 text-sm font-mono-num">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400 font-sans">Ghana Cedis (GHS)</span>
                  <span className="font-bold">{fmtGHS(conv.ghs)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-400 font-sans">Nigerian Naira (NGN)</span>
                  <span className="font-bold">{fmtNGN(conv.ngn)}</span>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 pt-2 border-t border-black/10 dark:border-white/10">
                {cfg.payNote}
              </p>
            </div>

            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6 space-y-3">
              <h3 className="font-display text-base font-bold text-[#11141B] dark:text-white">
                All Active Payment Channels
              </h3>
              {activeMethods.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setPayMethodId(m.id)}
                  className={`rounded-lg border p-3.5 cursor-pointer transition space-y-1.5 ${
                    selectedMethod?.id === m.id
                      ? 'border-[#D4AF37] bg-[#D4AF37]/5'
                      : 'border-black/10 dark:border-white/10 hover:border-black/25 dark:hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-[#11141B] dark:text-white">
                      {m.label}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleCopy(m.accountNumber, m.id);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium px-2 py-1 rounded border border-black/10 dark:border-white/15 hover:border-[#D4AF37]"
                    >
                      {copiedId === m.id ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      Copy
                    </button>
                  </div>
                  <div className="font-mono-num text-xs text-[#D4AF37] font-semibold break-all">
                    {m.accountNumber}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {m.network ? `${m.network} · ` : ''}
                    {m.accountName} {m.note ? `· ${m.note}` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        )}
      </div>

      <ConfirmationDialog
        open={confirmOpen}
        title="Confirm Tuition Enrollment"
        subtitle="Verify your student details, selected program, and payment channel before submitting your enrollment."
        summaryItems={[
          { label: 'Program', value: cls.name, highlight: true },
          { label: 'Student Name', value: name.trim() },
          { label: 'WhatsApp', value: whatsapp.trim(), mono: true },
          ...(promoEval.valid && matchedPromo
            ? [
                {
                  label: 'Promo Discount',
                  value: `${matchedPromo.code} (-${fmtUSD(promoEval.discountUSD)})`,
                  mono: true,
                },
              ]
            : []),
          {
            label: 'Tuition Total',
            value: `${fmtUSD(finalUSD)} (${fmtGHS(conv.ghs)} · ${fmtNGN(conv.ngn)})`,
            mono: true,
            highlight: true,
          },
          ...(selectedMethod
            ? [
                {
                  label: 'Payment Method',
                  value: `${selectedMethod.label}${selectedMethod.network ? ` (${selectedMethod.network})` : ''}`,
                },
                { label: 'Destination Account', value: selectedMethod.accountNumber, mono: true },
              ]
            : []),
        ]}
        destinationWarning="Check the payment channel account number and amount before sending tuition. Completed transfers cannot be traced back or reversed. Keep your receipt or transaction ID until your enrollment is approved."
        confirmLabel="Confirm & Submit Enrollment"
        busy={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={executeEnrollSubmit}
      />
    </section>
  );
};
