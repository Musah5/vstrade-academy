import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Phone, Send, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AppUser, SiteConfig, UserProfile } from '../types';
import { buildWhatsAppLink, getOrCreateVisitorUid, makeId } from '../utils/format';

interface HelpDeskDrawerProps {
  cfg: SiteConfig;
  user: AppUser | null;
  profile: UserProfile | null;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

const QUICK_ANSWERS: { q: string; a: string }[] = [
  {
    q: 'How long is approval?',
    a: 'Tuition receipts are typically verified within 30 mins to 3 hours during desk hours.',
  },
  {
    q: 'USDT Desk times?',
    a: 'Buy orders settle in 5–20 mins; Sell orders release in 10–30 mins after hash confirmation.',
  },
  {
    q: 'Can I negotiate Zero to Pro?',
    a: 'Yes! Select Zero to Pro on the Checkout page and enter your commitment offer.',
  },
  {
    q: 'Refund & Reschedule Policy?',
    a: 'VRSTRADE maintains a strict no-refund policy once enrollment is confirmed. If your schedule changes, classes and sessions can be rescheduled instead — with any rare exception reviewed strictly at admin discretion.',
  },
  {
    q: 'How does Account Management work?',
    a: 'Busy clients can submit an Account Management request (from qualifying capital) for our desk to trade on their behalf. Terms and profit splits are confirmed directly with the desk, and trading carries risk with no guaranteed profits.',
  },
  {
    q: 'Which payment methods & currencies are accepted?',
    a: 'Programs are priced in USD with live GHS and NGN conversions. Payments are accepted via Mobile Money (MoMo), Bank Transfer, and OPay (plus USDT where listed).',
  },
  {
    q: 'Which USDT networks do you support?',
    a: 'We support TRC-20 and BEP-20 (plus ERC-20 when active). Contact support before sending on other networks, and always double-check your wallet address and network carefully — crypto transfers cannot be reversed.',
  },
  {
    q: 'Are classes online or in-person?',
    a: 'We provide both one-on-one live online mentorship sessions and scheduled in-person physical training options, with zero Telegram dependency required.',
  },
  {
    q: 'How do I get my certificate?',
    a: 'After completing mentorship and receiving desk clearance, open the Certificate Hub or Student Portal to preview and download your verified graduation certificate.',
  },
];

const WhatsAppGlyph: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M12.031 2c-5.516 0-9.969 4.453-9.969 9.969 0 1.766.469 3.484 1.344 5l-1.406 5.156 5.281-1.375c1.469.797 3.109 1.219 4.75 1.219 5.516 0 9.969-4.453 9.969-9.969S17.547 2 12.031 2zm5.813 14.125c-.25.703-1.438 1.344-2 1.422-.516.078-1.172.109-1.891-.125-.438-.141-.984-.328-1.688-.641-2.969-1.281-4.906-4.266-5.047-4.453-.141-.188-1.203-1.609-1.203-3.063 0-1.453.75-2.172 1.031-2.469.266-.281.594-.359.797-.359.203 0 .391 0 .563.016.188.016.438-.078.688.531.25.609.859 2.094.938 2.25.078.156.125.344.016.531-.109.203-.156.328-.313.5-.156.172-.328.391-.469.516-.156.156-.313.328-.141.641.188.313.813 1.344 1.75 2.172 1.203 1.078 2.219 1.406 2.531 1.563.313.156.5.125.688-.078.188-.219.797-.938 1.016-1.25.219-.313.422-.266.719-.156.297.109 1.875.891 2.203 1.047.313.156.531.234.609.359.078.141.078.797-.172 1.5z" />
  </svg>
);

/* Signature 3-candlestick + upward trend arrow SVG from original VRSTRADE site */
const CandlestickFabIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <path d="M3 24 L11 15 L17 19 L29 7" stroke="#22E6B8" strokeWidth="1.6" opacity="0.6" />
    <path d="M24 7h5v5" stroke="#22E6B8" strokeWidth="1.6" opacity="0.6" />
    <g strokeWidth="1.8">
      <path d="M8 9v14" stroke="#22E6B8" />
      <rect x="5.8" y="12" width="4.4" height="7" rx="0.8" fill="#22E6B8" stroke="none" />
      <path d="M15 6v16" stroke="#FF5C6C" />
      <rect x="12.8" y="9" width="4.4" height="8" rx="0.8" fill="#FF5C6C" stroke="none" />
      <path d="M22 11v15" stroke="#22E6B8" />
      <rect x="19.8" y="14" width="4.4" height="8" rx="0.8" fill="#22E6B8" stroke="none" />
    </g>
  </svg>
);

export const HelpDeskDrawer: React.FC<HelpDeskDrawerProps> = ({
  cfg,
  user,
  profile,
  onToast,
}) => {
  const [open, setOpen] = useState(false);
  const [selectedQuestion, setSelectedQuestion] = useState<string | null>(null);
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [quickContact, setQuickContact] = useState('');
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);

  const sendQuickTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msg.trim()) {
      onToast('Enter your question before sending.', 'err');
      return;
    }
    const resolvedContact = (
      quickContact.trim() ||
      profile?.whatsapp ||
      user?.email ||
      'Online Visitor'
    ).slice(0, 180);
    const ownerUid = user?.uid || getOrCreateVisitorUid();
    setSending(true);
    const id = makeId('TKT');
    try {
      await setDoc(doc(db, 'tickets', id), {
        id,
        ownerUid,
        name: profile?.name || user?.displayName || 'Visitor',
        contact: resolvedContact,
        ...(user?.email ? { email: user.email } : {}),
        subject: 'Quick Help Desk Inquiry',
        message: msg.trim(),
        status: 'open',
        replies: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setMsg('');
      setQuickContact('');
      onToast(`Inquiry ${id} sent! Check Support Desk for updates.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'tickets');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-4 right-4 z-40 flex flex-col items-end gap-2 pointer-events-none">
      {open && (
        <div className="pointer-events-auto w-[min(365px,calc(100vw-2rem))] max-h-[calc(100dvh-10.5rem-env(safe-area-inset-bottom))] lg:max-h-[calc(100dvh-7.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-[#22E6B8]/45 bg-[#0D1013] text-[#DDE6EE] shadow-2xl animate-[heroIn_.25s_cubic-bezier(.2,.8,.2,1)_both]">
          <div className="sticky top-0 z-10 px-4 py-3 border-b border-[#22E6B8]/25 flex items-center justify-between bg-[#0A0D0F]">
            <span className="font-display text-xs font-bold tracking-wide text-[#22E6B8]">
              VRSTRADE Support Desk
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Help Desk"
              className="w-7 h-7 rounded-md border border-white/15 flex items-center justify-center text-slate-300 hover:border-[#22E6B8] hover:text-[#22E6B8] transition"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="p-4 space-y-3 text-xs">
            <div className="max-h-36 sm:max-h-44 overflow-y-auto overscroll-contain pr-1 flex flex-wrap gap-1.5">
              {QUICK_ANSWERS.map((qa) => {
                const isSelected = selectedQuestion === qa.q;
                return (
                  <button
                    key={qa.q}
                    type="button"
                    onClick={() => {
                      setSelectedQuestion(qa.q);
                      setSelectedAnswer(qa.a);
                    }}
                    className={`text-left px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition ${
                      isSelected
                        ? 'border-[#E8B93F] bg-[#E8B93F]/20 text-[#F3CE68]'
                        : 'border-[#22E6B8]/35 bg-[#22E6B8]/10 text-[#BFF8E9] hover:bg-[#22E6B8]/20'
                    }`}
                  >
                    {qa.q}
                  </button>
                );
              })}
            </div>

            {selectedAnswer && (
              <div className="rounded-lg border border-[#D4AF37]/35 bg-[#D4AF37]/10 p-3 text-slate-200 leading-relaxed space-y-1">
                {selectedQuestion && (
                  <div className="text-[10px] font-mono-num font-bold uppercase tracking-wider text-[#E8B93F]">
                    {selectedQuestion}
                  </div>
                )}
                <p>{selectedAnswer}</p>
              </div>
            )}

            <form onSubmit={sendQuickTicket} className="space-y-2 pt-2 border-t border-white/10">
              <label className="block text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
                Submit Custom Inquiry
              </label>
              {!user && (
                <input
                  type="text"
                  value={quickContact}
                  onChange={(e) => setQuickContact(e.target.value)}
                  maxLength={180}
                  placeholder="Your WhatsApp or Email (for reply)"
                  className="w-full h-9 px-2.5 rounded-lg border border-white/15 bg-[#090B0E] text-base sm:text-xs text-white focus:outline-none focus:border-[#22E6B8]"
                />
              )}
              <textarea
                rows={2}
                value={msg}
                onChange={(e) => setMsg(e.target.value)}
                placeholder="Type your question for the academy desk..."
                className="w-full p-2.5 rounded-lg border border-white/15 bg-[#090B0E] text-base sm:text-xs text-white focus:outline-none focus:border-[#22E6B8]"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={sending}
                  className="vrs-btn-primary flex-1 h-9 px-3 text-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Sending...' : 'Send'}
                </button>
                <a
                  href={buildWhatsAppLink(cfg.whatsapp, 'Hello VRSTRADE Help Desk')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="vrs-btn-emerald h-9 px-3.5 text-xs"
                >
                  <WhatsAppGlyph className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                {cfg.phone && (
                  <a
                    href={`tel:${cfg.phone}`}
                    aria-label="Call VRSTRADE Desk"
                    title="Call VRSTRADE Desk"
                    className="h-9 w-9 rounded-lg border border-white/15 flex items-center justify-center text-slate-200 hover:border-[#22E6B8] hover:text-[#22E6B8] transition"
                  >
                    <Phone className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Compact Vertical Stack: Smaller WhatsApp icon directly ON TOP of the Candlestick Help Desk icon */}
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        <a
          href={buildWhatsAppLink(cfg.whatsapp, 'Hello VRSTRADE Trading Academy')}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat on WhatsApp"
          title="Chat on WhatsApp"
          className="group relative w-9 h-9 rounded-full bg-[#25D366] hover:bg-[#1EBE5D] text-white shadow-lg flex items-center justify-center transition-transform duration-200 hover:scale-110"
        >
          <WhatsAppGlyph className="w-4 h-4" />
          <span className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity absolute right-11 whitespace-nowrap rounded-md bg-[#11151B] text-white border border-white/15 px-2 py-1 text-[10px] font-semibold shadow-md">
            Chat on WhatsApp
          </span>
        </a>

        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label={open ? 'Close VRSTRADE Help Desk' : 'Open VRSTRADE Help Desk'}
          title={open ? 'Close Help Desk' : 'Open VRSTRADE Help Desk'}
          aria-expanded={open}
          className={`w-12 h-12 rounded-full border-[1.5px] border-[#22E6B8] bg-[#14171A] text-white flex items-center justify-center transition-transform duration-200 hover:scale-105 ${
            open ? '' : 'hd-fab-pulse'
          }`}
        >
          {open ? (
            <X className="w-5 h-5 text-[#22E6B8]" />
          ) : (
            <CandlestickFabIcon className="w-7 h-7" />
          )}
        </button>
      </div>
    </div>
  );
};
