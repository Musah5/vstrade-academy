export const MAX_FAILED_ATTEMPTS = 2;
export const COOLDOWN_DURATION_MS = 5 * 60 * 1000; // 5 minutes

export interface RateLimitEntry {
  attempts: number;
  lockedUntil: number;
}

export interface RateLimitStatus {
  attempts: number;
  lockedUntil: number;
  remainingMs: number;
  isLocked: boolean;
  attemptsLeft: number;
}

const memoryFallback = new Map<string, RateLimitEntry>();

function toStorageKey(bucket: string): string {
  const safeBucket = (bucket || 'default').replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 96);
  return `vrs_rl_${safeBucket}`;
}

function readRaw(key: string): RateLimitEntry | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<RateLimitEntry>;
        const attempts =
          typeof parsed.attempts === 'number' && Number.isFinite(parsed.attempts) && parsed.attempts >= 0
            ? Math.floor(parsed.attempts)
            : 0;
        const lockedUntil =
          typeof parsed.lockedUntil === 'number' && Number.isFinite(parsed.lockedUntil) && parsed.lockedUntil >= 0
            ? parsed.lockedUntil
            : 0;
        return { attempts, lockedUntil };
      }
    }
  } catch {
    // Fall back to in-memory map if storage is unavailable
  }
  return memoryFallback.get(key) || null;
}

function writeRaw(key: string, entry: RateLimitEntry): void {
  memoryFallback.set(key, entry);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, JSON.stringify(entry));
    }
  } catch {
    // Ignore storage quota/sandbox restrictions; memoryFallback already updated
  }
}

function removeRaw(key: string): void {
  memoryFallback.delete(key);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage removal errors
  }
}

export function readRateLimit(bucket: string, now = Date.now()): RateLimitStatus {
  const key = toStorageKey(bucket);
  const entry = readRaw(key);
  if (!entry) {
    return {
      attempts: 0,
      lockedUntil: 0,
      remainingMs: 0,
      isLocked: false,
      attemptsLeft: MAX_FAILED_ATTEMPTS,
    };
  }

  if (entry.lockedUntil > 0) {
    if (now < entry.lockedUntil) {
      return {
        attempts: entry.attempts,
        lockedUntil: entry.lockedUntil,
        remainingMs: entry.lockedUntil - now,
        isLocked: true,
        attemptsLeft: 0,
      };
    }
    // Cooldown expired cleanly -> reset attempts for a fresh cycle
    removeRaw(key);
    return {
      attempts: 0,
      lockedUntil: 0,
      remainingMs: 0,
      isLocked: false,
      attemptsLeft: MAX_FAILED_ATTEMPTS,
    };
  }

  const attempts = Math.min(MAX_FAILED_ATTEMPTS, Math.max(0, entry.attempts));
  return {
    attempts,
    lockedUntil: 0,
    remainingMs: 0,
    isLocked: false,
    attemptsLeft: Math.max(0, MAX_FAILED_ATTEMPTS - attempts),
  };
}

export function recordFailedAttempt(
  bucket: string,
  now = Date.now()
): RateLimitStatus & { justLocked: boolean } {
  const current = readRateLimit(bucket, now);
  if (current.isLocked) {
    return { ...current, justLocked: false };
  }

  const key = toStorageKey(bucket);
  const nextAttempts = current.attempts + 1;
  if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = now + COOLDOWN_DURATION_MS;
    writeRaw(key, { attempts: nextAttempts, lockedUntil });
    return {
      attempts: nextAttempts,
      lockedUntil,
      remainingMs: COOLDOWN_DURATION_MS,
      isLocked: true,
      attemptsLeft: 0,
      justLocked: true,
    };
  }

  writeRaw(key, { attempts: nextAttempts, lockedUntil: 0 });
  return {
    attempts: nextAttempts,
    lockedUntil: 0,
    remainingMs: 0,
    isLocked: false,
    attemptsLeft: MAX_FAILED_ATTEMPTS - nextAttempts,
    justLocked: false,
  };
}

export function clearRateLimit(bucket: string): void {
  removeRaw(toStorageKey(bucket));
}

export function formatCooldownTime(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
