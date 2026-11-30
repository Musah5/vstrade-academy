import type { SiteConfig } from '../types';

export interface LiveFxSnapshot {
  ghs: number;
  ngn: number;
  fetchedAt: string;
  source: 'live' | 'cache' | 'fallback';
}

export interface EffectiveConfigResult {
  effectiveCfg: SiteConfig;
  baseGHS: number;
  baseNGN: number;
  isManual: boolean;
  rateSourceLabel: string;
}

const FX_STORAGE_KEY = 'vrs-usdt-fx-cache-v2';
const FX_TTL_MS = 60 * 1000; // 60 seconds live CoinGecko refresh interval
const COINGECKO_USDT_URL =
  'https://api.coingecko.com/api/v3/simple/price?ids=tether&vs_currencies=ghs,ngn';

function readCachedFx(): { ghs: number; ngn: number; fetchedAt: string; savedAtMs: number } | null {
  try {
    const raw = localStorage.getItem(FX_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      ghs?: number;
      ngn?: number;
      fetchedAt?: string;
      savedAtMs?: number;
    };
    if (
      typeof parsed.ghs === 'number' &&
      parsed.ghs > 0 &&
      typeof parsed.ngn === 'number' &&
      parsed.ngn > 0 &&
      parsed.fetchedAt
    ) {
      return {
        ghs: parsed.ghs,
        ngn: parsed.ngn,
        fetchedAt: parsed.fetchedAt,
        savedAtMs: Number(parsed.savedAtMs || 0),
      };
    }
  } catch {
    // Ignore storage read errors in private/sandboxed browsing
  }
  return null;
}

function writeCachedFx(ghs: number, ngn: number, fetchedAt: string): void {
  try {
    localStorage.setItem(
      FX_STORAGE_KEY,
      JSON.stringify({ ghs, ngn, fetchedAt, savedAtMs: Date.now() })
    );
  } catch {
    // Ignore storage write errors
  }
}

export async function fetchLiveUsdtRates(
  force = false,
  fallbackRates?: { ghs?: number; ngn?: number; fetchedAt?: string }
): Promise<LiveFxSnapshot> {
  const cached = readCachedFx();
  if (!force && cached && Date.now() - cached.savedAtMs < FX_TTL_MS) {
    return {
      ghs: cached.ghs,
      ngn: cached.ngn,
      fetchedAt: cached.fetchedAt,
      source: 'cache',
    };
  }

  const dbGHS = Number(fallbackRates?.ghs) > 0 ? Number(fallbackRates?.ghs) : 0;
  const dbNGN = Number(fallbackRates?.ngn) > 0 ? Number(fallbackRates?.ngn) : 0;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6500);

  try {
    const res = await fetch(COINGECKO_USDT_URL, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`CoinGecko API HTTP ${res.status}`);
    const json = (await res.json()) as {
      tether?: { ghs?: number; ngn?: number };
    };

    const liveGHS = Number(json?.tether?.ghs);
    const liveNGN = Number(json?.tether?.ngn);

    if (Number.isFinite(liveGHS) && liveGHS > 0) {
      const resolvedNGN =
        Number.isFinite(liveNGN) && liveNGN > 0
          ? Math.round(liveNGN)
          : cached?.ngn || dbNGN || 1650;
      const fetchedAt = new Date().toISOString();
      const roundedGHS = Number(liveGHS.toFixed(2));
      writeCachedFx(roundedGHS, resolvedNGN, fetchedAt);
      return {
        ghs: roundedGHS,
        ngn: resolvedNGN,
        fetchedAt,
        source: 'live',
      };
    }
    throw new Error('Malformed CoinGecko USDT/GHS response');
  } catch {
    // Fall back to the last cached database rate (or fresh localStorage cache if newer)
    if (dbGHS > 0 && dbNGN > 0) {
      const dbTimeMs = fallbackRates?.fetchedAt ? Date.parse(fallbackRates.fetchedAt) : 0;
      if (cached && cached.savedAtMs > (Number.isFinite(dbTimeMs) ? dbTimeMs : 0)) {
        return {
          ghs: cached.ghs,
          ngn: cached.ngn,
          fetchedAt: cached.fetchedAt,
          source: 'fallback',
        };
      }
      return {
        ghs: Number(dbGHS.toFixed(2)),
        ngn: Math.round(dbNGN),
        fetchedAt: fallbackRates?.fetchedAt || '',
        source: 'fallback',
      };
    }
    if (cached) {
      return {
        ghs: cached.ghs,
        ngn: cached.ngn,
        fetchedAt: cached.fetchedAt,
        source: 'fallback',
      };
    }
    return {
      ghs: 15.8,
      ngn: 1650,
      fetchedAt: '',
      source: 'fallback',
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export const fetchLiveUsdRates = fetchLiveUsdtRates;

export function computeEffectiveConfig(
  cfg: SiteConfig,
  liveFx: LiveFxSnapshot | null
): EffectiveConfigResult {
  const isManual = cfg.rates?.mode === 'manual';

  if (isManual) {
    return {
      effectiveCfg: cfg,
      baseGHS: Number(cfg.rates.ghs || 15.8),
      baseNGN: Number(cfg.rates.ngn || 1650),
      isManual: true,
      rateSourceLabel: 'Manual Rate Lock Override',
    };
  }

  const baseGHS =
    liveFx?.ghs && liveFx.ghs > 0
      ? liveFx.ghs
      : Number(cfg.rates.lastLiveGHS || cfg.rates.ghs || 15.8);
  const baseNGN =
    liveFx?.ngn && liveFx.ngn > 0
      ? liveFx.ngn
      : Number(cfg.rates.lastLiveNGN || cfg.rates.ngn || 1650);

  // Unified USDT/GHS base + Admin Fixed Profit Margin across all calculators & sections
  const progGHS = Number(Math.max(0.1, baseGHS + Number(cfg.rates.spreadProgramGHS ?? 0)).toFixed(2));
  const progNGN = Math.round(Math.max(1, baseNGN + Number(cfg.rates.spreadProgramNGN ?? 0)));

  const buyProfitGHS = Number(cfg.rates.spreadUsdtBuyGHS ?? 0.3);
  const sellProfitGHS = Math.abs(Number(cfg.rates.spreadUsdtSellGHS ?? -0.2));
  const buyProfitNGN = Number(cfg.rates.spreadUsdtBuyNGN ?? 30);
  const sellProfitNGN = Math.abs(Number(cfg.rates.spreadUsdtSellNGN ?? -25));

  const buyGHS = Number(Math.max(0.1, baseGHS + buyProfitGHS).toFixed(2));
  const sellGHS = Number(Math.max(0.1, baseGHS - sellProfitGHS).toFixed(2));
  const buyNGN = Math.round(Math.max(1, baseNGN + buyProfitNGN));
  const sellNGN = Math.round(Math.max(1, baseNGN - sellProfitNGN));

  const effectiveCfg: SiteConfig = {
    ...cfg,
    rates: {
      ...cfg.rates,
      ghs: progGHS,
      ngn: progNGN,
      lastLiveGHS: baseGHS,
      lastLiveNGN: baseNGN,
      lastFetchedAt: liveFx?.fetchedAt || cfg.rates.lastFetchedAt,
    },
    usdt: {
      ...cfg.usdt,
      buyGHS,
      sellGHS,
      buyNGN,
      sellNGN,
    },
  };

  return {
    effectiveCfg,
    baseGHS,
    baseNGN,
    isManual: false,
    rateSourceLabel:
      liveFx?.source === 'fallback'
        ? 'Cached DB USDT/GHS + Margin'
        : 'Live CoinGecko USDT/GHS + Margin',
  };
}
