import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { CheckCircle2, Download, Eye, MessageSquare, Plus, Search, Trash2, X } from 'lucide-react';
import { AnimatedActionButton } from '../AnimatedActionButton';
import { CopyButton } from '../CopyButton';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import type { Enrollment, SiteConfig, StudentRecord } from '../../types';
import {
  buildWhatsAppLink,
  convFromUSD,
  detectCountryLabel,
  downloadCsv,
  fmtDate,
  fmtGHS,
  fmtNGN,
  fmtUSD,
  makeAccessCode,
  makeId,
  nextStudentId,
  sha256Hex,
} from '../../utils/format';

interface AdminLedgerDeskProps {
  cfg: SiteConfig;
  user: User | null;
  enrollments: Enrollment[];
  students: StudentRecord[];
  previewMode?: boolean;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
  onPreviewReceipt: (src: string) => void;
}

const MSG_TEMPLATES = {
  approved: (e: Enrollment, sid: string, code: string) =>
    `Hello ${e.name}, your VRSTRADE enrollment (${e.className}) has been APPROVED. Student ID: ${sid}${code ? ` · Access Code: ${code}` : ''}. Our onboarding team will reach out via WhatsApp with your schedule details.`,
  pending: (e: Enrollment) =>
    `Hello ${e.name}, we received your enrollment ${e.id} (${e.className}) and your payment receipt is currently under verification by our finance desk.`,
  underpayment: (e: Enrollment) =>
    `Hello ${e.name}, regarding enrollment ${e.id} (${e.className}): the submitted transfer does not match the agreed ${fmtUSD(e.amountUSD)} tuition. Please reply with your balance confirmation.`,
};

export const AdminLedgerDesk: React.FC<AdminLedgerDeskProps> = ({
  cfg,
  user,
  enrollments,
  students,
  previewMode = false,
  onToast,
  onPreviewReceipt,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unverified' | 'pending' | 'approved'>('all');
  const [countryFilter, setCountryFilter] = useState('all');

  const [approveModal, setApproveModal] = useState<Enrollment | null>(null);
  const [agreedUsdInput, setAgreedUsdInput] = useState('');
  const [mintedSecret, setMintedSecret] = useState<{ sid: string; code: string } | null>(null);

  const [msgModal, setMsgModal] = useState<Enrollment | null>(null);
  const [msgText, setMsgText] = useState('');

  const [deleteArmId, setDeleteArmId] = useState('');

  // Manual Offline Enrollment Modal
  const [manualOpen, setManualOpen] = useState(false);
  const [mName, setMName] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mWa, setMWa] = useState('');
  const [mClassId, setMClassId] = useState(cfg.classes[0]?.id || '');
  const [mAmountUsd, setMAmountUsd] = useState(String(cfg.classes[0]?.price || 300));
  const [mMethod, setMMethod] = useState('Cash Desk Settlement');
  const [mSaving, setMSaving] = useState(false);

  const filtered = enrollments.filter((e) => {
    const q = search.trim().toLowerCase();
    const matchQ =
      !q ||
      e.name.toLowerCase().includes(q) ||
      e.email.toLowerCase().includes(q) ||
      e.id.toLowerCase().includes(q) ||
      (e.studentId || '').toLowerCase().includes(q) ||
      (e.whatsapp || '').toLowerCase().includes(q) ||
      (e.txn || '').toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || e.status === statusFilter;
    const country = detectCountryLabel(e.whatsapp);
    const matchCountry = countryFilter === 'all' || country === countryFilter;
    return matchQ && matchStatus && matchCountry;
  });

  const approvedList = enrollments.filter((e) => e.status === 'approved');
  const totalUSD = approvedList.reduce((acc, e) => acc + Number(e.amountUSD || 0), 0);
  const totalConv = convFromUSD(totalUSD, cfg.rates);

  const countries = Array.from(new Set(enrollments.map((e) => detectCountryLabel(e.whatsapp))));

  const handleConfirmApprove = async () => {
    if (!approveModal) return;
    const parsedUsd = Number(agreedUsdInput || approveModal.amountUSD);
    if (!Number.isFinite(parsedUsd) || parsedUsd < 0) {
      onToast('Enter a valid USD amount.', 'err');
      return;
    }
    const conv = convFromUSD(parsedUsd, cfg.rates);
    const sid = approveModal.studentId || nextStudentId(students.map((s) => s.id));
    const accessCode = makeAccessCode(8);
    if (previewMode) {
      setMintedSecret({ sid, code: accessCode });
      onToast(`Preview mode: Simulated approval for ${approveModal.name} (${sid}).`);
      return;
    }
    const codeHash = await sha256Hex(accessCode);

    try {
      await setDoc(
        doc(db, 'students', sid),
        {
          id: sid,
          ownerUid: approveModal.ownerUid,
          email: approveModal.email,
          name: approveModal.name,
          program: approveModal.className,
          accessCode,
          codeHash,
          certIssued: false,
          printsUsed: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await updateDoc(doc(db, 'enrollments', approveModal.id), {
        amountUSD: parsedUsd,
        amountGHS: conv.ghs,
        amountNGN: conv.ngn,
        status: 'approved',
        studentId: sid,
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setMintedSecret({ sid, code: accessCode });
      onToast(`Approved! Issued Student ID ${sid}.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `enrollments/${approveModal.id}`);
    }
  };

  const handleDelete = async (enr: Enrollment) => {
    if (deleteArmId !== enr.id) {
      setDeleteArmId(enr.id);
      window.setTimeout(() => setDeleteArmId((prev) => (prev === enr.id ? '' : prev)), 4000);
      return;
    }
    if (previewMode) {
      setDeleteArmId('');
      onToast(`Preview mode: Enrollment ${enr.id} removed locally.`);
      return;
    }
    try {
      await deleteDoc(doc(db, 'enrollments', enr.id));
      setDeleteArmId('');
      onToast(`Deleted enrollment ${enr.id}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `enrollments/${enr.id}`);
    }
  };

  const handleManualCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cls = cfg.classes.find((c) => c.id === mClassId) || cfg.classes[0];
    const usd = Number(mAmountUsd);
    if (!mName.trim() || !mEmail.trim() || mWa.trim().length < 7 || !Number.isFinite(usd)) {
      onToast('Fill in student name, email, WhatsApp, and valid USD amount.', 'err');
      return;
    }
    const enrId = makeId('MAN');
    const sid = nextStudentId(students.map((s) => s.id));
    const code = makeAccessCode(8);
    if (previewMode || !user) {
      setMintedSecret({ sid, code });
      setManualOpen(false);
      setMName('');
      setMEmail('');
      setMWa('');
      onToast(`Preview mode: Simulated manual enrollment (${sid}). Sign in as Owner to save live.`);
      return;
    }
    setMSaving(true);
    const codeHash = await sha256Hex(code);
    const conv = convFromUSD(usd, cfg.rates);

    try {
      await setDoc(doc(db, 'students', sid), {
        id: sid,
        ownerUid: user.uid,
        email: mEmail.trim().toLowerCase(),
        name: mName.trim(),
        program: cls.name,
        accessCode: code,
        codeHash,
        certIssued: false,
        printsUsed: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'enrollments', enrId), {
        id: enrId,
        ownerUid: user.uid,
        name: mName.trim(),
        email: mEmail.trim().toLowerCase(),
        whatsapp: mWa.trim(),
        classId: cls.id,
        className: cls.name,
        listPrice: cls.price,
        amountUSD: usd,
        amountGHS: conv.ghs,
        amountNGN: conv.ngn,
        payMethod: mMethod.trim() || 'Cash Desk',
        source: 'manual',
        status: 'approved',
        studentId: sid,
        createdAt: serverTimestamp(),
        approvedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setMintedSecret({ sid, code });
      setManualOpen(false);
      setMName('');
      setMEmail('');
      setMWa('');
      onToast(`Manual enrollment approved with Student ID ${sid}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'enrollments');
    } finally {
      setMSaving(false);
    }
  };

  const exportEnrollmentsCsv = () => {
    downloadCsv(
      `vrstrade-enrollments-${new Date().toISOString().slice(0, 10)}.csv`,
      ['ID', 'Name', 'Email', 'WhatsApp', 'Country', 'Program', 'USD', 'Status', 'StudentID'],
      filtered.map((e) => [
        e.id,
        e.name,
        e.email,
        e.whatsapp,
        detectCountryLabel(e.whatsapp),
        e.className,
        e.amountUSD,
        e.status,
        e.studentId || '',
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* KPI Totals */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Verified Tuition Revenue', value: fmtUSD(totalUSD), sub: `${fmtGHS(totalConv.ghs)} · ${fmtNGN(totalConv.ngn)}`, gold: true },
          { label: 'Approved Students', value: String(approvedList.length), sub: 'Verified credentials issued' },
          {
            label: 'Pending Verification',
            value: String(enrollments.filter((e) => e.status === 'pending').length),
            sub: 'Receipts awaiting review',
          },
          {
            label: 'Unverified Drafts',
            value: String(enrollments.filter((e) => e.status === 'unverified').length),
            sub: 'Awaiting receipt upload',
          },
        ].map((k) => (
          <div
            key={k.label}
            className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4"
          >
            <span className="text-xs text-slate-500">{k.label}</span>
            <div
              className={`font-mono-num text-2xl font-bold mt-1 ${
                k.gold ? 'text-[#D4AF37]' : 'text-[#11141B] dark:text-white'
              }`}
            >
              {k.value}
            </div>
            <span className="text-[11px] text-slate-400">{k.sub}</span>
          </div>
        ))}
      </div>

      {/* Filters & Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[210px] flex-1 max-w-xs">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, ID..."
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] text-xs"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending Receipt</option>
            <option value="unverified">Unverified</option>
            <option value="approved">Approved</option>
          </select>
          <select
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] text-xs"
          >
            <option value="all">All Countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="vrs-btn-primary h-10 px-4 text-xs"
          >
            <Plus className="w-3.5 h-3.5" /> Manual Payment
          </button>
          <AnimatedActionButton
            label="CSV"
            workingLabel="Exporting..."
            completedLabel="Exported"
            variant="secondary"
            icon={<Download className="w-3.5 h-3.5" />}
            onAction={() => exportEnrollmentsCsv()}
            className="h-10 px-3.5 text-xs"
          />
        </div>
      </div>

      {/* Enrollments Horizontal Left-to-Right Scrollable Strip */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-mono-num text-slate-500 dark:text-slate-400 px-0.5">
          <span>
            Enrollments (<strong className="text-[#11141B] dark:text-white">{filtered.length}</strong>)
          </span>
          {filtered.length > 0 && <span>Swipe / Scroll ← →</span>}
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-6 text-center text-xs text-slate-500">
            No matching enrollment records.
          </div>
        ) : (
          <div className="flex flex-nowrap gap-3.5 overflow-x-auto overscroll-x-contain snap-x snap-mandatory pb-2.5">
            {filtered.map((enr) => (
              <article
                key={enr.id}
                className="w-[300px] sm:w-[330px] shrink-0 snap-start rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-4 flex flex-col justify-between gap-3 text-xs"
              >
                <div className="space-y-2">
                  {/* Header: Student Name + Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="font-bold text-sm text-[#11141B] dark:text-white truncate">
                        {enr.name}
                      </h4>
                      <p className="text-[11px] text-slate-500 truncate">{enr.email}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full font-mono-num text-[10px] font-bold uppercase shrink-0 ${
                        enr.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : enr.status === 'pending'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : 'bg-slate-500/15 text-slate-500'
                      }`}
                    >
                      {enr.status}
                    </span>
                  </div>

                  {/* Program & Tuition */}
                  <div className="rounded-lg border border-black/8 dark:border-white/8 bg-[#E9ECF1] dark:bg-[#090B0E] px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="block font-semibold text-[#11141B] dark:text-slate-100 truncate">
                        {enr.className}
                      </span>
                      {enr.proposedPrice && (
                        <span className="block text-[10px] text-[#9A7412] dark:text-[#D4AF37]">
                          Negotiated from {fmtUSD(enr.listPrice)}
                        </span>
                      )}
                      {enr.promoCode && (
                        <span className="block font-mono-num text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                          Promo {enr.promoCode} (-{fmtUSD(enr.promoDiscountUSD || 0)})
                        </span>
                      )}
                    </div>
                    <span className="font-mono-num text-sm font-extrabold text-[#11141B] dark:text-white shrink-0">
                      {fmtUSD(enr.amountUSD)}
                    </span>
                  </div>

                  {/* Essential Copyable Details Only: WhatsApp + Enrollment ID */}
                  <div className="space-y-1.5 text-[11px] text-slate-500 font-mono-num">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        {enr.whatsapp} ({detectCountryLabel(enr.whatsapp)})
                      </span>
                      <CopyButton value={enr.whatsapp} label="WhatsApp" variant="compact" onToast={onToast} />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                      <span className="truncate">
                        {enr.id} · {fmtDate(enr.createdAt, true)}
                      </span>
                      <CopyButton value={enr.id} label="ID" variant="compact" onToast={onToast} />
                    </div>
                  </div>

                  {/* Issued Student ID & Proof Preview */}
                  {(enr.studentId || enr.receipt || enr.txn) && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-black/8 dark:border-white/8 text-[11px]">
                      {enr.studentId ? (
                        <span className="font-mono-num font-bold text-[#9A7412] dark:text-[#D4AF37]">
                          Student: {enr.studentId}
                        </span>
                      ) : enr.txn ? (
                        <span className="font-mono-num text-slate-500 truncate max-w-[165px]" title={enr.txn}>
                          Ref: {enr.txn}
                        </span>
                      ) : (
                        <span />
                      )}
                      {enr.receipt && (
                        <button
                          type="button"
                          onClick={() => onPreviewReceipt(enr.receipt || '')}
                          className="vrs-btn-gold-outline h-7 px-2.5 text-[11px]"
                        >
                          <Eye className="w-3 h-3" /> Receipt
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Compact Action Row */}
                <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-black/10 dark:border-white/10">
                  <div className="flex items-center gap-1.5">
                    {enr.status !== 'approved' && (
                      <button
                        type="button"
                        onClick={() => {
                          setApproveModal(enr);
                          setAgreedUsdInput(String(enr.amountUSD));
                        }}
                        className="vrs-btn-emerald h-8 px-2.5 text-[11px]"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMsgModal(enr);
                        setMsgText(
                          enr.status === 'approved'
                            ? MSG_TEMPLATES.approved(enr, enr.studentId || '', '')
                            : MSG_TEMPLATES.pending(enr)
                        );
                      }}
                      className="vrs-btn-secondary h-8 px-2.5 text-[11px]"
                    >
                      <MessageSquare className="w-3.5 h-3.5" /> Message
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete enrollment ${enr.id}`}
                    onClick={() => void handleDelete(enr)}
                    className={`vrs-btn-danger h-8 text-xs shrink-0 ${
                      deleteArmId === enr.id ? 'px-2.5 !bg-rose-600 !text-white !border-rose-600' : 'w-8 !p-0'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {deleteArmId === enr.id ? 'Confirm?' : ''}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Confirm Funds & Approve Modal */}
      {approveModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setApproveModal(null);
          }}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/70 p-4 flex items-start sm:items-center justify-center"
        >
          <div className="my-auto max-h-[90dvh] overflow-y-auto overscroll-contain max-w-md w-full rounded-xl border border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Confirm Tuition Funds</h3>
              <button
                type="button"
                aria-label="Close confirm tuition modal"
                onClick={() => setApproveModal(null)}
                className="vrs-btn-secondary w-8 h-8 !p-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Approving <strong>{approveModal.name}</strong> ({approveModal.className}) will generate an official Student ID for their enrollment record.
            </p>
            <div>
              <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
                Final Agreed Amount (USD)
              </label>
              <input
                type="number"
                step="any"
                value={agreedUsdInput}
                onChange={(e) => setAgreedUsdInput(e.target.value)}
                className="w-full h-11 px-3.5 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-sm"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setApproveModal(null)}
                className="vrs-btn-secondary flex-1 h-10 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = approveModal;
                  setApproveModal(null);
                  void handleConfirmApprove().then(() => {
                    if (target) setMsgModal(target);
                  });
                }}
                className="vrs-btn-emerald flex-1 h-10 text-xs"
              >
                Confirm &amp; Issue ID
              </button>
            </div>
          </div>
        </div>
      )}

      {/* One-time Minted Code Banner */}
      {mintedSecret && (
        <div className="fixed bottom-5 left-5 z-50 max-w-md rounded-xl border border-emerald-500 bg-[#0D1117] text-white p-4 shadow-2xl space-y-2 text-xs">
          <div className="flex items-center justify-between font-bold text-emerald-400">
            <span>New Student Credential Minted</span>
            <button
              type="button"
              aria-label="Dismiss credential notice"
              onClick={() => setMintedSecret(null)}
              className="vrs-btn-secondary w-7 h-7 !p-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p>
            Student ID: <strong className="font-mono-num text-[#D4AF37]">{mintedSecret.sid}</strong> · Code:{' '}
            <strong className="font-mono-num text-[#D4AF37]">{mintedSecret.code}</strong>
          </p>
          <p className="text-slate-400">
            Only the hashed code is stored in Firestore. Copy or message this code to the student now.
          </p>
        </div>
      )}

      {/* Working Contact & Template Message Modal */}
      {msgModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setMsgModal(null);
          }}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/70 p-4 flex items-start sm:items-center justify-center"
        >
          <div className="my-auto max-h-[90dvh] overflow-y-auto overscroll-contain max-w-lg w-full rounded-xl border border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Message {msgModal.name}</h3>
              <button
                type="button"
                aria-label="Close message modal"
                onClick={() => setMsgModal(null)}
                className="vrs-btn-secondary w-8 h-8 !p-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  setMsgText(
                    MSG_TEMPLATES.approved(
                      msgModal,
                      mintedSecret?.sid || msgModal.studentId || 'VRS-PENDING',
                      mintedSecret?.code || ''
                    )
                  )
                }
                className="vrs-btn-emerald h-8 px-3 text-xs"
              >
                Approved Template
              </button>
              <button
                type="button"
                onClick={() => setMsgText(MSG_TEMPLATES.pending(msgModal))}
                className="vrs-btn-secondary h-8 px-3 text-xs"
              >
                Verification Pending
              </button>
              <button
                type="button"
                onClick={() => setMsgText(MSG_TEMPLATES.underpayment(msgModal))}
                className="vrs-btn-danger h-8 px-3 text-xs"
              >
                Underpayment Notice
              </button>
            </div>

            <textarea
              rows={4}
              value={msgText}
              onChange={(e) => setMsgText(e.target.value)}
              className="w-full p-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs leading-relaxed"
            />

            <div className="flex flex-wrap gap-2">
              <a
                href={buildWhatsAppLink(msgModal.whatsapp, msgText)}
                target="_blank"
                rel="noopener noreferrer"
                className="vrs-btn-emerald flex-1 h-10 px-4 text-xs"
              >
                Send via WhatsApp
              </a>
              <a
                href={`mailto:${msgModal.email}?subject=${encodeURIComponent('VRSTRADE Enrollment Update')}&body=${encodeURIComponent(msgText)}`}
                className="vrs-btn-secondary flex-1 h-10 px-4 text-xs"
              >
                Send Email
              </a>
              <CopyButton
                value={msgText}
                label="Copy Message"
                toastText="Message copied ✓"
                onToast={onToast}
                className="h-10 px-4 text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {/* Manual Payment Modal */}
      {manualOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setManualOpen(false);
          }}
          className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/70 p-4 flex items-start sm:items-center justify-center"
        >
          <form
            onSubmit={handleManualCreate}
            className="my-auto max-h-[90dvh] overflow-y-auto overscroll-contain max-w-md w-full rounded-xl border border-white/15 bg-[#F3F5F8] dark:bg-[#11151B] p-6 space-y-3 shadow-2xl text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold">Record Offline / Cash Payment</h3>
              <button
                type="button"
                aria-label="Close manual payment modal"
                onClick={() => setManualOpen(false)}
                className="vrs-btn-secondary w-8 h-8 !p-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Student Full Name</label>
              <input
                type="text"
                placeholder="e.g. Kwame Boateng"
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Student Google Email</label>
              <input
                type="email"
                placeholder="e.g. student@gmail.com"
                value={mEmail}
                onChange={(e) => setMEmail(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">WhatsApp Number (All Countries)</label>
              <input
                type="tel"
                placeholder="Include country code (e.g. +233..., +44..., +1...)"
                value={mWa}
                onChange={(e) => setMWa(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Training Program</label>
              <select
                value={mClassId}
                onChange={(e) => {
                  setMClassId(e.target.value);
                  const found = cfg.classes.find((c) => c.id === e.target.value);
                  if (found) setMAmountUsd(String(found.price));
                }}
                className="w-full h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs"
              >
                {cfg.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({fmtUSD(c.price)})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Agreed Amount (USD)</label>
                <input
                  type="number"
                  step="any"
                  placeholder="e.g. 300"
                  value={mAmountUsd}
                  onChange={(e) => setMAmountUsd(e.target.value)}
                  required
                  className="w-full h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] font-mono-num text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Settlement Channel</label>
                <select
                  value={mMethod}
                  onChange={(e) => setMMethod(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E] text-xs"
                >
                  <option value="Cash Desk Settlement">Cash Desk Settlement</option>
                  {(cfg.paymentMethods && cfg.paymentMethods.length > 0 ? cfg.paymentMethods : cfg.payments).map(
                    (pm) => (
                      <option key={pm.id} value={pm.label}>
                        {pm.label}
                        {pm.active ? '' : ' (Hidden)'}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={mSaving}
              className="vrs-btn-primary w-full h-10 px-4 text-xs"
            >
              {mSaving ? 'Creating...' : 'Approve & Issue Student ID'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
