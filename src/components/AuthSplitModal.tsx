import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowRight,
  Award,
  BadgeCheck,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { BRAND_LOGO } from '../defaults';
import { db } from '../firebase';
import type { AppUser, StudentRecord } from '../types';
import { sha256Hex } from '../utils/format';
import {
  clearRateLimit,
  formatCooldownTime,
  readRateLimit,
  recordFailedAttempt,
} from '../utils/rateLimit';

const AUTH_MODAL_BUCKET = 'auth_modal_signin';

interface AuthSplitModalProps {
  open: boolean;
  onClose: (user: AppUser | null) => void;
  onEnroll?: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export const AuthSplitModal: React.FC<AuthSplitModalProps> = ({
  open,
  onClose,
  onEnroll,
  onToast,
}) => {
  const [studentIdInput, setStudentIdInput] = useState('');
  const [accessCodeInput, setAccessCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmedUser, setConfirmedUser] = useState<AppUser | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState(0);

  useEffect(() => {
    if (open) {
      setConfirmedUser(null);
      setBusy(false);
      setAccessCodeInput('');
      const rl = readRateLimit(AUTH_MODAL_BUCKET);
      setCooldownRemainingMs(rl.remainingMs);
      setErrorMsg(
        rl.isLocked
          ? `Too many failed sign-in attempts. Please come back in 5 minutes (${formatCooldownTime(rl.remainingMs)} remaining) before trying again.`
          : ''
      );
    }
  }, [open]);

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

  const isLocked = cooldownRemainingMs > 0;

  const finishSuccess = (nextUser: AppUser, toastMessage: string) => {
    clearRateLimit(AUTH_MODAL_BUCKET);
    setCooldownRemainingMs(0);
    setConfirmedUser(nextUser);
    onToast(toastMessage);

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    window.setTimeout(() => {
      onClose(nextUser);
    }, reduced ? 200 : 950);
  };

  const handleFailedSignIn = (baseMsg: string) => {
    const nextRl = recordFailedAttempt(AUTH_MODAL_BUCKET);
    setAccessCodeInput('');
    if (nextRl.isLocked) {
      setCooldownRemainingMs(nextRl.remainingMs);
      const lockMsg = `Sign-in failed twice. Please come back in 5 minutes (${formatCooldownTime(nextRl.remainingMs)} remaining) before trying again.`;
      setErrorMsg(lockMsg);
      onToast(lockMsg, 'err');
    } else {
      const msg = `${baseMsg} (${nextRl.attemptsLeft} attempt remaining before a 5-minute cooldown).`;
      setErrorMsg(msg);
      onToast(baseMsg, 'err');
    }
  };

  const handleStudentIdSignIn = async () => {
    const cleanSid = studentIdInput.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const cleanCode = accessCodeInput.trim().toUpperCase();

    if (!cleanSid) {
      setErrorMsg('Enter your Student ID (for example, VRS-2026-0001).');
      return;
    }
    if (!cleanCode) {
      setErrorMsg('Enter the Access Code issued by Admin after tuition approval.');
      return;
    }

    setBusy(true);
    try {
      const snap = await getDoc(doc(db, 'students', cleanSid));
      if (!snap.exists()) {
        handleFailedSignIn('Student ID or Access Code did not match.');
        return;
      }

      const st = snap.data() as StudentRecord;
      const candidateHash = await sha256Hex(cleanCode);
      const storedCode = (st.accessCode || '').trim().toUpperCase();
      const valid =
        (storedCode && storedCode === cleanCode) ||
        Boolean(st.codeHash && st.codeHash === candidateHash);

      if (!valid) {
        handleFailedSignIn('Student ID or Access Code did not match.');
        return;
      }

      const nextUser: AppUser = {
        uid: st.ownerUid || st.id,
        email: (st.email || '').toLowerCase(),
        displayName: st.name,
        studentId: st.id,
      };
      finishSuccess(nextUser, `Welcome back, ${st.name} (${st.id}).`);
    } catch {
      setErrorMsg('Unable to verify Student ID right now. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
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

    await handleStudentIdSignIn();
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

      {/* Outer Glassy Split-Panel Card */}
      <div className="relative my-auto max-h-[92dvh] overflow-y-auto overscroll-contain w-full max-w-4xl rounded-[24px] p-3 vrs-glass-heavy">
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
            aria-label="Close student sign-in window"
            className="absolute top-5 right-5 z-30 w-9 h-9 rounded-[10px] border border-black/10 dark:border-white/15 bg-[#E6E9EE]/85 dark:bg-[#0B0E13]/85 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:border-[#E8B93F] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {confirmedUser ? (
          <div className="relative z-10 rounded-[12px] bg-[#0B0E14]/90 border border-emerald-500/35 p-10 sm:p-14 text-center space-y-4">
            <div className="vrs-check-pop w-16 h-16 rounded-2xl bg-emerald-500/15 border border-emerald-400/45 flex items-center justify-center mx-auto shadow-[0_0_28px_rgba(34,230,184,0.28)]">
              <CheckCircle2 className="w-9 h-9 text-[#22E6B8]" />
            </div>
            <p className="font-mono-num text-[11px] font-bold uppercase tracking-[0.2em] text-[#22E6B8]">
              Student Verified
            </p>
            <h2
              id="vrs-auth-title"
              className="font-display text-2xl sm:text-3xl font-extrabold text-white"
            >
              Student Portal Unlocked
            </h2>
            <p className="text-sm text-slate-300 max-w-md mx-auto">
              Welcome back,{' '}
              <strong className="text-white">
                {confirmedUser.displayName}
              </strong>
              {confirmedUser.studentId ? ` (${confirmedUser.studentId})` : ''}. Opening your progress and certificate hub...
            </p>
          </div>
        ) : (
          <div className="relative grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch min-h-[430px]">
            {/* Left: Existing Student Sign-In Form */}
            <div className="relative z-10 rounded-[12px] border border-black/10 dark:border-white/10 bg-[#F3F5F8]/95 dark:bg-[#0E1218]/95 p-5 sm:p-8 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-[8px] border border-[#E8B93F]/40 bg-[#E8B93F]/12 text-[#9A7412] dark:text-[#F3CE68] font-mono-num text-[10px] font-bold uppercase tracking-[0.18em]">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  <span>Enrolled Mentorship Students</span>
                </div>

                <div>
                  <h2
                    id="vrs-auth-title"
                    className="font-display text-2xl font-extrabold text-[#11141B] dark:text-white"
                  >
                    Student Portal Sign In
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                    Enter the <strong>Student ID</strong> and <strong>Access Code</strong> issued by Admin after your mentorship payment was approved.
                  </p>
                </div>

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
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

                  <div>
                    <label
                      htmlFor="vrs-login-student-id"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Student ID *
                    </label>
                    <input
                      id="vrs-login-student-id"
                      type="text"
                      disabled={isLocked}
                      value={studentIdInput}
                      onChange={(e) => setStudentIdInput(e.target.value.toUpperCase())}
                      placeholder="e.g. VRS-2026-0001"
                      className="w-full h-11 px-3.5 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] font-mono-num uppercase text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F] disabled:opacity-60"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="vrs-login-access-code"
                      className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Access Code *
                    </label>
                    <input
                      id="vrs-login-access-code"
                      type="text"
                      disabled={isLocked}
                      value={accessCodeInput}
                      onChange={(e) => setAccessCodeInput(e.target.value.toUpperCase())}
                      placeholder="8-character Access Code"
                      className="w-full h-11 px-3.5 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] font-mono-num uppercase text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F] disabled:opacity-60"
                    />
                  </div>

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
                    <ArrowRight className="w-4 h-4" />
                    {isLocked
                      ? `Try again in ${formatCooldownTime(cooldownRemainingMs)}`
                      : busy
                      ? 'Verifying Student ID...'
                      : 'Open Student Portal'}
                  </button>
                </form>
              </div>

              <div className="pt-4 mt-4 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>New to VRSTRADE? No account needed.</span>
                {onEnroll && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose(null);
                      onEnroll();
                    }}
                    className="font-bold vrs-accent-gold hover:underline"
                  >
                    Enroll in Mentorship {'→'}
                  </button>
                )}
              </div>
            </div>

            {/* Right: Student Portal Information Panel */}
            <div className="relative z-20 rounded-[12px] border border-white/12 bg-gradient-to-br from-[#0E131A] via-[#0B0F15] to-[#080A0E] text-white p-6 sm:p-8 flex flex-col justify-between overflow-hidden">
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
                      Verified Student Access
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <span className="inline-flex items-center gap-1.5 font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] text-[#F3CE68]">
                    <Sparkles className="w-3.5 h-3.5" />
                    Existing Students Only
                  </span>
                  <h3 className="font-display text-2xl font-extrabold leading-tight">
                    Track progress &amp; download your certificate.
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Student IDs and Access Codes are issued directly by Admin after mentorship tuition approval. Managed Trading Accounts and USDT OTC Desk requests submit directly on the main site without signing in.
                  </p>
                </div>
              </div>

              <div className="relative z-10 grid grid-cols-2 gap-2.5 pt-6">
                <div className="rounded-[10px] border border-white/10 bg-white/[0.04] p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
                    <Award className="w-3 h-3 text-[#22E6B8]" />
                    Graduation
                  </div>
                  <div className="font-mono-num text-sm font-bold text-white mt-1">
                    Certificate Hub
                  </div>
                </div>
                <div className="rounded-[10px] border border-white/10 bg-white/[0.04] p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
                    <ShieldCheck className="w-3 h-3 text-[#F3CE68]" />
                    Credentials
                  </div>
                  <div className="font-mono-num text-sm font-bold text-white mt-1">
                    Issued by Admin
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
