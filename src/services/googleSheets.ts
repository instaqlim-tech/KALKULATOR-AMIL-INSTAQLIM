import {
  AMIL_ACCOUNT_HEADERS,
  COMMISSION_HEADERS,
  DEFAULT_COMMISSION_TAB,
  DEFAULT_PAYER_EMAIL,
  PAYER_HEADERS,
} from '../constants';
import type {
  AmilAccount,
  AmilAccountStatus,
  CommissionRecord,
  PayerReceiptRecord,
  ReceiptStatus,
  SheetTabInfo,
} from '../types';
import {
  formatCommissionCancelCell,
  parseCommissionCancelCell,
} from '../utils/formatters';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export class AuthExpiredError extends Error {
  constructor(message = 'Sesi Google anda telah tamat. Sila log masuk semula.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return match[1];
  }
  return trimmed;
}

function escapeSheetTitle(title: string): string {
  return `'${title.replace(/'/g, "''")}'`;
}

async function sheetsFetch(
  url: string,
  accessToken: string,
  options: RequestInit = {}
) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }

  if (!res.ok) {
    let errorMessage = `Ralat server (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.error?.message) {
        errorMessage = errBody.error.message;
      }
    } catch {
      // ignore json parse failure
    }
    throw new Error(errorMessage);
  }

  return res.json();
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<{ title: string; tabs: SheetTabInfo[] }> {
  const url = `${SHEETS_API_BASE}/${encodeURIComponent(
    spreadsheetId
  )}?fields=properties.title,sheets.properties(sheetId,title,gridProperties)`;

  const data = await sheetsFetch(url, accessToken);
  const tabs: SheetTabInfo[] = (data.sheets || []).map(
    (s: {
      properties: {
        sheetId: number;
        title: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }) => ({
      sheetId: s.properties.sheetId,
      title: s.properties.title,
      rowCount: s.properties.gridProperties?.rowCount ?? 0,
      columnCount: s.properties.gridProperties?.columnCount ?? 0,
    })
  );

  return {
    title: data.properties?.title || 'Server Rekod Amil',
    tabs,
  };
}

export async function createAmilSpreadsheet(
  accessToken: string,
  customTitle = 'Sistem Rekod Amil — YPJN INSTAQLIM'
): Promise<{
  spreadsheetId: string;
  title: string;
  tabs: SheetTabInfo[];
}> {
  const created = await sheetsFetch(SHEETS_API_BASE, accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title: customTitle },
      sheets: [
        { properties: { title: DEFAULT_COMMISSION_TAB } },
        { properties: { title: 'DATA_PEMBAYAR' } },
        { properties: { title: 'AKAUN_AMIL' } },
      ],
    }),
  });

  const spreadsheetId: string = created.spreadsheetId;

  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          {
            range: `${escapeSheetTitle(DEFAULT_COMMISSION_TAB)}!A1:L1`,
            values: [COMMISSION_HEADERS],
          },
          {
            range: `${escapeSheetTitle('DATA_PEMBAYAR')}!A1:M1`,
            values: [PAYER_HEADERS],
          },
          {
            range: `${escapeSheetTitle('AKAUN_AMIL')}!A1:G1`,
            values: [AMIL_ACCOUNT_HEADERS],
          },
        ],
      }),
    }
  );

  const meta = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);
  return {
    spreadsheetId,
    title: meta.title,
    tabs: meta.tabs,
  };
}

export async function ensureTabExists(
  spreadsheetId: string,
  tabName: string,
  headers: string[],
  existingTabs: SheetTabInfo[],
  accessToken: string
): Promise<SheetTabInfo[]> {
  const exists = existingTabs.some((t) => t.title === tabName);
  if (!exists) {
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: [{ addSheet: { properties: { title: tabName } } }],
        }),
      }
    );
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(
        `${escapeSheetTitle(tabName)}!A1`
      )}?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [headers] }),
      }
    );
    const meta = await fetchSpreadsheetMetadata(spreadsheetId, accessToken);
    return meta.tabs;
  }
  return existingTabs;
}

function parseNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val !== 'string') return 0;
  const cleaned = val.replace(/[^0-9.-]+/g, '');
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function findColIndex(
  headers: string[],
  candidates: string[],
  fallback: number
): number {
  const normalized = headers.map(normalizeHeader);
  for (const cand of candidates) {
    const idx = normalized.findIndex((h) => h.includes(cand));
    if (idx !== -1) return idx;
  }
  return fallback;
}

function colIndexToLetter(zeroBasedIndex: number): string {
  let n = zeroBasedIndex + 1;
  let col = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col || 'A';
}

interface CommissionColMap {
  timestamp: number;
  picName: number;
  category: number;
  location: number;
  amount: number;
  baseCommission: number;
  receiptCount: number;
  receiptFee: number;
  isAdditionalData: number;
  totalCommission: number;
  notes: number;
  cancelStatus: number;
}

/**
 * Collision-free, header-aware column mapper for "Rekod Komisyen".
 * Handles legacy 9-column sheets, standard 11-column sheets, and custom column orders
 * without ever mapping two fields to the same column index.
 */
function resolveCommissionColumnMap(headers: string[]): CommissionColMap {
  const normalized = headers.map((h) => normalizeHeader(String(h || '')));
  const used = new Set<number>();

  const claim = (candidates: string[]): number => {
    for (const cand of candidates) {
      const idx = normalized.findIndex((h, i) => !used.has(i) && h === cand);
      if (idx !== -1) {
        used.add(idx);
        return idx;
      }
    }
    for (const cand of candidates) {
      const idx = normalized.findIndex((h, i) => !used.has(i) && h.includes(cand));
      if (idx !== -1) {
        used.add(idx);
        return idx;
      }
    }
    return -1;
  };

  // Claim most specific headers first to eliminate ambiguity (e.g. "Jumlah Komisyen" vs "Komisyen Asas")
  let totalCommission = claim([
    'jumlahkomisyenrm',
    'jumlahkomisyen',
    'jumlahkomisenrm',
    'jumlahkomisen',
    'totalcommission',
    'totalkomisyen',
    'jumkomisyen',
  ]);
  const baseCommission = claim([
    'komisyenasasrm',
    'komisyenasas',
    'komisenasas',
    'basecommission',
    'asas',
  ]);
  const receiptCount = claim([
    'bilanganresit',
    'bilresit',
    'receiptcount',
    'jumlahresit',
    'kuantitiresit',
  ]);
  const receiptFee = claim([
    'upahresitrm',
    'upahresit',
    'receiptfee',
    'feeresit',
    'upah',
  ]);
  const isAdditionalData = claim([
    'datatambahan',
    'additionaldata',
    'additional',
    'tambahan',
  ]);
  const category = claim([
    'kategorisumbangan',
    'kategori',
    'category',
    'kadar',
    'jenis',
  ]);
  let amount = claim([
    'jumlahkutipanrm',
    'jumlahkutipan',
    'kutipanrm',
    'kutipan',
    'amount',
    'jumlahsumbangan',
    'jumlahrm',
  ]);
  const timestamp = claim([
    'tarikhmasa',
    'tarikh',
    'timestamp',
    'masa',
    'date',
    'waktu',
  ]);
  const picName = claim([
    'namapegawaiamil',
    'namapegawai',
    'pegawai',
    'amil',
    'pic',
    'nama',
    'name',
  ]);
  const location = claim([
    'lokasipembayaran',
    'lokasi',
    'location',
    'kaunter',
  ]);
  const cancelStatus = claim([
    'statuspembatalan',
    'statusbatal',
    'statusrekod',
    'permohonanbatal',
    'cancelstatus',
    'deleterequest',
  ]);
  const notes = claim(['catatan', 'notes', 'nota', 'remark']);

  // Safe secondary fallbacks on remaining unused columns only
  if (totalCommission === -1) {
    totalCommission = claim(['komisyen', 'komisen', 'commission']);
  }
  if (amount === -1) {
    amount = claim(['jumlah', 'amaun']);
  }

  return {
    timestamp,
    picName,
    category,
    location,
    amount,
    baseCommission,
    receiptCount,
    receiptFee,
    isAdditionalData,
    totalCommission,
    notes,
    cancelStatus,
  };
}

function getCell(row: string[], idx: number): string {
  if (idx < 0 || idx >= row.length) return '';
  return String(row[idx] ?? '');
}

async function fetchAndEnsureCommissionHeaders(
  spreadsheetId: string,
  tabName: string,
  accessToken: string
): Promise<string[]> {
  const range = encodeURIComponent(`${escapeSheetTitle(tabName)}!A1:Z1`);
  const data = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    accessToken
  );
  const existing: string[] = (data.values?.[0] || []).map((v: unknown) =>
    String(v ?? '').trim()
  );

  // If the tab has no header row yet, initialize with canonical headers
  if (existing.length === 0 || existing.every((h) => !h)) {
    const endCol = colIndexToLetter(COMMISSION_HEADERS.length - 1);
    const writeRange = encodeURIComponent(
      `${escapeSheetTitle(tabName)}!A1:${endCol}1`
    );
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${writeRange}?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [COMMISSION_HEADERS] }),
      }
    );
    return [...COMMISSION_HEADERS];
  }

  // Non-destructively append any missing required columns to the right of existing headers
  // so legacy 9-column "Rekod Komisyen" tabs keep columns A:I completely untouched!
  const colMap = resolveCommissionColumnMap(existing);
  const missingHeaders: string[] = [];
  if (colMap.timestamp === -1) missingHeaders.push('Tarikh & Masa');
  if (colMap.picName === -1) missingHeaders.push('Nama Pegawai / Amil');
  if (colMap.category === -1) missingHeaders.push('Kategori Sumbangan');
  if (colMap.location === -1) missingHeaders.push('Lokasi Pembayaran');
  if (colMap.amount === -1) missingHeaders.push('Jumlah Kutipan (RM)');
  if (colMap.baseCommission === -1) missingHeaders.push('Komisyen Asas (RM)');
  if (colMap.receiptCount === -1) missingHeaders.push('Bilangan Resit');
  if (colMap.receiptFee === -1) missingHeaders.push('Upah Resit (RM)');
  if (colMap.isAdditionalData === -1) missingHeaders.push('Data Tambahan');
  if (colMap.totalCommission === -1) missingHeaders.push('Jumlah Komisyen (RM)');
  if (colMap.notes === -1) missingHeaders.push('Catatan');
  if (colMap.cancelStatus === -1) missingHeaders.push('Status Pembatalan');

  if (missingHeaders.length > 0) {
    const startCol = colIndexToLetter(existing.length);
    const endCol = colIndexToLetter(existing.length + missingHeaders.length - 1);
    const appendHeaderRange = encodeURIComponent(
      `${escapeSheetTitle(tabName)}!${startCol}1:${endCol}1`
    );
    await sheetsFetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(
        spreadsheetId
      )}/values/${appendHeaderRange}?valueInputOption=USER_ENTERED`,
      accessToken,
      {
        method: 'PUT',
        body: JSON.stringify({ values: [missingHeaders] }),
      }
    );
    return [...existing, ...missingHeaders];
  }

  return existing;
}

function buildCommissionRowForHeaders(
  record: Omit<CommissionRecord, 'rowIndex'>,
  headers: string[],
  existingRow: string[] = []
): (string | number)[] {
  const colMap = resolveCommissionColumnMap(headers);
  const width = Math.max(headers.length, existingRow.length);
  const row: (string | number)[] = Array.from({ length: width }, (_, i) =>
    existingRow[i] !== undefined ? existingRow[i] : ''
  );

  const setIfValid = (idx: number, val: string | number) => {
    if (idx >= 0 && idx < row.length) {
      row[idx] = val;
    }
  };

  setIfValid(colMap.timestamp, record.timestamp);
  setIfValid(colMap.picName, record.picName);
  setIfValid(colMap.category, record.category);
  setIfValid(colMap.location, record.location);
  setIfValid(colMap.amount, Number(record.amount.toFixed(2)));
  setIfValid(colMap.baseCommission, Number(record.baseCommission.toFixed(2)));
  setIfValid(colMap.receiptCount, record.receiptCount);
  setIfValid(colMap.receiptFee, Number(record.receiptFee.toFixed(2)));
  setIfValid(colMap.isAdditionalData, record.isAdditionalData ? 'Ya' : 'Tidak');
  setIfValid(colMap.totalCommission, Number(record.totalCommission.toFixed(2)));
  setIfValid(colMap.notes, record.notes);
  setIfValid(
    colMap.cancelStatus,
    formatCommissionCancelCell(
      record.deleteRequestStatus,
      record.deleteRequestReason,
      record.deleteRequestedBy
    )
  );

  return row;
}

export async function fetchCommissionRecords(
  spreadsheetId: string,
  tabName: string,
  accessToken: string
): Promise<{ records: CommissionRecord[]; rawHeaders: string[] }> {
  if (!tabName) return { records: [], rawHeaders: [] };
  const range = encodeURIComponent(`${escapeSheetTitle(tabName)}!A1:Z5000`);
  const data = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    accessToken
  );

  const values: string[][] = data.values || [];
  if (values.length === 0) {
    return { records: [], rawHeaders: [] };
  }

  const headers = values[0];
  const colMap = resolveCommissionColumnMap(headers);

  const records: CommissionRecord[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;

    const amount = parseNumber(getCell(row, colMap.amount));
    const baseCommission = parseNumber(getCell(row, colMap.baseCommission));
    const receiptFee = parseNumber(getCell(row, colMap.receiptFee));
    const rawTotalStr = getCell(row, colMap.totalCommission).trim();
    const totalCommission =
      rawTotalStr !== ''
        ? parseNumber(rawTotalStr)
        : Number((baseCommission + receiptFee).toFixed(2));

    const extraRaw = getCell(row, colMap.isAdditionalData).trim().toLowerCase();
    const isAdditionalData =
      extraRaw === 'ya' || extraRaw === 'true' || extraRaw === '1';

    let receiptCount =
      colMap.receiptCount >= 0
        ? Math.round(parseNumber(getCell(row, colMap.receiptCount)))
        : 0;
    // Legacy rows before "Bilangan Resit" column existed: infer count cleanly if receiptFee > 0
    if (receiptCount === 0 && receiptFee > 0 && colMap.receiptCount === -1) {
      receiptCount = Math.round(receiptFee / (isAdditionalData ? 1.5 : 0.5));
    }

    const cancelParsed = parseCommissionCancelCell(
      getCell(row, colMap.cancelStatus)
    );

    records.push({
      rowIndex: i + 1,
      timestamp: getCell(row, colMap.timestamp),
      picName: getCell(row, colMap.picName),
      category: getCell(row, colMap.category),
      location: getCell(row, colMap.location),
      amount,
      baseCommission,
      receiptCount,
      receiptFee,
      isAdditionalData,
      totalCommission,
      notes: getCell(row, colMap.notes),
      deleteRequestStatus: cancelParsed.deleteRequestStatus,
      deleteRequestReason: cancelParsed.deleteRequestReason,
      deleteRequestedBy: cancelParsed.deleteRequestedBy,
    });
  }

  return { records, rawHeaders: headers };
}

export async function fetchPayerReceiptRecords(
  spreadsheetId: string,
  tabName: string,
  accessToken: string
): Promise<{ records: PayerReceiptRecord[]; rawHeaders: string[] }> {
  if (!tabName) return { records: [], rawHeaders: [] };
  const range = encodeURIComponent(`${escapeSheetTitle(tabName)}!A1:Z5000`);
  const data = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    accessToken
  );

  const values: string[][] = data.values || [];
  if (values.length === 0) {
    return { records: [], rawHeaders: [] };
  }

  const headers = values[0];
  const idxReceiptNo = findColIndex(headers, ['noresit', 'receiptno', 'resit'], 0);
  const idxTimestamp = findColIndex(headers, ['tarikh', 'timestamp', 'masa', 'date'], 1);
  const idxNama = findColIndex(headers, ['namapenuh', 'nama', 'name'], 2);
  const idxKp = findColIndex(headers, ['nokp', 'ic', 'kp'], 3);
  const idxHp = findColIndex(headers, ['nohp', 'telefon', 'phone', 'hp'], 4);
  const idxAlamat = findColIndex(headers, ['alamat', 'address'], 5);
  const idxEmail = findColIndex(headers, ['email', 'emel'], 6);
  const idxZakat = findColIndex(headers, ['jeniszakat', 'zakat'], 7);
  const idxPegawai = findColIndex(headers, ['pegawai', 'amil', 'officer'], 8);
  const idxJumlah = findColIndex(headers, ['jumlahbayaran', 'jumlah', 'amount', 'bayaran'], 9);
  const idxFail = findColIndex(headers, ['namafail', 'bukti', 'fail', 'file'], 10);
  const idxStatus = findColIndex(headers, ['statusresit', 'status'], 11);
  const idxCatatan = findColIndex(headers, ['catatanpengesahan', 'catatan', 'notes'], 12);

  const validStatuses: ReceiptStatus[] = [
    'Notifikasi Dijana',
    'Disahkan',
    'Mohon Batal',
    'Dibatalkan',
  ];

  const records: PayerReceiptRecord[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;

    const rawStatus = String(row[idxStatus] || '').trim() as ReceiptStatus;
    const status: ReceiptStatus = validStatuses.includes(rawStatus)
      ? rawStatus
      : 'Notifikasi Dijana';

    const receiptNo =
      String(row[idxReceiptNo] || '').trim() || `IPIS-${String(i).padStart(4, '0')}`;

    records.push({
      rowIndex: i + 1,
      receiptNo,
      timestamp: String(row[idxTimestamp] || ''),
      nama: String(row[idxNama] || ''),
      noKp: String(row[idxKp] || ''),
      noHp: String(row[idxHp] || ''),
      alamat: String(row[idxAlamat] || ''),
      email: String(row[idxEmail] || DEFAULT_PAYER_EMAIL),
      jenisZakat: String(row[idxZakat] || ''),
      pegawai: String(row[idxPegawai] || ''),
      jumlahBayaran: parseNumber(row[idxJumlah]),
      namaFail: String(row[idxFail] || ''),
      status,
      catatanPengesahan: String(row[idxCatatan] || ''),
    });
  }

  return { records, rawHeaders: headers };
}

export async function fetchAmilAccounts(
  spreadsheetId: string,
  tabName: string,
  accessToken: string
): Promise<AmilAccount[]> {
  if (!tabName) return [];
  const range = encodeURIComponent(`${escapeSheetTitle(tabName)}!A1:G500`);
  const data = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${range}`,
    accessToken
  );

  const values: string[][] = data.values || [];
  if (values.length <= 1) return [];

  const validStatuses: AmilAccountStatus[] = [
    'Menunggu Pengesahan',
    'Disahkan',
    'Digantung',
  ];

  const accounts: AmilAccount[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (!row || !String(row[0] || '').trim()) continue;
    const rawStatus = String(row[4] || '').trim() as AmilAccountStatus;
    const status: AmilAccountStatus = validStatuses.includes(rawStatus)
      ? rawStatus
      : 'Menunggu Pengesahan';

    accounts.push({
      rowIndex: i + 1,
      username: String(row[0] || '').trim().toLowerCase(),
      picName: String(row[1] || '').trim(),
      salt: String(row[2] || '').trim(),
      passwordHash: String(row[3] || '').trim(),
      status,
      createdAt: String(row[5] || ''),
      verifiedBy: String(row[6] || ''),
    });
  }

  return accounts;
}

function payerToRow(
  record: Omit<PayerReceiptRecord, 'rowIndex'>
): (string | number)[] {
  return [
    record.receiptNo,
    record.timestamp,
    record.nama,
    record.noKp,
    record.noHp,
    record.alamat,
    record.email || DEFAULT_PAYER_EMAIL,
    record.jenisZakat,
    record.pegawai,
    Number(record.jumlahBayaran.toFixed(2)),
    record.namaFail,
    record.status,
    record.catatanPengesahan,
  ];
}

function amilAccountToRow(account: Omit<AmilAccount, 'rowIndex'>): string[] {
  return [
    account.username.trim().toLowerCase(),
    account.picName,
    account.salt,
    account.passwordHash,
    account.status,
    account.createdAt,
    account.verifiedBy,
  ];
}

export async function appendCommissionRecord(
  spreadsheetId: string,
  tabName: string,
  record: Omit<CommissionRecord, 'rowIndex'>,
  accessToken: string
): Promise<void> {
  const headers = await fetchAndEnsureCommissionHeaders(
    spreadsheetId,
    tabName,
    accessToken
  );
  const rowValues = buildCommissionRowForHeaders(record, headers);
  const endCol = colIndexToLetter(Math.max(0, rowValues.length - 1));
  const range = encodeURIComponent(`${escapeSheetTitle(tabName)}!A:${endCol}`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [rowValues],
      }),
    }
  );
}

export async function updateCommissionRecord(
  spreadsheetId: string,
  tabName: string,
  record: CommissionRecord,
  accessToken: string
): Promise<void> {
  const headers = await fetchAndEnsureCommissionHeaders(
    spreadsheetId,
    tabName,
    accessToken
  );
  // Read existing row first so any extra custom columns outside mapped fields remain intact
  const readRange = encodeURIComponent(
    `${escapeSheetTitle(tabName)}!A${record.rowIndex}:Z${record.rowIndex}`
  );
  const existingData = await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}/values/${readRange}`,
    accessToken
  );
  const existingRow: string[] = existingData.values?.[0] || [];
  const rowValues = buildCommissionRowForHeaders(record, headers, existingRow);
  const endCol = colIndexToLetter(Math.max(0, rowValues.length - 1));
  const range = encodeURIComponent(
    `${escapeSheetTitle(tabName)}!A${record.rowIndex}:${endCol}${record.rowIndex}`
  );
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [rowValues],
      }),
    }
  );
}

export async function appendPayerReceiptRecord(
  spreadsheetId: string,
  tabName: string,
  record: Omit<PayerReceiptRecord, 'rowIndex'>,
  accessToken: string
): Promise<void> {
  const range = encodeURIComponent(`${escapeSheetTitle(tabName)}!A:M`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [payerToRow(record)],
      }),
    }
  );
}

export async function updatePayerReceiptRecord(
  spreadsheetId: string,
  tabName: string,
  record: PayerReceiptRecord,
  accessToken: string
): Promise<void> {
  const range = encodeURIComponent(
    `${escapeSheetTitle(tabName)}!A${record.rowIndex}:M${record.rowIndex}`
  );
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [payerToRow(record)],
      }),
    }
  );
}

export async function appendAmilAccount(
  spreadsheetId: string,
  tabName: string,
  account: Omit<AmilAccount, 'rowIndex'>,
  accessToken: string
): Promise<void> {
  const range = encodeURIComponent(`${escapeSheetTitle(tabName)}!A:G`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [amilAccountToRow(account)],
      }),
    }
  );
}

export async function updateAmilAccount(
  spreadsheetId: string,
  tabName: string,
  account: AmilAccount,
  accessToken: string
): Promise<void> {
  const range = encodeURIComponent(
    `${escapeSheetTitle(tabName)}!A${account.rowIndex}:G${account.rowIndex}`
  );
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [amilAccountToRow(account)],
      }),
    }
  );
}

export async function deleteSheetRow(
  spreadsheetId: string,
  sheetId: number,
  rowIndex: number,
  accessToken: string
): Promise<void> {
  const startIndex = rowIndex - 1;
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId,
                dimension: 'ROWS',
                startIndex,
                endIndex: startIndex + 1,
              },
            },
          },
        ],
      }),
    }
  );
}

/** Optional backward-compatible mirror POST to legacy Google Apps Script Web App */
export async function mirrorToAppsScript(
  scriptUrl: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (!scriptUrl.trim()) return;
  try {
    const url = scriptUrl.includes('?')
      ? `${scriptUrl}&redirect=false`
      : `${scriptUrl}?redirect=false`;
    await fetch(url, {
      method: 'POST',
      body: JSON.stringify(payload),
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain' },
    });
  } catch (err) {
    console.warn('Apps Script mirror skipped:', err);
  }
}
