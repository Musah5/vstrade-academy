import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Database,
  FileText,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { AppRoute, SiteConfig } from '../types';

interface TermsViewProps {
  cfg: SiteConfig;
  initialTab?: 'terms' | 'privacy';
  onNavigate: (route: AppRoute, sectionId?: string) => void;
}

export const TermsView: React.FC<TermsViewProps> = ({
  cfg,
  initialTab = 'terms',
  onNavigate,
}) => {
  const [activeTab, setActiveTab] = useState<'terms' | 'privacy'>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const customBlocks = (cfg.terms || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const switchTab = (tab: 'terms' | 'privacy') => {
    setActiveTab(tab);
    onNavigate(tab);
  };

  return (
    <section className="py-12 sm:py-16">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onNavigate('home', 'top')}
            className="vrs-btn-secondary h-9 px-3.5 text-xs"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Academy
          </button>

          {/* Segmented Legal Document Switcher */}
          <div
            role="tablist"
            aria-label="Legal documents"
            className="inline-flex rounded-xl border border-black/10 dark:border-white/10 bg-[#ECEFF3] dark:bg-[#0B0E11] p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'privacy'}
              onClick={() => switchTab('privacy')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === 'privacy'
                  ? 'bg-[#E8B93F] text-[#080A0E]'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              Privacy Policy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'terms'}
              onClick={() => switchTab('terms')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
                activeTab === 'terms'
                  ? 'bg-[#E8B93F] text-[#080A0E]'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Terms of Service
            </button>
          </div>
        </div>

        <div className="vrs-surface rounded-2xl p-6 sm:p-10 space-y-6">
          <div className="border-b border-black/10 dark:border-white/10 pb-5 space-y-2">
            <p className="font-mono-num text-[11px] font-bold uppercase tracking-[0.2em] text-[#9A7412] dark:text-[#E8B93F]">
              VRSTRADE Legal &amp; Compliance
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#11141B] dark:text-white">
              {activeTab === 'privacy'
                ? 'VRSTRADE Privacy Policy'
                : 'VRSTRADE Terms of Service'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {activeTab === 'privacy'
                ? 'Explains strictly what user data VRSTRADE Trading Academy collects across our mentorship, USDT desk, managed portfolio, and support forms, how it is stored in Firebase and your browser, and how you can request updates or deletion.'
                : 'Defines the rules governing educational mentorship programs, manual payment verification, non-refundable tuition terms, USDT OTC wallet transfers, and risk-disclosed managed account requests.'}
            </p>
          </div>

          {activeTab === 'privacy' ? (
            <div className="space-y-6 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {/* 1. Data Collected */}
              <div className="space-y-3">
                <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#0369A1] dark:text-[#36D6FF]" />
                  1. Information We Collect &amp; Why We Need It
                </h2>
                <p>
                  We only collect information you voluntarily provide when signing in or submitting a form on VRSTRADE Trading Academy ({cfg.venue}):
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 space-y-1.5 text-xs">
                    <h3 className="font-bold text-[#11141B] dark:text-white">
                      Member &amp; Student Account Data
                    </h3>
                    <p>
                      <strong>Collected:</strong> Member ID (<code className="font-mono-num">uid</code>), full name, email address and/or WhatsApp phone number, salted SHA-256 password digest (never plaintext), or issued Student ID.
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      <strong>Why:</strong> Authenticates your session so your enrollments, USDT orders, managed account requests, support tickets, and student records belong strictly to your account.
                    </p>
                  </div>

                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 space-y-1.5 text-xs">
                    <h3 className="font-bold text-[#11141B] dark:text-white">
                      Mentorship Enrollment &amp; Student Records
                    </h3>
                    <p>
                      <strong>Collected:</strong> Full legal name, email address, primary WhatsApp number, optional backup phone, selected program, negotiable tuition offer (if proposed), chosen payment channel, transaction reference, optional mentor notes, and uploaded receipt screenshots/PDFs.
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      <strong>Why:</strong> Verifies tuition transfers manually, schedules sessions, assigns your Student ID, and prints graduation certificates.
                    </p>
                  </div>

                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 space-y-1.5 text-xs">
                    <h3 className="font-bold text-[#11141B] dark:text-white">
                      USDT Buy &amp; Sell OTC Orders
                    </h3>
                    <p>
                      <strong>Collected:</strong> Full name, email, WhatsApp number, trade side (Buy/Sell), USDT amount, currency (GHS/NGN), blockchain network (<code className="font-mono-num">TRC20 / BEP20 / ERC20</code>), receiving or refund wallet address, cash payout account details (MoMo/OPay/Bank when selling), TxID reference, and compressed payment proof.
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      <strong>Why:</strong> Matches incoming transfers, delivers USDT or local currency payouts accurately, and maintains an audit trail for transfer disputes.
                    </p>
                  </div>

                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 space-y-1.5 text-xs">
                    <h3 className="font-bold text-[#11141B] dark:text-white">
                      Managed Account, Support, Reviews &amp; Free Guide
                    </h3>
                    <p>
                      <strong>Collected:</strong> Managed portfolio applications (name, email, WhatsApp, capital commitment USD, ledger history updated by your account manager); support ticket subjects, contact details, and reply threads; moderated review text, star ratings, and optional photos; and name/email submitted for the free Liquidity Checklist guide.
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      <strong>Why:</strong> Evaluates eligibility, displays live managed equity statements, resolves support inquiries, moderates testimonies, and unlocks the checklist.
                    </p>
                  </div>
                </div>
              </div>

              {/* 2. What we do NOT collect */}
              <div className="rounded-xl border border-emerald-600/30 dark:border-[#22E6B8]/30 bg-emerald-500/5 p-4 space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#047857] dark:text-[#22E6B8]">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>What VRSTRADE Does NOT Collect</span>
                </div>
                <p>
                  This web application does <strong>not</strong> collect device GPS location, browser advertising IDs, Google Analytics behavioral tracking, third-party ad-network cookies, recurring card/app-store billing tokens, or cryptocurrency wallet private keys and seed phrases.
                </p>
              </div>

              {/* 3. Storage & Third-Party Services */}
              <div className="space-y-2.5">
                <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#047857] dark:text-[#22E6B8]" />
                  2. Storage, Browser Caching &amp; External Connections
                </h2>
                <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm">
                  <li>
                    <strong>Cloud Firestore Storage:</strong> All member profiles and submitted records (<code className="font-mono-num">memberAccounts</code>, <code className="font-mono-num">users</code>, <code className="font-mono-num">enrollments</code>, <code className="font-mono-num">students</code>, <code className="font-mono-num">usdtOrders</code>, <code className="font-mono-num">managedRequests</code>, <code className="font-mono-num">managedPortfolios</code>, <code className="font-mono-num">tickets</code>, <code className="font-mono-num">reviews</code>, <code className="font-mono-num">leads</code>) are stored securely in our Google Cloud Firestore database. Payment receipt images are compressed in your browser before upload.
                  </li>
                  <li>
                    <strong>Browser Local Storage (<code className="font-mono-num">localStorage</code>):</strong> Used strictly for functional preferences: <code className="font-mono-num">vrs-theme</code> (Dark/Light mode), <code className="font-mono-num">vrs-usdt-fx-cache-v2</code> (caches public USDT/GHS and USDT/NGN conversion rates for 60 seconds), and your signed-in member session metadata.
                  </li>
                  <li>
                    <strong>CoinGecko Public Rate Lookup:</strong> When live FX mode is active, your browser fetches public <code className="font-mono-num">tether</code> reference prices in GHS and NGN from <code className="font-mono-num">api.coingecko.com</code>. No personal user identifiers are sent with this price lookup.
                  </li>
                  <li>
                    <strong>External Links (WhatsApp &amp; Social Profiles):</strong> Opening WhatsApp or social links routes you to those third-party platforms outside VRSTRADE under their respective privacy policies.
                  </li>
                </ul>
              </div>

              {/* 4. Retention & Data Deletion */}
              <div className="space-y-2.5">
                <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-[#9A7412] dark:text-[#E8B93F]" />
                  3. Data Access, Correction &amp; Deletion Requests
                </h2>
                <p className="text-xs sm:text-sm">
                  You can review your personal USDT orders, support tickets, and managed portfolio status anytime while signed in. To request a correction or permanent deletion of your profile, free-guide lead record, support ticket, review, or unpublished enrollment application:
                </p>
                <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#E8ECF1] dark:bg-[#0B0E11] p-4 text-xs space-y-1.5">
                  <p>
                    1. Submit a ticket on our{' '}
                    <button
                      type="button"
                      onClick={() => onNavigate('support')}
                      className="font-bold text-[#9A7412] dark:text-[#E8B93F] underline"
                    >
                      Customer Support Desk
                    </button>{' '}
                    using your signed-in account with subject &ldquo;Data Deletion / Update Request&rdquo;, or
                  </p>
                  <p>
                    2. Email our administrator directly at{' '}
                    <a
                      href={`mailto:${cfg.email}`}
                      className="font-mono-num font-bold text-[#0369A1] dark:text-[#36D6FF] underline"
                    >
                      {cfg.email}
                    </a>{' '}
                    from your registered email address.
                  </p>
                  <p className="text-slate-500 dark:text-slate-400 pt-1">
                    Note: Completed financial settlement logs, verified payment receipts, and issued certificate records may be retained where necessary for accounting, anti-fraud checks, or transfer dispute verification.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-6 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {/* 1. Educational Scope */}
              <div className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                  1. Educational Scope &amp; Risk Disclosure
                </h2>
                <p className="text-xs sm:text-sm">
                  VRSTRADE Trading Academy provides structured Forex and cryptocurrency education, an interactive position-sizing calculator, OTC liquidity settlement, and managed portfolio tracking. <strong>VRSTRADE is not a licensed broker, exchange, or investment advisor.</strong> All lessons, checklists, and commentary are for educational purposes only and never constitute personal financial advice or a guarantee of trading profit. Trading involves substantial risk, including loss of deposited capital.
                </p>
              </div>

              {/* 2. Enrollment, Manual Verification & Non-Refund Policy */}
              <div className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                  2. Tuition Payments, Verification &amp; Non-Refund Policy
                </h2>
                <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm">
                  <li>
                    <strong>Manual Finance Review:</strong> Tuition payments via MTN Mobile Money, OPay, Bank Transfer, USDT, or Cash Desk require manual verification of your uploaded receipt screenshot/PDF or transaction reference before your enrollment is approved.
                  </li>
                  <li>
                    <strong>Negotiable Tuition Offers:</strong> On eligible tracks (such as Zero to Pro), custom commitment offers remain subject to admin review alongside payment proof.
                  </li>
                  <li>
                    <strong>Strict Non-Refund &amp; Reschedule Rule:</strong> All approved mentorship fees are <strong>non-refundable once your Student ID, onboarding materials, or cohort seat is issued</strong>. If an emergency prevents attendance before onboarding begins, contact Support to request a cohort reschedule or deferral.
                  </li>
                </ul>
              </div>

              {/* 3. USDT OTC Rules & Irreversible Transfers */}
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-2 text-xs text-amber-950 dark:text-amber-100">
                <div className="flex items-center gap-2 font-bold text-sm">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>3. USDT OTC Desk &amp; Irreversible Transfer Responsibility</span>
                </div>
                <p>
                  Buy and Sell USDT orders are quoted at live or desk-locked GHS/NGN spreads and settled manually within posted ETA windows after payment confirmation. You are <strong>100% responsible</strong> for double-checking your receiving wallet address, matching the exact blockchain network (<code className="font-mono-num">TRC20</code>, <code className="font-mono-num">BEP20</code>, or <code className="font-mono-num">ERC20</code>), and verifying your MoMo, OPay, or bank payout account details. <strong>Once crypto or instant mobile/bank funds are transferred, they cannot be traced back or reversed.</strong> Keep your receipt or TxID and contact Support immediately before release if you notice an error.
                </p>
              </div>

              {/* 4. Managed Account Terms */}
              <div className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                  4. Managed Portfolio Conditions
                </h2>
                <p className="text-xs sm:text-sm">
                  Managed account applications require minimum qualifying capital of{' '}
                  <strong className="font-mono-num">${cfg.managed.minCapital} USD</strong> and operate under a{' '}
                  <strong>flexible profit-sharing arrangement</strong> agreed individually with the account management desk upon review and approval. Capital remains exposed to market risk and profits are never guaranteed. Account balances, profit/loss, and trade logs are updated by your account manager. Never send private keys or wallet seed phrases to anyone.
                </p>
              </div>

              {/* 5. Acceptable Use & Moderation */}
              <div className="space-y-2">
                <h2 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                  5. Acceptable Use &amp; Moderation
                </h2>
                <p className="text-xs sm:text-sm">
                  Submitted student/visitor testimonies remain pending until reviewed and approved by an administrator. Submitting altered/fake payment receipts, impersonating staff, or abusing support channels will result in immediate rejection and account restriction.
                </p>
              </div>

              {/* Admin-Editable Clauses Addendum */}
              {customBlocks.length > 0 && (
                <div className="space-y-2.5 pt-4 border-t border-black/10 dark:border-white/10">
                  <p className="font-mono-num text-[11px] font-bold uppercase tracking-[0.16em] text-[#9A7412] dark:text-[#E8B93F]">
                    Academy Policy Addendum
                  </p>
                  {customBlocks.map((trimmed, i) => {
                    if (trimmed.startsWith('#')) {
                      return (
                        <h3
                          key={i}
                          className="font-display text-base font-bold text-[#11141B] dark:text-white pt-1"
                        >
                          {trimmed.replace(/^#+\s*/, '')}
                        </h3>
                      );
                    }
                    return (
                      <p key={i} className="text-xs sm:text-sm">
                        {trimmed}
                      </p>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div className="pt-5 border-t border-black/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Questions about privacy, data deletion, or transfer verification?
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => switchTab(activeTab === 'privacy' ? 'terms' : 'privacy')}
                className="vrs-btn-secondary h-9 px-3.5 text-xs"
              >
                {activeTab === 'privacy' ? 'Read Terms of Service' : 'Read Privacy Policy'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('support')}
                className="vrs-btn-gold-outline h-9 px-4 text-xs"
              >
                Contact Support Desk
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
