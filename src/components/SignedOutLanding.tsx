import {
  BarChart3,
  Calculator,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  ReceiptText,
  ShieldCheck,
} from 'lucide-react';
import { ORG_NAME, PORTAL_ZAKAT_URL } from '../constants';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
}

export function SignedOutLanding({
  onSignIn,
  isSigningIn,
  notice,
}: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-4">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Sistem Rekod Amil
          </span>
          <a
            href={PORTAL_ZAKAT_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 transition-colors hover:text-emerald-800 whitespace-nowrap shrink-0"
          >
            Portal Zakat INSTAQLIM
            <ExternalLink className="h-4 w-4" />
          </a>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-12 lg:py-16">
        <div className="grid w-full grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-xs font-medium tracking-wide text-emerald-700">
              {ORG_NAME} · Pengurusan Kutipan &amp; Resit Digital
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
              Pengurusan rekod amil yang telus, tersusun dan terus ke Google Sheets
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
              Sambungkan akaun Google anda untuk membuka papan pemuka pentadbir,
              mengira komisyen amil secara automatik, mengimbas Kad Pengenalan
              pembayar, memantau analitik kutipan, dan mengurus resit digital PDF.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-x-8 gap-y-5 border-t border-slate-200 pt-7 sm:grid-cols-2">
              <div className="flex items-start gap-3">
                <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Papan Pemuka Google Sheets
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Akses, tapis, kemaskini dan selaras baris rekod kutipan terus
                    pada hamparan Google Sheets anda.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Calculator className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Kalkulator Komisyen &amp; Imbasan MyKad
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Kira kadar 1/8, 1/24, fleksibel dan upah resit dengan pantas
                    berserta OCR Kad Pengenalan pembayar.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <BarChart3 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Analitik &amp; Eksport Laporan PDF
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Lihat pecahan kutipan mengikut amil, lokasi dan jenis zakat,
                    serta eksport laporan A4 sedia cetak.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ReceiptText className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Modul Resit Digital Pembayar
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Cari rekod pembayar, sahkan status resit, dan jana resit
                    terma 80mm atau resit rasmi A4 dalam satu klik.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-center lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-7 sm:p-8">
              <div className="flex items-center gap-2.5 text-slate-900">
                <ShieldCheck className="h-5 w-5 text-emerald-700" />
                <h2 className="text-lg font-semibold">Log Masuk Pentadbir &amp; Amil</h2>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Log masuk dengan akaun Google yang mempunyai akses kepada hamparan
                Google Sheets kutipan zakat anda.
              </p>

              {notice && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700">
                  {notice}
                </div>
              )}

              <div className="mt-6">
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={isSigningIn}
                  className="gsi-material-button w-full"
                >
                  <div className="gsi-material-button-content-wrapper">
                    <div className="gsi-material-button-icon">
                      <svg
                        version="1.1"
                        xmlns="http://www.w3.org/2000/svg"
                        viewBox="0 0 48 48"
                        style={{ display: 'block' }}
                      >
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                        <path fill="none" d="M0 0h48v48H0z" />
                      </svg>
                    </div>
                    <span>
                      {isSigningIn
                        ? 'Menyambung ke Google...'
                        : 'Sign in with Google'}
                    </span>
                  </div>
                </button>
              </div>

              <div className="mt-6 space-y-2 border-t border-slate-200 pt-5 text-xs text-slate-500">
                <div className="flex items-center gap-2">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>Akses khusus untuk membaca dan mengemaskini Google Sheets.</span>
                </div>
                <p className="leading-relaxed">
                  Setiap kemaskini atau pemadaman rekod pada hamparan akan meminta
                  pengesahan bertulis terlebih dahulu.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
