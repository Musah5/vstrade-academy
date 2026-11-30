import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Award,
  Briefcase,
  Coins,
  GraduationCap,
  HelpCircle,
  Moon,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import type { AppRoute } from '../types';
import { getInitials, useUserAvatar } from '../utils/avatar';
import { KineticLogo } from './KineticLogo';

interface HeaderProps {
  route: AppRoute;
  activeSection?: string;
  portalModalOpen?: boolean;
  onNavigate: (route: AppRoute, sectionId?: string) => void;
  onOpenPortal?: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  user: User | null;
  onSignIn: (mode?: 'signin' | 'create') => void;
  usdtEnabled: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  route,
  activeSection = 'programs',
  portalModalOpen = false,
  onNavigate,
  onOpenPortal,
  theme,
  onToggleTheme,
  user,
  onSignIn,
  usdtEnabled,
}) => {
  const [avatarFailed, setAvatarFailed] = useState(false);
  const avatarUrl = useUserAvatar(user?.uid);
  const initials = getInitials(user?.displayName, user?.email);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarUrl, user?.uid]);

  const isNavItemActive = (targetRoute: AppRoute, sectionId?: string): boolean => {
    if (portalModalOpen) return false;
    if (targetRoute === 'home' && sectionId) {
      if (sectionId === 'programs') {
        return (
          (route === 'home' &&
            activeSection !== 'usdt' &&
            activeSection !== 'managed-account' &&
            activeSection !== 'faqs') ||
          route === 'programs'
        );
      }
      if (sectionId === 'usdt') {
        return (route === 'home' && activeSection === 'usdt') || route === 'usdt';
      }
      return route === 'home' && activeSection === sectionId;
    }
    return route === targetRoute && !sectionId;
  };

  const navLink = (
    label: string,
    targetRoute: AppRoute,
    sectionId?: string
  ) => {
    const active = isNavItemActive(targetRoute, sectionId);
    const isUsdt = sectionId === 'usdt';
    return (
      <button
        type="button"
        onClick={() => onNavigate(targetRoute, sectionId)}
        aria-current={active ? 'page' : undefined}
        className={`text-sm font-medium transition-all whitespace-nowrap shrink-0 rounded-lg px-2.5 py-1.5 focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
          active && isUsdt
            ? 'border border-[#9A7412]/60 dark:border-[#E8B93F]/70 bg-[#E8B93F]/18 text-[#7C5B08] dark:text-[#F3CE68] font-bold shadow-[0_0_14px_rgba(180,138,20,0.22)] dark:shadow-[0_0_16px_rgba(243,206,104,0.28)]'
            : active
            ? 'vrs-accent-gold bg-[#E8B93F]/12 font-semibold'
            : 'text-slate-700 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
        }`}
      >
        <span className="pointer-events-none">{label}</span>
      </button>
    );
  };

  const mobileBottomItems: {
    id: string;
    label: string;
    route: AppRoute;
    sectionId?: string;
    icon: React.FC<{ className?: string }>;
    active: boolean;
    isPortal?: boolean;
    isUsdt?: boolean;
  }[] = [
    {
      id: 'm-programs',
      label: 'Programs',
      route: 'home',
      sectionId: 'programs',
      icon: GraduationCap,
      active: isNavItemActive('home', 'programs'),
    },
    usdtEnabled
      ? {
          id: 'm-usdt',
          label: 'USDT Desk',
          route: 'home',
          sectionId: 'usdt',
          icon: Coins,
          active: isNavItemActive('home', 'usdt'),
          isUsdt: true,
        }
      : {
          id: 'm-managed',
          label: 'Managed',
          route: 'home',
          sectionId: 'managed-account',
          icon: Briefcase,
          active: isNavItemActive('home', 'managed-account'),
        },
    {
      id: 'm-portal',
      label: 'Portal',
      route: 'dashboard',
      icon: UserIcon,
      active: Boolean(portalModalOpen) || route === 'dashboard' || route === 'transactions',
      isPortal: true,
    },
    {
      id: 'm-certs',
      label: 'Certs',
      route: 'certificates',
      icon: Award,
      active: !portalModalOpen && route === 'certificates',
    },
    {
      id: 'm-support',
      label: 'Support',
      route: 'support',
      icon: HelpCircle,
      active: !portalModalOpen && route === 'support',
    },
  ];

  const showDynamicAvatar = Boolean(user && avatarUrl && !avatarFailed);

  return (
    <>
      <header className="sticky top-0 z-40 h-16 vrs-glass !border-x-0 !border-t-0">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Left: Kinetic Logo Lockup */}
          <KineticLogo
            onClick={() => onNavigate('home', 'top')}
          />

          {/* Center: Primary Navigation */}
          <nav className="hidden lg:flex items-center gap-1.5" aria-label="Primary navigation">
            {navLink('Programs', 'home', 'programs')}
            {usdtEnabled && navLink('USDT Desk', 'home', 'usdt')}
            {navLink('Managed', 'home', 'managed-account')}
            {navLink('Certificate Hub', 'certificates')}
            {navLink('FAQs', 'home', 'faqs')}
          </nav>

          {/* Right: Clean Top Utilities (No ☰ menu, no admin button, no duplicate top profile) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="vrs-btn-secondary w-9 h-9 !p-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {!user && (
              <button
                type="button"
                onClick={() => onSignIn('signin')}
                className="hidden sm:inline-flex vrs-btn-secondary h-9 px-3.5 text-xs"
              >
                Sign In
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('enroll')}
              className="vrs-btn-primary h-9 px-3.5 sm:px-4 text-xs"
            >
              Enroll Now
            </button>
          </div>
        </div>
      </header>

      {/* Single Bottom Navigation Bar (1-Tap Pop-Up Student Portal Entry with Dynamic Avatar) */}
      <nav
        aria-label="Bottom quick navigation"
        className="fixed bottom-0 inset-x-0 z-50 min-h-[3.5rem] pb-[env(safe-area-inset-bottom)] lg:bottom-3 lg:inset-x-auto lg:left-1/2 lg:-translate-x-1/2 lg:w-[min(520px,calc(100vw-2rem))] lg:min-h-0 lg:h-14 lg:pb-0 lg:rounded-2xl vrs-popover-surface !border-x-0 !border-b-0 lg:!border"
      >
        <div className="max-w-md lg:max-w-none mx-auto h-14 grid grid-cols-5 items-center gap-0.5 px-1.5 sm:px-2">
          {mobileBottomItems.map((item) => {
            const Icon = item.icon;
            const isUsdtActive = Boolean(item.isUsdt && item.active);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={item.active ? 'page' : undefined}
                onClick={() => {
                  if (item.isPortal && onOpenPortal) {
                    onOpenPortal();
                  } else {
                    onNavigate(item.route, item.sectionId);
                  }
                }}
                className={`relative h-12 min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-all focus-visible:outline-2 focus-visible:outline-[#D4AF37] ${
                  isUsdtActive
                    ? 'border border-[#9A7412]/70 dark:border-[#E8B93F]/80 bg-[#E8B93F]/20 dark:bg-[#E8B93F]/18 text-[#7C5B08] dark:text-[#F3CE68] font-bold shadow-[0_0_16px_rgba(180,138,20,0.3)] dark:shadow-[0_0_18px_rgba(243,206,104,0.38)]'
                    : item.active
                    ? 'border border-[#9A7412]/30 dark:border-[#E8B93F]/35 bg-[#E8B93F]/12 vrs-accent-gold font-bold'
                    : 'border border-transparent text-slate-600 dark:text-slate-300 hover:text-[#11141B] dark:hover:text-white'
                }`}
              >
                {item.active && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-0.5 rounded-full ${
                      isUsdtActive
                        ? 'w-8 h-1 bg-[#9A7412] dark:bg-[#F3CE68] shadow-[0_0_10px_rgba(232,185,63,0.75)]'
                        : 'w-6 h-0.5 bg-[#E8B93F]'
                    }`}
                  />
                )}

                {item.isPortal ? (
                  showDynamicAvatar ? (
                    <img
                      src={avatarUrl!}
                      alt={user?.displayName || 'Student profile'}
                      onError={() => setAvatarFailed(true)}
                      className={`pointer-events-none w-5 h-5 rounded-full object-cover shrink-0 border ${
                        item.active
                          ? 'border-[#E8B93F] ring-1 ring-[#E8B93F]/60'
                          : 'border-black/20 dark:border-white/25'
                      }`}
                    />
                  ) : user ? (
                    <span
                      className={`pointer-events-none w-5 h-5 rounded-full font-mono-num text-[9px] font-extrabold flex items-center justify-center shrink-0 border ${
                        item.active
                          ? 'bg-[#E8B93F] text-[#080A0E] border-[#E8B93F]'
                          : 'bg-[#E8B93F]/20 text-[#9A7412] dark:text-[#E8B93F] border-[#E8B93F]/55'
                      }`}
                    >
                      {initials}
                    </span>
                  ) : (
                    <Icon className="pointer-events-none w-4 h-4 shrink-0" />
                  )
                ) : (
                  <Icon
                    className={`pointer-events-none shrink-0 ${
                      isUsdtActive ? 'w-[18px] h-[18px] stroke-[2.4]' : 'w-4 h-4'
                    }`}
                  />
                )}

                <span
                  className={`pointer-events-none text-[10px] leading-none whitespace-nowrap ${
                    isUsdtActive ? 'font-extrabold tracking-tight' : ''
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
};

