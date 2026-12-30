import { Download, RefreshCw, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AMIL_RECENT_LIMIT, OFFICERS, PAYMENT_LOCATIONS } from '../constants';
import type { CommissionRecord, PayerReceiptRecord, UserRole } from '../types';
import {
  formatRM,
  formatShortRM,
  isTimestampInDateRange,
  toDateBucket,
} from '../utils/formatters';
import { exportAnalyticsReportPDF } from '../utils/pdfGenerator';

interface AnalyticsViewProps {
  role: UserRole;
  commissions: CommissionRecord[];
  payers: PayerReceiptRecord[];
  isLoading: boolean;
  onRefresh: () => void;
  onGoToCalculator: () => void;
}

const CHART_COLORS = [
  '#047857',
  '#0f766e',
  '#0369a1',
  '#475569',
  '#b45309',
  '#059669',
  '#334155',
  '#0e7490',
];

export function AnalyticsView({
  role,
  commissions,
  payers,
  isLoading,
  onRefresh,
  onGoToCalculator,
}: AnalyticsViewProps) {
  const isAdmin = role === 'admin';
  const [officerFilter, setOfficerFilter] = useState('ALL');
  const [locationFilter, setLocationFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const scopedCommissions = useMemo(() => {
    const sorted = [...commissions].sort((a, b) => b.rowIndex - a.rowIndex);
    return isAdmin ? sorted : sorted.slice(0, AMIL_RECENT_LIMIT);
  }, [commissions, isAdmin]);

  const scopedPayers = useMemo(() => {
    const sorted = [...payers].sort((a, b) => b.rowIndex - a.rowIndex);
    return isAdmin ? sorted : sorted.slice(0, AMIL_RECENT_LIMIT);
  }, [payers, isAdmin]);

  const filteredCommissions = useMemo(
    () =>
      scopedCommissions.filter((c) => {
        if (officerFilter !== 'ALL' && c.picName !== officerFilter) return false;
        if (locationFilter !== 'ALL' && c.location !== locationFilter)
          return false;
        if (!isTimestampInDateRange(c.timestamp, dateFrom, dateTo)) return false;
        return true;
      }),
    [scopedCommissions, officerFilter, locationFilter, dateFrom, dateTo]
  );

  const filteredPayers = useMemo(
    () =>
      scopedPayers.filter((p) => {
        if (officerFilter !== 'ALL' && p.pegawai !== officerFilter) return false;
        if (!isTimestampInDateRange(p.timestamp, dateFrom, dateTo)) return false;
        return true;
      }),
    [scopedPayers, officerFilter, dateFrom, dateTo]
  );

  const hasActiveFilters =
    officerFilter !== 'ALL' ||
    locationFilter !== 'ALL' ||
    dateFrom !== '' ||
    dateTo !== '';

  const filterSummaryText = useMemo(() => {
    const parts: string[] = [];
    if (!isAdmin) parts.push(`Skop Amil (${AMIL_RECENT_LIMIT} Rekod Terkini)`);
    if (officerFilter !== 'ALL') parts.push(`Pegawai: ${officerFilter}`);
    if (locationFilter !== 'ALL') parts.push(`Lokasi: ${locationFilter}`);
    if (dateFrom || dateTo) {
      parts.push(`Tarikh: ${dateFrom || 'Awal'} hingga ${dateTo || 'Terkini'}`);
    }
    return parts.length > 0 ? parts.join(' | ') : 'Semua Rekod Google Sheets';
  }, [isAdmin, officerFilter, locationFilter, dateFrom, dateTo]);

  const kpis = useMemo(() => {
    const totalKutipan = filteredCommissions.reduce((s, r) => s + r.amount, 0);
    const totalKomisyen = filteredCommissions.reduce(
      (s, r) => s + r.totalCommission,
      0
    );
    const totalPayerAmt = filteredPayers.reduce(
      (s, r) => s + r.jumlahBayaran,
      0
    );
    const verifiedReceipts = filteredPayers.filter(
      (p) => p.status === 'Disahkan'
    ).length;
    const avgCollection =
      filteredCommissions.length > 0
        ? totalKutipan / filteredCommissions.length
        : 0;

    return {
      totalKutipan,
      totalKomisyen,
      totalPayerAmt,
      verifiedReceipts,
      totalPayers: filteredPayers.length,
      avgCollection,
    };
  }, [filteredCommissions, filteredPayers]);

  const byOfficer = useMemo(() => {
    const map = new Map<
      string,
      { name: string; kutipan: number; komisyen: number; rekod: number }
    >();
    filteredCommissions.forEach((r) => {
      const key = r.picName || 'Tidak Dinyatakan';
      const cur = map.get(key) || {
        name: key,
        kutipan: 0,
        komisyen: 0,
        rekod: 0,
      };
      cur.kutipan += r.amount;
      cur.komisyen += r.totalCommission;
      cur.rekod += 1;
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.kutipan - a.kutipan);
  }, [filteredCommissions]);

  const byLocation = useMemo(() => {
    const map = new Map<
      string,
      { name: string; kutipan: number; rekod: number }
    >();
    filteredCommissions.forEach((r) => {
      const key = r.location || 'Lain-lain';
      const cur = map.get(key) || { name: key, kutipan: 0, rekod: 0 };
      cur.kutipan += r.amount;
      cur.rekod += 1;
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.kutipan - a.kutipan);
  }, [filteredCommissions]);

  const byDateTrend = useMemo(() => {
    const map = new Map<
      string,
      { tarikh: string; kutipan: number; komisyen: number }
    >();
    filteredCommissions.forEach((r) => {
      const bucket = toDateBucket(r.timestamp);
      const cur = map.get(bucket) || { tarikh: bucket, kutipan: 0, komisyen: 0 };
      cur.kutipan += r.amount;
      cur.komisyen += r.totalCommission;
      map.set(bucket, cur);
    });
    return Array.from(map.values()).sort((a, b) =>
      a.tarikh.localeCompare(b.tarikh)
    );
  }, [filteredCommissions]);

  const byZakatType = useMemo(() => {
    const map = new Map<string, { name: string; jumlah: number; bil: number }>();
    filteredPayers.forEach((p) => {
      const key = p.jenisZakat || 'Lain-lain';
      const cur = map.get(key) || { name: key, jumlah: 0, bil: 0 };
      cur.jumlah += p.jumlahBayaran;
      cur.bil += 1;
      map.set(key, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.jumlah - a.jumlah);
  }, [filteredPayers]);

  const hasAnyData =
    filteredCommissions.length > 0 || filteredPayers.length > 0;

  return (
    <div className="space-y-6">
      {/* Scope & Filter Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              {isAdmin
                ? 'Analitik Keseluruhan Google Sheets'
                : `Analitik Ringkas (${AMIL_RECENT_LIMIT} Rekod Terkini)`}
            </p>
            <p className="text-xs text-slate-500">
              {isAdmin
                ? `Menganalisis ${filteredCommissions.length} rekod kutipan & ${filteredPayers.length} data pembayar`
                : `Paparan Amil dihadkan kepada ${AMIL_RECENT_LIMIT} rekod terkini`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              Segerak Data
            </button>
            <button
              type="button"
              onClick={() =>
                exportAnalyticsReportPDF({
                  commissions: filteredCommissions,
                  payers: filteredPayers,
                  byOfficer,
                  byLocation,
                  byZakatType,
                  filterSummary: filterSummaryText,
                })
              }
              disabled={!hasAnyData}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              {hasActiveFilters
                ? 'Eksport PDF Analitik (Ditapis)'
                : 'Eksport Laporan Analitik PDF'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-12 items-end">
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-slate-500">
              Pegawai / Amil
            </label>
            <select
              value={officerFilter}
              onChange={(e) => setOfficerFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              <option value="ALL">Semua Pegawai / Amil</option>
              {OFFICERS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[11px] font-medium text-slate-500">
              Lokasi Pembayaran
            </label>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            >
              <option value="ALL">Semua Lokasi</option>
              {PAYMENT_LOCATIONS.map((loc) => (
                <option key={loc.value} value={loc.value}>
                  {loc.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500">
              Tarikh Dari
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500">
              Tarikh Hingga
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 flex justify-end">
            <button
              type="button"
              onClick={() => {
                setOfficerFilter('ALL');
                setLocationFilter('ALL');
                setDateFrom('');
                setDateTo('');
              }}
              disabled={!hasActiveFilters}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-40 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Set Semula
            </button>
          </div>
        </div>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Jumlah Kutipan Amil
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatRM(kpis.totalKutipan)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Purata {formatRM(kpis.avgCollection)} / rekod
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Jumlah Komisyen &amp; Upah
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {formatRM(kpis.totalKomisyen)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {kpis.totalKutipan > 0
              ? `${((kpis.totalKomisyen / kpis.totalKutipan) * 100).toFixed(1)}% nisbah komisyen`
              : '0.0% nisbah komisyen'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Jumlah Rekod Pembayar
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {formatRM(kpis.totalPayerAmt)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {kpis.totalPayers} resit digital direkod
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium text-slate-500">
            Resit Digital Disahkan
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {kpis.verifiedReceipts} / {kpis.totalPayers}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {kpis.totalPayers > 0
              ? `${Math.round((kpis.verifiedReceipts / kpis.totalPayers) * 100)}% selesai pengesahan`
              : 'Belum ada resit'}
          </p>
        </div>
      </div>

      {!hasAnyData ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
          <p className="text-base font-semibold text-slate-800">
            {hasActiveFilters
              ? 'Tiada data kutipan sepadan dengan penapis yang dipilih'
              : 'Tiada data kutipan untuk dianalisis lagi'}
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
            {hasActiveFilters
              ? 'Cuba ubah julat tarikh, lokasi atau pegawai pada bar penapis di atas.'
              : 'Carta prestasi pegawai, trend harian, dan pecahan jenis zakat akan dijana secara automatik sebaik sahaja rekod disimpan.'}
          </p>
          {!hasActiveFilters && (
            <button
              type="button"
              onClick={onGoToCalculator}
              className="mt-5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              Tambah Rekod Pertama
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Chart 1: Kutipan & Komisyen mengikut Pegawai */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-sm font-semibold text-slate-900">
              Kutipan &amp; Komisyen Mengikut Pegawai / Amil
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Perbandingan jumlah kutipan dan komisyen bagi setiap pegawai
            </p>
            <div className="mt-5 h-72 w-full">
              {byOfficer.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={byOfficer.slice(0, 10)}
                    margin={{ top: 8, right: 12, left: 0, bottom: 20 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#e2e8f0"
                    />
                    <XAxis
                      dataKey="name"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      interval={0}
                      angle={-22}
                      textAnchor="end"
                      height={50}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => formatShortRM(Number(v))}
                    />
                    <Tooltip
                      formatter={(val: unknown) => formatRM(Number(val))}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="kutipan"
                      name="Kutipan"
                      fill="#047857"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="komisyen"
                      name="Komisyen"
                      fill="#0f172a"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-500">
                  Tiada rekod komisyen untuk dipaparkan.
                </div>
              )}
            </div>
          </div>

          {/* Chart 2: Trend Kutipan Harian */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-sm font-semibold text-slate-900">
              Trend Kutipan Mengikut Tarikh
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Jumlah kutipan terkumpul mengikut hari transaksi
            </p>
            <div className="mt-5 h-72 w-full">
              {byDateTrend.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={byDateTrend}
                    margin={{ top: 8, right: 12, left: 0, bottom: 8 }}
                  >
                    <defs>
                      <linearGradient
                        id="kutipanGrad"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="5%"
                          stopColor="#047857"
                          stopOpacity={0.22}
                        />
                        <stop
                          offset="95%"
                          stopColor="#047857"
                          stopOpacity={0.0}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#e2e8f0"
                    />
                    <XAxis
                      dataKey="tarikh"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => formatShortRM(Number(v))}
                    />
                    <Tooltip
                      formatter={(val: unknown) => formatRM(Number(val))}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="kutipan"
                      name="Kutipan"
                      stroke="#047857"
                      strokeWidth={2}
                      fillOpacity={1}
                      fill="url(#kutipanGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-500">
                  Tiada data tarikh untuk carta trend.
                </div>
              )}
            </div>
          </div>

          {/* Chart 3: Prestasi Lokasi Kaunter */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-sm font-semibold text-slate-900">
              Kutipan Mengikut Lokasi Pembayaran
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Agihan prestasi antara saluran Dalam Talian dan kaunter fizikal
            </p>
            <div className="mt-5 h-64 w-full">
              {byLocation.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    layout="vertical"
                    data={byLocation}
                    margin={{ top: 4, right: 20, left: 24, bottom: 4 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      horizontal={false}
                      stroke="#e2e8f0"
                    />
                    <XAxis
                      type="number"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      tickFormatter={(v) => formatShortRM(Number(v))}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={96}
                      tick={{ fontSize: 11, fill: '#334155' }}
                    />
                    <Tooltip
                      formatter={(val: unknown) => formatRM(Number(val))}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="kutipan"
                      name="Jumlah Kutipan"
                      fill="#0f766e"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-slate-500">
                  Tiada data lokasi untuk dipaparkan.
                </div>
              )}
            </div>
          </div>

          {/* Chart 4: Pecahan Jenis Zakat (Data Pembayar) */}
          <div className="rounded-xl border border-slate-200 bg-white p-6">
            <h3 className="text-sm font-semibold text-slate-900">
              Pecahan Jenis Zakat &amp; Sumbangan
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Berdasarkan rekod pembayar dan resit digital dalam Google Sheets
            </p>
            {byZakatType.length > 0 ? (
              <div className="mt-5 grid grid-cols-1 items-center gap-4 sm:grid-cols-12">
                <div className="h-56 sm:col-span-6">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={byZakatType}
                        dataKey="jumlah"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={82}
                        paddingAngle={2}
                      >
                        {byZakatType.map((item, idx) => (
                          <Cell
                            key={item.name}
                            fill={CHART_COLORS[idx % CHART_COLORS.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: unknown) => formatRM(Number(val))}
                        contentStyle={{
                          borderRadius: '8px',
                          border: '1px solid #e2e8f0',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2.5 sm:col-span-6">
                  {byZakatType.map((item, idx) => (
                    <div
                      key={item.name}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-xs"
                          style={{
                            backgroundColor:
                              CHART_COLORS[idx % CHART_COLORS.length],
                          }}
                        />
                        <span className="truncate font-medium text-slate-700">
                          {item.name}
                        </span>
                      </div>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatRM(item.jumlah)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex h-56 items-center justify-center text-xs text-slate-500">
                Tiada rekod data pembayar direkod lagi.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
