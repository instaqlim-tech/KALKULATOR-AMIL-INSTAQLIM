import {
  AMIL_ACCOUNT_HEADERS,
  COMMISSION_HEADERS,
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
    let errorMessage = `Ralat Google Sheets (${res.status})`;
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
    title: data.properties?.title || 'Hamparan Google Sheets',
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
        { properties: { title: 'KOMISYEN_AMIL' } },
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
            range: `${escapeSheetTitle('KOMISYEN_AMIL')}!A1:K1`,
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
  const idxTimestamp = findColIndex(headers, ['tarikh', 'timestamp', 'masa', 'date'], 0);
  const idxPic = findColIndex(headers, ['pegawai', 'amil', 'pic', 'name', 'nama'], 1);
  const idxCat = findColIndex(headers, ['kategori', 'category', 'kadar'], 2);
  const idxLoc = findColIndex(headers, ['lokasi', 'location', 'kaunter'], 3);
  const idxAmt = findColIndex(headers, ['kutipan', 'amount', 'jumlahkutipan'], 4);
  const idxBase = findColIndex(headers, ['komisyenasas', 'basecommission', 'asas'], 5);
  const idxRCount = findColIndex(headers, ['bilanganresit', 'receiptcount', 'bilresit'], 6);
  const idxRFee = findColIndex(headers, ['upahresit', 'receiptfee', 'upah'], 7);
  const idxExtra = findColIndex(headers, ['datatambahan', 'additional'], 8);
  const idxTotal = findColIndex(headers, ['jumlahkomisyen', 'totalcommission', 'komisyen'], 9);
  const idxNotes = findColIndex(headers, ['catatan', 'notes', 'nota'], 10);

  const records: CommissionRecord[] = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    if (!row || row.every((cell) => !String(cell || '').trim())) continue;

    const amount = parseNumber(row[idxAmt]);
    const baseCommission = parseNumber(row[idxBase]);
    const receiptFee = parseNumber(row[idxRFee]);
    const totalCommission =
      row[idxTotal] !== undefined && String(row[idxTotal]).trim() !== ''
        ? parseNumber(row[idxTotal])
        : baseCommission + receiptFee;
    const extraRaw = String(row[idxExtra] || '').toLowerCase();

    records.push({
      rowIndex: i + 1,
      timestamp: String(row[idxTimestamp] || ''),
      picName: String(row[idxPic] || ''),
      category: String(row[idxCat] || ''),
      location: String(row[idxLoc] || ''),
      amount,
      baseCommission,
      receiptCount: Math.round(parseNumber(row[idxRCount])),
      receiptFee,
      isAdditionalData: extraRaw === 'ya' || extraRaw === 'true' || extraRaw === '1',
      totalCommission,
      notes: String(row[idxNotes] || ''),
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

  const validStatuses: ReceiptStatus[] = ['Notifikasi Dijana', 'Disahkan', 'Dibatalkan'];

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

function commissionToRow(
  record: Omit<CommissionRecord, 'rowIndex'>
): (string | number)[] {
  return [
    record.timestamp,
    record.picName,
    record.category,
    record.location,
    Number(record.amount.toFixed(2)),
    Number(record.baseCommission.toFixed(2)),
    record.receiptCount,
    Number(record.receiptFee.toFixed(2)),
    record.isAdditionalData ? 'Ya' : 'Tidak',
    Number(record.totalCommission.toFixed(2)),
    record.notes,
  ];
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
  const range = encodeURIComponent(`${escapeSheetTitle(tabName)}!A:K`);
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [commissionToRow(record)],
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
  const range = encodeURIComponent(
    `${escapeSheetTitle(tabName)}!A${record.rowIndex}:K${record.rowIndex}`
  );
  await sheetsFetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(
      spreadsheetId
    )}/values/${range}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [commissionToRow(record)],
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
