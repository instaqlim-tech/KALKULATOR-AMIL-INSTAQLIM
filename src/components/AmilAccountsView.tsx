import {
  CheckCircle2,
  KeyRound,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ADMIN_EMAIL, AMIL_ACCOUNT_STATUSES, OFFICERS } from '../constants';
import type { AmilAccount, AmilAccountStatus } from '../types';
import {
  generateSaltHex,
  hashPasswordPBKDF2,
  normalizeUsername,
} from '../utils/authCrypto';
import { formatDisplayDateTime } from '../utils/formatters';
import { PaginationBar } from './PaginationBar';

interface AmilAccountsViewProps {
  accounts: AmilAccount[];
  localPendingAccounts: AmilAccount[];
  amilTabName: string;
  isLoading: boolean;
  onRefresh: () => void;
  onCreateAccount: (account: Omit<AmilAccount, 'rowIndex'>) => Promise<void>;
  onRequestUpdateAccount: (updated: AmilAccount, summaryLabel: string) => void;
  onRequestDeleteAccount: (account: AmilAccount) => void;
  onImportLocalAccount: (account: AmilAccount, approveNow: boolean) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function AmilAccountsView({
  accounts,
  localPendingAccounts,
  amilTabName,
  isLoading,
  onRefresh,
  onCreateAccount,
  onRequestUpdateAccount,
  onRequestDeleteAccount,
  onImportLocalAccount,
  onNotify,
}: AmilAccountsViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AmilAccountStatus>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Create new amil modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newPicName, setNewPicName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newStatus, setNewStatus] = useState<AmilAccountStatus>('Disahkan');
  const [isCreating, setIsCreating] = useState(false);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<AmilAccount | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [isResetting, setIsResetting] = useState(false);

  const counts = useMemo(() => {
    return {
      total: accounts.length,
      pending: accounts.filter((a) => a.status === 'Menunggu Pengesahan').length,
      verified: accounts.filter((a) => a.status === 'Disahkan').length,
      suspended: accounts.filter((a) => a.status === 'Digantung').length,
    };
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return accounts
      .filter((a) => {
        if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
        if (q) {
          const hay = `${a.username} ${a.picName} ${a.status} ${a.verifiedBy}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'Menunggu Pengesahan' && b.status !== 'Menunggu Pengesahan') {
          return -1;
        }
        if (b.status === 'Menunggu Pengesahan' && a.status !== 'Menunggu Pengesahan') {
          return 1;
        }
        return b.rowIndex - a.rowIndex;
      });
  }, [accounts, searchQuery, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredAccounts.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedAccounts = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAccounts.slice(start, start + pageSize);
  }, [filteredAccounts, safePage, pageSize]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = normalizeUsername(newUsername);
    if (uname.length < 3) {
      onNotify('error', 'Username mestilah sekurang-kurangnya 3 aksara');
      return;
    }
    if (accounts.some((a) => a.username === uname)) {
      onNotify('error', `Username "@${uname}" sudah wujud dalam Google Sheets`);
      return;
    }
    if (!newPicName) {
      onNotify('error', 'Sila pilih Nama Pegawai / Amil');
      return;
    }
    if (newPassword.length < 6) {
      onNotify('error', 'Kata laluan mestilah sekurang-kurangnya 6 aksara');
      return;
    }

    setIsCreating(true);
    try {
      const salt = generateSaltHex(16);
      const passwordHash = await hashPasswordPBKDF2(newPassword, salt);
      await onCreateAccount({
        username: uname,
        picName: newPicName,
        salt,
        passwordHash,
        status: newStatus,
        createdAt: new Date().toISOString(),
        verifiedBy: newStatus === 'Disahkan' ? ADMIN_EMAIL : '',
      });
      setShowCreateModal(false);
      setNewUsername('');
      setNewPicName('');
      setNewPassword('');
      setNewStatus('Disahkan');
    } finally {
      setIsCreating(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    if (resetPassword.length < 6) {
      onNotify('error', 'Kata laluan baharu mestilah sekurang-kurangnya 6 aksara');
      return;
    }
    setIsResetting(true);
    try {
      const salt = generateSaltHex(16);
      const passwordHash = await hashPasswordPBKDF2(resetPassword, salt);
      const target = resetTarget;
      setResetTarget(null);
      setResetPassword('');
      onRequestUpdateAccount(
        { ...target, salt, passwordHash },
        `Tetapkan semula kata laluan untuk @${target.username}`
      );
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Jumlah Akaun Amil</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {counts.total}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Menunggu Pengesahan</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {counts.pending}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Disahkan &amp; Aktif</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {counts.verified}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Digantung</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-red-600 tabular-nums">
            {counts.suspended}
          </p>
        </div>
      </div>

      {/* Local Unsynced Registration Queue (if registered on same device before Apps Script setup) */}
      {localPendingAccounts.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
          <div>
            <p className="text-xs font-semibold text-amber-900">
              Permohonan Tempatan Menunggu Import ke Google Sheets ({localPendingAccounts.length})
            </p>
            <p className="mt-0.5 text-xs text-amber-800">
              Akaun berikut didaftarkan pada peranti ini. Klik untuk sahkan dan simpan terus ke tab{' '}
              <span className="font-mono font-semibold">{amilTabName}</span>.
            </p>
          </div>
          <div className="divide-y divide-amber-200/70 rounded-lg border border-amber-200 bg-white">
            {localPendingAccounts.map((acc) => (
              <div
                key={acc.username}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-900">{acc.picName}</span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="font-mono text-slate-700">@{acc.username}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onImportLocalAccount(acc, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  <UserCheck className="h-3.5 w-3.5" />
                  Simpan &amp; Sahkan di Sheet
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 p-1">
          {(['ALL', ...AMIL_ACCOUNT_STATUSES] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'ALL' ? `Semua (${accounts.length})` : st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Segerak
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Daftar Akaun Amil
          </button>
        </div>
      </div>

      {/* Search + Table */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari username atau nama pegawai..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
          </div>
          <p className="text-xs text-slate-500">
            Tab Google Sheet:{' '}
            <span className="font-mono font-semibold text-slate-800">
              {amilTabName}
            </span>{' '}
            · Kata laluan disimpan secara hash PBKDF2-SHA256
          </p>
        </div>

        {filteredAccounts.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-700">
              Tiada akaun amil ditemui dalam tab {amilTabName}.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Klik "Daftar Akaun Amil" untuk mewujudkan akses amil yang dilantik
              atau tunggu amil menghantar permohonan pendaftaran.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Baris</th>
                    <th className="px-4 py-3">Username &amp; Pegawai</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Tarikh Daftar</th>
                    <th className="px-4 py-3">Disahkan Oleh</th>
                    <th className="px-4 py-3 text-right">Tindakan Pentadbir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedAccounts.map((acc) => (
                  <tr
                    key={`${acc.rowIndex}-${acc.username}`}
                    className="transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-400 tabular-nums">
                      #{acc.rowIndex}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {acc.picName || '-'}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        @{acc.username}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold whitespace-nowrap">
                      <span
                        className={
                          acc.status === 'Disahkan'
                            ? 'text-emerald-700'
                            : acc.status === 'Digantung'
                            ? 'text-red-600'
                            : 'text-amber-700'
                        }
                      >
                        {acc.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {formatDisplayDateTime(acc.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {acc.verifiedBy || '-'}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {acc.status !== 'Disahkan' ? (
                          <button
                            type="button"
                            onClick={() =>
                              onRequestUpdateAccount(
                                {
                                  ...acc,
                                  status: 'Disahkan',
                                  verifiedBy: ADMIN_EMAIL,
                                },
                                `Sahkan akaun @${acc.username} (${acc.picName})`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Sahkan
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              onRequestUpdateAccount(
                                { ...acc, status: 'Digantung' },
                                `Gantung akaun @${acc.username} (${acc.picName})`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Gantung
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(acc);
                            setResetPassword('');
                          }}
                          title="Tetap semula kata laluan"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRequestDeleteAccount(acc)}
                          title="Padam akaun amil daripada Google Sheets"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              currentPage={safePage}
              totalItems={filteredAccounts.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
              onPageSizeChange={(size) => {
                setPageSize(size);
                setCurrentPage(1);
              }}
              pageSizeOptions={[10, 15, 30, 50]}
            />
          </>
        )}
      </div>

      {/* Create New Amil Modal */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Daftar Akaun Amil Dilantik
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Disimpan terus ke tab {amilTabName} di Google Sheets
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Nama Pegawai / Amil
                </label>
                <select
                  required
                  value={newPicName}
                  onChange={(e) => setNewPicName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  <option value="" disabled>
                    -- Pilih Pegawai --
                  </option>
                  {OFFICERS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Username Log Masuk
                </label>
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="cth: shahril.amil"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Kata Laluan Awal (min 6 aksara)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Masukkan kata laluan untuk amil ini"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Status Awal
                </label>
                <select
                  value={newStatus}
                  onChange={(e) =>
                    setNewStatus(e.target.value as AmilAccountStatus)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                >
                  {AMIL_ACCOUNT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {isCreating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Simpan Akaun Amil
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Tetap Semula Kata Laluan
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  @{resetTarget.username} · {resetTarget.picName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleResetSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Kata Laluan Baharu (min 6 aksara)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isResetting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  {isResetting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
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
