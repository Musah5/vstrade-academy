import React, { useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, BookOpen, CheckCircle2, ChevronDown, Clock, Mail, MapPin, MessageCircle, Phone, Send } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { AppUser, SiteConfig, SupportTicket, UserProfile } from '../types';
import { buildWhatsAppLink, fmtDate, getOrCreateVisitorUid, makeId, scrollToFirstError } from '../utils/format';
import { Reveal } from './Reveal';

interface SupportAndFaqSectionProps {
  cfg: SiteConfig;
  user: AppUser | null;
  profile: UserProfile | null;
  myTickets: SupportTicket[];
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
  standaloneSupportView?: boolean;
}

export const SupportAndFaqSection: React.FC<SupportAndFaqSectionProps> = ({
  cfg,
  user,
  profile,
  myTickets,
  onToast,
  standaloneSupportView = false,
}) => {
  const [leadName, setLeadName] = useState(profile?.name || user?.displayName || '');
  const [leadEmail, setLeadEmail] = useState(profile?.email || user?.email || '');
  const [leadSent, setLeadSent] = useState(false);
  const [leadBusy, setLeadBusy] = useState(false);

  const [ticketName, setTicketName] = useState(profile?.name || user?.displayName || '');
  const [subject, setSubject] = useState('');
  const [contact, setContact] = useState(profile?.whatsapp || profile?.email || user?.email || '');
  const [message, setMessage] = useState('');
  const [ticketBusy, setTicketBusy] = useState(false);

  const [leadErrors, setLeadErrors] = useState<Record<string, string>>({});
  const [ticketErrors, setTicketErrors] = useState<Record<string, string>>({});

  const leadNameRef = useRef<HTMLDivElement>(null);
  const leadEmailRef = useRef<HTMLDivElement>(null);
  const ticketNameRef = useRef<HTMLDivElement>(null);
  const ticketSubjectRef = useRef<HTMLDivElement>(null);
  const ticketContactRef = useRef<HTMLDivElement>(null);
  const ticketMessageRef = useRef<HTMLDivElement>(null);

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (leadName || profile?.name || user?.displayName || '').trim();
    const cleanEmail = (leadEmail || profile?.email || user?.email || '').trim();
    const nextErrors: Record<string, string> = {};
    const ordered: Array<HTMLElement | null> = [];
    if (!cleanName) {
      nextErrors.leadName = 'Enter your full name.';
      ordered.push(leadNameRef.current);
    }
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      nextErrors.leadEmail = 'Enter a valid email address.';
      ordered.push(leadEmailRef.current);
    }
    if (Object.keys(nextErrors).length > 0) {
      setLeadErrors(nextErrors);
      onToast(nextErrors[Object.keys(nextErrors)[0]], 'err');
      scrollToFirstError(ordered);
      return;
    }
    setLeadErrors({});
    setLeadBusy(true);
    const leadId = makeId('LEAD');
    try {
      await setDoc(doc(db, 'leads', leadId), {
        id: leadId,
        ownerUid: user ? user.uid : 'visitor',
        name: cleanName,
        email: cleanEmail,
        createdAt: serverTimestamp(),
      });
      setLeadSent(true);
      onToast('Guide unlocked! Summary checklist is ready below.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'leads');
    } finally {
      setLeadBusy(false);
    }
  };

  const handleTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = (ticketName || profile?.name || user?.displayName || '').trim();
    const cleanContact = (contact || profile?.whatsapp || profile?.email || user?.email || '').trim();
    const nextErrors: Record<string, string> = {};
    const ordered: Array<HTMLElement | null> = [];
    if (!cleanName) {
      nextErrors.name = 'Enter your full name.';
      ordered.push(ticketNameRef.current);
    }
    if (!subject.trim()) {
      nextErrors.subject = 'Enter a brief ticket subject.';
      ordered.push(ticketSubjectRef.current);
    }
    if (cleanContact.length < 3) {
      nextErrors.contact = 'Enter your WhatsApp or email for reply.';
      ordered.push(ticketContactRef.current);
    }
    if (!message.trim()) {
      nextErrors.message = 'Describe your inquiry or order reference.';
      ordered.push(ticketMessageRef.current);
    }
    if (Object.keys(nextErrors).length > 0) {
      setTicketErrors(nextErrors);
      onToast(nextErrors[Object.keys(nextErrors)[0]], 'err');
      scrollToFirstError(ordered);
      return;
    }
    setTicketErrors({});
    const ownerUid = user?.uid || getOrCreateVisitorUid();
    setTicketBusy(true);
    const id = makeId('TKT');
    try {
      await setDoc(doc(db, 'tickets', id), {
        id,
        ownerUid,
        name: cleanName,
        contact: cleanContact,
        ...(user?.email ? { email: user.email } : {}),
        ...(profile?.whatsapp ? { whatsapp: profile.whatsapp } : {}),
        subject: subject.trim(),
        message: message.trim(),
        status: 'open',
        replies: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onToast(`Support ticket ${id} opened.`);
      setSubject('');
      setMessage('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'tickets');
    } finally {
      setTicketBusy(false);
    }
  };

  return (
    <>
      {!standaloneSupportView && cfg.show.faqs && (
        <section id="faqs" className="py-16 sm:py-20 border-b border-black/10 dark:border-white/10">
          <div className="max-w-4xl mx-auto px-4 sm:px-6">
            <Reveal>
              <div className="text-center mb-10">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                  Questions Answered
                </p>
                <h2 className="font-display text-3xl font-bold tracking-tight text-[#11141B] dark:text-white mt-2 [text-wrap:balance]">
                  Frequently Asked Questions
                </h2>
              </div>
            </Reveal>

            <div className="space-y-3">
              {cfg.faqs.map((faq, idx) => (
                <Reveal key={idx} delayMs={idx * 65}>
                  <details className="vrs-card-lift group rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] px-5 py-4">
                    <summary className="flex items-center justify-between gap-4 font-semibold text-sm sm:text-base text-[#11141B] dark:text-white list-none rounded focus-visible:outline-2 focus-visible:outline-[#D4AF37]">
                      <span>{faq.q}</span>
                      <ChevronDown className="w-4 h-4 text-[#9A7412] dark:text-[#D4AF37] shrink-0 transition-transform duration-200 group-open:rotate-180" />
                    </summary>
                    <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-3 border-t border-black/5 dark:border-white/5">
                      {faq.a}
                    </p>
                  </details>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {!standaloneSupportView && cfg.show.guide && (
        <section
          id="guide"
          className="py-16 border-b border-black/10 dark:border-white/10 bg-gradient-to-br from-[#0E2B28] via-[#123935] to-[#132C3B] text-slate-100"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <Reveal>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                <div className="lg:col-span-7 space-y-3">
                  <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] text-[#7FE5C9]">
                    <BookOpen className="w-4 h-4" />
                    Free Execution Guide
                  </div>
                  <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-white [text-wrap:balance]">
                    Not Ready to Dive In? Get Started for Free.
                  </h2>
                  <p className="text-base font-medium text-slate-200 max-w-xl">
                    {cfg.guideTitle} &mdash; Access our 5-rule session liquidity checklist, max daily drawdown rules, and risk sizing discipline framework.
                  </p>
                </div>

                <div className="lg:col-span-5">
                  {!leadSent ? (
                    <form
                      onSubmit={handleLeadSubmit}
                      noValidate
                      className="rounded-2xl bg-[#F3F5F8] dark:bg-[#11151B] border border-black/10 dark:border-white/10 p-6 shadow-2xl shadow-black/25 space-y-3 text-[#11141B] dark:text-white"
                    >
                      <div ref={leadNameRef}>
                        <label htmlFor="vrs-lead-name" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                          Your Full Name
                        </label>
                        <input
                          id="vrs-lead-name"
                          type="text"
                          placeholder="Enter your name"
                          value={leadName || profile?.name || user?.displayName || ''}
                          onChange={(e) => {
                            setLeadName(e.target.value);
                            setLeadErrors((prev) => ({ ...prev, leadName: '' }));
                          }}
                          maxLength={120}
                          aria-invalid={Boolean(leadErrors.leadName)}
                          className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-[#11141B] dark:text-white text-sm focus:outline-none ${
                            leadErrors.leadName ? 'border-rose-500' : 'border-slate-300 dark:border-white/15 focus:border-[#D4AF37]'
                          }`}
                        />
                        {leadErrors.leadName && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{leadErrors.leadName}</span>
                          </p>
                        )}
                      </div>
                      <div ref={leadEmailRef}>
                        <label htmlFor="vrs-lead-email" className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                          Email Address
                        </label>
                        <input
                          id="vrs-lead-email"
                          type="email"
                          placeholder="you@example.com"
                          value={leadEmail || profile?.email || user?.email || ''}
                          onChange={(e) => {
                            setLeadEmail(e.target.value);
                            setLeadErrors((prev) => ({ ...prev, leadEmail: '' }));
                          }}
                          maxLength={180}
                          aria-invalid={Boolean(leadErrors.leadEmail)}
                          className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-[#11141B] dark:text-white text-sm focus:outline-none ${
                            leadErrors.leadEmail ? 'border-rose-500' : 'border-slate-300 dark:border-white/15 focus:border-[#D4AF37]'
                          }`}
                        />
                        {leadErrors.leadEmail && (
                          <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>{leadErrors.leadEmail}</span>
                          </p>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={leadBusy}
                        className="vrs-btn-primary w-full h-11 text-sm whitespace-nowrap"
                      >
                        {leadBusy ? 'Unlocking Guide...' : 'Get My Free Guide'}
                      </button>
                    </form>
                  ) : (
                    <div className="rounded-2xl bg-[#F3F5F8] dark:bg-[#11151B] border border-black/10 dark:border-white/10 p-6 shadow-2xl shadow-black/25 text-xs text-[#11141B] dark:text-slate-200 space-y-2">
                      <div className="font-bold text-sm flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4 shrink-0" /> 5-Rule Liquidity Checklist Unlocked
                      </div>
                      <p>1. Mark HTF Asia/London highs &amp; lows before NY open.</p>
                      <p>2. Wait for liquidity sweep + M5 market structure shift.</p>
                      <p>3. Cap risk strictly at 1% using the Position Calculator.</p>
                      <p>4. Never move stop loss wider mid-trade.</p>
                      <p>5. Journal every entry before closing terminal.</p>
                    </div>
                  )}
                </div>
              </div>
            </Reveal>
          </div>
        </section>
      )}

      {(standaloneSupportView || cfg.show.support) && (
        <section id="support" className="py-16 sm:py-24">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="mb-10">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                Academy &amp; Settlement Support
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#11141B] dark:text-white mt-2 [text-wrap:balance]">
                Contact &amp; Support Desk
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-slate-400">
                Direct escalation for payment verification, program schedules, USDT orders, and managed portfolios.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              {/* Contact Channels */}
              <div className="lg:col-span-5 space-y-4">
                {[
                  {
                    icon: MessageCircle,
                    label: 'WhatsApp Desk',
                    value: cfg.whatsapp,
                    href: buildWhatsAppLink(cfg.whatsapp, 'Hello VRSTRADE Support Desk, I need assistance.'),
                    cta: 'Chat on WhatsApp',
                  },
                  {
                    icon: Phone,
                    label: 'Direct Phone',
                    value: cfg.phone,
                    href: `tel:${cfg.phone}`,
                    cta: 'Call Desk',
                  },
                  {
                    icon: Mail,
                    label: 'Email Support',
                    value: cfg.email,
                    href: `mailto:${cfg.email}`,
                    cta: 'Send Email',
                  },
                ].map((c) => {
                  const Icon = c.icon;
                  return (
                    <a
                      key={c.label}
                      href={c.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-4 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 hover:border-[#D4AF37] transition"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-[#D4AF37]/15 flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5 text-[#9A7412] dark:text-[#D4AF37]" />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-xs text-slate-500 dark:text-slate-400">{c.label}</span>
                          <span className="block text-sm font-semibold text-[#11141B] dark:text-white truncate">
                            {c.value}
                          </span>
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-[#9A7412] dark:text-[#D4AF37] shrink-0">{c.cta} &rarr;</span>
                    </a>
                  );
                })}

                <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#9A7412] dark:text-[#D4AF37]" />
                    <span>{cfg.hours}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#9A7412] dark:text-[#D4AF37]" />
                    <span>{cfg.venue}</span>
                  </div>
                </div>
              </div>

              {/* Ticket Form + Thread */}
              <div className="lg:col-span-7 space-y-6">
                <form
                  onSubmit={handleTicketSubmit}
                  noValidate
                  className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6 space-y-4"
                >
                  <h3 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                    Open a Support Ticket
                  </h3>
                  <div ref={ticketNameRef}>
                    <input
                      type="text"
                      aria-label="Your full name"
                      placeholder="Your Full Name"
                      value={ticketName || profile?.name || user?.displayName || ''}
                      onChange={(e) => {
                        setTicketName(e.target.value);
                        setTicketErrors((prev) => ({ ...prev, name: '' }));
                      }}
                      maxLength={120}
                      aria-invalid={Boolean(ticketErrors.name)}
                      className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                        ticketErrors.name
                          ? 'border-rose-500'
                          : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                      }`}
                    />
                    {ticketErrors.name && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{ticketErrors.name}</span>
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div ref={ticketSubjectRef}>
                      <input
                        type="text"
                        aria-label="Support ticket subject"
                        placeholder="Subject (e.g. Receipt Approval / Class Schedule)"
                        value={subject}
                        onChange={(e) => {
                          setSubject(e.target.value);
                          setTicketErrors((prev) => ({ ...prev, subject: '' }));
                        }}
                        maxLength={160}
                        aria-invalid={Boolean(ticketErrors.subject)}
                        className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                          ticketErrors.subject
                            ? 'border-rose-500'
                            : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                        }`}
                      />
                      {ticketErrors.subject && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{ticketErrors.subject}</span>
                        </p>
                      )}
                    </div>
                    <div ref={ticketContactRef}>
                      <input
                        type="text"
                        aria-label="WhatsApp or Email for reply"
                        placeholder="WhatsApp or Email for Reply"
                        value={contact || profile?.whatsapp || user?.email || ''}
                        onChange={(e) => {
                          setContact(e.target.value);
                          setTicketErrors((prev) => ({ ...prev, contact: '' }));
                        }}
                        maxLength={180}
                        aria-invalid={Boolean(ticketErrors.contact)}
                        className={`w-full h-11 px-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                          ticketErrors.contact
                            ? 'border-rose-500'
                            : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                        }`}
                      />
                      {ticketErrors.contact && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>{ticketErrors.contact}</span>
                        </p>
                      )}
                    </div>
                  </div>
                  <div ref={ticketMessageRef}>
                    <textarea
                      rows={4}
                      aria-label="Support inquiry message"
                      placeholder="Describe your inquiry, Student ID, or order reference..."
                      value={message}
                      onChange={(e) => {
                        setMessage(e.target.value);
                        setTicketErrors((prev) => ({ ...prev, message: '' }));
                      }}
                      maxLength={2000}
                      aria-invalid={Boolean(ticketErrors.message)}
                      className={`w-full p-3.5 rounded-lg border bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none ${
                        ticketErrors.message
                          ? 'border-rose-500'
                          : 'border-black/15 dark:border-white/15 focus:border-[#D4AF37]'
                      }`}
                    />
                    {ticketErrors.message && (
                      <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>{ticketErrors.message}</span>
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={ticketBusy}
                    className="vrs-btn-primary h-11 px-6 text-sm disabled:opacity-50"
                  >
                    <Send className="w-4 h-4" />
                    {ticketBusy ? 'Sending...' : 'Submit Ticket'}
                  </button>
                </form>

                {myTickets.length > 0 && (
                  <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6 space-y-3">
                    <h4 className="font-display text-base font-bold">My Support Tickets</h4>
                    <div className="space-y-3">
                      {myTickets.map((t) => (
                        <div
                          key={t.id}
                          className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1] dark:bg-[#090B0E] p-3.5 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sm text-[#11141B] dark:text-white">
                              {t.subject}
                            </span>
                            <span
                              className={`uppercase font-semibold ${
                                t.status === 'answered'
                                  ? 'text-emerald-500'
                                  : t.status === 'closed'
                                  ? 'text-slate-400'
                                  : 'text-amber-500'
                              }`}
                            >
                              {t.status}
                            </span>
                          </div>
                          <p className="text-slate-600 dark:text-slate-300">{t.message}</p>
                          {t.replies.map((rep) => (
                            <div
                              key={rep.id}
                              className="rounded border border-[#D4AF37]/25 bg-[#D4AF37]/5 p-2.5 text-slate-700 dark:text-slate-200"
                            >
                              <span className="font-bold text-[#D4AF37]">{rep.author}: </span>
                              {rep.text}
                            </div>
                          ))}
                          <div className="text-[11px] text-slate-400 font-mono-num">
                            {t.id} · {fmtDate(t.createdAt, true)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
};
