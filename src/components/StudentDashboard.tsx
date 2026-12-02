import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowLeftRight,
  Award,
  BookOpen,
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GraduationCap,
  History,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AppRoute,
  AppUser,
  Enrollment,
  ManagedPortfolio,
  ManagedRequest,
  SiteConfig,
  StudentRecord,
  SupportTicket,
  UsdtOrder,
  UserProfile,
} from '../types';
import { clearStoredAvatar, getInitials, saveStoredAvatar, useUserAvatar } from '../utils/avatar';
import { drawCertificateCanvas, exportCertificatePng } from '../utils/certificate';
import { copyTextWithFallback } from '../utils/clipboard';
import {
  buildWhatsAppLink,
  convFromUSD,
  fmtDate,
  fmtGHS,
  fmtNGN,
  fmtUSD,
  makeAccessCode,
  safeReceiptUrl,
  sha256Hex,
  tsToMs,
} from '../utils/format';
import { compressImageToDataUrl } from '../utils/image';
import {
  clearRateLimit,
  formatCooldownTime,
  readRateLimit,
  recordFailedAttempt,
} from '../utils/rateLimit';
import { AnimatedActionButton } from './AnimatedActionButton';
import { PortfolioEquityChart } from './PortfolioEquityChart';
import { ReceiptUploader } from './ReceiptUploader';

interface StudentDashboardProps {
  cfg: SiteConfig;
  user: AppUser | null;
  profile: UserProfile | null;
  enrollments: Enrollment[];
  students: StudentRecord[];
  usdtOrders: UsdtOrder[];
  myPortfolio?: ManagedPortfolio | null;
  myManagedReq?: ManagedRequest | null;
  tickets?: SupportTicket[];
  initialTab?: 'overview' | 'certificates' | 'transactions';
  isModal?: boolean;
  onCloseModal?: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onNavigate: (route: AppRoute, sectionId?: string) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

type DashboardTab = 'overview' | 'certificates' | 'transactions';
type TxFilterType = 'all' | 'usdt' | 'enrollment';
type TxFilterStatus = 'all' | 'pending' | 'processing' | 'done' | 'declined';

const CORE_MODULES = [
  {
    id: 'mod-1',
    code: 'M1',
    title: 'Market Structure & Session Mapping',
    summary: 'Higher-timeframe bias, Asia/London highs & lows, and clean directional structure.',
  },
  {
    id: 'mod-2',
    code: 'M2',
    title: 'Candlestick Liquidity & Entry Models',
    summary: 'Liquidity sweeps, order-block confirmation, and multi-timeframe shift entries.',
  },
  {
    id: 'mod-3',
    code: 'M3',
    title: 'Risk & 1% Position Sizing Discipline',
    summary: 'Fixed fractional risk calculation, stop-loss placement, and daily drawdown limits.',
  },
  {
    id: 'mod-4',
    code: 'M4',
    title: 'Rule-Based Trade Plan Execution',
    summary: 'Pre-session checklist, 1:2 / 1:3 R:R targeting, and zero impulsive adjustments.',
  },
  {
    id: 'mod-5',
    code: 'M5',
    title: 'Journaling, Review & Certification',
    summary: 'Logging setup metrics, weekly mentor feedback, and final graduation sign-off.',
  },
];

interface UnifiedTxItem {
  key: string;
  kind: 'usdt' | 'enrollment';
  id: string;
  title: string;
  subtitle: string;
  amountPrimary: string;
  amountSecondary: string;
  refNumber: string;
  secondaryRef?: string;
  channelLabel: string;
  statusRaw: string;
  statusLabel: string;
  statusBucket: 'pending' | 'processing' | 'done' | 'declined';
  timestampMs: number;
  dateFormatted: string;
  receipt?: string;
  receiptThumb?: string;
  extraNote?: string;
}

export const StudentDashboard: React.FC<StudentDashboardProps> = ({
  cfg,
  user,
  profile,
  enrollments,
  students,
  usdtOrders,
  myPortfolio = null,
  myManagedReq = null,
  tickets = [],
  initialTab = 'overview',
  isModal = false,
  onCloseModal,
  onSignIn,
  onSignOut,
  onNavigate,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab);
  const [copiedId, setCopiedId] = useState('');

  // Profile picture persisted locally per authenticated account
  const avatarUrl = useUserAvatar(user?.uid);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);

  // Backfilled access codes for prior approved students that lacked plaintext accessCode
  const [localAccessCodes, setLocalAccessCodes] = useState<Record<string, string>>({});
  const backfilledStudentIdsRef = useRef<Set<string>>(new Set());

  // Certificate Access Code verification check state
  const [verifyCodeInput, setVerifyCodeInput] = useState('');
  const [verifyStatus, setVerifyStatus] = useState<{
    ok: boolean;
    message: string;
    studentId?: string;
  } | null>(null);
  const [verifyCooldownMs, setVerifyCooldownMs] = useState(0);
  const verifyBucket = user?.uid ? `cert_verify_${user.uid}` : '';

  // Module progress persisted per authenticated student + record
  const primaryRecordKey = students[0]?.id || enrollments[0]?.id || 'default';
  const progressStorageKey = user ? `vrs-student-progress-${user.uid}-${primaryRecordKey}` : '';
  const [completedModules, setCompletedModules] = useState<string[]>([]);

  // Inline missing receipt uploader state for pending/unverified enrollments
  const [uploadEnrId, setUploadEnrId] = useState<string | null>(null);
  const [upTxn, setUpTxn] = useState('');
  const [upReceipt, setUpReceipt] = useState('');
  const [upThumb, setUpThumb] = useState('');
  const [upSaving, setUpSaving] = useState(false);

  // Certificate preview & download modal state
  const [previewStudent, setPreviewStudent] = useState<StudentRecord | null>(null);
  const [lockedNameInput, setLockedNameInput] = useState('');
  const [certBusy, setCertBusy] = useState(false);
  const certCanvasRef = useRef<HTMLCanvasElement>(null);

  // Receipt lightbox modal in Transaction History
  const [receiptModalSrc, setReceiptModalSrc] = useState<string | null>(null);

  // Transaction History filters
  const [txType, setTxType] = useState<TxFilterType>('all');
  const [txStatus, setTxStatus] = useState<TxFilterStatus>('all');
  const [txSearch, setTxSearch] = useState('');

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!verifyBucket) {
      setVerifyCooldownMs(0);
      return;
    }
    const rl = readRateLimit(verifyBucket);
    setVerifyCooldownMs(rl.remainingMs);
    if (!rl.isLocked) return;
    setVerifyStatus({
      ok: false,
      message: `Too many wrong access code attempts. Please come back in 5 minutes (${formatCooldownTime(rl.remainingMs)} remaining) before trying again.`,
    });
    const id = window.setInterval(() => {
      const next = readRateLimit(verifyBucket);
      setVerifyCooldownMs(next.remainingMs);
      if (!next.isLocked) {
        setVerifyStatus(null);
        window.clearInterval(id);
      } else {
        setVerifyStatus({
          ok: false,
          message: `Too many wrong access code attempts. Please come back in 5 minutes (${formatCooldownTime(next.remainingMs)} remaining) before trying again.`,
        });
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [verifyBucket, verifyCooldownMs > 0]);

  // One-time accessCode backfill for prior paid/approved students missing plaintext accessCode
  useEffect(() => {
    if (!user || students.length === 0) return;
    students.forEach((st) => {
      if (st.accessCode || backfilledStudentIdsRef.current.has(st.id)) return;
      backfilledStudentIdsRef.current.add(st.id);
      const nextCode = makeAccessCode(8);
      setLocalAccessCodes((prev) => ({ ...prev, [st.id]: nextCode }));
      void (async () => {
        try {
          const codeHash = await sha256Hex(nextCode);
          await updateDoc(doc(db, 'students', st.id), {
            accessCode: nextCode,
            codeHash,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Keep locally cached code visible if offline or awaiting sync
        }
      })();
    });
  }, [user, students]);

  // Load saved curriculum module progress
  useEffect(() => {
    if (!progressStorageKey) {
      setCompletedModules([]);
      return;
    }
    try {
      const raw = localStorage.getItem(progressStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          setCompletedModules(parsed.filter((x): x is string => typeof x === 'string'));
          return;
        }
      }
    } catch {
      // Ignore storage read errors
    }
    setCompletedModules([]);
  }, [progressStorageKey]);

  // Render Certificate Canvas whenever previewStudent or lockedNameInput updates
  useEffect(() => {
    if (!previewStudent || !certCanvasRef.current) return;
    const recipient =
      previewStudent.printsUsed > 0
        ? previewStudent.certLockedName || previewStudent.name
        : lockedNameInput.trim() || previewStudent.name;
    void drawCertificateCanvas(
      certCanvasRef.current,
      {
        recipientName: recipient,
        programName: previewStudent.certProgram || previewStudent.program,
        certNumber: previewStudent.certNumber || `CERT-${previewStudent.id}`,
        certDate: previewStudent.certDate || 'Issued',
        studentId: previewStudent.id,
        themeOverride: (previewStudent.certTheme as SiteConfig['cert']['theme']) || cfg.cert.theme,
      },
      cfg.cert
    );
  }, [previewStudent, lockedNameInput, cfg.cert]);

  const handleCopy = async (val: string, key: string, label = 'Reference') => {
    const ok = await copyTextWithFallback(val);
    if (ok) {
      setCopiedId(key);
      onToast(`${label} copied ✓`);
      window.setTimeout(() => setCopiedId(''), 1800);
    } else {
      onToast('Unable to copy automatically — please copy manually.', 'err');
    }
  };

  const handleAvatarFileChange = async (file: File) => {
    if (!user) return;
    setAvatarBusy(true);
    try {
      const compressed = await compressImageToDataUrl(file, 320, 90_000);
      const saved = saveStoredAvatar(user.uid, compressed);
      if (saved) {
        onToast('Profile picture updated in portal.');
      } else {
        onToast('Could not save profile picture in browser storage.', 'err');
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to process image.', 'err');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleResetAvatar = () => {
    if (!user) return;
    clearStoredAvatar(user.uid);
    onToast('Profile picture reset to initials.');
  };

  const handleVerifyAccessCode = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (verifyBucket) {
      const currentRl = readRateLimit(verifyBucket);
      if (currentRl.isLocked) {
        setVerifyCooldownMs(currentRl.remainingMs);
        setVerifyStatus({
          ok: false,
          message: `Too many wrong access code attempts. Please come back in 5 minutes (${formatCooldownTime(currentRl.remainingMs)} remaining) before trying again.`,
        });
        return;
      }
    }
    const cleaned = verifyCodeInput.trim().toUpperCase();
    if (!cleaned) {
      setVerifyStatus({
        ok: false,
        message: 'Enter your 8-character Certificate Access Code first.',
      });
      return;
    }
    if (students.length === 0) {
      setVerifyStatus({
        ok: false,
        message: 'No approved Student ID found yet. Enroll and verify tuition first.',
      });
      return;
    }
    const inputHash = await sha256Hex(cleaned);
    const matched = students.find((st) => {
      const storedCode = (st.accessCode || localAccessCodes[st.id] || '').trim().toUpperCase();
      return (storedCode && storedCode === cleaned) || (st.codeHash && st.codeHash === inputHash);
    });
    if (!matched) {
      if (verifyBucket) {
        const nextRl = recordFailedAttempt(verifyBucket);
        if (nextRl.isLocked) {
          setVerifyCooldownMs(nextRl.remainingMs);
          setVerifyStatus({
            ok: false,
            message: `Wrong access code — 2 failed attempts reached. Please come back in 5 minutes (${formatCooldownTime(nextRl.remainingMs)} remaining) before trying again.`,
          });
          return;
        }
        setVerifyStatus({
          ok: false,
          message: `Access code does not match your active Student ID record (1 attempt remaining before a 5-minute cooldown).`,
        });
        return;
      }
      setVerifyStatus({
        ok: false,
        message: 'Access code does not match your active Student ID record. Copy it from your Portal Credentials card.',
      });
      return;
    }
    if (verifyBucket) {
      clearRateLimit(verifyBucket);
      setVerifyCooldownMs(0);
    }
    setVerifyStatus({
      ok: true,
      studentId: matched.id,
      message: matched.certIssued
        ? `Verified! Credential ${matched.id} is active and unlocked for ${matched.certLockedName || matched.name} (${matched.certNumber || `CERT-${matched.id}`}).`
        : `Access Code verified for ${matched.id}. Your certificate will unlock for PNG download here as soon as your mentor signs off graduation.`,
    });
    if (matched.certIssued) {
      setPreviewStudent(matched);
      setLockedNameInput(matched.certLockedName || matched.name);
    }
  };

  const toggleModule = (modId: string, isGraduated: boolean) => {
    if (isGraduated || !progressStorageKey) return;
    setCompletedModules((prev) => {
      const next = prev.includes(modId)
        ? prev.filter((id) => id !== modId)
        : [...prev, modId];
      try {
        localStorage.setItem(progressStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const handleAttachEnrollmentProof = async (enr: Enrollment) => {
    if (!user || enr.status === 'approved') return;
    if (!upReceipt && !upTxn.trim()) {
      onToast('Attach a receipt screenshot/PDF or paste a transaction reference.', 'err');
      return;
    }
    setUpSaving(true);
    try {
      await updateDoc(doc(db, 'enrollments', enr.id), {
        ...(upTxn.trim() ? { txn: upTxn.trim() } : enr.txn ? { txn: enr.txn } : {}),
        ...(upReceipt ? { receipt: upReceipt } : enr.receipt ? { receipt: enr.receipt } : {}),
        ...(upThumb ? { receiptThumb: upThumb } : enr.receiptThumb ? { receiptThumb: enr.receiptThumb } : {}),
        status: 'pending',
        updatedAt: serverTimestamp(),
      });
      onToast(`Payment proof submitted for ${enr.id} — pending verification.`);
      setUploadEnrId(null);
      setUpTxn('');
      setUpReceipt('');
      setUpThumb('');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `enrollments/${enr.id}`);
    } finally {
      setUpSaving(false);
    }
  };

  const handleDownloadCertificate = async (): Promise<boolean> => {
    if (!previewStudent || !certCanvasRef.current) return false;
    if (!previewStudent.certIssued) {
      onToast('Certificate has not been issued yet.', 'err');
      return false;
    }
    if (previewStudent.printsUsed >= 3) {
      onToast('Download limit (3 / 3) reached. Contact Support for re-issuance.', 'err');
      return false;
    }
    const finalName = (
      previewStudent.printsUsed > 0
        ? previewStudent.certLockedName || previewStudent.name
        : lockedNameInput.trim() || previewStudent.name
    ).slice(0, 60);

    setCertBusy(true);
    try {
      await drawCertificateCanvas(
        certCanvasRef.current,
        {
          recipientName: finalName,
          programName: previewStudent.certProgram || previewStudent.program,
          certNumber: previewStudent.certNumber || `CERT-${previewStudent.id}`,
          certDate: previewStudent.certDate || 'Issued',
          studentId: previewStudent.id,
          themeOverride: (previewStudent.certTheme as SiteConfig['cert']['theme']) || cfg.cert.theme,
        },
        cfg.cert
      );
      await updateDoc(doc(db, 'students', previewStudent.id), {
        printsUsed: previewStudent.printsUsed + 1,
        certLockedName: finalName,
        updatedAt: serverTimestamp(),
      });
      exportCertificatePng(certCanvasRef.current, previewStudent.id);
      setPreviewStudent((prev) =>
        prev
          ? {
              ...prev,
              printsUsed: prev.printsUsed + 1,
              certLockedName: finalName,
            }
          : null
      );
      onToast(`Certificate downloaded (${previewStudent.printsUsed + 1} / 3 used).`);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${previewStudent.id}`);
      return false;
    } finally {
      setCertBusy(false);
    }
  };

  // Unified Transaction History timeline items
  const allTransactions: UnifiedTxItem[] = useMemo(() => {
    const orderItems: UnifiedTxItem[] = usdtOrders.map((o) => {
      const statusLabel =
        o.status === 'completed'
          ? 'Completed'
          : o.status === 'processing'
          ? 'Processing'
          : o.status === 'declined'
          ? 'Declined'
          : 'Pending';
      const statusBucket: TxFilterStatus =
        o.status === 'completed'
          ? 'done'
          : o.status === 'processing'
          ? 'processing'
          : o.status === 'declined'
          ? 'declined'
          : 'pending';
      return {
        key: `usdt-${o.id}`,
        kind: 'usdt',
        id: o.id,
        title: `${o.side.toUpperCase()} ${o.amount} USDT (${o.network})`,
        subtitle:
          o.side === 'buy'
            ? `Receiving Wallet: ${o.wallet || 'Not provided'}`
            : `Payout: ${o.payout || 'Cash channel'}`,
        amountPrimary: `${o.amount} USDT`,
        amountSecondary: `${o.cur === 'GHS' ? fmtGHS(o.total) : fmtNGN(o.total)} (@ ${o.rate})`,
        refNumber: o.txn?.trim() || 'Receipt / Desk Verified',
        channelLabel: `${o.network} · ${o.cur}`,
        statusRaw: o.status,
        statusLabel,
        statusBucket,
        timestampMs: tsToMs(o.createdAt),
        dateFormatted: fmtDate(o.createdAt, true),
        receipt: o.receipt,
        receiptThumb: o.receiptThumb,
        extraNote: o.eta ? `Desk ETA: ${o.eta}` : undefined,
      };
    });

    const enrollItems: UnifiedTxItem[] = enrollments.map((e) => {
      const statusLabel =
        e.status === 'approved'
          ? 'Verified'
          : e.status === 'pending'
          ? 'Processing'
          : 'Awaiting Proof';
      const statusBucket: TxFilterStatus =
        e.status === 'approved'
          ? 'done'
          : e.status === 'pending'
          ? 'processing'
          : 'pending';
      const localParts: string[] = [];
      if (e.amountGHS) localParts.push(fmtGHS(e.amountGHS));
      if (e.amountNGN) localParts.push(fmtNGN(e.amountNGN));
      return {
        key: `enr-${e.id}`,
        kind: 'enrollment',
        id: e.id,
        title: `Tuition · ${e.className}`,
        subtitle: e.payMethod
          ? `Paid via ${e.payMethod}`
          : e.source === 'manual'
          ? 'Recorded by Academy Desk'
          : 'Online Enrollment Submission',
        amountPrimary: fmtUSD(e.amountUSD),
        amountSecondary: localParts.join(' · ') || 'Academy Tuition',
        refNumber: e.txn?.trim() || (e.receipt ? 'Receipt Attached' : 'Pending Reference'),
        secondaryRef: e.studentId ? `Student ID: ${e.studentId}` : undefined,
        channelLabel: e.payMethod || (e.source === 'manual' ? 'Desk Entry' : 'Online'),
        statusRaw: e.status,
        statusLabel,
        statusBucket,
        timestampMs: tsToMs(e.createdAt),
        dateFormatted: fmtDate(e.createdAt, true),
        receipt: e.receipt,
        receiptThumb: e.receiptThumb,
        extraNote:
          [
            e.proposedPrice ? `Negotiated Tuition Offer: ${fmtUSD(e.proposedPrice)}` : '',
            e.promoCode ? `Promo ${e.promoCode}: -${fmtUSD(e.promoDiscountUSD || 0)}` : '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
      };
    });

    return [...orderItems, ...enrollItems].sort((a, b) => b.timestampMs - a.timestampMs);
  }, [usdtOrders, enrollments]);

  const filteredTransactions = useMemo(() => {
    const q = txSearch.trim().toLowerCase();
    return allTransactions.filter((item) => {
      if (txType !== 'all' && item.kind !== txType) return false;
      if (txStatus !== 'all' && item.statusBucket !== txStatus) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.refNumber.toLowerCase().includes(q) ||
        (item.secondaryRef || '').toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.channelLabel.toLowerCase().includes(q)
      );
    });
  }, [allTransactions, txType, txStatus, txSearch]);

  // Protection Layer 1: Require Authenticated User
  if (!user) {
    return (
      <section className={isModal ? 'p-4 sm:p-6' : 'py-14 sm:py-20'}>
        <div className={isModal ? 'max-w-lg mx-auto' : 'max-w-lg mx-auto px-4 sm:px-6'}>
          <div className="flex items-center justify-between mb-6">
            {!isModal ? (
              <button
                type="button"
                onClick={() => onNavigate('home', 'top')}
                className="vrs-btn-secondary h-9 px-3.5 text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back to Academy
              </button>
            ) : (
              <span className="font-mono-num text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7412] dark:text-[#E8B93F]">
                Student Portal
              </span>
            )}
            {isModal && onCloseModal && (
              <button
                type="button"
                onClick={onCloseModal}
                aria-label="Close Student Portal"
                className="vrs-btn-secondary w-9 h-9 !p-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="vrs-surface rounded-2xl p-7 sm:p-9 text-center space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-[#E8B93F]/15 border border-[#E8B93F]/40 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6 text-[#9A7412] dark:text-[#E8B93F]" />
            </div>
            <div className="space-y-2">
              <p className="font-mono-num text-[11px] font-bold uppercase tracking-[0.2em] text-[#9A7412] dark:text-[#E8B93F]">
                Existing Students Only
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#11141B] dark:text-white">
                Student Portal Sign In
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Enter the Student ID and Access Code issued by Admin after mentorship tuition approval to view your course progress and download your graduation certificate. New applicants can enroll directly without creating an account.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={onSignIn}
                className="vrs-btn-primary flex-1 h-11 px-5 text-sm"
              >
                <LogIn className="w-4 h-4" />
                Sign In with Student ID
              </button>
              <button
                type="button"
                onClick={() => onNavigate('enroll')}
                className="vrs-btn-secondary h-11 px-5 text-sm"
              >
                Enroll Now
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const approvedEnrollments = enrollments.filter((e) => e.status === 'approved');
  const isPaidStudent = students.length > 0 || approvedEnrollments.length > 0;
  const hasPendingEnrollment = !isPaidStudent && enrollments.length > 0;
  const isEnrolledOrStudent = isPaidStudent || hasPendingEnrollment;
  const approvedStudentsCount = students.length > 0 ? students.length : approvedEnrollments.length;
  const issuedCerts = students.filter((s) => s.certIssued);
  const latestEnrollment = enrollments[0] || null;
  const primaryStudent = students[0] || null;
  const displayStudentId = primaryStudent?.id || approvedEnrollments[0]?.studentId || '';
  const displayAccessCode = primaryStudent
    ? primaryStudent.accessCode || localAccessCodes[primaryStudent.id] || ''
    : '';
  const displayName = profile?.name || user.displayName || primaryStudent?.name || 'VRSTRADE Member';
  const avatarInitials = getInitials(displayName, user.email);

  // Compute program stage & syllabus completion
  const hasCert = issuedCerts.length > 0;
  const effectiveCompletedCount = hasCert ? CORE_MODULES.length : completedModules.length;
  const modulePct = Math.round((effectiveCompletedCount / CORE_MODULES.length) * 100);

  const matchedProgramCfg = cfg.classes.find(
    (c) =>
      c.id === latestEnrollment?.classId ||
      c.name.toLowerCase() === (primaryStudent?.program || latestEnrollment?.className || '').toLowerCase()
  );

  const stageSteps = [
    {
      label: 'Application Submitted',
      done: isEnrolledOrStudent,
      active: false,
      detail: latestEnrollment ? fmtDate(latestEnrollment.createdAt) : primaryStudent ? 'Recorded' : 'Pending',
    },
    {
      label: 'Tuition Verification',
      done: Boolean(primaryStudent || latestEnrollment?.status === 'approved'),
      active: latestEnrollment?.status === 'pending' || latestEnrollment?.status === 'unverified',
      detail:
        primaryStudent || latestEnrollment?.status === 'approved'
          ? 'Verified'
          : latestEnrollment?.status === 'pending'
          ? 'Desk Reviewing'
          : 'Attach Proof',
    },
    {
      label: 'Student ID Assigned',
      done: Boolean(primaryStudent),
      active: false,
      detail: primaryStudent ? primaryStudent.id : 'Issued on Approval',
    },
    {
      label: 'Coursework Progress',
      done: hasCert || modulePct === 100,
      active: Boolean(primaryStudent && !hasCert),
      detail: `${effectiveCompletedCount} / ${CORE_MODULES.length} Modules`,
    },
    {
      label: 'Graduation Certificate',
      done: hasCert,
      active: false,
      detail: hasCert ? `${issuedCerts.length} Issued` : 'Unlocks on Completion',
    },
  ];

  const txCounts = {
    total: allTransactions.length,
    done: allTransactions.filter((t) => t.statusBucket === 'done').length,
    inFlight: allTransactions.filter(
      (t) => t.statusBucket === 'pending' || t.statusBucket === 'processing'
    ).length,
  };

  const recentActivityFeed = useMemo(() => {
    const items: Array<{
      id: string;
      category: 'enrollment' | 'usdt' | 'managed' | 'certificate' | 'support';
      title: string;
      detail: string;
      statusLabel: string;
      statusTone: 'emerald' | 'sky' | 'amber' | 'rose';
      timestampMs: number;
      dateText: string;
    }> = [];

    enrollments.forEach((e) => {
      const ms = Math.max(tsToMs(e.updatedAt), tsToMs(e.createdAt));
      const statusTone =
        e.status === 'approved'
          ? 'emerald'
          : e.status === 'pending'
          ? 'sky'
          : 'amber';
      const statusLabel =
        e.status === 'approved'
          ? 'Approved'
          : e.status === 'pending'
          ? 'Pending Review'
          : 'Awaiting Proof';
      items.push({
        id: `act-enr-${e.id}`,
        category: 'enrollment',
        title: `Class Enrollment · ${e.className}`,
        detail: `${fmtUSD(e.amountUSD)}${e.studentId ? ` · Student ID ${e.studentId}` : ''}`,
        statusLabel,
        statusTone,
        timestampMs: ms,
        dateText: fmtDate(e.updatedAt || e.createdAt, true),
      });
    });

    students.forEach((s) => {
      const ms = Math.max(tsToMs(s.updatedAt), tsToMs(s.createdAt));
      items.push({
        id: `act-stu-${s.id}`,
        category: 'certificate',
        title: s.certIssued
          ? `Certificate Issued · ${s.certProgram || s.program}`
          : `Student Record · ${s.program}`,
        detail: s.certIssued
          ? `Cert ${s.certNumber || s.id} · Student ID ${s.id}`
          : `Student ID ${s.id} active`,
        statusLabel: s.certIssued ? 'Certificate Ready' : 'Enrolled',
        statusTone: 'emerald',
        timestampMs: ms,
        dateText: s.certIssued && s.certDate ? s.certDate : fmtDate(s.updatedAt || s.createdAt, true),
      });
    });

    usdtOrders.forEach((o) => {
      const ms = Math.max(tsToMs(o.updatedAt), tsToMs(o.createdAt));
      const statusTone =
        o.status === 'completed'
          ? 'emerald'
          : o.status === 'declined'
          ? 'rose'
          : o.status === 'processing'
          ? 'sky'
          : 'amber';
      const statusLabel =
        o.status === 'completed'
          ? 'Completed'
          : o.status === 'declined'
          ? 'Declined'
          : o.status === 'processing'
          ? 'Processing'
          : 'Pending Verification';
      items.push({
        id: `act-usdt-${o.id}`,
        category: 'usdt',
        title: `${o.side === 'buy' ? 'Buy' : 'Sell'} ${o.amount} USDT (${o.network})`,
        detail: `${o.cur === 'GHS' ? fmtGHS(o.total) : fmtNGN(o.total)} · Order ${o.id}`,
        statusLabel,
        statusTone,
        timestampMs: ms,
        dateText: fmtDate(o.updatedAt || o.createdAt, true),
      });
    });

    if (myManagedReq) {
      const ms = Math.max(tsToMs(myManagedReq.updatedAt), tsToMs(myManagedReq.createdAt));
      const statusTone =
        myManagedReq.status === 'approved'
          ? 'emerald'
          : myManagedReq.status === 'declined'
          ? 'rose'
          : 'sky';
      items.push({
        id: `act-mreq-${myManagedReq.uid}`,
        category: 'managed',
        title: 'Account Management Request',
        detail: `Capital ${fmtUSD(myManagedReq.capital)} · ${myManagedReq.payMethod || 'Desk Verification'}`,
        statusLabel:
          myManagedReq.status === 'approved'
            ? 'Approved'
            : myManagedReq.status === 'declined'
            ? 'Declined'
            : 'Pending Review',
        statusTone,
        timestampMs: ms,
        dateText: fmtDate(myManagedReq.updatedAt || myManagedReq.createdAt, true),
      });
    }

    if (myPortfolio) {
      const recentLogs = [...(myPortfolio.log || [])].slice(-3);
      recentLogs.forEach((entry) => {
        const parsed = Date.parse(entry.date);
        const ms = Number.isFinite(parsed) ? parsed : tsToMs(myPortfolio.updatedAt);
        items.push({
          id: `act-pl-${entry.id}`,
          category: 'managed',
          title: `Managed Account ${entry.amount >= 0 ? 'Profit' : 'Loss'} Update`,
          detail: `${entry.note} · Equity ${fmtUSD(entry.equityAfter)}`,
          statusLabel: `${entry.amount >= 0 ? '+' : ''}${fmtUSD(entry.amount)}`,
          statusTone: entry.amount >= 0 ? 'emerald' : 'rose',
          timestampMs: ms,
          dateText: entry.date,
        });
      });
    }

    tickets.forEach((t) => {
      const ms = Math.max(tsToMs(t.updatedAt), tsToMs(t.createdAt));
      items.push({
        id: `act-tkt-${t.id}`,
        category: 'support',
        title: `Support Ticket · ${t.subject}`,
        detail: `${t.replies.length > 0 ? `${t.replies.length} desk reply` : 'Awaiting reply'} · ${t.id}`,
        statusLabel: t.status === 'answered' ? 'Answered' : t.status === 'closed' ? 'Closed' : 'Open',
        statusTone: t.status === 'answered' ? 'emerald' : t.status === 'closed' ? 'sky' : 'amber',
        timestampMs: ms,
        dateText: fmtDate(t.updatedAt || t.createdAt, true),
      });
    });

    return items.sort((a, b) => b.timestampMs - a.timestampMs).slice(0, 8);
  }, [enrollments, students, usdtOrders, myManagedReq, myPortfolio, tickets]);

  const switchTab = (nextTab: DashboardTab) => {
    setActiveTab(nextTab);
    if (!isModal) {
      onNavigate(
        nextTab === 'transactions'
          ? 'transactions'
          : nextTab === 'certificates'
          ? 'certificates'
          : 'dashboard'
      );
    }
  };

  const handlePortalNavigate = (nextRoute: AppRoute, sectionId?: string) => {
    if (isModal && onCloseModal) {
      onCloseModal();
    }
    onNavigate(nextRoute, sectionId);
  };

  return (
    <section className={isModal ? 'p-4 sm:p-6' : 'py-10 sm:py-16'}>
      <div className={isModal ? 'space-y-5' : 'max-w-6xl mx-auto px-4 sm:px-6 space-y-6'}>
        {/* Top Bar & Account Identity with Profile Picture */}
        <div className="vrs-surface rounded-2xl p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 sm:gap-5 relative">
          {isModal && onCloseModal && (
            <button
              type="button"
              onClick={onCloseModal}
              aria-label="Close Student Portal"
              title="Close Student Portal"
              className="vrs-btn-secondary w-9 h-9 !p-0 absolute top-3.5 right-3.5 lg:hidden z-10"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0 pr-10 lg:pr-0">
            {/* Profile Picture / Initials Avatar */}
            <div className="flex items-center gap-3.5 shrink-0">
              <div className="relative">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={`${displayName} profile picture`}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-[#E8B93F] shadow-md"
                  />
                ) : (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-br from-[#E8B93F]/25 to-[#22E6B8]/15 border-2 border-[#E8B93F]/50 flex items-center justify-center font-mono-num text-xl sm:text-2xl font-extrabold text-[#9A7412] dark:text-[#E8B93F]">
                    {avatarInitials}
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-1.5 sm:hidden">
                <span
                  className={`inline-flex w-fit items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                    isPaidStudent
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-[#047857] dark:text-[#22E6B8]'
                      : hasPendingEnrollment
                      ? 'border-sky-500/40 bg-sky-500/15 text-[#0369A1] dark:text-[#36D6FF]'
                      : 'border-black/15 dark:border-white/20 bg-black/5 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isPaidStudent
                    ? 'ENROLLED STUDENT'
                    : hasPendingEnrollment
                    ? 'ENROLLMENT PENDING'
                    : 'SIGNED-IN VISITOR'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => avatarInputRef.current?.click()}
                    className="vrs-btn-secondary h-7 px-2.5 text-[11px]"
                  >
                    <Camera className="w-3 h-3" />
                    {avatarBusy ? 'Saving...' : avatarUrl ? 'Change Photo' : 'Upload Photo'}
                  </button>
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={handleResetAvatar}
                      className="vrs-btn-secondary h-7 px-2 text-[11px]"
                      aria-label="Reset profile picture to initials"
                      title="Reset profile picture to initials"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="vrs-btn-danger h-7 px-2.5 text-[11px]"
                  >
                    <LogOut className="w-3 h-3" />
                    Sign Out
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {!isModal && (
                  <button
                    type="button"
                    onClick={() => handlePortalNavigate('home', 'top')}
                    className="vrs-btn-secondary h-7 px-2.5 text-[11px]"
                  >
                    <ArrowLeft className="w-3 h-3" /> Academy
                  </button>
                )}
                <span
                  className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                    isPaidStudent
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-[#047857] dark:text-[#22E6B8]'
                      : hasPendingEnrollment
                      ? 'border-sky-500/40 bg-sky-500/15 text-[#0369A1] dark:text-[#36D6FF]'
                      : 'border-black/15 dark:border-white/20 bg-black/5 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <UserCheck className="w-3 h-3" />
                  {isPaidStudent
                    ? 'ENROLLED STUDENT'
                    : hasPendingEnrollment
                    ? 'ENROLLMENT PENDING'
                    : 'SIGNED-IN VISITOR'}
                </span>
              </div>

              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#11141B] dark:text-white truncate">
                {displayName}
              </h1>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400 font-mono-num">
                <span className="truncate">{user.email || user.phone || user.studentId || 'VRSTRADE Member'}</span>
                {isPaidStudent && displayStudentId && (
                  <span className="text-[#047857] dark:text-[#22E6B8] font-bold">
                    · Student ID: {displayStudentId}
                  </span>
                )}
              </div>

              <div className="hidden sm:flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => avatarInputRef.current?.click()}
                  className="vrs-btn-secondary h-7 px-2.5 text-[11px]"
                >
                  <Camera className="w-3 h-3 text-[#9A7412] dark:text-[#E8B93F]" />
                  {avatarBusy ? 'Compressing...' : avatarUrl ? 'Change Photo' : 'Upload Photo'}
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={handleResetAvatar}
                    className="vrs-btn-secondary h-7 px-2.5 text-[11px]"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Reset to Initials
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignOut}
                  className="vrs-btn-danger h-7 px-2.5 text-[11px]"
                >
                  <LogOut className="w-3 h-3" />
                  Sign Out
                </button>
              </div>
            </div>

            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              aria-label="Upload student profile picture"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleAvatarFileChange(f);
                e.target.value = '';
              }}
            />
          </div>

          {/* Section Switcher Tabs + Desktop Close */}
          <div className="flex items-center gap-2 self-start lg:self-center shrink-0">
            <div
              role="tablist"
              aria-label="Account and Student Dashboard Views"
              className="inline-flex flex-wrap rounded-xl border border-black/10 dark:border-white/10 bg-[#ECEFF3] dark:bg-[#0B0E11] p-1 gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'overview'}
                onClick={() => switchTab('overview')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'overview'
                    ? 'bg-[#E8B93F] text-[#080A0E]'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5" />
                {isPaidStudent ? 'Student Overview' : 'Account Portal'}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'certificates'}
                onClick={() => switchTab('certificates')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'certificates'
                    ? 'bg-[#E8B93F] text-[#080A0E]'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                Certificates ({issuedCerts.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'transactions'}
                onClick={() => switchTab('transactions')}
                className={`px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === 'transactions'
                    ? 'bg-[#E8B93F] text-[#080A0E]'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Transactions ({allTransactions.length})
              </button>
            </div>
            {isModal && onCloseModal && (
              <button
                type="button"
                onClick={onCloseModal}
                aria-label="Close Student Portal"
                title="Close Student Portal"
                className="hidden lg:inline-flex vrs-btn-secondary w-9 h-9 !p-0 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* TAB 1: STUDENT OVERVIEW & PROGRAM PROGRESSION */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Approved Managed Account Live Balance, Profit/Loss & Line Chart */}
            {myPortfolio && (() => {
              const clientShare = myPortfolio.shareClient ?? cfg.managed.shareClient;
              const adminShare = myPortfolio.shareAdmin ?? cfg.managed.shareAdmin ?? Math.max(0, 100 - clientShare);
              const roiPct =
                myPortfolio.capital > 0
                  ? Number(((myPortfolio.pl / myPortfolio.capital) * 100).toFixed(2))
                  : 0;
              const conv = convFromUSD(myPortfolio.equity, cfg.rates);
              return (
                <div className="vrs-surface rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 dark:border-white/10 pb-3">
                    <div>
                      <div className="text-[11px] font-mono-num font-bold uppercase tracking-[0.18em] text-[#9A7412] dark:text-[#E8B93F] flex items-center gap-1.5">
                        <TrendingUp className="w-3.5 h-3.5" />
                        Approved Managed Account · {myPortfolio.status.toUpperCase()}
                      </div>
                      <h2 className="font-display text-xl font-bold text-[#11141B] dark:text-white mt-0.5">
                        Live Portfolio Balance &amp; Performance
                      </h2>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Managed by <strong>{myPortfolio.managedBy || cfg.founderName}</strong> · Split{' '}
                        <span className="font-mono-num font-semibold text-[#9A7412] dark:text-[#E8B93F]">
                          {clientShare}% Client / {adminShare}% Desk
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('home', 'managed-account')}
                      className="vrs-btn-secondary h-9 px-3.5 text-xs"
                    >
                      Open Full Managed Desk &rarr;
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div className="rounded-xl border border-[#D4AF37]/35 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4">
                      <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Current Balance (Equity)
                      </span>
                      <div className="font-mono-num text-2xl font-extrabold text-[#9A7412] dark:text-[#E8B93F] mt-1">
                        {fmtUSD(myPortfolio.equity)}
                      </div>
                      <span className="block font-mono-num text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        &asymp; {fmtGHS(conv.ghs)} · {fmtNGN(conv.ngn)}
                      </span>
                    </div>

                    <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4">
                      <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Deposited Capital
                      </span>
                      <div className="font-mono-num text-2xl font-extrabold text-[#11141B] dark:text-white mt-1">
                        {fmtUSD(myPortfolio.capital)}
                      </div>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Principal Base
                      </span>
                    </div>

                    <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4">
                      <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Total Profit / Loss (P/L)
                      </span>
                      <div
                        className={`font-mono-num text-2xl font-extrabold mt-1 ${
                          myPortfolio.pl >= 0
                            ? 'text-emerald-600 dark:text-[#22E6B8]'
                            : 'text-rose-500'
                        }`}
                      >
                        {myPortfolio.pl >= 0 ? '+' : ''}
                        {fmtUSD(myPortfolio.pl)}
                      </div>
                      <span
                        className={`block font-mono-num text-[11px] font-semibold mt-0.5 ${
                          roiPct >= 0
                            ? 'text-emerald-600 dark:text-[#22E6B8]'
                            : 'text-rose-500'
                        }`}
                      >
                        {roiPct >= 0 ? '+' : ''}
                        {roiPct}% Return · Synced live by desk
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <div className="lg:col-span-7">
                      <PortfolioEquityChart
                        points={myPortfolio.history || []}
                        capital={myPortfolio.capital}
                        equity={myPortfolio.equity}
                        pl={myPortfolio.pl}
                        title="Account Balance & Profit/Loss Line Chart"
                      />
                    </div>
                    <div className="lg:col-span-5 rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-bold text-[#11141B] dark:text-white border-b border-black/10 dark:border-white/10 pb-2">
                        <span>Recent P/L Updates ({myPortfolio.log.length})</span>
                        <span className="font-mono-num text-[10px] text-slate-500">Newest First</span>
                      </div>
                      {myPortfolio.log.length === 0 ? (
                        <p className="text-xs text-slate-500 py-4 text-center">
                          Approved — awaiting your manager&apos;s first trade P/L entry.
                        </p>
                      ) : (
                        <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                          {[...myPortfolio.log].reverse().slice(0, 8).map((entry) => (
                            <div
                              key={entry.id}
                              className="flex items-center justify-between gap-2 text-xs border-b border-black/5 dark:border-white/5 pb-2 last:border-0 last:pb-0"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-[#11141B] dark:text-slate-200 truncate">
                                  {entry.note}
                                </div>
                                <div className="font-mono-num text-[10px] text-slate-500">
                                  {entry.date} · {entry.type.toUpperCase()}
                                </div>
                              </div>
                              <div className="text-right font-mono-num shrink-0">
                                <div
                                  className={`font-bold ${
                                    entry.amount >= 0
                                      ? 'text-emerald-600 dark:text-[#22E6B8]'
                                      : 'text-rose-500'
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
              );
            })()}

            {!isEnrolledOrStudent ? (
              /* Signed-In Visitor (Not Enrolled Yet) — Single Compact Card + Quick Actions */
              <div className="vrs-surface rounded-2xl p-5 sm:p-6 space-y-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-black/10 dark:border-white/10 pb-4">
                  <div className="space-y-1 max-w-2xl">
                    <span className="font-mono-num text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7412] dark:text-[#E8B93F]">
                      What Enrolling Unlocks
                    </span>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-[#11141B] dark:text-white">
                      Activate Your Official Student ID &amp; Class Portal
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Student IDs and Certificate Access Codes are issued after class tuition is approved.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handlePortalNavigate('enroll')}
                      className="vrs-btn-primary h-10 px-5 text-xs sm:text-sm"
                    >
                      <GraduationCap className="w-4 h-4" />
                      Enroll in a Class
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePortalNavigate('home', 'programs')}
                      className="vrs-btn-secondary h-10 px-4 text-xs"
                    >
                      Compare Programs
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-700 dark:text-slate-300">
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-3 flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-[#047857] dark:text-[#22E6B8] shrink-0 mt-0.5" />
                    <span><strong>Official Student ID</strong> assigned upon tuition approval.</span>
                  </div>
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-3 flex items-start gap-2.5">
                    <KeyRound className="w-4 h-4 text-[#9A7412] dark:text-[#E8B93F] shrink-0 mt-0.5" />
                    <span><strong>Certificate Access Code</strong> to verify &amp; unlock credentials.</span>
                  </div>
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-3 flex items-start gap-2.5">
                    <BookOpen className="w-4 h-4 text-[#0369A1] dark:text-[#36D6FF] shrink-0 mt-0.5" />
                    <span><strong>5-Module Progress</strong> tracking from start to graduation.</span>
                  </div>
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-3 flex items-start gap-2.5">
                    <Award className="w-4 h-4 text-[#9A7412] dark:text-[#E8B93F] shrink-0 mt-0.5" />
                    <span><strong>PNG Certificate Export</strong> unlocked after mentor sign-off.</span>
                  </div>
                </div>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handlePortalNavigate('home', 'usdt')}
                      className="font-bold text-[#0369A1] dark:text-[#36D6FF] hover:underline"
                    >
                      Open USDT Desk &rarr;
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePortalNavigate('home', 'managed-account')}
                      className="font-bold text-[#047857] dark:text-[#22E6B8] hover:underline"
                    >
                      Account Management &rarr;
                    </button>
                    {allTransactions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => switchTab('transactions')}
                        className="font-bold text-[#9A7412] dark:text-[#E8B93F] hover:underline"
                      >
                        Transactions ({allTransactions.length}) &rarr;
                      </button>
                    )}
                  </div>
                  <span>
                    Paid offline with a different email?{' '}
                    <button
                      type="button"
                      onClick={() => handlePortalNavigate('support')}
                      className="font-semibold text-[#9A7412] dark:text-[#E8B93F] hover:underline"
                    >
                      Contact Support Desk
                    </button>
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Official Paid Student Credentials Card (ONLY for Paid / Approved Students) */}
                {isPaidStudent && displayStudentId && (
                  <div className="vrs-surface rounded-2xl border-2 border-[#E8B93F]/50 bg-gradient-to-br from-[#F7F3E6]/70 via-[#F3F5F8] to-[#ECF9F5]/70 dark:from-[#16181F] dark:via-[#12161B] dark:to-[#0E1918] p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 dark:border-white/10 pb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-[#E8B93F]/18 border border-[#E8B93F]/45 flex items-center justify-center shrink-0">
                          <KeyRound className="w-4 h-4 text-[#9A7412] dark:text-[#E8B93F]" />
                        </div>
                        <div>
                          <span className="font-mono-num text-[10px] font-bold uppercase tracking-[0.18em] text-[#9A7412] dark:text-[#E8B93F] block">
                            Verified Paid Student Credentials
                          </span>
                          <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                            Student ID &amp; Certificate Access Code
                          </h2>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => switchTab('certificates')}
                        className="vrs-btn-gold-outline h-8 px-3 text-xs"
                      >
                        <Award className="w-3.5 h-3.5" />
                        Verify / Open Certificates &rarr;
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Student ID Copy Box */}
                      <div className="rounded-xl border border-black/10 dark:border-white/12 bg-[#ECEFF3] dark:bg-[#0B0E11] p-4 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                            Official Student ID
                          </span>
                          <div className="font-mono-num text-xl sm:text-2xl font-extrabold text-[#9A7412] dark:text-[#E8B93F] mt-0.5 truncate">
                            {displayStudentId}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopy(displayStudentId, 'portal-student-id', 'Student ID')}
                          className="vrs-btn-secondary h-9 px-3 text-xs shrink-0"
                        >
                          {copiedId === 'portal-student-id' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy ID
                            </>
                          )}
                        </button>
                      </div>

                      {/* Certificate Access Code Copy Box */}
                      <div className="rounded-xl border border-emerald-500/35 dark:border-[#22E6B8]/35 bg-[#ECEFF3] dark:bg-[#0B0E11] p-4 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                            Certificate Access Code
                          </span>
                          <div className="font-mono-num text-xl sm:text-2xl font-extrabold text-[#047857] dark:text-[#22E6B8] mt-0.5 tracking-wider truncate">
                            {displayAccessCode || 'Syncing with Desk'}
                          </div>
                        </div>
                        {displayAccessCode && (
                          <button
                            type="button"
                            onClick={() => handleCopy(displayAccessCode, 'portal-access-code', 'Certificate Access Code')}
                            className="vrs-btn-emerald h-9 px-3 text-xs shrink-0"
                          >
                            {copiedId === 'portal-access-code' ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                Copy Code
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.03] px-4 py-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-[#047857] dark:text-[#22E6B8] shrink-0 mt-0.5" />
                      <div>
                        <strong className="text-[#11141B] dark:text-white">How to unlock &amp; verify your certificate:</strong>{' '}
                        Use your <strong>Student ID</strong> and <strong>Certificate Access Code</strong> above to verify authenticity and download your official graduation PNG (up to 3 exports) directly below once coursework is signed off by your mentor.
                      </div>
                    </div>

                    {/* Direct Inline Certificates View & PNG Download inside the Unified Student Portal */}
                    {students.length > 0 && (
                      <div className="pt-2 border-t border-black/10 dark:border-white/10 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                            Certificates ({issuedCerts.length} Issued)
                          </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {students.map((st) => (
                            <div
                              key={`ov-cert-${st.id}`}
                              className="rounded-xl border border-black/10 dark:border-white/10 bg-[#ECEFF3] dark:bg-[#0B0E11] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="font-bold text-[#11141B] dark:text-white truncate">
                                  {st.certProgram || st.program}
                                </div>
                                <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                  {st.certIssued
                                    ? `${st.certNumber || `CERT-${st.id}`} · ${st.printsUsed}/3 downloads`
                                    : 'Unlocks after mentor graduation sign-off'}
                                </div>
                              </div>
                              {st.certIssued ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPreviewStudent(st);
                                    setLockedNameInput(st.certLockedName || st.name);
                                  }}
                                  className="vrs-btn-primary h-8 px-3.5 text-xs shrink-0"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  View &amp; Download PNG
                                </button>
                              ) : (
                                <span className="font-mono-num text-[10px] font-bold uppercase text-amber-700 dark:text-[#E8B93F] shrink-0">
                                  In Progress
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {hasPendingEnrollment && (
                  <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-4 flex items-start gap-3 text-xs text-sky-900 dark:text-sky-200">
                    <Clock className="w-4 h-4 text-sky-600 dark:text-[#36D6FF] shrink-0 mt-0.5" />
                    <div>
                      <strong>Tuition Verification Pending:</strong> Your Student ID and Certificate Access Code are generated strictly after our finance desk verifies your payment receipt. Attach or update your payment proof below if needed.
                    </div>
                  </div>
                )}

                {/* Summary KPIs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="vrs-surface rounded-xl p-4 space-y-1">
                    <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Enrollment Status
                    </span>
                    <div className="font-display text-lg font-extrabold text-[#11141B] dark:text-white flex items-center gap-2">
                      {primaryStudent || latestEnrollment?.status === 'approved' ? (
                        <>
                          <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-[#22E6B8]" />
                          <span className="text-[#047857] dark:text-[#22E6B8]">Active Student</span>
                        </>
                      ) : latestEnrollment?.status === 'pending' ? (
                        <>
                          <span className="w-2 h-2 rounded-full bg-sky-500 dark:bg-[#36D6FF]" />
                          <span className="text-[#0369A1] dark:text-[#36D6FF]">Processing Verification</span>
                        </>
                      ) : (
                        <>
                          <span className="w-2 h-2 rounded-full bg-amber-500" />
                          <span className="text-amber-600 dark:text-[#E8B93F]">Awaiting Payment Proof</span>
                        </>
                      )}
                    </div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {enrollments.length} enrollment{enrollments.length === 1 ? '' : 's'} · {approvedStudentsCount} student ID
                    </span>
                  </div>

                  <div className="vrs-surface rounded-xl p-4 space-y-1">
                    <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Assigned Program
                    </span>
                    <div className="font-display text-base font-bold text-[#11141B] dark:text-white truncate">
                      {primaryStudent?.program || latestEnrollment?.className || 'Academy Track'}
                    </div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {matchedProgramCfg
                        ? `${matchedProgramCfg.duration} · ${matchedProgramCfg.mode}`
                        : 'Structured Mentorship'}
                    </span>
                  </div>

                  <div className="vrs-surface rounded-xl p-4 space-y-1">
                    <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Program Progression
                    </span>
                    <div className="font-mono-num text-xl font-extrabold text-[#9A7412] dark:text-[#E8B93F]">
                      {primaryStudent ? `${modulePct}%` : 'Verification Stage'}
                    </div>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      {primaryStudent
                        ? `${effectiveCompletedCount} of ${CORE_MODULES.length} curriculum modules`
                        : 'Unlocks upon enrollment approval'}
                    </span>
                  </div>

                  <div className="vrs-surface rounded-xl p-4 space-y-1">
                    <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Certificate Library
                    </span>
                    <div className="font-mono-num text-xl font-extrabold text-[#047857] dark:text-[#22E6B8]">
                      {issuedCerts.length} Issued
                    </div>
                    <button
                      type="button"
                      onClick={() => switchTab('certificates')}
                      className="text-[11px] font-semibold text-[#9A7412] dark:text-[#E8B93F] hover:underline"
                    >
                      Open Certificates Library &rarr;
                    </button>
                  </div>
                </div>

                {/* 5-Stage Lifecycle Stepper */}
                <div className="vrs-surface rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                        Academy Progression Pipeline
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Live milestones from enrollment submission through graduation certificate issuance.
                      </p>
                    </div>
                    {primaryStudent && (
                      <span className="font-mono-num text-xs font-bold px-3 py-1 rounded-full border border-[#22E6B8]/40 bg-[#22E6B8]/10 text-[#047857] dark:text-[#22E6B8]">
                        Student ID: {primaryStudent.id}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {stageSteps.map((st, idx) => (
                      <div
                        key={st.label}
                        className={`rounded-xl border p-3.5 space-y-1.5 ${
                          st.done
                            ? 'border-emerald-500/40 dark:border-[#22E6B8]/35 bg-emerald-500/5'
                            : st.active
                            ? 'border-sky-500/45 dark:border-[#36D6FF]/40 bg-sky-500/5'
                            : 'border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono-num">
                          <span className="font-bold text-slate-500 dark:text-slate-400">
                            0{idx + 1}
                          </span>
                          {st.done ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-[#22E6B8]" />
                          ) : st.active ? (
                            <Clock className="w-4 h-4 text-sky-600 dark:text-[#36D6FF]" />
                          ) : (
                            <Lock className="w-3.5 h-3.5 text-slate-400" />
                          )}
                        </div>
                        <div className="text-xs font-bold text-[#11141B] dark:text-white">
                          {st.label}
                        </div>
                        <div className="font-mono-num text-[11px] text-slate-600 dark:text-slate-400 truncate">
                          {st.detail}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Assigned Program Modules + Enrollment Records Split */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Left: Assigned Program Curriculum Progression */}
                  <div className="lg:col-span-7 vrs-surface rounded-2xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-3">
                      <div className="flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-[#9A7412] dark:text-[#E8B93F]" />
                        <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                          Assigned Program Syllabus
                        </h2>
                      </div>
                      <span className="font-mono-num text-xs font-bold text-[#047857] dark:text-[#22E6B8]">
                        {primaryStudent ? `${modulePct}% Complete` : 'Locked Until Approved'}
                      </span>
                    </div>

                    <div className="h-2 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#22E6B8] via-[#36D6FF] to-[#E8B93F] transition-[width] duration-500"
                        style={{ width: `${primaryStudent ? modulePct : 10}%` }}
                      />
                    </div>

                    <div className="space-y-2.5">
                      {CORE_MODULES.map((m) => {
                        const checked = Boolean(primaryStudent) && (hasCert || completedModules.includes(m.id));
                        return (
                          <button
                            key={m.id}
                            type="button"
                            disabled={!primaryStudent || hasCert}
                            onClick={() => toggleModule(m.id, hasCert)}
                            className={`w-full text-left rounded-xl border p-3.5 transition flex items-start gap-3 ${
                              !primaryStudent
                                ? 'border-black/10 dark:border-white/10 bg-[#E8ECF1]/70 dark:bg-[#0B0E11]/60 opacity-75 cursor-not-allowed'
                                : checked
                                ? 'border-emerald-500/40 dark:border-[#22E6B8]/40 bg-emerald-500/5'
                                : 'border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] hover:border-[#E8B93F]/60'
                            }`}
                          >
                            <span
                              className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center shrink-0 border ${
                                checked
                                  ? 'bg-[#22E6B8] border-[#22E6B8] text-[#080A0E]'
                                  : 'border-black/20 dark:border-white/25'
                              }`}
                            >
                              {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-sm text-[#11141B] dark:text-white">
                                  <span className="font-mono-num text-[#9A7412] dark:text-[#E8B93F] mr-1.5">
                                    {m.code}
                                  </span>
                                  {m.title}
                                </span>
                                <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 shrink-0">
                                  {checked ? 'Done' : primaryStudent ? 'Pending' : 'Locked'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                                {m.summary}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {primaryStudent && !hasCert && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Check off modules as you complete lessons with your mentor. Once graduation evaluation is signed off by the VRSTRADE desk, your certificate unlocks for direct PNG download right above.
                      </p>
                    )}
                  </div>

                  {/* Right: Enrollments & Pending Verification Actions */}
                  <div className="lg:col-span-5 space-y-4">
                    <div className="vrs-surface rounded-2xl p-5 sm:p-6 space-y-4">
                      <div className="flex items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-3">
                        <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                          My Enrollment Records
                        </h2>
                        <button
                          type="button"
                          onClick={() => onNavigate('enroll')}
                          className="text-xs font-bold text-[#9A7412] dark:text-[#E8B93F] hover:underline"
                        >
                          + Add Track
                        </button>
                      </div>

                      {enrollments.length === 0 ? (
                        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 text-xs text-slate-600 dark:text-slate-300 space-y-1.5">
                          <p className="font-semibold text-[#11141B] dark:text-white">
                            Manual / Direct Student Record Linked
                          </p>
                          <p>
                            Your student ID ({primaryStudent?.id}) was created directly by an Academy administrator for {primaryStudent?.program}.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {enrollments.map((enr) => {
                            const isVerified = enr.status === 'approved';
                            const isPending = enr.status === 'pending';
                            return (
                              <div
                                key={enr.id}
                                className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 space-y-2.5 text-xs"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <span className="font-bold text-sm text-[#11141B] dark:text-white block">
                                      {enr.className}
                                    </span>
                                    <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                      ID: {enr.id}
                                    </span>
                                  </div>
                                  <span
                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                                      isVerified
                                        ? 'border-emerald-500/40 bg-emerald-500/15 text-[#047857] dark:text-[#22E6B8]'
                                        : isPending
                                        ? 'border-sky-500/40 bg-sky-500/15 text-[#0369A1] dark:text-[#36D6FF]'
                                        : 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-[#E8B93F]'
                                    }`}
                                  >
                                    {isVerified ? 'Verified' : isPending ? 'Processing' : 'Awaiting Proof'}
                                  </span>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 font-mono-num text-[11px] text-slate-600 dark:text-slate-300">
                                  <span>
                                    Tuition: <strong className="text-[#11141B] dark:text-white">{fmtUSD(enr.amountUSD)}</strong>
                                  </span>
                                  <span>{enr.payMethod || 'Online'}</span>
                                </div>

                                {enr.studentId && (
                                  <div className="font-mono-num text-[11px] text-[#047857] dark:text-[#22E6B8] font-semibold">
                                    Issued Student ID: {enr.studentId}
                                  </div>
                                )}

                                {!isVerified && (
                                  <div className="pt-2 border-t border-black/10 dark:border-white/10 space-y-2">
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setUploadEnrId((prev) => (prev === enr.id ? null : enr.id));
                                          setUpTxn(enr.txn || '');
                                          setUpReceipt(enr.receipt || '');
                                          setUpThumb(enr.receiptThumb || '');
                                        }}
                                        className="vrs-btn-secondary h-8 px-3 text-[11px]"
                                      >
                                        <Upload className="w-3 h-3" />
                                        {enr.receipt || enr.txn ? 'Update Receipt / Ref' : 'Attach Payment Proof'}
                                      </button>
                                      <a
                                        href={buildWhatsAppLink(
                                          cfg.whatsapp,
                                          `Hello VRSTRADE Desk, checking enrollment ${enr.id} (${enr.className}).`
                                        )}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="vrs-btn-emerald h-8 px-3 text-[11px]"
                                      >
                                        <MessageCircle className="w-3 h-3" />
                                        Verify on WhatsApp
                                      </a>
                                    </div>

                                    {uploadEnrId === enr.id && (
                                      <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#12161B] p-3 space-y-2.5">
                                        <input
                                          type="text"
                                          value={upTxn}
                                          onChange={(e) => setUpTxn(e.target.value)}
                                          aria-label="Payment Reference or Transaction ID"
                                          placeholder="Payment Reference / TxID"
                                          className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E8ECF1] dark:bg-[#080A0E] font-mono-num text-xs focus:outline-none focus:border-[#E8B93F]"
                                        />
                                        <ReceiptUploader
                                          receipt={upReceipt}
                                          thumb={upThumb}
                                          onChange={(d, t) => {
                                            setUpReceipt(d);
                                            setUpThumb(t);
                                          }}
                                          onError={(m) => onToast(m, 'err')}
                                          label="Upload Payment Proof"
                                          listenPaste={false}
                                        />
                                        <button
                                          type="button"
                                          disabled={upSaving}
                                          onClick={() => void handleAttachEnrollmentProof(enr)}
                                          className="vrs-btn-primary w-full h-9 text-xs"
                                        >
                                          {upSaving ? 'Submitting Proof...' : 'Submit Proof for Verification'}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Owner-Scoped Chronological Recent Activity Feed */}
            <div className="vrs-surface rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-3">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-[#9A7412] dark:text-[#E8B93F]" />
                  <div>
                    <h2 className="font-display text-base sm:text-lg font-bold text-[#11141B] dark:text-white">
                      Recent Activity
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Your latest enrollments, USDT orders, managed account updates, certificates &amp; support tickets
                    </p>
                  </div>
                </div>
                {recentActivityFeed.length > 0 && (
                  <span className="font-mono-num text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    Latest {recentActivityFeed.length} updates
                  </span>
                )}
              </div>

              {recentActivityFeed.length === 0 ? (
                <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-5 text-center space-y-1.5">
                  <p className="text-xs font-semibold text-[#11141B] dark:text-white">
                    No recent activity yet
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Your personal class enrollments, USDT desk orders, managed portfolio updates, issued certificates, and support messages will appear here chronologically.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-black/8 dark:divide-white/8">
                  {recentActivityFeed.map((act) => {
                    const toneCls =
                      act.statusTone === 'emerald'
                        ? 'border-emerald-500/35 bg-emerald-500/12 text-[#047857] dark:text-[#22E6B8]'
                        : act.statusTone === 'rose'
                        ? 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                        : act.statusTone === 'sky'
                        ? 'border-sky-500/35 bg-sky-500/12 text-[#0369A1] dark:text-[#36D6FF]'
                        : 'border-amber-500/40 bg-amber-500/14 text-amber-800 dark:text-[#E8B93F]';
                    const CategoryIcon =
                      act.category === 'usdt'
                        ? ArrowLeftRight
                        : act.category === 'managed'
                        ? Briefcase
                        : act.category === 'certificate'
                        ? Award
                        : act.category === 'support'
                        ? MessageCircle
                        : GraduationCap;
                    return (
                      <div
                        key={act.id}
                        className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] flex items-center justify-center shrink-0 mt-0.5">
                            <CategoryIcon className="w-3.5 h-3.5 text-[#9A7412] dark:text-[#E8B93F]" />
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-[#11141B] dark:text-white truncate">
                              {act.title}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                              {act.detail}
                            </div>
                          </div>
                        </div>
                        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1.5 shrink-0 pl-10 sm:pl-0">
                          <span
                            className={`px-2 py-0.5 rounded-full border font-mono-num text-[10px] font-bold leading-none ${toneCls}`}
                          >
                            {act.statusLabel}
                          </span>
                          <span className="font-mono-num text-[10px] text-slate-500 dark:text-slate-400">
                            {act.dateText}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: DOWNLOADABLE CERTIFICATES LIBRARY */}
        {activeTab === 'certificates' && (
          <>
            {!isPaidStudent && !hasPendingEnrollment ? (
              <div className="vrs-surface rounded-2xl p-8 text-center space-y-4">
                <Lock className="w-8 h-8 text-[#9A7412] dark:text-[#E8B93F] mx-auto" />
                <h2 className="font-display text-xl font-bold text-[#11141B] dark:text-white">
                  Certificates Restricted to Paid Class Students
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  Visitor accounts do not receive a paid Student ID or Certificate Access Code. Enroll in a VRSTRADE Academy class and complete tuition verification to unlock credentials and downloadable certificates.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('enroll')}
                  className="vrs-btn-primary h-10 px-5 text-xs"
                >
                  Enroll in a Class
                </button>
              </div>
            ) : students.length === 0 ? (
              <div className="vrs-surface rounded-2xl p-8 text-center space-y-3">
                <Clock className="w-8 h-8 text-sky-500 dark:text-[#36D6FF] mx-auto" />
                <h2 className="font-display text-xl font-bold text-[#11141B] dark:text-white">
                  Enrollment Verification In Progress
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                  Your enrollment is awaiting finance approval. Once approved, your Student ID, Certificate Access Code, and certificate eligibility will appear in this library.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Access Code Verifier & Quick Unlock */}
                <form
                  onSubmit={(e) => void handleVerifyAccessCode(e)}
                  className="vrs-surface rounded-2xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-[#9A7412] dark:text-[#E8B93F]" />
                      <h2 className="font-display text-base font-bold text-[#11141B] dark:text-white">
                        Verify &amp; Unlock with Certificate Access Code
                      </h2>
                    </div>
                    {displayAccessCode && (
                      <button
                        type="button"
                        onClick={() => {
                          setVerifyCodeInput(displayAccessCode);
                          setVerifyStatus(null);
                        }}
                        className="text-xs font-bold text-[#9A7412] dark:text-[#E8B93F] hover:underline"
                      >
                        Auto-fill My Code ({displayAccessCode})
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Enter your 8-character Certificate Access Code to confirm authenticity against your Student ID ({displayStudentId}) and open your graduation credential.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      disabled={verifyCooldownMs > 0}
                      value={verifyCodeInput}
                      onChange={(e) => setVerifyCodeInput(e.target.value.toUpperCase())}
                      aria-label="Certificate Access Code"
                      placeholder="Enter Certificate Access Code (e.g. K9X4M2PQ)"
                      className="flex-1 h-10 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E8ECF1] dark:bg-[#0B0E11] font-mono-num text-base sm:text-xs uppercase tracking-wider focus:outline-none focus:border-[#E8B93F] disabled:opacity-60"
                    />
                    <button
                      type="submit"
                      disabled={verifyCooldownMs > 0}
                      className="vrs-btn-primary h-10 px-5 text-xs shrink-0"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {verifyCooldownMs > 0
                        ? `Wait ${formatCooldownTime(verifyCooldownMs)}`
                        : 'Verify Access Code'}
                    </button>
                  </div>
                  {verifyStatus && (
                    <div
                      className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 ${
                        verifyStatus.ok
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-[#047857] dark:text-[#22E6B8]'
                          : 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-300'
                      }`}
                    >
                      {verifyStatus.ok ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <span>{verifyStatus.message}</span>
                    </div>
                  )}
                </form>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {students.map((st) => {
                    const stCode = st.accessCode || localAccessCodes[st.id] || '';
                    return (
                      <div
                        key={st.id}
                        className="vrs-surface rounded-2xl p-6 flex flex-col justify-between space-y-5"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <div className="w-11 h-11 rounded-xl bg-[#E8B93F]/15 border border-[#E8B93F]/40 flex items-center justify-center shrink-0">
                                <Award className="w-5 h-5 text-[#9A7412] dark:text-[#E8B93F]" />
                              </div>
                              <div>
                                <span className="font-mono-num text-[11px] font-bold text-[#9A7412] dark:text-[#E8B93F] block">
                                  {st.id}
                                </span>
                                <h3 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                                  {st.certProgram || st.program}
                                </h3>
                              </div>
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                                st.certIssued
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-[#047857] dark:text-[#22E6B8]'
                                  : 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-[#E8B93F]'
                              }`}
                            >
                              {st.certIssued ? 'Issued' : 'Course In Progress'}
                            </span>
                          </div>

                          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 space-y-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400">Student ID</span>
                              <button
                                type="button"
                                onClick={() => handleCopy(st.id, `cert-sid-${st.id}`, 'Student ID')}
                                className="inline-flex items-center gap-1.5 font-mono-num font-bold text-[#9A7412] dark:text-[#E8B93F] hover:underline"
                              >
                                {st.id}
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                            {stCode && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-500 dark:text-slate-400">Access Code</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(stCode, `cert-code-${st.id}`, 'Access Code')}
                                  className="inline-flex items-center gap-1.5 font-mono-num font-bold text-[#047857] dark:text-[#22E6B8] hover:underline"
                                >
                                  {stCode}
                                  <Copy className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400">Recipient Name</span>
                              <span className="font-semibold text-[#11141B] dark:text-white">
                                {st.certLockedName || st.name}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400">Certificate No.</span>
                              <span className="font-mono-num font-bold text-[#11141B] dark:text-white">
                                {st.certIssued ? st.certNumber || `CERT-${st.id}` : 'Pending Graduation'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400">Issue Date</span>
                              <span className="font-mono-num text-[#11141B] dark:text-white">
                                {st.certIssued ? st.certDate || 'Verified' : '—'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-slate-500 dark:text-slate-400">Downloads Used</span>
                              <span className="font-mono-num font-bold text-[#047857] dark:text-[#22E6B8]">
                                {st.printsUsed} / 3
                              </span>
                            </div>
                          </div>
                        </div>

                        {st.certIssued ? (
                          <div className="flex flex-wrap gap-2.5">
                            <button
                              type="button"
                              onClick={() => {
                                setPreviewStudent(st);
                                setLockedNameInput(st.certLockedName || st.name);
                              }}
                              className="vrs-btn-primary flex-1 h-10 px-4 text-xs"
                            >
                              <Download className="w-4 h-4" />
                              Preview &amp; Download PNG
                            </button>
                          </div>
                        ) : (
                          <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-[#9A7412] dark:text-[#E8B93F] shrink-0" />
                            <span>
                              Complete your mentorship coursework and mentor evaluation to unlock official download.
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 3: TRANSACTION HISTORY TIMELINE */}
        {activeTab === 'transactions' && (
          <div className="space-y-5">
            {/* KPI Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="vrs-surface rounded-xl p-4">
                <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Total Account Activity
                </span>
                <div className="font-mono-num text-2xl font-extrabold text-[#11141B] dark:text-white mt-1">
                  {txCounts.total}
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {usdtOrders.length} USDT OTC · {enrollments.length} Enrollment payments
                </span>
              </div>
              <div className="vrs-surface rounded-xl p-4">
                <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Verified &amp; Completed
                </span>
                <div className="font-mono-num text-2xl font-extrabold text-[#047857] dark:text-[#22E6B8] mt-1">
                  {txCounts.done}
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Settled &amp; confirmed by desk
                </span>
              </div>
              <div className="vrs-surface rounded-xl p-4">
                <span className="font-mono-num text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Pending / Processing
                </span>
                <div className="font-mono-num text-2xl font-extrabold text-[#0369A1] dark:text-[#36D6FF] mt-1">
                  {txCounts.inFlight}
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Active desk review queue
                </span>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="vrs-surface rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { id: 'all', label: 'All Types' },
                    { id: 'usdt', label: 'USDT OTC' },
                    { id: 'enrollment', label: 'Enrollments' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTxType(t.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      txType === t.id
                        ? 'bg-[#E8B93F] text-[#080A0E]'
                        : 'bg-[#E8ECF1] dark:bg-[#0B0E11] text-slate-600 dark:text-slate-300 border border-black/10 dark:border-white/10'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}

                <select
                  value={txStatus}
                  onChange={(e) => setTxStatus(e.target.value as TxFilterStatus)}
                  aria-label="Filter transactions by status"
                  className="h-8 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E8ECF1] dark:bg-[#0B0E11] text-xs font-semibold focus:outline-none focus:border-[#E8B93F]"
                >
                  <option value="all">All Statuses</option>
                  <option value="pending">Pending / Awaiting Proof</option>
                  <option value="processing">Processing</option>
                  <option value="done">Verified / Completed</option>
                  <option value="declined">Declined</option>
                </select>
              </div>

              <div className="relative w-full lg:w-72">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={txSearch}
                  onChange={(e) => setTxSearch(e.target.value)}
                  aria-label="Search transactions by ID, reference, or program"
                  placeholder="Search ID, TxID, ref, or program..."
                  className="w-full h-9 pl-9 pr-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E8ECF1] dark:bg-[#0B0E11] text-xs focus:outline-none focus:border-[#E8B93F]"
                />
              </div>
            </div>

            {/* Chronological Timeline */}
            <div className="vrs-surface rounded-2xl p-5 sm:p-7">
              {filteredTransactions.length === 0 ? (
                <div className="py-10 text-center space-y-3">
                  <History className="w-8 h-8 text-slate-400 mx-auto" />
                  <p className="text-sm font-semibold text-[#11141B] dark:text-white">
                    No matching transactions found
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                    Your USDT Buy/Sell OTC trades and mentorship tuition payments will appear in this timeline as soon as you submit an order or enrollment.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('home', 'usdt')}
                      className="vrs-btn-secondary h-9 px-4 text-xs"
                    >
                      Open USDT Desk
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('enroll')}
                      className="vrs-btn-primary h-9 px-4 text-xs"
                    >
                      Enroll Now
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative space-y-5 before:content-[''] before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-px before:bg-black/10 dark:before:bg-white/10">
                  {filteredTransactions.map((tx) => {
                    const dotColor =
                      tx.statusBucket === 'done'
                        ? 'bg-emerald-500 dark:bg-[#22E6B8]'
                        : tx.statusBucket === 'processing'
                        ? 'bg-sky-500 dark:bg-[#36D6FF]'
                        : tx.statusBucket === 'declined'
                        ? 'bg-rose-500'
                        : 'bg-amber-500 dark:bg-[#E8B93F]';

                    const badgeCls =
                      tx.statusBucket === 'done'
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-[#047857] dark:text-[#22E6B8]'
                        : tx.statusBucket === 'processing'
                        ? 'border-sky-500/40 bg-sky-500/15 text-[#0369A1] dark:text-[#36D6FF]'
                        : tx.statusBucket === 'declined'
                        ? 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-[#E8B93F]';

                    return (
                      <div key={tx.key} className="relative pl-10">
                        {/* Timeline Marker */}
                        <span
                          aria-hidden="true"
                          className={`absolute left-[9px] top-4 w-3.5 h-3.5 rounded-full ring-4 ring-[#F3F5F8] dark:ring-[#12161B] ${dotColor}`}
                        />

                        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 sm:p-5 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono-num font-bold uppercase tracking-wider bg-black/5 dark:bg-white/10 text-slate-700 dark:text-slate-200">
                                  {tx.kind === 'usdt' ? (
                                    <ArrowLeftRight className="w-3 h-3 text-[#0369A1] dark:text-[#36D6FF]" />
                                  ) : (
                                    <GraduationCap className="w-3 h-3 text-[#9A7412] dark:text-[#E8B93F]" />
                                  )}
                                  {tx.kind === 'usdt' ? 'USDT OTC' : 'Enrollment Payment'}
                                </span>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${badgeCls}`}
                                >
                                  {tx.statusLabel}
                                </span>
                                <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                  {tx.dateFormatted}
                                </span>
                              </div>
                              <h3 className="font-display text-base font-bold text-[#11141B] dark:text-white">
                                {tx.title}
                              </h3>
                              <p className="text-xs text-slate-600 dark:text-slate-400 break-all">
                                {tx.subtitle}
                              </p>
                            </div>

                            <div className="text-left sm:text-right shrink-0">
                              <div className="font-mono-num text-base sm:text-lg font-extrabold text-[#11141B] dark:text-white">
                                {tx.amountPrimary}
                              </div>
                              <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                {tx.amountSecondary}
                              </div>
                            </div>
                          </div>

                          {/* Transaction Reference Numbers & Action Row */}
                          <div className="pt-3 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                            <div className="flex flex-wrap items-center gap-3 font-mono-num text-[11px]">
                              <button
                                type="button"
                                onClick={() => handleCopy(tx.id, `tx-id-${tx.key}`)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#12161B] hover:border-[#E8B93F] transition"
                                title="Copy Record ID"
                              >
                                <span className="text-slate-500">ID:</span>
                                <strong className="text-[#9A7412] dark:text-[#E8B93F]">{tx.id}</strong>
                                {copiedId === `tx-id-${tx.key}` ? (
                                  <Check className="w-3 h-3 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3 h-3 text-slate-400" />
                                )}
                              </button>

                              <button
                                type="button"
                                onClick={() => handleCopy(tx.refNumber, `tx-ref-${tx.key}`)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#12161B] hover:border-[#36D6FF] transition max-w-[260px]"
                                title="Copy Payment / Blockchain Reference"
                              >
                                <span className="text-slate-500 shrink-0">Ref:</span>
                                <strong className="truncate text-[#11141B] dark:text-slate-100">
                                  {tx.refNumber}
                                </strong>
                                {copiedId === `tx-ref-${tx.key}` ? (
                                  <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                                ) : (
                                  <Copy className="w-3 h-3 text-slate-400 shrink-0" />
                                )}
                              </button>

                              {tx.secondaryRef && (
                                <span className="text-[#047857] dark:text-[#22E6B8] font-semibold">
                                  {tx.secondaryRef}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {(tx.receipt || tx.receiptThumb) && (
                                <button
                                  type="button"
                                  onClick={() => setReceiptModalSrc(tx.receipt || tx.receiptThumb || null)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-black/15 dark:border-white/15 hover:border-[#E8B93F] text-[11px] font-semibold"
                                >
                                  <FileText className="w-3 h-3 text-[#9A7412] dark:text-[#E8B93F]" />
                                  View Receipt
                                </button>
                              )}
                              {tx.statusBucket !== 'done' && (
                                <button
                                  type="button"
                                  onClick={() => onNavigate('support')}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-black/15 dark:border-white/15 hover:border-[#22E6B8] text-[11px] font-semibold"
                                >
                                  <ExternalLink className="w-3 h-3 text-[#047857] dark:text-[#22E6B8]" />
                                  Support
                                </button>
                              )}
                            </div>
                          </div>

                          {tx.extraNote && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {tx.extraNote}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Certificate Preview & PNG Export Modal */}
      {previewStudent && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget && !certBusy) setPreviewStudent(null);
          }}
          className="fixed inset-0 z-[70] overflow-y-auto overscroll-contain bg-black/80 p-4 flex items-start sm:items-center justify-center"
        >
          <div className="my-auto max-h-[92dvh] overflow-y-auto overscroll-contain max-w-3xl w-full rounded-2xl border border-white/15 bg-[#F3F5F8] dark:bg-[#12161B] p-5 sm:p-7 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono-num text-[11px] font-bold uppercase tracking-[0.18em] text-[#9A7412] dark:text-[#E8B93F]">
                  Official Credential · {previewStudent.certNumber || `CERT-${previewStudent.id}`}
                </p>
                <h2 className="font-display text-xl font-bold text-[#11141B] dark:text-white mt-0.5">
                  {previewStudent.certProgram || previewStudent.program}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewStudent(null)}
                aria-label="Close certificate preview"
                className="vrs-btn-secondary w-9 h-9 !p-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl overflow-hidden border border-black/15 dark:border-white/15 bg-[#080A0E]">
              <canvas ref={certCanvasRef} className="w-full h-auto block" />
            </div>

            {previewStudent.printsUsed === 0 ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2.5 text-xs">
                <div className="font-bold text-amber-800 dark:text-[#E8B93F] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  Confirm Exact Name for Permanent Certificate Lock
                </div>
                <p className="text-slate-700 dark:text-slate-300">
                  Once you download your certificate for the first time, your recipient name locks across all 3 allowed downloads.
                </p>
                <input
                  type="text"
                  maxLength={60}
                  value={lockedNameInput}
                  onChange={(e) => setLockedNameInput(e.target.value)}
                  aria-label="Full Legal Name for Certificate"
                  placeholder="Full Legal Name"
                  className="w-full h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#080A0E] text-sm font-semibold focus:outline-none focus:border-[#E8B93F]"
                />
              </div>
            ) : (
              <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Locked Recipient Name: <strong>{previewStudent.certLockedName || previewStudent.name}</strong>
                </span>
                <span className="font-mono-num font-bold text-[#047857] dark:text-[#22E6B8]">
                  Downloads Used: {previewStudent.printsUsed} / 3
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setPreviewStudent(null)}
                className="vrs-btn-secondary h-10 px-4 text-xs"
              >
                Close
              </button>
              {previewStudent.printsUsed < 3 ? (
                <AnimatedActionButton
                  label={`Download Official PNG (${previewStudent.printsUsed}/3 used)`}
                  workingLabel="Preparing PNG..."
                  completedLabel="Downloaded PNG"
                  disabled={certBusy}
                  icon={<Download className="w-4 h-4" />}
                  onAction={handleDownloadCertificate}
                  className="h-10 px-5 text-xs"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewStudent(null);
                    onNavigate('support');
                  }}
                  className="vrs-btn-gold-outline h-10 px-5 text-xs"
                >
                  Download Limit Reached · Contact Support
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Receipt Preview Lightbox */}
      {receiptModalSrc && (() => {
        const checkedReceipt = safeReceiptUrl(receiptModalSrc);
        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setReceiptModalSrc(null);
            }}
            className="fixed inset-0 z-[70] overflow-y-auto overscroll-contain bg-black/80 p-4 flex items-start sm:items-center justify-center"
          >
            <div className="my-auto max-h-[90dvh] overflow-y-auto overscroll-contain max-w-lg w-full rounded-2xl border border-white/15 bg-[#F3F5F8] dark:bg-[#12161B] p-4 space-y-3 shadow-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#9A7412] dark:text-[#E8B93F]">
                  Submitted Payment Receipt
                </span>
                <button
                  type="button"
                  onClick={() => setReceiptModalSrc(null)}
                  aria-label="Close receipt modal"
                  className="vrs-btn-secondary w-8 h-8 !p-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {!checkedReceipt.valid ? (
                <div className="p-6 text-center text-xs text-rose-500">
                  Receipt attachment could not be verified as a safe image or PDF.
                </div>
              ) : checkedReceipt.isPdf ? (
                <div className="p-6 text-center space-y-3 text-xs">
                  <FileText className="w-10 h-10 text-[#9A7412] dark:text-[#E8B93F] mx-auto" />
                  <p>PDF payment proof is stored securely on this record.</p>
                  <AnimatedActionButton
                    label="Download PDF Receipt"
                    workingLabel="Preparing PDF..."
                    completedLabel="Downloaded PDF"
                    icon={<Download className="w-4 h-4" />}
                    onAction={() => {
                      const link = document.createElement('a');
                      link.href = checkedReceipt.url;
                      link.download = 'VRSTRADE-Receipt.pdf';
                      document.body.appendChild(link);
                      link.click();
                      link.remove();
                    }}
                    className="h-9 px-4 text-xs"
                  />
                </div>
              ) : (
                <img
                  src={checkedReceipt.url}
                  alt="Submitted payment receipt"
                  className="w-full max-h-[70dvh] object-contain rounded-lg border border-black/10 dark:border-white/10"
                />
              )}
            </div>
          </div>
        );
      })()}
    </section>
  );
};
