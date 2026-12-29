import {
  Camera,
  FileText,
  Image as ImageIcon,
  Loader2,
  Printer,
  ScanLine,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_PAYER_EMAIL,
  OFFICERS,
  ZAKAT_TYPES,
} from '../constants';
import type { PayerReceiptRecord } from '../types';
import { generateReceiptNumber } from '../utils/formatters';
import {
  compressProofImage,
  fileToBase64,
  runMyKadOcr,
} from '../utils/mykadOcr';
import {
  exportA4ReceiptPDF,
  exportThermalReceiptPDF,
} from '../utils/pdfGenerator';

interface PayerModalProps {
  isOpen: boolean;
  initialAmount?: string;
  initialOfficer?: string;
  onClose: () => void;
  onSavePayer: (
    record: Omit<PayerReceiptRecord, 'rowIndex'>,
    proofBase64?: string
  ) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', title: string, desc?: string) => void;
}

export function PayerModal({
  isOpen,
  initialAmount = '',
  initialOfficer = '',
  onClose,
  onSavePayer,
  onNotify,
}: PayerModalProps) {
  const [nama, setNama] = useState('');
  const [noKp, setNoKp] = useState('');
  const [noHp, setNoHp] = useState('');
  const [alamat, setAlamat] = useState('');
  const [email, setEmail] = useState('');
  const [jenisZakat, setJenisZakat] = useState('');
  const [pegawai, setPegawai] = useState(initialOfficer);
  const [jumlahBayaran, setJumlahBayaran] = useState(initialAmount);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [proofStatus, setProofStatus] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // OCR camera state
  const [showCamera, setShowCamera] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrStatus, setOcrStatus] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ocrFileInputRef = useRef<HTMLInputElement | null>(null);
  const proofCameraRef = useRef<HTMLInputElement | null>(null);
  const proofFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      if (initialAmount) setJumlahBayaran(initialAmount);
      if (initialOfficer) setPegawai(initialOfficer);
    } else {
      stopCamera();
    }
  }, [isOpen, initialAmount, initialOfficer]);

  useEffect(() => {
    return () => {
      stopCamera();
      if (proofPreviewUrl) URL.revokeObjectURL(proofPreviewUrl);
    };
  }, [proofPreviewUrl]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setShowCamera(false);
  };

  const openCameraOcr = async () => {
    setShowCamera(true);
    setOcrStatus('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      stopCamera();
      onNotify(
        'error',
        'Kamera tidak dapat diakses',
        'Sila benarkan akses kamera atau gunakan pilihan Muat Naik Gambar MyKad.'
      );
    }
  };

  const captureFromCameraAndScan = async () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.9);

    setOcrBusy(true);
    try {
      const parsed = await runMyKadOcr(dataUrl, setOcrStatus);
      if (parsed.name) setNama(parsed.name);
      if (parsed.ic) setNoKp(parsed.ic);
      if (parsed.address) setAlamat(parsed.address);
      stopCamera();
      onNotify(
        'success',
        'Imbasan MyKad selesai',
        parsed.name || parsed.ic
          ? 'Maklumat yang dikesan telah diisi. Sila semak sebelum simpan.'
          : 'Teks dikesan terhad. Sila semak dan lengkapkan secara manual.'
      );
    } catch (err) {
      onNotify(
        'error',
        'Ralat pemprosesan OCR',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setOcrBusy(false);
      setOcrStatus('');
    }
  };

  const handleOcrImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setOcrBusy(true);
    setOcrStatus('Membaca fail imej MyKad...');
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Gagal membaca imej.'));
        reader.readAsDataURL(file);
      });
      const parsed = await runMyKadOcr(dataUrl, setOcrStatus);
      if (parsed.name) setNama(parsed.name);
      if (parsed.ic) setNoKp(parsed.ic);
      if (parsed.address) setAlamat(parsed.address);
      onNotify(
        'success',
        'Imbasan gambar MyKad selesai',
        'Sila semak ketepatan nama, No. KP dan alamat sebelum menyimpan.'
      );
    } catch (err) {
      onNotify(
        'error',
        'Gagal mengimbas gambar MyKad',
        err instanceof Error ? err.message : undefined
      );
    } finally {
      setOcrBusy(false);
      setOcrStatus('');
      e.target.value = '';
    }
  };

  const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (proofPreviewUrl) {
      URL.revokeObjectURL(proofPreviewUrl);
      setProofPreviewUrl(null);
    }

    if (file.type.startsWith('image/')) {
      setProofStatus('Memampatkan imej (< 2MB)...');
      try {
        const compressed = await compressProofImage(file);
        setProofFile(compressed);
        setProofPreviewUrl(URL.createObjectURL(compressed));
        const sizeMb = (compressed.size / (1024 * 1024)).toFixed(2);
        setProofStatus(`Sedia (${sizeMb} MB)`);
      } catch {
        setProofStatus('Gagal memampatkan gambar.');
        onNotify('error', 'Gagal memproses gambar bukti pembayaran');
      }
    } else if (file.type === 'application/pdf') {
      if (file.size > 3 * 1024 * 1024) {
        onNotify('error', 'Fail PDF melebihi had 3MB');
        e.target.value = '';
        return;
      }
      setProofFile(file);
      setProofStatus(`Fail PDF sedia (${(file.size / (1024 * 1024)).toFixed(2)} MB)`);
    }
  };

  const buildDraftReceipt = (): PayerReceiptRecord | null => {
    const amt = parseFloat(jumlahBayaran);
    if (!nama.trim() || Number.isNaN(amt) || amt <= 0) {
      onNotify('error', 'Sila isi Nama Penuh dan Jumlah Bayaran terlebih dahulu');
      return null;
    }
    return {
      rowIndex: 0,
      receiptNo: generateReceiptNumber(),
      timestamp: new Date().toISOString(),
      nama: nama.trim(),
      noKp: noKp.trim(),
      noHp: noHp.trim(),
      alamat: alamat.trim(),
      email: email.trim() || DEFAULT_PAYER_EMAIL,
      jenisZakat: jenisZakat || 'Zakat',
      pegawai: pegawai || '-',
      jumlahBayaran: amt,
      namaFail: proofFile?.name || '',
      status: 'Notifikasi Dijana',
      catatanPengesahan: '',
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const draft = buildDraftReceipt();
    if (!draft) return;

    setIsSaving(true);
    try {
      let base64 = '';
      if (proofFile) {
        base64 = await fileToBase64(proofFile);
      }

      const { rowIndex: _ignored, ...payload } = draft;
      await onSavePayer(payload, base64);

      // Automatically generate thermal counter PDF receipt upon saving
      exportThermalReceiptPDF(draft);

      // Reset form
      setNama('');
      setNoKp('');
      setNoHp('');
      setAlamat('');
      setEmail('');
      setJenisZakat('');
      setJumlahBayaran('');
      setProofFile(null);
      setProofPreviewUrl(null);
      setProofStatus('');
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payer-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-6 shadow-xl sm:rounded-xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-4">
          <div>
            <h2
              id="payer-modal-title"
              className="text-lg font-bold text-slate-900"
            >
              Rekod Data Pembayar &amp; Resit Digital
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Simpan maklumat pembayar ke Google Sheets dan jana resit PDF
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup borang pembayar"
            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* MyKad OCR Bar */}
        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-900">
                Imbasan Kad Pengenalan (MyKad OCR)
              </p>
              <p className="mt-0.5 text-xs text-slate-600">
                Isi nama, No. KP dan alamat secara automatik melalui kamera atau gambar.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={openCameraOcr}
                disabled={ocrBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Camera className="h-3.5 w-3.5" />
                Kamera MyKad
              </button>
              <button
                type="button"
                onClick={() => ocrFileInputRef.current?.click()}
                disabled={ocrBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5" />
                Muat Naik Imej
              </button>
              <input
                ref={ocrFileInputRef}
                type="file"
                accept="image/*"
                onChange={handleOcrImageUpload}
                className="hidden"
              />
            </div>
          </div>

          {ocrBusy && !showCamera && (
            <div className="mt-3 flex items-center gap-2 text-xs font-medium text-emerald-700">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{ocrStatus || 'Memproses OCR...'}</span>
            </div>
          )}

          {showCamera && (
            <div className="mt-4 space-y-3">
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-slate-950">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-[68%] w-[86%] rounded-lg border-2 border-white/70 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)]" />
                </div>
                {ocrBusy && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white">
                    <Loader2 className="h-8 w-8 animate-spin" />
                    <p className="mt-3 text-sm font-semibold">Memproses Imej MyKad</p>
                    <p className="mt-1 text-xs text-slate-300">{ocrStatus}</p>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={stopCamera}
                  disabled={ocrBusy}
                  className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Tutup Kamera
                </button>
                <button
                  type="button"
                  onClick={captureFromCameraAndScan}
                  disabled={ocrBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  <ScanLine className="h-4 w-4" />
                  Ambil &amp; Imbas Sekarang
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Main Payer Form */}
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nama Penuh <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              required
              value={nama}
              onChange={(e) => setNama(e.target.value)}
              placeholder="Nama seperti dalam Kad Pengenalan"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                No. Kad Pengenalan <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                inputMode="numeric"
                value={noKp}
                onChange={(e) => setNoKp(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Tanpa tanda sempang"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                No. Telefon (HP) <span className="text-red-600">*</span>
              </label>
              <input
                type="tel"
                required
                inputMode="tel"
                value={noHp}
                onChange={(e) => setNoHp(e.target.value)}
                placeholder="01xxxxxxxxx"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Alamat Kediaman
            </label>
            <textarea
              rows={2}
              value={alamat}
              onChange={(e) => setAlamat(e.target.value)}
              placeholder="Alamat penuh pembayar"
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Emel (Pilihan)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={`Lalai: ${DEFAULT_PAYER_EMAIL}`}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Jenis Zakat / Sumbangan <span className="text-red-600">*</span>
              </label>
              <select
                required
                value={jenisZakat}
                onChange={(e) => setJenisZakat(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              >
                <option value="" disabled>
                  -- Pilih Jenis --
                </option>
                {ZAKAT_TYPES.map((z) => (
                  <option key={z.value} value={z.value}>
                    {z.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Pegawai Bertugas <span className="text-red-600">*</span>
              </label>
              <select
                required
                value={pegawai}
                onChange={(e) => setPegawai(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              >
                <option value="" disabled>
                  -- Pilih Pegawai --
                </option>
                {OFFICERS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">
                Jumlah Bayaran (RM) <span className="text-red-600">*</span>
              </label>
              <input
                type="number"
                required
                step="0.01"
                min="0.01"
                inputMode="decimal"
                value={jumlahBayaran}
                onChange={(e) => setJumlahBayaran(e.target.value)}
                placeholder="0.00"
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
              />
            </div>
          </div>

          {/* Proof of payment upload */}
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Bukti Pembayaran (Imej dimampatkan &lt; 2MB atau PDF &lt; 3MB)
            </label>
            <div className="mt-1.5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => proofCameraRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-700 hover:bg-emerald-50/40"
              >
                <Camera className="h-4 w-4 text-slate-500" />
                Ambil Foto Bukti
              </button>
              <button
                type="button"
                onClick={() => proofFileRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs font-semibold text-slate-700 transition-colors hover:border-emerald-700 hover:bg-emerald-50/40"
              >
                <ImageIcon className="h-4 w-4 text-slate-500" />
                Pilih Fail / PDF
              </button>
              <input
                ref={proofCameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleProofFileChange}
                className="hidden"
              />
              <input
                ref={proofFileRef}
                type="file"
                accept="image/*,.pdf"
                onChange={handleProofFileChange}
                className="hidden"
              />
            </div>

            {(proofPreviewUrl || proofFile || proofStatus) && (
              <div className="mt-3 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                {proofPreviewUrl ? (
                  <img
                    src={proofPreviewUrl}
                    alt="Pratonton bukti pembayaran"
                    className="h-14 w-14 rounded object-cover border border-slate-200"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded border border-slate-200 bg-white">
                    <FileText className="h-5 w-5 text-slate-500" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-900">
                    {proofFile?.name || 'Memproses fail...'}
                  </p>
                  <p className="text-xs text-emerald-700">{proofStatus}</p>
                </div>
                {proofFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setProofFile(null);
                      setProofPreviewUrl(null);
                      setProofStatus('');
                    }}
                    className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    aria-label="Buang lampiran"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const draft = buildDraftReceipt();
                  if (draft) exportThermalReceiptPDF(draft);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" />
                Resit 80mm
              </button>
              <button
                type="button"
                onClick={() => {
                  const draft = buildDraftReceipt();
                  if (draft) exportA4ReceiptPDF(draft);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
              >
                <FileText className="h-3.5 w-3.5" />
                Resit A4
              </button>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Menyimpan ke Sheet...
                </>
              ) : (
                'Simpan & Jana Resit PDF'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
