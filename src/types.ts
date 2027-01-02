export type UserRole = 'admin' | 'amil';

export type NavSection =
  | 'calculator'
  | 'admin'
  | 'payer_directory'
  | 'amil_accounts'
  | 'analytics'
  | 'receipts'
  | 'settings';

export type ReceiptStatus =
  | 'Notifikasi Dijana'
  | 'Disahkan'
  | 'Mohon Batal'
  | 'Dibatalkan';

export type DeleteRequestStatus = '' | 'Mohon Batal';

export type AmilAccountStatus = 'Menunggu Pengesahan' | 'Disahkan' | 'Digantung';

export interface AmilAccount {
  /** 1-based row number in Google Sheet (0 when sourced from Apps Script without rowIndex) */
  rowIndex: number;
  username: string;
  picName: string;
  salt: string;
  passwordHash: string;
  status: AmilAccountStatus;
  createdAt: string;
  verifiedBy: string;
}

export interface AmilSession {
  username: string;
  picName: string;
  status: AmilAccountStatus;
  verifiedBy: string;
  source: 'apps_script' | 'synced_cache';
}

export interface CommissionRecord {
  /** 1-based row number in Google Sheet (row 1 is header, data starts at row 2) */
  rowIndex: number;
  timestamp: string;
  picName: string;
  category: string;
  location: string;
  amount: number;
  baseCommission: number;
  receiptCount: number;
  receiptFee: number;
  isAdditionalData: boolean;
  totalCommission: number;
  notes: string;
  deleteRequestStatus?: DeleteRequestStatus;
  deleteRequestReason?: string;
  deleteRequestedBy?: string;
}

export interface PayerReceiptRecord {
  /** 1-based row number in Google Sheet */
  rowIndex: number;
  receiptNo: string;
  timestamp: string;
  nama: string;
  noKp: string;
  noHp: string;
  alamat: string;
  email: string;
  jenisZakat: string;
  pegawai: string;
  jumlahBayaran: number;
  namaFail: string;
  status: ReceiptStatus;
  catatanPengesahan: string;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  commissionTabName: string;
  payerTabName: string;
  amilTabName: string;
  appsScriptUrl: string;
  enableAppsScriptMirror: boolean;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

export interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  description: string;
  details?: string[];
  confirmLabel: string;
  variant: 'primary' | 'danger';
  onConfirm: () => Promise<void> | void;
}
