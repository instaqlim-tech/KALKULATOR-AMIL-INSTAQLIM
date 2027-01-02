export function formatRM(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `RM ${safe.toLocaleString('ms-MY', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatShortRM(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (safe >= 1_000_000) return `RM ${(safe / 1_000_000).toFixed(2)}J`;
  if (safe >= 1_000) return `RM ${(safe / 1_000).toFixed(1)}K`;
  return `RM ${safe.toFixed(0)}`;
}

export function generateReceiptNumber(): string {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const suffix = String(Date.now()).slice(-5);
  return `IPIS-${y}${m}${d}-${suffix}`;
}

export function formatDisplayDate(isoOrString: string): string {
  if (!isoOrString) return '-';
  const parsed = new Date(isoOrString);
  if (Number.isNaN(parsed.getTime())) return isoOrString;
  return parsed.toLocaleDateString('ms-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDisplayDateTime(isoOrString: string): string {
  if (!isoOrString) return '-';
  const parsed = new Date(isoOrString);
  if (Number.isNaN(parsed.getTime())) return isoOrString;
  return `${parsed.toLocaleDateString('ms-MY', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })}, ${parsed.toLocaleTimeString('ms-MY', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

export function toDateBucket(isoOrString: string): string {
  if (!isoOrString) return 'Tiada Tarikh';
  const parsed = new Date(isoOrString);
  if (Number.isNaN(parsed.getTime())) {
    return isoOrString.slice(0, 10);
  }
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isTimestampInDateRange(
  isoOrString: string,
  dateFrom: string,
  dateTo: string
): boolean {
  if (!dateFrom && !dateTo) return true;
  if (!isoOrString) return false;
  const bucket = toDateBucket(isoOrString);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(bucket)) return false;
  if (dateFrom && bucket < dateFrom) return false;
  if (dateTo && bucket > dateTo) return false;
  return true;
}

/** Accurate Bahasa Melayu currency-to-words converter supporting Ringgit & Sen up to Millions */
export function numberToMalayWords(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return 'SIFAR RINGGIT';

  const units = [
    '',
    'SATU',
    'DUA',
    'TIGA',
    'EMPAT',
    'LIMA',
    'ENAM',
    'TUJUH',
    'LAPAN',
    'SEMBILAN',
  ];
  const teens = [
    'SEPULUH',
    'SEBELAS',
    'DUA BELAS',
    'TIGA BELAS',
    'EMPAT BELAS',
    'LIMA BELAS',
    'ENAM BELAS',
    'TUJUH BELAS',
    'LAPAN BELAS',
    'SEMBILAN BELAS',
  ];

  const convertHundreds = (n: number): string => {
    if (n === 0) return '';
    if (n < 10) return units[n];
    if (n < 20) return teens[n - 10];
    if (n < 100) {
      const tens = Math.floor(n / 10);
      const rem = n % 10;
      return `${units[tens]} PULUH${rem ? ' ' + units[rem] : ''}`;
    }
    const hundreds = Math.floor(n / 100);
    const rem = n % 100;
    const prefix = hundreds === 1 ? 'SERATUS' : `${units[hundreds]} RATUS`;
    return `${prefix}${rem ? ' ' + convertHundreds(rem) : ''}`;
  };

  const convertWhole = (n: number): string => {
    if (n === 0) return '';
    const parts: string[] = [];

    const millions = Math.floor(n / 1_000_000);
    const thousands = Math.floor((n % 1_000_000) / 1_000);
    const remainder = n % 1_000;

    if (millions > 0) {
      parts.push(`${convertHundreds(millions)} JUTA`);
    }
    if (thousands > 0) {
      parts.push(thousands === 1 ? 'SERIBU' : `${convertHundreds(thousands)} RIBU`);
    }
    if (remainder > 0) {
      parts.push(convertHundreds(remainder));
    }

    return parts.join(' ').trim();
  };

  const ringgit = Math.floor(num);
  const sen = Math.round((num - ringgit) * 100);

  let result = '';
  if (ringgit > 0) {
    result = `${convertWhole(ringgit)} RINGGIT`;
  }
  if (sen > 0) {
    const senWords = convertHundreds(sen);
    result = result ? `${result} DAN ${senWords} SEN` : `${senWords} SEN`;
  }

  return `${result} SAHAJA`;
}

export function formatWhatsAppReceiptSummary(receipt: {
  receiptNo: string;
  timestamp: string;
  nama: string;
  noKp: string;
  jenisZakat: string;
  jumlahBayaran: number;
  pegawai: string;
  status: string;
}): string {
  return [
    '*RESIT DIGITAL ZAKAT — IPIS LZS-INSTAQLIM*',
    '--------------------------------',
    `No. Resit: ${receipt.receiptNo}`,
    `Tarikh: ${formatDisplayDateTime(receipt.timestamp)}`,
    `Status: ${receipt.status}`,
    '',
    `Pembayar: ${receipt.nama}`,
    `No. KP: ${receipt.noKp || '-'}`,
    `Jenis Sumbangan: ${receipt.jenisZakat}`,
    `Jumlah: ${formatRM(receipt.jumlahBayaran)}`,
    `Pegawai Bertugas: ${receipt.pegawai}`,
    '',
    'Resit ini adalah rujukan digital janaan komputer. Resit rasmi akan dikeluarkan setelah pengesahan selesai. Pertanyaan: 013-2079409.',
    'Terima kasih atas sumbangan zakat anda.',
  ].join('\n');
}

export function formatCommissionCancelCell(
  status?: '' | 'Mohon Batal',
  reason?: string,
  requestedBy?: string
): string {
  if (status !== 'Mohon Batal') return '';
  const parts = ['Mohon Batal'];
  if (reason && reason.trim()) {
    parts.push(`Sebab: ${reason.trim()}`);
  }
  if (requestedBy && requestedBy.trim()) {
    parts.push(`Oleh: ${requestedBy.trim()}`);
  }
  return parts.join(' | ');
}

export function parseCommissionCancelCell(raw: string): {
  deleteRequestStatus: '' | 'Mohon Batal';
  deleteRequestReason: string;
  deleteRequestedBy: string;
} {
  const trimmed = String(raw || '').trim();
  if (!trimmed || !trimmed.toLowerCase().startsWith('mohon batal')) {
    return {
      deleteRequestStatus: '',
      deleteRequestReason: '',
      deleteRequestedBy: '',
    };
  }
  const parts = trimmed.split('|').map((p) => p.trim());
  let deleteRequestReason = '';
  let deleteRequestedBy = '';
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i];
    if (/^sebab\s*:/i.test(part)) {
      deleteRequestReason = part.replace(/^sebab\s*:/i, '').trim();
    } else if (/^oleh\s*:/i.test(part)) {
      deleteRequestedBy = part.replace(/^oleh\s*:/i, '').trim();
    } else if (!deleteRequestReason) {
      deleteRequestReason = part;
    }
  }
  return {
    deleteRequestStatus: 'Mohon Batal',
    deleteRequestReason,
    deleteRequestedBy,
  };
}

export function appendPayerCancelNote(
  existingNote: string,
  requestedBy: string,
  reason: string
): string {
  const cleanExisting = stripPayerCancelNote(existingNote);
  const tag = `[Mohon Batal oleh ${requestedBy.trim()}]: ${reason.trim() || 'Kesilapan pengisian data'}`;
  return cleanExisting ? `${cleanExisting} | ${tag}` : tag;
}

export function stripPayerCancelNote(note: string): string {
  return String(note || '')
    .replace(/\s*\|\s*\[Mohon Batal[^\]]*\]:[^|]*/gi, '')
    .replace(/\[Mohon Batal[^\]]*\]:[^|]*/gi, '')
    .replace(/^\s*\|\s*|\s*\|\s*$/g, '')
    .trim();
}

