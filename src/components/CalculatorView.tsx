import {
  Download,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  CONTRIBUTION_CATEGORIES,
  OFFICERS,
  PAYMENT_LOCATIONS,
} from '../constants';
import type { CommissionRecord } from '../types';
import { formatDisplayDateTime, formatRM } from '../utils/formatters';
import { exportCommissionLedgerPDF } from '../utils/pdfGenerator';

interface CalculatorViewProps {
  records: CommissionRecord[];
  isLoading: boolean;
  onAddRecord: (record: Omit<CommissionRecord, 'rowIndex'>) => Promise<void>;
  onRequestDelete: (record: CommissionRecord) => void;
  onOpenPayerModal: (amount: string, officer: string) => void;
  onRefresh: () => void;
}

export function CalculatorView({
  records,
  isLoading,
  onAddRecord,
  onRequestDelete,
  onOpenPayerModal,
  onRefresh,
}: CalculatorViewProps) {
  const [picName, setPicName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [location, setLocation] = useState('');
  const [customPercent, setCustomPercent] = useState('12.5');
  const [amountStr, setAmountStr] = useState('');
  const [isReceiptProcessor, setIsReceiptProcessor] = useState(false);
  const [receiptCountStr, setReceiptCountStr] = useState('0');
  const [isAdditionalData, setIsAdditionalData] = useState(false);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const selectedCategory = useMemo(
    () => CONTRIBUTION_CATEGORIES.find((c) => c.id === categoryId) || null,
    [categoryId]
  );

  const liveCalc = useMemo(() => {
    const amount = parseFloat(amountStr) || 0;
    const clampedPct = Math.min(25, Math.max(10, parseFloat(customPercent) || 12.5));
    const baseCommission = selectedCategory
      ? selectedCategory.calc(amount, clampedPct)
      : 0;
    const rateLabel =
      selectedCategory?.id === 'custom_range'
        ? `${clampedPct}% (Fleksibel)`
        : selectedCategory?.desc || '';

    const receiptCount = isReceiptProcessor
      ? Math.max(0, parseInt(receiptCountStr, 10) || 0)
      : 0;
    const ratePerReceipt = isReceiptProcessor ? (isAdditionalData ? 1.5 : 0.5) : 0;
    const receiptFee = receiptCount * ratePerReceipt;
    const totalCommission = baseCommission + receiptFee;

    return {
      amount,
      baseCommission,
      rateLabel,
      receiptCount,
      ratePerReceipt,
      receiptFee,
      totalCommission,
    };
  }, [
    amountStr,
    customPercent,
    selectedCategory,
    isReceiptProcessor,
    receiptCountStr,
    isAdditionalData,
  ]);

  const totals = useMemo(() => {
    return records.reduce(
      (acc, r) => ({
        kutipan: acc.kutipan + r.amount,
        komisyen: acc.komisyen + r.totalCommission,
        resit: acc.resit + r.receiptCount,
      }),
      { kutipan: 0, komisyen: 0, resit: 0 }
    );
  }, [records]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!picName || !categoryId || !location || liveCalc.amount < 0) return;

    setIsSubmitting(true);
    try {
      await onAddRecord({
        timestamp: new Date().toISOString(),
        picName,
        category: liveCalc.rateLabel,
        location,
        amount: liveCalc.amount,
        baseCommission: liveCalc.baseCommission,
        receiptCount: liveCalc.receiptCount,
        receiptFee: liveCalc.receiptFee,
        isAdditionalData: isReceiptProcessor && isAdditionalData,
        totalCommission: liveCalc.totalCommission,
        notes: notes.trim(),
      });

      setAmountStr('');
      setNotes('');
      setReceiptCountStr('0');
      setIsAdditionalData(false);
      setIsReceiptProcessor(false);
      setCategoryId('');
    } finally {
      setIsSubmitting(false);
    }
  };

  const recentRecords = useMemo(
    () => [...records].sort((a, b) => b.rowIndex - a.rowIndex).slice(0, 20),
    [records]
  );

  return (
    <div className="space-y-6">
      {/* Top KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Jumlah Kutipan Keseluruhan
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatRM(totals.kutipan)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {records.length} rekod dalam Google Sheets
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Jumlah Komisyen &amp; Upah Amil
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatRM(totals.komisyen)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Termasuk upah pemprosesan resit
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Jumlah Resit Diproses
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totals.resit.toLocaleString('ms-MY')}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Kadar piawai RM 0.50 / RM 1.50 per resit
          </p>
        </div>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* Left: Entry Form */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Tambah Rekod Sumbangan
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Disimpan terus ke tab Google Sheets anda
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenPayerModal(amountStr, picName)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-3.5 w-3.5 text-emerald-700" />
              Data Pembayar
            </button>
          </div>

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="calc-pic"
                className="block text-xs font-semibold text-slate-700"
              >
                Nama Pegawai / Amil
              </label>
              <select
                id="calc-pic"
                required
                value={picName}
                onChange={(e) => setPicName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              >
                <option value="" disabled>
                  -- Pilih Pegawai --
                </option>
                {OFFICERS.map((officer) => (
                  <option key={officer} value={officer}>
                    {officer}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="calc-category"
                className="block text-xs font-semibold text-slate-700"
              >
                Kategori Sumbangan
              </label>
              <select
                id="calc-category"
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              >
                <option value="" disabled>
                  -- Pilih Kategori --
                </option>
                <optgroup label="Kadar Piawai">
                  {CONTRIBUTION_CATEGORIES.filter(
                    (c) => c.group === 'Kadar Piawai'
                  ).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Situasi Khas">
                  {CONTRIBUTION_CATEGORIES.filter(
                    (c) => c.group === 'Situasi Khas'
                  ).map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </optgroup>
              </select>
              {selectedCategory && (
                <p className="mt-1 text-xs text-slate-500">
                  Kadar: {selectedCategory.desc}
                </p>
              )}
            </div>

            {categoryId === 'custom_range' && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3.5">
                <label
                  htmlFor="calc-custom-pct"
                  className="block text-xs font-semibold text-emerald-900"
                >
                  Peratusan Fleksibel (10% - 25%)
                </label>
                <input
                  id="calc-custom-pct"
                  type="number"
                  min={10}
                  max={25}
                  step={0.5}
                  value={customPercent}
                  onChange={(e) => setCustomPercent(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="calc-location"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Lokasi Pembayaran
                </label>
                <select
                  id="calc-location"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                >
                  <option value="" disabled>
                    -- Pilih Lokasi --
                  </option>
                  {PAYMENT_LOCATIONS.map((loc) => (
                    <option key={loc.value} value={loc.value}>
                      {loc.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="calc-amount"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Jumlah Kutipan (RM)
                </label>
                <input
                  id="calc-amount"
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  placeholder="0.00"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                />
              </div>
            </div>

            {/* Receipt processor section */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-slate-800">
                <input
                  type="checkbox"
                  checked={isReceiptProcessor}
                  onChange={(e) => setIsReceiptProcessor(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-emerald-700"
                />
                Pemproses Resit? (Upah RM 0.50 / resit)
              </label>

              {isReceiptProcessor && (
                <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
                  <div>
                    <label
                      htmlFor="calc-receipt-count"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Bilangan Resit Diproses
                    </label>
                    <input
                      id="calc-receipt-count"
                      type="number"
                      min={0}
                      inputMode="numeric"
                      value={receiptCountStr}
                      onChange={(e) => setReceiptCountStr(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                    />
                  </div>
                  <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-slate-700">
                    <input
                      type="checkbox"
                      checked={isAdditionalData}
                      onChange={(e) => setIsAdditionalData(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-emerald-700"
                    />
                    Data Tambahan (+RM 1.00 / resit → jumlah RM 1.50 / resit)
                  </label>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="calc-notes"
                className="block text-xs font-semibold text-slate-700"
              >
                Catatan
              </label>
              <input
                id="calc-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Cth: Kutipan Kaunter Pagi"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            {/* Live Calculation Preview */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
              <div className="flex items-center justify-between text-slate-600">
                <span>Komisyen Asas</span>
                <span className="font-mono tabular-nums">
                  {formatRM(liveCalc.baseCommission)}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-slate-600">
                <span>Upah Resit ({liveCalc.receiptCount} resit)</span>
                <span className="font-mono tabular-nums">
                  {formatRM(liveCalc.receiptFee)}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2 text-sm font-semibold text-slate-900">
                <span>Anggaran Jumlah Komisyen</span>
                <span className="font-mono text-emerald-700 tabular-nums">
                  {formatRM(liveCalc.totalCommission)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menyimpan ke Google Sheets...
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" />
                  Kira &amp; Simpan ke Google Sheets
                </>
              )}
            </button>
          </form>
        </div>

        {/* Right: Recent Live Entries Table */}
        <div className="rounded-xl border border-slate-200 bg-white lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Rekod Kutipan Terkini
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Memaparkan sehingga 20 rekod terbaru terus daripada Google Sheets
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRefresh}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                />
                Muat Semula
              </button>
              <button
                type="button"
                onClick={() =>
                  exportCommissionLedgerPDF(records, 'Semua Rekod Kutipan')
                }
                disabled={records.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" />
                Eksport PDF
              </button>
            </div>
          </div>

          {isLoading && records.length === 0 ? (
            <div className="divide-y divide-slate-100 p-6">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="flex items-center justify-between py-3">
                  <div className="space-y-2">
                    <div className="h-3.5 w-36 animate-pulse rounded bg-slate-200" />
                    <div className="h-3 w-48 animate-pulse rounded bg-slate-100" />
                  </div>
                  <div className="h-4 w-24 animate-pulse rounded bg-slate-200" />
                </div>
              ))}
            </div>
          ) : recentRecords.length === 0 ? (
            <div className="px-6 py-14 text-center">
              <p className="text-sm font-medium text-slate-700">
                Tiada rekod kutipan lagi dalam tab ini.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Lengkapkan borang di sebelah kiri untuk menyimpan rekod kutipan
                pertama anda ke Google Sheets.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-5 py-3">Pegawai &amp; Butiran</th>
                    <th className="px-4 py-3">Lokasi</th>
                    <th className="px-4 py-3 text-right">Kutipan</th>
                    <th className="px-4 py-3 text-right">Komisyen</th>
                    <th className="px-4 py-3 text-right">Tindakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentRecords.map((entry) => (
                    <tr
                      key={`${entry.rowIndex}-${entry.timestamp}`}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900">
                          {entry.picName || '-'}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {entry.category || '-'}
                          {entry.receiptCount > 0 && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>
                                {entry.receiptCount} resit
                                {entry.isAdditionalData ? ' (+Data)' : ''}
                              </span>
                            </>
                          )}
                          {entry.timestamp && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{formatDisplayDateTime(entry.timestamp)}</span>
                            </>
                          )}
                        </div>
                        {entry.notes && (
                          <p className="mt-0.5 text-xs text-slate-500">
                            {entry.notes}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600 whitespace-nowrap">
                        {entry.location || '-'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs font-medium text-slate-800 tabular-nums whitespace-nowrap">
                        {formatRM(entry.amount)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-xs font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                        {formatRM(entry.totalCommission)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => onRequestDelete(entry)}
                          title="Padam baris daripada Google Sheets"
                          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
