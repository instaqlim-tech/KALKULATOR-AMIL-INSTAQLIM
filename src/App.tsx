import type { User } from 'firebase/auth';
import {
  BarChart3,
  Calculator,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  Table2,
  UserPlus,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AnalyticsView } from './components/AnalyticsView';
import { CalculatorView } from './components/CalculatorView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PayerModal } from './components/PayerModal';
import { ReceiptsView } from './components/ReceiptsView';
import { SettingsView } from './components/SettingsView';
import { SheetSetupGate } from './components/SheetSetupGate';
import { SignedOutLanding } from './components/SignedOutLanding';
import { ToastStack } from './components/ToastStack';
import {
  ORG_NAME,
  PORTAL_ZAKAT_URL,
  STORAGE_KEY_CONFIG,
} from './constants';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/firebaseAuth';
import {
  appendCommissionRecord,
  appendPayerReceiptRecord,
  deleteSheetRow,
  fetchCommissionRecords,
  fetchPayerReceiptRecords,
  fetchSpreadsheetMetadata,
  mirrorToAppsScript,
  updateCommissionRecord,
  updatePayerReceiptRecord,
} from './services/googleSheets';
import type {
  CommissionRecord,
  ConfirmDialogState,
  NavSection,
  PayerReceiptRecord,
  ReceiptStatus,
  SheetTabInfo,
  SpreadsheetConfig,
  ToastMessage,
} from './types';
import { formatRM } from './utils/formatters';

function loadSavedConfig(): SpreadsheetConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CONFIG);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SpreadsheetConfig;
    if (parsed?.spreadsheetId) return parsed;
    return null;
  } catch {
    return null;
  }
}

const NAV_ITEMS: {
  id: NavSection;
  label: string;
  breadcrumb: string;
  icon: typeof Calculator;
}[] = [
  {
    id: 'calculator',
    label: 'Kalkulator Amil',
    breadcrumb: 'Kalkulator & Rekod Harian',
    icon: Calculator,
  },
  {
    id: 'admin',
    label: 'Papan Pemuka Pentadbir',
    breadcrumb: 'Papan Pemuka Google Sheets',
    icon: Table2,
  },
  {
    id: 'analytics',
    label: 'Analitik & Laporan',
    breadcrumb: 'Papan Pemuka Analitik',
    icon: BarChart3,
  },
  {
    id: 'receipts',
    label: 'Resit Digital',
    breadcrumb: 'Pengurusan Resit Digital',
    icon: ReceiptText,
  },
  {
    id: 'settings',
    label: 'Tetapan Sheet',
    breadcrumb: 'Tetapan Google Sheets',
    icon: Settings,
  },
];

export default function App() {
  // Auth state (gated behind real Google Workspace sign-in)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Sheet config & live data
  const [config, setConfig] = useState<SpreadsheetConfig | null>(() =>
    loadSavedConfig()
  );
  const [tabs, setTabs] = useState<SheetTabInfo[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [payers, setPayers] = useState<PayerReceiptRecord[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  // Navigation & overlays
  const [activeNav, setActiveNav] = useState<NavSection>('calculator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [payerModalOpen, setPayerModalOpen] = useState(false);
  const [payerPrefill, setPayerPrefill] = useState<{
    amount: string;
    officer: string;
  }>({ amount: '', officer: '' });
  const [confirmDialog, setConfirmDialog] =
    useState<ConfirmDialogState | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (type: 'success' | 'error' | 'info', title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, title, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleAuthExpired = useCallback(() => {
    clearAccessToken();
    setToken(null);
    setNeedsAuth(true);
    setAuthNotice(
      'Sesi akses Google Sheets anda telah tamat. Sila log masuk semula untuk meneruskan.'
    );
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        setToken(accessToken);
        setNeedsAuth(false);
        setIsCheckingAuth(false);
      },
      () => {
        setUser(null);
        setToken(null);
        setNeedsAuth(true);
        setIsCheckingAuth(false);
      }
    );
    return unsubscribe;
  }, []);

  const syncAllSheetData = useCallback(
    async (activeConfig: SpreadsheetConfig, accessToken: string) => {
      setIsSyncing(true);
      setSyncError(null);
      try {
        const meta = await fetchSpreadsheetMetadata(
          activeConfig.spreadsheetId,
          accessToken
        );
        setTabs(meta.tabs);

        const commExists = meta.tabs.some(
          (t) => t.title === activeConfig.commissionTabName
        );
        const payerExists = meta.tabs.some(
          (t) => t.title === activeConfig.payerTabName
        );

        const [commRes, payerRes] = await Promise.all([
          commExists
            ? fetchCommissionRecords(
                activeConfig.spreadsheetId,
                activeConfig.commissionTabName,
                accessToken
              )
            : Promise.resolve({ records: [], rawHeaders: [] }),
          payerExists
            ? fetchPayerReceiptRecords(
                activeConfig.spreadsheetId,
                activeConfig.payerTabName,
                accessToken
              )
            : Promise.resolve({ records: [], rawHeaders: [] }),
        ]);

        setCommissions(commRes.records);
        setPayers(payerRes.records);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AuthExpiredError') {
          handleAuthExpired();
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memuatkan data daripada Google Sheets.';
        setSyncError(msg);
        pushToast('error', 'Ralat penyegerakan Google Sheets', msg);
      } finally {
        setIsSyncing(false);
      }
    },
    [handleAuthExpired, pushToast]
  );

  useEffect(() => {
    if (!needsAuth && token && config) {
      syncAllSheetData(config, token);
    }
  }, [needsAuth, token, config, syncAllSheetData]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        setUser(result.user);
        setToken(result.accessToken);
        setNeedsAuth(false);
      }
    } catch {
      setAuthNotice(
        'Log masuk dibatalkan atau disekat. Sila benarkan tetingkap pop-up dan cuba lagi.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setToken(null);
    setCommissions([]);
    setPayers([]);
    setNeedsAuth(true);
  };

  const handleSaveConfig = (
    nextConfig: SpreadsheetConfig,
    nextTabs: SheetTabInfo[]
  ) => {
    setConfig(nextConfig);
    setTabs(nextTabs);
    try {
      localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(nextConfig));
    } catch {
      // ignore storage error
    }
  };

  // --- CRUD Handlers ---
  const handleAddCommission = async (
    record: Omit<CommissionRecord, 'rowIndex'>
  ) => {
    if (!config || !token) return;
    try {
      await appendCommissionRecord(
        config.spreadsheetId,
        config.commissionTabName,
        record,
        token
      );

      if (config.enableAppsScriptMirror && config.appsScriptUrl) {
        await mirrorToAppsScript(config.appsScriptUrl, {
          type: 'KOMISYEN_AMIL',
          name: record.picName,
          category: record.category,
          location: record.location,
          amount: record.amount,
          baseCommission: record.baseCommission,
          receiptFee: record.receiptFee,
          totalCommission: record.totalCommission,
          notes: record.notes,
        });
      }

      pushToast(
        'success',
        'Rekod komisyen disimpan',
        `${record.picName} · Kutipan ${formatRM(record.amount)} (Komisyen ${formatRM(
          record.totalCommission
        )})`
      );
      await syncAllSheetData(config, token);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        handleAuthExpired();
        return;
      }
      pushToast(
        'error',
        'Gagal menyimpan rekod ke Google Sheets',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const handleAddPayer = async (
    record: Omit<PayerReceiptRecord, 'rowIndex'>,
    proofBase64?: string
  ) => {
    if (!config || !token) return;
    try {
      await appendPayerReceiptRecord(
        config.spreadsheetId,
        config.payerTabName,
        record,
        token
      );

      if (config.enableAppsScriptMirror && config.appsScriptUrl) {
        await mirrorToAppsScript(config.appsScriptUrl, {
          type: 'DATA_PEMBAYAR',
          timestamp: record.timestamp,
          nama: record.nama,
          alamat: record.alamat,
          noKp: record.noKp,
          email: record.email,
          noHp: record.noHp,
          jenisZakat: record.jenisZakat,
          pegawai: record.pegawai,
          jumlahBayaran: record.jumlahBayaran,
          buktiBayaran: proofBase64 || '',
          namaFail: record.namaFail,
        });
      }

      pushToast(
        'success',
        'Data pembayar disimpan & Resit dijana',
        `${record.receiptNo} · ${record.nama} (${formatRM(record.jumlahBayaran)})`
      );
      await syncAllSheetData(config, token);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        handleAuthExpired();
        return;
      }
      pushToast(
        'error',
        'Gagal menyimpan data pembayar',
        err instanceof Error ? err.message : undefined
      );
      throw err;
    }
  };

  const requestUpdateCommission = (updated: CommissionRecord) => {
    if (!config || !token) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Sahkan Kemaskini Rekod di Google Sheets?',
      description: `Anda akan menulis semula Baris #${updated.rowIndex} pada tab "${config.commissionTabName}".`,
      details: [
        `Pegawai: ${updated.picName}`,
        `Kategori & Lokasi: ${updated.category} · ${updated.location}`,
        `Kutipan: ${formatRM(updated.amount)} | Jumlah Komisyen: ${formatRM(
          updated.totalCommission
        )}`,
      ],
      confirmLabel: 'Sahkan & Kemaskini',
      variant: 'primary',
      onConfirm: async () => {
        try {
          await updateCommissionRecord(
            config.spreadsheetId,
            config.commissionTabName,
            updated,
            token
          );
          pushToast(
            'success',
            'Rekod berjaya dikemaskini',
            `Baris #${updated.rowIndex} pada ${config.commissionTabName}`
          );
          await syncAllSheetData(config, token);
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AuthExpiredError') {
            handleAuthExpired();
            return;
          }
          pushToast(
            'error',
            'Gagal mengemaskini baris Google Sheets',
            err instanceof Error ? err.message : undefined
          );
        }
      },
    });
  };

  const requestDeleteCommission = (record: CommissionRecord) => {
    if (!config || !token) return;
    const tabMeta = tabs.find((t) => t.title === config.commissionTabName);
    if (!tabMeta) {
      pushToast(
        'error',
        'Metadata tab tidak ditemui',
        'Sila klik Segerak semula sebelum memadam baris.'
      );
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: 'Padam Rekod daripada Google Sheets?',
      description: `Tindakan ini akan memadam Baris #${record.rowIndex} secara kekal daripada tab "${config.commissionTabName}".`,
      details: [
        `Pegawai: ${record.picName}`,
        `Kategori & Lokasi: ${record.category} · ${record.location}`,
        `Jumlah Kutipan: ${formatRM(record.amount)} | Komisyen: ${formatRM(
          record.totalCommission
        )}`,
      ],
      confirmLabel: 'Padam Kekal',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSheetRow(
            config.spreadsheetId,
            tabMeta.sheetId,
            record.rowIndex,
            token
          );
          pushToast(
            'success',
            'Baris telah dipadam daripada Google Sheets',
            `${record.picName} · ${formatRM(record.amount)}`
          );
          await syncAllSheetData(config, token);
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AuthExpiredError') {
            handleAuthExpired();
            return;
          }
          pushToast(
            'error',
            'Gagal memadam baris',
            err instanceof Error ? err.message : undefined
          );
        }
      },
    });
  };

  const requestUpdatePayer = (updated: PayerReceiptRecord) => {
    if (!config || !token) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Sahkan Kemaskini Data Pembayar?',
      description: `Anda akan mengemaskini Baris #${updated.rowIndex} pada tab "${config.payerTabName}" di Google Sheets.`,
      details: [
        `No. Resit: ${updated.receiptNo}`,
        `Pembayar: ${updated.nama} (${updated.jenisZakat})`,
        `Jumlah: ${formatRM(updated.jumlahBayaran)} | Status: ${updated.status}`,
      ],
      confirmLabel: 'Sahkan & Simpan',
      variant: 'primary',
      onConfirm: async () => {
        try {
          await updatePayerReceiptRecord(
            config.spreadsheetId,
            config.payerTabName,
            updated,
            token
          );
          pushToast(
            'success',
            'Data pembayar dikemaskini',
            `${updated.receiptNo} · Status: ${updated.status}`
          );
          await syncAllSheetData(config, token);
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AuthExpiredError') {
            handleAuthExpired();
            return;
          }
          pushToast(
            'error',
            'Gagal mengemaskini data pembayar',
            err instanceof Error ? err.message : undefined
          );
        }
      },
    });
  };

  const requestDeletePayer = (record: PayerReceiptRecord) => {
    if (!config || !token) return;
    const tabMeta = tabs.find((t) => t.title === config.payerTabName);
    if (!tabMeta) {
      pushToast(
        'error',
        'Metadata tab tidak ditemui',
        'Sila klik Segerak semula sebelum memadam baris.'
      );
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: 'Padam Rekod Pembayar & Resit Digital?',
      description: `Tindakan ini akan memadam Baris #${record.rowIndex} secara kekal daripada tab "${config.payerTabName}".`,
      details: [
        `No. Resit: ${record.receiptNo}`,
        `Nama Pembayar: ${record.nama}`,
        `Jumlah: ${formatRM(record.jumlahBayaran)} (${record.jenisZakat})`,
      ],
      confirmLabel: 'Padam Kekal',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSheetRow(
            config.spreadsheetId,
            tabMeta.sheetId,
            record.rowIndex,
            token
          );
          pushToast(
            'success',
            'Rekod pembayar telah dipadam',
            `${record.receiptNo} · ${record.nama}`
          );
          await syncAllSheetData(config, token);
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AuthExpiredError') {
            handleAuthExpired();
            return;
          }
          pushToast(
            'error',
            'Gagal memadam rekod pembayar',
            err instanceof Error ? err.message : undefined
          );
        }
      },
    });
  };

  const requestUpdateReceiptStatus = (
    receipt: PayerReceiptRecord,
    newStatus: ReceiptStatus,
    note: string
  ) => {
    requestUpdatePayer({
      ...receipt,
      status: newStatus,
      catatanPengesahan: note.trim(),
    });
  };

  // --- Render Auth Gate ---
  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
          <span>Menyemak sesi Google Workspace...</span>
        </div>
      </div>
    );
  }

  if (needsAuth || !token) {
    return (
      <SignedOutLanding
        onSignIn={handleLogin}
        isSigningIn={isLoggingIn}
        notice={authNotice}
      />
    );
  }

  const activeNavMeta =
    NAV_ITEMS.find((item) => item.id === activeNav) || NAV_ITEMS[0];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-200 px-6 py-5">
          <div className="font-display text-base font-bold tracking-tight text-slate-900">
            Sistem Rekod Amil
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{ORG_NAME}</p>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Navigasi Utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            const disabled = !config && item.id !== 'settings';
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => setActiveNav(item.id)}
                className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-slate-200 p-4">
          <a
            href={PORTAL_ZAKAT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-300 hover:text-emerald-800"
          >
            <span>Portal Zakat INSTAQLIM</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
          </a>

          {config && (
            <div className="px-1 text-xs text-slate-500">
              <div className="flex items-center gap-1.5 font-medium text-slate-700">
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span className="truncate">{config.spreadsheetTitle}</span>
              </div>
              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                {user?.email}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={handleSignOut}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log Keluar
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <div className="font-display text-base font-bold text-slate-900">
                  Sistem Rekod Amil
                </div>
                <p className="text-xs text-slate-500">{ORG_NAME}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 p-3">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.id;
                const disabled = !config && item.id !== 'settings';
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'text-slate-600 hover:bg-slate-100'
                    } disabled:opacity-40`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="space-y-2 border-t border-slate-200 p-4">
              <a
                href={PORTAL_ZAKAT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700"
              >
                <span>Portal Zakat INSTAQLIM</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                Log Keluar ({user?.email})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Buka menu navigasi"
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span className="hidden text-slate-400 sm:inline whitespace-nowrap">
                  {ORG_NAME}
                </span>
                <span className="hidden text-slate-300 sm:inline">/</span>
                <h1 className="truncate font-display text-sm font-semibold text-slate-900 sm:text-base">
                  {config
                    ? activeNavMeta.breadcrumb
                    : 'Sambungan Google Sheets'}
                </h1>
              </div>
            </div>

            {config && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPayerPrefill({ amount: '', officer: '' });
                    setPayerModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-800 whitespace-nowrap shrink-0"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Rekod Pembayar
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {syncError && config && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => syncAllSheetData(config, token)}
                className="font-semibold underline hover:text-red-950"
              >
                Cuba Semula
              </button>
            </div>
          )}

          {!config ? (
            <SheetSetupGate
              accessToken={token}
              initialConfig={config}
              onConfigured={(cfg, detectedTabs) => {
                handleSaveConfig(cfg, detectedTabs);
                setActiveNav('calculator');
              }}
              onAuthExpired={handleAuthExpired}
              onNotify={pushToast}
            />
          ) : activeNav === 'calculator' ? (
            <CalculatorView
              records={commissions}
              isLoading={isSyncing}
              onAddRecord={handleAddCommission}
              onRequestDelete={requestDeleteCommission}
              onOpenPayerModal={(amount, officer) => {
                setPayerPrefill({ amount, officer });
                setPayerModalOpen(true);
              }}
              onRefresh={() => syncAllSheetData(config, token)}
            />
          ) : activeNav === 'admin' ? (
            <AdminDashboardView
              config={config}
              commissions={commissions}
              payers={payers}
              isLoading={isSyncing}
              onRefresh={() => syncAllSheetData(config, token)}
              onRequestUpdateCommission={requestUpdateCommission}
              onRequestDeleteCommission={requestDeleteCommission}
              onRequestUpdatePayer={requestUpdatePayer}
              onRequestDeletePayer={requestDeletePayer}
              onOpenNewPayerModal={() => {
                setPayerPrefill({ amount: '', officer: '' });
                setPayerModalOpen(true);
              }}
            />
          ) : activeNav === 'analytics' ? (
            <AnalyticsView
              commissions={commissions}
              payers={payers}
              isLoading={isSyncing}
              onRefresh={() => syncAllSheetData(config, token)}
              onGoToCalculator={() => setActiveNav('calculator')}
            />
          ) : activeNav === 'receipts' ? (
            <ReceiptsView
              payers={payers}
              isLoading={isSyncing}
              onRefresh={() => syncAllSheetData(config, token)}
              onOpenNewPayerModal={() => {
                setPayerPrefill({ amount: '', officer: '' });
                setPayerModalOpen(true);
              }}
              onRequestUpdateReceiptStatus={requestUpdateReceiptStatus}
              onNotify={pushToast}
            />
          ) : (
            <SettingsView
              userEmail={user?.email || ''}
              userName={user?.displayName || ''}
              accessToken={token}
              config={config}
              tabs={tabs}
              onSaveConfig={(nextCfg, nextTabs) => {
                handleSaveConfig(nextCfg, nextTabs);
                syncAllSheetData(nextCfg, token);
              }}
              onSignOut={handleSignOut}
              onAuthExpired={handleAuthExpired}
              onNotify={pushToast}
            />
          )}
        </main>
      </div>

      {/* Overlays */}
      <PayerModal
        isOpen={payerModalOpen}
        initialAmount={payerPrefill.amount}
        initialOfficer={payerPrefill.officer}
        onClose={() => setPayerModalOpen(false)}
        onSavePayer={handleAddPayer}
        onNotify={pushToast}
      />

      <ConfirmDialog
        dialog={confirmDialog}
        onClose={() => setConfirmDialog(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
