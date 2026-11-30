import React, { useEffect, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Lock,
  Pin,
  Plus,
  Power,
  Send,
  Share2,
  Shield,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import type {
  HeroSlide,
  NewsPost,
  Review,
  SiteConfig,
  StaffAccount,
  StaffInvite,
  StaffMember,
  StaffPerms,
  StaffTask,
  SupportTicket,
} from '../../types';
import { copyTextWithFallback } from '../../utils/clipboard';
import {
  fmtDate,
  hashStaffPassword,
  isSafeImageDataUrl,
  makeId,
  nextStaffId,
  normalizeStaffId,
  safeUrl,
  sanitizeSummaryField,
} from '../../utils/format';
import { compressImageToDataUrl } from '../../utils/image';

interface AdminOperationsPanelProps {
  workspace: 'support' | 'news' | 'hero' | 'staff';
  isOwner?: boolean;
  cfg: SiteConfig;
  tickets: SupportTicket[];
  reviews: Review[];
  news: NewsPost[];
  slides: HeroSlide[];
  staffInvites: StaffInvite[];
  staffMembers: StaffMember[];
  staffAccounts: StaffAccount[];
  staffTasks: StaffTask[];
  previewMode?: boolean;
  onSaveHeroCopy: (nextHero: SiteConfig['hero']) => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export const AdminOperationsPanel: React.FC<AdminOperationsPanelProps> = ({
  workspace,
  isOwner = false,
  cfg,
  tickets,
  reviews,
  news,
  slides,
  staffInvites,
  staffMembers,
  staffAccounts,
  staffTasks,
  previewMode = false,
  onSaveHeroCopy,
  onToast,
}) => {
  // Support reply drafts
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});

  // News composer
  const [nTitle, setNTitle] = useState('');
  const [nBody, setNBody] = useState('');
  const [nPinned, setNPinned] = useState(false);
  const [nPhoto, setNPhoto] = useState('');
  const [nBusy, setNBusy] = useState(false);

  // Hero composer
  const [heroDraft, setHeroDraft] = useState(cfg.hero);
  const [slideUrl, setSlideUrl] = useState('');
  const [slideBusy, setSlideBusy] = useState(false);

  // Staff ID & Password Credential composer (Owner only)
  const [acctName, setAcctName] = useState('');
  const [acctStaffId, setAcctStaffId] = useState(() =>
    nextStaffId(staffAccounts.map((a) => a.staffId))
  );
  const [acctIdEdited, setAcctIdEdited] = useState(false);
  const [acctRole, setAcctRole] = useState('Operations Staff');
  const [acctPassword, setAcctPassword] = useState('');
  const [showAcctPass, setShowAcctPass] = useState(false);
  const [acctPerms, setAcctPerms] = useState<StaffPerms>({
    approvals: false,
    usdt: false,
    managed: false,
    support: false,
    news: false,
  });
  const [acctBusy, setAcctBusy] = useState(false);
  const [copiedStaffId, setCopiedStaffId] = useState('');
  const [resetTargetId, setResetTargetId] = useState('');
  const [resetPassValue, setResetPassValue] = useState('');
  const [showResetPass, setShowResetPass] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  useEffect(() => {
    if (!acctIdEdited) {
      setAcctStaffId(nextStaffId(staffAccounts.map((a) => a.staffId)));
    }
  }, [staffAccounts, acctIdEdited]);

  // Staff Google Invite composer (legacy compatibility)
  const [invName, setInvName] = useState('');
  const [invEmail, setInvEmail] = useState('');
  const [invRole, setInvRole] = useState('Operations Staff');
  const [invPerms, setInvPerms] = useState<StaffPerms>({
    approvals: false,
    usdt: false,
    managed: false,
    support: false,
    news: false,
  });

  // Staff Task composer
  const [taskAssigneeKey, setTaskAssigneeKey] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDetail, setTaskDetail] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');
  const [copiedTaskId, setCopiedTaskId] = useState('');

  // ---------------- SUPPORT & REVIEWS ----------------
  if (workspace === 'support') {
    const sendReply = async (t: SupportTicket) => {
      const text = (replyDraft[t.id] || '').trim();
      if (!text) return;
      if (previewMode) {
        setReplyDraft((p) => ({ ...p, [t.id]: '' }));
        onToast(`Preview mode: Reply queued for ticket ${t.id}. Sign in as Owner to save live.`);
        return;
      }
      try {
        await updateDoc(doc(db, 'tickets', t.id), {
          status: 'answered',
          replies: [
            ...t.replies,
            {
              id: makeId('REP'),
              by: 'staff',
              author: 'VRSTRADE Support Desk',
              text,
              at: new Date().toISOString().slice(0, 16).replace('T', ' '),
            },
          ],
          updatedAt: serverTimestamp(),
        });
        setReplyDraft((p) => ({ ...p, [t.id]: '' }));
        onToast(`Replied to ticket ${t.id}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tickets/${t.id}`);
      }
    };

    const toggleTicketStatus = async (t: SupportTicket, status: SupportTicket['status']) => {
      if (previewMode) {
        onToast(`Preview mode: Ticket ${t.id} marked ${status}.`);
        return;
      }
      try {
        await updateDoc(doc(db, 'tickets', t.id), { status, updatedAt: serverTimestamp() });
        onToast(`Ticket ${t.id} marked ${status}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tickets/${t.id}`);
      }
    };

    const updateReviewStatus = async (r: Review, status: Review['status']) => {
      if (previewMode) {
        onToast(`Preview mode: Review marked ${status}.`);
        return;
      }
      try {
        await updateDoc(doc(db, 'reviews', r.id), { status, updatedAt: serverTimestamp() });
        onToast(`Review ${status}`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reviews/${r.id}`);
      }
    };

    const deleteReview = async (id: string) => {
      if (previewMode) {
        onToast('Preview mode: Review deleted in local preview.');
        return;
      }
      try {
        await deleteDoc(doc(db, 'reviews', id));
        onToast('Review deleted');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `reviews/${id}`);
      }
    };

    return (
      <div className="space-y-8">
        <div className="space-y-4">
          <h3 className="font-display text-lg font-bold">Support Tickets ({tickets.length})</h3>
          {tickets.length === 0 ? (
            <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6 text-xs text-slate-500">
              No support tickets open.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-bold text-sm">{t.subject}</span>
                      <div className="text-slate-500">
                        {t.name} · {t.contact}
                      </div>
                      <div className="font-mono-num text-[10px] text-slate-400">
                        {t.id} · {fmtDate(t.createdAt, true)}
                      </div>
                    </div>
                    <select
                      value={t.status}
                      onChange={(e) => void toggleTicketStatus(t, e.target.value as SupportTicket['status'])}
                      className="h-8 px-2 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-semibold uppercase"
                    >
                      <option value="open">Open</option>
                      <option value="answered">Answered</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{t.message}</p>
                  {t.replies.map((rep) => (
                    <div key={rep.id} className="rounded bg-[#D4AF37]/10 p-2 text-slate-700 dark:text-slate-200">
                      <strong className="text-[#D4AF37]">{rep.author}: </strong>
                      {rep.text}
                    </div>
                  ))}
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      placeholder="Write staff reply..."
                      value={replyDraft[t.id] || ''}
                      onChange={(e) => setReplyDraft((p) => ({ ...p, [t.id]: e.target.value }))}
                      className="flex-1 h-9 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                    />
                    <button
                      type="button"
                      onClick={() => void sendReply(t)}
                      className="vrs-btn-primary h-9 px-3.5 text-xs"
                    >
                      <Send className="w-3.5 h-3.5" /> Reply
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-4">
          <h3 className="font-display text-lg font-bold">Student Reviews Moderation ({reviews.length})</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {reviews.map((r) => (
              <div
                key={r.id}
                className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">{r.name}</span>
                  <span className={r.status === 'published' ? 'text-emerald-500 font-bold' : 'text-amber-500 font-bold'}>
                    {r.status.toUpperCase()}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 font-mono-num">
                  {r.studentId || r.program || 'Community Visitor'} · {r.rating}/5 ★
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">{r.text}</p>
                <div className="flex gap-2 pt-2">
                  {r.status !== 'published' ? (
                    <button
                      type="button"
                      onClick={() => void updateReviewStatus(r, 'published')}
                      className="vrs-btn-emerald flex-1 h-8 px-3 text-xs"
                    >
                      Publish
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void updateReviewStatus(r, 'pending')}
                      className="vrs-btn-secondary flex-1 h-8 px-3 text-xs"
                    >
                      Hide
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Delete review by ${r.name}`}
                    onClick={() => void deleteReview(r.id)}
                    className="vrs-btn-danger w-8 h-8 !p-0 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ---------------- NEWS MANAGER ----------------
  if (workspace === 'news') {
    const createPost = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!nTitle.trim() || !nBody.trim()) return;
      if (previewMode) {
        setNTitle('');
        setNBody('');
        setNPinned(false);
        setNPhoto('');
        onToast('Preview mode: Announcement created locally. Sign in as Owner to publish live.');
        return;
      }
      setNBusy(true);
      const id = makeId('NEWS');
      try {
        await setDoc(doc(db, 'news', id), {
          id,
          title: nTitle.trim(),
          body: nBody.trim(),
          pinned: nPinned,
          ...(nPhoto ? { photo: nPhoto } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setNTitle('');
        setNBody('');
        setNPinned(false);
        setNPhoto('');
        onToast('Announcement published.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `news/${id}`);
      } finally {
        setNBusy(false);
      }
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={createPost}
          className="lg:col-span-5 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3 text-xs"
        >
          <h3 className="font-display text-base font-bold">Publish Academy Post</h3>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Announcement Headline</label>
            <input
              type="text"
              placeholder="e.g. London Session Live Bootcamp Opens Friday"
              value={nTitle}
              onChange={(e) => setNTitle(e.target.value)}
              required
              className="w-full h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Post Body / Details</label>
            <textarea
              rows={4}
              placeholder="Write full details, dates, or market briefing for visitors..."
              value={nBody}
              onChange={(e) => setNBody(e.target.value)}
              required
              className="w-full p-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Cover Image (Optional)</label>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  void compressImageToDataUrl(f, 1100, 260_000)
                    .then(setNPhoto)
                    .catch((err) => onToast(err instanceof Error ? err.message : 'Image error', 'err'));
                }
              }}
              className="text-xs"
            />
          </div>
          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={nPinned} onChange={(e) => setNPinned(e.target.checked)} />
            Pin post to top
          </label>
          <button
            type="submit"
            disabled={nBusy}
            className="vrs-btn-primary w-full h-10 px-4 text-xs"
          >
            {nBusy ? 'Publishing...' : 'Publish Post'}
          </button>
        </form>

        <div className="lg:col-span-7 space-y-3">
          {news.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 flex items-start justify-between gap-4 text-xs"
            >
              <div>
                <div className="font-bold text-sm">{p.title}</div>
                <p className="text-slate-500 mt-1 line-clamp-2">{p.body}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  aria-label={p.pinned ? 'Unpin post' : 'Pin post'}
                  onClick={() =>
                    previewMode
                      ? onToast('Preview mode: Pin toggled locally.')
                      : void updateDoc(doc(db, 'news', p.id), { pinned: !p.pinned, updatedAt: serverTimestamp() })
                  }
                  className={p.pinned ? 'vrs-btn-gold-outline w-8 h-8 !p-0' : 'vrs-btn-secondary w-8 h-8 !p-0'}
                >
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete post ${p.title}`}
                  onClick={() =>
                    previewMode
                      ? onToast('Preview mode: Post removed locally.')
                      : void deleteDoc(doc(db, 'news', p.id))
                  }
                  className="vrs-btn-danger w-8 h-8 !p-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // ---------------- HERO MANAGER ----------------
  if (workspace === 'hero') {
    const addSlide = async (src: string) => {
      const trimmed = src.trim();
      if (!trimmed) return;
      const validSrc = isSafeImageDataUrl(trimmed, 550_000)
        ? trimmed
        : /^https:\/\//i.test(safeUrl(trimmed))
        ? safeUrl(trimmed)
        : '';
      if (!validSrc) {
        onToast('Enter a valid HTTPS image URL or upload an image file.', 'err');
        return;
      }
      if (slides.length >= 8) {
        onToast('Maximum 8 hero slides allowed.', 'err');
        return;
      }
      if (previewMode) {
        setSlideUrl('');
        onToast('Preview mode: Hero image previewed. Sign in as Owner to publish slide live.');
        return;
      }
      setSlideBusy(true);
      const id = makeId('SLD');
      try {
        await setDoc(doc(db, 'heroSlides', id), {
          id,
          src: validSrc,
          active: true,
          order: slides.length + 1,
          createdAt: serverTimestamp(),
        });
        setSlideUrl('');
        onToast('Hero slide added.');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `heroSlides/${id}`);
      } finally {
        setSlideBusy(false);
      }
    };

    const reorderSlide = async (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= slides.length) return;
      if (previewMode) {
        onToast('Preview mode: Slide order adjusted locally.');
        return;
      }
      const a = slides[idx];
      const b = slides[target];
      await Promise.all([
        updateDoc(doc(db, 'heroSlides', a.id), { order: b.order }),
        updateDoc(doc(db, 'heroSlides', b.id), { order: a.order }),
      ]);
    };

    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3 text-xs">
          <h3 className="font-display text-base font-bold">Hero Copy &amp; Controls</h3>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Eyebrow Kicker Line</label>
            <input
              type="text"
              value={heroDraft.eyebrow}
              onChange={(e) => setHeroDraft((p) => ({ ...p, eyebrow: e.target.value }))}
              placeholder="e.g. Institutional Trading Academy"
              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Main Headline <span className="font-normal text-slate-400">(Wrap *words* for gold highlight)</span>
            </label>
            <input
              type="text"
              value={heroDraft.title}
              onChange={(e) => setHeroDraft((p) => ({ ...p, title: e.target.value }))}
              placeholder="e.g. Master *Institutional* Price Action"
              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Hero Subtitle</label>
            <textarea
              rows={3}
              value={heroDraft.subtitle}
              onChange={(e) => setHeroDraft((p) => ({ ...p, subtitle: e.target.value }))}
              placeholder="Concise value proposition shown beneath headline..."
              className="w-full p-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Primary CTA Button</label>
              <input
                type="text"
                value={heroDraft.ctaLabel}
                onChange={(e) => setHeroDraft((p) => ({ ...p, ctaLabel: e.target.value }))}
                placeholder="e.g. Enroll Now"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Secondary CTA Button</label>
              <input
                type="text"
                value={heroDraft.secondaryLabel}
                onChange={(e) => setHeroDraft((p) => ({ ...p, secondaryLabel: e.target.value }))}
                placeholder="e.g. Explore Programs"
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={heroDraft.showPathCard}
              onChange={(e) => setHeroDraft((p) => ({ ...p, showPathCard: e.target.checked }))}
            />
            Show 5-Module Learning Path Card Below Hero
          </label>
          <button
            type="button"
            onClick={() => void onSaveHeroCopy(heroDraft)}
            className="vrs-btn-primary w-full h-10 px-4 text-xs"
          >
            Save Hero Copy
          </button>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-4 text-xs">
          <div>
            <h3 className="font-display text-base font-bold flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#D4AF37]" /> Hero Showcase Gallery ({slides.length} / 8)
            </h3>
            <p className="text-[11px] text-slate-500 mt-1">
              Uploaded hero photos display full-bleed across the homepage hero background with a clean directional contrast fade behind the headline.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="url"
              value={slideUrl}
              onChange={(e) => setSlideUrl(e.target.value)}
              placeholder="Paste image URL or upload below..."
              className="flex-1 h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
            <button
              type="button"
              disabled={slideBusy}
              onClick={() => void addSlide(slideUrl)}
              className="vrs-btn-primary h-9 px-3.5 text-xs"
            >
              Add URL
            </button>
            <label className="vrs-btn-secondary h-9 px-3.5 text-xs cursor-pointer">
              Upload Image
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    void compressImageToDataUrl(f, 1400, 380_000)
                      .then((url) => addSlide(url))
                      .catch((err) => onToast(err instanceof Error ? err.message : 'Image error', 'err'));
                  }
                }}
              />
            </label>
          </div>

          <div className="space-y-2">
            {slides.map((s, idx) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-black/10 dark:border-white/10 p-2.5"
              >
                <img src={s.src} alt={`Slide ${idx + 1}`} className="w-20 h-12 rounded object-cover" />
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label="Move slide up"
                    onClick={() => void reorderSlide(idx, -1)}
                    className="vrs-btn-secondary w-8 h-8 !p-0"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move slide down"
                    onClick={() => void reorderSlide(idx, 1)}
                    className="vrs-btn-secondary w-8 h-8 !p-0"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      previewMode
                        ? onToast('Preview mode: Slide visibility toggled locally.')
                        : void updateDoc(doc(db, 'heroSlides', s.id), { active: !s.active })
                    }
                    className={`h-8 px-3 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                      s.active
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25'
                        : 'border-slate-500/30 bg-slate-500/15 text-slate-400 hover:bg-slate-500/25'
                    }`}
                  >
                    {s.active ? 'Active' : 'Hidden'}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete slide ${idx + 1}`}
                    onClick={() =>
                      previewMode
                        ? onToast('Preview mode: Slide removed locally.')
                        : void deleteDoc(doc(db, 'heroSlides', s.id))
                    }
                    className="vrs-btn-danger w-8 h-8 !p-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ---------------- STAFF CREDENTIALS, RBAC & TASKS ----------------
  if (!isOwner && !previewMode) {
    return (
      <div className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-6 text-xs text-rose-700 dark:text-rose-300">
        Only the verified VRSTRADE Owner can create, reset, or delete staff accounts.
      </div>
    );
  }

  const sortedAccounts = [...staffAccounts].sort((a, b) => a.staffId.localeCompare(b.staffId));
  const activeAccounts = sortedAccounts.filter((a) => a.active);
  const activeGoogleStaff = staffMembers.filter((m) => m.active);

  const assigneeOptions = [
    ...activeAccounts.map((a) => ({
      key: `staff:${a.staffId}`,
      label: `${a.name} · ${a.staffId} (${a.role || 'Staff'})`,
      assigneeUid: a.staffId,
      assigneeStaffId: a.staffId,
      assigneeName: a.name,
    })),
    ...activeGoogleStaff.map((m) => ({
      key: `google:${m.uid}`,
      label: `${m.name} (${m.email})`,
      assigneeUid: m.uid,
      assigneeStaffId: undefined,
      assigneeName: m.name,
    })),
  ];
  const effectiveTaskAssigneeKey =
    assigneeOptions.find((o) => o.key === taskAssigneeKey)?.key || assigneeOptions[0]?.key || '';

  const createStaffAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = acctName.trim();
    const cleanId = normalizeStaffId(acctStaffId);
    const cleanRole = acctRole.trim() || 'Operations Staff';

    if (!cleanName) {
      onToast('Enter the staff member name.', 'err');
      return;
    }
    if (!cleanId || cleanId.length < 3) {
      onToast('Staff ID must be at least 3 characters (letters, numbers, hyphen).', 'err');
      return;
    }
    if (acctPassword.length < 6) {
      onToast('Staff Password must be at least 6 characters.', 'err');
      return;
    }
    if (staffAccounts.some((a) => a.staffId.toUpperCase() === cleanId)) {
      onToast(`Staff ID ${cleanId} already exists. Choose another ID.`, 'err');
      return;
    }
    if (previewMode) {
      setAcctName('');
      setAcctPassword('');
      setAcctIdEdited(false);
      onToast(`Preview mode: Staff ID ${cleanId} simulated.`);
      return;
    }

    setAcctBusy(true);
    try {
      const { salt, hash } = await hashStaffPassword(acctPassword);
      await setDoc(doc(db, 'staffAccounts', cleanId), {
        staffId: cleanId,
        name: cleanName,
        role: cleanRole,
        perms: {
          approvals: Boolean(acctPerms.approvals),
          usdt: Boolean(acctPerms.usdt),
          managed: Boolean(acctPerms.managed),
          support: Boolean(acctPerms.support),
          news: Boolean(acctPerms.news),
        },
        active: true,
        passSalt: salt,
        passHash: hash,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setAcctName('');
      setAcctPassword('');
      setAcctRole('Operations Staff');
      setAcctPerms({ approvals: false, usdt: false, managed: false, support: false, news: false });
      setAcctIdEdited(false);
      onToast(`Staff account ${cleanId} created cleanly (salted SHA-256 protected).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `staffAccounts/${cleanId}`);
    } finally {
      setAcctBusy(false);
    }
  };

  const handleCopyStaffId = async (staffId: string) => {
    const ok = await copyTextWithFallback(staffId);
    if (ok) {
      setCopiedStaffId(staffId);
      onToast(`Staff ID ${staffId} copied ✓`);
      window.setTimeout(() => {
        setCopiedStaffId((curr) => (curr === staffId ? '' : curr));
      }, 1800);
    } else {
      onToast('Unable to copy automatically — please copy manually.', 'err');
    }
  };

  const handleToggleAccountActive = async (acct: StaffAccount) => {
    if (previewMode) {
      onToast(`Preview mode: ${acct.staffId} toggled locally.`);
      return;
    }
    try {
      await updateDoc(doc(db, 'staffAccounts', acct.staffId), {
        active: !acct.active,
        updatedAt: serverTimestamp(),
      });
      onToast(
        acct.active
          ? `${acct.staffId} deactivated — sign-in blocked immediately.`
          : `${acct.staffId} reactivated.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staffAccounts/${acct.staffId}`);
    }
  };

  const handleSaveResetPassword = async (acct: StaffAccount) => {
    if (resetPassValue.length < 6) {
      onToast('New Staff Password must be at least 6 characters.', 'err');
      return;
    }
    if (previewMode) {
      setResetTargetId('');
      setResetPassValue('');
      onToast(`Preview mode: Password reset for ${acct.staffId}.`);
      return;
    }
    setResetBusy(true);
    try {
      const { salt, hash } = await hashStaffPassword(resetPassValue);
      await updateDoc(doc(db, 'staffAccounts', acct.staffId), {
        passSalt: salt,
        passHash: hash,
        updatedAt: serverTimestamp(),
      });
      setResetTargetId('');
      setResetPassValue('');
      setShowResetPass(false);
      onToast(`Password updated for ${acct.staffId} (salted SHA-256).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staffAccounts/${acct.staffId}`);
    } finally {
      setResetBusy(false);
    }
  };

  const handleDeleteStaffAccount = async (acct: StaffAccount) => {
    if (previewMode) {
      onToast(`Preview mode: ${acct.staffId} removed locally.`);
      return;
    }
    try {
      await deleteDoc(doc(db, 'staffAccounts', acct.staffId));
      onToast(`Removed staff account ${acct.staffId}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `staffAccounts/${acct.staffId}`);
    }
  };

  const createInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invName.trim() || !invEmail.trim()) return;
    if (previewMode) {
      setInvName('');
      setInvEmail('');
      onToast('Preview mode: Staff invite simulated. Sign in as Owner to send real invites.');
      return;
    }
    const id = makeId('INV');
    try {
      await setDoc(doc(db, 'staffInvites', id), {
        id,
        name: invName.trim(),
        email: invEmail.trim().toLowerCase(),
        role: invRole.trim() || 'Staff',
        perms: invPerms,
        active: true,
        createdAt: serverTimestamp(),
      });
      setInvName('');
      setInvEmail('');
      onToast(`Invited ${invEmail.trim()}. They unlock their workspace upon Google Sign-In.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `staffInvites/${id}`);
    }
  };

  const assignTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetOption = assigneeOptions.find((o) => o.key === effectiveTaskAssigneeKey);
    if (!targetOption || !taskTitle.trim()) {
      onToast('Select an active staff member and enter a task title.', 'err');
      return;
    }
    if (previewMode) {
      setTaskTitle('');
      setTaskDetail('');
      setTaskDue('');
      setTaskPriority('medium');
      onToast('Preview mode: Task assigned in local preview.');
      return;
    }
    const id = makeId('TSK');
    try {
      await setDoc(doc(db, 'staffTasks', id), {
        id,
        assigneeUid: targetOption.assigneeUid,
        ...(targetOption.assigneeStaffId ? { assigneeStaffId: targetOption.assigneeStaffId } : {}),
        assigneeName: targetOption.assigneeName,
        title: taskTitle.trim(),
        ...(taskDetail.trim() ? { detail: taskDetail.trim() } : {}),
        ...(taskDue.trim() ? { due: taskDue.trim() } : {}),
        priority: taskPriority,
        done: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setTaskTitle('');
      setTaskDetail('');
      setTaskDue('');
      setTaskPriority('medium');
      onToast(`Task assigned to ${targetOption.assigneeName}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `staffTasks/${id}`);
    }
  };

  const updateTaskPriority = async (
    task: StaffTask,
    nextPriority: 'low' | 'medium' | 'high'
  ) => {
    if (previewMode) {
      onToast(`Preview mode: Priority updated to ${nextPriority.toUpperCase()}.`);
      return;
    }
    try {
      await updateDoc(doc(db, 'staffTasks', task.id), {
        priority: nextPriority,
        updatedAt: serverTimestamp(),
      });
      onToast(`Task priority updated to ${nextPriority.toUpperCase()}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `staffTasks/${task.id}`);
    }
  };

  const resolveTaskAssigneeLabel = (tk: StaffTask): string => {
    if (tk.assigneeStaffId) {
      const acct = staffAccounts.find((a) => a.staffId === tk.assigneeStaffId);
      return `${acct?.name || tk.assigneeName || 'Staff'} · ${tk.assigneeStaffId}`;
    }
    const member = staffMembers.find((m) => m.uid === tk.assigneeUid);
    return member?.name || tk.assigneeName || tk.assigneeUid;
  };

  const handleShareTask = async (task: StaffTask) => {
    const prioLabel = (task.priority || 'medium').toUpperCase();
    const statusLabel = task.done ? 'Completed' : 'Open';
    const assignee = resolveTaskAssigneeLabel(task);
    const lines = [
      'VRSTRADE Staff Task',
      `Priority: ${prioLabel}`,
      `Status: ${statusLabel}`,
      `Title: ${sanitizeSummaryField(task.title, 180)}`,
      ...(task.detail?.trim() ? [`Description: ${sanitizeSummaryField(task.detail, 500)}`] : []),
      ...(task.due?.trim() ? [`Due: ${sanitizeSummaryField(task.due, 80)}`] : []),
      ...(assignee ? [`Assigned To: ${sanitizeSummaryField(assignee, 120)}`] : []),
    ];
    const ok = await copyTextWithFallback(lines.join('\n'));
    if (ok) {
      setCopiedTaskId(task.id);
      onToast('Task summary copied ✓');
      window.setTimeout(() => {
        setCopiedTaskId((curr) => (curr === task.id ? '' : curr));
      }, 1800);
    } else {
      onToast('Unable to copy automatically — please copy manually.', 'err');
    }
  };

  const PERM_KEYS = ['approvals', 'usdt', 'managed', 'support', 'news'] as const;

  return (
    <div className="space-y-8 text-xs">
      {/* Row 1: Owner Staff Credential Manager (Staff ID + Salted SHA-256 Password) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={createStaffAccount}
          className="lg:col-span-5 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3.5"
        >
          <div>
            <h3 className="font-display text-base font-bold flex items-center gap-2 text-[#11141B] dark:text-white">
              <KeyRound className="w-4 h-4 text-[#D4AF37]" /> Create Staff Credential
            </h3>
            <p className="text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Issue a Staff ID and password for staff sign-in on <code className="font-mono-num">Taahoomaa38@.</code>. Passwords are stored strictly as salted SHA-256 hashes and are never readable afterward.
            </p>
          </div>

          <div>
            <label
              htmlFor="vrs-create-staff-name"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Staff Name
            </label>
            <input
              id="vrs-create-staff-name"
              type="text"
              placeholder="e.g. Kofi Mensah"
              value={acctName}
              onChange={(e) => setAcctName(e.target.value)}
              required
              className="w-full h-9 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label
                  htmlFor="vrs-create-staff-id"
                  className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                >
                  Staff ID
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setAcctIdEdited(false);
                    setAcctStaffId(nextStaffId(staffAccounts.map((a) => a.staffId)));
                  }}
                  className="text-[10px] font-bold text-[#9A7412] dark:text-[#E8B93F] hover:underline"
                >
                  Auto-Generate
                </button>
              </div>
              <input
                id="vrs-create-staff-id"
                type="text"
                placeholder="VRS-STF-01"
                value={acctStaffId}
                onChange={(e) => {
                  setAcctIdEdited(true);
                  setAcctStaffId(normalizeStaffId(e.target.value));
                }}
                required
                className="w-full h-9 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num uppercase font-bold"
              />
            </div>

            <div>
              <label
                htmlFor="vrs-create-staff-role"
                className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
              >
                Role / Title
              </label>
              <input
                id="vrs-create-staff-role"
                type="text"
                placeholder="e.g. Operations Staff"
                value={acctRole}
                onChange={(e) => setAcctRole(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="vrs-create-staff-pass"
              className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Staff Password (Min 6 characters)
            </label>
            <div className="relative">
              <input
                id="vrs-create-staff-pass"
                type={showAcctPass ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={6}
                placeholder="Enter password (min 6 chars)"
                value={acctPassword}
                onChange={(e) => setAcctPassword(e.target.value)}
                required
                className="w-full h-9 pl-3 pr-9 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num"
              />
              <button
                type="button"
                onClick={() => setShowAcctPass((v) => !v)}
                aria-label={showAcctPass ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded flex items-center justify-center text-slate-500 hover:text-[#11141B] dark:hover:text-white"
              >
                {showAcctPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5 pt-1">
            <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Role Permissions
            </span>
            <div className="grid grid-cols-2 gap-2">
              {PERM_KEYS.map((perm) => (
                <label key={perm} className="flex items-center gap-2 capitalize cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(acctPerms[perm])}
                    onChange={(e) => setAcctPerms((p) => ({ ...p, [perm]: e.target.checked }))}
                  />
                  {perm} Desk
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={acctBusy}
            className="vrs-btn-primary w-full h-10 px-4 text-xs disabled:opacity-60"
          >
            <Plus className="w-3.5 h-3.5" />
            {acctBusy ? 'Creating Credential...' : 'Create Staff Account'}
          </button>
        </form>

        {/* Staff Accounts List + Controls */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold flex items-center gap-2 text-[#11141B] dark:text-white">
                <UserCheck className="w-4 h-4 text-[#D4AF37]" />
                Staff ID Directory ({sortedAccounts.length})
              </h3>
              <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Salted SHA-256 · Never Plaintext
              </span>
            </div>

            {sortedAccounts.length === 0 ? (
              <div className="rounded-lg border border-black/10 dark:border-white/10 bg-[#E9ECF1]/60 dark:bg-[#090B0E]/60 p-4 text-slate-500">
                No Staff ID accounts created yet. Create one on the left so staff can sign in with Staff ID &amp; Password.
              </div>
            ) : (
              <div className="space-y-2.5">
                {sortedAccounts.map((acct) => {
                  const isCopied = copiedStaffId === acct.staffId;
                  const isResetting = resetTargetId === acct.staffId;
                  const grantedPerms = PERM_KEYS.filter((k) => Boolean(acct.perms?.[k]));
                  return (
                    <div
                      key={acct.staffId}
                      className={`rounded-xl border p-3.5 space-y-2.5 transition-colors ${
                        acct.active
                          ? 'border-black/12 dark:border-white/12 bg-[#E9ECF1]/55 dark:bg-[#090B0E]/65'
                          : 'border-rose-500/30 bg-rose-500/[0.05]'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-sm text-[#11141B] dark:text-white">
                              {acct.name}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#D4AF37]/15 border border-[#D4AF37]/40 font-mono-num text-[11px] font-extrabold text-[#8E6B0C] dark:text-[#F3CE68]">
                              {acct.staffId}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded font-mono-num text-[10px] font-bold uppercase ${
                                acct.active
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
                                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35'
                              }`}
                            >
                              {acct.active ? 'Active' : 'Deactivated'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                            <span>{acct.role || 'Staff'}</span>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1">
                              <Lock className="w-3 h-3" /> Password protected (SHA-256)
                            </span>
                          </div>
                          {grantedPerms.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-0.5">
                              {grantedPerms.map((p) => (
                                <span
                                  key={p}
                                  className="px-1.5 py-0.5 rounded border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.05] text-[10px] font-semibold capitalize text-slate-600 dark:text-slate-300"
                                >
                                  {p}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopyStaffId(acct.staffId)}
                            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                              isCopied
                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] hover:border-[#D4AF37]/60 text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            {isCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {isCopied ? 'Copied ✓' : 'Copy Staff ID'}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setResetTargetId(isResetting ? '' : acct.staffId);
                              setResetPassValue('');
                              setShowResetPass(false);
                            }}
                            className="vrs-btn-secondary h-8 px-2.5 text-[11px]"
                          >
                            <KeyRound className="w-3 h-3" />
                            Reset Password
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleToggleAccountActive(acct)}
                            className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                              acct.active
                                ? 'border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20'
                                : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                            }`}
                          >
                            <Power className="w-3 h-3" />
                            {acct.active ? 'Deactivate' : 'Activate'}
                          </button>

                          <button
                            type="button"
                            aria-label={`Delete staff account ${acct.staffId}`}
                            onClick={() => void handleDeleteStaffAccount(acct)}
                            className="vrs-btn-danger w-8 h-8 !p-0 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isResetting && (
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-black/10 dark:border-white/10">
                          <div className="relative flex-1 min-w-[180px]">
                            <input
                              type={showResetPass ? 'text' : 'password'}
                              aria-label={`New password for ${acct.staffId}`}
                              placeholder="Enter new password (min 6 chars)"
                              value={resetPassValue}
                              onChange={(e) => setResetPassValue(e.target.value)}
                              className="w-full h-8 pl-2.5 pr-8 rounded-lg border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] font-mono-num text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => setShowResetPass((v) => !v)}
                              aria-label={showResetPass ? 'Hide password' : 'Show password'}
                              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded flex items-center justify-center text-slate-500"
                            >
                              {showResetPass ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={resetBusy}
                            onClick={() => void handleSaveResetPassword(acct)}
                            className="vrs-btn-primary h-8 px-3 text-[11px]"
                          >
                            {resetBusy ? 'Saving...' : 'Save Password'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetTargetId('');
                              setResetPassValue('');
                            }}
                            className="vrs-btn-secondary h-8 px-2.5 text-[11px]"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Assign Operational Task to Active Staff (Staff IDs + Google Staff) */}
          <form
            onSubmit={assignTask}
            className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3"
          >
            <h3 className="font-display text-base font-bold flex items-center gap-2 text-[#11141B] dark:text-white">
              <BadgeCheck className="w-4 h-4 text-[#D4AF37]" /> Assign Task to Active Staff
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label
                  htmlFor="vrs-task-assignee"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Staff Assignee
                </label>
                <select
                  id="vrs-task-assignee"
                  value={effectiveTaskAssigneeKey}
                  onChange={(e) => setTaskAssigneeKey(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                >
                  {assigneeOptions.length === 0 && (
                    <option value="">No active staff accounts yet</option>
                  )}
                  {assigneeOptions.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="vrs-task-prio"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Priority
                </label>
                <select
                  id="vrs-task-prio"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as 'low' | 'medium' | 'high')}
                  className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-semibold"
                >
                  <option value="low">Low Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="high">High Priority</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor="vrs-task-due"
                  className="block text-[11px] font-semibold text-slate-500 mb-1"
                >
                  Due Time (Optional)
                </label>
                <input
                  id="vrs-task-due"
                  type="text"
                  placeholder="e.g. Today 17:00 GMT"
                  value={taskDue}
                  onChange={(e) => setTaskDue(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="vrs-task-title"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Task Title
              </label>
              <input
                id="vrs-task-title"
                type="text"
                placeholder="e.g. Verify pending MoMo enrollment receipts"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                required
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label
                htmlFor="vrs-task-detail"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Instructions (Optional)
              </label>
              <input
                id="vrs-task-detail"
                type="text"
                placeholder="Extra notes for staff member..."
                value={taskDetail}
                onChange={(e) => setTaskDetail(e.target.value)}
                className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <button type="submit" className="vrs-btn-primary h-9 px-4 text-xs">
              Assign Task
            </button>

            <div className="space-y-2 pt-2">
              {staffTasks.map((tk) => {
                const prio = tk.priority || 'medium';
                const prioLabel = prio === 'high' ? 'High' : prio === 'low' ? 'Low' : 'Medium';
                const prioBadgeClass =
                  prio === 'high'
                    ? 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300'
                    : prio === 'low'
                    ? 'border-sky-500/35 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                    : 'border-amber-500/40 bg-amber-500/14 text-amber-800 dark:text-amber-300';
                const isCopied = copiedTaskId === tk.id;
                const assigneeLabel = resolveTaskAssigneeLabel(tk);
                return (
                  <div
                    key={tk.id}
                    className="flex flex-wrap items-start justify-between gap-2 border-t border-black/5 dark:border-white/5 pt-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded border font-mono-num text-[10px] font-bold uppercase leading-none ${prioBadgeClass}`}
                        >
                          {prioLabel}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-black/[0.05] dark:bg-white/[0.06] font-mono-num text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                          {assigneeLabel}
                        </span>
                        <span className={tk.done ? 'line-through text-slate-400 font-medium' : 'font-medium'}>
                          <CheckCircle2
                            className={`w-3.5 h-3.5 inline mr-1.5 ${
                              tk.done ? 'text-emerald-500' : 'text-slate-400'
                            }`}
                          />
                          {tk.title} {tk.due ? `(${tk.due})` : ''}
                        </span>
                      </div>
                      {tk.detail?.trim() && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 pl-0.5 leading-relaxed">
                          {tk.detail}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleShareTask(tk)}
                        aria-label={`Share task ${tk.title}`}
                        className={`inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${
                          isCopied
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] hover:border-[#D4AF37]/60 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isCopied ? <Check className="w-3 h-3" /> : <Share2 className="w-3 h-3" />}
                        {isCopied ? 'Copied ✓' : 'Share Task'}
                      </button>
                      <select
                        aria-label={`Change priority for ${tk.title}`}
                        value={prio}
                        onChange={(e) =>
                          void updateTaskPriority(
                            tk,
                            e.target.value as 'low' | 'medium' | 'high'
                          )
                        }
                        className="h-8 px-2 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-[11px] font-semibold"
                      >
                        <option value="low">Low</option>
                        <option value="medium">Medium</option>
                        <option value="high">High</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Delete task ${tk.title}`}
                        onClick={() =>
                          previewMode
                            ? onToast('Preview mode: Task deleted locally.')
                            : void deleteDoc(doc(db, 'staffTasks', tk.id))
                        }
                        className="vrs-btn-danger w-8 h-8 !p-0 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </form>
        </div>
      </div>

      {/* Row 2: Legacy Google-Invited Staff Compatibility */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2 border-t border-black/10 dark:border-white/10">
        <form
          onSubmit={createInvite}
          className="lg:col-span-5 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3"
        >
          <h3 className="font-display text-base font-bold flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#D4AF37]" /> Google-Invited Staff (Optional)
          </h3>
          <p className="text-slate-500">
            Invite staff via verified Google email when they also need live access to Google-authenticated customer desks.
          </p>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Staff Full Name</label>
            <input
              type="text"
              placeholder="e.g. Ama Boateng"
              value={invName}
              onChange={(e) => setInvName(e.target.value)}
              required
              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Authorized Google Email</label>
            <input
              type="email"
              placeholder="Must match their Google Sign-In email"
              value={invEmail}
              onChange={(e) => setInvEmail(e.target.value)}
              required
              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Role / Title</label>
            <input
              type="text"
              placeholder="e.g. Operations Staff or USDT Cashier"
              value={invRole}
              onChange={(e) => setInvRole(e.target.value)}
              className="w-full h-9 px-3 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            {PERM_KEYS.map((perm) => (
              <label key={perm} className="flex items-center gap-2 capitalize cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(invPerms[perm])}
                  onChange={(e) => setInvPerms((p) => ({ ...p, [perm]: e.target.checked }))}
                />
                {perm} Desk
              </label>
            ))}
          </div>
          <button type="submit" className="vrs-btn-secondary w-full h-10 px-4 text-xs">
            <Plus className="w-3.5 h-3.5" /> Send Google Staff Invite
          </button>
        </form>

        <div className="lg:col-span-7 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-3">
          <h3 className="font-display text-base font-bold">
            Google Staff Invites &amp; Claimed Roles ({staffInvites.length})
          </h3>
          {staffInvites.length === 0 ? (
            <p className="text-slate-500">No Google email invites issued.</p>
          ) : (
            staffInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between border-b border-black/5 dark:border-white/5 pb-2.5"
              >
                <div>
                  <span className="font-bold">{inv.name}</span> ({inv.role}) · {inv.email}
                  <div className="text-[11px] text-slate-400">
                    {inv.claimedUid ? 'Claimed & Active' : 'Pending first Google sign-in'}
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={`Delete invite for ${inv.name}`}
                  onClick={() =>
                    previewMode
                      ? onToast('Preview mode: Invite removed locally.')
                      : void deleteDoc(doc(db, 'staffInvites', inv.id))
                  }
                  className="vrs-btn-danger w-8 h-8 !p-0 shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
