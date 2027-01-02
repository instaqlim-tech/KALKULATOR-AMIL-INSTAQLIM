import {
  AlertTriangle,
  Ban,
  Check,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AMIL_RECENT_LIMIT,
  DEFAULT_COMMISSION_TAB,
  OFFICERS,
  PAYMENT_LOCATIONS,
  RECEIPT_STATUSES,
  ZAKAT_TYPES,
} from '../constants';
import type {
  CommissionRecord,
  PayerReceiptRecord,
  ReceiptStatus,
  SpreadsheetConfig,
  UserRole,
} from '../types';
import {
  formatDisplayDateTime,
  formatRM,
  isTimestampInDateRange,
} from '../utils/formatters';
import {
  exportCommissionLedgerPDF,
  exportPayersLedgerPDF,
} from '../utils/pdfGenerator';
import { PaginationBar } from './PaginationBar';

interface AdminDashboardViewProps {
  role: UserRole;
  config: SpreadsheetConfig | null;
  commissions: CommissionRecord[];
  payers: PayerReceiptRecord[];
  isLoading: boolean;
  onRefresh: () => void;
  onRequestUpdateCommission?: (updated: CommissionRecord) => void;
  onRequestDeleteCommission?: (record: CommissionRecord) => void;
  onRejectDeleteCommission?: (record: CommissionRecord) => void;
  onRequestCancelCommission?: (record: CommissionRecord) => void;
  onRequestUpdatePayer?: (updated: PayerReceiptRecord) => void;
  onRequestDeletePayer?: (record: PayerReceiptRecord) => void;
  onRejectDeletePayer?: (record: PayerReceiptRecord) => void;
  onRequestCancelPayer?: (record: PayerReceiptRecord) => void;
  onOpenNewPayerModal: () => void;
}

export function AdminDashboardView({
  role,
  config,
  commissions,
  payers,
  isLoading,
  onRefresh,
  onRequestUpdateCommission,
  onRequestDeleteCommission,
  onRejectDeleteCommission,
  onRequestCancelCommission,
  onRequestUpdatePayer,
  onRequestDeletePayer,
  onRejectDeletePayer,
  onRequestCancelPayer,
  onOpenNewPayerModal,
}: AdminDashboardViewProps) {
  const isAdmin = role === 'admin';

  const [activeTab, setActiveTab] = useState<'commission' | 'payer'>('commission');
  const [searchQuery, setSearchQuery] = useState('');
  const [officerFilter, setOfficerFilter] = useState('ALL');
  const [secondaryFilter, setSecondaryFilter] = useState('ALL');
  const [categoryOrZakatFilter, setCategoryOrZakatFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [pendingDeleteOnly, setPendingDeleteOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [editingCommission, setEditingCommission] =
    useState<CommissionRecord | null>(null);
  const [editingPayer, setEditingPayer] = useState<PayerReceiptRecord | null>(
    null
  );

  // Enforce 20-record ceiling for Amil role; Admin accesses full Google Sheets dataset
  const scopedCommissions = useMemo(() => {
    const sorted = [...commissions].sort((a, b) => b.rowIndex - a.rowIndex);
    return isAdmin ? sorted : sorted.slice(0, AMIL_RECENT_LIMIT);
  }, [commissions, isAdmin]);

  const scopedPayers = useMemo(() => {
    const sorted = [...payers].sort((a, b) => b.rowIndex - a.rowIndex);
    return isAdmin ? sorted : sorted.slice(0, AMIL_RECENT_LIMIT);
  }, [payers, isAdmin]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>();
    scopedCommissions.forEach((r) => {
      if (r.category.trim()) set.add(r.category.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedCommissions]);

  const pendingCommCount = useMemo(
    () =>
      scopedCommissions.filter((r) => r.deleteRequestStatus === 'Mohon Batal')
        .length,
    [scopedCommissions]
  );

  const pendingPayerCount = useMemo(
    () => scopedPayers.filter((r) => r.status === 'Mohon Batal').length,
    [scopedPayers]
  );

  const totalPendingDeleteCount = pendingCommCount + pendingPayerCount;

  const filteredCommissions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedCommissions.filter((r) => {
      if (pendingDeleteOnly && r.deleteRequestStatus !== 'Mohon Batal')
        return false;
      if (officerFilter !== 'ALL' && r.picName !== officerFilter) return false;
      if (secondaryFilter !== 'ALL' && r.location !== secondaryFilter)
        return false;
      if (
        categoryOrZakatFilter !== 'ALL' &&
        r.category !== categoryOrZakatFilter
      )
        return false;
      if (!isTimestampInDateRange(r.timestamp, dateFrom, dateTo)) return false;
      if (q) {
        const hay =
          `${r.picName} ${r.category} ${r.location} ${r.notes} ${r.deleteRequestReason || ''} ${r.timestamp}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    scopedCommissions,
    pendingDeleteOnly,
    searchQuery,
    officerFilter,
    secondaryFilter,
    categoryOrZakatFilter,
    dateFrom,
    dateTo,
  ]);

  const filteredPayers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedPayers.filter((r) => {
      if (pendingDeleteOnly && r.status !== 'Mohon Batal') return false;
      if (officerFilter !== 'ALL' && r.pegawai !== officerFilter) return false;
      if (secondaryFilter !== 'ALL' && r.status !== secondaryFilter)
        return false;
      if (
        categoryOrZakatFilter !== 'ALL' &&
        r.jenisZakat !== categoryOrZakatFilter
      )
        return false;
      if (!isTimestampInDateRange(r.timestamp, dateFrom, dateTo)) return false;
      if (q) {
        const hay =
          `${r.receiptNo} ${r.nama} ${r.noKp} ${r.noHp} ${r.jenisZakat} ${r.pegawai} ${r.alamat} ${r.catatanPengesahan}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    scopedPayers,
    pendingDeleteOnly,
    searchQuery,
    officerFilter,
    secondaryFilter,
    categoryOrZakatFilter,
    dateFrom,
    dateTo,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    activeTab,
    pendingDeleteOnly,
    searchQuery,
    officerFilter,
    secondaryFilter,
    categoryOrZakatFilter,
    dateFrom,
    dateTo,
    pageSize,
  ]);

  const activeTotalCount =
    activeTab === 'commission'
      ? filteredCommissions.length
      : filteredPayers.length;
  const totalPages = Math.max(1, Math.ceil(activeTotalCount / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedCommissions = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredCommissions.slice(start, start + pageSize);
  }, [filteredCommissions, safePage, pageSize]);

  const paginatedPayers = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredPayers.slice(start, start + pageSize);
  }, [filteredPayers, safePage, pageSize]);

  const hasActiveFilters =
    pendingDeleteOnly ||
    searchQuery.trim() !== '' ||
    officerFilter !== 'ALL' ||
    secondaryFilter !== 'ALL' ||
    categoryOrZakatFilter !== 'ALL' ||
    dateFrom !== '' ||
    dateTo !== '';

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (!isAdmin) parts.push(`Skop Amil (Had ${AMIL_RECENT_LIMIT} Rekod Terkini)`);
    if (officerFilter !== 'ALL') parts.push(`Pegawai: ${officerFilter}`);
    if (secondaryFilter !== 'ALL') {
      parts.push(
        activeTab === 'commission'
          ? `Lokasi: ${secondaryFilter}`
          : `Status: ${secondaryFilter}`
      );
    }
    if (categoryOrZakatFilter !== 'ALL') {
      parts.push(
        activeTab === 'commission'
          ? `Kategori: ${categoryOrZakatFilter}`
          : `Jenis Zakat: ${categoryOrZakatFilter}`
      );
    }
    if (dateFrom || dateTo) {
      parts.push(`Tarikh: ${dateFrom || 'Awal'} hingga ${dateTo || 'Terkini'}`);
    }
    if (searchQuery.trim()) parts.push(`Carian: "${searchQuery.trim()}"`);
    return parts.length > 0 ? parts.join(' | ') : 'Semua Rekod Server';
  }, [
    isAdmin,
    activeTab,
    officerFilter,
    secondaryFilter,
    categoryOrZakatFilter,
    dateFrom,
    dateTo,
    searchQuery,
  ]);

  const resetAllFilters = () => {
    setPendingDeleteOnly(false);
    setSearchQuery('');
    setOfficerFilter('ALL');
    setSecondaryFilter('ALL');
    setCategoryOrZakatFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  const exportCsv = () => {
    let rows: string[][] = [];
    let filename = '';
    if (activeTab === 'commission') {
      rows = [
        [
          'Baris',
          'Tarikh',
          'Pegawai',
          'Kategori',
          'Lokasi',
          'Kutipan (RM)',
          'Komisyen Asas (RM)',
          'Bil Resit',
          'Upah Resit (RM)',
          'Jumlah Komisyen (RM)',
          'Catatan',
        ],
        ...filteredCommissions.map((r) => [
          String(r.rowIndex),
          r.timestamp,
          r.picName,
          r.category,
          r.location,
          r.amount.toFixed(2),
          r.baseCommission.toFixed(2),
          String(r.receiptCount),
          r.receiptFee.toFixed(2),
          r.totalCommission.toFixed(2),
          r.notes,
        ]),
      ];
      filename = `Rekod_Komisyen_Amil_${new Date().toISOString().slice(0, 10)}.csv`;
    } else {
      rows = [
        [
          'Baris',
          'No Resit',
          'Tarikh',
          'Nama Penuh',
          'No KP',
          'No HP',
          'Alamat',
          'Emel',
          'Jenis Zakat',
          'Pegawai',
          'Jumlah Bayaran (RM)',
          'Status',
          'Catatan Pengesahan',
        ],
        ...filteredPayers.map((r) => [
          String(r.rowIndex),
          r.receiptNo,
          r.timestamp,
          r.nama,
          r.noKp,
          r.noHp,
          r.alamat,
          r.email,
          r.jenisZakat,
          r.pegawai,
          r.jumlahBayaran.toFixed(2),
          r.status,
          r.catatanPengesahan,
        ]),
      ];
      filename = `Data_Pembayar_Zakat_${new Date().toISOString().slice(0, 10)}.csv`;
    }

    const csvContent = rows
      .map((row) =>
        row
          .map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveCommissionEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCommission || !onRequestUpdateCommission) return;
    const ratePerReceipt = editingCommission.isAdditionalData ? 1.5 : 0.5;
    const receiptFee = Number(
      (Math.max(0, editingCommission.receiptCount) * ratePerReceipt).toFixed(2)
    );
    const totalCommission = Number(
      (editingCommission.baseCommission + receiptFee).toFixed(2)
    );
    const updated: CommissionRecord = {
      ...editingCommission,
      receiptFee,
      totalCommission,
    };
    setEditingCommission(null);
    onRequestUpdateCommission(updated);
  };

  const handleSavePayerEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPayer || !onRequestUpdatePayer) return;
    const updated = { ...editingPayer };
    setEditingPayer(null);
    onRequestUpdatePayer(updated);
  };

  const sheetUrl = config
    ? `https://docs.google.com/spreadsheets/d/${config.spreadsheetId}/edit`
    : '';

  const commissionTotals = useMemo(
    () =>
      filteredCommissions.reduce(
        (acc, r) => ({
          kutipan: acc.kutipan + r.amount,
          komisyen: acc.komisyen + r.totalCommission,
        }),
        { kutipan: 0, komisyen: 0 }
      ),
    [filteredCommissions]
  );

  const payerTotalAmount = useMemo(
    () => filteredPayers.reduce((acc, r) => acc + r.jumlahBayaran, 0),
    [filteredPayers]
  );

  const activeCount =
    activeTab === 'commission'
      ? filteredCommissions.length
      : filteredPayers.length;

  return (
    <div className="space-y-5">
      {/* Pending Cancellation / Deletion Request Banner (Admin) */}
      {isAdmin && totalPendingDeleteCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 text-red-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div className="text-xs leading-relaxed">
              <p className="font-semibold text-red-900">
                {totalPendingDeleteCount} Permohonan Batal / Padam Rekod Menunggu Pengesahan
              </p>
              <p className="text-red-700">
                {pendingCommCount > 0 && `${pendingCommCount} rekod komisyen`}
                {pendingCommCount > 0 && pendingPayerCount > 0 && ' · '}
                {pendingPayerCount > 0 && `${pendingPayerCount} rekod pembayar`}
                {' — '}Rekod ditandakan merah dan hanya akan dipadam kekal selepas anda mengesahkannya.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!pendingDeleteOnly) {
                if (activeTab === 'commission' && pendingCommCount === 0 && pendingPayerCount > 0) {
                  setActiveTab('payer');
                } else if (activeTab === 'payer' && pendingPayerCount === 0 && pendingCommCount > 0) {
                  setActiveTab('commission');
                }
                setPendingDeleteOnly(true);
              } else {
                setPendingDeleteOnly(false);
              }
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              pendingDeleteOnly
                ? 'border border-red-300 bg-white text-red-700 hover:bg-red-100'
                : 'bg-red-600 text-white hover:bg-red-700'
            }`}
          >
            {pendingDeleteOnly ? 'Papar Semua Rekod' : 'Tapis Permohonan Batal'}
          </button>
        </div>
      )}

      {/* Header Bar & Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => {
              setActiveTab('commission');
              setSecondaryFilter('ALL');
              setCategoryOrZakatFilter('ALL');
            }}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'commission'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Komisyen Amil ({scopedCommissions.length})
            {pendingCommCount > 0 && (
              <span className="ml-1.5 font-mono text-red-600">
                · {pendingCommCount} batal
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('payer');
              setSecondaryFilter('ALL');
              setCategoryOrZakatFilter('ALL');
            }}
            className={`rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'payer'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Data Pembayar ({scopedPayers.length})
            {pendingPayerCount > 0 && (
              <span className="ml-1.5 font-mono text-red-600">
                · {pendingPayerCount} batal
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && sheetUrl && (
            <a
              href={sheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Buka Server
              <ExternalLink className="h-3 w-3 text-slate-400" />
            </a>
          )}

          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
            />
            Segerak
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={exportCsv}
              disabled={activeCount === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              if (activeTab === 'commission') {
                exportCommissionLedgerPDF(filteredCommissions, filterSummaryText);
              } else {
                exportPayersLedgerPDF(filteredPayers, filterSummaryText);
              }
            }}
            disabled={activeCount === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            {hasActiveFilters
              ? `Eksport PDF Ditapis (${activeCount})`
              : 'Eksport PDF'}
          </button>
        </div>
      </div>

      {/* Filters & Summary Strip */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                activeTab === 'commission'
                  ? 'Cari pegawai, kategori, lokasi atau catatan...'
                  : 'Cari no. resit, nama pembayar, No. KP atau telefon...'
              }
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <select
              value={officerFilter}
              onChange={(e) => setOfficerFilter(e.target.value)}
              aria-label="Tapis mengikut Pegawai"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              <option value="ALL">Semua Pegawai / Amil</option>
              {OFFICERS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            {activeTab === 'commission' ? (
              <select
                value={secondaryFilter}
                onChange={(e) => setSecondaryFilter(e.target.value)}
                aria-label="Tapis mengikut Lokasi"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="ALL">Semua Lokasi</option>
                {PAYMENT_LOCATIONS.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={secondaryFilter}
                onChange={(e) => setSecondaryFilter(e.target.value)}
                aria-label="Tapis mengikut Status Resit"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="ALL">Semua Status</option>
                {RECEIPT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="md:col-span-3">
            {activeTab === 'commission' ? (
              <select
                value={categoryOrZakatFilter}
                onChange={(e) => setCategoryOrZakatFilter(e.target.value)}
                aria-label="Tapis mengikut Kategori"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="ALL">Semua Kategori</option>
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={categoryOrZakatFilter}
                onChange={(e) => setCategoryOrZakatFilter(e.target.value)}
                aria-label="Tapis mengikut Jenis Zakat"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
              >
                <option value="ALL">Semua Jenis Zakat</option>
                {ZAKAT_TYPES.map((z) => (
                  <option key={z.value} value={z.value}>
                    {z.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Row 2: Date Range & Reset */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-slate-500">
              Tarikh Dari
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-slate-500">
              Tarikh Hingga
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-6 flex items-center justify-end gap-3">
            {hasActiveFilters && (
              <span className="truncate text-xs text-emerald-700 font-medium">
                Tapisan aktif · PDF akan mengeksport hasil tapisan ini
              </span>
            )}
            <button
              type="button"
              onClick={resetAllFilters}
              disabled={!hasActiveFilters}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Set Semula
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && config ? (
              <span>
                Tab aktif:{' '}
                <strong className="font-mono text-slate-900">
                  {activeTab === 'commission'
                    ? config.commissionTabName
                    : config.payerTabName}
                </strong>
              </span>
            ) : (
              <span>
                Paparan Amil (Had{' '}
                <strong className="font-mono text-slate-900">
                  {AMIL_RECENT_LIMIT}
                </strong>{' '}
                rekod terkini)
              </span>
            )}
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {activeTab === 'commission'
                ? `${filteredCommissions.length} daripada ${scopedCommissions.length} rekod dipaparkan`
                : `${filteredPayers.length} daripada ${scopedPayers.length} pembayar dipaparkan`}
            </span>
          </div>

          <div className="flex items-center gap-4 font-mono tabular-nums">
            {activeTab === 'commission' ? (
              <>
                <span>
                  Kutipan:{' '}
                  <strong className="text-slate-900">
                    {formatRM(commissionTotals.kutipan)}
                  </strong>
                </span>
                <span>
                  Komisyen:{' '}
                  <strong className="text-emerald-700">
                    {formatRM(commissionTotals.komisyen)}
                  </strong>
                </span>
              </>
            ) : (
              <span>
                Jumlah Sumbangan:{' '}
                <strong className="text-emerald-700">
                  {formatRM(payerTotalAmount)}
                </strong>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Main Data Grid */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {isLoading &&
        ((activeTab === 'commission' && commissions.length === 0) ||
          (activeTab === 'payer' && payers.length === 0)) ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-10 w-full animate-pulse rounded bg-slate-100"
              />
            ))}
          </div>
        ) : activeTab === 'commission' ? (
          filteredCommissions.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-700">
                Tiada rekod komisyen yang sepadan ditemui.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Tambah rekod baharu melalui Kalkulator Amil atau ubah tapisan
                carian anda.
              </p>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3">Baris</th>
                      <th className="px-4 py-3">Tarikh</th>
                      <th className="px-4 py-3">Pegawai / Amil</th>
                      <th className="px-4 py-3">Kategori</th>
                      <th className="px-4 py-3">Lokasi</th>
                      <th className="px-4 py-3 text-right">Kutipan</th>
                      <th className="px-4 py-3 text-right">Resit</th>
                      <th className="px-4 py-3 text-right">Komisyen</th>
                      {(isAdmin || onRequestCancelCommission) && (
                        <th className="px-4 py-3 text-right">Tindakan</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedCommissions.map((r) => {
                      const isPendingDelete =
                        r.deleteRequestStatus === 'Mohon Batal';
                      return (
                        <tr
                          key={`${r.rowIndex}-${r.timestamp}`}
                          className={`transition-colors ${
                            isPendingDelete
                              ? 'bg-red-50/70 hover:bg-red-50'
                              : 'hover:bg-slate-50/70'
                          }`}
                        >
                          <td
                            className={`px-4 py-3 font-mono text-xs tabular-nums ${
                              isPendingDelete
                                ? 'text-red-600'
                                : 'text-slate-400'
                            }`}
                          >
                            #{r.rowIndex}
                          </td>
                          <td
                            className={`px-4 py-3 text-xs whitespace-nowrap tabular-nums ${
                              isPendingDelete
                                ? 'text-red-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {formatDisplayDateTime(r.timestamp)}
                          </td>
                          <td className="px-4 py-3">
                            <div
                              className={`font-medium ${
                                isPendingDelete
                                  ? 'text-red-700'
                                  : 'text-slate-900'
                              }`}
                            >
                              {r.picName || '-'}
                            </div>
                            {r.notes && (
                              <div
                                className={`max-w-xs truncate text-xs ${
                                  isPendingDelete
                                    ? 'text-red-600/90'
                                    : 'text-slate-500'
                                }`}
                              >
                                {r.notes}
                              </div>
                            )}
                            {isPendingDelete && (
                              <div className="mt-1 max-w-xs text-[11px] font-semibold text-red-700">
                                Mohon Batal (Menunggu Admin)
                                {r.deleteRequestReason
                                  ? ` · Sebab: ${r.deleteRequestReason}`
                                  : ''}
                                {r.deleteRequestedBy
                                  ? ` · Oleh: ${r.deleteRequestedBy}`
                                  : ''}
                              </div>
                            )}
                          </td>
                          <td
                            className={`px-4 py-3 text-xs ${
                              isPendingDelete
                                ? 'text-red-700'
                                : 'text-slate-700'
                            }`}
                          >
                            {r.category || '-'}
                          </td>
                          <td
                            className={`px-4 py-3 text-xs whitespace-nowrap ${
                              isPendingDelete
                                ? 'text-red-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {r.location || '-'}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono text-xs font-medium tabular-nums whitespace-nowrap ${
                              isPendingDelete
                                ? 'text-red-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {formatRM(r.amount)}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                              isPendingDelete
                                ? 'text-red-700'
                                : 'text-slate-600'
                            }`}
                          >
                            {r.receiptCount > 0
                              ? `${r.receiptCount} (${formatRM(r.receiptFee)})`
                              : r.receiptFee > 0
                              ? formatRM(r.receiptFee)
                              : '-'}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                              isPendingDelete
                                ? 'text-red-700'
                                : 'text-emerald-700'
                            }`}
                          >
                            {formatRM(r.totalCommission)}
                          </td>
                          {(isAdmin || onRequestCancelCommission) && (
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              {isAdmin ? (
                                isPendingDelete ? (
                                  <div className="inline-flex items-center gap-1.5">
                                    {onRequestDeleteCommission && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onRequestDeleteCommission(r)
                                        }
                                        title="Sahkan dan padam kekal rekod ini"
                                        className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-red-700"
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                        Sahkan Padam
                                      </button>
                                    )}
                                    {onRejectDeleteCommission && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onRejectDeleteCommission(r)
                                        }
                                        title="Tolak permohonan batal dan kekalkan rekod"
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                                      >
                                        <Undo2 className="h-3.5 w-3.5" />
                                        Tolak
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1">
                                    {onRequestUpdateCommission && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingCommission({ ...r })
                                        }
                                        title="Kemaskini baris ini di server"
                                        className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                                      >
                                        <Pencil className="h-4 w-4" />
                                      </button>
                                    )}
                                    {onRequestDeleteCommission && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onRequestDeleteCommission(r)
                                        }
                                        title="Padam baris ini di server"
                                        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </button>
                                    )}
                                  </div>
                                )
                              ) : isPendingDelete ? (
                                <span className="text-[11px] font-semibold text-red-700">
                                  Menunggu Admin
                                </span>
                              ) : (
                                onRequestCancelCommission && (
                                  <button
                                    type="button"
                                    onClick={() => onRequestCancelCommission(r)}
                                    title="Mohon batal / padam rekod ini"
                                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-50"
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                    Mohon Batal
                                  </button>
                                )
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                currentPage={safePage}
                totalItems={filteredCommissions.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setCurrentPage(1);
                }}
              />
            </>
          )
        ) : filteredPayers.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-700">
              Tiada data pembayar ditemui dalam paparan ini.
            </p>
            <button
              type="button"
              onClick={onOpenNewPayerModal}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Tambah Data Pembayar Baharu
            </button>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">No. Resit</th>
                    <th className="px-4 py-3">Pembayar</th>
                    <th className="px-4 py-3">Jenis Zakat</th>
                    <th className="px-4 py-3">Pegawai</th>
                    <th className="px-4 py-3 text-right">Jumlah</th>
                    <th className="px-4 py-3">Status</th>
                    {(isAdmin || onRequestCancelPayer) && (
                      <th className="px-4 py-3 text-right">Tindakan</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedPayers.map((r) => {
                    const isPendingDelete = r.status === 'Mohon Batal';
                    return (
                      <tr
                        key={`${r.rowIndex}-${r.receiptNo}`}
                        className={`transition-colors ${
                          isPendingDelete
                            ? 'bg-red-50/70 hover:bg-red-50'
                            : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div
                            className={`font-mono text-xs font-semibold ${
                              isPendingDelete
                                ? 'text-red-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {r.receiptNo}
                          </div>
                          <div
                            className={`text-[11px] tabular-nums ${
                              isPendingDelete
                                ? 'text-red-600/90'
                                : 'text-slate-500'
                            }`}
                          >
                            Baris #{r.rowIndex} ·{' '}
                            {formatDisplayDateTime(r.timestamp)}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div
                            className={`font-medium ${
                              isPendingDelete
                                ? 'text-red-700'
                                : 'text-slate-900'
                            }`}
                          >
                            {r.nama || '-'}
                          </div>
                          <div
                            className={`text-xs font-mono ${
                              isPendingDelete
                                ? 'text-red-600/90'
                                : 'text-slate-500'
                            }`}
                          >
                            {r.noKp || '-'} · {r.noHp || '-'}
                          </div>
                          {isPendingDelete && r.catatanPengesahan && (
                            <div className="mt-1 max-w-xs text-[11px] font-semibold text-red-700">
                              {r.catatanPengesahan}
                            </div>
                          )}
                        </td>
                        <td
                          className={`px-4 py-3 text-xs whitespace-nowrap ${
                            isPendingDelete
                              ? 'text-red-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {r.jenisZakat || '-'}
                        </td>
                        <td
                          className={`px-4 py-3 text-xs whitespace-nowrap ${
                            isPendingDelete
                              ? 'text-red-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {r.pegawai || '-'}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                            isPendingDelete
                              ? 'text-red-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatRM(r.jumlahBayaran)}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium whitespace-nowrap">
                          <span
                            className={
                              r.status === 'Disahkan'
                                ? 'text-emerald-700'
                                : r.status === 'Mohon Batal'
                                ? 'font-semibold text-red-700'
                                : r.status === 'Dibatalkan'
                                ? 'text-red-600'
                                : 'text-amber-700'
                            }
                          >
                            {r.status === 'Mohon Batal'
                              ? 'Mohon Batal (Menunggu Admin)'
                              : r.status}
                          </span>
                        </td>
                        {(isAdmin || onRequestCancelPayer) && (
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {isAdmin ? (
                              isPendingDelete ? (
                                <div className="inline-flex items-center gap-1.5">
                                  {onRequestDeletePayer && (
                                    <button
                                      type="button"
                                      onClick={() => onRequestDeletePayer(r)}
                                      title="Sahkan dan padam kekal rekod pembayar ini"
                                      className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-red-700"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      Sahkan Padam
                                    </button>
                                  )}
                                  {onRejectDeletePayer && (
                                    <button
                                      type="button"
                                      onClick={() => onRejectDeletePayer(r)}
                                      title="Tolak permohonan batal dan kekalkan rekod"
                                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                                    >
                                      <Undo2 className="h-3.5 w-3.5" />
                                      Tolak
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1">
                                  {onRequestUpdatePayer && (
                                    <button
                                      type="button"
                                      onClick={() => setEditingPayer({ ...r })}
                                      title="Kemaskini data pembayar di server"
                                      className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                                    >
                                      <Pencil className="h-4 w-4" />
                                    </button>
                                  )}
                                  {onRequestDeletePayer && (
                                    <button
                                      type="button"
                                      onClick={() => onRequestDeletePayer(r)}
                                      title="Padam baris pembayar di server"
                                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                                    >
                                      <Trash2 className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              )
                            ) : isPendingDelete ? (
                              <span className="text-[11px] font-semibold text-red-700">
                                Menunggu Admin
                              </span>
                            ) : r.status !== 'Dibatalkan' &&
                              onRequestCancelPayer ? (
                              <button
                                type="button"
                                onClick={() => onRequestCancelPayer(r)}
                                title="Mohon batal / padam rekod pembayar ini"
                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-red-700 transition-colors hover:bg-red-50"
                              >
                                <Ban className="h-3.5 w-3.5" />
                                Mohon Batal
                              </button>
                            ) : null}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              currentPage={safePage}
              totalItems={filteredPayers.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
            />
          </>
        )}
      </div>

      {/* Edit Commission Row Modal (Admin Only) */}
      {isAdmin && editingCommission && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Kemaskini Rekod Komisyen (Baris #{editingCommission.rowIndex})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Perubahan akan ditulis terus ke jadual{' '}
                  {config?.commissionTabName || DEFAULT_COMMISSION_TAB}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCommission(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCommissionEdit} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Pegawai / Amil
                  </label>
                  <select
                    value={editingCommission.picName}
                    onChange={(e) =>
                      setEditingCommission({
                        ...editingCommission,
                        picName: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {!OFFICERS.includes(
                      editingCommission.picName as (typeof OFFICERS)[number]
                    ) && (
                      <option value={editingCommission.picName}>
                        {editingCommission.picName}
                      </option>
                    )}
                    {OFFICERS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Lokasi Pembayaran
                  </label>
                  <select
                    value={editingCommission.location}
                    onChange={(e) =>
                      setEditingCommission({
                        ...editingCommission,
                        location: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {PAYMENT_LOCATIONS.map((l) => (
                      <option key={l.value} value={l.value}>
                        {l.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Label Kategori / Kadar
                </label>
                <input
                  type="text"
                  value={editingCommission.category}
                  onChange={(e) =>
                    setEditingCommission({
                      ...editingCommission,
                      category: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Jumlah Kutipan (RM)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingCommission.amount}
                    onChange={(e) =>
                      setEditingCommission({
                        ...editingCommission,
                        amount: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Komisyen Asas (RM)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingCommission.baseCommission}
                    onChange={(e) =>
                      setEditingCommission({
                        ...editingCommission,
                        baseCommission: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Bilangan Resit
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editingCommission.receiptCount}
                    onChange={(e) =>
                      setEditingCommission({
                        ...editingCommission,
                        receiptCount: Math.max(
                          0,
                          parseInt(e.target.value, 10) || 0
                        ),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>

                <div className="flex items-end pb-2">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={editingCommission.isAdditionalData}
                      onChange={(e) =>
                        setEditingCommission({
                          ...editingCommission,
                          isAdditionalData: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-emerald-700"
                    />
                    Data Tambahan (+RM 1.00 / resit)
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Catatan
                </label>
                <input
                  type="text"
                  value={editingCommission.notes}
                  onChange={(e) =>
                    setEditingCommission({
                      ...editingCommission,
                      notes: e.target.value,
                    })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingCommission(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Teruskan ke Pengesahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Payer Row Modal (Admin Only) */}
      {isAdmin && editingPayer && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Kemaskini Data Pembayar ({editingPayer.receiptNo})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Baris #{editingPayer.rowIndex} pada tab{' '}
                  {config?.payerTabName || 'DATA_PEMBAYAR'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPayer(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSavePayerEdit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Nama Penuh
                </label>
                <input
                  type="text"
                  required
                  value={editingPayer.nama}
                  onChange={(e) =>
                    setEditingPayer({ ...editingPayer, nama: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    No. KP
                  </label>
                  <input
                    type="text"
                    value={editingPayer.noKp}
                    onChange={(e) =>
                      setEditingPayer({ ...editingPayer, noKp: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    No. Telefon
                  </label>
                  <input
                    type="text"
                    value={editingPayer.noHp}
                    onChange={(e) =>
                      setEditingPayer({ ...editingPayer, noHp: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Alamat
                </label>
                <textarea
                  rows={2}
                  value={editingPayer.alamat}
                  onChange={(e) =>
                    setEditingPayer({ ...editingPayer, alamat: e.target.value })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Jenis Zakat
                  </label>
                  <select
                    value={editingPayer.jenisZakat}
                    onChange={(e) =>
                      setEditingPayer({
                        ...editingPayer,
                        jenisZakat: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {ZAKAT_TYPES.map((z) => (
                      <option key={z.value} value={z.value}>
                        {z.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Jumlah Bayaran (RM)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editingPayer.jumlahBayaran}
                    onChange={(e) =>
                      setEditingPayer({
                        ...editingPayer,
                        jumlahBayaran: parseFloat(e.target.value) || 0,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Pegawai Bertugas
                  </label>
                  <select
                    value={editingPayer.pegawai}
                    onChange={(e) =>
                      setEditingPayer({
                        ...editingPayer,
                        pegawai: e.target.value,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {OFFICERS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Status Resit
                  </label>
                  <select
                    value={editingPayer.status}
                    onChange={(e) =>
                      setEditingPayer({
                        ...editingPayer,
                        status: e.target.value as ReceiptStatus,
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {RECEIPT_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Catatan Pengesahan
                </label>
                <input
                  type="text"
                  value={editingPayer.catatanPengesahan}
                  onChange={(e) =>
                    setEditingPayer({
                      ...editingPayer,
                      catatanPengesahan: e.target.value,
                    })
                  }
                  placeholder="Cth: Resit rasmi LZS telah dikeluarkan"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingPayer(null)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Teruskan ke Pengesahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
