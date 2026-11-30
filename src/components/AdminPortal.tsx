import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  Briefcase,
  Check,
  CheckSquare,
  ChevronDown,
  ClipboardList,
  Eye,
  FileText,
  Image as ImageIcon,
  Lock,
  LogIn,
  MessageSquare,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Tag,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  CertConfig,
  Enrollment,
  HeroSlide,
  Lead,
  ManagedPortfolio,
  ManagedRequest,
  NewsPost,
  Review,
  SiteConfig,
  StaffAccount,
  StaffInvite,
  StaffMember,
  StaffTask,
  StudentRecord,
  SupportTicket,
  UsdtOrder,
} from '../types';
import { copyTextWithFallback } from '../utils/clipboard';
import { fmtDate, fmtGHS, fmtNGN, fmtUSD, safeReceiptUrl, sanitizeSummaryField } from '../utils/format';
import type { LiveFxSnapshot } from '../utils/fx';
import { AdminAnalyticsPanel } from './admin/AdminAnalyticsPanel';
import { AdminCertsPanel } from './admin/AdminCertsPanel';
import { AdminLedgerDesk } from './admin/AdminLedgerDesk';
import { AdminManagedUsdtPanel } from './admin/AdminManagedUsdtPanel';
import { AdminOperationsPanel } from './admin/AdminOperationsPanel';
import { AdminPromotionsPanel } from './admin/AdminPromotionsPanel';
import { AdminSettingsPanel } from './admin/AdminSettingsPanel';

interface AdminPortalProps {
  user: User | null;
  isAdmin: boolean;
  cloudSyncActive?: boolean;
  staffMember: StaffMember | null;
  staffAccountSession?: StaffAccount | null;
  previewMode?: boolean;
  onSignIn?: () => void;
  cfg: SiteConfig;
  effectiveCfg: SiteConfig;
  liveFx: LiveFxSnapshot | null;
  onRefreshLiveFx: () => Promise<void>;
  enrollments: Enrollment[];
  students: StudentRecord[];
  usdtOrders: UsdtOrder[];
  managedRequests: ManagedRequest[];
  managedPortfolios: ManagedPortfolio[];
  tickets: SupportTicket[];
  reviews: Review[];
  news: NewsPost[];
  leads: Lead[];
  heroSlides: HeroSlide[];
  staffInvites: StaffInvite[];
  staffMembers: StaffMember[];
  staffAccounts?: StaffAccount[];
  staffTasks: StaffTask[];
  onPreviewUpdateCfg?: (nextCfg: SiteConfig) => void;
  onLockPortal?: () => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

type WorkspaceId =
  | 'tasks'
  | 'ledger'
  | 'certs'
  | 'managed'
  | 'usdt'
  | 'analytics'
  | 'support'
  | 'news'
  | 'hero'
  | 'promotions'
  | 'staff'
  | 'settings';

export const AdminPortal: React.FC<AdminPortalProps> = ({
  user,
  isAdmin,
  cloudSyncActive = true,
  staffMember,
  staffAccountSession = null,
  previewMode = false,
  onSignIn,
  cfg,
  effectiveCfg,
  liveFx,
  onRefreshLiveFx,
  enrollments,
  students,
  usdtOrders,
  managedRequests,
  managedPortfolios,
  tickets,
  reviews,
  news,
  leads,
  heroSlides,
  staffInvites,
  staffMembers,
  staffAccounts = [],
  staffTasks,
  onPreviewUpdateCfg,
  onLockPortal,
  onToast,
}) => {
  const effectiveAdmin = previewMode || isAdmin;
  const safeWriteMode = previewMode || (effectiveAdmin && !cloudSyncActive);
  const isGoogleStaff = Boolean(!effectiveAdmin && staffMember?.active);
  const isStaffIdSession = Boolean(!effectiveAdmin && !isGoogleStaff && staffAccountSession?.active);
  const canApprovals = effectiveAdmin || Boolean(isGoogleStaff && staffMember?.perms?.approvals);
  const canManaged = effectiveAdmin || Boolean(isGoogleStaff && staffMember?.perms?.managed);
  const canUsdt = effectiveAdmin || Boolean(isGoogleStaff && staffMember?.perms?.usdt);
  const canSupport = effectiveAdmin || Boolean(isGoogleStaff && staffMember?.perms?.support);
  const canNews = effectiveAdmin || Boolean(isGoogleStaff && staffMember?.perms?.news);

  const pendingEnrollCount = enrollments.filter((e) => e.status === 'pending').length;
  const pendingManagedCount = managedRequests.filter((r) => r.status === 'pending').length;
  const pendingUsdtCount = usdtOrders.filter(
    (o) => o.status === 'pending' || o.status === 'processing'
  ).length;
  const pendingSupportCount =
    tickets.filter((t) => t.status === 'open').length +
    reviews.filter((r) => r.status === 'pending').length;

  const myTasks = useMemo(() => {
    if (isStaffIdSession && staffAccountSession) {
      return staffTasks.filter(
        (t) =>
          t.assigneeStaffId === staffAccountSession.staffId ||
          t.assigneeUid === staffAccountSession.staffId ||
          (user?.uid ? t.assigneeUid === user.uid : false)
      );
    }
    if (user?.uid) {
      return staffTasks.filter((t) => t.assigneeUid === user.uid);
    }
    return [];
  }, [staffTasks, isStaffIdSession, staffAccountSession, user?.uid]);

  const openMyTasksCount = myTasks.filter((t) => !t.done).length;

  const navItems: {
    id: WorkspaceId;
    label: string;
    desc: string;
    icon: React.FC<{ className?: string }>;
    allowed: boolean;
    badge?: number;
  }[] = [
    {
      id: 'tasks',
      label: 'My Tasks',
      desc: 'Assigned operational checklist, status updates & Share Task',
      icon: CheckSquare,
      allowed: !effectiveAdmin && (isStaffIdSession || isGoogleStaff || myTasks.length > 0),
      badge: openMyTasksCount,
    },
    {
      id: 'ledger',
      label: 'Enrollments & Ledger',
      desc: 'Tuition receipts, approvals & Student IDs',
      icon: FileText,
      allowed: canApprovals,
      badge: pendingEnrollCount,
    },
    {
      id: 'certs',
      label: 'Certificates & IDs',
      desc: 'Issue certificates & print allowances',
      icon: Award,
      allowed: canApprovals,
    },
    {
      id: 'managed',
      label: 'Managed Accounts',
      desc: 'Client capital, equity & custom splits',
      icon: Briefcase,
      allowed: canManaged,
      badge: pendingManagedCount,
    },
    {
      id: 'usdt',
      label: 'USDT Desk',
      desc: 'Buy/sell crypto orders & payout ETAs',
      icon: ArrowLeftRight,
      allowed: canUsdt,
      badge: pendingUsdtCount,
    },
    {
      id: 'analytics',
      label: 'Analytics',
      desc: '30-day enrollment counts & USDT volume trends',
      icon: BarChart3,
      allowed: canApprovals || canUsdt,
    },
    {
      id: 'support',
      label: 'Inbox & Reviews',
      desc: 'Support tickets & testimony approvals',
      icon: MessageSquare,
      allowed: canSupport,
      badge: pendingSupportCount,
    },
    {
      id: 'news',
      label: 'News Posts',
      desc: 'Academy briefings & pinned notices',
      icon: Newspaper,
      allowed: canNews,
    },
    {
      id: 'hero',
      label: 'Hero Slideshow',
      desc: 'Banner photos, headline copy & contrast',
      icon: ImageIcon,
      allowed: effectiveAdmin,
    },
    {
      id: 'promotions',
      label: 'Promotions',
      desc: 'Discount promo codes & expiration dates',
      icon: Tag,
      allowed: effectiveAdmin,
      badge: (cfg.promotions || []).filter(
        (p) => p.active && (!p.expiresAt || Date.parse(p.expiresAt) > Date.now())
      ).length,
    },
    {
      id: 'staff',
      label: 'Staff & Tasks',
      desc: 'Team invites, desk roles & checklists',
      icon: Users,
      allowed: effectiveAdmin,
    },
    {
      id: 'settings',
      label: 'Site Settings',
      desc: 'Rates, wallets, programs & visibility',
      icon: Settings,
      allowed: effectiveAdmin,
    },
  ];

  const allowedItems = navItems.filter((n) => n.allowed);
  const [workspace, setWorkspace] = useState<WorkspaceId>(allowedItems[0]?.id || 'ledger');
  const [myTaskFilter, setMyTaskFilter] = useState<'all' | 'open' | 'done'>('all');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [deskMenuOpen, setDeskMenuOpen] = useState(false);
  const deskMenuRef = useRef<HTMLDivElement>(null);
  const [settingsSub, setSettingsSub] = useState<
    'programs' | 'payments' | 'managed' | 'mentor' | 'faqs' | 'contact' | 'visibility'
  >('programs');
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [adminSearch, setAdminSearch] = useState('');
  const [exportCopied, setExportCopied] = useState(false);
  const [sharedMyTaskId, setSharedMyTaskId] = useState('');

  useEffect(() => {
    if (allowedItems.length > 0 && !allowedItems.some((item) => item.id === workspace)) {
      setWorkspace(allowedItems[0].id);
    }
  }, [allowedItems, workspace]);

  const normalizedSearch = adminSearch.trim().toLowerCase();

  const filteredEnrollments = useMemo(() => {
    if (!normalizedSearch) return enrollments;
    return enrollments.filter((e) =>
      [e.name, e.id, e.studentId, e.email, e.whatsapp, e.phone2, e.txn, e.className]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(normalizedSearch))
    );
  }, [enrollments, normalizedSearch]);

  const filteredStudents = useMemo(() => {
    if (!normalizedSearch) return students;
    return students.filter((s) =>
      [s.name, s.id, s.email, s.program, s.certNumber]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(normalizedSearch))
    );
  }, [students, normalizedSearch]);

  const filteredUsdtOrders = useMemo(() => {
    if (!normalizedSearch) return usdtOrders;
    return usdtOrders.filter((o) =>
      [o.name, o.id, o.email, o.whatsapp, o.txn, o.wallet, o.payout, o.network]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(normalizedSearch))
    );
  }, [usdtOrders, normalizedSearch]);

  const filteredManagedRequests = useMemo(() => {
    if (!normalizedSearch) return managedRequests;
    return managedRequests.filter((r) =>
      [r.name, r.uid, r.email, r.whatsapp, r.txn, r.payMethod]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(normalizedSearch))
    );
  }, [managedRequests, normalizedSearch]);

  const filteredManagedPortfolios = useMemo(() => {
    if (!normalizedSearch) return managedPortfolios;
    return managedPortfolios.filter((p) =>
      [p.name, p.uid, p.whatsapp]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(normalizedSearch))
    );
  }, [managedPortfolios, normalizedSearch]);

  const totalAum = useMemo(
    () => managedPortfolios.reduce((sum, p) => sum + Number(p.equity || 0), 0),
    [managedPortfolios]
  );

  useEffect(() => {
    if (!deskMenuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (deskMenuRef.current && !deskMenuRef.current.contains(e.target as Node)) {
        setDeskMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDeskMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [deskMenuOpen]);

  const saveSiteConfig = async (nextCfg: SiteConfig) => {
    if (safeWriteMode) {
      onPreviewUpdateCfg?.(nextCfg);
      onToast(
        previewMode
          ? 'Preview mode: Site settings applied locally. Sign in as Owner to publish to Firebase.'
          : `Owner session: Settings updated locally. Enable Email/Password auth in Firebase Console for ${ADMIN_EMAIL} to persist live.`
      );
      return;
    }
    try {
      await setDoc(doc(db, 'siteConfig', 'main'), {
        ...nextCfg,
        updatedAt: serverTimestamp(),
      });
      onToast('Site configuration published.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'siteConfig/main');
    }
  };

  const saveCertCfg = async (cert: CertConfig) => {
    await saveSiteConfig({ ...cfg, cert });
  };

  const saveHeroCopy = async (hero: SiteConfig['hero']) => {
    await saveSiteConfig({ ...cfg, hero });
  };

  const toggleMyTask = async (task: StaffTask) => {
    if (safeWriteMode) {
      onToast('Owner standby mode: Task status toggled locally.');
      return;
    }
    try {
      await updateDoc(doc(db, 'staffTasks', task.id), {
        done: !task.done,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staffTasks/${task.id}`);
    }
  };

  const handleShareMyTask = async (task: StaffTask) => {
    const prioLabel = (task.priority || 'medium').toUpperCase();
    const statusLabel = task.done ? 'Completed' : 'Open';
    const lines = [
      'VRSTRADE Staff Task',
      `Priority: ${prioLabel}`,
      `Status: ${statusLabel}`,
      `Title: ${sanitizeSummaryField(task.title, 180)}`,
      ...(task.detail?.trim() ? [`Description: ${sanitizeSummaryField(task.detail, 500)}`] : []),
      ...(task.due?.trim() ? [`Due: ${sanitizeSummaryField(task.due, 80)}`] : []),
    ];
    const ok = await copyTextWithFallback(lines.join('\n'));
    if (ok) {
      setSharedMyTaskId(task.id);
      onToast('Task summary copied ✓');
      window.setTimeout(() => {
        setSharedMyTaskId((curr) => (curr === task.id ? '' : curr));
      }, 1800);
    } else {
      onToast('Unable to copy automatically — please copy manually.', 'err');
    }
  };

  const handleExportSummary = async () => {
    const totalMatches =
      (canApprovals ? filteredEnrollments.length + filteredStudents.length : 0) +
      (canUsdt ? filteredUsdtOrders.length : 0) +
      (canManaged ? filteredManagedRequests.length + filteredManagedPortfolios.length : 0);

    if (totalMatches === 0) {
      onToast('No matching records found to export.', 'err');
      return;
    }

    const f = sanitizeSummaryField;
    const lines: string[] = [
      'VRSTRADE Taahoomaa38@. SUMMARY',
      `Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
      `Filter: ${adminSearch.trim() ? `"${f(adminSearch, 80)}"` : 'All Records'}`,
      `Matching Records: ${totalMatches}`,
      '',
    ];

    if (canApprovals && filteredEnrollments.length > 0) {
      lines.push(`=== ENROLLMENTS (${filteredEnrollments.length}) ===`);
      filteredEnrollments.forEach((e, idx) => {
        const feeText = e.amountGHS
          ? fmtGHS(e.amountGHS)
          : e.amountNGN
          ? fmtNGN(e.amountNGN)
          : fmtUSD(e.amountUSD || 0);
        lines.push(
          `${idx + 1}. ${f(e.name)} | ${f(e.className)} | ${f(e.status.toUpperCase())} | ${feeText} | Ref: ${f(e.txn || 'N/A')} | ID: ${f(e.id)}${e.studentId ? ` | Student: ${f(e.studentId)}` : ''} | Phone: ${f(e.whatsapp || 'N/A')} | Email: ${f(e.email || 'N/A')}`
        );
      });
      lines.push('');
    }

    if (canUsdt && filteredUsdtOrders.length > 0) {
      lines.push(`=== USDT DESK ORDERS (${filteredUsdtOrders.length}) ===`);
      filteredUsdtOrders.forEach((o, idx) => {
        const dest = o.side === 'buy' ? `Wallet: ${f(o.wallet || 'N/A')}` : `Payout: ${f(o.payout || 'N/A')}`;
        lines.push(
          `${idx + 1}. [${f(o.side.toUpperCase())}] ${f(o.name)} | ${o.amount} USDT (${f(o.network)}) | ${f(o.status.toUpperCase())} | ${dest} | Order: ${f(o.id)} | Phone: ${f(o.whatsapp || 'N/A')} | Email: ${f(o.email || 'N/A')}`
        );
      });
      lines.push('');
    }

    if (canApprovals && filteredStudents.length > 0) {
      lines.push(`=== STUDENTS & CERTIFICATES (${filteredStudents.length}) ===`);
      filteredStudents.forEach((s, idx) => {
        lines.push(
          `${idx + 1}. ${f(s.name)} | ID: ${f(s.id)} | Code: ${f(s.accessCode || 'N/A')} | Program: ${f(s.program || 'N/A')} | Cert: ${s.certIssued ? f(s.certNumber || 'Issued') : 'Not Issued'} | Email: ${f(s.email || 'N/A')}`
        );
      });
      lines.push('');
    }

    if (canManaged && (filteredManagedRequests.length > 0 || filteredManagedPortfolios.length > 0)) {
      lines.push(
        `=== ACCOUNT MANAGEMENT (${filteredManagedRequests.length} Requests, ${filteredManagedPortfolios.length} Portfolios) ===`
      );
      filteredManagedRequests.forEach((r, idx) => {
        lines.push(
          `Request ${idx + 1}. ${f(r.name)} | ${f(r.status.toUpperCase())} | Capital: ${fmtUSD(r.capital || 0)} | Method: ${f(r.payMethod || 'N/A')} | Ref: ${f(r.txn || 'N/A')} | UID: ${f(r.uid)} | Phone: ${f(r.whatsapp || 'N/A')} | Email: ${f(r.email || 'N/A')}`
        );
      });
      filteredManagedPortfolios.forEach((p, idx) => {
        const net = Number(p.equity || 0) - Number(p.capital || 0);
        lines.push(
          `Portfolio ${idx + 1}. ${f(p.name)} | Equity: ${fmtUSD(p.equity || 0)} | Capital: ${fmtUSD(p.capital || 0)} | Net: ${net >= 0 ? '+' : ''}${fmtUSD(net)} | UID: ${f(p.uid)} | Phone: ${f(p.whatsapp || 'N/A')} | Updated: ${fmtDate(p.updatedAt)}`
        );
      });
      lines.push('');
    }

    const ok = await copyTextWithFallback(lines.join('\n').trim());
    if (ok) {
      setExportCopied(true);
      onToast('Filtered summary copied ✓');
      window.setTimeout(() => setExportCopied(false), 1800);
    } else {
      onToast('Unable to copy summary automatically.', 'err');
    }
  };

  if (allowedItems.length === 0) {
    return (
      <section className="py-16 max-w-xl mx-auto px-4 text-center">
        <p className="text-sm text-slate-500">
          Your staff account is active, but no operational desks are currently assigned.
        </p>
      </section>
    );
  }

  const currentItem = allowedItems.find((i) => i.id === workspace) || allowedItems[0];
  const CurrentIcon = currentItem.icon;

  const summaryMetrics = [
    canApprovals && {
      id: 'ledger' as WorkspaceId,
      label: 'Pending Tuition',
      value: pendingEnrollCount,
      hint: `${enrollments.length} total records`,
    },
    canManaged && {
      id: 'managed' as WorkspaceId,
      label: 'Managed Requests',
      value: pendingManagedCount,
      hint: `${managedPortfolios.length} funds · ${fmtUSD(totalAum)}`,
    },
    canUsdt && {
      id: 'usdt' as WorkspaceId,
      label: 'Open USDT Orders',
      value: pendingUsdtCount,
      hint: `${usdtOrders.length} total trades`,
    },
    canSupport && {
      id: 'support' as WorkspaceId,
      label: 'Inbox & Reviews',
      value: pendingSupportCount,
      hint: `${tickets.length} tickets · ${reviews.length} reviews`,
    },
  ].filter(Boolean) as { id: WorkspaceId; label: string; value: number; hint: string }[];

  return (
    <section className="py-8 sm:py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        {previewMode && (
          <div className="vrs-glass rounded-2xl border-[#D4AF37]/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              <Eye className="w-4 h-4 vrs-accent-gold shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#11141B] dark:text-white block">
                  {user?.email
                    ? `Taahoomaa38@. Preview · Signed in as ${user.email}`
                    : 'Taahoomaa38@. Preview Mode'}
                </span>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">
                  {user?.email
                    ? 'Inspecting sample operations data. Sign in with the authorized Owner account to publish changes live.'
                    : 'Explore the Bento dashboard, collapsible glass sidebar, and live balance line chart before publishing.'}
                </p>
              </div>
            </div>
            {onSignIn && (
              <button
                type="button"
                onClick={onSignIn}
                className="vrs-btn-primary h-9 px-4 text-xs shrink-0 self-start sm:self-center"
              >
                <LogIn className="w-3.5 h-3.5" />
                {user?.email ? 'Switch to Owner Account' : 'Sign In as Owner'}
              </button>
            )}
          </div>
        )}

        {!previewMode && effectiveAdmin && !cloudSyncActive && (
          <div className="vrs-glass rounded-2xl border-[#D4AF37]/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 vrs-accent-gold shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[#11141B] dark:text-white block">
                  Owner Workspace Unlocked ({ADMIN_EMAIL})
                </span>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                  Full administrative access is open without Google popups. To enable live Cloud Firestore reads and writes with your Admin Password, enable the Email/Password sign-in provider in Firebase Authentication for {ADMIN_EMAIL} (marked verified) with your master password.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Top Command Header & Mobile Glassy Desk Switcher */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-black/10 dark:border-white/10 pb-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.2em] vrs-accent-gold">
              <ShieldCheck className="w-4 h-4" />
              {previewMode
                ? 'Taahoomaa38@. · Preview'
                : isAdmin
                ? 'Taahoomaa38@. · Owner Workspace'
                : isStaffIdSession && staffAccountSession
                ? `Taahoomaa38@. · ${staffAccountSession.role} (${staffAccountSession.staffId})`
                : `Taahoomaa38@. · ${staffMember?.role || 'Staff'} Workspace`}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#11141B] dark:text-white mt-1 [text-wrap:balance]">
              Taahoomaa38@. Management Portal
            </h1>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
            {onLockPortal && (
              <button
                type="button"
                onClick={onLockPortal}
                title="Lock Taahoomaa38@. workspace"
                className="vrs-btn-secondary h-11 px-3.5 text-xs shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-[#9A7412] dark:text-[#D4AF37]" />
                <span>Lock</span>
              </button>
            )}
            <div ref={deskMenuRef} className="relative w-full sm:w-[290px]">
              <button
                type="button"
                id="admin-desk-switcher"
                aria-haspopup="listbox"
                aria-expanded={deskMenuOpen}
                onClick={() => setDeskMenuOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                  deskMenuOpen
                    ? 'vrs-glass border-[#D4AF37] shadow-lg'
                    : 'border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] hover:border-[#D4AF37]/70'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center shrink-0">
                    <CurrentIcon className="w-4 h-4 vrs-accent-gold" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[10px] font-mono-num uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                      Active Desk
                    </span>
                    <span className="block text-sm font-bold text-[#11141B] dark:text-white truncate">
                      {currentItem.label}
                    </span>
                  </span>
                </span>

                <span className="flex items-center gap-2 shrink-0">
                  {typeof currentItem.badge === 'number' && currentItem.badge > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#D4AF37] text-[#090B0E] font-mono-num text-[11px] font-extrabold leading-none">
                      {currentItem.badge}
                    </span>
                  )}
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                      deskMenuOpen ? 'rotate-180 vrs-accent-gold' : ''
                    }`}
                  />
                </span>
              </button>

              {deskMenuOpen && (
                <div
                  role="listbox"
                  aria-labelledby="admin-desk-switcher"
                  className="absolute right-0 left-0 mt-2 z-50 rounded-2xl vrs-popover-surface border-[#D4AF37]/40 shadow-2xl overflow-hidden"
                >
                  <div className="px-4 py-2.5 border-b border-black/10 dark:border-white/10 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                    <span>Switch Workspace</span>
                    <span className="font-mono-num vrs-accent-gold">{allowedItems.length} Desks</span>
                  </div>

                  <div className="max-h-[60vh] overflow-y-auto p-1.5 space-y-0.5">
                    {allowedItems.map((item) => {
                      const Icon = item.icon;
                      const active = workspace === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => {
                            setWorkspace(item.id);
                            setDeskMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                            active
                              ? 'bg-[#D4AF37]/14 border border-[#D4AF37]/40'
                              : 'border border-transparent hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                          }`}
                        >
                          <span className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border ${
                                active
                                  ? 'bg-[#D4AF37] text-[#090B0E] border-[#D4AF37]'
                                  : 'bg-[#E9ECF1] dark:bg-[#181E27] text-slate-600 dark:text-slate-300 border-black/10 dark:border-white/10'
                              }`}
                            >
                              <Icon className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span
                                className={`block text-xs font-bold truncate ${
                                  active ? 'vrs-accent-gold' : 'text-[#11141B] dark:text-white'
                                }`}
                              >
                                {item.label}
                              </span>
                              <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                {item.desc}
                              </span>
                            </span>
                          </span>

                          <span className="flex items-center gap-2 shrink-0">
                            {typeof item.badge === 'number' && item.badge > 0 && (
                              <span
                                className={`px-2 py-0.5 rounded-full font-mono-num text-[10px] font-bold leading-none ${
                                  active
                                    ? 'bg-[#D4AF37] text-[#090B0E]'
                                    : 'bg-[#D4AF37]/15 vrs-accent-gold'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                            {active && <Check className="w-4 h-4 vrs-accent-gold" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Admin Real-Time Search Bar (shown when user holds customer desk clearances) */}
        {(canApprovals || canUsdt || canManaged || canSupport) && (
          <div className="vrs-surface rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              <input
                type="search"
                value={adminSearch}
                onChange={(e) => setAdminSearch(e.target.value)}
                placeholder="Search enrollments, USDT orders, students, or managed requests by name, ID, email, or phone..."
                aria-label="Filter Taahoomaa38@. records by name, reference ID, email, or phone"
                className="w-full h-10 pl-10 pr-10 rounded-xl border border-black/12 dark:border-white/12 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs sm:text-sm text-[#11141B] dark:text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
              />
              {adminSearch && (
                <button
                  type="button"
                  onClick={() => setAdminSearch('')}
                  aria-label="Clear search"
                  title="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#11141B] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {normalizedSearch && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-num">
                  {canApprovals && (
                    <button
                      type="button"
                      onClick={() => setWorkspace('ledger')}
                      className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] hover:border-[#D4AF37]/60 transition-colors"
                    >
                      Enrollments: <strong className="vrs-accent-gold">{filteredEnrollments.length}</strong>
                    </button>
                  )}
                  {canUsdt && (
                    <button
                      type="button"
                      onClick={() => setWorkspace('usdt')}
                      className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] hover:border-[#D4AF37]/60 transition-colors"
                    >
                      USDT: <strong className="vrs-accent-gold">{filteredUsdtOrders.length}</strong>
                    </button>
                  )}
                  {canManaged && (
                    <button
                      type="button"
                      onClick={() => setWorkspace('managed')}
                      className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] hover:border-[#D4AF37]/60 transition-colors"
                    >
                      Managed: <strong className="vrs-accent-gold">{filteredManagedRequests.length + filteredManagedPortfolios.length}</strong>
                    </button>
                  )}
                  {canApprovals && (
                    <button
                      type="button"
                      onClick={() => setWorkspace('certs')}
                      className="px-2.5 py-1 rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] hover:border-[#D4AF37]/60 transition-colors"
                    >
                      Students: <strong className="vrs-accent-gold">{filteredStudents.length}</strong>
                    </button>
                  )}
                </div>
              )}
              {(canApprovals || canUsdt || canManaged) && (
                <button
                  type="button"
                  onClick={() => void handleExportSummary()}
                  className={`inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                    exportCopied
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-[#D4AF37]/45 bg-[#D4AF37]/12 text-[#8C6400] dark:text-[#F5D061] hover:bg-[#D4AF37]/20'
                  }`}
                  title="Copy clean summary of current search results"
                >
                  {exportCopied ? <Check className="w-3.5 h-3.5" /> : <ClipboardList className="w-3.5 h-3.5" />}
                  {exportCopied ? 'Copied ✓' : 'Export Summary'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Clean Bento Overview Grid: KPI Strip */}
        {summaryMetrics.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {summaryMetrics.map((m) => {
              const isSelected = workspace === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setWorkspace(m.id)}
                  className={`text-left rounded-2xl border p-4 flex flex-col justify-between transition-all focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                    isSelected
                      ? 'border-[#D4AF37]/65 bg-[#D4AF37]/10 shadow-sm'
                      : 'vrs-surface hover:border-[#D4AF37]/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                      {m.label}
                    </span>
                    {m.value > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#D4AF37]/18 vrs-accent-gold font-mono-num text-[10px] font-bold leading-none">
                        Queue
                      </span>
                    )}
                  </div>
                  <div className="font-mono-num text-2xl sm:text-3xl font-extrabold text-[#11141B] dark:text-white mt-2">
                    {m.value}
                  </div>
                  <span className="block font-mono-num text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                    {m.hint}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Staff Assigned Tasks Banner (when viewing another desk) */}
        {myTasks.length > 0 && workspace !== 'tasks' && (
          <div className="vrs-surface rounded-2xl border-[#D4AF37]/40 p-4 space-y-2 text-xs">
            <div className="font-bold flex items-center gap-1.5 vrs-accent-gold">
              <CheckSquare className="w-4 h-4" /> Your Assigned Operational Tasks
            </div>
            <div className="flex flex-wrap gap-2">
              {myTasks.map((tk) => {
                const prio = tk.priority || 'medium';
                const prioLabel = prio === 'high' ? 'High' : prio === 'low' ? 'Low' : 'Medium';
                const prioClass =
                  prio === 'high'
                    ? 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                    : prio === 'low'
                    ? 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                    : 'border-amber-500/40 bg-amber-500/14 text-amber-800 dark:text-amber-300';
                const isShared = sharedMyTaskId === tk.id;
                return (
                  <div
                    key={tk.id}
                    className={`inline-flex items-center gap-1.5 min-h-[34px] pl-2.5 pr-1.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                      tk.done
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-slate-400'
                        : 'border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void toggleMyTask(tk)}
                      className={`inline-flex items-center gap-2 text-left cursor-pointer ${
                        tk.done ? 'line-through text-slate-400' : 'hover:text-[#D4AF37]'
                      }`}
                    >
                      <span className={`px-1.5 py-0.5 rounded border font-mono-num text-[10px] font-bold uppercase leading-none ${prioClass}`}>
                        {prioLabel}
                      </span>
                      <span>
                        {tk.title} {tk.due ? `· ${tk.due}` : ''}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareMyTask(tk)}
                      aria-label={`Share task ${tk.title}`}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold cursor-pointer transition-colors ${
                        isShared
                          ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-black/12 dark:border-white/12 bg-white/60 dark:bg-white/5 hover:border-[#D4AF37]/60 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {isShared ? <Check className="w-2.5 h-2.5" /> : <Share2 className="w-2.5 h-2.5" />}
                      {isShared ? 'Copied ✓' : 'Share'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Glassy Collapsible Sidebar / Icon Rail + Active Bento Workspace */}
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          <aside
            aria-label="Operations Glassy Sidebar"
            className={`hidden lg:flex flex-col sticky top-20 shrink-0 vrs-glass rounded-2xl p-2 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              sidebarCollapsed ? 'w-[76px]' : 'w-[270px]'
            }`}
          >
            <div
              className={`flex items-center ${
                sidebarCollapsed ? 'justify-center px-1' : 'justify-between px-2.5'
              } py-2 mb-1 border-b border-black/10 dark:border-white/10`}
            >
              {!sidebarCollapsed && (
                <span className="text-[10px] font-mono-num font-bold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                  Operations Rail
                </span>
              )}
              <button
                type="button"
                onClick={() => setSidebarCollapsed((c) => !c)}
                aria-label={sidebarCollapsed ? 'Expand operations sidebar' : 'Collapse sidebar to icon rail'}
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse to icon rail'}
                className="w-7 h-7 rounded-lg border border-black/10 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.04] hover:border-[#D4AF37]/60 flex items-center justify-center text-slate-600 dark:text-slate-300 transition-colors"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="w-3.5 h-3.5" />
                ) : (
                  <PanelLeftClose className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            <nav aria-label="Taahoomaa38@. sections" className="space-y-1">
              {allowedItems.map((item) => {
                const Icon = item.icon;
                const active = workspace === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    title={sidebarCollapsed ? `${item.label}${item.badge ? ` (${item.badge})` : ''}` : undefined}
                    onClick={() => setWorkspace(item.id)}
                    className={`relative w-full flex items-center ${
                      sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'justify-between gap-2.5 px-3 py-2.5'
                    } rounded-xl text-xs font-semibold text-left border transition-all duration-150 ${
                      active
                        ? 'bg-[#D4AF37]/16 vrs-accent-gold border-[#D4AF37]/45 shadow-[0_1px_0_rgba(255,255,255,0.22)_inset]'
                        : 'border-transparent text-slate-700 dark:text-slate-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:border-black/10 dark:hover:border-white/10'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'vrs-accent-gold' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span
                        className={`rounded-full bg-[#D4AF37]/22 vrs-accent-gold font-mono-num text-[10px] font-bold leading-none ${
                          sidebarCollapsed
                            ? 'absolute top-1 right-1 px-1.5 py-0.5'
                            : 'px-1.5 py-0.5 shrink-0'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          <div className="flex-1 min-w-0 w-full space-y-5">
            {currentItem && workspace !== 'settings' && (
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-black/10 dark:border-white/10">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white flex items-center gap-2">
                    <currentItem.icon className="w-4 h-4 vrs-accent-gold" />
                    {currentItem.label}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {currentItem.desc}
                  </p>
                </div>
                {typeof currentItem.badge === 'number' && currentItem.badge > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-[#D4AF37]/15 vrs-accent-gold font-mono-num text-[11px] font-bold">
                    {currentItem.badge} Pending
                  </span>
                )}
              </div>
            )}

            {workspace === 'tasks' && (
              <div className="space-y-5 text-xs">
                {/* Staff Identity Summary Card */}
                {(staffAccountSession || staffMember) && (
                  <div className="vrs-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-[#D4AF37]/35">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 font-display text-base font-bold text-[#11141B] dark:text-white">
                          <UserCheck className="w-4 h-4 text-[#D4AF37]" />
                          {staffAccountSession?.name || staffMember?.name}
                        </span>
                        {staffAccountSession?.staffId && (
                          <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/40 font-mono-num text-[11px] font-extrabold text-[#8E6B0C] dark:text-[#F3CE68]">
                            {staffAccountSession.staffId}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 font-mono-num text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                          Active Staff
                        </span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300">
                        Role: <strong className="text-[#11141B] dark:text-white">{staffAccountSession?.role || staffMember?.role || 'Staff'}</strong>
                        {staffAccountSession && (
                          <span>
                            {' · '}
                            Clearances:{' '}
                            {(['approvals', 'usdt', 'managed', 'support', 'news'] as const)
                              .filter((k) => Boolean(staffAccountSession.perms?.[k]))
                              .map((k) => k.toUpperCase())
                              .join(', ') || 'Assigned Tasks Desk'}
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 font-mono-num shrink-0">
                      <div className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] text-center">
                        <div className="text-base font-extrabold text-[#9A7412] dark:text-[#F3CE68]">
                          {openMyTasksCount}
                        </div>
                        <div className="text-[10px] uppercase text-slate-500">Open</div>
                      </div>
                      <div className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] text-center">
                        <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                          {myTasks.length - openMyTasksCount}
                        </div>
                        <div className="text-[10px] uppercase text-slate-500">Completed</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Prominent Assigned Tasks Board */}
                <div className="vrs-surface rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/10 dark:border-white/10 pb-3">
                    <div className="flex items-center gap-2 font-display text-base font-bold text-[#11141B] dark:text-white">
                      <CheckSquare className="w-4 h-4 text-[#D4AF37]" />
                      Assigned Tasks ({myTasks.length})
                    </div>
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E]">
                      {(['all', 'open', 'done'] as const).map((tab) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => setMyTaskFilter(tab)}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold capitalize cursor-pointer transition-colors ${
                            myTaskFilter === tab
                              ? 'bg-[#D4AF37] text-[#090B0E]'
                              : 'text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
                          }`}
                        >
                          {tab === 'done' ? 'Completed' : tab}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(() => {
                    const visible = myTasks
                      .filter((t) =>
                        myTaskFilter === 'open' ? !t.done : myTaskFilter === 'done' ? t.done : true
                      )
                      .sort((a, b) => Number(a.done) - Number(b.done));
                    if (visible.length === 0) {
                      return (
                        <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E9ECF1]/60 dark:bg-[#090B0E]/60 p-6 text-center text-slate-500 dark:text-slate-400">
                          {myTasks.length === 0
                            ? 'No tasks assigned to your Staff ID yet. Tasks created by the Owner will appear here live.'
                            : `No ${myTaskFilter === 'done' ? 'completed' : 'open'} tasks right now.`}
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-3">
                        {visible.map((tk) => {
                          const prio = tk.priority || 'medium';
                          const prioLabel = prio === 'high' ? 'High' : prio === 'low' ? 'Low' : 'Medium';
                          const prioClass =
                            prio === 'high'
                              ? 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                              : prio === 'low'
                              ? 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                              : 'border-amber-500/40 bg-amber-500/14 text-amber-800 dark:text-amber-300';
                          const isShared = sharedMyTaskId === tk.id;
                          return (
                            <div
                              key={tk.id}
                              className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                                tk.done
                                  ? 'border-emerald-500/35 bg-emerald-500/[0.06]'
                                  : 'border-black/12 dark:border-white/12 bg-[#E9ECF1]/55 dark:bg-[#090B0E]/65'
                              }`}
                            >
                              <div className="space-y-1.5 min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`px-2 py-0.5 rounded border font-mono-num text-[10px] font-bold uppercase leading-none ${prioClass}`}
                                  >
                                    {prioLabel}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded font-mono-num text-[10px] font-bold uppercase leading-none ${
                                      tk.done
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-[#D4AF37]/15 text-[#8E6B0C] dark:text-[#F3CE68]'
                                    }`}
                                  >
                                    {tk.done ? 'Completed' : 'Open'}
                                  </span>
                                  {tk.due?.trim() && (
                                    <span className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                                      Due: {tk.due}
                                    </span>
                                  )}
                                </div>
                                <div
                                  className={`text-sm font-bold ${
                                    tk.done
                                      ? 'line-through text-slate-400 dark:text-slate-500'
                                      : 'text-[#11141B] dark:text-white'
                                  }`}
                                >
                                  {tk.title}
                                </div>
                                {tk.detail?.trim() && (
                                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                    {tk.detail}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void toggleMyTask(tk)}
                                  className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                                    tk.done
                                      ? 'border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] text-slate-700 dark:text-slate-200 hover:border-[#D4AF37]/60'
                                      : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                                  }`}
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  {tk.done ? 'Reopen Task' : 'Mark Completed'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleShareMyTask(tk)}
                                  aria-label={`Share task ${tk.title}`}
                                  className={`inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                                    isShared
                                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      : 'border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] hover:border-[#D4AF37]/60 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  {isShared ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                                  {isShared ? 'Copied ✓' : 'Share Task'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {workspace === 'ledger' && canApprovals && (
              <AdminLedgerDesk
                cfg={effectiveCfg}
                user={user}
                enrollments={filteredEnrollments}
                students={filteredStudents}
                previewMode={safeWriteMode}
                onToast={onToast}
                onPreviewReceipt={setReceiptPreview}
              />
            )}

            {workspace === 'certs' && canApprovals && (
              <AdminCertsPanel
                cfg={cfg}
                students={filteredStudents}
                previewMode={safeWriteMode}
                onSaveCertCfg={saveCertCfg}
                onToast={onToast}
              />
            )}

            {workspace === 'managed' && canManaged && (
              <AdminManagedUsdtPanel
                mode="managed"
                cfg={effectiveCfg}
                requests={filteredManagedRequests}
                portfolios={filteredManagedPortfolios}
                usdtOrders={filteredUsdtOrders}
                previewMode={safeWriteMode}
                onToast={onToast}
                onPreviewReceipt={setReceiptPreview}
              />
            )}

            {workspace === 'usdt' && canUsdt && (
              <AdminManagedUsdtPanel
                mode="usdt"
                cfg={effectiveCfg}
                requests={filteredManagedRequests}
                portfolios={filteredManagedPortfolios}
                usdtOrders={filteredUsdtOrders}
                previewMode={safeWriteMode}
                onToast={onToast}
                onPreviewReceipt={setReceiptPreview}
                onOpenSettingsPayments={
                  effectiveAdmin
                    ? () => {
                        setSettingsSub('payments');
                        setWorkspace('settings');
                      }
                    : undefined
                }
              />
            )}

            {workspace === 'analytics' && (canApprovals || canUsdt) && (
              <AdminAnalyticsPanel
                enrollments={filteredEnrollments}
                usdtOrders={filteredUsdtOrders}
                canApprovals={canApprovals}
                canUsdt={canUsdt}
                searchActive={Boolean(normalizedSearch)}
                searchQuery={adminSearch.trim()}
                onClearSearch={() => setAdminSearch('')}
                onOpenDesk={(desk) => setWorkspace(desk)}
              />
            )}

            {(workspace === 'support' ||
              workspace === 'news' ||
              workspace === 'hero' ||
              workspace === 'staff') && (
              <AdminOperationsPanel
                workspace={workspace}
                isOwner={effectiveAdmin}
                cfg={cfg}
                tickets={tickets}
                reviews={reviews}
                news={news}
                slides={heroSlides}
                staffInvites={staffInvites}
                staffMembers={staffMembers}
                staffAccounts={staffAccounts}
                staffTasks={staffTasks}
                previewMode={safeWriteMode}
                onSaveHeroCopy={saveHeroCopy}
                onToast={onToast}
              />
            )}

            {workspace === 'promotions' && effectiveAdmin && (
              <AdminPromotionsPanel
                promotions={cfg.promotions || []}
                enrollments={enrollments}
                onSavePromotions={async (nextPromotions) => {
                  await saveSiteConfig({ ...cfg, promotions: nextPromotions });
                }}
                onToast={onToast}
              />
            )}

            {workspace === 'settings' && effectiveAdmin && (
              <AdminSettingsPanel
                cfg={cfg}
                liveFx={liveFx}
                leads={leads}
                initialSub={settingsSub}
                onRefreshLiveFx={onRefreshLiveFx}
                onSaveCfg={saveSiteConfig}
                onToast={onToast}
              />
            )}
          </div>
        </div>
      </div>

      {/* Receipt Preview Modal */}
      {receiptPreview && (() => {
        const checkedReceipt = safeReceiptUrl(receiptPreview);
        return (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setReceiptPreview(null);
            }}
            className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/80 p-4 flex items-start sm:items-center justify-center"
          >
            <div className="my-auto max-h-[92dvh] overflow-y-auto overscroll-contain max-w-2xl w-full rounded-xl border border-white/15 bg-[#11151B] p-4 space-y-3">
              <div className="flex items-center justify-between text-white text-sm font-bold">
                <span>Payment Receipt Proof</span>
                <button
                  type="button"
                  onClick={() => setReceiptPreview(null)}
                  aria-label="Close receipt preview"
                  className="vrs-btn-secondary w-8 h-8 !p-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {!checkedReceipt.valid ? (
                <div className="p-6 text-center text-xs text-rose-400">
                  Receipt attachment could not be verified as a safe image or PDF.
                </div>
              ) : checkedReceipt.isPdf ? (
                <iframe
                  src={checkedReceipt.url}
                  sandbox=""
                  title="Receipt PDF"
                  className="w-full h-[70vh] rounded bg-white"
                />
              ) : (
                <img
                  src={checkedReceipt.url}
                  alt="Payment receipt"
                  className="max-h-[75vh] w-auto mx-auto rounded"
                />
              )}
            </div>
          </div>
        );
      })()}
    </section>
  );
};
