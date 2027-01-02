export const ADMIN_EMAIL = 'ideahead1430@gmail.com';
export const AMIL_RECENT_LIMIT = 20;

export const LEGACY_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwQopR_rxaYtzFlKIs9tdYvgxdX3gZTdmdwXJ3-UDdprkRNzcOlKBTuR4VzaoKm4EvS/exec';

export const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbwDJwWE-F-vYvKRO1RgM-y9Px3wZo9IGQT5Fjl6j9Ej88HUCrV3af1VzmLeFejEyxpF/exec';

export const PORTAL_ZAKAT_URL = 'https://instaqlim.edu.my/zakat';
export const DEFAULT_PAYER_EMAIL = 'amil.instaqlim@gmail.com';
export const ORG_NAME = 'YPJN - INSTAQLIM';
export const RECEIPT_HEADER_ORG = 'IPIS LZS-INSTAQLIM';
export const RECEIPT_SUBTITLE = 'Kaunter Kutipan Zakat IPIS';
export const RECEIPT_PHONE = '013-2079409';

export const OFFICERS = [
  '1 - Shahril',
  '2 - Hafiz',
  '3 - Ati',
  '4 - Syakirul',
  '5 - Aisyah',
  '6 - Nora',
  '7 - Ayu',
  '8 - Aliff',
  '9 - Idwan',
  '10 - Ustazah Syikin',
  '11 - Dr Ruhul',
  '12 - Muhaimin',
  '13 - Sufian',
  '14 - Shahmi',
  '15 - Pn Ros',
] as const;

export const PAYMENT_LOCATIONS = [
  { value: 'Dalam Talian', label: 'Dalam Talian' },
  { value: 'Kaunter A', label: 'Kaunter A - CLC' },
  { value: 'Kaunter B', label: 'Kaunter B - MyDIN' },
  { value: 'Kaunter C', label: 'Kaunter C' },
  { value: 'Kaunter D', label: 'Kaunter D' },
] as const;

export const ZAKAT_TYPES = [
  { value: 'Fitrah', label: 'Zakat Fitrah' },
  { value: 'Zakat Pendapatan', label: 'Zakat Pendapatan' },
  { value: 'Zakat Simpanan', label: 'Zakat Simpanan' },
  { value: 'Zakat Perniagaan', label: 'Zakat Perniagaan' },
  { value: 'Zakat Emas', label: 'Zakat Emas' },
  { value: 'Zakat Perak', label: 'Zakat Perak' },
  { value: 'Fidyah', label: 'Fidyah' },
  { value: 'Wakaf', label: 'Wakaf' },
  { value: 'Infaq', label: 'Infaq' },
] as const;

export interface RateDefinition {
  id: string;
  group: 'Kadar Piawai' | 'Situasi Khas';
  label: string;
  desc: string;
  calc: (amount: number, customPercent?: number) => number;
}

export const CONTRIBUTION_CATEGORIES: RateDefinition[] = [
  {
    id: '0',
    group: 'Kadar Piawai',
    label: 'Pemproses Sahaja',
    desc: '0% (Upah resit sahaja)',
    calc: () => 0,
  },
  {
    id: 'standard_1_8',
    group: 'Kadar Piawai',
    label: 'Standard (1/8 - 12.5%)',
    desc: '12.5% (1/8)',
    calc: (amt) => amt * 0.125,
  },
  {
    id: 'standard_1_16',
    group: 'Kadar Piawai',
    label: 'Standard (1/16 - 6.25%)',
    desc: '6.25% (1/16)',
    calc: (amt) => amt * 0.0625,
  },
  {
    id: 'standard_1_24',
    group: 'Kadar Piawai',
    label: 'Rakan Kerjasama / NGO (1/24)',
    desc: '~4.17% (1/24)',
    calc: (amt) => amt * (1 / 24),
  },
  {
    id: 'custom_range',
    group: 'Kadar Piawai',
    label: 'Fleksibel (10% - 25%)',
    desc: 'Kadar fleksibel ikut keperluan asnaf',
    calc: (amt, customPercent = 12.5) => amt * (customPercent / 100),
  },
  {
    id: 'lzsl_rep_resit',
    group: 'Situasi Khas',
    label: 'Resit LZS / Reruai',
    desc: '1/8 drp 43.75% (~5.47%)',
    calc: (amt) => amt * 0.4375 * 0.125,
  },
  {
    id: 'direct_maahad',
    group: 'Situasi Khas',
    label: 'Terus ke Maahad (1/8)',
    desc: '12.5% (1/8) - Terus Maahad',
    calc: (amt) => amt * 0.125,
  },
  {
    id: 'tax_exempt',
    group: 'Situasi Khas',
    label: 'Resit Pengecualian Cukai',
    desc: '12.5% (1/8) - Pengecualian Cukai',
    calc: (amt) => amt * 0.125,
  },
];

export const DEFAULT_COMMISSION_TAB = 'Rekod Komisyen';

export const COMMISSION_HEADERS = [
  'Tarikh & Masa',
  'Nama Pegawai / Amil',
  'Kategori Sumbangan',
  'Lokasi Pembayaran',
  'Jumlah Kutipan (RM)',
  'Komisyen Asas (RM)',
  'Bilangan Resit',
  'Upah Resit (RM)',
  'Data Tambahan',
  'Jumlah Komisyen (RM)',
  'Catatan',
  'Status Pembatalan',
];

export const PAYER_HEADERS = [
  'No Resit',
  'Tarikh & Masa',
  'Nama Penuh',
  'No KP',
  'No HP',
  'Alamat',
  'Email',
  'Jenis Zakat',
  'Pegawai Bertugas',
  'Jumlah Bayaran (RM)',
  'Bukti / Nama Fail',
  'Status Resit',
  'Catatan Pengesahan',
];

export const AMIL_ACCOUNT_HEADERS = [
  'Username',
  'Nama Pegawai / Amil',
  'Salt',
  'Hash Kata Laluan',
  'Status Akaun',
  'Tarikh Daftar',
  'Disahkan Oleh',
];

export const RECEIPT_STATUSES = [
  'Notifikasi Dijana',
  'Disahkan',
  'Mohon Batal',
  'Dibatalkan',
] as const;

export const AMIL_ACCOUNT_STATUSES = [
  'Menunggu Pengesahan',
  'Disahkan',
  'Digantung',
] as const;

export const STORAGE_KEY_CONFIG = 'amil_instaqlim_sheet_config_v2';
export const STORAGE_KEY_AMIL_DIRECTORY = 'amil_instaqlim_directory_cache_v1';
export const STORAGE_KEY_AMIL_RECENT_CACHE = 'amil_instaqlim_recent_cache_v1';
