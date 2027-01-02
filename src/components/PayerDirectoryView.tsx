import { Download, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { PayerReceiptRecord } from '../types';
import { exportPayerContactsPDF } from '../utils/pdfGenerator';
import { PaginationBar } from './PaginationBar';

interface PayerDirectoryViewProps {
  payers: PayerReceiptRecord[];
  payerTabName: string;
  isLoading: boolean;
  onRefresh: () => void;
}

export function PayerDirectoryView({
  payers,
  payerTabName,
  isLoading,
  onRefresh,
}: PayerDirectoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [uniqueOnly, setUniqueOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...payers].sort((a, b) => b.rowIndex - a.rowIndex);

    const matched = sorted.filter((r) => {
      if (!q) return true;
      const hay = `${r.nama} ${r.noHp} ${r.noKp} ${r.email}`.toLowerCase();
      return hay.includes(q);
    });

    if (!uniqueOnly) return matched;

    const seen = new Set<string>();
    const deduped: PayerReceiptRecord[] = [];
    for (const row of matched) {
      const normalizedKp = row.noKp.replace(/\D/g, '');
      const key = normalizedKp
        ? `kp:${normalizedKp}`
        : `name:${row.nama.trim().toLowerCase()}|hp:${row.noHp.replace(/\D/g, '')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(row);
    }
    return deduped;
  }, [payers, searchQuery, uniqueOnly]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, uniqueOnly, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, safePage, pageSize]);

  const hasFilters = searchQuery.trim() !== '' || uniqueOnly;

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (uniqueOnly) parts.push('Pembayar Unik Sahaja');
    if (searchQuery.trim()) parts.push(`Carian: "${searchQuery.trim()}"`);
    return parts.length > 0 ? parts.join(' | ') : 'Semua Data Pembayar';
  }, [uniqueOnly, searchQuery]);

  const exportCsv = () => {
    const rows: string[][] = [
      ['Nama Penuh', 'No HP', 'No KP', 'Email'],
      ...filteredRows.map((r) => [
        r.nama || '',
        r.noHp || '',
        r.noKp || '',
        r.email || '',
      ]),
    ];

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
    a.download = `Senarai_Data_Pembayar_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Filter & Export Controls */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Senarai Data Pembayar
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Paparan khusus pentadbir daripada tab{' '}
              <span className="font-mono font-semibold text-slate-700">
                {payerTabName}
              </span>{' '}
              · Nama Penuh, No. HP, No. KP dan Emel
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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

            <button
              type="button"
              onClick={exportCsv}
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>

            <button
              type="button"
              onClick={() =>
                exportPayerContactsPDF(filteredRows, filterSummaryText)
              }
              disabled={filteredRows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              {hasFilters
                ? `Eksport PDF (${filteredRows.length})`
                : 'Eksport PDF'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama penuh, No. HP, No. KP atau emel..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 whitespace-nowrap">
              <input
                type="checkbox"
                checked={uniqueOnly}
                onChange={(e) => setUniqueOnly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-emerald-700"
              />
              Hanya pembayar unik (elak pendua)
            </label>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setUniqueOnly(false);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Set Semula
              </button>
            )}

            <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
              {filteredRows.length} / {payers.length} rekod
            </span>
          </div>
        </div>
      </div>

      {/* 4-Column Payer Data Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        {isLoading && payers.length === 0 ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="h-10 w-full animate-pulse rounded bg-slate-100"
              />
            ))}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-700">
              {hasFilters
                ? 'Tiada rekod pembayar sepadan dengan carian anda.'
                : 'Tiada data pembayar lagi dalam server.'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {hasFilters
                ? 'Cuba kata kunci carian lain atau set semula tapisan.'
                : 'Rekod baharu yang disimpan melalui borang Data Pembayar akan dipaparkan di sini.'}
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-5 py-3">Nama Penuh</th>
                  <th className="px-5 py-3">No. HP</th>
                  <th className="px-5 py-3">No. KP</th>
                  <th className="px-5 py-3">Emel</th>
                </tr>
              </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedRows.map((r) => {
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
                        <td
                          className={`px-5 py-3.5 font-medium ${
                            isPendingDelete ? 'text-red-700' : 'text-slate-900'
                          }`}
                        >
                          <div>{r.nama || '-'}</div>
                          {isPendingDelete && (
                            <div className="mt-0.5 text-[11px] font-semibold text-red-700">
                              Mohon Batal (Menunggu Pengesahan Admin)
                            </div>
                          )}
                        </td>
                        <td
                          className={`px-5 py-3.5 font-mono text-xs tabular-nums whitespace-nowrap ${
                            isPendingDelete ? 'text-red-700' : 'text-slate-700'
                          }`}
                        >
                          {r.noHp || '-'}
                        </td>
                        <td
                          className={`px-5 py-3.5 font-mono text-xs tabular-nums whitespace-nowrap ${
                            isPendingDelete ? 'text-red-700' : 'text-slate-700'
                          }`}
                        >
                          {r.noKp || '-'}
                        </td>
                        <td
                          className={`px-5 py-3.5 text-xs ${
                            isPendingDelete ? 'text-red-700' : 'text-slate-700'
                          }`}
                        >
                          {r.email || '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <PaginationBar
              currentPage={safePage}
              totalItems={filteredRows.length}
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
    </div>
  );
}
