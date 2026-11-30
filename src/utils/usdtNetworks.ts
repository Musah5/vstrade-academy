import type { UsdtConfig, UsdtNetworkItem } from '../types';

const BUILTIN_DEFAULTS: Record<string, { hint: string; defaultEnabled: boolean }> = {
  TRC20: {
    hint: 'TRON Network · Starts with "T" (34 chars)',
    defaultEnabled: true,
  },
  BEP20: {
    hint: 'BNB Smart Chain · Starts with "0x" (42 chars)',
    defaultEnabled: false,
  },
  ERC20: {
    hint: 'Ethereum Network · Starts with "0x" (42 chars)',
    defaultEnabled: true,
  },
};

export function normalizeUsdtNetworkName(raw: string): string {
  return (raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function getLegacyAddress(usdt: UsdtConfig, netName: string): string {
  if (netName === 'TRC20') return usdt.trc20Address || '';
  if (netName === 'BEP20') return usdt.bep20Address || '';
  if (netName === 'ERC20') return usdt.erc20Address || '';
  return '';
}

/**
 * Resolves the full network list (both active and disabled) for Admin Settings
 * and public USDT Desk consumption.
 *
 * Notice: When migrating older Firestore configs that lack `networkConfigs`,
 * BEP20 defaults to `enabled: false` until the admin explicitly enables it.
 */
export function getResolvedUsdtNetworks(usdt: UsdtConfig): UsdtNetworkItem[] {
  if (Array.isArray(usdt.networkConfigs) && usdt.networkConfigs.length > 0) {
    const seen = new Set<string>();
    const items: UsdtNetworkItem[] = [];
    for (const raw of usdt.networkConfigs) {
      const name = normalizeUsdtNetworkName(raw?.name || raw?.id || '');
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const builtin = BUILTIN_DEFAULTS[name];
      items.push({
        id: raw.id || name,
        name,
        depositAddress: (raw.depositAddress ?? getLegacyAddress(usdt, name)).trim(),
        hint: raw.hint?.trim() || builtin?.hint || `${name} Network Wallet Address`,
        enabled: Boolean(raw.enabled),
      });
    }
    return items;
  }

  const legacyList = Array.isArray(usdt.networks)
    ? usdt.networks.map(normalizeUsdtNetworkName).filter(Boolean)
    : [];

  const baseOrder = ['TRC20', 'BEP20', 'ERC20'];
  const allNames = Array.from(new Set([...baseOrder, ...legacyList]));

  return allNames.map((name) => {
    const builtin = BUILTIN_DEFAULTS[name];
    let enabled = true;
    if (name === 'BEP20') {
      // Disabled by default per desk preference unless explicitly saved in networkConfigs
      enabled = false;
    } else if (legacyList.length > 0 && (name === 'TRC20' || name === 'ERC20')) {
      enabled = legacyList.includes(name);
    } else if (builtin) {
      enabled = builtin.defaultEnabled;
    }
    return {
      id: name,
      name,
      depositAddress: getLegacyAddress(usdt, name),
      hint: builtin?.hint || `${name} Network Wallet Address`,
      enabled,
    };
  });
}

export function getEnabledUsdtNetworks(usdt: UsdtConfig): UsdtNetworkItem[] {
  return getResolvedUsdtNetworks(usdt).filter((n) => n.enabled && n.name.length > 0);
}

export function syncUsdtNetworkConfigs(
  usdt: UsdtConfig,
  nextConfigs: UsdtNetworkItem[]
): UsdtConfig {
  const cleaned: UsdtNetworkItem[] = nextConfigs.map((item) => {
    const name = normalizeUsdtNetworkName(item.name || item.id);
    return {
      ...item,
      id: item.id || name,
      name,
      depositAddress: (item.depositAddress || '').trim(),
      hint: item.hint?.trim() || BUILTIN_DEFAULTS[name]?.hint || `${name} Network Wallet Address`,
      enabled: Boolean(item.enabled),
    };
  });

  const trc = cleaned.find((n) => n.name === 'TRC20');
  const bep = cleaned.find((n) => n.name === 'BEP20');
  const erc = cleaned.find((n) => n.name === 'ERC20');

  return {
    ...usdt,
    networkConfigs: cleaned,
    networks: cleaned.filter((n) => n.enabled).map((n) => n.name),
    trc20Address: trc ? trc.depositAddress : usdt.trc20Address,
    bep20Address: bep ? bep.depositAddress : usdt.bep20Address,
    erc20Address: erc ? erc.depositAddress : usdt.erc20Address,
  };
}
