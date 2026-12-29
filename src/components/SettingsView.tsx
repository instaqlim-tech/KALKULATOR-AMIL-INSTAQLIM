import {
  ExternalLink,
  FileSpreadsheet,
  FolderPlus,
  Loader2,
  LogOut,
  RefreshCw,
  Save,
} from 'lucide-react';
import { useState } from 'react';
import { COMMISSION_HEADERS, PAYER_HEADERS } from '../constants';
import {
  createAmilSpreadsheet,
  ensureTabExists,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
} from '../services/googleSheets';
import type { SheetTabInfo, SpreadsheetConfig } from '../types';

interface SettingsViewProps {
  userEmail: string;
  userName: string;
  accessToken: string;
  config: SpreadsheetConfig;
  tabs: SheetTabInfo[];
  onSaveConfig: (next: SpreadsheetConfig, nextTabs: SheetTabInfo[]) => void;
  onSignOut: () => void;
  onAuthExpired: () => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function SettingsView({
  userEmail,
  userName,
  accessToken,
  config,
  tabs,
  onSaveConfig,
  onSignOut,
  onAuthExpired,
  onNotify,
}: SettingsViewProps) {
  const [sheetInput, setSheetInput] = useState(config.spreadsheetId);
  const [availableTabs, setAvailableTabs] = useState<SheetTabInfo[]>(tabs);
  const [sheetTitle, setSheetTitle] = useState(config.spreadsheetTitle);
  const [commissionTab, setCommissionTab] = useState(config.commissionTabName);
  const [payerTab, setPayerTab] = useState(config.payerTabName);
  const [appsScriptUrl, setAppsScriptUrl] = useState(config.appsScriptUrl);
  const [enableMirror, setEnableMirror] = useState(
    config.enableAppsScriptMirror
  );
  const [isChecking, setIsChecking] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const handleInspectSheet = async () => {
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      onNotify('error', 'Masukkan URL atau ID Google Sheet yang sah');
      return;
    }
    setIsChecking(true);
    try {
      const meta = await fetchSpreadsheetMetadata(id, accessToken);
      setSheetInput(id);
      setSheetTitle(meta.title);
      setAvailableTabs(meta.tabs);
      if (meta.tabs.length > 0) {
        if (!meta.tabs.some((t) => t.title === commissionTab)) {
          setCommissionTab(meta.tabs[0].title);
        }
        if (!meta.tabs.some((t) => t.title === payerTab)) {
          setPayerTab(meta.tabs[1]?.title || meta.tabs[0].title);
        }
      }
      onNotify(
        'success',
        'Metadata hamparan dikemaskini',
        `${meta.title} (${meta.tabs.length} tab ditemui)`
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        onAuthExpired();
        return;
      }
      onNotify(
        'error',
        'Gagal membaca Google Sheet',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setIsChecking(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = extractSpreadsheetId(sheetInput);
    if (!id) return;
    setIsSaving(true);
    try {
      let currentTabs = availableTabs;
      let nextComm = commissionTab;
      let nextPayer = payerTab;

      if (nextComm === '__CREATE_COMM__') {
        nextComm = 'KOMISYEN_AMIL';
        currentTabs = await ensureTabExists(
          id,
          nextComm,
          COMMISSION_HEADERS,
          currentTabs,
          accessToken
        );
      }
      if (nextPayer === '__CREATE_PAYER__') {
        nextPayer = 'DATA_PEMBAYAR';
        currentTabs = await ensureTabExists(
          id,
          nextPayer,
          PAYER_HEADERS,
          currentTabs,
          accessToken
        );
      }

      onSaveConfig(
        {
          spreadsheetId: id,
          spreadsheetTitle: sheetTitle,
          commissionTabName: nextComm,
          payerTabName: nextPayer,
          appsScriptUrl: appsScriptUrl.trim(),
          enableAppsScriptMirror: enableMirror,
        },
        currentTabs
      );
      onNotify('success', 'Tetapan Google Sheets berjaya disimpan');
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        onAuthExpired();
        return;
      }
      onNotify(
        'error',
        'Gagal menyimpan tetapan',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCreateFreshSheet = async () => {
    setIsCreating(true);
    try {
      const created = await createAmilSpreadsheet(accessToken);
      setSheetInput(created.spreadsheetId);
      setSheetTitle(created.title);
      setAvailableTabs(created.tabs);
      setCommissionTab('KOMISYEN_AMIL');
      setPayerTab('DATA_PEMBAYAR');
      onSaveConfig(
        {
          spreadsheetId: created.spreadsheetId,
          spreadsheetTitle: created.title,
          commissionTabName: 'KOMISYEN_AMIL',
          payerTabName: 'DATA_PEMBAYAR',
          appsScriptUrl: appsScriptUrl.trim(),
          enableAppsScriptMirror: enableMirror,
        },
        created.tabs
      );
      onNotify(
        'success',
        'Hamparan baharu berjaya dicipta dan disambungkan',
        created.title
      );
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AuthExpiredError') {
        onAuthExpired();
        return;
      }
      onNotify(
        'error',
        'Gagal mencipta Google Sheet baharu',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Connected Google Sheet Settings */}
      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700" />
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Sambungan Google Sheets
              </h2>
              <p className="text-xs text-slate-500">{sheetTitle}</p>
            </div>
          </div>

          <a
            href={`https://docs.google.com/spreadsheets/d/${config.spreadsheetId}/edit`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:text-emerald-800 whitespace-nowrap"
          >
            Buka Hamparan
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            ID atau URL Google Sheet
          </label>
          <div className="mt-1.5 flex gap-2">
            <input
              type="text"
              value={sheetInput}
              onChange={(e) => setSheetInput(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2 font-mono text-xs text-slate-900 focus:border-emerald-700 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleInspectSheet}
              disabled={isChecking}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isChecking ? 'animate-spin' : ''}`}
              />
              Imbas Tab
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Tab Komisyen Amil
            </label>
            <select
              value={commissionTab}
              onChange={(e) => setCommissionTab(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {availableTabs.map((t) => (
                <option key={t.sheetId} value={t.title}>
                  {t.title}
                </option>
              ))}
              <option value="__CREATE_COMM__">
                + Cipta tab KOMISYEN_AMIL
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Tab Data Pembayar &amp; Resit
            </label>
            <select
              value={payerTab}
              onChange={(e) => setPayerTab(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              {availableTabs.map((t) => (
                <option key={t.sheetId} value={t.title}>
                  {t.title}
                </option>
              ))}
              <option value="__CREATE_PAYER__">
                + Cipta tab DATA_PEMBAYAR
              </option>
            </select>
          </div>
        </div>

        {/* Optional Apps Script Legacy Mirror */}
        <div className="border-t border-slate-200 pt-5 space-y-3">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={enableMirror}
              onChange={(e) => setEnableMirror(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-emerald-700"
            />
            <div>
              <span className="block text-xs font-semibold text-slate-900">
                Aktifkan Penghantaran Cerminan Apps Script (Pilihan)
              </span>
              <span className="block text-xs text-slate-500">
                Turut menghantar salinan rekod baharu dan muat naik lampiran bukti
                ke URL Google Apps Script asal anda.
              </span>
            </div>
          </label>

          {enableMirror && (
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                URL Google Apps Script Web App
              </label>
              <input
                type="url"
                value={appsScriptUrl}
                onChange={(e) => setAppsScriptUrl(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
          <button
            type="button"
            onClick={handleCreateFreshSheet}
            disabled={isCreating}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {isCreating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FolderPlus className="h-3.5 w-3.5" />
            )}
            Cipta Google Sheet Baharu
          </button>

          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Simpan Tetapan
          </button>
        </div>
      </form>

      {/* Account Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Akaun Google Disambungkan
          </p>
          <p className="mt-1 text-sm font-semibold text-slate-900">
            {userName || userEmail}
          </p>
          <p className="text-xs text-slate-500">{userEmail}</p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap"
        >
          <LogOut className="h-3.5 w-3.5" />
          Log Keluar Akaun
        </button>
      </div>
    </div>
  );
}
