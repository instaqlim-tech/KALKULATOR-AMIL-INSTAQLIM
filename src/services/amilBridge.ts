import {
  ADMIN_EMAIL,
  AMIL_RECENT_LIMIT,
  DEFAULT_APPS_SCRIPT_URL,
  STORAGE_KEY_AMIL_DIRECTORY,
  STORAGE_KEY_AMIL_RECENT_CACHE,
} from '../constants';
import type {
  AmilAccount,
  AmilSession,
  CommissionRecord,
  PayerReceiptRecord,
} from '../types';
import {
  generateSaltHex,
  hashPasswordPBKDF2,
  normalizeUsername,
  verifyPasswordPBKDF2,
} from '../utils/authCrypto';

interface CachedRecentData {
  commissions: CommissionRecord[];
  payers: PayerReceiptRecord[];
  updatedAt: string;
}

export function saveSyncedAmilDirectory(accounts: AmilAccount[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_AMIL_DIRECTORY, JSON.stringify(accounts));
  } catch {
    // ignore storage errors
  }
}

export function loadSyncedAmilDirectory(): AmilAccount[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AMIL_DIRECTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAmilRecentCache(
  commissions: CommissionRecord[],
  payers: PayerReceiptRecord[]
): void {
  try {
    const trimmedComm = [...commissions]
      .sort((a, b) => b.rowIndex - a.rowIndex)
      .slice(0, AMIL_RECENT_LIMIT);
    const trimmedPayers = [...payers]
      .sort((a, b) => b.rowIndex - a.rowIndex)
      .slice(0, AMIL_RECENT_LIMIT);
    const payload: CachedRecentData = {
      commissions: trimmedComm,
      payers: trimmedPayers,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEY_AMIL_RECENT_CACHE, JSON.stringify(payload));
  } catch {
    // ignore storage errors
  }
}

export function loadAmilRecentCache(): CachedRecentData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AMIL_RECENT_CACHE);
    if (!raw) {
      return { commissions: [], payers: [], updatedAt: '' };
    }
    const parsed = JSON.parse(raw) as CachedRecentData;
    return {
      commissions: Array.isArray(parsed.commissions)
        ? parsed.commissions.slice(0, AMIL_RECENT_LIMIT)
        : [],
      payers: Array.isArray(parsed.payers)
        ? parsed.payers.slice(0, AMIL_RECENT_LIMIT)
        : [],
      updatedAt: parsed.updatedAt || '',
    };
  } catch {
    return { commissions: [], payers: [], updatedAt: '' };
  }
}

async function callAppsScriptJson(
  scriptUrl: string,
  payload: Record<string, unknown>
): Promise<Record<string, unknown> | null> {
  const target = (scriptUrl || DEFAULT_APPS_SCRIPT_URL).trim();
  if (!target) return null;
  try {
    // Using text/plain avoids CORS preflight while allowing Apps Script JSON response reading
    const res = await fetch(target, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    const text = await res.text();
    const json = JSON.parse(text);
    if (json && typeof json === 'object') {
      return json as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Authenticates an appointed Amil via username & password.
 * 1) First tries live Google Apps Script bridge (cross-device verification against AKAUN_AMIL tab).
 * 2) Falls back to Admin-synced salted PBKDF2 cache on the same device if Apps Script bridge isn't updated yet.
 */
export async function authenticateAmil(
  rawUsername: string,
  password: string,
  scriptUrl: string
): Promise<{
  session: AmilSession;
  commissions: CommissionRecord[];
  payers: PayerReceiptRecord[];
}> {
  const username = normalizeUsername(rawUsername);
  if (!username || !password) {
    throw new Error('Sila masukkan nama pengguna (username) dan kata laluan.');
  }

  // Attempt 1: Live Google Apps Script verification (works across all devices)
  const saltResp = await callAppsScriptJson(scriptUrl, {
    type: 'AMIL_GET_SALT',
    username,
  });

  if (saltResp && saltResp.bridgeVersion) {
    if (!saltResp.found) {
      throw new Error(
        'Akaun tidak ditemui. Sila daftar atau hubungi pentadbir untuk pengesahan.'
      );
    }
    if (saltResp.status === 'Menunggu Pengesahan') {
      throw new Error(
        `Akaun anda masih menunggu pengesahan pentadbir (${ADMIN_EMAIL}).`
      );
    }
    if (saltResp.status === 'Digantung') {
      throw new Error(
        `Akaun anda telah digantung. Sila hubungi pentadbir (${ADMIN_EMAIL}).`
      );
    }

    const salt = String(saltResp.salt || '');
    const passwordHash = await hashPasswordPBKDF2(password, salt);
    const loginResp = await callAppsScriptJson(scriptUrl, {
      type: 'AMIL_LOGIN',
      username,
      passwordHash,
      limit: AMIL_RECENT_LIMIT,
    });

    if (!loginResp || !loginResp.ok) {
      throw new Error(
        String(
          loginResp?.error ||
            'Nama pengguna atau kata laluan tidak tepat, atau akaun belum disahkan.'
        )
      );
    }

    const amilObj = loginResp.amil as {
      username: string;
      picName: string;
      status: 'Disahkan';
      verifiedBy: string;
    };
    const commissions = Array.isArray(loginResp.commissions)
      ? (loginResp.commissions as CommissionRecord[]).slice(0, AMIL_RECENT_LIMIT)
      : [];
    const payers = Array.isArray(loginResp.payers)
      ? (loginResp.payers as PayerReceiptRecord[]).slice(0, AMIL_RECENT_LIMIT)
      : [];

    saveAmilRecentCache(commissions, payers);
    return {
      session: {
        username: amilObj.username,
        picName: amilObj.picName,
        status: 'Disahkan',
        verifiedBy: amilObj.verifiedBy || ADMIN_EMAIL,
        source: 'apps_script',
      },
      commissions,
      payers,
    };
  }

  // Attempt 2: Admin-synced local salted PBKDF2 directory (same counter device)
  const directory = loadSyncedAmilDirectory();
  const matched = directory.find((a) => a.username === username);
  if (!matched) {
    throw new Error(
      'Akaun tidak ditemui. Jika anda di peranti baharu, pastikan Pentadbir telah mengaktifkan skrip Apps Script (Code.gs) dan mengesahkan akaun anda.'
    );
  }
  if (matched.status === 'Menunggu Pengesahan') {
    throw new Error(
      `Akaun "${matched.username}" masih menunggu pengesahan pentadbir (${ADMIN_EMAIL}).`
    );
  }
  if (matched.status === 'Digantung') {
    throw new Error(
      `Akaun "${matched.username}" telah digantung oleh pentadbir.`
    );
  }

  const valid = await verifyPasswordPBKDF2(
    password,
    matched.salt,
    matched.passwordHash
  );
  if (!valid) {
    throw new Error('Kata laluan tidak tepat. Sila cuba semula.');
  }

  const cached = loadAmilRecentCache();
  return {
    session: {
      username: matched.username,
      picName: matched.picName,
      status: 'Disahkan',
      verifiedBy: matched.verifiedBy || ADMIN_EMAIL,
      source: 'synced_cache',
    },
    commissions: cached.commissions.slice(0, AMIL_RECENT_LIMIT),
    payers: cached.payers.slice(0, AMIL_RECENT_LIMIT),
  };
}

/**
 * Registers a new Amil account request with status "Menunggu Pengesahan"
 * so Admin (ideahead1430@gmail.com) can review and verify it.
 */
export async function submitAmilRegistration(params: {
  rawUsername: string;
  picName: string;
  password: string;
  scriptUrl: string;
}): Promise<{ username: string; syncedLive: boolean }> {
  const username = normalizeUsername(params.rawUsername);
  if (username.length < 3) {
    throw new Error('Username mestilah sekurang-kurangnya 3 aksara (huruf/nombor).');
  }
  if (!params.picName) {
    throw new Error('Sila pilih Nama Pegawai / Amil yang dilantik.');
  }
  if (params.password.length < 6) {
    throw new Error('Kata laluan mestilah sekurang-kurangnya 6 aksara.');
  }

  const salt = generateSaltHex(16);
  const passwordHash = await hashPasswordPBKDF2(params.password, salt);
  const createdAt = new Date().toISOString();

  const liveResp = await callAppsScriptJson(params.scriptUrl, {
    type: 'AMIL_REGISTER',
    username,
    picName: params.picName,
    salt,
    passwordHash,
    createdAt,
  });

  if (liveResp && liveResp.bridgeVersion) {
    if (!liveResp.ok) {
      throw new Error(String(liveResp.error || 'Pendaftaran gagal.'));
    }
    return { username, syncedLive: true };
  }

  // Store pending request in local directory cache if Apps Script bridge isn't updated yet
  const existing = loadSyncedAmilDirectory();
  if (existing.some((a) => a.username === username)) {
    throw new Error('Username tersebut sudah didaftarkan.');
  }
  existing.push({
    rowIndex: 0,
    username,
    picName: params.picName,
    salt,
    passwordHash,
    status: 'Menunggu Pengesahan',
    createdAt,
    verifiedBy: '',
  });
  saveSyncedAmilDirectory(existing);
  return { username, syncedLive: false };
}

export async function fetchAmilRecentRecords(
  session: AmilSession,
  scriptUrl: string
): Promise<{ commissions: CommissionRecord[]; payers: PayerReceiptRecord[] }> {
  const resp = await callAppsScriptJson(scriptUrl, {
    type: 'AMIL_GET_RECENT',
    username: session.username,
    limit: AMIL_RECENT_LIMIT,
  });

  if (resp && resp.ok && resp.bridgeVersion) {
    const commissions = Array.isArray(resp.commissions)
      ? (resp.commissions as CommissionRecord[]).slice(0, AMIL_RECENT_LIMIT)
      : [];
    const payers = Array.isArray(resp.payers)
      ? (resp.payers as PayerReceiptRecord[]).slice(0, AMIL_RECENT_LIMIT)
      : [];
    saveAmilRecentCache(commissions, payers);
    return { commissions, payers };
  }

  const cached = loadAmilRecentCache();
  return {
    commissions: cached.commissions.slice(0, AMIL_RECENT_LIMIT),
    payers: cached.payers.slice(0, AMIL_RECENT_LIMIT),
  };
}

export async function submitAmilCommissionRecord(
  record: Omit<CommissionRecord, 'rowIndex'>,
  scriptUrl: string
): Promise<boolean> {
  const resp = await callAppsScriptJson(scriptUrl, {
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

  if (resp && resp.ok) {
    return true;
  }

  // Fallback no-cors POST for legacy Apps Script deployments
  try {
    const target = (scriptUrl || DEFAULT_APPS_SCRIPT_URL).trim();
    if (target) {
      const url = target.includes('?')
        ? `${target}&redirect=false`
        : `${target}?redirect=false`;
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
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
        }),
      });
    }
  } catch {
    // ignore
  }
  return false;
}

export async function submitAmilPayerRecord(
  record: Omit<PayerReceiptRecord, 'rowIndex'>,
  proofBase64: string,
  scriptUrl: string
): Promise<boolean> {
  const resp = await callAppsScriptJson(scriptUrl, {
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

  if (resp && resp.ok) {
    return true;
  }

  try {
    const target = (scriptUrl || DEFAULT_APPS_SCRIPT_URL).trim();
    if (target) {
      const url = target.includes('?')
        ? `${target}&redirect=false`
        : `${target}?redirect=false`;
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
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
        }),
      });
    }
  } catch {
    // ignore
  }
  return false;
}

export async function requestAmilDeleteCommission(params: {
  session: AmilSession;
  record: CommissionRecord;
  reason: string;
  scriptUrl: string;
}): Promise<{ syncedLive: boolean; error?: string }> {
  const resp = await callAppsScriptJson(params.scriptUrl, {
    type: 'REQUEST_DELETE_COMMISSION',
    username: params.session.username,
    picName: params.session.picName,
    rowIndex: params.record.rowIndex,
    timestamp: params.record.timestamp,
    recordPicName: params.record.picName,
    amount: params.record.amount,
    reason: params.reason.trim(),
  });

  if (resp && resp.bridgeVersion) {
    if (resp.ok) {
      return { syncedLive: true };
    }
    return {
      syncedLive: false,
      error: String(resp.error || 'Gagal menghantar permohonan batal ke server.'),
    };
  }

  return { syncedLive: false };
}

export async function requestAmilDeletePayer(params: {
  session: AmilSession;
  record: PayerReceiptRecord;
  reason: string;
  scriptUrl: string;
}): Promise<{ syncedLive: boolean; error?: string }> {
  const resp = await callAppsScriptJson(params.scriptUrl, {
    type: 'REQUEST_DELETE_PAYER',
    username: params.session.username,
    picName: params.session.picName,
    rowIndex: params.record.rowIndex,
    receiptNo: params.record.receiptNo,
    timestamp: params.record.timestamp,
    reason: params.reason.trim(),
  });

  if (resp && resp.bridgeVersion) {
    if (resp.ok) {
      return { syncedLive: true };
    }
    return {
      syncedLive: false,
      error: String(resp.error || 'Gagal menghantar permohonan batal ke server.'),
    };
  }

  return { syncedLive: false };
}

export const APPS_SCRIPT_BRIDGE_CODE = `// Tampal kod ini ke Extensions -> Apps Script pada Google Sheet anda
// Kemudian klik Deploy -> Manage deployments -> Edit -> New version (atau New deployment -> Web app -> Execute as: Me -> Who has access: Anyone)
const BRIDGE_VERSION = "2.2";
const COMMISSION_TAB_NAME = "Rekod Komisyen";
const DEFAULT_COMMISSION_HEADERS = [
  "Tarikh & Masa","Nama Pegawai / Amil","Kategori Sumbangan","Lokasi Pembayaran",
  "Jumlah Kutipan (RM)","Komisyen Asas (RM)","Bilangan Resit","Upah Resit (RM)",
  "Data Tambahan","Jumlah Komisyen (RM)","Catatan","Status Pembatalan"
];

function doPost(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const p = JSON.parse(e.postData.contents || "{}");

    const commSheet = getOrCreateCaseInsensitive_(ss, COMMISSION_TAB_NAME, DEFAULT_COMMISSION_HEADERS);
    const payerSheet = getOrCreateCaseInsensitive_(ss, "DATA_PEMBAYAR", [
      "No Resit","Tarikh & Masa","Nama Penuh","No KP","No HP","Alamat","Email",
      "Jenis Zakat","Pegawai Bertugas","Jumlah Bayaran (RM)","Bukti / Nama Fail",
      "Status Resit","Catatan Pengesahan"
    ]);
    const amilSheet = getOrCreateCaseInsensitive_(ss, "AKAUN_AMIL", [
      "Username","Nama Pegawai / Amil","Salt","Hash Kata Laluan",
      "Status Akaun","Tarikh Daftar","Disahkan Oleh"
    ]);

    if (p.type === "AMIL_GET_SALT") {
      const acc = findAmil_(amilSheet, p.username);
      if (!acc) return jsonOut_({ ok: false, found: false, bridgeVersion: BRIDGE_VERSION });
      return jsonOut_({
        ok: true, found: true, salt: acc.salt, status: acc.status, bridgeVersion: BRIDGE_VERSION
      });
    }

    if (p.type === "AMIL_LOGIN") {
      const acc = findAmil_(amilSheet, p.username);
      if (!acc || acc.status !== "Disahkan" || acc.passwordHash !== String(p.passwordHash || "")) {
        return jsonOut_({ ok: false, error: "Username atau kata laluan tidak sah, atau akaun belum disahkan.", bridgeVersion: BRIDGE_VERSION });
      }
      const limit = Math.min(20, Math.max(1, Number(p.limit) || 20));
      return jsonOut_({
        ok: true,
        bridgeVersion: BRIDGE_VERSION,
        amil: { username: acc.username, picName: acc.picName, status: acc.status, verifiedBy: acc.verifiedBy },
        commissions: readLatestCommissions_(commSheet, limit),
        payers: readLatestPayers_(payerSheet, limit)
      });
    }

    if (p.type === "AMIL_REGISTER") {
      const uname = String(p.username || "").trim().toLowerCase();
      if (!uname || !p.picName || !p.salt || !p.passwordHash) {
        return jsonOut_({ ok: false, error: "Maklumat pendaftaran tidak lengkap.", bridgeVersion: BRIDGE_VERSION });
      }
      if (findAmil_(amilSheet, uname)) {
        return jsonOut_({ ok: false, error: "Username sudah didaftarkan.", bridgeVersion: BRIDGE_VERSION });
      }
      amilSheet.appendRow([uname, p.picName, p.salt, p.passwordHash, "Menunggu Pengesahan", p.createdAt || new Date().toISOString(), ""]);
      return jsonOut_({ ok: true, bridgeVersion: BRIDGE_VERSION });
    }

    if (p.type === "AMIL_GET_RECENT") {
      const acc = findAmil_(amilSheet, p.username);
      if (!acc || acc.status !== "Disahkan") {
        return jsonOut_({ ok: false, error: "Akses tidak dibenarkan.", bridgeVersion: BRIDGE_VERSION });
      }
      const limit = Math.min(20, Math.max(1, Number(p.limit) || 20));
      return jsonOut_({
        ok: true,
        bridgeVersion: BRIDGE_VERSION,
        commissions: readLatestCommissions_(commSheet, limit),
        payers: readLatestPayers_(payerSheet, limit)
      });
    }

    if (p.type === "KOMISYEN_AMIL" || p.type === "REKOD_KOMISYEN") {
      const headers = ensureCommissionHeaders_(commSheet);
      const row = buildCommissionRow_(headers, p);
      commSheet.appendRow(row);
      return jsonOut_({ ok: true, bridgeVersion: BRIDGE_VERSION });
    }

    if (p.type === "DATA_PEMBAYAR") {
      payerSheet.appendRow([
        p.receiptNo || ("IPIS-" + Date.now()), p.timestamp || new Date().toISOString(),
        p.nama, p.noKp, p.noHp, p.alamat || "", p.email || "amil.instaqlim@gmail.com",
        p.jenisZakat, p.pegawai, Number(p.jumlahBayaran) || 0, p.namaFail || "",
        p.status || "Notifikasi Dijana", p.catatanPengesahan || ""
      ]);
      return jsonOut_({ ok: true, bridgeVersion: BRIDGE_VERSION });
    }

    if (p.type === "REQUEST_DELETE_COMMISSION") {
      const acc = findAmil_(amilSheet, p.username);
      if (!acc || acc.status !== "Disahkan") {
        return jsonOut_({ ok: false, error: "Akses tidak dibenarkan.", bridgeVersion: BRIDGE_VERSION });
      }
      const headers = ensureCommissionHeaders_(commSheet);
      const map = resolveCommissionCols_(headers);
      const rows = commSheet.getDataRange().getValues();
      const targetRow = findCommissionTargetRow_(rows, map, p);
      if (targetRow === -1) {
        return jsonOut_({ ok: false, error: "Rekod tidak ditemui di server.", bridgeVersion: BRIDGE_VERSION });
      }
      const reason = String(p.reason || "Kesilapan pengisian data").trim();
      const requestedBy = (acc.picName || p.picName || "") + " (@" + acc.username + ")";
      const cellText = "Mohon Batal | Sebab: " + reason + " | Oleh: " + requestedBy;
      commSheet.getRange(targetRow, map.cancelStatus + 1).setValue(cellText);
      return jsonOut_({ ok: true, rowIndex: targetRow, bridgeVersion: BRIDGE_VERSION });
    }

    if (p.type === "REQUEST_DELETE_PAYER") {
      const acc = findAmil_(amilSheet, p.username);
      if (!acc || acc.status !== "Disahkan") {
        return jsonOut_({ ok: false, error: "Akses tidak dibenarkan.", bridgeVersion: BRIDGE_VERSION });
      }
      const rows = payerSheet.getDataRange().getValues();
      const targetRow = findPayerTargetRow_(rows, p);
      if (targetRow === -1) {
        return jsonOut_({ ok: false, error: "Rekod pembayar tidak ditemui di server.", bridgeVersion: BRIDGE_VERSION });
      }
      const reason = String(p.reason || "Kesilapan pengisian data").trim();
      const requestedBy = (acc.picName || p.picName || "") + " (@" + acc.username + ")";
      const existingNote = String(rows[targetRow - 1][12] || "").replace(/\\s*\\|\\s*\\[Mohon Batal[^\\]]*\\]:[^|]*/gi, "").replace(/\\[Mohon Batal[^\\]]*\\]:[^|]*/gi, "").trim();
      const tag = "[Mohon Batal oleh " + requestedBy + "]: " + reason;
      const nextNote = existingNote ? (existingNote + " | " + tag) : tag;
      payerSheet.getRange(targetRow, 12).setValue("Mohon Batal");
      payerSheet.getRange(targetRow, 13).setValue(nextNote);
      return jsonOut_({ ok: true, rowIndex: targetRow, bridgeVersion: BRIDGE_VERSION });
    }

    return jsonOut_({ ok: false, error: "Jenis permintaan tidak dikenali.", bridgeVersion: BRIDGE_VERSION });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err), bridgeVersion: BRIDGE_VERSION });
  }
}

function sameTimestamp_(a, b) {
  const sa = String(a || "").trim();
  const sb = String(b || "").trim();
  if (!sa || !sb) return false;
  if (sa === sb) return true;
  const da = new Date(a).getTime();
  const db = new Date(b).getTime();
  return isFinite(da) && isFinite(db) && Math.abs(da - db) <= 2000;
}

function findCommissionTargetRow_(rows, map, p) {
  const idx = Number(p.rowIndex);
  const targetAmt = Number(p.amount) || 0;
  const targetPic = String(p.recordPicName || "").trim();
  if (idx >= 2 && idx <= rows.length) {
    const r = rows[idx - 1];
    const tsMatch = map.timestamp >= 0 && sameTimestamp_(r[map.timestamp], p.timestamp);
    const picMatch = map.picName >= 0 && String(r[map.picName] || "").trim() === targetPic;
    const amtMatch = map.amount >= 0 && Math.abs(numVal_(r[map.amount]) - targetAmt) < 0.01;
    if (tsMatch || (picMatch && amtMatch)) return idx;
  }
  for (let i = rows.length - 1; i >= 1; i--) {
    const r = rows[i];
    if (map.timestamp >= 0 && sameTimestamp_(r[map.timestamp], p.timestamp)) return i + 1;
  }
  for (let i = rows.length - 1; i >= 1; i--) {
    const r = rows[i];
    const picMatch = map.picName >= 0 && String(r[map.picName] || "").trim() === targetPic;
    const amtMatch = map.amount >= 0 && Math.abs(numVal_(r[map.amount]) - targetAmt) < 0.01;
    if (picMatch && amtMatch) return i + 1;
  }
  return -1;
}

function findPayerTargetRow_(rows, p) {
  const targetNo = String(p.receiptNo || "").trim();
  const idx = Number(p.rowIndex);
  if (idx >= 2 && idx <= rows.length) {
    if (targetNo && String(rows[idx - 1][0] || "").trim() === targetNo) return idx;
  }
  if (targetNo) {
    for (let i = rows.length - 1; i >= 1; i--) {
      if (String(rows[i][0] || "").trim() === targetNo) return i + 1;
    }
  }
  return -1;
}

function parseCancelCell_(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed || trimmed.toLowerCase().indexOf("mohon batal") !== 0) {
    return { deleteRequestStatus: "", deleteRequestReason: "", deleteRequestedBy: "" };
  }
  const parts = trimmed.split("|").map(function(s) { return s.trim(); });
  let reason = "";
  let by = "";
  for (let i = 1; i < parts.length; i++) {
    if (/^sebab\\s*:/i.test(parts[i])) reason = parts[i].replace(/^sebab\\s*:/i, "").trim();
    else if (/^oleh\\s*:/i.test(parts[i])) by = parts[i].replace(/^oleh\\s*:/i, "").trim();
    else if (!reason) reason = parts[i];
  }
  return { deleteRequestStatus: "Mohon Batal", deleteRequestReason: reason, deleteRequestedBy: by };
}

function getOrCreateCaseInsensitive_(ss, targetName, headers) {
  const lower = String(targetName).trim().toLowerCase();
  const sheets = ss.getSheets();
  for (let i = 0; i < sheets.length; i++) {
    if (sheets[i].getName().trim().toLowerCase() === lower) {
      return sheets[i];
    }
  }
  const sh = ss.insertSheet(targetName);
  sh.appendRow(headers);
  return sh;
}

function normHeader_(h) {
  return String(h || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function resolveCommissionCols_(headers) {
  const normalized = headers.map(normHeader_);
  const used = {};
  function claim(cands) {
    for (let c = 0; c < cands.length; c++) {
      for (let i = 0; i < normalized.length; i++) {
        if (!used[i] && normalized[i] === cands[c]) { used[i] = true; return i; }
      }
    }
    for (let c = 0; c < cands.length; c++) {
      for (let i = 0; i < normalized.length; i++) {
        if (!used[i] && normalized[i].indexOf(cands[c]) !== -1) { used[i] = true; return i; }
      }
    }
    return -1;
  }

  let totalCommission = claim(["jumlahkomisyenrm","jumlahkomisyen","jumlahkomisenrm","jumlahkomisen","totalcommission","totalkomisyen","jumkomisyen"]);
  const baseCommission = claim(["komisyenasasrm","komisyenasas","komisenasas","basecommission","asas"]);
  const receiptCount = claim(["bilanganresit","bilresit","receiptcount","jumlahresit","kuantitiresit"]);
  const receiptFee = claim(["upahresitrm","upahresit","receiptfee","feeresit","upah"]);
  const isAdditionalData = claim(["datatambahan","additionaldata","additional","tambahan"]);
  const category = claim(["kategorisumbangan","kategori","category","kadar","jenis"]);
  let amount = claim(["jumlahkutipanrm","jumlahkutipan","kutipanrm","kutipan","amount","jumlahsumbangan","jumlahrm"]);
  const timestamp = claim(["tarikhmasa","tarikh","timestamp","masa","date","waktu"]);
  const picName = claim(["namapegawaiamil","namapegawai","pegawai","amil","pic","nama","name"]);
  const location = claim(["lokasipembayaran","lokasi","location","kaunter"]);
  const cancelStatus = claim(["statuspembatalan","statusbatal","statusrekod","permohonanbatal","cancelstatus","deleterequest"]);
  const notes = claim(["catatan","notes","nota","remark"]);

  if (totalCommission === -1) totalCommission = claim(["komisyen","komisen","commission"]);
  if (amount === -1) amount = claim(["jumlah","amaun"]);

  return { timestamp, picName, category, location, amount, baseCommission, receiptCount, receiptFee, isAdditionalData, totalCommission, notes, cancelStatus };
}

function ensureCommissionHeaders_(sh) {
  const lastCol = sh.getLastColumn();
  if (lastCol === 0 || sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, DEFAULT_COMMISSION_HEADERS.length).setValues([DEFAULT_COMMISSION_HEADERS]);
    return DEFAULT_COMMISSION_HEADERS.slice();
  }
  const existing = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function(v) { return String(v || "").trim(); });
  const map = resolveCommissionCols_(existing);
  const missing = [];
  if (map.timestamp === -1) missing.push("Tarikh & Masa");
  if (map.picName === -1) missing.push("Nama Pegawai / Amil");
  if (map.category === -1) missing.push("Kategori Sumbangan");
  if (map.location === -1) missing.push("Lokasi Pembayaran");
  if (map.amount === -1) missing.push("Jumlah Kutipan (RM)");
  if (map.baseCommission === -1) missing.push("Komisyen Asas (RM)");
  if (map.receiptCount === -1) missing.push("Bilangan Resit");
  if (map.receiptFee === -1) missing.push("Upah Resit (RM)");
  if (map.isAdditionalData === -1) missing.push("Data Tambahan");
  if (map.totalCommission === -1) missing.push("Jumlah Komisyen (RM)");
  if (map.notes === -1) missing.push("Catatan");
  if (map.cancelStatus === -1) missing.push("Status Pembatalan");

  if (missing.length > 0) {
    sh.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
    return existing.concat(missing);
  }
  return existing;
}

function buildCommissionRow_(headers, p) {
  const map = resolveCommissionCols_(headers);
  const row = new Array(headers.length).fill("");
  const amt = Number(p.amount) || 0;
  const base = Number(p.baseCommission) || 0;
  const rCount = Number(p.receiptCount) || 0;
  const rFee = Number(p.receiptFee) || 0;
  const total = p.totalCommission !== undefined && p.totalCommission !== "" ? Number(p.totalCommission) || 0 : base + rFee;

  if (map.timestamp >= 0) row[map.timestamp] = p.timestamp || new Date().toISOString();
  if (map.picName >= 0) row[map.picName] = p.name || "";
  if (map.category >= 0) row[map.category] = p.category || "";
  if (map.location >= 0) row[map.location] = p.location || "";
  if (map.amount >= 0) row[map.amount] = Number(amt.toFixed(2));
  if (map.baseCommission >= 0) row[map.baseCommission] = Number(base.toFixed(2));
  if (map.receiptCount >= 0) row[map.receiptCount] = rCount;
  if (map.receiptFee >= 0) row[map.receiptFee] = Number(rFee.toFixed(2));
  if (map.isAdditionalData >= 0) row[map.isAdditionalData] = p.isAdditionalData ? "Ya" : "Tidak";
  if (map.totalCommission >= 0) row[map.totalCommission] = Number(total.toFixed(2));
  if (map.notes >= 0) row[map.notes] = p.notes || "";
  if (map.cancelStatus >= 0) row[map.cancelStatus] = "";
  return row;
}

function findAmil_(sh, username) {
  const target = String(username || "").trim().toLowerCase();
  const rows = sh.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || "").trim().toLowerCase() === target) {
      return {
        rowIndex: i + 1,
        username: String(rows[i][0]).trim().toLowerCase(),
        picName: String(rows[i][1] || ""),
        salt: String(rows[i][2] || ""),
        passwordHash: String(rows[i][3] || ""),
        status: String(rows[i][4] || "Menunggu Pengesahan"),
        createdAt: String(rows[i][5] || ""),
        verifiedBy: String(rows[i][6] || "")
      };
    }
  }
  return null;
}

function numVal_(v) {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  const n = parseFloat(String(v || "").replace(/[^0-9.-]+/g, ""));
  return isFinite(n) ? n : 0;
}

function readLatestCommissions_(sh, limit) {
  const rows = sh.getDataRange().getValues();
  if (rows.length <= 1) return [];
  const map = resolveCommissionCols_(rows[0]);
  const out = [];
  for (let i = rows.length - 1; i >= 1 && out.length < limit; i--) {
    const r = rows[i];
    const pic = map.picName >= 0 ? String(r[map.picName] || "") : "";
    const amt = map.amount >= 0 ? numVal_(r[map.amount]) : 0;
    const base = map.baseCommission >= 0 ? numVal_(r[map.baseCommission]) : 0;
    const rFee = map.receiptFee >= 0 ? numVal_(r[map.receiptFee]) : 0;
    if (!pic && amt === 0 && base === 0 && rFee === 0) continue;

    const extraRaw = map.isAdditionalData >= 0 ? String(r[map.isAdditionalData] || "").trim().toLowerCase() : "";
    const isAdditionalData = extraRaw === "ya" || extraRaw === "true" || extraRaw === "1";
    let rCount = map.receiptCount >= 0 ? Math.round(numVal_(r[map.receiptCount])) : 0;
    if (rCount === 0 && rFee > 0 && map.receiptCount === -1) {
      rCount = Math.round(rFee / (isAdditionalData ? 1.5 : 0.5));
    }
    const rawTotal = map.totalCommission >= 0 ? String(r[map.totalCommission] || "").trim() : "";
    const totalCommission = rawTotal !== "" ? numVal_(rawTotal) : Number((base + rFee).toFixed(2));
    const cancelInfo = map.cancelStatus >= 0 ? parseCancelCell_(r[map.cancelStatus]) : { deleteRequestStatus: "", deleteRequestReason: "", deleteRequestedBy: "" };

    out.push({
      rowIndex: i + 1,
      timestamp: map.timestamp >= 0 ? String(r[map.timestamp] || "") : "",
      picName: pic,
      category: map.category >= 0 ? String(r[map.category] || "") : "",
      location: map.location >= 0 ? String(r[map.location] || "") : "",
      amount: amt,
      baseCommission: base,
      receiptCount: rCount,
      receiptFee: rFee,
      isAdditionalData: isAdditionalData,
      totalCommission: totalCommission,
      notes: map.notes >= 0 ? String(r[map.notes] || "") : "",
      deleteRequestStatus: cancelInfo.deleteRequestStatus,
      deleteRequestReason: cancelInfo.deleteRequestReason,
      deleteRequestedBy: cancelInfo.deleteRequestedBy
    });
  }
  return out;
}

function readLatestPayers_(sh, limit) {
  const rows = sh.getDataRange().getValues();
  const out = [];
  for (let i = rows.length - 1; i >= 1 && out.length < limit; i--) {
    const r = rows[i];
    if (!r[2] && !r[0]) continue;
    out.push({
      rowIndex: i + 1, receiptNo: String(r[0] || ""), timestamp: String(r[1] || ""),
      nama: String(r[2] || ""), noKp: String(r[3] || ""), noHp: String(r[4] || ""),
      alamat: String(r[5] || ""), email: String(r[6] || ""), jenisZakat: String(r[7] || ""),
      pegawai: String(r[8] || ""), jumlahBayaran: numVal_(r[9]),
      namaFail: String(r[10] || ""), status: String(r[11] || "Notifikasi Dijana"),
      catatanPengesahan: String(r[12] || "")
    });
  }
  return out;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}`;
