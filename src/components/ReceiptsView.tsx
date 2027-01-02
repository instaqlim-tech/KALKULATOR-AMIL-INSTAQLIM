import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Printer,
  RefreshCw,
  Search,
  Trash2,
  Undo2,
  UserPlus,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AMIL_RECENT_LIMIT,
  ORG_NAME,
  RECEIPT_HEADER_ORG,
  RECEIPT_PHONE,
  RECEIPT_STATUSES,
  RECEIPT_SUBTITLE,
} from '../constants';
import type { PayerReceiptRecord, ReceiptStatus, UserRole } from '../types';
import {
  formatDisplayDateTime,
  formatRM,
  formatWhatsAppReceiptSummary,
  numberToMalayWords,
} from '../utils/formatters';
import {
  exportA4ReceiptPDF,
  exportThermalReceiptPDF,
} from '../utils/pdfGenerator';
import { PaginationBar } from './PaginationBar';

interface ReceiptsViewProps {
  role: UserRole;
  payers: PayerReceiptRecord[];
  isLoading: boolean;
  onRefresh: () => void;
  onOpenNewPayerModal: () => void;
  onRequestUpdateReceiptStatus?: (
    receipt: PayerReceiptRecord,
    newStatus: ReceiptStatus,
    note: string
  ) => void;
  onRequestCancelPayer?: (receipt: PayerReceiptRecord) => void;
  onApproveDeletePayer?: (receipt: PayerReceiptRecord) => void;
  onRejectDeletePayer?: (receipt: PayerReceiptRecord) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function ReceiptsView({
  role,
  payers,
  isLoading,
  onRefresh,
  onOpenNewPayerModal,
  onRequestUpdateReceiptStatus,
  onRequestCancelPayer,
  onApproveDeletePayer,
  onRejectDeletePayer,
  onNotify,
}: ReceiptsViewProps) {
  const isAdmin = role === 'admin';
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ReceiptStatus>('ALL');
  const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null);
  const [statusDraft, setStatusDraft] = useState<ReceiptStatus>('Disahkan');
  const [noteDraft, setNoteDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const scopedPayers = useMemo(() => {
    const sorted = [...payers].sort((a, b) => b.rowIndex - a.rowIndex);
    return isAdmin ? sorted : sorted.slice(0, AMIL_RECENT_LIMIT);
  }, [payers, isAdmin]);

  const filteredReceipts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedPayers.filter((r) => {
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (q) {
        const hay =
          `${r.receiptNo} ${r.nama} ${r.noKp} ${r.noHp} ${r.jenisZakat} ${r.pegawai}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedPayers, searchQuery, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredReceipts.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedReceipts = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredReceipts.slice(start, start + pageSize);
  }, [filteredReceipts, safePage, pageSize]);

  const selectedReceipt = useMemo(() => {
    if (filteredReceipts.length === 0) return null;
    if (selectedRowIndex !== null) {
      const found = filteredReceipts.find(
        (r) => r.rowIndex === selectedRowIndex
      );
      if (found) return found;
    }
    return paginatedReceipts[0] || filteredReceipts[0];
  }, [filteredReceipts, paginatedReceipts, selectedRowIndex]);

  useEffect(() => {
    if (selectedReceipt) {
      setStatusDraft(selectedReceipt.status);
      setNoteDraft(selectedReceipt.catatanPengesahan || '');
    }
  }, [
    selectedReceipt?.rowIndex,
    selectedReceipt?.status,
    selectedReceipt?.catatanPengesahan,
  ]);

  const handleCopySummary = async (receipt: PayerReceiptRecord) => {
    const text = formatWhatsAppReceiptSummary(receipt);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(receipt.receiptNo);
      onNotify(
        'success',
        'Rujukan resit disalin',
        'Ringkasan resit sedia ditampal ke WhatsApp atau SMS pembayar.'
      );
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      onNotify('error', 'Gagal menyalin teks ke papan keratan');
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Action & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {(['ALL', ...RECEIPT_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'ALL' ? `Semua (${scopedPayers.length})` : st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
            Segerak
          </button>
          <button
            type="button"
            onClick={onOpenNewPayerModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap shrink-0"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Resit Pembayar Baharu
          </button>
        </div>
      </div>

      {/* Master-Detail Grid */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Searchable Receipt Directory */}
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="border-b border-slate-200 p-4 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari No. Resit, Nama Pembayar, No. KP atau No. Telefon..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
              />
            </div>
            {!isAdmin && (
              <p className="text-[11px] text-slate-500">
                Paparan Amil · Memaparkan sehingga {AMIL_RECENT_LIMIT} resit
                pembayar terkini
              </p>
            )}
          </div>

          {isLoading && payers.length === 0 ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-14 animate-pulse rounded-lg bg-slate-100"
                />
              ))}
            </div>
          ) : filteredReceipts.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-sm font-medium text-slate-700">
                Tiada resit digital ditemui.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Rekodkan maklumat pembayar baharu untuk menjana dan menyimpan
                resit digital rujukan.
              </p>
              <button
                type="button"
                onClick={onOpenNewPayerModal}
                className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Jana Resit Digital Pertama
              </button>
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-100">
                {paginatedReceipts.map((r) => {
                  const isSelected = selectedReceipt?.rowIndex === r.rowIndex;
                  const isPendingDelete = r.status === 'Mohon Batal';
                  return (
                    <button
                      key={`${r.rowIndex}-${r.receiptNo}`}
                      type="button"
                      onClick={() => setSelectedRowIndex(r.rowIndex)}
                      className={`flex w-full items-start justify-between gap-4 px-5 py-4 text-left transition-colors ${
                        isPendingDelete
                          ? isSelected
                            ? 'bg-red-100/70'
                            : 'bg-red-50/70 hover:bg-red-50'
                          : isSelected
                          ? 'bg-emerald-50/60'
                          : 'bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className={`flex items-center gap-2 text-xs ${
                            isPendingDelete
                              ? 'text-red-600'
                              : 'text-slate-500'
                          }`}
                        >
                          <span
                            className={`font-mono font-semibold ${
                              isPendingDelete
                                ? 'text-red-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {r.receiptNo}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              r.status === 'Disahkan'
                                ? 'font-medium text-emerald-700'
                                : r.status === 'Mohon Batal'
                                ? 'font-semibold text-red-700'
                                : r.status === 'Dibatalkan'
                                ? 'font-medium text-red-600'
                                : 'font-medium text-amber-700'
                            }
                          >
                            {r.status === 'Mohon Batal'
                              ? 'Mohon Batal (Menunggu Admin)'
                              : r.status}
                          </span>
                        </div>
                        <p
                          className={`mt-1 truncate text-sm font-semibold ${
                            isPendingDelete
                              ? 'text-red-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {r.nama || 'Pembayar Tanpa Nama'}
                        </p>
                        <p
                          className={`mt-0.5 text-xs ${
                            isPendingDelete
                              ? 'text-red-600/90'
                              : 'text-slate-500'
                          }`}
                        >
                          {r.jenisZakat}
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono">
                            {r.noKp || 'Tiada KP'}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{formatDisplayDateTime(r.timestamp)}</span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p
                          className={`font-mono text-sm font-semibold tabular-nums ${
                            isPendingDelete
                              ? 'text-red-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatRM(r.jumlahBayaran)}
                        </p>
                        <p
                          className={`mt-0.5 text-[11px] ${
                            isPendingDelete
                              ? 'text-red-600/90'
                              : 'text-slate-500'
                          }`}
                        >
                          {r.pegawai}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
              <PaginationBar
                currentPage={safePage}
                totalItems={filteredReceipts.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
                pageSizeOptions={[8, 15, 30]}
              />
            </>
          )}
        </div>

        {/* Right: Official Digital Receipt Preview & Status Control */}
        <div className="lg:col-span-5">
          {selectedReceipt ? (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
              {/* Institutional Receipt Banner */}
              <div className="bg-emerald-800 px-6 py-5 text-white">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-emerald-200">{ORG_NAME}</p>
                    <h3 className="mt-0.5 text-lg font-bold tracking-tight">
                      {RECEIPT_HEADER_ORG}
                    </h3>
                    <p className="text-xs text-emerald-100">
                      {RECEIPT_SUBTITLE} · Tel: {RECEIPT_PHONE}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-emerald-200">No. Resit</p>
                    <p className="font-mono text-xs font-semibold">
                      {selectedReceipt.receiptNo}
                    </p>
                  </div>
                </div>
              </div>

              {/* Receipt Body */}
              <div className="p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4 text-xs">
                  <div>
                    <p className="text-slate-500">Tarikh &amp; Masa</p>
                    <p className="mt-0.5 font-medium text-slate-900 tabular-nums">
                      {formatDisplayDateTime(selectedReceipt.timestamp)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-slate-500">Status Semasa</p>
                    <p
                      className={`mt-0.5 font-semibold ${
                        selectedReceipt.status === 'Disahkan'
                          ? 'text-emerald-700'
                          : selectedReceipt.status === 'Mohon Batal'
                          ? 'text-red-700'
                          : selectedReceipt.status === 'Dibatalkan'
                          ? 'text-red-600'
                          : 'text-amber-700'
                      }`}
                    >
                      {selectedReceipt.status === 'Mohon Batal'
                        ? 'Mohon Batal (Menunggu Admin)'
                        : selectedReceipt.status}
                    </p>
                  </div>
                </div>

                {/* Payer Info */}
                <dl className="space-y-2 text-xs">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Nama Pembayar</dt>
                    <dd className="text-right font-semibold text-slate-900">
                      {selectedReceipt.nama}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">No. Kad Pengenalan</dt>
                    <dd className="font-mono text-slate-800">
                      {selectedReceipt.noKp || '-'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">No. Telefon</dt>
                    <dd className="font-mono text-slate-800">
                      {selectedReceipt.noHp || '-'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Emel</dt>
                    <dd className="text-right text-slate-800">
                      {selectedReceipt.email || '-'}
                    </dd>
                  </div>
                  {selectedReceipt.alamat && (
                    <div className="flex justify-between gap-4">
                      <dt className="shrink-0 text-slate-500">Alamat</dt>
                      <dd className="text-right text-slate-800">
                        {selectedReceipt.alamat}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Jenis Zakat</dt>
                    <dd className="font-semibold text-slate-900">
                      {selectedReceipt.jenisZakat}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Pegawai Bertugas</dt>
                    <dd className="text-slate-800">{selectedReceipt.pegawai}</dd>
                  </div>
                  {selectedReceipt.namaFail && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-slate-500">Bukti Bayaran</dt>
                      <dd className="truncate font-mono text-slate-700">
                        {selectedReceipt.namaFail}
                      </dd>
                    </div>
                  )}
                </dl>

                {/* Amount Total Panel */}
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs font-semibold text-emerald-900">
                      Jumlah Diterima
                    </span>
                    <span className="font-mono text-xl font-bold text-emerald-800 tabular-nums">
                      {formatRM(selectedReceipt.jumlahBayaran)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] italic text-emerald-900/80">
                    {numberToMalayWords(selectedReceipt.jumlahBayaran)}
                  </p>
                </div>

                {/* Export & Share Controls */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => exportA4ReceiptPDF(selectedReceipt)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Muat Turun A4 PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => exportThermalReceiptPDF(selectedReceipt)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Resit Terma 80mm
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopySummary(selectedReceipt)}
                    className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                  >
                    {copiedId === selectedReceipt.receiptNo ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                        Disalin untuk WhatsApp Pembayar
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Salin Ringkasan Rujukan WhatsApp
                      </>
                    )}
                  </button>
                </div>

                {/* Pending Cancellation Alert Banner */}
                {selectedReceipt.status === 'Mohon Batal' && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-800 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                      <div>
                        <p className="font-semibold text-red-900">
                          Permohonan Batal / Padam Rekod Sedang Menunggu Pengesahan
                        </p>
                        {selectedReceipt.catatanPengesahan && (
                          <p className="mt-0.5 text-red-700">
                            {selectedReceipt.catatanPengesahan}
                          </p>
                        )}
                      </div>
                    </div>
                    {isAdmin && onApproveDeletePayer && onRejectDeletePayer && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => onApproveDeletePayer(selectedReceipt)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Sahkan &amp; Padam Kekal
                        </button>
                        <button
                          type="button"
                          onClick={() => onRejectDeletePayer(selectedReceipt)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          Tolak &amp; Kekalkan Rekod
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Status Verification Sync Box (Admin Only) */}
                {isAdmin && onRequestUpdateReceiptStatus ? (
                  <div className="space-y-3 border-t border-slate-200 pt-4">
                    <p className="text-xs font-semibold text-slate-900">
                      Pengesahan &amp; Kemaskini Status Resit
                    </p>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <select
                        value={statusDraft}
                        onChange={(e) =>
                          setStatusDraft(e.target.value as ReceiptStatus)
                        }
                        aria-label="Pilih status pengesahan resit"
                        className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-emerald-700 focus:outline-none"
                      >
                        {RECEIPT_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          onRequestUpdateReceiptStatus(
                            selectedReceipt,
                            statusDraft,
                            noteDraft
                          )
                        }
                        className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Kemaskini di Server
                      </button>
                    </div>
                    <input
                      type="text"
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="Catatan pengesahan (cth: No. Resit Rasmi LZS / semakan bank)"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="space-y-3 border-t border-slate-200 pt-4 text-xs text-slate-500">
                    {selectedReceipt.catatanPengesahan &&
                      selectedReceipt.status !== 'Mohon Batal' && (
                        <p className="text-slate-700">
                          <span className="font-semibold">
                            Catatan Pentadbir:
                          </span>{' '}
                          {selectedReceipt.catatanPengesahan}
                        </p>
                      )}
                    {selectedReceipt.status !== 'Mohon Batal' &&
                      selectedReceipt.status !== 'Dibatalkan' &&
                      onRequestCancelPayer && (
                        <button
                          type="button"
                          onClick={() => onRequestCancelPayer(selectedReceipt)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Mohon Batal / Padam Rekod Ini
                        </button>
                      )}
                    <p>
                      Pengesahan status rasmi atau pemadaman kekal rekod hanya
                      dilaksanakan oleh Pentadbir sistem.
                    </p>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center text-xs text-slate-500">
              Pilih mana-mana resit di sebelah kiri untuk melihat pratonton
              digital dan muat turun PDF.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
