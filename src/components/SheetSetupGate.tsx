import {
  ArrowRight,
  FileSpreadsheet,
  FolderPlus,
  Link2,
  Loader2,
} from 'lucide-react';
import { useState } from 'react';
import {
  AMIL_ACCOUNT_HEADERS,
  COMMISSION_HEADERS,
  DEFAULT_APPS_SCRIPT_URL,
  DEFAULT_COMMISSION_TAB,
  PAYER_HEADERS,
} from '../constants';
import {
  createAmilSpreadsheet,
  ensureTabExists,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
} from '../services/googleSheets';
import type { SheetTabInfo, SpreadsheetConfig } from '../types';

interface SheetSetupGateProps {
  accessToken: string;
  initialConfig: SpreadsheetConfig | null;
  onConfigured: (config: SpreadsheetConfig, tabs: SheetTabInfo[]) => void;
  onAuthExpired: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function SheetSetupGate({
  accessToken,
  initialConfig,
  onConfigured,
  onAuthExpired,
  onNotify,
}: SheetSetupGateProps) {
  const [urlInput, setUrlInput] = useState(initialConfig?.spreadsheetId || '');
  const [newSheetTitle, setNewSheetTitle] = useState(
    'Sistem Rekod Amil — YPJN INSTAQLIM'
  );
  const [isInspecting, setIsInspecting] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isSavingMap, setIsSavingMap] = useState(false);

  const [inspectedId, setInspectedId] = useState('');
  const [inspectedTitle, setInspectedTitle] = useState('');
  const [tabs, setTabs] = useState<SheetTabInfo[]>([]);
  const [commissionTab, setCommissionTab] = useState('');
  const [payerTab, setPayerTab] = useState('');
  const [amilTab, setAmilTab] = useState('');

  const handleInspect = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(urlInput);
    if (!id) {
      onNotify('error', 'URL atau ID server diperlukan');
      return;
    }

    setIsInspecting(true);
    try {
      const meta = await fetchSpreadsheetMetadata(id, accessToken);
      setInspectedId(id);
      setInspectedTitle(meta.title);
      setTabs(meta.tabs);

      const commMatch =
        meta.tabs.find(
          (t) =>
            t.title.trim().toLowerCase() ===
            DEFAULT_COMMISSION_TAB.toLowerCase()
        )?.title ||
        meta.tabs.find((t) => /komisyen|rekod|kutipan/i.test(t.title))?.title ||
        meta.tabs[0]?.title ||
        '';
      const payerMatch =
        meta.tabs.find((t) => /pembayar|resit|payer|zakat/i.test(t.title))?.title ||
        (meta.tabs.length > 1 ? meta.tabs[1].title : '__CREATE_PAYER__');
      const amilMatch =
        meta.tabs.find((t) => /akaun|pengguna|user|login/i.test(t.title))?.title ||
        '__CREATE_AMIL__';

      setCommissionTab(commMatch);
      setPayerTab(payerMatch);
      setAmilTab(amilMatch);
      onNotify(
        'success',
        'Server berjaya ditemui',
        `${meta.title} (${meta.tabs.length} jadual dikesan)`
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        onAuthExpired();
        return;
      }
      onNotify(
        'error',
        'Gagal mengakses server',
        err instanceof Error
          ? err.message
          : 'Pastikan URL/ID tepat dan akaun Google anda mempunyai akses suntingan.'
      );
    } finally {
      setIsInspecting(false);
    }
  };

  const handleConfirmMapping = async () => {
    if (!inspectedId || !commissionTab) return;
    setIsSavingMap(true);
    try {
      let currentTabs = tabs;
      let resolvedComm = commissionTab;
      let resolvedPayer = payerTab;
      let resolvedAmil = amilTab;

      if (resolvedComm === '__CREATE_COMM__') {
        resolvedComm = DEFAULT_COMMISSION_TAB;
        currentTabs = await ensureTabExists(
          inspectedId,
          resolvedComm,
          COMMISSION_HEADERS,
          currentTabs,
          accessToken
        );
      }

      if (resolvedPayer === '__CREATE_PAYER__') {
        resolvedPayer = 'DATA_PEMBAYAR';
        currentTabs = await ensureTabExists(
          inspectedId,
          resolvedPayer,
          PAYER_HEADERS,
          currentTabs,
          accessToken
        );
      }

      if (resolvedAmil === '__CREATE_AMIL__' || !resolvedAmil) {
        resolvedAmil = 'AKAUN_AMIL';
        currentTabs = await ensureTabExists(
          inspectedId,
          resolvedAmil,
          AMIL_ACCOUNT_HEADERS,
          currentTabs,
          accessToken
        );
      }

      onConfigured(
        {
          spreadsheetId: inspectedId,
          spreadsheetTitle: inspectedTitle,
          commissionTabName: resolvedComm,
          payerTabName: resolvedPayer,
          amilTabName: resolvedAmil,
          appsScriptUrl: initialConfig?.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL,
          enableAppsScriptMirror: initialConfig?.enableAppsScriptMirror ?? false,
        },
        currentTabs
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        onAuthExpired();
        return;
      }
      onNotify(
        'error',
        'Gagal melengkapkan tetapan tab',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setIsSavingMap(false);
    }
  };

  const handleCreateNew = async () => {
    setIsCreating(true);
    try {
      const created = await createAmilSpreadsheet(
        accessToken,
        newSheetTitle.trim() || 'Sistem Rekod Amil — YPJN INSTAQLIM'
      );
      onNotify(
        'success',
        'Server baharu berjaya dicipta',
        `Jadual ${DEFAULT_COMMISSION_TAB}, DATA_PEMBAYAR dan AKAUN_AMIL telah disediakan.`
      );
      onConfigured(
        {
          spreadsheetId: created.spreadsheetId,
          spreadsheetTitle: created.title,
          commissionTabName: DEFAULT_COMMISSION_TAB,
          payerTabName: 'DATA_PEMBAYAR',
          amilTabName: 'AKAUN_AMIL',
          appsScriptUrl: initialConfig?.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL,
          enableAppsScriptMirror: initialConfig?.enableAppsScriptMirror ?? false,
        },
        created.tabs
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        onAuthExpired();
        return;
      }
      onNotify(
        'error',
        'Gagal mencipta server baharu',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl py-6">
      <div className="mb-8">
        <p className="text-xs font-medium text-emerald-700">
          Langkah Sambungan Pangkalan Data Pentadbir
        </p>
        <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">
          Sambungkan Server Rekod Amil
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Sambungkan server sedia ada bagi mengakses keseluruhan
          rekod kutipan dan mengurus akaun amil, atau cipta server baharu yang
          dilengkapi 3 jadual piawai.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <Link2 className="h-5 w-5 text-emerald-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Sambung Server Sedia Ada
              </h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Tampal pautan penuh atau ID server anda. Sistem akan membaca
              senarai jadual sebenar secara automatik.
            </p>

            <form onSubmit={handleInspect} className="mt-5 space-y-3">
              <div>
                <label
                  htmlFor="sheet-url-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Pautan atau ID Server
                </label>
                <input
                  id="sheet-url-input"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="Masukkan URL atau ID server..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                />
              </div>
              <button
                type="submit"
                disabled={isInspecting || !urlInput.trim()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
              >
                {isInspecting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Memeriksa server...
                  </>
                ) : (
                  <>
                    <FileSpreadsheet className="h-4 w-4" />
                    Imbas Jadual Server
                  </>
                )}
              </button>
            </form>

            {inspectedId && tabs.length > 0 && (
              <div className="mt-5 space-y-3 border-t border-slate-200 pt-5">
                <div className="text-xs text-slate-600">
                  Server:{' '}
                  <span className="font-semibold text-slate-900">
                    {inspectedTitle}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Tab Rekod Komisyen Amil
                  </label>
                  <select
                    value={commissionTab}
                    onChange={(e) => setCommissionTab(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {tabs.map((t) => (
                      <option key={t.sheetId} value={t.title}>
                        {t.title}
                      </option>
                    ))}
                    <option value="__CREATE_COMM__">
                      + Cipta jadual baharu ({DEFAULT_COMMISSION_TAB})
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Tab Data Pembayar &amp; Resit Digital
                  </label>
                  <select
                    value={payerTab}
                    onChange={(e) => setPayerTab(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {tabs.map((t) => (
                      <option key={t.sheetId} value={t.title}>
                        {t.title}
                      </option>
                    ))}
                    <option value="__CREATE_PAYER__">
                      + Cipta tab baharu (DATA_PEMBAYAR)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Tab Pengesahan Akaun Amil
                  </label>
                  <select
                    value={amilTab}
                    onChange={(e) => setAmilTab(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {tabs.map((t) => (
                      <option key={t.sheetId} value={t.title}>
                        {t.title}
                      </option>
                    ))}
                    <option value="__CREATE_AMIL__">
                      + Cipta tab baharu (AKAUN_AMIL)
                    </option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmMapping}
                  disabled={isSavingMap}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                >
                  {isSavingMap ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Menyambung...
                    </>
                  ) : (
                    <>
                      Gunakan Server Ini
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <FolderPlus className="h-5 w-5 text-emerald-700" />
              <h3 className="text-base font-semibold text-slate-900">
                Cipta Server Baharu
              </h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Mulakan pangkalan data baharu terus di server anda lengkap
              dengan tiga jadual piawai:
            </p>

            <div className="mt-4 space-y-2 border-y border-slate-100 py-3.5 text-xs text-slate-700">
              <div className="flex items-center justify-between">
                <span className="font-mono font-medium text-slate-900">
                  {DEFAULT_COMMISSION_TAB}
                </span>
                <span className="text-slate-500">11 lajur kutipan &amp; komisyen</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-mono font-medium text-slate-900">
                  DATA_PEMBAYAR
                </span>
                <span className="text-slate-500">13 lajur pembayar &amp; resit</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-mono font-medium text-slate-900">
                  AKAUN_AMIL
                </span>
                <span className="text-slate-500">7 lajur akaun &amp; pengesahan amil</span>
              </div>
            </div>

            <div className="mt-4">
              <label
                htmlFor="new-sheet-title"
                className="block text-xs font-semibold text-slate-700"
              >
                Nama Server Baharu
              </label>
              <input
                id="new-sheet-title"
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleCreateNew}
            disabled={isCreating}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
          >
            {isCreating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Mencipta Server...
              </>
            ) : (
              <>
                <FolderPlus className="h-4 w-4" />
                Cipta &amp; Sambung Sekarang
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
