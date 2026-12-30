import {
  BarChart3,
  Calculator,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  ReceiptText,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { useState } from 'react';
import {
  ADMIN_EMAIL,
  OFFICERS,
  ORG_NAME,
  PORTAL_ZAKAT_URL,
} from '../constants';

interface SignedOutLandingProps {
  onAdminGoogleSignIn: () => void;
  isSigningInAdmin: boolean;
  onAmilLogin: (username: string, password: string) => Promise<void>;
  onAmilRegister: (
    username: string,
    picName: string,
    password: string
  ) => Promise<void>;
  notice: string | null;
}

export function SignedOutLanding({
  onAdminGoogleSignIn,
  isSigningInAdmin,
  onAmilLogin,
  onAmilRegister,
  notice,
}: SignedOutLandingProps) {
  const [portalMode, setPortalMode] = useState<'amil' | 'admin'>('amil');
  const [amilMode, setAmilMode] = useState<'login' | 'register'>('login');

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [regPicName, setRegPicName] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [isSubmittingAmil, setIsSubmittingAmil] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  const handleAmilSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);

    if (amilMode === 'register') {
      if (password !== regConfirmPassword) {
        setLocalError('Kata laluan dan pengesahan kata laluan tidak sepadan.');
        return;
      }
      setIsSubmittingAmil(true);
      try {
        await onAmilRegister(username, regPicName, password);
        setLocalSuccess(
          `Pendaftaran akaun "@${username.trim().toLowerCase()}" telah dihantar. Sila maklumkan kepada Pentadbir (${ADMIN_EMAIL}) untuk pengesahan sebelum log masuk.`
        );
        setAmilMode('login');
        setPassword('');
        setRegConfirmPassword('');
      } catch (err: unknown) {
        setLocalError(
          err instanceof Error ? err.message : 'Pendaftaran gagal.'
        );
      } finally {
        setIsSubmittingAmil(false);
      }
      return;
    }

    setIsSubmittingAmil(true);
    try {
      await onAmilLogin(username, password);
    } catch (err: unknown) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Gagal log masuk. Sila semak maklumat anda.'
      );
    } finally {
      setIsSubmittingAmil(false);
    }
  };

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

      <main className="mx-auto flex w-full max-w-6xl flex-1 items-center px-6 py-10 lg:py-14">
        <div className="grid w-full grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
          {/* Left Context Column */}
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-xs font-medium tracking-wide text-emerald-700">
              {ORG_NAME} · Akses Khusus Amil Dilantik &amp; Pentadbir
            </p>
            <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl lg:text-[40px] lg:leading-[1.14]">
              Pengurusan rekod amil yang selamat, tersusun dan disahkan pentadbir
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
              Amil yang dilantik log masuk menggunakan nama pengguna dan kata
              laluan yang disahkan untuk mengakses kalkulator komisyen, resit
              digital serta 20 rekod kutipan terkini. Pentadbir log masuk
              menggunakan akaun Google untuk mengurus keseluruhan Google Sheets,
              penapisan data penuh, laporan PDF dan pengesahan akaun amil.
            </p>

            <div className="mt-8 grid grid-cols-1 gap-x-8 gap-y-5 border-t border-slate-200 pt-7 sm:grid-cols-2">
              <div className="flex items-start gap-3">
                <Calculator className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Dashboard Amil Dilantik
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Akses penuh ke semua menu operasi harian dengan paparan
                    terkawal 20 rekod kutipan terkini.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <FileSpreadsheet className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Dashboard Pentadbir Penuh
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Akses keseluruhan rekod Google Sheets, carian, penapisan
                    tarikh/pegawai/lokasi, kemaskini baris dan pengesahan amil.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <BarChart3 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Analitik &amp; Eksport PDF Ditapis
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Eksport laporan PDF A4 yang menepati hasil carian dan
                    penapisan semasa pentadbir.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ReceiptText className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Resit Digital &amp; Imbasan MyKad
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                    Imbas Kad Pengenalan pembayar zakat, jana resit terma 80mm
                    atau rasmi A4 dan salin rujukan WhatsApp.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Auth Card */}
          <div className="flex flex-col justify-center lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-6 sm:p-7">
              {/* Role Segmented Switcher */}
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPortalMode('amil');
                    setLocalError(null);
                  }}
                  className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    portalMode === 'amil'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Log Masuk Amil
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPortalMode('admin');
                    setLocalError(null);
                  }}
                  className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                    portalMode === 'admin'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Log Masuk Pentadbir
                </button>
              </div>

              {notice && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700">
                  {notice}
                </div>
              )}

              {localError && (
                <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-700">
                  {localError}
                </div>
              )}

              {localSuccess && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-800">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
                  <span>{localSuccess}</span>
                </div>
              )}

              {portalMode === 'amil' ? (
                <div className="mt-5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-slate-900">
                      {amilMode === 'login' ? (
                        <KeyRound className="h-4 w-4 text-emerald-700" />
                      ) : (
                        <UserPlus className="h-4 w-4 text-emerald-700" />
                      )}
                      <h2 className="text-base font-semibold">
                        {amilMode === 'login'
                          ? 'Akses Amil Dilantik'
                          : 'Daftar Akaun Amil Baharu'}
                      </h2>
                    </div>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    {amilMode === 'login'
                      ? 'Masukkan nama pengguna dan kata laluan yang telah disahkan oleh pentadbir.'
                      : `Permohonan akan dihantar untuk pengesahan pentadbir (${ADMIN_EMAIL}).`}
                  </p>

                  <form onSubmit={handleAmilSubmit} className="mt-4 space-y-3.5">
                    {amilMode === 'register' && (
                      <div>
                        <label
                          htmlFor="amil-reg-officer"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Nama Pegawai / Amil Dilantik
                        </label>
                        <select
                          id="amil-reg-officer"
                          required
                          value={regPicName}
                          onChange={(e) => setRegPicName(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none"
                        >
                          <option value="" disabled>
                            -- Pilih Nama Pegawai --
                          </option>
                          {OFFICERS.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div>
                      <label
                        htmlFor="amil-username"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Nama Pengguna (Username)
                      </label>
                      <input
                        id="amil-username"
                        type="text"
                        required
                        autoComplete="username"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="cth: shahril.amil"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="amil-password"
                        className="block text-xs font-semibold text-slate-700"
                      >
                        Kata Laluan
                      </label>
                      <input
                        id="amil-password"
                        type="password"
                        required
                        autoComplete={
                          amilMode === 'login'
                            ? 'current-password'
                            : 'new-password'
                        }
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Minimum 6 aksara"
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                      />
                    </div>

                    {amilMode === 'register' && (
                      <div>
                        <label
                          htmlFor="amil-confirm-password"
                          className="block text-xs font-semibold text-slate-700"
                        >
                          Sahkan Kata Laluan
                        </label>
                        <input
                          id="amil-confirm-password"
                          type="password"
                          required
                          autoComplete="new-password"
                          value={regConfirmPassword}
                          onChange={(e) =>
                            setRegConfirmPassword(e.target.value)
                          }
                          placeholder="Taip semula kata laluan"
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/15"
                        />
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmittingAmil}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {isSubmittingAmil ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Memproses...
                        </>
                      ) : amilMode === 'login' ? (
                        'Masuk ke Dashboard Amil'
                      ) : (
                        'Hantar Permohonan Akaun'
                      )}
                    </button>
                  </form>

                  <div className="mt-4 border-t border-slate-100 pt-4 text-center text-xs text-slate-600">
                    {amilMode === 'login' ? (
                      <>
                        Amil baharu belum ada akaun?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setAmilMode('register');
                            setLocalError(null);
                            setLocalSuccess(null);
                          }}
                          className="font-semibold text-emerald-700 hover:underline"
                        >
                          Mohon pendaftaran
                        </button>
                      </>
                    ) : (
                      <>
                        Sudah mempunyai akaun disahkan?{' '}
                        <button
                          type="button"
                          onClick={() => {
                            setAmilMode('login');
                            setLocalError(null);
                            setLocalSuccess(null);
                          }}
                          className="font-semibold text-emerald-700 hover:underline"
                        >
                          Kembali ke Log Masuk
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-5">
                  <div className="flex items-center gap-2 text-slate-900">
                    <ShieldCheck className="h-5 w-5 text-emerald-700" />
                    <h2 className="text-base font-semibold">
                      Akses Pentadbir Sistem
                    </h2>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    Log masuk menggunakan akaun Google Pentadbir rasmi (
                    <span className="font-mono font-semibold text-slate-800">
                      {ADMIN_EMAIL}
                    </span>
                    ) untuk mengakses keseluruhan data Google Sheets, pengesahan
                    akaun amil dan laporan penuh.
                  </p>

                  <div className="mt-6">
                    <button
                      type="button"
                      onClick={onAdminGoogleSignIn}
                      disabled={isSigningInAdmin}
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
                          {isSigningInAdmin
                            ? 'Menyambung ke Google...'
                            : 'Sign in with Google'}
                        </span>
                      </div>
                    </button>
                  </div>

                  <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-500">
                    Hanya pentadbir yang dibenarkan boleh mengemaskini baris
                    Google Sheets, menapis rekod keseluruhan dan mengesahkan
                    akaun amil baharu.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
