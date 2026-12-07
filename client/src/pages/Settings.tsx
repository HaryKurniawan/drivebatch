import { CheckCircle2, CloudOff, LogOut, Save, ShieldAlert } from 'lucide-react';
import { AppSettings, AuthStatus } from '../types';

interface SettingsProps {
  settings: AppSettings;
  authStatus: AuthStatus;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onConnectGoogle: () => void;
  onDisconnectGoogle: () => void;
}

export function Settings({
  settings,
  authStatus,
  onUpdateSettings,
  onConnectGoogle,
  onDisconnectGoogle,
}: SettingsProps) {
  return (
    <div className="max-w-3xl space-y-5">
      {/* Google Account Connection */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-100">Google Account (OAuth 2.0)</h3>
            <p className="mt-1 text-xs text-zinc-400">
              Diperlukan untuk mengunduh file privat yang dibagikan ke akun Anda dan membaca isi
              folder Google Drive.
            </p>
          </div>

          {authStatus.connected ? (
            <button
              onClick={onDisconnectGoogle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-300 transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Disconnect</span>
            </button>
          ) : (
            <button
              onClick={onConnectGoogle}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white text-xs font-medium transition-colors shrink-0"
            >
              <span>Connect Google Account</span>
            </button>
          )}
        </div>

        {authStatus.connected ? (
          <div className="p-3.5 rounded-xl bg-emerald-500/[0.06] border border-emerald-500/20 flex items-center gap-3 text-xs text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Terhubung sebagai <strong>{authStatus.user?.email || 'Akun Google'}</strong>. Token
              disimpan terenkripsi (AES-256-GCM) di backend.
            </span>
          </div>
        ) : !authStatus.configured ? (
          <div className="p-3.5 rounded-xl bg-amber-500/[0.06] border border-amber-500/20 flex items-start gap-3 text-xs text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-medium">OAuth Credentials Belum Dikonfigurasi di Server</p>
              <p className="mt-1 text-amber-200/80 leading-relaxed">
                File publik (&ldquo;Anyone with the link&rdquo;) tetap dapat diunduh tanpa OAuth.
                Untuk file privat &amp; folder, isi <code>GOOGLE_CLIENT_ID</code> dan{' '}
                <code>GOOGLE_CLIENT_SECRET</code> pada file <code>.env</code> sesuai petunjuk di{' '}
                <code>README.md</code>.
              </p>
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-[#0d0d0f] border border-white/[0.06] flex items-center gap-3 text-xs text-zinc-400">
            <CloudOff className="w-4 h-4 shrink-0" />
            <span>Belum terhubung. Klik Connect Google Account untuk memberi izin baca Drive.</span>
          </div>
        )}
      </div>

      {/* Download Engine Settings */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 space-y-5">
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
          <h3 className="text-sm font-semibold text-zinc-100">Download Engine &amp; Retries</h3>
          <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
            <Save className="w-3 h-3" /> Tersimpan otomatis
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Maximum Concurrent Downloads
            </label>
            <p className="text-[11px] text-zinc-500 mt-0.5">Default 3 agar server tetap stabil.</p>
            <select
              value={settings.maxConcurrentDownloads}
              onChange={(e) =>
                onUpdateSettings({ maxConcurrentDownloads: Number(e.target.value) })
              }
              className="mt-2 w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} koneksi paralel {n === 3 ? '(Default)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Auto Retry</label>
            <p className="text-[11px] text-zinc-500 mt-0.5">
              Ulangi otomatis saat kegagalan jaringan sementara.
            </p>
            <div className="mt-2 flex items-center gap-3">
              <button
                onClick={() => onUpdateSettings({ autoRetry: !settings.autoRetry })}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                  settings.autoRetry
                    ? 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300'
                    : 'bg-[#09090B] border-white/[0.08] text-zinc-400'
                }`}
              >
                {settings.autoRetry ? 'Aktif' : 'Nonaktif'}
              </button>
              {settings.autoRetry && (
                <select
                  value={settings.maxRetries}
                  onChange={(e) => onUpdateSettings({ maxRetries: Number(e.target.value) })}
                  className="px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200 focus:outline-none"
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      Maks {n}x retry
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>

        <div className="pt-2 border-t border-white/[0.06]">
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <span className="block text-xs font-medium text-zinc-300">
                Sertakan Subfolder saat Memindai Folder Drive
              </span>
              <span className="text-[11px] text-zinc-500">
                Ekstrak file secara rekursif dari seluruh subfolder di dalamnya.
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.includeSubfolders}
              onChange={(e) => onUpdateSettings({ includeSubfolders: e.target.checked })}
              className="rounded border-zinc-700 bg-zinc-900 text-indigo-500 focus:ring-indigo-500/40"
            />
          </label>
        </div>
      </div>

      {/* Export Formats & ZIP */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 space-y-5">
        <h3 className="text-sm font-semibold text-zinc-100 border-b border-white/[0.06] pb-3">
          Format Ekspor &amp; Kompresi ZIP
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-zinc-300">Google Docs</label>
            <select
              value={settings.exportFormats.docs}
              onChange={(e) =>
                onUpdateSettings({
                  exportFormats: {
                    ...settings.exportFormats,
                    docs: e.target.value as 'docx' | 'pdf',
                  },
                })
              }
              className="mt-2 w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200"
            >
              <option value="docx">DOCX (Word)</option>
              <option value="pdf">PDF Document</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Google Sheets</label>
            <select
              value={settings.exportFormats.sheets}
              onChange={(e) =>
                onUpdateSettings({
                  exportFormats: {
                    ...settings.exportFormats,
                    sheets: e.target.value as 'xlsx' | 'csv',
                  },
                })
              }
              className="mt-2 w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200"
            >
              <option value="xlsx">XLSX (Excel)</option>
              <option value="csv">CSV</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Google Slides</label>
            <select
              value={settings.exportFormats.slides}
              onChange={(e) =>
                onUpdateSettings({
                  exportFormats: {
                    ...settings.exportFormats,
                    slides: e.target.value as 'pptx' | 'pdf',
                  },
                })
              }
              className="mt-2 w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200"
            >
              <option value="pptx">PPTX (PowerPoint)</option>
              <option value="pdf">PDF Presentation</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/[0.06]">
          <div>
            <label className="block text-xs font-medium text-zinc-300">ZIP Compression</label>
            <select
              value={settings.zipCompressionLevel}
              onChange={(e) =>
                onUpdateSettings({ zipCompressionLevel: Number(e.target.value) as 0 | 6 | 9 })
              }
              className="mt-2 w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200"
            >
              <option value={0}>Store (Tanpa Kompresi — Tercepat)</option>
              <option value={6}>Balanced (Level 6 — Rekomendasi)</option>
              <option value={9}>Maximum (Level 9 — Ukuran Terkecil)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Theme Preferences</label>
            <select
              value={settings.theme}
              onChange={(e) => onUpdateSettings({ theme: e.target.value as 'dark' | 'midnight' })}
              className="mt-2 w-full px-3 py-2 rounded-lg bg-[#09090B] border border-white/[0.08] text-xs text-zinc-200"
            >
              <option value="dark">Obsidian Dark (#09090B)</option>
              <option value="midnight">Midnight Slate (#05060A)</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
