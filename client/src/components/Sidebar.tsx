import {
  LayoutDashboard,
  FileUp,
  Link2,
  DownloadCloud,
  FolderCheck,
  Settings,
  HardDriveDownload,
} from 'lucide-react';
import { AuthStatus, NavTab } from '../types';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  linksCount: number;
  activeDownloadsCount: number;
  completedCount: number;
  authStatus: AuthStatus;
  onConnectGoogle: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  linksCount,
  activeDownloadsCount,
  completedCount,
  authStatus,
  onConnectGoogle,
}: SidebarProps) {
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'scanner', label: 'Upload & Scanner', icon: FileUp },
    { id: 'links', label: 'Extracted Links', icon: Link2, badge: linksCount || undefined },
    {
      id: 'downloads',
      label: 'Download Center',
      icon: DownloadCloud,
      badge: activeDownloadsCount || undefined,
    },
    {
      id: 'completed',
      label: 'Completed',
      icon: FolderCheck,
      badge: completedCount || undefined,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <aside className="w-64 shrink-0 border-r border-white/[0.08] bg-[#0b0b0d] flex flex-col justify-between">
      <div>
        {/* Brand */}
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-white/[0.08]">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center">
            <HardDriveDownload className="w-4 h-4 text-indigo-400" />
          </div>
          <div>
            <span className="text-sm font-semibold tracking-tight text-zinc-100">DriveBatch</span>
            <span className="ml-2 text-[10px] font-medium px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400">
              v1.0
            </span>
          </div>
        </div>

        {/* Navigation */}
        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-white/[0.08] text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${active ? 'text-indigo-400' : 'text-zinc-500'}`} />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 text-[11px] rounded-md font-mono ${
                      active
                        ? 'bg-indigo-500/20 text-indigo-300'
                        : 'bg-white/[0.06] text-zinc-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Google Connection Card */}
      <div className="p-3 border-t border-white/[0.08]">
        {authStatus.connected ? (
          <div className="p-3 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.05]">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="text-xs font-medium text-emerald-300 truncate">
                Google Terhubung
              </span>
            </div>
            <p className="mt-1 text-[11px] text-zinc-400 truncate">
              {authStatus.user?.email || 'OAuth 2.0 Aktif'}
            </p>
          </div>
        ) : (
          <div className="p-3 rounded-xl border border-white/[0.08] bg-[#111113]">
            <p className="text-xs font-medium text-zinc-200">Akses File Privat</p>
            <p className="mt-1 text-[11px] text-zinc-500 leading-relaxed">
              Hubungkan Google untuk mengunduh file non-publik & folder.
            </p>
            <button
              onClick={onConnectGoogle}
              className="mt-2.5 w-full py-1.5 px-2.5 rounded-lg text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white transition-colors"
            >
              Connect Google Account
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
