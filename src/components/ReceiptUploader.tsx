import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clipboard, FileText, Trash2, UploadCloud } from 'lucide-react';
import { processReceiptFile } from '../utils/image';

interface ReceiptUploaderProps {
  receipt: string;
  thumb?: string;
  onChange: (dataUrl: string, thumbUrl: string) => void;
  onError: (msg: string) => void;
  label?: string;
  listenPaste?: boolean;
}

export const ReceiptUploader: React.FC<ReceiptUploaderProps> = ({
  receipt,
  thumb,
  onChange,
  onError,
  label = 'Payment Receipt (Screenshot or PDF <= 350 KB)',
  listenPaste = true,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const handleFile = async (file: File | Blob) => {
    setBusy(true);
    try {
      const processed = await processReceiptFile(file);
      onChange(processed.dataUrl, processed.thumbUrl);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to process receipt file.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileRef = useRef(handleFile);
  handleFileRef.current = handleFile;

  useEffect(() => {
    if (!listenPaste) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            void handleFileRef.current(blob);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [listenPaste]);

  const isPdf = receipt.startsWith('data:application/pdf');

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
          {label}
        </label>
        {listenPaste && (
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
            <Clipboard className="w-3 h-3" /> Ctrl+V / Cmd+V supported
          </span>
        )}
      </div>

      {!receipt ? (
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) void handleFile(f);
          }}
          className="rounded-lg border border-dashed border-black/20 dark:border-white/20 bg-[#E9ECF1] dark:bg-[#0D1117] px-4 py-5 text-center hover:border-[#D4AF37] transition cursor-pointer"
        >
          <UploadCloud className="w-6 h-6 mx-auto mb-2 text-[#D4AF37]" />
          <p className="text-sm font-medium text-[#11141B] dark:text-[#EBF0F6]">
            {busy ? 'Compressing receipt...' : 'Drop receipt here, paste screenshot, or click to upload'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            PNG, JPG, WEBP automatically compressed · PDF max 350 KB
          </p>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3.5 py-2.5">
          <div className="flex items-center gap-3 min-w-0">
            {isPdf ? (
              <div className="w-11 h-11 rounded bg-emerald-500/15 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-emerald-500" />
              </div>
            ) : (
              <img
                src={thumb || receipt}
                alt="Uploaded receipt preview"
                className="w-11 h-11 rounded object-cover border border-black/10 dark:border-white/10 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Receipt Attached</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {isPdf ? 'PDF document ready for desk review' : 'Compressed screenshot ready'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="text-xs font-medium px-2.5 py-1.5 rounded border border-black/15 dark:border-white/15 hover:border-[#D4AF37] transition"
            >
              Replace
            </button>
            <button
              type="button"
              onClick={() => onChange('', '')}
              aria-label="Remove receipt"
              className="p-1.5 rounded text-rose-500 hover:bg-rose-500/10 transition"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
};
