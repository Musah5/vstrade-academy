import React, { useEffect, useRef, useState } from 'react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Award, KeyRound, Palette } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import type { CertConfig, SiteConfig, StudentRecord } from '../../types';
import { CERT_FONTS, CERT_THEMES, drawCertificateCanvas } from '../../utils/certificate';
import { makeAccessCode, prettyCertDate, sha256Hex, todayIso } from '../../utils/format';
import { CopyButton } from '../CopyButton';

interface AdminCertsPanelProps {
  cfg: SiteConfig;
  students: StudentRecord[];
  previewMode?: boolean;
  onSaveCertCfg: (nextCert: CertConfig) => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

export const AdminCertsPanel: React.FC<AdminCertsPanelProps> = ({
  cfg,
  students,
  previewMode = false,
  onSaveCertCfg,
  onToast,
}) => {
  const [certDraft, setCertDraft] = useState<CertConfig>(cfg.cert);
  const [previewStudentId, setPreviewStudentId] = useState(students[0]?.id || '');
  const [savingDesign, setSavingDesign] = useState(false);
  const [resetSecret, setResetSecret] = useState('');
  const previewCanvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setCertDraft(cfg.cert);
  }, [cfg.cert]);

  const sampleStudent =
    students.find((s) => s.id === previewStudentId) ||
    students[0] || {
      id: 'VRS-2026-0001',
      name: 'Kwame Mensah',
      program: 'Zero to Pro Mentorship',
    };

  useEffect(() => {
    if (!previewCanvas.current) return;
    void drawCertificateCanvas(
      previewCanvas.current,
      {
        recipientName: sampleStudent.name,
        programName: sampleStudent.program,
        certNumber: `CERT-${sampleStudent.id}`,
        certDate: prettyCertDate(todayIso()),
        studentId: sampleStudent.id,
        themeOverride: certDraft.theme,
      },
      certDraft
    );
  }, [certDraft, sampleStudent]);

  const issueCertificate = async (st: StudentRecord) => {
    const certNumber = st.certNumber || `CERT-${st.id}`;
    if (previewMode) {
      onToast(`Preview mode: Certificate (${certNumber}) previewed for ${st.name}.`);
      return;
    }
    const iso = todayIso();
    try {
      await updateDoc(doc(db, 'students', st.id), {
        certIssued: true,
        certNumber,
        certDateIso: iso,
        certDate: prettyCertDate(iso),
        certProgram: st.program,
        certTheme: certDraft.theme,
        updatedAt: serverTimestamp(),
      });
      onToast(`Certificate issued to ${st.name} (${certNumber}).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${st.id}`);
    }
  };

  const resetAccessCode = async (st: StudentRecord) => {
    const nextCode = makeAccessCode(8);
    if (previewMode) {
      setResetSecret(`${st.id} preview code: ${nextCode}`);
      onToast(`Preview mode: Sample access code generated for ${st.id}`);
      return;
    }
    const codeHash = await sha256Hex(nextCode);
    try {
      await updateDoc(doc(db, 'students', st.id), {
        accessCode: nextCode,
        codeHash,
        updatedAt: serverTimestamp(),
      });
      setResetSecret(`${st.id} new code: ${nextCode}`);
      onToast(`Access code reset for ${st.id}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `students/${st.id}`);
    }
  };

  return (
    <div className="space-y-8">
      {/* Design Studio & Live Canvas Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] p-5 space-y-4">
          <div className="flex items-center gap-2 font-display text-base font-bold">
            <Palette className="w-4 h-4 text-[#D4AF37]" /> Certificate Design Studio
          </div>

          <div className="grid grid-cols-2 gap-2">
            {Object.values(CERT_THEMES).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  setCertDraft((prev) => ({
                    ...prev,
                    theme: t.id,
                    bgColor: undefined,
                    accentColor: undefined,
                    textColor: undefined,
                  }))
                }
                className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left flex items-center gap-2 cursor-pointer transition-colors ${
                  certDraft.theme === t.id
                    ? 'border-[#D4AF37] bg-[#D4AF37]/10 text-[#D4AF37]'
                    : 'border-black/10 dark:border-white/10 hover:border-[#D4AF37]/40'
                }`}
              >
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: t.bg }} />
                {t.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Heading Font</label>
              <select
                value={certDraft.titleFont}
                onChange={(e) => setCertDraft((p) => ({ ...p, titleFont: e.target.value }))}
                className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              >
                {CERT_FONTS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Name Script Font</label>
              <select
                value={certDraft.nameFont}
                onChange={(e) => setCertDraft((p) => ({ ...p, nameFont: e.target.value }))}
                className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              >
                {CERT_FONTS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Mentor Signature Text</label>
              <input
                type="text"
                value={certDraft.signatureText}
                onChange={(e) => setCertDraft((p) => ({ ...p, signatureText: e.target.value }))}
                className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Seal Label</label>
              <input
                type="text"
                value={certDraft.sealLabel}
                onChange={(e) => setCertDraft((p) => ({ ...p, sealLabel: e.target.value }))}
                className="w-full h-9 px-2.5 rounded border border-black/15 dark:border-white/15 bg-[#E9ECF1] dark:bg-[#090B0E]"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={savingDesign}
            onClick={async () => {
              setSavingDesign(true);
              await onSaveCertCfg(certDraft);
              setSavingDesign(false);
            }}
            className="vrs-btn-primary w-full h-10 px-4 text-xs"
          >
            {savingDesign ? 'Saving Studio Theme...' : 'Save Default Certificate Style'}
          </button>
        </div>

        <div className="lg:col-span-7 rounded-xl border border-black/10 dark:border-white/10 bg-[#090B0E] p-4 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Live 1600x1131 Render Preview</span>
            {students.length > 0 && (
              <select
                value={previewStudentId}
                onChange={(e) => setPreviewStudentId(e.target.value)}
                className="bg-[#11151B] border border-white/15 rounded px-2 py-1 text-white"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.id} · {s.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <canvas ref={previewCanvas} className="w-full h-auto rounded border border-white/10" />
        </div>
      </div>

      {resetSecret && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-mono-num text-emerald-500">
          Reset complete — {resetSecret}
        </div>
      )}

      {/* Approved Students Issuance Ledger */}
      <div className="rounded-xl border border-black/10 dark:border-white/10 bg-[#F3F5F8] dark:bg-[#11151B] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-black/10 dark:border-white/10 text-slate-500 uppercase">
            <tr>
              <th className="py-3 px-4">Student ID</th>
              <th className="py-3 px-4">Name &amp; Program</th>
              <th className="py-3 px-4">Certificate Status</th>
              <th className="py-3 px-4">Prints Used</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/5 dark:divide-white/5">
            {students.map((st) => (
              <tr key={st.id}>
                <td className="py-3 px-4 font-mono-num font-bold text-[#D4AF37] space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>{st.id}</span>
                    <CopyButton value={st.id} label="ID" variant="compact" onToast={onToast} />
                  </div>
                  {st.accessCode && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-semibold text-emerald-600 dark:text-[#22E6B8]">
                      <span>Code: {st.accessCode}</span>
                      <CopyButton value={st.accessCode} label="Code" variant="compact" onToast={onToast} />
                    </div>
                  )}
                </td>
                <td className="py-3 px-4">
                  <div className="font-semibold text-[#11141B] dark:text-white">{st.name}</div>
                  <div className="text-[11px] text-slate-500">{st.program}</div>
                </td>
                <td className="py-3 px-4">
                  {st.certIssued ? (
                    <span className="text-emerald-500 font-semibold">
                      Issued ({st.certNumber})
                    </span>
                  ) : (
                    <span className="text-slate-400">Not Issued</span>
                  )}
                </td>
                <td className="py-3 px-4 font-mono-num">{st.printsUsed} / 3</td>
                <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => void issueCertificate(st)}
                    className="vrs-btn-primary h-8 px-3 text-xs"
                  >
                    <Award className="w-3.5 h-3.5" />
                    {st.certIssued ? 'Re-Issue' : 'Issue Cert'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void resetAccessCode(st)}
                    className="vrs-btn-secondary h-8 px-3 text-xs"
                  >
                    <KeyRound className="w-3.5 h-3.5" /> Reset Code
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
