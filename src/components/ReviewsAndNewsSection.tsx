import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { MessageSquarePlus, Pin, Star, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { NewsPost, Review, SiteConfig, StudentRecord } from '../types';
import { fmtDate, makeId } from '../utils/format';
import { compressImageToDataUrl } from '../utils/image';
import { Reveal } from './Reveal';

interface ReviewsAndNewsSectionProps {
  cfg: SiteConfig;
  reviews: Review[];
  news: NewsPost[];
  user: User | null;
  myStudents: StudentRecord[];
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export const ReviewsAndNewsSection: React.FC<ReviewsAndNewsSectionProps> = ({
  cfg,
  reviews,
  news,
  user,
  myStudents,
  onToast,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [reviewerName, setReviewerName] = useState(
    myStudents[0]?.name || user?.displayName || ''
  );
  const [programRole, setProgramRole] = useState(
    myStudents[0]?.program || (user ? 'Academy Community' : 'Visitor / Free User')
  );
  const [rating, setRating] = useState(5);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState('');
  const [saving, setSaving] = useState(false);

  const publishedReviews = reviews.filter((r) => r.status === 'published');
  const avgRating =
    publishedReviews.length > 0
      ? (
          publishedReviews.reduce((sum, r) => sum + Number(r.rating || 5), 0) /
          publishedReviews.length
        ).toFixed(1)
      : '5.0';

  const handleOpenModal = () => {
    setReviewerName((prev) => prev || myStudents[0]?.name || user?.displayName || '');
    setProgramRole(
      myStudents[0]?.program || (user ? 'Academy Community' : 'Visitor / Free User')
    );
    setModalOpen(true);
  };

  const handlePhotoChange = async (file: File) => {
    try {
      const url = await compressImageToDataUrl(file, 900, 220_000);
      setPhoto(url);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to attach photo', 'err');
    }
  };

  const submitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = reviewerName.trim();
    if (!cleanName) {
      onToast('Please enter your name to submit a testimony.', 'err');
      return;
    }
    if (text.trim().length < 15) {
      onToast('Please write at least 15 characters about your experience.', 'err');
      return;
    }
    setSaving(true);
    const id = makeId('REV');
    const matchedStudent = myStudents[0];
    try {
      await setDoc(doc(db, 'reviews', id), {
        id,
        ownerUid: user ? user.uid : 'visitor',
        ...(matchedStudent?.id ? { studentId: matchedStudent.id } : {}),
        name: cleanName,
        program: programRole.trim() || 'Community Member',
        rating,
        text: text.trim(),
        ...(photo ? { photo } : {}),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onToast('Testimony submitted! It is pending admin approval before publishing.');
      setText('');
      setPhoto('');
      setModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'reviews');
    } finally {
      setSaving(false);
    }
  };

  const sortedNews = [...news].sort((a, b) => Number(b.pinned) - Number(a.pinned));

  return (
    <>
      {cfg.show.reviews && (
        <section id="reviews" className="py-16 sm:py-24 border-b border-black/10 dark:border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <Reveal>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                    Community &amp; Student Feedback
                  </p>
                  <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#11141B] dark:text-white mt-2 [text-wrap:balance]">
                    Student &amp; Visitor Testimonies
                  </h2>
                  <div className="flex items-center gap-3 mt-2 text-sm text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1 font-mono-num font-bold text-[#D4AF37]">
                      <Star className="w-4 h-4 fill-[#D4AF37]" />
                      {avgRating} / 5.0
                    </span>
                    <span>&middot;</span>
                    <span>{publishedReviews.length} published reviews &middot; All submissions moderated</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleOpenModal}
                  className="vrs-btn-secondary h-10 px-4 text-sm self-start md:self-auto shrink-0"
                >
                  <MessageSquarePlus className="w-4 h-4 text-[#D4AF37]" />
                  Write a testimony
                </button>
              </div>
            </Reveal>

            {publishedReviews.length === 0 ? (
              <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Approved student and community testimonies appear here once reviewed and published by our admin team.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {publishedReviews.map((rev, idx) => (
                  <Reveal key={rev.id} delayMs={idx * 80} className="h-full">
                    <article
                      className="vrs-card-lift h-full rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6 flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center gap-1 text-[#D4AF37]">
                          {Array.from({ length: Math.min(5, Math.max(1, Math.round(rev.rating))) }).map(
                            (_, i) => (
                              <Star key={i} className="w-4 h-4 fill-[#D4AF37]" />
                            )
                          )}
                        </div>
                        <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                          &ldquo;{rev.text}&rdquo;
                        </p>
                        {rev.photo && (
                          <img
                            src={rev.photo}
                            alt={`Testimony attachment by ${rev.name}`}
                            className="w-full h-40 object-cover rounded-lg border border-black/10 dark:border-white/10"
                          />
                        )}
                      </div>
                      <div className="pt-3 border-t border-black/10 dark:border-white/10 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-[#11141B] dark:text-white block">
                            {rev.name}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {rev.program || 'Community Member'}
                          </span>
                        </div>
                        <span className="font-mono-num text-[11px] text-emerald-500 font-semibold">
                          {rev.studentId ? 'Verified Student' : 'Approved Review'}
                        </span>
                      </div>
                    </article>
                  </Reveal>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {cfg.show.news && (
        <section id="news" className="py-16 sm:py-20 border-b border-black/10 dark:border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="mb-8">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                Academy Desk Feed
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight text-[#11141B] dark:text-white mt-2 [text-wrap:balance]">
                News &amp; Academy Updates
              </h2>
            </div>

            {sortedNews.length === 0 ? (
              <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No announcements posted yet. Class schedules and weekly briefings appear here.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {sortedNews.map((item) => (
                  <article
                    key={item.id}
                    className={`vrs-card-lift rounded-xl border bg-[#F3F5F8] dark:bg-[#11151B] overflow-hidden flex flex-col ${
                      item.pinned
                        ? 'border-[#D4AF37]/60'
                        : 'border-black/10 dark:border-white/10'
                    }`}
                  >
                    {item.photo && (
                      <img
                        src={item.photo}
                        alt={item.title}
                        className="w-full h-44 object-cover border-b border-black/10 dark:border-white/10"
                      />
                    )}
                    <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-2">
                          <span>{fmtDate(item.createdAt)}</span>
                          {item.pinned && (
                            <span className="inline-flex items-center gap-1 text-[#D4AF37] font-semibold">
                              <Pin className="w-3.5 h-3.5" /> Pinned
                            </span>
                          )}
                        </div>
                        <h3 className="font-display text-lg font-bold text-[#11141B] dark:text-white">
                          {item.title}
                        </h3>
                        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                          {item.body}
                        </p>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {modalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/70 p-4 flex items-start sm:items-center justify-center"
        >
          <form
            onSubmit={submitReview}
            className="my-auto max-h-[90dvh] overflow-y-auto overscroll-contain max-w-lg w-full rounded-xl border border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-bold">Write a Testimony</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Open to visitors, free users, and students. Reviews publish after admin approval.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close testimony modal"
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                  Your Name *
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={reviewerName}
                  onChange={(e) => setReviewerName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full h-11 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                  Track / Role (Optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={programRole}
                  onChange={(e) => setProgramRole(e.target.value)}
                  placeholder="e.g. Zero to Pro, USDT Desk, Visitor"
                  className="w-full h-11 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Rating
              </label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    className={`p-2 rounded-lg border transition ${
                      rating >= n
                        ? 'border-[#D4AF37] text-[#D4AF37]'
                        : 'border-black/10 dark:border-white/10 text-slate-400'
                    }`}
                  >
                    <Star className={`w-4 h-4 ${rating >= n ? 'fill-[#D4AF37]' : ''}`} />
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Your Testimony (Min 15 characters)
              </label>
              <textarea
                rows={4}
                required
                minLength={15}
                maxLength={600}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Share your experience with VRSTRADE mentorship, USDT desk, or risk tools..."
                className="w-full p-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-sm focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                Optional Screenshot / Photo
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handlePhotoChange(f);
                }}
                className="text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="vrs-btn-primary w-full h-11 px-5 text-sm disabled:opacity-50"
            >
              {saving ? 'Submitting...' : 'Submit for Admin Approval'}
            </button>
          </form>
        </div>
      )}
    </>
  );
};
