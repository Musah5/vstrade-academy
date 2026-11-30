import React, { useEffect, useState } from 'react';
import { signInWithPopup, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserPlus,
  X,
} from 'lucide-react';
import { BRAND_LOGO } from '../defaults';
import { auth, db, googleProvider } from '../firebase';
import { safeUrl } from '../utils/format';
import {
  clearRateLimit,
  formatCooldownTime,
  readRateLimit,
  recordFailedAttempt,
} from '../utils/rateLimit';

const AUTH_MODAL_BUCKET = 'auth_modal_signin';

interface AuthSplitModalProps {
  open: boolean;
  initialMode?: 'signin' | 'create';
  onClose: (user: User | null) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export const AuthSplitModal: React.FC<AuthSplitModalProps> = ({
  open,
  initialMode = 'signin',
  onClose,
  onToast,
}) => {
  const [mode, setMode] = useState<'signin' | 'create'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmedUser, setConfirmedUser] = useState<User | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState(0);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setConfirmedUser(null);
      setBusy(false);
      const rl = readRateLimit(AUTH_MODAL_BUCKET);
      setCooldownRemainingMs(rl.remainingMs);
      setErrorMsg(
        rl.isLocked
          ? `Too many failed sign-in attempts. Please come back in 5 minutes (${formatCooldownTime(rl.remainingMs)} remaining) before trying again.`
          : ''
      );
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open || cooldownRemainingMs <= 0) return;
    const id = window.setInterval(() => {
      const rl = readRateLimit(AUTH_MODAL_BUCKET);
      setCooldownRemainingMs(rl.remainingMs);
      if (!rl.isLocked) {
        setErrorMsg('');
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, cooldownRemainingMs]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy && !confirmedUser) {
        onClose(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, confirmedUser, onClose]);

  if (!open) return null;

  const isCreate = mode === 'create';
  const isLocked = cooldownRemainingMs > 0;

  const handleGoogleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const currentRl = readRateLimit(AUTH_MODAL_BUCKET);
    if (currentRl.isLocked) {
      setCooldownRemainingMs(currentRl.remainingMs);
      setErrorMsg(
        `Too many failed sign-in attempts. Please come back in 5 minutes (${formatCooldownTime(currentRl.remainingMs)} remaining) before trying again.`
      );
      return;
    }

    const cleanWaInput = whatsapp.trim();
    if (isCreate && fullName.trim().length > 0 && fullName.trim().length < 2) {
      setErrorMsg('Enter your full name (at least 2 characters) or leave blank to use Google profile.');
      return;
    }
    if (isCreate && cleanWaInput.length > 0 && cleanWaInput.replace(/[^\d]/g, '').length < 7) {
      setErrorMsg('Enter a valid WhatsApp number (at least 7 digits) or leave blank for now.');
      return;
    }

    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const fbUser = cred.user;

      if (isCreate && fbUser && cleanWaInput.length >= 7) {
        const cleanName = (fullName.trim() || fbUser.displayName || 'VRSTRADE Member').slice(0, 120);
        const safePhoto = safeUrl(fbUser.photoURL || undefined);
        const userRef = doc(db, 'users', fbUser.uid);
        try {
          const existingSnap = await getDoc(userRef);
          const existingCreatedAt = existingSnap.exists()
            ? (existingSnap.data()?.createdAt ?? serverTimestamp())
            : serverTimestamp();
          await setDoc(
            userRef,
            {
              uid: fbUser.uid,
              name: cleanName,
              email: (fbUser.email || '').toLowerCase(),
              whatsapp: cleanWaInput.slice(0, 24),
              ...(safePhoto && safePhoto.length <= 120000
                ? { photo: safePhoto }
                : {}),
              createdAt: existingCreatedAt,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch {
          // Non-fatal: user is signed in with Google; checkout/desk can complete profile later
        }
      }

      clearRateLimit(AUTH_MODAL_BUCKET);
      setCooldownRemainingMs(0);
      setConfirmedUser(fbUser);
      onToast(isCreate ? 'Account ready — welcome to VRSTRADE.' : 'Signed in with Google.');

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

      window.setTimeout(() => {
        onClose(fbUser);
      }, reduced ? 200 : 1050);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setBusy(false);
        return;
      }
      const nextRl = recordFailedAttempt(AUTH_MODAL_BUCKET);
      const rawMsg = err instanceof Error ? err.message : 'Authentication cancelled or blocked.';
      if (nextRl.isLocked) {
        setCooldownRemainingMs(nextRl.remainingMs);
        const lockMsg = `Sign-in failed twice. Please come back in 5 minutes (${formatCooldownTime(nextRl.remainingMs)} remaining) before trying again.`;
        setErrorMsg(lockMsg);
        onToast(lockMsg, 'err');
      } else {
        setErrorMsg(rawMsg);
        onToast(rawMsg, 'err');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="vrs-auth-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy && !confirmedUser) {
          onClose(null);
        }
      }}
      className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-[#06080C]/85 p-3 sm:p-4 flex items-start sm:items-center justify-center"
    >
      {/* Trading Geometric Grid Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-25"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />

      {/* Outer Glassy Split-Panel Card (r_outer = 24px, p-3 = 12px => r_inner = 12px) */}
      <div className="relative my-auto max-h-[92dvh] overflow-y-auto overscroll-contain w-full max-w-4xl rounded-[24px] p-3 vrs-glass-heavy">
        {/* Ambient Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -left-24 w-64 h-64 rounded-full blur-3xl opacity-25 bg-[#E8B93F]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 w-64 h-64 rounded-full blur-3xl opacity-20 bg-[#22E6B8]"
        />

        {!confirmedUser && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onClose(null)}
            aria-label="Close sign-in window"
            className="absolute top-5 right-5 z-30 w-9 h-9 rounded-[10px] border border-black/10 dark:border-white/15 bg-[#E6E9EE]/85 dark:bg-[#0B0E13]/85 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-[#E8B93F] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {confirmedUser ? (
          /* Signed-In Confirmation State */
          <div className="relative z-10 rounded-[12px] bg-[#0B0E14]/90 border border-emerald-500/35 p-10 sm:p-14 text-center space-y-4">
            <div className="vrs-check-pop w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 flex items-center justify-center mx-auto shadow-[0_0_28px_rgba(34,230,184,0.28)]">
              <CheckCircle2 className="w-9 h-9 text-[#22E6B8]" />
            </div>
            <p className="font-mono-num text-[11px] font-bold uppercase tracking-[0.2em] text-[#22E6B8]">
              Session Authenticated
            </p>
            <h2
              id="vrs-auth-title"
              className="font-display text-2xl sm:text-3xl font-extrabold text-white"
            >
              You&apos;re Signed In
            </h2>
            <p className="text-sm text-slate-300 max-w-md mx-auto">
              Welcome back, <strong className="text-white">{confirmedUser.displayName || confirmedUser.email}</strong>. Loading your VRSTRADE desk access now...
            </p>
          </div>
        ) : (
          /* Responsive Desktop Split Grid with Sliding Welcome Showcase Panel */
          <div className="relative grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch min-h-[430px]">
            {/* Focused Form Panel (Slides Left <-> Right on Desktop) */}
            <div
              className={`relative z-10 rounded-[12px] border border-black/10 dark:border-white/10 bg-[#F3F5F8]/95 dark:bg-[#0E1218]/95 p-5 sm:p-8 flex flex-col justify-between transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCreate ? 'lg:translate-x-[calc(100%+0.75rem)]' : 'lg:translate-x-0'
              }`}
            >
              <div className="space-y-5">
                {/* Mode Toggle Tabs */}
                <div className="inline-flex rounded-[10px] border border-black/10 dark:border-white/10 bg-[#E6E9EE] dark:bg-[#080A0E] p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signin');
                      if (!isLocked) setErrorMsg('');
                    }}
                    className={`px-3.5 py-1.5 rounded-[7px] text-xs font-bold transition-colors ${
                      !isCreate
                        ? 'bg-[#E8B93F] text-[#080A0E]'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('create');
                      if (!isLocked) setErrorMsg('');
                    }}
                    className={`px-3.5 py-1.5 rounded-[7px] text-xs font-bold transition-colors ${
                      isCreate
                        ? 'bg-[#E8B93F] text-[#080A0E]'
                        : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <div>
                  <span className="font-mono-num text-[10px] font-bold uppercase tracking-[0.2em] vrs-accent-gold">
                    {isCreate ? 'New Academy Member' : 'Member & Desk Portal'}
                  </span>
                  <h2
                    id="vrs-auth-title"
                    className="font-display text-2xl font-extrabold text-[#11141B] dark:text-white mt-1"
                  >
                    {isCreate ? 'Create Your Account' : 'Sign In to VRSTRADE'}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    {isCreate
                      ? 'Set your student display name & WhatsApp contact, then link your verified Google account.'
                      : 'Access your student progression, downloadable certificates, managed account chart, and USDT orders.'}
                  </p>
                </div>

                <form onSubmit={handleGoogleAuth} className="space-y-3.5">
                  {isLocked && (
                    <div
                      role="status"
                      className="rounded-[10px] border border-amber-500/45 bg-amber-500/12 px-3 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
                    >
                      <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                      <div>
                        <div className="font-bold">
                          5-Minute Cooldown Active · {formatCooldownTime(cooldownRemainingMs)}
                        </div>
                        <p className="opacity-90">
                          Please come back when the countdown finishes before trying again.
                        </p>
                      </div>
                    </div>
                  )}

                  {isCreate ? (
                    <>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                          Full Name (For Certificates &amp; Desk)
                        </label>
                        <input
                          type="text"
                          disabled={isLocked}
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Kwame Boateng"
                          className="w-full h-11 px-3.5 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F] disabled:opacity-60"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                          WhatsApp Number (Optional · All Countries)
                        </label>
                        <input
                          type="tel"
                          disabled={isLocked}
                          value={whatsapp}
                          onChange={(e) => setWhatsapp(e.target.value)}
                          placeholder="+233..., +44..., +1... (any country)"
                          className="w-full h-11 px-3.5 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] font-mono-num text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F] disabled:opacity-60"
                        />
                      </div>
                    </>
                  ) : (
                    <div className="rounded-[10px] border border-black/10 dark:border-white/10 bg-[#E6E9EE] dark:bg-[#080A0E] p-3.5 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-2 font-semibold text-[#11141B] dark:text-white">
                        <ShieldCheck className="w-4 h-4 vrs-accent-emerald shrink-0" />
                        <span>Verified Google One-Tap Security</span>
                      </div>
                      <p className="leading-relaxed text-[11px] text-slate-500 dark:text-slate-400">
                        Your Student IDs, offline receipts, and staff workspace roles automatically sync when you sign in with your verified Google email.
                      </p>
                    </div>
                  )}

                  {errorMsg && !isLocked && (
                    <div
                      role="alert"
                      className="rounded-[10px] border border-rose-500/45 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy || isLocked}
                    className="vrs-btn-primary w-full h-11 px-5 text-sm"
                  >
                    {isCreate ? <UserPlus className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                    {isLocked
                      ? `Try again in ${formatCooldownTime(cooldownRemainingMs)}`
                      : busy
                      ? 'Connecting Google Account...'
                      : isCreate
                      ? 'Continue with Google'
                      : 'Sign In with Google'}
                  </button>
                </form>
              </div>

              <div className="pt-4 mt-4 border-t border-black/10 dark:border-white/10 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {isCreate ? 'Already have an account?' : 'First time at VRSTRADE?'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setMode(isCreate ? 'signin' : 'create');
                    setErrorMsg('');
                  }}
                  className="font-bold vrs-accent-gold hover:underline"
                >
                  {isCreate ? 'Switch to Sign In →' : 'Create Account →'}
                </button>
              </div>
            </div>

            {/* Sliding Glassy Trading Desk Welcome Panel (Slides Opposite Direction on Desktop) */}
            <div
              className={`relative z-20 rounded-[12px] border border-white/12 bg-gradient-to-br from-[#0E131A] via-[#0B0F15] to-[#080A0E] text-white p-6 sm:p-8 flex flex-col justify-between overflow-hidden transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCreate ? 'lg:-translate-x-[calc(100%+0.75rem)]' : 'lg:translate-x-0'
              }`}
            >
              {/* Subtle Candlestick SVG Accent */}
              <svg
                aria-hidden="true"
                viewBox="0 0 320 120"
                className="pointer-events-none absolute bottom-0 right-0 w-72 h-28 opacity-20"
              >
                <path
                  d="M 10 95 L 65 78 L 112 86 L 165 50 L 220 58 L 272 24 L 312 16"
                  fill="none"
                  stroke="#22E6B8"
                  strokeWidth="2.5"
                />
                <circle cx="272" cy="24" r="4" fill="#F3CE68" />
              </svg>

              <div className="relative z-10 space-y-5">
                <div className="flex items-center gap-3">
                  <img
                    src={BRAND_LOGO}
                    alt="VRSTRADE mark"
                    className="w-10 h-10 rounded-[10px] object-cover border border-[#E8B93F]/50"
                  />
                  <div>
                    <div className="font-display font-extrabold text-base tracking-tight">
                      VRS<span className="text-[#F3CE68]">TRADE</span>
                    </div>
                    <div className="font-mono-num text-[10px] uppercase tracking-[0.18em] text-[#22E6B8]">
                      Academy · OTC · Managed Desk
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <span className="inline-flex items-center gap-1.5 font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] text-[#F3CE68]">
                    <Sparkles className="w-3.5 h-3.5" />
                    {isCreate ? 'Step Into Structure' : 'Desk Overview'}
                  </span>
                  <h3 className="font-display text-2xl font-extrabold leading-tight">
                    {isCreate
                      ? 'Built for disciplined traders & investors.'
                      : 'Welcome back to your trading desk.'}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isCreate
                      ? 'Track mentorship milestones, verify OTC settlements, and follow live managed portfolio equity updates in one portal.'
                      : 'Resume curriculum modules, export certified PNG credentials, and inspect live portfolio performance synced by your desk.'}
                  </p>
                </div>
              </div>

              <div className="relative z-10 grid grid-cols-2 gap-2.5 pt-6">
                <div className="rounded-[10px] border border-white/10 bg-white/[0.04] p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
                    <TrendingUp className="w-3 h-3 text-[#22E6B8]" />
                    Live Sync
                  </div>
                  <div className="font-mono-num text-sm font-bold text-white mt-1">
                    P/L &amp; Equity Chart
                  </div>
                </div>
                <div className="rounded-[10px] border border-white/10 bg-white/[0.04] p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
                    <ShieldCheck className="w-3 h-3 text-[#F3CE68]" />
                    Credentials
                  </div>
                  <div className="font-mono-num text-sm font-bold text-white mt-1">
                    Verified Student ID
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
