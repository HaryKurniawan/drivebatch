import { AccessStatus, DownloadItemStatus } from '../types';

export function AccessBadge({ status, message }: { status: AccessStatus; message?: string }) {
  const styles: Record<AccessStatus, { label: string; cls: string }> = {
    unknown: {
      label: 'Belum Dicek',
      cls: 'bg-zinc-800/80 text-zinc-400 border-zinc-700/60',
    },
    accessible: {
      label: 'Dapat Diakses',
      cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    },
    requires_auth: {
      label: 'Perlu Login',
      cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    },
    access_denied: {
      label: 'Akses Ditolak',
      cls: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    },
    not_found: {
      label: 'Tidak Ditemukan',
      cls: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    },
    blocked_by_google_gate: {
      label: 'Verifikasi Google',
      cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    },
    invalid: {
      label: 'URL Tidak Valid',
      cls: 'bg-zinc-800 text-zinc-400 border-zinc-700',
    },
  };

  const cfg = styles[status] || styles.unknown;

  return (
    <span
      title={message || cfg.label}
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

export function DownloadStatusBadge({ status }: { status?: DownloadItemStatus }) {
  if (!status) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border bg-zinc-900 text-zinc-500 border-white/[0.06]">
        Siap
      </span>
    );
  }

  const styles: Record<DownloadItemStatus, { label: string; cls: string }> = {
    queued: {
      label: 'Antrean',
      cls: 'bg-zinc-800/80 text-zinc-300 border-zinc-700/60',
    },
    downloading: {
      label: 'Mengunduh',
      cls: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/25',
    },
    retrying: {
      label: 'Mengulang',
      cls: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    },
    completed: {
      label: 'Selesai',
      cls: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    },
    failed: {
      label: 'Gagal',
      cls: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
    },
    cancelled: {
      label: 'Dibatalkan',
      cls: 'bg-zinc-800/60 text-zinc-500 border-zinc-700/50',
    },
  };

  const cfg = styles[status];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}
