import type { CurrencyRates, FirestoreTimestamp, ProgramClass, PromoCode } from '../types';

export function fmtUSD(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
}

export function fmtGHS(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  return `GH₵ ${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n)}`;
}

export function fmtNGN(val: number): string {
  const n = Number.isFinite(val) ? val : 0;
  return `₦${new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(n)}`;
}

export function convFromUSD(usd: number, rates: CurrencyRates): { ghs: number; ngn: number } {
  const safeUsd = Number.isFinite(usd) ? usd : 0;
  const ghsRate = Number(rates?.ghs) > 0 ? Number(rates.ghs) : 15.8;
  const ngnRate = Number(rates?.ngn) > 0 ? Number(rates.ngn) : 1650;
  return {
    ghs: Number((safeUsd * ghsRate).toFixed(2)),
    ngn: Math.round(safeUsd * ngnRate),
  };
}

export function getNegotiableRange(cls: ProgramClass): { enabled: boolean; min: number; max: number } {
  const basePrice = Number.isFinite(cls.price) && cls.price > 0 ? cls.price : 0;
  if (!cls.negotiable) {
    return { enabled: false, min: basePrice, max: basePrice };
  }
  const fallbackMin =
    basePrice >= 100
      ? Math.max(20, Math.floor((basePrice * 0.67) / 10) * 10)
      : Math.max(1, Math.round(basePrice * 0.7));
  const rawMin =
    Number.isFinite(cls.minPrice) && Number(cls.minPrice) > 0 ? Number(cls.minPrice) : fallbackMin;
  const rawMax =
    Number.isFinite(cls.maxPrice) && Number(cls.maxPrice) > 0 ? Number(cls.maxPrice) : basePrice;
  const min = Math.max(1, Math.min(rawMin, rawMax));
  const max = Math.max(min, rawMax);
  return { enabled: true, min, max };
}

export const DEFAULT_NEGOTIATION_DECLINED_MESSAGE =
  'Your proposed offer falls below our acceptable tuition floor for this program. Please submit a higher offer or leave the field blank to enroll at standard tuition.';

export interface NegotiationEvaluation {
  status: 'standard' | 'accepted' | 'declined_below_floor' | 'above_ceiling' | 'invalid';
  floorPrice: number;
  ceilingPrice: number;
  effectiveUsd: number;
  declinedTitle?: string;
  message?: string;
}

export function evaluateNegotiationOffer(
  cls: ProgramClass,
  rawInput: string | number
): NegotiationEvaluation {
  const range = getNegotiableRange(cls);
  const rawStr = typeof rawInput === 'number' ? String(rawInput) : (rawInput || '').trim();

  if (!cls.negotiable || rawStr === '') {
    return {
      status: 'standard',
      floorPrice: range.min,
      ceilingPrice: range.max,
      effectiveUsd: cls.price,
    };
  }

  const numeric = Number(rawStr);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return {
      status: 'invalid',
      floorPrice: range.min,
      ceilingPrice: range.max,
      effectiveUsd: cls.price,
      message: 'Enter a valid USD amount, or leave blank for standard tuition.',
    };
  }

  if (numeric < range.min) {
    const customMsg = (cls.negotiationDeclinedMessage || '').trim() || DEFAULT_NEGOTIATION_DECLINED_MESSAGE;
    return {
      status: 'declined_below_floor',
      floorPrice: range.min,
      ceilingPrice: range.max,
      effectiveUsd: cls.price,
      declinedTitle: 'Negotiation Declined',
      message: customMsg,
    };
  }

  if (numeric > range.max) {
    return {
      status: 'above_ceiling',
      floorPrice: range.min,
      ceilingPrice: range.max,
      effectiveUsd: cls.price,
      message:
        "We can't accept that amount — it exceeds the acceptable tuition range for this program. Please lower your offer or leave blank for standard tuition.",
    };
  }

  return {
    status: 'accepted',
    floorPrice: range.min,
    ceilingPrice: range.max,
    effectiveUsd: numeric,
  };
}

export function normalizePromoCode(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

export function isPromoExpired(promo: PromoCode, nowMs = Date.now()): boolean {
  if (!promo.expiresAt) return false;
  const expMs = Date.parse(promo.expiresAt);
  if (!Number.isFinite(expMs)) return false;
  return expMs <= nowMs;
}

export function formatPromoRemaining(expiresAt?: string, nowMs = Date.now()): string {
  if (!expiresAt) return 'No expiry';
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) return 'Invalid date';
  const diff = expMs - nowMs;
  if (diff <= 0) return 'Expired';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `Ends in ${Math.max(1, mins)}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    const remM = mins % 60;
    return `Ends in ${hours}h${remM > 0 ? ` ${remM}m` : ''}`;
  }
  const days = Math.floor(hours / 24);
  const remH = hours % 24;
  return `Ends in ${days}d${remH > 0 ? ` ${remH}h` : ''}`;
}

export function computePromoDiscount(
  promo: PromoCode,
  baseUsd: number,
  nowMs = Date.now()
): { valid: boolean; reason?: string; discountUSD: number; finalUSD: number } {
  const cleanBase = Math.max(0, Number(baseUsd) || 0);
  if (!promo.active) {
    return { valid: false, reason: 'This promotion code is currently paused.', discountUSD: 0, finalUSD: cleanBase };
  }
  if (isPromoExpired(promo, nowMs)) {
    return { valid: false, reason: 'This promotion code has expired.', discountUSD: 0, finalUSD: cleanBase };
  }
  const minSpend = Number(promo.minSpendUSD || 0);
  if (minSpend > 0 && cleanBase < minSpend) {
    return {
      valid: false,
      reason: `This code requires a minimum tuition of ${fmtUSD(minSpend)}.`,
      discountUSD: 0,
      finalUSD: cleanBase,
    };
  }
  const val = Math.max(0, Number(promo.discountValue || 0));
  const rawDiscount =
    promo.discountType === 'percent'
      ? (cleanBase * Math.min(95, val)) / 100
      : val;
  const maxAllowedDiscount = Math.max(0, cleanBase - 1);
  const discountUSD = Number(Math.min(maxAllowedDiscount, rawDiscount).toFixed(2));
  const finalUSD = Number(Math.max(1, cleanBase - discountUSD).toFixed(2));
  return { valid: true, discountUSD, finalUSD };
}

export function tsToMs(ts: FirestoreTimestamp): number {
  if (!ts) return 0;
  if (ts instanceof Date) return ts.getTime();
  if (typeof (ts as { toMillis?: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof (ts as { seconds?: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function fmtDate(ts: FirestoreTimestamp, includeTime = false): string {
  const ms = tsToMs(ts);
  if (!ms) return 'Just now';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(ms));
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function prettyCertDate(iso?: string): string {
  if (!iso) {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date());
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

export function makeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

const VISITOR_UID_KEY = 'vrs_visitor_uid_v1';
let memoryVisitorUid = '';

export function getOrCreateVisitorUid(): string {
  if (memoryVisitorUid) return memoryVisitorUid;
  const fallbackId = makeId('VIS');
  if (typeof window === 'undefined') {
    memoryVisitorUid = fallbackId;
    return memoryVisitorUid;
  }
  try {
    const existing = (window.localStorage.getItem(VISITOR_UID_KEY) || '').trim();
    if (/^[a-zA-Z0-9_-]{6,128}$/.test(existing)) {
      memoryVisitorUid = existing;
      return existing;
    }
    window.localStorage.setItem(VISITOR_UID_KEY, fallbackId);
    memoryVisitorUid = fallbackId;
    return fallbackId;
  } catch {
    memoryVisitorUid = fallbackId;
    return fallbackId;
  }
}

export function makeAccessCode(length = 8): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export async function sha256Hex(input: string): Promise<string> {
  const buf = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function normalizeStaffId(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 40);
}

export function nextStaffId(existingIds: string[]): string {
  const prefix = 'VRS-STF-';
  let maxSeq = 0;
  for (const id of existingIds) {
    const clean = (id || '').toUpperCase();
    if (clean.startsWith(prefix)) {
      const n = parseInt(clean.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(2, '0')}`;
}

export function generateRandomSalt(byteLength = 12): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashStaffPassword(
  password: string,
  salt?: string
): Promise<{ salt: string; hash: string }> {
  const usedSalt = salt || generateRandomSalt(12);
  const hash = await sha256Hex(`${usedSalt}:${password}`);
  return { salt: usedSalt, hash };
}

export function detectCountryLabel(phone?: string): string {
  const clean = (phone || '').replace(/[\s()-]/g, '');
  if (clean.startsWith('+233') || clean.startsWith('233') || clean.startsWith('05') || clean.startsWith('02')) return 'Ghana';
  if (clean.startsWith('+234') || clean.startsWith('234')) return 'Nigeria';
  if (clean.startsWith('+44')) return 'UK';
  if (clean.startsWith('+1')) return 'USA/CA';
  if (clean.startsWith('+27')) return 'South Africa';
  if (clean.startsWith('+254')) return 'Kenya';
  if (clean.startsWith('+256')) return 'Uganda';
  if (clean.startsWith('+237')) return 'Cameroon';
  if (clean.startsWith('+225')) return 'Ivory Coast';
  if (clean.startsWith('+971')) return 'UAE';
  if (clean.startsWith('+49')) return 'Germany';
  if (clean.startsWith('+33')) return 'France';
  if (clean.startsWith('+91')) return 'India';
  return 'International';
}

export function buildWhatsAppLink(phone: string, text?: string): string {
  const digits = (phone || '').replace(/[^\d]/g, '');
  if (!digits) return '#';
  const msg = text ? `?text=${encodeURIComponent(text)}` : '';
  return `https://wa.me/${digits}${msg}`;
}

export function safeUrl(url?: string): string {
  if (!url) return '';
  const cleaned = url.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (/^(https?:|mailto:|tel:|#)/i.test(cleaned)) return cleaned;
  return '';
}

const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_PDF_DATA_URL_RE =
  /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i;

export function isSafeImageDataUrl(val?: string | null, maxLen = 600_000): boolean {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > maxLen) return false;
  return SAFE_IMAGE_DATA_URL_RE.test(trimmed);
}

export function safeReceiptUrl(val?: string | null): {
  valid: boolean;
  isPdf: boolean;
  url: string;
} {
  if (!val || typeof val !== 'string') {
    return { valid: false, isPdf: false, url: '' };
  }
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 650_000) {
    return { valid: false, isPdf: false, url: '' };
  }
  if (SAFE_PDF_DATA_URL_RE.test(trimmed)) {
    return { valid: true, isPdf: true, url: trimmed };
  }
  if (SAFE_IMAGE_DATA_URL_RE.test(trimmed)) {
    return { valid: true, isPdf: false, url: trimmed };
  }
  if (/^https:\/\//i.test(trimmed)) {
    return { valid: true, isPdf: false, url: safeUrl(trimmed) };
  }
  return { valid: false, isPdf: false, url: '' };
}

export function sanitizeSummaryField(val: unknown, maxLen = 240): string {
  return String(val ?? '')
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function toYoutubeEmbed(url?: string): string {
  if (!url) return '';
  const s = url.trim();
  const ytMatch = s.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{6,})/);
  if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;
  const vimeoMatch = s.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  return '';
}

export function nextStudentId(existingIds: string[]): string {
  const year = new Date().getFullYear();
  const prefix = `VRS-${year}-`;
  let maxSeq = 0;
  for (const id of existingIds) {
    if (id.startsWith(prefix)) {
      const n = parseInt(id.slice(prefix.length), 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const esc = (v: string | number) => {
    if (typeof v === 'number' && Number.isFinite(v)) {
      return String(v);
    }
    let s = String(v ?? '').replace(/\0/g, '');
    if (/^\s*[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface WalletValidationResult {
  valid: boolean;
  reason: string;
  expectedHint: string;
  normalized: string;
}

export function validateWalletAddress(address: string, network: string): WalletValidationResult {
  const normalized = (address || '').trim();
  const net = (network || 'TRC20').trim().toUpperCase();

  let expectedHint = `Valid ${network} wallet address (26–64 characters, no spaces).`;
  let pattern = /^[A-Za-z0-9:_-]{26,64}$/;

  if (net === 'TRC20' || net === 'TRON') {
    expectedHint = 'TRC20 addresses start with "T" and must be exactly 34 Base58 characters.';
    pattern = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;
  } else if (
    net === 'BEP20' ||
    net === 'ERC20' ||
    net === 'BSC' ||
    net === 'ETH' ||
    net === 'POLYGON' ||
    net === 'MATIC' ||
    net === 'ARBITRUM' ||
    net === 'ARB' ||
    net === 'OPTIMISM' ||
    net === 'BASE'
  ) {
    expectedHint = `${network} addresses start with "0x" followed by 40 hex characters (42 total).`;
    pattern = /^0x[a-fA-F0-9]{40}$/;
  } else if (net === 'SOL' || net === 'SOLANA') {
    expectedHint = 'Solana addresses are 32–44 Base58 characters with no spaces.';
    pattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  } else if (net === 'TON') {
    expectedHint = 'TON addresses start with EQ or UQ followed by 46 characters.';
    pattern = /^(EQ|UQ)[A-Za-z0-9_-]{46}$/;
  }

  if (!normalized) {
    return {
      valid: false,
      reason: `Enter your ${network} wallet address.`,
      expectedHint,
      normalized,
    };
  }

  if (/\s/.test(normalized)) {
    return {
      valid: false,
      reason: 'Remove spaces inside your wallet address.',
      expectedHint,
      normalized,
    };
  }

  if ((net === 'TRC20' || net === 'TRON') && /^0x/i.test(normalized)) {
    return {
      valid: false,
      reason: 'That looks like a BEP20/ERC20 (0x...) address — switch network or paste a "T..." TRC20 address.',
      expectedHint,
      normalized,
    };
  }

  if (
    (net === 'BEP20' || net === 'ERC20' || net === 'BSC' || net === 'ETH') &&
    /^T[1-9A-HJ-NP-Za-km-z]{20,}$/.test(normalized)
  ) {
    return {
      valid: false,
      reason: `That looks like a TRC20 (T...) address — switch network or paste a "0x..." ${network} address.`,
      expectedHint,
      normalized,
    };
  }

  if (!pattern.test(normalized)) {
    const lengthNote =
      net === 'TRC20' || net === 'TRON'
        ? ` (entered ${normalized.length}/34 chars)`
        : net === 'BEP20' || net === 'ERC20'
        ? ` (entered ${normalized.length}/42 chars)`
        : '';
    return {
      valid: false,
      reason: `Invalid ${network} address format${lengthNote}. ${expectedHint}`,
      expectedHint,
      normalized,
    };
  }

  return {
    valid: true,
    reason: `Valid ${network} wallet format verified.`,
    expectedHint,
    normalized,
  };
}

export interface PayoutValidationResult {
  valid: boolean;
  reason: string;
  expectedHint: string;
  normalized: string;
}

export function validatePayoutDestination(payout: string): PayoutValidationResult {
  const normalized = (payout || '').trim();
  const expectedHint = 'Include provider/bank, account number (8+ digits), and account holder name.';
  if (!normalized) {
    return {
      valid: false,
      reason: 'Enter your MoMo, OPay, or Bank payout account details.',
      expectedHint,
      normalized,
    };
  }
  const digitCount = (normalized.match(/\d/g) || []).length;
  const hasLetters = /[A-Za-z]{2,}/.test(normalized);
  if (normalized.length < 10 || digitCount < 8 || !hasLetters) {
    return {
      valid: false,
      reason: 'Include full account number (at least 8 digits) plus provider/bank & account name.',
      expectedHint,
      normalized,
    };
  }
  return {
    valid: true,
    reason: 'Payout destination format looks complete.',
    expectedHint,
    normalized,
  };
}

export function scrollToFirstError(elements: Array<HTMLElement | null | undefined>): void {
  const target = elements.find((el): el is HTMLElement => Boolean(el));
  if (!target) return;

  try {
    target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  } catch {
    target.scrollIntoView(true);
  }

  const focusable = target.matches('input, select, textarea, button')
    ? target
    : target.querySelector<HTMLElement>('input, select, textarea, button');

  if (focusable) {
    window.setTimeout(() => {
      try {
        focusable.focus({ preventScroll: true });
      } catch {
        focusable.focus();
      }
    }, 240);
  }
}

