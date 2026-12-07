import { CheckCircle2, CloudOff, Menu } from 'lucide-react';
import { AuthStatus, NavTab } from '../types';

interface HeaderProps {
  activeTab: NavTab;
  authStatus: AuthStatus;
  onConnectGoogle: () => void;
  onToggleMobileNav: () => void;
}

const TITLES: Record<NavTab, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Overview',
    subtitle: 'Ringkasan pemrosesan PDF, ekstraksi tautan, dan statistik unduhan.',
  },
  scanner: {
    title: 'Upload & Scanner',
    subtitle: 'Unggah dokumen PDF dan ekstrak seluruh tautan Google Drive secara otomatis.',
  },
  links: {
    title: 'Extracted Links',
    subtitle: 'Verifikasi akses, filter jenis file, dan pilih file yang ingin diunduh.',
  },
  downloads: {
    title: 'Download Center',
    subtitle: 'Pantau antrean unduhan real-time, kecepatan transfer, dan pembuatan ZIP.',
  },
  completed: {
    title: 'Completed Downloads',
    subtitle: 'Unduh paket arsip ZIP atau ambil file individual yang telah selesai.',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Konfigurasi koneksi Google OAuth, concurrency, format ekspor, dan ZIP.',
  },
};

export function Header({ activeTab, authStatus, onConnectGoogle, onToggleMobileNav }: HeaderProps) {
  const meta = TITLES[activeTab];

  return (
    <header className="h-14 shrink-0 px-6 border-b border-white/[0.08] bg-[#09090B]/80 backdrop-blur-md flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onToggleMobileNav}
          className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.06]"
          aria-label="Toggle menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="text-sm font-semibold text-zinc-100 truncate">{meta.title}</h1>
          <p className="text-xs text-zinc-500 truncate hidden sm:block">{meta.subtitle}</p>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {authStatus.connected ? (
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/10 text-xs text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{authStatus.user?.email || 'Connected'}</span>
          </div>
        ) : (
          <button
            onClick={onConnectGoogle}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/[0.09] bg-[#111113] hover:bg-white/[0.06] text-xs font-medium text-zinc-200 transition-colors"
          >
            <CloudOff className="w-3.5 h-3.5 text-zinc-400" />
            <span>{authStatus.configured ? 'Connect Google' : 'Mode Publik'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
