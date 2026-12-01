import React, { useEffect, useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  ShieldCheck,
} from 'lucide-react';
import { db } from '../firebase';
import type { StaffAccount } from '../types';
import { normalizeStaffId, sha256Hex } from '../utils/format';
import {
  clearRateLimit,
  formatCooldownTime,
  readRateLimit,
  recordFailedAttempt,
} from '../utils/rateLimit';

interface StaffPasscodeGateProps {
  onUnlockAdminOwner: () => void;
  onUnlockStaffAccount: (account: StaffAccount) => void;
  onBackHome: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

const TERMINAL_LOGIN_BUCKET = 'vrs_terminal_login';

// Salted SHA-256 verification digest for the Owner terminal check (never stores plaintext in bundle)
const MASTER_ADMIN_SALT = 'vrs_taahoomaa_owner_2026_9f3c1a';
const MASTER_ADMIN_HASH =
  'cb2dac980f565b102b59212b015d460714f1ce3b7b8b2a2b1d72e1b38ae63c53';

export const StaffPasscodeGate: React.FC<StaffPasscodeGateProps> = ({
  onUnlockAdminOwner,
  onUnlockStaffAccount,
  onBackHome,
  onToast,
}) => {
  const [staffIdInput, setStaffIdInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState('');
  const [cooldownMs, setCooldownMs] = useState(() =>
    readRateLimit(TERMINAL_LOGIN_BUCKET).remainingMs
  );

  useEffect(() => {
    if (cooldownMs <= 0) return;
    const id = window.setInterval(() => {
      const rl = readRateLimit(TERMINAL_LOGIN_BUCKET);
      setCooldownMs(rl.remainingMs);
      if (!rl.isLocked) {
        setErrMsg('');
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownMs]);

  const handleFailedAttempt = (toastMsg = 'Invalid credentials.') => {
    const nextRl = recordFailedAttempt(TERMINAL_LOGIN_BUCKET);
    setPasswordInput('');
    if (nextRl.isLocked) {
      setCooldownMs(nextRl.remainingMs);
      setErrMsg(
        `Too many failed attempts. Please wait 5 minutes (${formatCooldownTime(nextRl.remainingMs)} remaining) before trying again.`
      );
      onToast('2 failed sign-ins — 5-minute cooldown active.', 'err');
    } else {
      setErrMsg(
        `Invalid Staff ID or password (${nextRl.attemptsLeft} attempt remaining before a 5-minute cooldown).`
      );
      onToast(toastMsg, 'err');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrMsg('');

    const currentRl = readRateLimit(TERMINAL_LOGIN_BUCKET);
    if (currentRl.isLocked) {
      setCooldownMs(currentRl.remainingMs);
      setErrMsg(
        `Too many failed attempts. Please wait 5 minutes (${formatCooldownTime(currentRl.remainingMs)} remaining) before trying again.`
      );
      return;
    }

    if (!passwordInput) {
      setErrMsg('Enter your password to sign in.');
      return;
    }

    const rawStaffId = staffIdInput.trim();
    setBusy(true);
    try {
      // Owner login path when Staff ID is left blank (visually identical form, zero admin hint)
      if (!rawStaffId) {
        const candidateHash = await sha256Hex(`${MASTER_ADMIN_SALT}:${passwordInput}`);
        if (candidateHash !== MASTER_ADMIN_HASH) {
          handleFailedAttempt('Invalid Staff ID or password.');
          return;
        }
        clearRateLimit(TERMINAL_LOGIN_BUCKET);
        setCooldownMs(0);
        setPasswordInput('');
        setStaffIdInput('');
        onToast('Operations terminal unlocked.');
        onUnlockAdminOwner();
        return;
      }

      // Staff ID + Password validation path
      const cleanId = normalizeStaffId(rawStaffId);
      if (!cleanId || cleanId.length < 3) {
        handleFailedAttempt('Invalid Staff ID or password.');
        return;
      }

      const snap = await getDoc(doc(db, 'staffAccounts', cleanId));
      if (!snap.exists()) {
        handleFailedAttempt('Invalid Staff ID or password.');
        return;
      }

      const acct = snap.data() as StaffAccount;
      const candidateHash = await sha256Hex(`${acct.passSalt}:${passwordInput}`);
      if (candidateHash !== acct.passHash) {
        handleFailedAttempt('Invalid Staff ID or password.');
        return;
      }

      if (!acct.active) {
        setPasswordInput('');
        setErrMsg(
          'This Staff ID is currently deactivated. Contact management to reactivate access.'
        );
        onToast('Sign-in blocked: Staff ID is deactivated.', 'err');
        return;
      }

      clearRateLimit(TERMINAL_LOGIN_BUCKET);
      setCooldownMs(0);
      setPasswordInput('');
      setStaffIdInput('');
      onToast(`Welcome, ${acct.name}. Workspace unlocked.`);
      onUnlockStaffAccount(acct);
    } catch {
      setErrMsg('Unable to verify credentials right now. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const isLocked = cooldownMs > 0;

  return (
    <section className="py-10 sm:py-16 px-4">
      <div className="max-w-md mx-auto vrs-surface rounded-2xl p-6 sm:p-8 space-y-5 shadow-xl border-[#D4AF37]/35">
        <div className="flex items-start justify-between gap-3 border-b border-black/10 dark:border-white/10 pb-4">
          <div className="space-y-1 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7412] dark:text-[#D4AF37]">
              <KeyRound className="w-3.5 h-3.5" />
              VRS Terminal
            </span>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#11141B] dark:text-white">
              Operations Portal Sign In
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
              Enter your assigned credentials to access your desk
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/35 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#9A7412] dark:text-[#D4AF37]" />
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {isLocked && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/45 bg-amber-500/12 px-3.5 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
            >
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <div className="space-y-0.5">
                <div className="font-bold">
                  5-Minute Cooldown Active · {formatCooldownTime(cooldownMs)}
                </div>
                <p className="leading-relaxed opacity-90">
                  2 failed sign-in attempts reached. Please wait until the timer finishes before trying again.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="vrs-terminal-staff-id"
              className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Staff ID
            </label>
            <input
              id="vrs-terminal-staff-id"
              type="text"
              autoComplete="username"
              disabled={isLocked}
              value={staffIdInput}
              onChange={(e) => {
                setStaffIdInput(e.target.value.toUpperCase());
                setErrMsg('');
              }}
              placeholder="e.g. VRS-STF-01"
              className="w-full h-11 px-3.5 rounded-xl border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num uppercase text-base sm:text-sm focus:outline-none focus:border-[#D4AF37] disabled:opacity-60"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="vrs-terminal-password"
              className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="vrs-terminal-password"
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                disabled={isLocked}
                value={passwordInput}
                onChange={(e) => {
                  setPasswordInput(e.target.value);
                  setErrMsg('');
                }}
                placeholder="Enter password"
                className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-base sm:text-sm focus:outline-none focus:border-[#D4AF37] disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#11141B] dark:hover:text-white"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {errMsg && !isLocked && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={busy || isLocked}
            className="vrs-btn-primary w-full h-11 px-5 text-sm disabled:opacity-60"
          >
            <LogIn className="w-4 h-4" />
            {isLocked
              ? `Try again in ${formatCooldownTime(cooldownMs)}`
              : busy
              ? 'Verifying Credentials...'
              : 'Sign In to Workspace'}
          </button>
        </form>

        <div className="pt-3 border-t border-black/10 dark:border-white/10 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Site
          </button>
        </div>
      </div>
    </section>
  );
};
