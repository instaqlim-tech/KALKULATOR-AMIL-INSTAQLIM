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
          name: record.picName,
          category: record.category,
          location: record.location,
          amount: record.amount,
          baseCommission: record.baseCommission,
          receiptFee: record.receiptFee,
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

export const APPS_SCRIPT_BRIDGE_CODE = `// Tampal kod ini ke Extensions -> Apps Script pada Google Sheet anda
// Kemudian klik Deploy -> New deployment -> Web app -> Execute as: Me -> Who has access: Anyone
const BRIDGE_VERSION = "2.0";

function doPost(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const p = JSON.parse(e.postData.contents || "{}");

    const commSheet = getOrCreate_(ss, "KOMISYEN_AMIL", [
      "Tarikh & Masa","Nama Pegawai / Amil","Kategori Sumbangan","Lokasi Pembayaran",
      "Jumlah Kutipan (RM)","Komisyen Asas (RM)","Bilangan Resit","Upah Resit (RM)",
      "Data Tambahan","Jumlah Komisyen (RM)","Catatan"
    ]);
    const payerSheet = getOrCreate_(ss, "DATA_PEMBAYAR", [
      "No Resit","Tarikh & Masa","Nama Penuh","No KP","No HP","Alamat","Email",
      "Jenis Zakat","Pegawai Bertugas","Jumlah Bayaran (RM)","Bukti / Nama Fail",
      "Status Resit","Catatan Pengesahan"
    ]);
    const amilSheet = getOrCreate_(ss, "AKAUN_AMIL", [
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

    if (p.type === "KOMISYEN_AMIL") {
      commSheet.appendRow([
        p.timestamp || new Date().toISOString(), p.name, p.category, p.location,
        Number(p.amount) || 0, Number(p.baseCommission) || 0, Number(p.receiptCount) || 0,
        Number(p.receiptFee) || 0, p.isAdditionalData ? "Ya" : "Tidak",
        Number(p.totalCommission) || 0, p.notes || ""
      ]);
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

    return jsonOut_({ ok: false, error: "Jenis permintaan tidak dikenali.", bridgeVersion: BRIDGE_VERSION });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err), bridgeVersion: BRIDGE_VERSION });
  }
}

function getOrCreate_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(headers); }
  return sh;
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

function readLatestCommissions_(sh, limit) {
  const rows = sh.getDataRange().getValues();
  const out = [];
  for (let i = rows.length - 1; i >= 1 && out.length < limit; i--) {
    const r = rows[i];
    if (!r[1] && !r[4]) continue;
    out.push({
      rowIndex: i + 1, timestamp: String(r[0] || ""), picName: String(r[1] || ""),
      category: String(r[2] || ""), location: String(r[3] || ""),
      amount: Number(r[4]) || 0, baseCommission: Number(r[5]) || 0,
      receiptCount: Number(r[6]) || 0, receiptFee: Number(r[7]) || 0,
      isAdditionalData: String(r[8]).toLowerCase() === "ya",
      totalCommission: Number(r[9]) || 0, notes: String(r[10] || "")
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
      pegawai: String(r[8] || ""), jumlahBayaran: Number(r[9]) || 0,
      namaFail: String(r[10] || ""), status: String(r[11] || "Notifikasi Dijana"),
      catatanPengesahan: String(r[12] || "")
    });
  }
  return out;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}`;
