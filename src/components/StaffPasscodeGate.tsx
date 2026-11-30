import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  RotateCcw,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { db, isAdminEmail } from '../firebase';
import type { StaffAccount } from '../types';
import { generateRandomSalt, normalizeStaffId, sha256Hex } from '../utils/format';
import {
  clearRateLimit,
  formatCooldownTime,
  readRateLimit,
  recordFailedAttempt,
} from '../utils/rateLimit';

interface StaffPasscodeGateProps {
  user: User | null;
  canAccessStaffPortal: boolean;
  isOwner: boolean;
  staffRole?: string;
  onUnlock: () => void;
  onUnlockStaffAccount: (account: StaffAccount) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onBackHome: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

interface StoredGateCredential {
  salt: string;
  hash: string;
}

type GateAuthMode = 'staff' | 'owner';

const STAFF_LOGIN_BUCKET = 'staff_id_login';

function getGateStorageKey(uid: string): string {
  const cleanUid = (uid || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `vrs_taahoomaa_gate_${cleanUid}`;
}

function getGateBucket(uid: string): string {
  return `staff_gate_${uid}`;
}

function readStoredCredential(uid: string): StoredGateCredential | null {
  try {
    const raw = localStorage.getItem(getGateStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredGateCredential>;
    if (
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string' &&
      parsed.hash.length >= 32
    ) {
      return { salt: parsed.salt, hash: parsed.hash };
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

export const StaffPasscodeGate: React.FC<StaffPasscodeGateProps> = ({
  user,
  canAccessStaffPortal,
  isOwner,
  staffRole,
  onUnlock,
  onUnlockStaffAccount,
  onSignIn,
  onSignOut,
  onBackHome,
  onToast,
}) => {
  const [authMode, setAuthMode] = useState<GateAuthMode>(() =>
    user?.emailVerified && canAccessStaffPortal ? 'owner' : 'staff'
  );

  // Owner / Google-invited passcode state
  const [storedCred, setStoredCred] = useState<StoredGateCredential | null>(null);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [resetEmailCheck, setResetEmailCheck] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [cooldownRemainingMs, setCooldownRemainingMs] = useState(0);

  // Staff ID & Password state
  const [staffIdInput, setStaffIdInput] = useState('');
  const [staffPasswordInput, setStaffPasswordInput] = useState('');
  const [showStaffPass, setShowStaffPass] = useState(false);
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffErrMsg, setStaffErrMsg] = useState('');
  const [staffCooldownMs, setStaffCooldownMs] = useState(() =>
    readRateLimit(STAFF_LOGIN_BUCKET).remainingMs
  );

  const gateBucket = user?.uid ? getGateBucket(user.uid) : '';

  useEffect(() => {
    if (user?.emailVerified && canAccessStaffPortal) {
      setAuthMode('owner');
    }
  }, [user?.emailVerified, canAccessStaffPortal]);

  useEffect(() => {
    setPasscode('');
    setConfirmPasscode('');
    setResetEmailCheck('');
    setResetMode(false);
    setErrMsg('');
    if (user?.uid && canAccessStaffPortal) {
      setStoredCred(readStoredCredential(user.uid));
      const rl = readRateLimit(getGateBucket(user.uid));
      setCooldownRemainingMs(rl.remainingMs);
      if (rl.isLocked) {
        setErrMsg(
          `Wrong passcode — too many failed attempts. Please come back in 5 minutes (${formatCooldownTime(rl.remainingMs)} remaining) before trying again.`
        );
      }
    } else {
      setStoredCred(null);
      setCooldownRemainingMs(0);
    }
  }, [user?.uid, canAccessStaffPortal]);

  useEffect(() => {
    if (!gateBucket || cooldownRemainingMs <= 0) return;
    const id = window.setInterval(() => {
      const rl = readRateLimit(gateBucket);
      setCooldownRemainingMs(rl.remainingMs);
      if (!rl.isLocked) {
        setErrMsg('');
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [gateBucket, cooldownRemainingMs]);

  useEffect(() => {
    if (staffCooldownMs <= 0) return;
    const id = window.setInterval(() => {
      const rl = readRateLimit(STAFF_LOGIN_BUCKET);
      setStaffCooldownMs(rl.remainingMs);
      if (!rl.isLocked) {
        setStaffErrMsg('');
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [staffCooldownMs]);

  const switchMode = (next: GateAuthMode) => {
    setAuthMode(next);
    setErrMsg('');
    setStaffErrMsg('');
    if (next === 'staff') {
      const rl = readRateLimit(STAFF_LOGIN_BUCKET);
      setStaffCooldownMs(rl.remainingMs);
    }
  };

  const handleStaffIdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffErrMsg('');

    const currentRl = readRateLimit(STAFF_LOGIN_BUCKET);
    if (currentRl.isLocked) {
      setStaffCooldownMs(currentRl.remainingMs);
      setStaffErrMsg(
        `Too many failed attempts. Please wait 5 minutes (${formatCooldownTime(currentRl.remainingMs)} remaining) before trying again.`
      );
      return;
    }

    const cleanId = normalizeStaffId(staffIdInput);
    if (!cleanId || cleanId.length < 3) {
      setStaffErrMsg('Enter a valid Staff ID (for example, VRS-STF-01).');
      return;
    }
    if (!staffPasswordInput) {
      setStaffErrMsg('Enter your Staff Password.');
      return;
    }

    setStaffBusy(true);
    try {
      const snap = await getDoc(doc(db, 'staffAccounts', cleanId));
      if (!snap.exists()) {
        const nextRl = recordFailedAttempt(STAFF_LOGIN_BUCKET);
        setStaffPasswordInput('');
        if (nextRl.isLocked) {
          setStaffCooldownMs(nextRl.remainingMs);
          setStaffErrMsg(
            `Invalid Staff ID or password — 2 failed attempts reached. Please wait 5 minutes (${formatCooldownTime(nextRl.remainingMs)} remaining) before trying again.`
          );
          onToast('2 failed staff logins — 5-minute cooldown active.', 'err');
        } else {
          setStaffErrMsg(
            `Invalid Staff ID or password (${nextRl.attemptsLeft} attempt remaining before a 5-minute cooldown).`
          );
        }
        return;
      }

      const acct = snap.data() as StaffAccount;
      const candidateHash = await sha256Hex(`${acct.passSalt}:${staffPasswordInput}`);

      if (candidateHash !== acct.passHash) {
        const nextRl = recordFailedAttempt(STAFF_LOGIN_BUCKET);
        setStaffPasswordInput('');
        if (nextRl.isLocked) {
          setStaffCooldownMs(nextRl.remainingMs);
          setStaffErrMsg(
            `Wrong Staff Password — 2 failed attempts reached. Please wait 5 minutes (${formatCooldownTime(nextRl.remainingMs)} remaining) before trying again.`
          );
          onToast('Wrong password — 5-minute cooldown active.', 'err');
        } else {
          setStaffErrMsg(
            `Invalid Staff ID or password (${nextRl.attemptsLeft} attempt remaining before a 5-minute cooldown).`
          );
        }
        return;
      }

      if (!acct.active) {
        setStaffPasswordInput('');
        setStaffErrMsg(
          'This Staff ID is currently deactivated. Contact the VRSTRADE Owner to reactivate your access.'
        );
        onToast('Sign-in blocked: Staff ID is deactivated.', 'err');
        return;
      }

      clearRateLimit(STAFF_LOGIN_BUCKET);
      setStaffCooldownMs(0);
      setStaffPasswordInput('');
      setStaffIdInput('');
      onToast(`Welcome, ${acct.name}. Workspace unlocked.`);
      onUnlockStaffAccount(acct);
    } catch {
      setStaffErrMsg('Unable to verify Staff ID right now. Check your connection and try again.');
    } finally {
      setStaffBusy(false);
    }
  };

  const handleOwnerPasscodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    setErrMsg('');

    const currentRl = readRateLimit(gateBucket);
    if (currentRl.isLocked) {
      setCooldownRemainingMs(currentRl.remainingMs);
      setErrMsg(
        `Wrong passcode — too many failed attempts. Please come back in 5 minutes (${formatCooldownTime(currentRl.remainingMs)} remaining) before trying again.`
      );
      return;
    }

    const isCreating = !storedCred || resetMode;
    if (isCreating) {
      if (resetMode) {
        const expected = (user.email || '').trim().toLowerCase();
        const entered = resetEmailCheck.trim().toLowerCase();
        if (entered !== expected || (isOwner && !isAdminEmail(entered))) {
          const nextRl = recordFailedAttempt(gateBucket);
          if (nextRl.isLocked) {
            setCooldownRemainingMs(nextRl.remainingMs);
            setErrMsg(
              `Verification failed twice. Please come back in 5 minutes (${formatCooldownTime(nextRl.remainingMs)} remaining) before trying again.`
            );
          } else {
            setErrMsg(
              'Type your verified account email accurately to reset the workspace passcode (1 attempt remaining before a 5-minute cooldown).'
            );
          }
          return;
        }
      }
      if (passcode.trim().length < 6) {
        setErrMsg('Use at least 6 characters for your Taahoomaa38@. passcode.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setErrMsg('Passcodes do not match. Re-enter both fields.');
        return;
      }

      setBusy(true);
      try {
        const salt = generateRandomSalt(12);
        const hash = await sha256Hex(`${salt}:${passcode}`);
        const nextCred: StoredGateCredential = { salt, hash };
        try {
          localStorage.setItem(getGateStorageKey(user.uid), JSON.stringify(nextCred));
        } catch {
          // Continue even if storage is restricted
        }
        clearRateLimit(gateBucket);
        setCooldownRemainingMs(0);
        setStoredCred(nextCred);
        setPasscode('');
        setConfirmPasscode('');
        setResetEmailCheck('');
        setResetMode(false);
        onToast('Taahoomaa38@. workspace unlocked.');
        onUnlock();
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!passcode.trim()) {
      setErrMsg('Enter your Taahoomaa38@. passcode to unlock.');
      return;
    }

    setBusy(true);
    try {
      const checkHash = await sha256Hex(`${storedCred.salt}:${passcode}`);
      if (checkHash === storedCred.hash) {
        clearRateLimit(gateBucket);
        setCooldownRemainingMs(0);
        setPasscode('');
        onToast('Taahoomaa38@. workspace unlocked.');
        onUnlock();
      } else {
        const nextRl = recordFailedAttempt(gateBucket);
        setPasscode('');
        if (nextRl.isLocked) {
          setCooldownRemainingMs(nextRl.remainingMs);
          setErrMsg(
            `Wrong passcode — 2 failed attempts reached. Please come back in 5 minutes (${formatCooldownTime(nextRl.remainingMs)} remaining) before trying again.`
          );
          onToast('Wrong passcode — 5-minute cooldown active.', 'err');
        } else {
          setErrMsg(
            `Wrong passcode. Please double-check and try again (${nextRl.attemptsLeft} attempt remaining before a 5-minute cooldown).`
          );
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const isStaffLocked = staffCooldownMs > 0;
  const isOwnerLocked = cooldownRemainingMs > 0;
  const isCreating = !storedCred || resetMode;
  const isVerifiedOwner = Boolean(user?.emailVerified && isAdminEmail(user.email));
  const isOwnerAuthorized = Boolean(isOwner && isVerifiedOwner);
  const hasGoogleStaffAccess = Boolean(
    user?.emailVerified && (isVerifiedOwner || (canAccessStaffPortal && !isOwner))
  );

  return (
    <section className="py-10 sm:py-16 px-4">
      <div className="max-w-md mx-auto vrs-surface rounded-2xl p-6 sm:p-8 space-y-5 shadow-xl border-[#D4AF37]/35">
        {/* Header Badge */}
        <div className="flex items-start justify-between gap-3 border-b border-black/10 dark:border-white/10 pb-4">
          <div className="space-y-1 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7412] dark:text-[#D4AF37]">
              <KeyRound className="w-3.5 h-3.5" />
              Taahoomaa38@.
            </span>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#11141B] dark:text-white">
              {authMode === 'staff'
                ? 'Staff Portal Sign-In'
                : !hasGoogleStaffAccess
                ? user
                  ? 'Owner Authorization Required'
                  : 'Owner & Management Sign-In'
                : resetMode
                ? 'Reset Workspace Passcode'
                : isCreating
                ? 'Set Workspace Passcode'
                : 'Passcode Verification'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
              {authMode === 'staff'
                ? 'Sign in with your Owner-issued Staff ID & Password'
                : hasGoogleStaffAccess
                ? `${isOwnerAuthorized ? 'Verified Owner' : staffRole || 'Verified Staff'} · ${user?.email}`
                : 'Authorized VRSTRADE Owner Google verification'}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center shrink-0">
            {authMode === 'staff' ? (
              <BadgeCheck className="w-4 h-4 text-[#9A7412] dark:text-[#D4AF37]" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#9A7412] dark:text-[#D4AF37]" />
            )}
          </div>
        </div>

        {/* Clean Side-by-Side Sign-In Tabs */}
        <div
          role="tablist"
          aria-label="Taahoomaa38@. Sign-In Method"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'staff'}
            onClick={() => switchMode('staff')}
            className={`h-9 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              authMode === 'staff'
                ? 'bg-[#D4AF37] text-[#090B0E] shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Staff ID &amp; Password</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'owner'}
            onClick={() => switchMode('owner')}
            className={`h-9 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              authMode === 'owner'
                ? 'bg-[#D4AF37] text-[#090B0E] shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Owner Google Sign-In</span>
          </button>
        </div>

        {/* TAB 1: STAFF ID & PASSWORD SIGN-IN */}
        {authMode === 'staff' && (
          <form onSubmit={(e) => void handleStaffIdSubmit(e)} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Enter your active <strong className="text-[#11141B] dark:text-white">Staff ID</strong> and password created by the Owner to view and update your assigned tasks.
            </p>

            {isStaffLocked && (
              <div
                role="status"
                className="rounded-xl border border-amber-500/45 bg-amber-500/12 px-3.5 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
              >
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div className="space-y-0.5">
                  <div className="font-bold">
                    5-Minute Cooldown Active · {formatCooldownTime(staffCooldownMs)}
                  </div>
                  <p className="leading-relaxed opacity-90">
                    2 wrong Staff ID/password attempts reached. Please wait until the timer finishes before trying again.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="vrs-staff-login-id"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
              >
                Staff ID
              </label>
              <input
                id="vrs-staff-login-id"
                type="text"
                autoComplete="username"
                disabled={isStaffLocked}
                value={staffIdInput}
                onChange={(e) => {
                  setStaffIdInput(e.target.value.toUpperCase());
                  setStaffErrMsg('');
                }}
                placeholder="e.g. VRS-STF-01"
                className="w-full h-11 px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num uppercase text-base sm:text-sm focus:outline-none focus:border-[#D4AF37] disabled:opacity-60"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="vrs-staff-login-password"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
              >
                Staff Password
              </label>
              <div className="relative">
                <input
                  id="vrs-staff-login-password"
                  type={showStaffPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={isStaffLocked}
                  value={staffPasswordInput}
                  onChange={(e) => {
                    setStaffPasswordInput(e.target.value);
                    setStaffErrMsg('');
                  }}
                  placeholder="Enter staff password"
                  className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-base sm:text-sm focus:outline-none focus:border-[#D4AF37] disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowStaffPass((v) => !v)}
                  aria-label={showStaffPass ? 'Hide staff password' : 'Show staff password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#11141B] dark:hover:text-white"
                >
                  {showStaffPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {staffErrMsg && !isStaffLocked && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{staffErrMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={staffBusy || isStaffLocked}
              className="vrs-btn-primary w-full h-11 px-5 text-sm disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              {isStaffLocked
                ? `Try again in ${formatCooldownTime(staffCooldownMs)}`
                : staffBusy
                ? 'Verifying Staff ID...'
                : 'Sign In to Staff Workspace'}
            </button>
          </form>
        )}

        {/* TAB 2: OWNER GOOGLE SIGN-IN + PASSCODE VERIFICATION */}
        {authMode === 'owner' && !hasGoogleStaffAccess && (
          <div className="space-y-4">
            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1]/60 dark:bg-[#090B0E]/60 p-4 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center mx-auto">
                {user ? (
                  <Lock className="w-5 h-5 text-rose-500" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-[#9A7412] dark:text-[#D4AF37]" />
                )}
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {user
                  ? `Signed in as ${user.email}. Only the verified VRSTRADE Owner or invited staff Google accounts can proceed here. Staff with a Staff ID should use the Staff ID & Password tab.`
                  : 'Sign in with your authorized VRSTRADE Owner or invited staff Google account before unlocking full management operations.'}
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="vrs-btn-primary w-full h-11 px-5 text-sm"
              >
                <LogIn className="w-4 h-4" />
                {user ? 'Switch Verified Google Account' : 'Sign In with Google'}
              </button>
            </div>
          </div>
        )}

        {authMode === 'owner' && hasGoogleStaffAccess && (
          <form onSubmit={(e) => void handleOwnerPasscodeSubmit(e)} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {resetMode
                ? 'Confirm your verified account email and choose a new passcode before reopening Taahoomaa38@.'
                : isCreating
                ? 'Create a passcode to protect Taahoomaa38@. on this device so the custom route is not the only barrier.'
                : 'Enter your Taahoomaa38@. workspace passcode to unlock operations.'}
            </p>

            {isOwnerLocked && (
              <div
                role="status"
                className="rounded-xl border border-amber-500/45 bg-amber-500/12 px-3.5 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
              >
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div className="space-y-0.5">
                  <div className="font-bold">
                    5-Minute Cooldown Active · {formatCooldownTime(cooldownRemainingMs)}
                  </div>
                  <p className="leading-relaxed opacity-90">
                    Too many wrong passcode attempts. Please wait until the timer finishes before trying again.
                  </p>
                </div>
              </div>
            )}

            {resetMode && (
              <div className="space-y-1.5">
                <label
                  htmlFor="vrs-gate-email"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                >
                  Confirm Account Email
                </label>
                <input
                  id="vrs-gate-email"
                  type="email"
                  autoComplete="email"
                  disabled={isOwnerLocked}
                  value={resetEmailCheck}
                  onChange={(e) => setResetEmailCheck(e.target.value)}
                  placeholder={user?.email || 'Enter your verified email'}
                  className="w-full h-11 px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-base sm:text-sm focus:outline-none focus:border-[#D4AF37] disabled:opacity-60"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="vrs-gate-passcode"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
              >
                {isCreating ? 'New Passcode (Min 6 chars)' : 'Workspace Passcode'}
              </label>
              <div className="relative">
                <input
                  id="vrs-gate-passcode"
                  type={showPass ? 'text' : 'password'}
                  autoComplete={isCreating ? 'new-password' : 'current-password'}
                  disabled={isOwnerLocked}
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value);
                    setErrMsg('');
                  }}
                  placeholder="Enter passcode"
                  className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-base sm:text-sm focus:outline-none focus:border-[#D4AF37] disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#11141B] dark:hover:text-white"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {isCreating && (
              <div className="space-y-1.5">
                <label
                  htmlFor="vrs-gate-passcode-confirm"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
                >
                  Confirm Passcode
                </label>
                <input
                  id="vrs-gate-passcode-confirm"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  disabled={isOwnerLocked}
                  value={confirmPasscode}
                  onChange={(e) => {
                    setConfirmPasscode(e.target.value);
                    setErrMsg('');
                  }}
                  placeholder="Re-enter passcode"
                  className="w-full h-11 px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-base sm:text-sm focus:outline-none focus:border-[#D4AF37] disabled:opacity-60"
                />
              </div>
            )}

            {errMsg && !isOwnerLocked && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={busy || isOwnerLocked}
              className="vrs-btn-primary w-full h-11 px-5 text-sm disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              {isOwnerLocked
                ? `Try again in ${formatCooldownTime(cooldownRemainingMs)}`
                : busy
                ? 'Verifying...'
                : isCreating
                ? 'Save Passcode & Unlock Taahoomaa38@.'
                : 'Unlock Taahoomaa38@.'}
            </button>
          </form>
        )}

        {/* Footer Actions */}
        <div className="pt-3 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Site
          </button>

          <div className="flex items-center gap-3">
            {authMode === 'owner' && hasGoogleStaffAccess && storedCred && !resetMode && !isOwnerLocked && (
              <button
                type="button"
                onClick={() => {
                  setResetMode(true);
                  setErrMsg('');
                  setPasscode('');
                  setConfirmPasscode('');
                }}
                className="inline-flex items-center gap-1 font-semibold text-[#9A7412] dark:text-[#E8B93F] hover:underline"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Passcode
              </button>
            )}
            {authMode === 'owner' && resetMode && (
              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setErrMsg('');
                }}
                className="font-semibold text-slate-500 hover:underline"
              >
                Cancel Reset
              </button>
            )}
            {user && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400 hover:underline"
              >
                <LogOut className="w-3 h-3" />
                Sign Out
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
