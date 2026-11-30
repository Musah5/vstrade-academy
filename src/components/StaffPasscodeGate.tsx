import React, { useEffect, useState } from 'react';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { ADMIN_EMAIL, auth, db, isAdminEmail } from '../firebase';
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

type GateAuthMode = 'staff' | 'admin';

const STAFF_LOGIN_BUCKET = 'staff_id_login';
const ADMIN_LOGIN_BUCKET = 'admin_master_login';

// Salted SHA-256 verification digest for the Owner/Admin gate (never stores plaintext in bundle)
const MASTER_ADMIN_SALT = 'vrs_taahoomaa_owner_2026_9f3c1a';
const MASTER_ADMIN_HASH =
  'cb2dac980f565b102b59212b015d460714f1ce3b7b8b2a2b1d72e1b38ae63c53';

export const StaffPasscodeGate: React.FC<StaffPasscodeGateProps> = ({
  onUnlockAdminOwner,
  onUnlockStaffAccount,
  onBackHome,
  onToast,
}) => {
  const [authMode, setAuthMode] = useState<GateAuthMode>('staff');

  // Staff Login state (Staff ID + Password)
  const [staffIdInput, setStaffIdInput] = useState('');
  const [staffPasswordInput, setStaffPasswordInput] = useState('');
  const [showStaffPass, setShowStaffPass] = useState(false);
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffErrMsg, setStaffErrMsg] = useState('');
  const [staffCooldownMs, setStaffCooldownMs] = useState(() =>
    readRateLimit(STAFF_LOGIN_BUCKET).remainingMs
  );

  // Admin Login state (Single Password input only — no Staff ID, no Google popup)
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminErrMsg, setAdminErrMsg] = useState('');
  const [adminCooldownMs, setAdminCooldownMs] = useState(() =>
    readRateLimit(ADMIN_LOGIN_BUCKET).remainingMs
  );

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

  useEffect(() => {
    if (adminCooldownMs <= 0) return;
    const id = window.setInterval(() => {
      const rl = readRateLimit(ADMIN_LOGIN_BUCKET);
      setAdminCooldownMs(rl.remainingMs);
      if (!rl.isLocked) {
        setAdminErrMsg('');
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [adminCooldownMs]);

  const switchMode = (next: GateAuthMode) => {
    setAuthMode(next);
    setStaffErrMsg('');
    setAdminErrMsg('');
    if (next === 'staff') {
      setStaffCooldownMs(readRateLimit(STAFF_LOGIN_BUCKET).remainingMs);
    } else {
      setAdminCooldownMs(readRateLimit(ADMIN_LOGIN_BUCKET).remainingMs);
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

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminErrMsg('');

    const currentRl = readRateLimit(ADMIN_LOGIN_BUCKET);
    if (currentRl.isLocked) {
      setAdminCooldownMs(currentRl.remainingMs);
      setAdminErrMsg(
        `Too many failed attempts. Please wait 5 minutes (${formatCooldownTime(currentRl.remainingMs)} remaining) before trying again.`
      );
      return;
    }

    if (!adminPasswordInput) {
      setAdminErrMsg('Enter the Admin Password to unlock.');
      return;
    }

    setAdminBusy(true);
    try {
      const candidateHash = await sha256Hex(`${MASTER_ADMIN_SALT}:${adminPasswordInput}`);
      if (candidateHash !== MASTER_ADMIN_HASH) {
        const nextRl = recordFailedAttempt(ADMIN_LOGIN_BUCKET);
        setAdminPasswordInput('');
        if (nextRl.isLocked) {
          setAdminCooldownMs(nextRl.remainingMs);
          setAdminErrMsg(
            `Wrong Admin Password — 2 failed attempts reached. Please wait 5 minutes (${formatCooldownTime(nextRl.remainingMs)} remaining) before trying again.`
          );
          onToast('Wrong password — 5-minute cooldown active.', 'err');
        } else {
          setAdminErrMsg(
            `Wrong Admin Password (${nextRl.attemptsLeft} attempt remaining before a 5-minute cooldown).`
          );
        }
        return;
      }

      // Opportunistically attach Firebase Auth for the Owner email without any Google popup
      // if Email/Password provider is enabled in Firebase Console for ADMIN_EMAIL.
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.emailVerified || !isAdminEmail(currentUser.email)) {
        try {
          await signInWithEmailAndPassword(auth, ADMIN_EMAIL, adminPasswordInput);
        } catch {
          // Non-blocking: Owner portal unlocks directly even if Email/Password provider isn't enabled yet
        }
      }

      clearRateLimit(ADMIN_LOGIN_BUCKET);
      setAdminCooldownMs(0);
      setAdminPasswordInput('');
      onToast(`Welcome, Owner (${ADMIN_EMAIL}). Admin portal unlocked.`);
      onUnlockAdminOwner();
    } finally {
      setAdminBusy(false);
    }
  };

  const isStaffLocked = staffCooldownMs > 0;
  const isAdminLocked = adminCooldownMs > 0;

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
              {authMode === 'staff' ? 'Staff Login' : 'Admin Login'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
              {authMode === 'staff'
                ? 'Sign in with your Owner-issued Staff ID & Password'
                : `Owner workspace access · ${ADMIN_EMAIL}`}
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

        {/* Unified Role Toggle: Staff Login | Admin Login */}
        <div
          role="tablist"
          aria-label="Taahoomaa38@. Login Role"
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
            <span className="truncate">Staff Login</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={authMode === 'admin'}
            onClick={() => switchMode('admin')}
            className={`h-9 px-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              authMode === 'admin'
                ? 'bg-[#D4AF37] text-[#090B0E] shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Admin Login</span>
          </button>
        </div>

        {/* TAB 1: STAFF LOGIN (Staff ID + Password) */}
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
                Password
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

        {/* TAB 2: ADMIN LOGIN (Single Password Field Only — No Staff ID, No Google Popup) */}
        {authMode === 'admin' && (
          <form onSubmit={(e) => void handleAdminSubmit(e)} className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Enter the master admin password to open the full Owner Management Portal for{' '}
              <strong className="text-[#11141B] dark:text-white">{ADMIN_EMAIL}</strong>.
            </p>

            {isAdminLocked && (
              <div
                role="status"
                className="rounded-xl border border-amber-500/45 bg-amber-500/12 px-3.5 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5"
              >
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div className="space-y-0.5">
                  <div className="font-bold">
                    5-Minute Cooldown Active · {formatCooldownTime(adminCooldownMs)}
                  </div>
                  <p className="leading-relaxed opacity-90">
                    2 wrong admin password attempts reached. Please wait until the timer finishes before trying again.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="vrs-admin-master-password"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
              >
                Admin Password
              </label>
              <div className="relative">
                <input
                  id="vrs-admin-master-password"
                  type={showAdminPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  disabled={isAdminLocked}
                  value={adminPasswordInput}
                  onChange={(e) => {
                    setAdminPasswordInput(e.target.value);
                    setAdminErrMsg('');
                  }}
                  placeholder="Enter admin password"
                  className="w-full h-11 pl-3.5 pr-11 rounded-xl border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-base sm:text-sm focus:outline-none focus:border-[#D4AF37] disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowAdminPass((v) => !v)}
                  aria-label={showAdminPass ? 'Hide admin password' : 'Show admin password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#11141B] dark:hover:text-white"
                >
                  {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {adminErrMsg && !isAdminLocked && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{adminErrMsg}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={adminBusy || isAdminLocked}
              className="vrs-btn-primary w-full h-11 px-5 text-sm disabled:opacity-60"
            >
              <ShieldCheck className="w-4 h-4" />
              {isAdminLocked
                ? `Try again in ${formatCooldownTime(adminCooldownMs)}`
                : adminBusy
                ? 'Verifying Password...'
                : 'Sign In as Admin'}
            </button>
          </form>
        )}

        {/* Footer Action */}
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
