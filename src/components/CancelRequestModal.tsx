import { AlertTriangle, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { CommissionRecord, PayerReceiptRecord } from '../types';
import { formatDisplayDateTime, formatRM } from '../utils/formatters';

export type CancelRequestTarget =
  | { kind: 'commission'; record: CommissionRecord }
  | { kind: 'payer'; record: PayerReceiptRecord };

interface CancelRequestModalProps {
  target: CancelRequestTarget | null;
  onClose: () => void;
  onSubmit: (reason: string) => Promise<void>;
}

const QUICK_REASONS = [
  'Kesilapan jumlah bayaran',
  'Tersalah isi maklumat',
  'Rekod berganda',
  'Transaksi dibatalkan pembayar',
];

export function CancelRequestModal({
  target,
  onClose,
  onSubmit,
}: CancelRequestModalProps) {
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (target) {
      setReason('');
      setIsSubmitting(false);
    }
  }, [target]);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = reason.trim();
    if (!cleaned) return;
    setIsSubmitting(true);
    try {
      await onSubmit(cleaned);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-request-modal-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-700">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3
                id="cancel-request-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                Mohon Batal / Padam Rekod
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Rekod akan kekal dipaparkan dalam senarai dengan{' '}
                <span className="font-semibold text-red-700">teks berwarna merah</span>{' '}
                dan hanya akan dipadam kekal setelah disahkan oleh Pentadbir.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Tutup tetingkap"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Record Summary */}
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50/60 px-3.5 py-3 text-xs text-red-900 space-y-1">
          {target.kind === 'commission' ? (
            <>
              <div className="flex justify-between gap-2">
                <span className="text-red-700/80">Pegawai / Amil:</span>
                <span className="font-semibold text-right">
                  {target.record.picName || '-'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-red-700/80">Kategori &amp; Lokasi:</span>
                <span className="text-right">
                  {target.record.category || '-'} · {target.record.location || '-'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-red-700/80">Tarikh:</span>
                <span className="tabular-nums text-right">
                  {formatDisplayDateTime(target.record.timestamp)}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-t border-red-200/80 pt-1.5 font-mono font-semibold">
                <span>Kutipan / Komisyen:</span>
                <span className="tabular-nums">
                  {formatRM(target.record.amount)} /{' '}
                  {formatRM(target.record.totalCommission)}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="flex justify-between gap-2">
                <span className="text-red-700/80">No. Resit:</span>
                <span className="font-mono font-semibold">
                  {target.record.receiptNo}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-red-700/80">Nama Pembayar:</span>
                <span className="font-semibold text-right">
                  {target.record.nama || '-'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-red-700/80">Jenis Zakat:</span>
                <span className="text-right">
                  {target.record.jenisZakat || '-'}
                </span>
              </div>
              <div className="flex justify-between gap-2 border-t border-red-200/80 pt-1.5 font-mono font-semibold">
                <span>Jumlah Bayaran:</span>
                <span className="tabular-nums">
                  {formatRM(target.record.jumlahBayaran)}
                </span>
              </div>
            </>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="cancel-request-reason"
              className="block text-xs font-semibold text-slate-700"
            >
              Sebab Permohonan Batal / Padam
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                    reason === preset
                      ? 'border-red-300 bg-red-50 text-red-700'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <textarea
              id="cancel-request-reason"
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Nyatakan sebab pembatalan (cth: tersalah masukkan jumlah kutipan RM 500 sepatutnya RM 50)..."
              className="mt-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-red-600 focus:outline-none focus:ring-2 focus:ring-red-600/15"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              Kembali
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !reason.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-50 whitespace-nowrap"
            >
              {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isSubmitting ? 'Menghantar...' : 'Hantar Permohonan Batal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
