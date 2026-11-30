import { useEffect, useState } from 'react';
import { isSafeImageDataUrl } from './format';

const AVATAR_EVENT = 'vrs-avatar-changed';
const MAX_AVATAR_DATA_URL_LEN = 240_000;

export function getAvatarStorageKey(uid: string): string {
  const cleanUid = (uid || '').replace(/[^a-zA-Z0-9_-]/g, '');
  return `vrs-user-avatar-${cleanUid}`;
}

export function loadStoredAvatar(uid?: string | null): string {
  if (!uid || typeof window === 'undefined') return '';
  try {
    const raw = window.localStorage.getItem(getAvatarStorageKey(uid)) || '';
    return isSafeImageDataUrl(raw, MAX_AVATAR_DATA_URL_LEN) ? raw : '';
  } catch {
    return '';
  }
}

export function saveStoredAvatar(uid: string, dataUrl: string): boolean {
  if (!uid || typeof window === 'undefined') return false;
  if (!isSafeImageDataUrl(dataUrl, MAX_AVATAR_DATA_URL_LEN)) return false;
  try {
    window.localStorage.setItem(getAvatarStorageKey(uid), dataUrl);
    window.dispatchEvent(
      new CustomEvent(AVATAR_EVENT, { detail: { uid, avatar: dataUrl } })
    );
    return true;
  } catch {
    return false;
  }
}

export function clearStoredAvatar(uid: string): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getAvatarStorageKey(uid));
    window.dispatchEvent(
      new CustomEvent(AVATAR_EVENT, { detail: { uid, avatar: '' } })
    );
  } catch {
    // Ignore storage removal errors
  }
}

export function getInitials(name?: string | null, email?: string | null): string {
  const cleanName = (name || '').trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const cleanEmail = (email || '').trim();
  if (cleanEmail) return cleanEmail.slice(0, 2).toUpperCase();
  return 'VR';
}

export function useUserAvatar(uid?: string | null): string {
  const [avatar, setAvatar] = useState<string>(() => loadStoredAvatar(uid));

  useEffect(() => {
    setAvatar(loadStoredAvatar(uid));
    if (!uid || typeof window === 'undefined') return;

    const onAvatarChange = (e: Event) => {
      const detail = (e as CustomEvent<{ uid?: string; avatar?: string }>).detail;
      if (detail?.uid === uid) {
        const next = detail.avatar || '';
        setAvatar(isSafeImageDataUrl(next, MAX_AVATAR_DATA_URL_LEN) ? next : '');
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === getAvatarStorageKey(uid)) {
        const next = e.newValue || '';
        setAvatar(isSafeImageDataUrl(next, MAX_AVATAR_DATA_URL_LEN) ? next : '');
      }
    };

    window.addEventListener(AVATAR_EVENT, onAvatarChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(AVATAR_EVENT, onAvatarChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [uid]);

  return avatar;
}
