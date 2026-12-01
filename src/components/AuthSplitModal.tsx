import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserPlus,
  X,
} from 'lucide-react';
import { BRAND_LOGO } from '../defaults';
import { db } from '../firebase';
import type { AppUser, MemberAccount, StudentRecord } from '../types';
import { hashStaffPassword, makeId, sha256Hex } from '../utils/format';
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
  onClose: (user: AppUser | null) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

type SignInMethod = 'credentials' | 'student_id';

function digitsOnly(raw: string): string {
  return (raw || '').replace(/[^\d]/g, '');
}

function isEmailSyntax(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
}

export const AuthSplitModal: React.FC<AuthSplitModalProps> = ({
  open,
  initialMode = 'signin',
  onClose,
  onToast,
}) => {
  const [mode, setMode] = useState<'signin' | 'create'>(initialMode);
  const [signInMethod, setSignInMethod] = useState<SignInMethod>('credentials');

  // Create Account fields
  const [fullName, setFullName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [createPassword, setCreatePassword] = useState('');
  const [showCreatePass, setShowCreatePass] = useState(false);

  // Sign In fields (Email/Phone + Password OR Student ID + Access Code)
  const [identifierInput, setIdentifierInput] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [studentIdInput, setStudentIdInput] = useState('');
  const [accessCodeInput, setAccessCodeInput] = useState('');

  const [busy, setBusy] = useState(false);
  const [confirmedUser, setConfirmedUser] = useState<AppUser | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState(0);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setConfirmedUser(null);
      setBusy(false);
      setCreatePassword('');
      setLoginPassword('');
      setAccessCodeInput('');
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
    setLoginPassword('');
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

  const handleCreateAccount = async () => {
    const cleanName = fullName.trim().slice(0, 120);
    const cleanEmail = emailInput.trim().toLowerCase();
    const cleanWa = whatsapp.trim().slice(0, 24);
    const cleanPhoneKey = digitsOnly(cleanWa);

    if (cleanName.length < 2) {
      setErrorMsg('Enter your full name (at least 2 characters).');
      return;
    }
    if (!cleanEmail && !cleanPhoneKey) {
      setErrorMsg('Enter an email address or a WhatsApp/phone number.');
      return;
    }
    if (cleanEmail && !isEmailSyntax(cleanEmail)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (cleanWa && cleanPhoneKey.length < 7) {
      setErrorMsg('Enter a valid WhatsApp / phone number (at least 7 digits).');
      return;
    }
    if (createPassword.length < 6) {
      setErrorMsg('Create a password with at least 6 characters.');
      return;
    }

    setBusy(true);
    try {
      if (cleanEmail) {
        const emailDup = await getDocs(
          query(collection(db, 'memberAccounts'), where('email', '==', cleanEmail), limit(1))
        );
        if (!emailDup.empty) {
          setErrorMsg('An account with this email already exists. Switch to Sign In.');
          return;
        }
      }
      if (cleanPhoneKey.length >= 7) {
        const phoneDup = await getDocs(
          query(
            collection(db, 'memberAccounts'),
            where('phoneKey', '==', cleanPhoneKey),
            limit(1)
          )
        );
        if (!phoneDup.empty) {
          setErrorMsg('An account with this phone number already exists. Switch to Sign In.');
          return;
        }
      }

      const accountKey = makeId('MEM');
      const uid = makeId('USR');
      const { salt, hash } = await hashStaffPassword(createPassword);

      await setDoc(doc(db, 'memberAccounts', accountKey), {
        accountKey,
        uid,
        name: cleanName,
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanWa ? { whatsapp: cleanWa } : {}),
        ...(cleanPhoneKey ? { phoneKey: cleanPhoneKey } : {}),
        passSalt: salt,
        passHash: hash,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'users', uid), {
        uid,
        name: cleanName,
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanWa ? { whatsapp: cleanWa } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const nextUser: AppUser = {
        uid,
        email: cleanEmail,
        ...(cleanWa ? { phone: cleanWa } : {}),
        displayName: cleanName,
      };
      finishSuccess(nextUser, 'Account created — welcome to VRSTRADE.');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to create your account right now. Please try again.';
      setErrorMsg(msg);
      onToast(msg, 'err');
    } finally {
      setBusy(false);
    }
  };

  const handleCredentialsSignIn = async () => {
    const rawId = identifierInput.trim();
    if (!rawId) {
      setErrorMsg('Enter your registered email address or phone number.');
      return;
    }
    if (!loginPassword) {
      setErrorMsg('Enter your account password.');
      return;
    }

    setBusy(true);
    try {
      let matchedAcct: MemberAccount | null = null;
      if (rawId.includes('@')) {
        const snap = await getDocs(
          query(
            collection(db, 'memberAccounts'),
            where('email', '==', rawId.toLowerCase()),
            limit(1)
          )
        );
        if (!snap.empty) {
          matchedAcct = snap.docs[0].data() as MemberAccount;
        }
      } else {
        const phoneDigits = digitsOnly(rawId);
        if (phoneDigits.length >= 7) {
          const snap = await getDocs(
            query(
              collection(db, 'memberAccounts'),
              where('phoneKey', '==', phoneDigits),
              limit(1)
            )
          );
          if (!snap.empty) {
            matchedAcct = snap.docs[0].data() as MemberAccount;
          }
        }
      }

      if (!matchedAcct) {
        handleFailedSignIn('No matching account found for those credentials.');
        return;
      }

      const candidateHash = await sha256Hex(`${matchedAcct.passSalt}:${loginPassword}`);
      if (candidateHash !== matchedAcct.passHash) {
        handleFailedSignIn('Incorrect password.');
        return;
      }

      const nextUser: AppUser = {
        uid: matchedAcct.uid,
        email: matchedAcct.email || '',
        ...(matchedAcct.whatsapp ? { phone: matchedAcct.whatsapp } : {}),
        displayName: matchedAcct.name,
      };
      finishSuccess(nextUser, `Signed in as ${matchedAcct.name}.`);
    } catch {
      setErrorMsg('Unable to sign in right now. Check your connection and try again.');
    } finally {
      setBusy(false);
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
      setErrorMsg('Enter your Access Code issued by the Academy Desk.');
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
    if (currentRl.isLocked && !isCreate) {
      setCooldownRemainingMs(currentRl.remainingMs);
      setErrorMsg(
        `Too many failed sign-in attempts. Please come back in 5 minutes (${formatCooldownTime(currentRl.remainingMs)} remaining) before trying again.`
      );
      return;
    }

    if (isCreate) {
      await handleCreateAccount();
      return;
    }
    if (signInMethod === 'student_id') {
      await handleStudentIdSignIn();
      return;
    }
    await handleCredentialsSignIn();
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
            aria-label="Close sign-in window"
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
              Session Authenticated
            </p>
            <h2
              id="vrs-auth-title"
              className="font-display text-2xl sm:text-3xl font-extrabold text-white"
            >
              You&apos;re Signed In
            </h2>
            <p className="text-sm text-slate-300 max-w-md mx-auto">
              Welcome back,{' '}
              <strong className="text-white">
                {confirmedUser.displayName || confirmedUser.email || confirmedUser.phone}
              </strong>
              . Loading your VRSTRADE desk access now...
            </p>
          </div>
        ) : (
          <div className="relative grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch min-h-[460px]">
            {/* Focused Form Panel */}
            <div
              className={`relative z-10 rounded-[12px] border border-black/10 dark:border-white/10 bg-[#F3F5F8]/95 dark:bg-[#0E1218]/95 p-5 sm:p-8 flex flex-col justify-between transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCreate ? 'lg:translate-x-[calc(100%+0.75rem)]' : 'lg:translate-x-0'
              }`}
            >
              <div className="space-y-4">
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
                      setErrorMsg('');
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
                      ? 'Register with your name, email or WhatsApp phone number, and password.'
                      : 'Sign in with your email/phone and password, or use your Student ID and Access Code.'}
                  </p>
                </div>

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
                  {!isCreate && isLocked && (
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
                        <label
                          htmlFor="vrs-create-name"
                          className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                        >
                          Full Name *
                        </label>
                        <input
                          id="vrs-create-name"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Kwame Boateng"
                          className="w-full h-10 px-3.5 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F]"
                        />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor="vrs-create-email"
                            className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                          >
                            Email Address
                          </label>
                          <input
                            id="vrs-create-email"
                            type="email"
                            value={emailInput}
                            onChange={(e) => setEmailInput(e.target.value)}
                            placeholder="you@example.com"
                            className="w-full h-10 px-3 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="vrs-create-phone"
                            className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                          >
                            WhatsApp / Phone
                          </label>
                          <input
                            id="vrs-create-phone"
                            type="tel"
                            value={whatsapp}
                            onChange={(e) => setWhatsapp(e.target.value)}
                            placeholder="+233..., +234..."
                            className="w-full h-10 px-3 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] font-mono-num text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F]"
                          />
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="vrs-create-pass"
                          className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                        >
                          Password * (Min 6 Characters)
                        </label>
                        <div className="relative">
                          <input
                            id="vrs-create-pass"
                            type={showCreatePass ? 'text' : 'password'}
                            required
                            minLength={6}
                            value={createPassword}
                            onChange={(e) => setCreatePassword(e.target.value)}
                            placeholder="Choose a secure password"
                            className="w-full h-10 pl-3.5 pr-10 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCreatePass((v) => !v)}
                            aria-label={showCreatePass ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-[#11141B] dark:hover:text-white"
                          >
                            {showCreatePass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Sign-In Method Selector: Email/Phone vs Student ID */}
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-[10px] border border-black/10 dark:border-white/10 bg-[#E6E9EE] dark:bg-[#080A0E]">
                        <button
                          type="button"
                          onClick={() => {
                            setSignInMethod('credentials');
                            if (!isLocked) setErrorMsg('');
                          }}
                          className={`h-8 px-2 rounded-[7px] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            signInMethod === 'credentials'
                              ? 'bg-white dark:bg-[#151B24] text-[#11141B] dark:text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-[#11141B] dark:hover:text-white'
                          }`}
                        >
                          <Mail className="w-3.5 h-3.5" />
                          <span>Email / Phone</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSignInMethod('student_id');
                            if (!isLocked) setErrorMsg('');
                          }}
                          className={`h-8 px-2 rounded-[7px] text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors ${
                            signInMethod === 'student_id'
                              ? 'bg-white dark:bg-[#151B24] text-[#11141B] dark:text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-[#11141B] dark:hover:text-white'
                          }`}
                        >
                          <BadgeCheck className="w-3.5 h-3.5" />
                          <span>Student ID</span>
                        </button>
                      </div>

                      {signInMethod === 'credentials' ? (
                        <>
                          <div>
                            <label
                              htmlFor="vrs-login-identifier"
                              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                            >
                              Email or Phone Number *
                            </label>
                            <input
                              id="vrs-login-identifier"
                              type="text"
                              disabled={isLocked}
                              value={identifierInput}
                              onChange={(e) => setIdentifierInput(e.target.value)}
                              placeholder="you@example.com or +233..."
                              className="w-full h-10 px-3.5 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F] disabled:opacity-60"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor="vrs-login-password"
                              className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1"
                            >
                              Password *
                            </label>
                            <div className="relative">
                              <input
                                id="vrs-login-password"
                                type={showLoginPass ? 'text' : 'password'}
                                disabled={isLocked}
                                value={loginPassword}
                                onChange={(e) => setLoginPassword(e.target.value)}
                                placeholder="Enter your password"
                                className="w-full h-10 pl-3.5 pr-10 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F] disabled:opacity-60"
                              />
                              <button
                                type="button"
                                onClick={() => setShowLoginPass((v) => !v)}
                                aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:text-[#11141B] dark:hover:text-white"
                              >
                                {showLoginPass ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>
                        </>
                      ) : (
                        <>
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
                              className="w-full h-10 px-3.5 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] font-mono-num uppercase text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F] disabled:opacity-60"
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
                              className="w-full h-10 px-3.5 rounded-[10px] border border-black/15 dark:border-white/15 bg-[#E6E9EE] dark:bg-[#080A0E] font-mono-num uppercase text-base sm:text-sm text-[#11141B] dark:text-white focus:outline-none focus:border-[#E8B93F] disabled:opacity-60"
                            />
                          </div>
                        </>
                      )}
                    </>
                  )}

                  {errorMsg && (!isLocked || isCreate) && (
                    <div
                      role="alert"
                      className="rounded-[10px] border border-rose-500/45 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy || (!isCreate && isLocked)}
                    className="vrs-btn-primary w-full h-11 px-5 text-sm"
                  >
                    {isCreate ? <UserPlus className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                    {!isCreate && isLocked
                      ? `Try again in ${formatCooldownTime(cooldownRemainingMs)}`
                      : busy
                      ? isCreate
                        ? 'Creating Account...'
                        : 'Signing In...'
                      : isCreate
                      ? 'Create Account'
                      : 'Sign In'}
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
                  {isCreate ? 'Switch to Sign In' : 'Create Account'} {'→'}
                </button>
              </div>
            </div>

            {/* Sliding Glassy Trading Desk Welcome Panel */}
            <div
              className={`relative z-20 rounded-[12px] border border-white/12 bg-gradient-to-br from-[#0E131A] via-[#0B0F15] to-[#080A0E] text-white p-6 sm:p-8 flex flex-col justify-between overflow-hidden transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCreate ? 'lg:-translate-x-[calc(100%+0.75rem)]' : 'lg:translate-x-0'
              }`}
            >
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
