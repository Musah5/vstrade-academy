import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, LogOut } from 'lucide-react';
import { AdminPortal } from './components/AdminPortal';
import { AuthSplitModal } from './components/AuthSplitModal';
import { EnrollCheckout } from './components/EnrollCheckout';
import { Header } from './components/Header';
import { HelpDeskDrawer } from './components/HelpDeskDrawer';
import { HeroSection } from './components/HeroSection';
import { MentorAndTrustSection } from './components/MentorAndTrustSection';
import { MotionStorySection } from './components/MotionStorySection';
import { ProgramsSection } from './components/ProgramsSection';
import { ReviewsAndNewsSection } from './components/ReviewsAndNewsSection';
import { StaffPasscodeGate } from './components/StaffPasscodeGate';
import { StudentDashboard } from './components/StudentDashboard';
import { SupportAndFaqSection } from './components/SupportAndFaqSection';
import { TermsView } from './components/TermsView';
import { UsdtDeskSection } from './components/UsdtDeskSection';
import { BRAND_LOGO, DEFAULT_SITE_CONFIG } from './defaults';
import {
  ADMIN_EMAIL,
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  AppRoute,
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
  UserProfile,
} from './types';
import { safeUrl, tsToMs } from './utils/format';
import { computeEffectiveConfig, fetchLiveUsdtRates, type LiveFxSnapshot } from './utils/fx';

const STAFF_PORTAL_SLUG = 'taahoomaa38@.';
const STAFF_PORTAL_PATH = '/Taahoomaa38@.';

function safeDecodeSegment(val: string): string {
  try {
    return decodeURIComponent(val);
  } catch {
    return val;
  }
}

function isStaffPortalToken(raw: string): boolean {
  const clean = safeDecodeSegment(raw)
    .trim()
    .toLowerCase()
    .replace(/^#\/?|^\/+|\/+$/g, '');
  return clean === STAFF_PORTAL_SLUG;
}

function isAdminHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.startsWith('admin.') || host.includes('.admin.');
}

function resolveAppRoute(pathname: string): AppRoute {
  if (isAdminHost()) return 'admin';
  if (isStaffPortalToken(pathname)) return 'admin';
  if (
    typeof window !== 'undefined' &&
    (isStaffPortalToken(window.location.hash) || isStaffPortalToken(window.location.pathname))
  ) {
    return 'admin';
  }
  const clean = safeDecodeSegment(pathname).toLowerCase().replace(/^\/+|\/+$/g, '');
  if (clean === 'dashboard') return 'dashboard';
  if (clean === 'certificates') return 'certificates';
  if (clean === 'transactions') return 'transactions';
  if (clean === 'enroll') return 'enroll';
  if (clean === 'support') return 'support';
  if (clean === 'terms') return 'terms';
  if (clean === 'privacy') return 'privacy';
  return 'home';
}

const SECTION_HASH_TOKENS = new Set([
  'programs',
  'usdt',
  'reviews',
  'faqs',
  'mentor',
  'managed-account',
  'risk-calculator',
  'news',
  'support-home',
]);

export default function App() {
  const location = useLocation();
  const navigate = useNavigate();
  const route = resolveAppRoute(location.pathname);
  const [selectedClassId, setSelectedClassId] = useState(DEFAULT_SITE_CONFIG.classes[0].id);
  const [activeSection, setActiveSection] = useState<string>('programs');
  const [portalModalOpen, setPortalModalOpen] = useState(false);
  const openPortalAfterSignInRef = useRef(false);
  const manualSectionLockRef = useRef(0);

  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light'
  );

  const [toast, setToast] = useState<{ msg: string; tone: 'ok' | 'err' } | null>(null);
  const showToast = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  // Auth & RBAC state
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [staffMember, setStaffMember] = useState<StaffMember | null>(null);
  const [staffUnlocked, setStaffUnlocked] = useState(false);
  const [staffSessionAccount, setStaffSessionAccount] = useState<StaffAccount | null>(null);
  const [staffSessionTasks, setStaffSessionTasks] = useState<StaffTask[]>([]);

  // Public Data
  const [cfg, setCfg] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);
  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>([]);
  const [news, setNews] = useState<NewsPost[]>([]);
  const [publishedReviews, setPublishedReviews] = useState<Review[]>([]);

  // User-scoped or Staff-scoped Data
  const [myEnrollments, setMyEnrollments] = useState<Enrollment[]>([]);
  const [claimedEnrollments, setClaimedEnrollments] = useState<Enrollment[]>([]);
  const [myStudents, setMyStudents] = useState<StudentRecord[]>([]);
  const [claimedStudents, setClaimedStudents] = useState<StudentRecord[]>([]);
  const [myUsdtOrders, setMyUsdtOrders] = useState<UsdtOrder[]>([]);
  const [myTickets, setMyTickets] = useState<SupportTicket[]>([]);
  const [myManagedReq, setMyManagedReq] = useState<ManagedRequest | null>(null);
  const [myPortfolio, setMyPortfolio] = useState<ManagedPortfolio | null>(null);

  // Admin / Staff Workspace Collections
  const [allEnrollments, setAllEnrollments] = useState<Enrollment[]>([]);
  const [allStudents, setAllStudents] = useState<StudentRecord[]>([]);
  const [allUsdtOrders, setAllUsdtOrders] = useState<UsdtOrder[]>([]);
  const [allManagedRequests, setAllManagedRequests] = useState<ManagedRequest[]>([]);
  const [allPortfolios, setAllPortfolios] = useState<ManagedPortfolio[]>([]);
  const [allTickets, setAllTickets] = useState<SupportTicket[]>([]);
  const [allReviews, setAllReviews] = useState<Review[]>([]);
  const [allLeads, setAllLeads] = useState<Lead[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);
  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([]);
  const [staffTasks, setStaffTasks] = useState<StaffTask[]>([]);
  const [liveFx, setLiveFx] = useState<LiveFxSnapshot | null>(null);

  const isAdmin = Boolean(
    user?.emailVerified && (user.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
  const isGoogleStaffOrAdmin = isAdmin || Boolean(staffMember?.active);

  useEffect(() => {
    if (!user || !isGoogleStaffOrAdmin) {
      setStaffUnlocked(false);
    }
  }, [user, isGoogleStaffOrAdmin]);

  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const siteCfgLoadedRef = useRef(false);
  const isAdminRef = useRef(isAdmin);
  isAdminRef.current = isAdmin;
  const lastDbCacheWriteRef = useRef<number>(0);

  const persistLiveRateToDb = useCallback(async (snap: LiveFxSnapshot, forceWrite = false) => {
    if (!isAdminRef.current || !siteCfgLoadedRef.current) return;
    if (snap.source !== 'live') return;
    const latestCfg = cfgRef.current;
    if (latestCfg.rates.mode === 'manual') return;

    const prevGHS = Number(latestCfg.rates.lastLiveGHS || 0);
    const prevNGN = Number(latestCfg.rates.lastLiveNGN || 0);
    const changed =
      Math.abs(snap.ghs - prevGHS) >= 0.01 || Math.abs(snap.ngn - prevNGN) >= 1;
    const now = Date.now();
    if (!forceWrite && (!changed || now - lastDbCacheWriteRef.current < 5 * 60 * 1000)) {
      return;
    }

    lastDbCacheWriteRef.current = now;
    try {
      await setDoc(doc(db, 'siteConfig', 'main'), {
        ...latestCfg,
        rates: {
          ...latestCfg.rates,
          lastLiveGHS: snap.ghs,
          lastLiveNGN: snap.ngn,
          lastFetchedAt: snap.fetchedAt,
        },
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal background cache sync
    }
  }, []);

  const refreshLiveRates = useCallback(
    async (force = false) => {
      const r = cfgRef.current.rates;
      const snap = await fetchLiveUsdtRates(force, {
        ghs: r.lastLiveGHS || r.ghs,
        ngn: r.lastLiveNGN || r.ngn,
        fetchedAt: r.lastFetchedAt,
      });
      setLiveFx(snap);
      void persistLiveRateToDb(snap, force);
      if (force) {
        if (snap.source === 'live') {
          showToast(`Live USDT synced: 1 USDT = ${snap.ghs} GHS / ${snap.ngn} NGN`);
        } else {
          showToast('Live CoinGecko rate lagged — using cached database rate.', 'err');
        }
      }
    },
    [persistLiveRateToDb, showToast]
  );

  useEffect(() => {
    const syncOnce = () => {
      if (cfgRef.current.rates.mode === 'manual') return;
      const r = cfgRef.current.rates;
      void fetchLiveUsdtRates(false, {
        ghs: r.lastLiveGHS || r.ghs,
        ngn: r.lastLiveNGN || r.ngn,
        fetchedAt: r.lastFetchedAt,
      }).then((snap) => {
        setLiveFx(snap);
        void persistLiveRateToDb(snap, false);
      });
    };

    syncOnce();
    const intervalId = window.setInterval(syncOnce, 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [persistLiveRateToDb]);

  // Support direct section hashes like #/programs or #/usdt and normalize #Taahoomaa38@.
  useEffect(() => {
    const syncSpecialRoutes = () => {
      if (typeof window !== 'undefined') {
        const hashHit = isStaffPortalToken(window.location.hash);
        const pathHit = isStaffPortalToken(window.location.pathname);
        if ((hashHit || pathHit) && !isStaffPortalToken(location.pathname)) {
          navigate(STAFF_PORTAL_PATH, { replace: true });
          return;
        }
      }
    };
    syncSpecialRoutes();
    window.addEventListener('hashchange', syncSpecialRoutes);

    const clean = location.pathname.toLowerCase().replace(/^\/+|\/+$/g, '');
    let timer: number | undefined;
    if (SECTION_HASH_TOKENS.has(clean)) {
      if (clean === 'usdt' || clean === 'managed-account' || clean === 'faqs' || clean === 'programs') {
        setActiveSection(clean);
        manualSectionLockRef.current = Date.now() + 1000;
      }
      timer = window.setTimeout(() => {
        const el = document.getElementById(clean);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
    return () => {
      window.removeEventListener('hashchange', syncSpecialRoutes);
      if (timer) window.clearTimeout(timer);
    };
  }, [location.pathname, navigate]);

  // Track visible home section so navigation highlights (especially USDT Desk) stay in sync on scroll
  useEffect(() => {
    if (route !== 'home') return;
    let rafId = 0;
    const trackedIds = ['programs', 'managed-account', 'usdt', 'faqs'] as const;

    const updateActiveFromScroll = () => {
      rafId = 0;
      if (Date.now() < manualSectionLockRef.current) return;
      const threshold = Math.min(340, Math.max(150, window.innerHeight * 0.38));
      let current: string = 'programs';
      for (const id of trackedIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= threshold) {
          current = id;
        }
      }
      setActiveSection((prev) => (prev === current ? prev : current));
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateActiveFromScroll);
    };

    updateActiveFromScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [route]);

  const handleNavigate = useCallback(
    (nextRoute: AppRoute, sectionId?: string) => {
      setPortalModalOpen(false);
      if (nextRoute === 'home') {
        const nextActive =
          sectionId === 'usdt' ||
          sectionId === 'managed-account' ||
          sectionId === 'faqs' ||
          sectionId === 'programs'
            ? sectionId
            : 'programs';
        setActiveSection(nextActive);
        manualSectionLockRef.current = Date.now() + 1000;
      }

      const targetPath =
        nextRoute === 'home'
          ? '/'
          : nextRoute === 'admin'
          ? STAFF_PORTAL_PATH
          : `/${nextRoute}`;
      navigate(targetPath);

      window.setTimeout(() => {
        if (sectionId && nextRoute === 'home') {
          if (sectionId === 'top') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
          }
          const el = document.getElementById(sectionId);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            return;
          }
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }, 60);
    },
    [navigate]
  );


  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (next === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', next === 'dark' ? '#080A0E' : '#E6E9EE');
    try {
      localStorage.setItem('vrs-theme', next);
    } catch {
      // Ignore storage failures in sandboxed frames
    }
  };

  const [authModalState, setAuthModalState] = useState<{
    open: boolean;
    mode: 'signin' | 'create';
  }>({ open: false, mode: 'signin' });
  const authResolverRef = useRef<((u: User | null) => void) | null>(null);

  const handleSignIn = useCallback((mode: 'signin' | 'create' = 'signin'): Promise<User | null> => {
    setAuthModalState({ open: true, mode });
    return new Promise((resolve) => {
      if (authResolverRef.current) {
        authResolverRef.current(null);
      }
      authResolverRef.current = resolve;
    });
  }, []);

  const handleCloseAuthModal = useCallback((authedUser: User | null) => {
    setAuthModalState((prev) => ({ ...prev, open: false }));
    if (authedUser?.emailVerified && openPortalAfterSignInRef.current) {
      openPortalAfterSignInRef.current = false;
      setPortalModalOpen(true);
    } else if (!authedUser) {
      openPortalAfterSignInRef.current = false;
    }
    if (authResolverRef.current) {
      const resolve = authResolverRef.current;
      authResolverRef.current = null;
      resolve(authedUser);
    }
  }, []);

  const handleOpenPortal = useCallback(() => {
    if (user && user.emailVerified) {
      setPortalModalOpen(true);
      return;
    }
    openPortalAfterSignInRef.current = true;
    void handleSignIn('signin');
  }, [user, handleSignIn]);

  useEffect(() => {
    if (!portalModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPortalModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [portalModalOpen]);

  const handleSignOut = async () => {
    await signOut(auth);
    setPortalModalOpen(false);
    setStaffUnlocked(false);
    setStaffMember(null);
    setStaffSessionAccount(null);
    setStaffSessionTasks([]);
    setProfile(null);
    if (route === 'admin' && !isAdminHost()) handleNavigate('home', 'top');
    showToast('Signed out.');
  };

  // Auth listener
  useEffect(() => {
    return onAuthStateChanged(auth, (fbUser) => {
      setUser(fbUser);
      if (fbUser?.emailVerified && openPortalAfterSignInRef.current) {
        openPortalAfterSignInRef.current = false;
        setPortalModalOpen(true);
      }
    });
  }, []);

  // Public Realtime Listeners
  useEffect(() => {
    const unsubCfg = onSnapshot(
      doc(db, 'siteConfig', 'main'),
      (snap) => {
        siteCfgLoadedRef.current = true;
        if (snap.exists()) {
          const data = snap.data() as Partial<SiteConfig>;
          const mergedClasses = Array.isArray(data.classes) && data.classes.length > 0
            ? data.classes.map((cls) => {
                const def = DEFAULT_SITE_CONFIG.classes.find((d) => d.id === cls.id);
                if (!cls.negotiable) return cls;
                return {
                  ...cls,
                  minPrice: cls.minPrice ?? def?.minPrice,
                  maxPrice: cls.maxPrice ?? def?.maxPrice,
                  negotiationDeclinedMessage:
                    cls.negotiationDeclinedMessage ?? def?.negotiationDeclinedMessage,
                };
              })
            : DEFAULT_SITE_CONFIG.classes;
          const resolvedPaymentMethods =
            Array.isArray(data.paymentMethods) && data.paymentMethods.length > 0
              ? data.paymentMethods
              : Array.isArray(data.payments) && data.payments.length > 0
              ? data.payments
              : DEFAULT_SITE_CONFIG.paymentMethods || DEFAULT_SITE_CONFIG.payments;
          setCfg((prev) => ({
            ...DEFAULT_SITE_CONFIG,
            ...prev,
            ...data,
            classes: mergedClasses,
            payments: resolvedPaymentMethods,
            paymentMethods: resolvedPaymentMethods,
            show: { ...DEFAULT_SITE_CONFIG.show, ...(data.show || {}) },
            usdt: { ...DEFAULT_SITE_CONFIG.usdt, ...(data.usdt || {}) },
            managed: {
              ...DEFAULT_SITE_CONFIG.managed,
              ...(data.managed || {}),
              paymentMethods: Array.isArray(data.managed?.paymentMethods)
                ? data.managed.paymentMethods
                : DEFAULT_SITE_CONFIG.managed.paymentMethods || [],
            },
            rates: { ...DEFAULT_SITE_CONFIG.rates, ...(data.rates || {}) },
            hero: { ...DEFAULT_SITE_CONFIG.hero, ...(data.hero || {}) },
            cert: { ...DEFAULT_SITE_CONFIG.cert, ...(data.cert || {}) },
            promotions: Array.isArray(data.promotions)
              ? data.promotions
              : DEFAULT_SITE_CONFIG.promotions || [],
          }));
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'siteConfig/main')
    );

    const unsubSlides = onSnapshot(
      query(collection(db, 'heroSlides'), orderBy('order', 'asc')),
      (snap) => setHeroSlides(snap.docs.map((d) => d.data() as HeroSlide)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'heroSlides')
    );

    const unsubNews = onSnapshot(
      collection(db, 'news'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as NewsPost);
        list.sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));
        setNews(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'news')
    );

    const unsubReviews = onSnapshot(
      query(collection(db, 'reviews'), where('status', '==', 'published')),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Review);
        list.sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));
        setPublishedReviews(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'reviews')
    );

    return () => {
      unsubCfg();
      unsubSlides();
      unsubNews();
      unsubReviews();
    };
  }, []);

  // Authenticated User & Claiming Listeners
  useEffect(() => {
    if (!user || !user.emailVerified) {
      setProfile(null);
      setStaffMember(null);
      setMyEnrollments([]);
      setClaimedEnrollments([]);
      setMyStudents([]);
      setClaimedStudents([]);
      setMyUsdtOrders([]);
      setMyTickets([]);
      setMyManagedReq(null);
      setMyPortfolio(null);
      return;
    }

    const unsubProfile = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => setProfile(snap.exists() ? (snap.data() as UserProfile) : null),
      (err) => handleFirestoreError(err, OperationType.GET, `users/${user.uid}`)
    );

    const unsubStaffSelf = onSnapshot(
      doc(db, 'staff', user.uid),
      (snap) => setStaffMember(snap.exists() ? (snap.data() as StaffMember) : null),
      (err) => handleFirestoreError(err, OperationType.GET, `staff/${user.uid}`)
    );

    // Zero-trust staff invite claim if verified Google email matches an active invite
    const userEmail = (user.email || '').toLowerCase();
    const unsubInviteClaim = userEmail
      ? onSnapshot(
          query(collection(db, 'staffInvites'), where('email', '==', userEmail)),
          async (snap) => {
            for (const d of snap.docs) {
              const inv = d.data() as StaffInvite;
              if (inv.active && !inv.claimedUid) {
                try {
                  await setDoc(doc(db, 'staff', user.uid), {
                    uid: user.uid,
                    inviteId: inv.id,
                    email: userEmail,
                    name: inv.name,
                    role: inv.role,
                    perms: inv.perms,
                    active: true,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                  await updateDoc(doc(db, 'staffInvites', inv.id), {
                    claimedUid: user.uid,
                  });
                  showToast('Staff workspace permissions activated.');
                } catch (claimErr) {
                  console.error('Staff invite claim error:', claimErr);
                }
              }
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffInvites')
        )
      : () => {};

    const unsubMyEnr = onSnapshot(
      query(collection(db, 'enrollments'), where('ownerUid', '==', user.uid)),
      (snap) => setMyEnrollments(snap.docs.map((d) => d.data() as Enrollment)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'enrollments')
    );

    const unsubClaimEnr = userEmail
      ? onSnapshot(
          query(
            collection(db, 'enrollments'),
            where('email', '==', userEmail),
            where('source', '==', 'manual')
          ),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as Enrollment);
            setClaimedEnrollments(list);
            for (const enr of list) {
              if (enr.ownerUid !== user.uid) {
                void updateDoc(doc(db, 'enrollments', enr.id), {
                  ownerUid: user.uid,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'enrollments')
        )
      : () => {};

    const unsubMyStu = onSnapshot(
      query(collection(db, 'students'), where('ownerUid', '==', user.uid)),
      (snap) => setMyStudents(snap.docs.map((d) => d.data() as StudentRecord)),
      (err) => handleFirestoreError(err, OperationType.LIST, 'students')
    );

    // Auto-claim manual offline student records matching verified email
    const unsubClaimStu = userEmail
      ? onSnapshot(
          query(collection(db, 'students'), where('email', '==', userEmail)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as StudentRecord);
            setClaimedStudents(list);
            for (const st of list) {
              if (st.ownerUid !== user.uid) {
                void updateDoc(doc(db, 'students', st.id), {
                  ownerUid: user.uid,
                  updatedAt: serverTimestamp(),
                });
              }
            }
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'students')
        )
      : () => {};

    const unsubUsdt = onSnapshot(
      query(collection(db, 'usdtOrders'), where('ownerUid', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UsdtOrder);
        list.sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));
        setMyUsdtOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'usdtOrders')
    );

    const unsubTickets = onSnapshot(
      query(collection(db, 'tickets'), where('ownerUid', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SupportTicket);
        list.sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));
        setMyTickets(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'tickets')
    );

    const unsubManagedReq = onSnapshot(
      doc(db, 'managedRequests', user.uid),
      (snap) => setMyManagedReq(snap.exists() ? (snap.data() as ManagedRequest) : null),
      (err) => handleFirestoreError(err, OperationType.GET, `managedRequests/${user.uid}`)
    );

    const unsubPortfolio = onSnapshot(
      doc(db, 'managedPortfolios', user.uid),
      (snap) => setMyPortfolio(snap.exists() ? (snap.data() as ManagedPortfolio) : null),
      (err) => handleFirestoreError(err, OperationType.GET, `managedPortfolios/${user.uid}`)
    );

    return () => {
      unsubProfile();
      unsubStaffSelf();
      unsubInviteClaim();
      unsubMyEnr();
      unsubClaimEnr();
      unsubMyStu();
      unsubClaimStu();
      unsubUsdt();
      unsubTickets();
      unsubManagedReq();
      unsubPortfolio();
    };
  }, [user, showToast]);

  // Admin & Staff Workspace Listeners
  useEffect(() => {
    if (!user || !user.emailVerified || !isGoogleStaffOrAdmin) {
      setAllEnrollments([]);
      setAllStudents([]);
      setAllUsdtOrders([]);
      setAllManagedRequests([]);
      setAllPortfolios([]);
      setAllTickets([]);
      setAllReviews([]);
      setAllLeads([]);
      setStaffInvites([]);
      setStaffMembers([]);
      setStaffAccounts([]);
      setStaffTasks([]);
      return;
    }

    const unsubs: (() => void)[] = [];
    const canApprovals = isAdmin || Boolean(staffMember?.perms?.approvals);
    const canUsdt = isAdmin || Boolean(staffMember?.perms?.usdt);
    const canManaged = isAdmin || Boolean(staffMember?.perms?.managed);
    const canSupport = isAdmin || Boolean(staffMember?.perms?.support);

    if (canApprovals) {
      unsubs.push(
        onSnapshot(
          collection(db, 'enrollments'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as Enrollment);
            list.sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));
            setAllEnrollments(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'enrollments')
        ),
        onSnapshot(
          collection(db, 'students'),
          (snap) => setAllStudents(snap.docs.map((d) => d.data() as StudentRecord)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'students')
        )
      );
    }

    if (canUsdt) {
      unsubs.push(
        onSnapshot(
          collection(db, 'usdtOrders'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as UsdtOrder);
            list.sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));
            setAllUsdtOrders(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'usdtOrders')
        )
      );
    }

    if (canManaged) {
      unsubs.push(
        onSnapshot(
          collection(db, 'managedRequests'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as ManagedRequest);
            list.sort(
              (a, b) =>
                tsToMs(b.updatedAt || b.createdAt) - tsToMs(a.updatedAt || a.createdAt)
            );
            setAllManagedRequests(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'managedRequests')
        ),
        onSnapshot(
          collection(db, 'managedPortfolios'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as ManagedPortfolio);
            list.sort(
              (a, b) =>
                tsToMs(b.updatedAt || b.approvedAt) - tsToMs(a.updatedAt || a.approvedAt)
            );
            setAllPortfolios(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'managedPortfolios')
        )
      );
    }

    if (canSupport) {
      unsubs.push(
        onSnapshot(
          collection(db, 'tickets'),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as SupportTicket);
            list.sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));
            setAllTickets(list);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'tickets')
        ),
        onSnapshot(
          collection(db, 'reviews'),
          (snap) => setAllReviews(snap.docs.map((d) => d.data() as Review)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'reviews')
        )
      );
    }

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'leads'),
          (snap) => setAllLeads(snap.docs.map((d) => d.data() as Lead)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'leads')
        ),
        onSnapshot(
          collection(db, 'staffInvites'),
          (snap) => setStaffInvites(snap.docs.map((d) => d.data() as StaffInvite)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffInvites')
        ),
        onSnapshot(
          collection(db, 'staff'),
          (snap) => setStaffMembers(snap.docs.map((d) => d.data() as StaffMember)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staff')
        ),
        onSnapshot(
          collection(db, 'staffAccounts'),
          (snap) => setStaffAccounts(snap.docs.map((d) => d.data() as StaffAccount)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffAccounts')
        ),
        onSnapshot(
          collection(db, 'staffTasks'),
          (snap) => setStaffTasks(snap.docs.map((d) => d.data() as StaffTask)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffTasks')
        )
      );
    } else if (staffMember?.active) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'staffTasks'), where('assigneeUid', '==', user.uid)),
          (snap) => setStaffTasks(snap.docs.map((d) => d.data() as StaffTask)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffTasks')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user, isGoogleStaffOrAdmin, isAdmin, staffMember]);

  // Live Staff ID Session & Assigned Tasks Listener (revokes access immediately on Owner deactivation)
  useEffect(() => {
    const activeStaffId = staffSessionAccount?.staffId;
    if (!activeStaffId) {
      setStaffSessionTasks([]);
      return;
    }

    const unsubAccount = onSnapshot(
      doc(db, 'staffAccounts', activeStaffId),
      (snap) => {
        if (!snap.exists()) {
          setStaffSessionAccount(null);
          setStaffSessionTasks([]);
          showToast('Staff ID access has been removed by the Owner.', 'err');
          return;
        }
        const nextAcct = snap.data() as StaffAccount;
        if (!nextAcct.active) {
          setStaffSessionAccount(null);
          setStaffSessionTasks([]);
          showToast('Staff ID access has been deactivated by the Owner.', 'err');
          return;
        }
        setStaffSessionAccount(nextAcct);
      },
      () => {
        setStaffSessionAccount(null);
        setStaffSessionTasks([]);
      }
    );

    const unsubTasks = onSnapshot(
      query(collection(db, 'staffTasks'), where('assigneeStaffId', '==', activeStaffId)),
      (snap) => {
        setStaffSessionTasks(snap.docs.map((d) => d.data() as StaffTask));
      },
      () => {
        // Non-fatal if access is revoked mid-session
      }
    );

    return () => {
      unsubAccount();
      unsubTasks();
    };
  }, [staffSessionAccount?.staffId, showToast]);

  const mergedMyEnrollments = Array.from(
    new Map([...myEnrollments, ...claimedEnrollments].map((e) => [e.id, e])).values()
  ).sort((a, b) => tsToMs(b.createdAt) - tsToMs(a.createdAt));

  const mergedMyStudents = Array.from(
    new Map([...myStudents, ...claimedStudents].map((s) => [s.id, s])).values()
  );

  const { effectiveCfg } = computeEffectiveConfig(cfg, liveFx);
  const adminHost = isAdminHost();
  const isGooglePortalUnlocked = Boolean(
    user && user.emailVerified && isGoogleStaffOrAdmin && staffUnlocked
  );
  const isStaffAccountUnlocked = Boolean(staffSessionAccount?.active);
  const isPortalUnlocked = isGooglePortalUnlocked || isStaffAccountUnlocked;

  const staffWorkspaceElement = isPortalUnlocked ? (
    <AdminPortal
      user={user}
      isAdmin={isAdmin}
      staffMember={staffMember}
      staffAccountSession={staffSessionAccount}
      previewMode={false}
      onSignIn={() => void handleSignIn()}
      onLockPortal={() => {
        setStaffUnlocked(false);
        setStaffSessionAccount(null);
        setStaffSessionTasks([]);
      }}
      cfg={cfg}
      effectiveCfg={effectiveCfg}
      liveFx={liveFx}
      onRefreshLiveFx={() => refreshLiveRates(true)}
      enrollments={allEnrollments}
      students={allStudents}
      usdtOrders={allUsdtOrders}
      managedRequests={allManagedRequests}
      managedPortfolios={allPortfolios}
      tickets={allTickets}
      reviews={allReviews}
      news={news}
      leads={allLeads}
      heroSlides={heroSlides}
      staffInvites={staffInvites}
      staffMembers={staffMembers}
      staffAccounts={staffAccounts}
      staffTasks={isGoogleStaffOrAdmin ? staffTasks : staffSessionTasks}
      onPreviewUpdateCfg={(nextCfg) => setCfg(nextCfg)}
      onToast={showToast}
    />
  ) : (
    <StaffPasscodeGate
      user={user}
      canAccessStaffPortal={isGoogleStaffOrAdmin}
      isOwner={isAdmin}
      staffRole={staffMember?.role}
      onUnlock={() => setStaffUnlocked(true)}
      onUnlockStaffAccount={(acct) => {
        setStaffSessionAccount(acct);
      }}
      onSignIn={() => void handleSignIn()}
      onSignOut={() => void handleSignOut()}
      onBackHome={() => handleNavigate('home', 'top')}
      onToast={showToast}
    />
  );

  if (adminHost) {
    return (
      <div className="min-h-screen flex flex-col bg-[#E6E9EE] dark:bg-[#090B0E] text-[#11141B] dark:text-[#EBF0F6] transition-colors">
        <header className="sticky top-0 z-40 h-16 border-b border-black/10 dark:border-white/10 bg-[#ECEFF3] dark:bg-[#090B0E]">
          <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src={BRAND_LOGO}
                alt="VRSTRADE mark"
                className="w-9 h-9 rounded-lg object-cover border border-[#D4AF37]/45 shadow-sm"
              />
              <span className="font-display text-base font-extrabold tracking-tight text-[#11141B] dark:text-white leading-none">
                VRS<span className="text-[#9A7412] dark:text-[#D4AF37]">TRADE</span>{' '}
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  · Taahoomaa38@.
                </span>
              </span>
            </div>
            {(user || staffSessionAccount) && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 hidden sm:inline">
                  {staffSessionAccount
                    ? `${staffSessionAccount.name} (${staffSessionAccount.staffId})`
                    : user?.email}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (user) {
                      void handleSignOut();
                    } else {
                      setStaffSessionAccount(null);
                      setStaffSessionTasks([]);
                      showToast('Signed out of staff session.');
                    }
                  }}
                  className="vrs-btn-danger h-9 px-3 text-xs"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 flex flex-col">{staffWorkspaceElement}</main>

        {toast && (
          <div
            role="status"
            className={`fixed top-20 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-lg border shadow-xl text-xs font-semibold ${
              toast.tone === 'err'
                ? 'border-rose-500/40 bg-rose-950 text-rose-200'
                : 'border-emerald-500/40 bg-[#11151B] text-emerald-300'
            }`}
          >
            {toast.tone === 'err' ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{toast.msg}</span>
          </div>
        )}
      </div>
    );
  }

  const homeElement = (
    <>
      <HeroSection
        cfg={effectiveCfg}
        slides={heroSlides}
        isLoggedIn={Boolean(user)}
        onNavigate={handleNavigate}
        onSelectClass={setSelectedClassId}
      />
      <MotionStorySection cfg={effectiveCfg} onNavigate={handleNavigate} />
      <ProgramsSection
        cfg={effectiveCfg}
        user={user}
        profile={profile}
        myManagedReq={myManagedReq}
        myPortfolio={myPortfolio}
        onSignIn={handleSignIn}
        onToast={showToast}
        onSelectClass={setSelectedClassId}
        onNavigate={handleNavigate}
      />
      <UsdtDeskSection
        cfg={effectiveCfg}
        user={user}
        profile={profile}
        orders={myUsdtOrders}
        onSignIn={() => void handleSignIn()}
        onNavigate={handleNavigate}
        onToast={showToast}
      />
      <MentorAndTrustSection cfg={effectiveCfg} />
      <ReviewsAndNewsSection
        cfg={effectiveCfg}
        reviews={publishedReviews}
        news={news}
        user={user}
        myStudents={mergedMyStudents}
        onToast={showToast}
      />
      <SupportAndFaqSection
        cfg={effectiveCfg}
        user={user}
        profile={profile}
        myTickets={myTickets}
        onSignIn={() => void handleSignIn()}
        onToast={showToast}
      />
    </>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#E6E9EE] dark:bg-[#080A0E] text-[#11141B] dark:text-[#EBF0F6] transition-colors">
      <Header
        route={route}
        activeSection={activeSection}
        portalModalOpen={portalModalOpen}
        onNavigate={handleNavigate}
        onOpenPortal={handleOpenPortal}
        theme={theme}
        onToggleTheme={toggleTheme}
        user={user}
        onSignIn={(mode) => void handleSignIn(mode)}
        usdtEnabled={effectiveCfg.show.usdt && effectiveCfg.usdt.enabled}
      />

      <main className="flex-1">
        <Routes>
          <Route
            path="/enroll"
            element={
              <EnrollCheckout
                cfg={effectiveCfg}
                selectedClassId={selectedClassId}
                onSelectClass={setSelectedClassId}
                user={user}
                profile={profile}
                onSignIn={() => void handleSignIn()}
                onNavigate={handleNavigate}
                onToast={showToast}
              />
            }
          />
          <Route
            path="/support"
            element={
              <SupportAndFaqSection
                cfg={effectiveCfg}
                user={user}
                profile={profile}
                myTickets={myTickets}
                onSignIn={() => void handleSignIn()}
                onToast={showToast}
                standaloneSupportView
              />
            }
          />
          <Route
            path="/terms"
            element={
              <TermsView
                cfg={effectiveCfg}
                initialTab="terms"
                onNavigate={handleNavigate}
              />
            }
          />
          <Route
            path="/privacy"
            element={
              <TermsView
                cfg={effectiveCfg}
                initialTab="privacy"
                onNavigate={handleNavigate}
              />
            }
          />
          <Route
            path="/dashboard"
            element={
              <StudentDashboard
                cfg={effectiveCfg}
                user={user}
                profile={profile}
                enrollments={mergedMyEnrollments}
                students={mergedMyStudents}
                usdtOrders={myUsdtOrders}
                myPortfolio={myPortfolio}
                myManagedReq={myManagedReq}
                tickets={myTickets}
                initialTab="overview"
                onSignIn={() => void handleSignIn()}
                onSignOut={() => void handleSignOut()}
                onNavigate={handleNavigate}
                onToast={showToast}
              />
            }
          />
          <Route
            path="/certificates"
            element={
              <StudentDashboard
                cfg={effectiveCfg}
                user={user}
                profile={profile}
                enrollments={mergedMyEnrollments}
                students={mergedMyStudents}
                usdtOrders={myUsdtOrders}
                myPortfolio={myPortfolio}
                myManagedReq={myManagedReq}
                tickets={myTickets}
                initialTab="certificates"
                onSignIn={() => void handleSignIn()}
                onSignOut={() => void handleSignOut()}
                onNavigate={handleNavigate}
                onToast={showToast}
              />
            }
          />
          <Route
            path="/transactions"
            element={
              <StudentDashboard
                cfg={effectiveCfg}
                user={user}
                profile={profile}
                enrollments={mergedMyEnrollments}
                students={mergedMyStudents}
                usdtOrders={myUsdtOrders}
                myPortfolio={myPortfolio}
                myManagedReq={myManagedReq}
                tickets={myTickets}
                initialTab="transactions"
                onSignIn={() => void handleSignIn()}
                onSignOut={() => void handleSignOut()}
                onNavigate={handleNavigate}
                onToast={showToast}
              />
            }
          />
          <Route path="/Taahoomaa38@." element={staffWorkspaceElement} />
          <Route path="/taahoomaa38@." element={staffWorkspaceElement} />
          <Route path="/Taahoomaa38%40." element={staffWorkspaceElement} />
          <Route
            path="*"
            element={route === 'admin' ? staffWorkspaceElement : homeElement}
          />
        </Routes>
      </main>

      {/* Clean Institutional Footer with Full Explore, Social & Risk Disclosure */}
      <footer className="border-t border-black/10 dark:border-white/10 bg-[#ECEFF3] dark:bg-[#0B0E11] pt-12 pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8 text-xs text-slate-600 dark:text-slate-400">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-5 space-y-3">
              <div className="flex items-center gap-3">
                <img src={BRAND_LOGO} alt="VRSTRADE" className="w-9 h-9 rounded-lg object-cover border border-[#E8B93F]/45" />
                <div>
                  <span className="font-display font-bold text-sm text-[#11141B] dark:text-white block">
                    VRSTRADE Trading Academy
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{cfg.venue}</span>
                </div>
              </div>
              <p className="text-xs leading-relaxed max-w-sm">
                Trade with knowledge. Invest with confidence. Build your freedom.
              </p>
            </div>

            <div className="md:col-span-4 space-y-2.5">
              <h4 className="font-mono-num text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                Explore
              </h4>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 font-medium">
                <button type="button" onClick={() => handleNavigate('home', 'programs')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  Programs
                </button>
                <button type="button" onClick={() => handleNavigate('home', 'mentor')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  About the mentor
                </button>
                <button type="button" onClick={() => handleNavigate('home', 'reviews')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  Reviews
                </button>
                <button type="button" onClick={() => handleNavigate('home', 'faqs')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  FAQs
                </button>
                <button type="button" onClick={() => handleNavigate('home', 'usdt')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  Buy / Sell USDT
                </button>
                <button type="button" onClick={() => handleNavigate('enroll')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  Enroll in Mentorship
                </button>
                <button type="button" onClick={() => handleNavigate('transactions')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  Transaction History
                </button>
                <button type="button" onClick={() => handleNavigate('support')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  Customer support
                </button>
                <button type="button" onClick={() => handleNavigate('privacy')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  Privacy Policy
                </button>
                <button type="button" onClick={() => handleNavigate('terms')} className="text-left transition-colors hover:text-[#9A7412] dark:hover:text-[#E8B93F] focus-visible:outline-2 focus-visible:outline-[#E8B93F] rounded">
                  Terms of Service
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-2.5">
              <h4 className="font-mono-num text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                Follow &amp; Connect
              </h4>
              <div className="flex flex-wrap gap-2">
                {safeUrl(cfg.instagram) && (
                  <a
                    href={safeUrl(cfg.instagram)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-full border border-black/15 dark:border-white/15 hover:border-[#D4AF37] hover:text-[#D4AF37] transition"
                  >
                    Instagram
                  </a>
                )}
                {safeUrl(cfg.telegram) && (
                  <a
                    href={safeUrl(cfg.telegram)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-full border border-black/15 dark:border-white/15 hover:border-[#D4AF37] hover:text-[#D4AF37] transition"
                  >
                    Telegram
                  </a>
                )}
                {safeUrl(cfg.x) && (
                  <a
                    href={safeUrl(cfg.x)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-full border border-black/15 dark:border-white/15 hover:border-[#D4AF37] hover:text-[#D4AF37] transition"
                  >
                    X / Twitter
                  </a>
                )}
                {safeUrl(cfg.youtube) && (
                  <a
                    href={safeUrl(cfg.youtube)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-full border border-black/15 dark:border-white/15 hover:border-[#D4AF37] hover:text-[#D4AF37] transition"
                  >
                    YouTube
                  </a>
                )}
                {safeUrl(cfg.facebook) && (
                  <a
                    href={safeUrl(cfg.facebook)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-full border border-black/15 dark:border-white/15 hover:border-[#D4AF37] hover:text-[#D4AF37] transition"
                  >
                    Facebook
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Complete Risk Disclosure & Copyright from Original Website */}
          <div className="pt-6 border-t border-black/10 dark:border-white/10 space-y-2.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            <p>
              <strong className="text-[#11141B] dark:text-slate-200">Risk disclosure.</strong> Trading Forex and cryptocurrencies carries a high level of risk and you can lose some or all of your money. Crypto prices can move sharply at any hour. Only trade with money you can afford to lose. Past results do not guarantee future results.
            </p>
            <p>
              VRSTRADE Trading Academy provides trading education and account management services. Managed accounts operate under an agreed profit-sharing arrangement set out in our Terms and Conditions. Capital in a managed account can be lost and profits are not guaranteed. Portfolio figures and statements are updated by your account manager.
            </p>
            <p>
              VRSTRADE is not a broker or exchange. Educational content is general information and is not personal financial advice. Nothing on this site is a promise of profit.
            </p>
            <p className="pt-1 font-medium text-[#11141B] dark:text-slate-300">
              &copy; {new Date().getFullYear()} VRSTRADE Trading Academy. All rights reserved.
            </p>
          </div>
        </div>
      </footer>

      <HelpDeskDrawer
        cfg={cfg}
        user={user}
        profile={profile}
        onSignIn={() => void handleSignIn()}
        onToast={showToast}
      />

      {portalModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Student Portal"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setPortalModalOpen(false);
            }
          }}
          className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-black/75 backdrop-blur-sm p-2.5 sm:p-5 flex items-start justify-center"
        >
          <div className="my-auto max-h-[92dvh] overflow-y-auto overscroll-contain w-full max-w-5xl rounded-2xl border border-[#D4AF37]/35 bg-[#E6E9EE] dark:bg-[#080A0E] shadow-2xl">
            <StudentDashboard
              cfg={effectiveCfg}
              user={user}
              profile={profile}
              enrollments={mergedMyEnrollments}
              students={mergedMyStudents}
              usdtOrders={myUsdtOrders}
              myPortfolio={myPortfolio}
              myManagedReq={myManagedReq}
              tickets={myTickets}
              initialTab="overview"
              isModal
              onCloseModal={() => setPortalModalOpen(false)}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onNavigate={handleNavigate}
              onToast={showToast}
            />
          </div>
        </div>
      )}

      <AuthSplitModal
        open={authModalState.open}
        initialMode={authModalState.mode}
        onClose={handleCloseAuthModal}
        onToast={showToast}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed top-20 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-lg border shadow-xl text-xs font-semibold ${
            toast.tone === 'err'
              ? 'border-rose-500/40 bg-rose-950 text-rose-200'
              : 'border-emerald-500/40 bg-[#11151B] text-emerald-300'
          }`}
        >
          {toast.tone === 'err' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
}
