import type { Timestamp } from 'firebase/firestore';

export type FirestoreTimestamp = Timestamp | { seconds: number; nanoseconds: number } | Date | null | undefined;

export interface AppUser {
  uid: string;
  email: string;
  phone?: string;
  displayName: string;
  studentId?: string;
}

export interface MemberAccount {
  accountKey: string;
  uid: string;
  name: string;
  email?: string;
  whatsapp?: string;
  phoneKey?: string;
  passSalt: string;
  passHash: string;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  whatsapp: string;
  photo?: string;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface ProgramClass {
  id: string;
  name: string;
  tag: string;
  price: number;
  minPrice?: number;
  maxPrice?: number;
  negotiable: boolean;
  negotiationDeclinedMessage?: string;
  duration: string;
  mode: string;
  desc: string;
  features: string[];
  featured?: boolean;
}

export interface PaymentMethod {
  id: string;
  label: string;
  type: 'momo' | 'bank' | 'crypto' | 'cash';
  network?: string;
  accountName: string;
  accountNumber: string;
  note?: string;
  active: boolean;
}

export interface CurrencyRates {
  ghs: number;
  ngn: number;
  mode?: 'auto' | 'manual';
  spreadProgramGHS?: number;
  spreadProgramNGN?: number;
  spreadUsdtBuyGHS?: number;
  spreadUsdtSellGHS?: number;
  spreadUsdtBuyNGN?: number;
  spreadUsdtSellNGN?: number;
  lastLiveGHS?: number;
  lastLiveNGN?: number;
  lastFetchedAt?: string;
}

export interface UsdtNetworkItem {
  id: string;
  name: string;
  depositAddress: string;
  hint?: string;
  enabled: boolean;
}

export interface UsdtConfig {
  enabled: boolean;
  buyGHS: number;
  sellGHS: number;
  buyNGN: number;
  sellNGN: number;
  minUSDT: number;
  maxUSDT: number;
  networks: string[];
  networkConfigs?: UsdtNetworkItem[];
  trc20Address: string;
  bep20Address: string;
  erc20Address: string;
  momoNumber: string;
  momoName: string;
  opayNumber?: string;
  opayName?: string;
  bankDetails: string;
  bankAccountName?: string;
  buyEta: string;
  sellEta: string;
  videoUrl?: string;
  guideSteps: string[];
}

export interface ManagedConfig {
  enabled: boolean;
  minCapital: number;
  shareClient: number;
  shareAdmin: number;
  summary: string;
  terms: string;
  paymentMethods?: PaymentMethod[];
}

export interface HeroConfig {
  eyebrow: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  secondaryLabel: string;
  showPathCard: boolean;
  slideIntervalSec: number;
  overlayOpacity: number;
}

export interface ShowConfig {
  programs: boolean;
  calculator: boolean;
  trust: boolean;
  usdt: boolean;
  mentor: boolean;
  reviews: boolean;
  news: boolean;
  faqs: boolean;
  guide: boolean;
  support: boolean;
}

export interface StatItem {
  value: string;
  label: string;
}

export interface FaqItem {
  q: string;
  a: string;
}

export interface CertConfig {
  theme: 'black' | 'navy' | 'emerald' | 'burgundy' | 'ivory';
  bgColor?: string;
  accentColor?: string;
  textColor?: string;
  titleFont: string;
  nameFont: string;
  bodyFont: string;
  issuerTitle: string;
  signatureText: string;
  sealLabel: string;
}

export interface PromoCode {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minSpendUSD?: number;
  expiresAt: string;
  active: boolean;
  note?: string;
  createdAtIso?: string;
}

export interface SiteConfig {
  founderName: string;
  founderTitle: string;
  founderBio: string;
  storyStruggle: string;
  storyBreakthrough: string;
  storyPhilosophy: string;
  mentorPhoto: string;
  whatsapp: string;
  phone: string;
  email: string;
  hours: string;
  venue: string;
  instagram: string;
  x: string;
  youtube: string;
  telegram: string;
  facebook: string;
  payNote: string;
  guideTitle: string;
  mediaText: string;
  termsUrl: string;
  terms: string;
  cert: CertConfig;
  show: ShowConfig;
  usdt: UsdtConfig;
  managed: ManagedConfig;
  rates: CurrencyRates;
  hero: HeroConfig;
  stats: StatItem[];
  faqs: FaqItem[];
  payments: PaymentMethod[];
  paymentMethods?: PaymentMethod[];
  classes: ProgramClass[];
  promotions?: PromoCode[];
  updatedAt?: FirestoreTimestamp;
}

export interface HeroSlide {
  id: string;
  src: string;
  active: boolean;
  order: number;
  createdAt?: FirestoreTimestamp;
}

export interface Enrollment {
  id: string;
  ownerUid: string;
  name: string;
  email: string;
  whatsapp: string;
  phone2?: string;
  photo?: string;
  classId: string;
  className: string;
  listPrice: number;
  proposedPrice?: number;
  promoCode?: string;
  promoDiscountUSD?: number;
  amountUSD: number;
  amountGHS?: number;
  amountNGN?: number;
  payMethodId?: string;
  payMethod?: string;
  payAccount?: string;
  txn?: string;
  receipt?: string;
  receiptThumb?: string;
  message?: string;
  source?: 'online' | 'manual';
  status: 'unverified' | 'pending' | 'approved';
  studentId?: string;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
  approvedAt?: FirestoreTimestamp;
}

export interface StudentRecord {
  id: string;
  ownerUid: string;
  email?: string;
  name: string;
  program: string;
  accessCode?: string;
  codeHash?: string;
  certIssued: boolean;
  certNumber?: string;
  certDate?: string;
  certDateIso?: string;
  certProgram?: string;
  certTheme?: string;
  printsUsed: number;
  certLockedName?: string;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface UsdtOrder {
  id: string;
  ownerUid: string;
  side: 'buy' | 'sell';
  amount: number;
  cur: 'GHS' | 'NGN';
  rate: number;
  total: number;
  network: string;
  wallet?: string;
  payout?: string;
  txn?: string;
  receipt?: string;
  receiptThumb?: string;
  name: string;
  email: string;
  whatsapp: string;
  eta?: string;
  status: 'pending' | 'processing' | 'completed' | 'declined';
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface ManagedRequest {
  uid: string;
  name: string;
  whatsapp: string;
  email?: string;
  capital: number;
  brokerDetails?: string;
  payMethodId?: string;
  payMethod?: string;
  payAccount?: string;
  amountGHS?: number;
  amountNGN?: number;
  txn?: string;
  receipt?: string;
  receiptThumb?: string;
  paymentStatus?: 'awaiting_payment' | 'proof_submitted' | 'verified';
  agreed: boolean;
  status: 'pending' | 'approved' | 'declined';
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface PortfolioLogEntry {
  id: string;
  type: 'trade' | 'deposit' | 'withdrawal';
  amount: number;
  note: string;
  date: string;
  equityAfter: number;
}

export interface PortfolioHistoryPoint {
  date: string;
  equity: number;
}

export interface ManagedPortfolio {
  uid: string;
  name: string;
  whatsapp?: string;
  capital: number;
  adj: number;
  pl: number;
  equity: number;
  plPct?: number;
  status: 'active' | 'paused';
  managedBy?: string;
  shareClient?: number;
  shareAdmin?: number;
  note?: string;
  log: PortfolioLogEntry[];
  history: PortfolioHistoryPoint[];
  approvedAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface TicketReply {
  id: string;
  by: 'user' | 'staff';
  author: string;
  text: string;
  at: string;
}

export interface SupportTicket {
  id: string;
  ownerUid: string;
  name: string;
  contact: string;
  email?: string;
  whatsapp?: string;
  studentId?: string;
  subject: string;
  message: string;
  status: 'open' | 'answered' | 'closed';
  replies: TicketReply[];
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface Review {
  id: string;
  ownerUid: string;
  studentId?: string;
  name: string;
  program?: string;
  rating: number;
  text: string;
  photo?: string;
  status: 'pending' | 'published';
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface NewsPost {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  photo?: string;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface Lead {
  id: string;
  ownerUid: string;
  name: string;
  email: string;
  createdAt?: FirestoreTimestamp;
}

export interface StaffPerms {
  approvals: boolean;
  usdt: boolean;
  managed: boolean;
  support: boolean;
  news: boolean;
  settings?: boolean;
}

export interface StaffInvite {
  id: string;
  email: string;
  name: string;
  role: string;
  perms: StaffPerms;
  active: boolean;
  claimedUid?: string;
  createdAt?: FirestoreTimestamp;
}

export interface StaffMember {
  uid: string;
  inviteId: string;
  email: string;
  name: string;
  role: string;
  perms: StaffPerms;
  active: boolean;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface StaffAccount {
  staffId: string;
  name: string;
  role: string;
  perms: StaffPerms;
  active: boolean;
  passSalt: string;
  passHash: string;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export interface StaffTask {
  id: string;
  assigneeUid: string;
  assigneeInviteId?: string;
  assigneeStaffId?: string;
  assigneeName?: string;
  title: string;
  detail?: string;
  due?: string;
  priority?: 'low' | 'medium' | 'high';
  done: boolean;
  createdAt?: FirestoreTimestamp;
  updatedAt?: FirestoreTimestamp;
}

export type AppRoute =
  | 'home'
  | 'programs'
  | 'usdt'
  | 'enroll'
  | 'support'
  | 'terms'
  | 'privacy'
  | 'dashboard'
  | 'certificates'
  | 'transactions'
  | 'admin';
