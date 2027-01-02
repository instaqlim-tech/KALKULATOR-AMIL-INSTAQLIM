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
  ShieldCheck,
  Table2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AmilAccountsView } from './components/AmilAccountsView';
import { AnalyticsView } from './components/AnalyticsView';
import { CalculatorView } from './components/CalculatorView';
import {
  CancelRequestModal,
  type CancelRequestTarget,
} from './components/CancelRequestModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { PayerDirectoryView } from './components/PayerDirectoryView';
import { PayerModal } from './components/PayerModal';
import { ReceiptsView } from './components/ReceiptsView';
import { SettingsView } from './components/SettingsView';
import { SheetSetupGate } from './components/SheetSetupGate';
import { SignedOutLanding } from './components/SignedOutLanding';
import { ToastStack } from './components/ToastStack';
import {
  ADMIN_EMAIL,
  AMIL_ACCOUNT_HEADERS,
  AMIL_RECENT_LIMIT,
  DEFAULT_APPS_SCRIPT_URL,
  DEFAULT_COMMISSION_TAB,
  LEGACY_APPS_SCRIPT_URL,
  ORG_NAME,
  PORTAL_ZAKAT_URL,
  STORAGE_KEY_CONFIG,
} from './constants';
import {
  authenticateAmil,
  fetchAmilRecentRecords,
  loadSyncedAmilDirectory,
  requestAmilDeleteCommission,
  requestAmilDeletePayer,
  saveAmilRecentCache,
  saveSyncedAmilDirectory,
  submitAmilCommissionRecord,
  submitAmilPayerRecord,
  submitAmilRegistration,
} from './services/amilBridge';
import {
  clearAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/firebaseAuth';
import {
  appendAmilAccount,
  appendCommissionRecord,
  appendPayerReceiptRecord,
  deleteSheetRow,
  ensureTabExists,
  fetchAmilAccounts,
  fetchCommissionRecords,
  fetchPayerReceiptRecords,
  fetchSpreadsheetMetadata,
  mirrorToAppsScript,
  updateAmilAccount,
  updateCommissionRecord,
  updatePayerReceiptRecord,
} from './services/googleSheets';
import type {
  AmilAccount,
  AmilSession,
  CommissionRecord,
  ConfirmDialogState,
  NavSection,
  PayerReceiptRecord,
  ReceiptStatus,
  SheetTabInfo,
  SpreadsheetConfig,
  ToastMessage,
  UserRole,
} from './types';
import {
  appendPayerCancelNote,
  formatRM,
  stripPayerCancelNote,
} from './utils/formatters';

const LEGACY_STORAGE_KEY_CONFIG_V1 = 'amil_instaqlim_sheet_config_v1';

function loadSavedConfig(): SpreadsheetConfig | null {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY_CONFIG) ||
      localStorage.getItem(LEGACY_STORAGE_KEY_CONFIG_V1);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SpreadsheetConfig>;
    if (parsed?.spreadsheetId) {
      const migrated: SpreadsheetConfig = {
        spreadsheetId: parsed.spreadsheetId,
        spreadsheetTitle: parsed.spreadsheetTitle || 'Server Rekod Amil',
        commissionTabName: parsed.commissionTabName || DEFAULT_COMMISSION_TAB,
        payerTabName: parsed.payerTabName || 'DATA_PEMBAYAR',
        amilTabName: parsed.amilTabName || 'AKAUN_AMIL',
        appsScriptUrl:
          !parsed.appsScriptUrl ||
          parsed.appsScriptUrl.trim() === LEGACY_APPS_SCRIPT_URL
            ? DEFAULT_APPS_SCRIPT_URL
            : parsed.appsScriptUrl,
        enableAppsScriptMirror: Boolean(parsed.enableAppsScriptMirror),
      };
      localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(migrated));
      return migrated;
    }
    return null;
  } catch {
    return null;
  }
}

interface NavItemDef {
  id: NavSection;
  label: string;
  breadcrumb: string;
  icon: typeof Calculator;
}

const ADMIN_NAV_ITEMS: NavItemDef[] = [
  {
    id: 'calculator',
    label: 'Kalkulator & Rekod',
    breadcrumb: 'Dashboard Pentadbir · Kalkulator & Semua Rekod',
    icon: Calculator,
  },
  {
    id: 'admin',
    label: 'Papan Pemuka Pentadbir',
    breadcrumb: 'Dashboard Pentadbir · Data Penuh Server',
    icon: Table2,
  },
  {
    id: 'payer_directory',
    label: 'Data Pembayar',
    breadcrumb: 'Dashboard Pentadbir · Senarai Data Pembayar',
    icon: Users,
  },
  {
    id: 'amil_accounts',
    label: 'Akaun Amil',
    breadcrumb: 'Dashboard Pentadbir · Pengesahan Akaun Amil',
    icon: UserCheck,
  },
  {
    id: 'analytics',
    label: 'Analitik & Laporan',
    breadcrumb: 'Dashboard Pentadbir · Analitik & Laporan',
    icon: BarChart3,
  },
  {
    id: 'receipts',
    label: 'Resit Digital',
    breadcrumb: 'Dashboard Pentadbir · Pengurusan Resit Digital',
    icon: ReceiptText,
  },
  {
    id: 'settings',
    label: 'Tetapan Server',
    breadcrumb: 'Dashboard Pentadbir · Tetapan Server',
    icon: Settings,
  },
];

const AMIL_NAV_ITEMS: NavItemDef[] = [
  {
    id: 'calculator',
    label: 'Kalkulator Amil',
    breadcrumb: 'Dashboard Amil · Kalkulator & Rekod Terkini',
    icon: Calculator,
  },
  {
    id: 'admin',
    label: `Rekod Terkini (${AMIL_RECENT_LIMIT})`,
    breadcrumb: `Dashboard Amil · ${AMIL_RECENT_LIMIT} Rekod Terkini`,
    icon: Table2,
  },
  {
    id: 'analytics',
    label: 'Analitik Ringkas',
    breadcrumb: 'Dashboard Amil · Ringkasan Analitik',
    icon: BarChart3,
  },
  {
    id: 'receipts',
    label: 'Resit Digital',
    breadcrumb: 'Dashboard Amil · Resit Digital Pembayar',
    icon: ReceiptText,
  },
];

function isAuthorizedAdminEmail(email: string | null | undefined): boolean {
  return (email || '').trim().toLowerCase() === ADMIN_EMAIL.toLowerCase();
}

export default function App() {
  // Admin Google Workspace Auth state (in-memory access token)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingInAdmin, setIsLoggingInAdmin] = useState(false);

  // Appointed Amil Auth state (strictly in React memory; never persisted)
  const [amilSession, setAmilSession] = useState<AmilSession | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Sheet config & live data
  const [config, setConfig] = useState<SpreadsheetConfig | null>(() =>
    loadSavedConfig()
  );
  const [tabs, setTabs] = useState<SheetTabInfo[]>([]);
  const [commissions, setCommissions] = useState<CommissionRecord[]>([]);
  const [payers, setPayers] = useState<PayerReceiptRecord[]>([]);
  const [amilAccounts, setAmilAccounts] = useState<AmilAccount[]>([]);
  const [localPendingAmils, setLocalPendingAmils] = useState<AmilAccount[]>([]);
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
  const [cancelModalTarget, setCancelModalTarget] =
    useState<CancelRequestTarget | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const activeRole: UserRole | null =
    adminUser && token ? 'admin' : amilSession ? 'amil' : null;

  const activeScriptUrl = config?.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL;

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
    setAdminUser(null);
    setToken(null);
    setAuthNotice(
      'Sesi akses server pentadbir anda telah tamat. Sila log masuk semula untuk meneruskan.'
    );
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        if (!isAuthorizedAdminEmail(signedInUser.email)) {
          void logout();
          setAdminUser(null);
          setToken(null);
          setAuthNotice(
            `Akses Pentadbir hanya dibenarkan untuk akaun rasmi (${ADMIN_EMAIL}). Amil yang dilantik sila gunakan tab "Log Masuk Amil".`
          );
          setIsCheckingAuth(false);
          return;
        }
        setAdminUser(signedInUser);
        setToken(accessToken);
        setAmilSession(null);
        setIsCheckingAuth(false);
      },
      () => {
        setAdminUser(null);
        setToken(null);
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
        let currentTabs = meta.tabs;
        const amilTabName = activeConfig.amilTabName || 'AKAUN_AMIL';

        // Auto-create AKAUN_AMIL tab if not yet present on the connected sheet
        if (!currentTabs.some((t) => t.title === amilTabName)) {
          currentTabs = await ensureTabExists(
            activeConfig.spreadsheetId,
            amilTabName,
            AMIL_ACCOUNT_HEADERS,
            currentTabs,
            accessToken
          );
        }
        setTabs(currentTabs);

        // Unify onto "Rekod Komisyen" when available instead of legacy "KOMISYEN_AMIL"
        let resolvedCommissionTab = activeConfig.commissionTabName;
        const rekodKomisyenTab = currentTabs.find(
          (t) =>
            t.title.trim().toLowerCase() ===
            DEFAULT_COMMISSION_TAB.toLowerCase()
        );
        if (
          rekodKomisyenTab &&
          resolvedCommissionTab.trim().toLowerCase() === 'komisyen_amil'
        ) {
          resolvedCommissionTab = rekodKomisyenTab.title;
          const updatedConfig: SpreadsheetConfig = {
            ...activeConfig,
            commissionTabName: resolvedCommissionTab,
          };
          setConfig(updatedConfig);
          try {
            localStorage.setItem(
              STORAGE_KEY_CONFIG,
              JSON.stringify(updatedConfig)
            );
          } catch {
            // ignore storage error
          }
        }

        const commExists = currentTabs.some(
          (t) => t.title === resolvedCommissionTab
        );
        const payerExists = currentTabs.some(
          (t) => t.title === activeConfig.payerTabName
        );
        const amilExists = currentTabs.some((t) => t.title === amilTabName);

        const [commRes, payerRes, sheetAmils] = await Promise.all([
          commExists
            ? fetchCommissionRecords(
                activeConfig.spreadsheetId,
                resolvedCommissionTab,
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
          amilExists
            ? fetchAmilAccounts(
                activeConfig.spreadsheetId,
                amilTabName,
                accessToken
              )
            : Promise.resolve([]),
        ]);

        setCommissions(commRes.records);
        setPayers(payerRes.records);
        setAmilAccounts(sheetAmils);

        // Preserve any locally-registered pending accounts (rowIndex === 0) not yet in Sheet
        const localDir = loadSyncedAmilDirectory();
        const sheetUsernames = new Set(sheetAmils.map((a) => a.username));
        const unsyncedLocal = localDir.filter(
          (a) => a.rowIndex === 0 && !sheetUsernames.has(a.username)
        );
        setLocalPendingAmils(unsyncedLocal);

        // Keep same-device salted PBKDF2 cache & latest-20 cache up to date
        saveSyncedAmilDirectory([...sheetAmils, ...unsyncedLocal]);
        saveAmilRecentCache(commRes.records, payerRes.records);
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AuthExpiredError') {
          handleAuthExpired();
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal memuatkan data daripada server.';
        setSyncError(msg);
        pushToast('error', 'Ralat penyegerakan server', msg);
      } finally {
        setIsSyncing(false);
      }
    },
    [handleAuthExpired, pushToast]
  );

  const syncAmilRecentData = useCallback(
    async (session: AmilSession) => {
      setIsSyncing(true);
      setSyncError(null);
      try {
        const res = await fetchAmilRecentRecords(session, activeScriptUrl);
        setCommissions(res.commissions.slice(0, AMIL_RECENT_LIMIT));
        setPayers(res.payers.slice(0, AMIL_RECENT_LIMIT));
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Gagal menyegerak 20 rekod terkini.';
        setSyncError(msg);
      } finally {
        setIsSyncing(false);
      }
    },
    [activeScriptUrl]
  );

  useEffect(() => {
    if (activeRole === 'admin' && token && config) {
      syncAllSheetData(config, token);
    }
  }, [activeRole, token, config, syncAllSheetData]);

  // --- Auth Handlers ---
  const handleAdminGoogleSignIn = async () => {
    setIsLoggingInAdmin(true);
    setAuthNotice(null);
    try {
      const result = await googleSignIn();
      if (result) {
        if (!isAuthorizedAdminEmail(result.user.email)) {
          await logout();
          setAdminUser(null);
          setToken(null);
          setAuthNotice(
            `Akaun ${result.user.email || 'ini'} bukan Pentadbir rasmi. Hanya ${ADMIN_EMAIL} dibenarkan mengakses Dashboard Pentadbir.`
          );
          return;
        }
        setAdminUser(result.user);
        setToken(result.accessToken);
        setAmilSession(null);
        setActiveNav('calculator');
      }
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      const currentOrigin =
        typeof window !== 'undefined' ? window.location.origin : '';

      if (code === 'auth/permission-denied-on-the-service.') {
        setAuthNotice(
          `Akses Google Sign-In ditolak oleh sekatan Kunci API Google Cloud untuk domain "${currentOrigin}". Sila tambah "https://*.run.app/*" (atau "${currentOrigin}/*") ke senarai Website Restrictions pada Kunci API di Google Cloud Console → APIs & Services → Credentials.`
        );
      } else if (code === 'auth/unauthorized-domain') {
        setAuthNotice(
          `Domain "${window.location.hostname}" belum dibenarkan dalam Firebase Authentication → Settings → Authorized domains.`
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthNotice(
          'Tetingkap log masuk Google telah ditutup sebelum selesai. Sila cuba lagi.'
        );
      } else if (code === 'auth/popup-blocked') {
        setAuthNotice(
          'Tetingkap pop-up disekat oleh pelayar. Sila benarkan pop-up untuk laman ini dan cuba semula.'
        );
      } else {
        setAuthNotice(
          'Log masuk dibatalkan atau disekat. Sila benarkan tetingkap pop-up dan cuba lagi.'
        );
      }
    } finally {
      setIsLoggingInAdmin(false);
    }
  };

  const handleAmilLogin = async (username: string, password: string) => {
    setAuthNotice(null);
    const res = await authenticateAmil(username, password, activeScriptUrl);
    setAdminUser(null);
    setToken(null);
    setAmilSession(res.session);
    setCommissions(res.commissions.slice(0, AMIL_RECENT_LIMIT));
    setPayers(res.payers.slice(0, AMIL_RECENT_LIMIT));
    setActiveNav('calculator');
    pushToast(
      'success',
      `Selamat datang, ${res.session.picName}`,
      `Dashboard Amil · Had paparan ${AMIL_RECENT_LIMIT} rekod terkini.`
    );
  };

  const handleAmilRegister = async (
    username: string,
    picName: string,
    password: string
  ) => {
    await submitAmilRegistration({
      rawUsername: username,
      picName,
      password,
      scriptUrl: activeScriptUrl,
    });
  };

  const handleSignOut = async () => {
    if (activeRole === 'admin') {
      await logout();
    }
    setAdminUser(null);
    setToken(null);
    setAmilSession(null);
    setCommissions([]);
    setPayers([]);
    setAmilAccounts([]);
    setSyncError(null);
    setActiveNav('calculator');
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

  // --- Operational Record Handlers (Both Admin & Amil) ---
  const handleAddCommission = async (
    record: Omit<CommissionRecord, 'rowIndex'>
  ) => {
    if (activeRole === 'admin') {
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
            timestamp: record.timestamp,
            name: record.picName,
            category: record.category,
            location: record.location,
            amount: record.amount,
            baseCommission: record.baseCommission,
            receiptCount: record.receiptCount,
            receiptFee: record.receiptFee,
            isAdditionalData: record.isAdditionalData,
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
          'Gagal menyimpan rekod ke server',
          err instanceof Error ? err.message : undefined
        );
      }
      return;
    }

    if (activeRole === 'amil' && amilSession) {
      const liveSynced = await submitAmilCommissionRecord(
        record,
        activeScriptUrl
      );
      const nextRowIndex =
        commissions.reduce((max, r) => Math.max(max, r.rowIndex), 1) + 1;
      const optimistic: CommissionRecord = { ...record, rowIndex: nextRowIndex };
      const nextList = [optimistic, ...commissions].slice(0, AMIL_RECENT_LIMIT);
      setCommissions(nextList);
      saveAmilRecentCache(nextList, payers);

      pushToast(
        'success',
        'Rekod kutipan amil dihantar',
        `${record.picName} · Kutipan ${formatRM(record.amount)} (Komisyen ${formatRM(
          record.totalCommission
        )})`
      );
      if (liveSynced) {
        await syncAmilRecentData(amilSession);
      }
    }
  };

  const handleAddPayer = async (
    record: Omit<PayerReceiptRecord, 'rowIndex'>,
    proofBase64?: string
  ) => {
    if (activeRole === 'admin') {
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
            receiptNo: record.receiptNo,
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
            status: record.status,
            catatanPengesahan: record.catatanPengesahan,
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
      return;
    }

    if (activeRole === 'amil' && amilSession) {
      const liveSynced = await submitAmilPayerRecord(
        record,
        proofBase64 || '',
        activeScriptUrl
      );
      const nextRowIndex =
        payers.reduce((max, r) => Math.max(max, r.rowIndex), 1) + 1;
      const optimistic: PayerReceiptRecord = {
        ...record,
        rowIndex: nextRowIndex,
      };
      const nextPayers = [optimistic, ...payers].slice(0, AMIL_RECENT_LIMIT);
      setPayers(nextPayers);
      saveAmilRecentCache(commissions, nextPayers);

      pushToast(
        'success',
        'Data pembayar dihantar & Resit dijana',
        `${record.receiptNo} · ${record.nama} (${formatRM(record.jumlahBayaran)})`
      );
      if (liveSynced) {
        await syncAmilRecentData(amilSession);
      }
    }
  };

  // --- Registered User (Amil) Cancellation / Deletion Request Handler ---
  const handleSubmitCancelRequest = async (reason: string) => {
    if (!cancelModalTarget || activeRole !== 'amil' || !amilSession) return;
    const requestedBy = `${amilSession.picName} (@${amilSession.username})`;

    if (cancelModalTarget.kind === 'commission') {
      const targetRecord = cancelModalTarget.record;
      const res = await requestAmilDeleteCommission({
        session: amilSession,
        record: targetRecord,
        reason,
        scriptUrl: activeScriptUrl,
      });

      if (res.error) {
        pushToast('error', 'Permohonan batal gagal', res.error);
        return;
      }

      const nextCommissions = commissions.map((c) =>
        c.rowIndex === targetRecord.rowIndex &&
        c.timestamp === targetRecord.timestamp
          ? {
              ...c,
              deleteRequestStatus: 'Mohon Batal' as const,
              deleteRequestReason: reason,
              deleteRequestedBy: requestedBy,
            }
          : c
      );
      setCommissions(nextCommissions);
      saveAmilRecentCache(nextCommissions, payers);

      if (res.syncedLive) {
        pushToast(
          'success',
          'Permohonan batal / padam dihantar',
          'Rekod ditandakan merah dan menunggu pengesahan Pentadbir.'
        );
        await syncAmilRecentData(amilSession);
      } else {
        pushToast(
          'info',
          'Permohonan ditandakan pada paparan ini',
          'Pastikan Pentadbir telah mengemaskini skrip server (Code.gs v2.2) untuk penyegerakan automatik.'
        );
      }
      return;
    }

    const targetPayer = cancelModalTarget.record;
    const res = await requestAmilDeletePayer({
      session: amilSession,
      record: targetPayer,
      reason,
      scriptUrl: activeScriptUrl,
    });

    if (res.error) {
      pushToast('error', 'Permohonan batal gagal', res.error);
      return;
    }

    const nextPayers = payers.map((p) =>
      p.rowIndex === targetPayer.rowIndex &&
      p.receiptNo === targetPayer.receiptNo
        ? {
            ...p,
            status: 'Mohon Batal' as const,
            catatanPengesahan: appendPayerCancelNote(
              p.catatanPengesahan,
              requestedBy,
              reason
            ),
          }
        : p
    );
    setPayers(nextPayers);
    saveAmilRecentCache(commissions, nextPayers);

    if (res.syncedLive) {
      pushToast(
        'success',
        'Permohonan batal / padam dihantar',
        `${targetPayer.receiptNo} ditandakan merah dan menunggu pengesahan Pentadbir.`
      );
      await syncAmilRecentData(amilSession);
    } else {
      pushToast(
        'info',
        'Permohonan ditandakan pada paparan ini',
        'Pastikan Pentadbir telah mengemaskini skrip server (Code.gs v2.2) untuk penyegerakan automatik.'
      );
    }
  };

  // --- Admin-Only Mutation Handlers (All guarded by ConfirmDialog) ---
  const requestUpdateCommission = (updated: CommissionRecord) => {
    if (activeRole !== 'admin' || !config || !token) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Sahkan Kemaskini Rekod di Server?',
      description: `Anda akan menulis semula Baris #${updated.rowIndex} pada "${config.commissionTabName}".`,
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
            'Gagal mengemaskini rekod server',
            err instanceof Error ? err.message : undefined
          );
        }
      },
    });
  };

  const requestDeleteCommission = (record: CommissionRecord) => {
    if (activeRole !== 'admin' || !config || !token) return;
    const tabMeta = tabs.find((t) => t.title === config.commissionTabName);
    if (!tabMeta) {
      pushToast(
        'error',
        'Metadata jadual tidak ditemui',
        'Sila klik Segerak semula sebelum memadam baris.'
      );
      return;
    }

    const isUserRequest = record.deleteRequestStatus === 'Mohon Batal';
    const details = [
      `Pegawai: ${record.picName}`,
      `Kategori & Lokasi: ${record.category} · ${record.location}`,
      `Jumlah Kutipan: ${formatRM(record.amount)} | Komisyen: ${formatRM(
        record.totalCommission
      )}`,
    ];
    if (isUserRequest && record.deleteRequestReason) {
      details.push(`Sebab Permohonan: ${record.deleteRequestReason}`);
    }
    if (isUserRequest && record.deleteRequestedBy) {
      details.push(`Dimohon Oleh: ${record.deleteRequestedBy}`);
    }

    setConfirmDialog({
      isOpen: true,
      title: isUserRequest
        ? 'Sahkan Permohonan Batal & Padam Rekod?'
        : 'Padam Rekod daripada Server?',
      description: isUserRequest
        ? `Anda akan meluluskan permohonan pembatalan dan memadam Baris #${record.rowIndex} secara kekal daripada "${config.commissionTabName}".`
        : `Tindakan ini akan memadam Baris #${record.rowIndex} secara kekal daripada "${config.commissionTabName}".`,
      details,
      confirmLabel: isUserRequest ? 'Sahkan & Padam Kekal' : 'Padam Kekal',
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
            isUserRequest
              ? 'Permohonan batal disahkan & rekod dipadam'
              : 'Rekod telah dipadam daripada server',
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

  const requestRejectDeleteCommission = (record: CommissionRecord) => {
    if (activeRole !== 'admin' || !config || !token) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Tolak Permohonan Batal & Kekalkan Rekod?',
      description: `Status permohonan batal pada Baris #${record.rowIndex} akan dibersihkan dan rekod akan dikekalkan seperti biasa.`,
      details: [
        `Pegawai: ${record.picName}`,
        `Kutipan: ${formatRM(record.amount)} | Komisyen: ${formatRM(
          record.totalCommission
        )}`,
        ...(record.deleteRequestReason
          ? [`Sebab Permohonan: ${record.deleteRequestReason}`]
          : []),
      ],
      confirmLabel: 'Tolak & Kekalkan',
      variant: 'primary',
      onConfirm: async () => {
        try {
          await updateCommissionRecord(
            config.spreadsheetId,
            config.commissionTabName,
            {
              ...record,
              deleteRequestStatus: '',
              deleteRequestReason: '',
              deleteRequestedBy: '',
            },
            token
          );
          pushToast(
            'success',
            'Permohonan batal ditolak',
            `Rekod Baris #${record.rowIndex} dikekalkan sebagai aktif.`
          );
          await syncAllSheetData(config, token);
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AuthExpiredError') {
            handleAuthExpired();
            return;
          }
          pushToast(
            'error',
            'Gagal menolak permohonan batal',
            err instanceof Error ? err.message : undefined
          );
        }
      },
    });
  };

  const requestUpdatePayer = (updated: PayerReceiptRecord) => {
    if (activeRole !== 'admin' || !config || !token) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Sahkan Kemaskini Data Pembayar?',
      description: `Anda akan mengemaskini Baris #${updated.rowIndex} pada "${config.payerTabName}" di server.`,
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
    if (activeRole !== 'admin' || !config || !token) return;
    const tabMeta = tabs.find((t) => t.title === config.payerTabName);
    if (!tabMeta) {
      pushToast(
        'error',
        'Metadata tab tidak ditemui',
        'Sila klik Segerak semula sebelum memadam baris.'
      );
      return;
    }

    const isUserRequest = record.status === 'Mohon Batal';
    const details = [
      `No. Resit: ${record.receiptNo}`,
      `Nama Pembayar: ${record.nama}`,
      `Jumlah: ${formatRM(record.jumlahBayaran)} (${record.jenisZakat})`,
    ];
    if (isUserRequest && record.catatanPengesahan) {
      details.push(`Permohonan: ${record.catatanPengesahan}`);
    }

    setConfirmDialog({
      isOpen: true,
      title: isUserRequest
        ? 'Sahkan Permohonan Batal & Padam Rekod Pembayar?'
        : 'Padam Rekod Pembayar & Resit Digital?',
      description: isUserRequest
        ? `Anda akan meluluskan permohonan pembatalan dan memadam Baris #${record.rowIndex} secara kekal daripada tab "${config.payerTabName}".`
        : `Tindakan ini akan memadam Baris #${record.rowIndex} secara kekal daripada tab "${config.payerTabName}".`,
      details,
      confirmLabel: isUserRequest ? 'Sahkan & Padam Kekal' : 'Padam Kekal',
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
            isUserRequest
              ? 'Permohonan batal disahkan & rekod pembayar dipadam'
              : 'Rekod pembayar telah dipadam',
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

  const requestRejectDeletePayer = (record: PayerReceiptRecord) => {
    if (activeRole !== 'admin' || !config || !token) return;
    setConfirmDialog({
      isOpen: true,
      title: 'Tolak Permohonan Batal Rekod Pembayar?',
      description: `Status resit ${record.receiptNo} akan dipulihkan kepada "Notifikasi Dijana" dan rekod pembayar akan dikekalkan.`,
      details: [
        `No. Resit: ${record.receiptNo}`,
        `Nama Pembayar: ${record.nama}`,
        `Jumlah: ${formatRM(record.jumlahBayaran)}`,
      ],
      confirmLabel: 'Tolak & Kekalkan',
      variant: 'primary',
      onConfirm: async () => {
        try {
          await updatePayerReceiptRecord(
            config.spreadsheetId,
            config.payerTabName,
            {
              ...record,
              status: 'Notifikasi Dijana',
              catatanPengesahan: stripPayerCancelNote(record.catatanPengesahan),
            },
            token
          );
          pushToast(
            'success',
            'Permohonan batal ditolak',
            `Rekod ${record.receiptNo} dipulihkan dan dikekalkan.`
          );
          await syncAllSheetData(config, token);
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AuthExpiredError') {
            handleAuthExpired();
            return;
          }
          pushToast(
            'error',
            'Gagal memulihkan rekod pembayar',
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

  // --- Admin-Only Amil Account Management Handlers ---
  const handleCreateAmilAccount = async (
    account: Omit<AmilAccount, 'rowIndex'>
  ) => {
    if (activeRole !== 'admin' || !config || !token) return;
    const amilTab = config.amilTabName || 'AKAUN_AMIL';
    try {
      await appendAmilAccount(config.spreadsheetId, amilTab, account, token);
      pushToast(
        'success',
        'Akaun amil berjaya didaftarkan',
        `@${account.username} · ${account.picName} (${account.status})`
      );
      await syncAllSheetData(config, token);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        handleAuthExpired();
        return;
      }
      pushToast(
        'error',
        'Gagal menyimpan akaun amil',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const requestUpdateAmilAccount = (
    updated: AmilAccount,
    summaryLabel: string
  ) => {
    if (activeRole !== 'admin' || !config || !token) return;
    const amilTab = config.amilTabName || 'AKAUN_AMIL';
    setConfirmDialog({
      isOpen: true,
      title: 'Sahkan Kemaskini Akaun Amil?',
      description: `Anda akan mengemaskini Baris #${updated.rowIndex} pada "${amilTab}" di server.`,
      details: [
        summaryLabel,
        `Pegawai: ${updated.picName} (@${updated.username})`,
        `Status Baharu: ${updated.status}`,
      ],
      confirmLabel: 'Sahkan & Simpan',
      variant: 'primary',
      onConfirm: async () => {
        try {
          await updateAmilAccount(
            config.spreadsheetId,
            amilTab,
            updated,
            token
          );
          pushToast(
            'success',
            'Akaun amil dikemaskini',
            `@${updated.username} · ${updated.status}`
          );
          await syncAllSheetData(config, token);
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AuthExpiredError') {
            handleAuthExpired();
            return;
          }
          pushToast(
            'error',
            'Gagal mengemaskini akaun amil',
            err instanceof Error ? err.message : undefined
          );
        }
      },
    });
  };

  const requestDeleteAmilAccount = (account: AmilAccount) => {
    if (activeRole !== 'admin' || !config || !token) return;
    const amilTab = config.amilTabName || 'AKAUN_AMIL';
    const tabMeta = tabs.find((t) => t.title === amilTab);
    if (!tabMeta) {
      pushToast(
        'error',
        'Metadata jadual AKAUN_AMIL tidak ditemui',
        'Sila klik Segerak semula sebelum memadam baris.'
      );
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: 'Padam Akaun Amil daripada Server?',
      description: `Tindakan ini akan memadam Baris #${account.rowIndex} secara kekal daripada "${amilTab}".`,
      details: [
        `Username: @${account.username}`,
        `Pegawai: ${account.picName}`,
        `Status Semasa: ${account.status}`,
      ],
      confirmLabel: 'Padam Akaun',
      variant: 'danger',
      onConfirm: async () => {
        try {
          await deleteSheetRow(
            config.spreadsheetId,
            tabMeta.sheetId,
            account.rowIndex,
            token
          );
          pushToast(
            'success',
            'Akaun amil telah dipadam',
            `@${account.username} · ${account.picName}`
          );
          await syncAllSheetData(config, token);
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AuthExpiredError') {
            handleAuthExpired();
            return;
          }
          pushToast(
            'error',
            'Gagal memadam akaun amil',
            err instanceof Error ? err.message : undefined
          );
        }
      },
    });
  };

  const handleImportLocalAccount = async (
    account: AmilAccount,
    approveNow: boolean
  ) => {
    if (activeRole !== 'admin' || !config || !token) return;
    const amilTab = config.amilTabName || 'AKAUN_AMIL';
    try {
      await appendAmilAccount(
        config.spreadsheetId,
        amilTab,
        {
          username: account.username,
          picName: account.picName,
          salt: account.salt,
          passwordHash: account.passwordHash,
          status: approveNow ? 'Disahkan' : 'Menunggu Pengesahan',
          createdAt: account.createdAt || new Date().toISOString(),
          verifiedBy: approveNow ? ADMIN_EMAIL : '',
        },
        token
      );
      pushToast(
        'success',
        'Akaun amil disimpan & disahkan di server',
        `@${account.username} · ${account.picName}`
      );
      await syncAllSheetData(config, token);
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        handleAuthExpired();
        return;
      }
      pushToast(
        'error',
        'Gagal mengimport akaun amil',
        err instanceof Error ? err.message : undefined
      );
    }
  };

  const pendingAmilCount = useMemo(
    () =>
      amilAccounts.filter((a) => a.status === 'Menunggu Pengesahan').length +
      localPendingAmils.length,
    [amilAccounts, localPendingAmils]
  );

  const pendingDeleteCount = useMemo(
    () =>
      commissions.filter((c) => c.deleteRequestStatus === 'Mohon Batal')
        .length + payers.filter((p) => p.status === 'Mohon Batal').length,
    [commissions, payers]
  );

  // --- Render Auth Gate ---
  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex items-center gap-3 text-sm font-medium text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
          <span>Menyemak sesi akses sistem...</span>
        </div>
      </div>
    );
  }

  if (!activeRole) {
    return (
      <>
        <SignedOutLanding
          onAdminGoogleSignIn={handleAdminGoogleSignIn}
          isSigningInAdmin={isLoggingInAdmin}
          onAmilLogin={handleAmilLogin}
          onAmilRegister={handleAmilRegister}
          notice={authNotice}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const isAdmin = activeRole === 'admin';
  const navItems = isAdmin ? ADMIN_NAV_ITEMS : AMIL_NAV_ITEMS;
  const activeNavMeta =
    navItems.find((item) => item.id === activeNav) || navItems[0];

  const handleRefreshActive = () => {
    if (isAdmin && config && token) {
      syncAllSheetData(config, token);
    } else if (amilSession) {
      syncAmilRecentData(amilSession);
    }
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-200 px-6 py-5">
          <div className="flex items-center gap-2">
            {isAdmin && (
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" />
            )}
            <div className="font-display text-base font-bold tracking-tight text-slate-900">
              {isAdmin ? 'Dashboard Pentadbir' : 'Dashboard Amil'}
            </div>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Sistem Rekod Amil · {ORG_NAME}
          </p>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Navigasi Utama">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeNav === item.id;
            const disabled = isAdmin && !config && item.id !== 'settings';
            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                onClick={() => setActiveNav(item.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-emerald-50 text-emerald-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                } disabled:cursor-not-allowed disabled:opacity-40`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isActive ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'amil_accounts' && pendingAmilCount > 0 && (
                  <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                    {pendingAmilCount}
                  </span>
                )}
                {item.id === 'admin' && isAdmin && pendingDeleteCount > 0 && (
                  <span
                    title="Permohonan batal / padam menunggu pengesahan"
                    className="font-mono text-xs font-semibold text-red-600 tabular-nums"
                  >
                    {pendingDeleteCount}
                  </span>
                )}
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

          {isAdmin ? (
            <div className="px-1 text-xs text-slate-500">
              {config && (
                <div className="flex items-center gap-1.5 font-medium text-slate-700">
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                  <span className="truncate">{config.spreadsheetTitle}</span>
                </div>
              )}
              <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                {adminUser?.email}
              </p>
            </div>
          ) : (
            amilSession && (
              <div className="px-1 text-xs text-slate-500">
                <p className="truncate font-semibold text-slate-800">
                  {amilSession.picName}
                </p>
                <p className="mt-0.5 truncate font-mono text-[11px] text-slate-500">
                  @{amilSession.username} · Disahkan
                </p>
              </div>
            )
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
                  {isAdmin ? 'Dashboard Pentadbir' : 'Dashboard Amil'}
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
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.id;
                const disabled = isAdmin && !config && item.id !== 'settings';
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setActiveNav(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium ${
                      isActive
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'text-slate-600 hover:bg-slate-100'
                    } disabled:opacity-40`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'amil_accounts' && pendingAmilCount > 0 && (
                      <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
                        {pendingAmilCount}
                      </span>
                    )}
                    {item.id === 'admin' && isAdmin && pendingDeleteCount > 0 && (
                      <span className="font-mono text-xs font-semibold text-red-600 tabular-nums">
                        {pendingDeleteCount}
                      </span>
                    )}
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
                Log Keluar (
                {isAdmin ? adminUser?.email : `@${amilSession?.username}`})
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
                  {isAdmin && !config
                    ? 'Sambungan Server'
                    : activeNavMeta.breadcrumb}
                </h1>
              </div>
            </div>

            {(!isAdmin || config) && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setPayerPrefill({
                      amount: '',
                      officer: amilSession?.picName || '',
                    });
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
          {syncError && (!isAdmin || config) && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={handleRefreshActive}
                className="font-semibold underline hover:text-red-950"
              >
                Cuba Semula
              </button>
            </div>
          )}

          {isAdmin && !config && token ? (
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
              role={activeRole}
              defaultOfficer={amilSession?.picName || ''}
              records={commissions}
              isLoading={isSyncing}
              onAddRecord={handleAddCommission}
              onRequestDelete={isAdmin ? requestDeleteCommission : undefined}
              onRejectDelete={
                isAdmin ? requestRejectDeleteCommission : undefined
              }
              onRequestCancelCommission={
                !isAdmin
                  ? (rec) =>
                      setCancelModalTarget({ kind: 'commission', record: rec })
                  : undefined
              }
              onOpenPayerModal={(amount, officer) => {
                setPayerPrefill({
                  amount,
                  officer: officer || amilSession?.picName || '',
                });
                setPayerModalOpen(true);
              }}
              onRefresh={handleRefreshActive}
            />
          ) : activeNav === 'admin' ? (
            <AdminDashboardView
              role={activeRole}
              config={config}
              commissions={commissions}
              payers={payers}
              isLoading={isSyncing}
              onRefresh={handleRefreshActive}
              onRequestUpdateCommission={
                isAdmin ? requestUpdateCommission : undefined
              }
              onRequestDeleteCommission={
                isAdmin ? requestDeleteCommission : undefined
              }
              onRejectDeleteCommission={
                isAdmin ? requestRejectDeleteCommission : undefined
              }
              onRequestCancelCommission={
                !isAdmin
                  ? (rec) =>
                      setCancelModalTarget({ kind: 'commission', record: rec })
                  : undefined
              }
              onRequestUpdatePayer={isAdmin ? requestUpdatePayer : undefined}
              onRequestDeletePayer={isAdmin ? requestDeletePayer : undefined}
              onRejectDeletePayer={
                isAdmin ? requestRejectDeletePayer : undefined
              }
              onRequestCancelPayer={
                !isAdmin
                  ? (rec) =>
                      setCancelModalTarget({ kind: 'payer', record: rec })
                  : undefined
              }
              onOpenNewPayerModal={() => {
                setPayerPrefill({
                  amount: '',
                  officer: amilSession?.picName || '',
                });
                setPayerModalOpen(true);
              }}
            />
          ) : activeNav === 'payer_directory' && isAdmin && config ? (
            <PayerDirectoryView
              payers={payers}
              payerTabName={config.payerTabName}
              isLoading={isSyncing}
              onRefresh={handleRefreshActive}
            />
          ) : activeNav === 'amil_accounts' && isAdmin && config ? (
            <AmilAccountsView
              accounts={amilAccounts}
              localPendingAccounts={localPendingAmils}
              amilTabName={config.amilTabName || 'AKAUN_AMIL'}
              isLoading={isSyncing}
              onRefresh={handleRefreshActive}
              onCreateAccount={handleCreateAmilAccount}
              onRequestUpdateAccount={requestUpdateAmilAccount}
              onRequestDeleteAccount={requestDeleteAmilAccount}
              onImportLocalAccount={handleImportLocalAccount}
              onNotify={pushToast}
            />
          ) : activeNav === 'analytics' ? (
            <AnalyticsView
              role={activeRole}
              commissions={commissions}
              payers={payers}
              isLoading={isSyncing}
              onRefresh={handleRefreshActive}
              onGoToCalculator={() => setActiveNav('calculator')}
            />
          ) : activeNav === 'receipts' ? (
            <ReceiptsView
              role={activeRole}
              payers={payers}
              isLoading={isSyncing}
              onRefresh={handleRefreshActive}
              onOpenNewPayerModal={() => {
                setPayerPrefill({
                  amount: '',
                  officer: amilSession?.picName || '',
                });
                setPayerModalOpen(true);
              }}
              onRequestUpdateReceiptStatus={
                isAdmin ? requestUpdateReceiptStatus : undefined
              }
              onRequestCancelPayer={
                !isAdmin
                  ? (rec) =>
                      setCancelModalTarget({ kind: 'payer', record: rec })
                  : undefined
              }
              onApproveDeletePayer={isAdmin ? requestDeletePayer : undefined}
              onRejectDeletePayer={
                isAdmin ? requestRejectDeletePayer : undefined
              }
              onNotify={pushToast}
            />
          ) : isAdmin && config && token ? (
            <SettingsView
              userEmail={adminUser?.email || ''}
              userName={adminUser?.displayName || ''}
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
          ) : null}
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

      <CancelRequestModal
        target={cancelModalTarget}
        onClose={() => setCancelModalTarget(null)}
        onSubmit={handleSubmitCancelRequest}
      />

      <ConfirmDialog
        dialog={confirmDialog}
        onClose={() => setConfirmDialog(null)}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
