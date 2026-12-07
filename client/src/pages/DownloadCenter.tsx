import {
  Ban,
  RotateCw,
  FileArchive,
  Loader2,
  Download,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { DownloadJobState } from '../types';
import { formatBytes, formatEta, formatSpeed } from '../utils/format';
import { DownloadStatusBadge } from '../components/StatusBadge';
import { api } from '../api/client';

interface DownloadCenterProps {
  activeJob: DownloadJobState | null;
  onCancelJob: (jobId: string) => void;
  onCancelItem: (jobId: string, itemId: string) => void;
  onRetryItem: (jobId: string, itemId: string) => void;
  onGoCompleted: () => void;
}

export function DownloadCenter({
  activeJob,
  onCancelJob,
  onCancelItem,
  onRetryItem,
  onGoCompleted,
}: DownloadCenterProps) {
  if (!activeJob) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-12 text-center max-w-xl mx-auto">
        <p className="text-sm font-medium text-zinc-200">Belum ada antrean unduhan aktif</p>
        <p className="mt-1 text-xs text-zinc-500">
          Pilih tautan di halaman Extracted Links lalu klik Download Selected untuk memulai.
        </p>
      </div>
    );
  }

  const isRunning = activeJob.status === 'running';

  return (
    <div className="space-y-5">
      {/* Overall Progress Header */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-sm font-semibold text-zinc-100">
                Job #{activeJob.jobId.slice(0, 8)}
              </h2>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                {activeJob.completedFiles}/{activeJob.totalFiles} selesai
              </span>
              {activeJob.failedFiles > 0 && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-rose-500/10 text-rose-400">
                  {activeJob.failedFiles} gagal
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-zinc-400 font-mono">
              <span>
                {formatBytes(activeJob.bytesDownloaded)}
                {activeJob.totalBytes > 0 ? ` / ${formatBytes(activeJob.totalBytes)}` : ''}
              </span>
              {isRunning && <span>· {formatSpeed(activeJob.speedBps)}</span>}
              {isRunning && activeJob.etaSeconds !== null && (
                <span>· ETA {formatEta(activeJob.etaSeconds)}</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {isRunning && (
              <button
                onClick={() => onCancelJob(activeJob.jobId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-500/25 bg-rose-500/10 hover:bg-rose-500/20 text-xs font-medium text-rose-300 transition-colors"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Cancel All</span>
              </button>
            )}

            {activeJob.zipStatus === 'ready' && (
              <>
                <a
                  href={api.getZipDownloadUrl(activeJob.jobId)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white text-xs font-medium transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download ZIP ({formatBytes(activeJob.zipSize)})</span>
                </a>
                <button
                  onClick={onGoCompleted}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/[0.08] bg-[#09090B] hover:bg-white/[0.05] text-xs text-zinc-200"
                >
                  <span>Detail</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Overall Progress Bar */}
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-mono text-zinc-400">
            <span>
              {activeJob.zipStatus === 'generating'
                ? 'Mengemas file ke dalam arsip ZIP...'
                : isRunning
                  ? 'Mengunduh file secara paralel...'
                  : activeJob.status === 'completed'
                    ? 'Semua file selesai diunduh'
                    : activeJob.status === 'partial'
                      ? 'Selesai sebagian (ada file gagal)'
                      : activeJob.status === 'cancelled'
                        ? 'Dibatalkan oleh pengguna'
                        : 'Proses unduhan gagal'}
            </span>
            <span className="text-zinc-200">{activeJob.overallPercent}%</span>
          </div>
          <div className="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-200 ${
                activeJob.status === 'failed'
                  ? 'bg-rose-500'
                  : activeJob.status === 'completed'
                    ? 'bg-emerald-500'
                    : 'bg-indigo-500'
              }`}
              style={{ width: `${activeJob.overallPercent}%` }}
            />
          </div>
        </div>

        {/* ZIP Generation Banner */}
        {activeJob.zipStatus === 'generating' && (
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-xs text-indigo-300">
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            <span>Membuat arsip ZIP streaming... Harap tunggu sebentar.</span>
          </div>
        )}
        {activeJob.zipStatus === 'failed' && (
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-300">
            <FileArchive className="w-4 h-4 shrink-0" />
            <span>{activeJob.zipError || 'Gagal membuat ZIP.'}</span>
          </div>
        )}
      </div>

      {/* Queue Items */}
      <div className="rounded-xl border border-white/[0.08] bg-[#111113] divide-y divide-white/[0.06]">
        {activeJob.items.map((item) => {
          const itemRunning = item.status === 'downloading' || item.status === 'retrying' || item.status === 'queued';

          return (
            <div key={item.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-medium text-zinc-200 truncate">
                    {item.relativePath || item.savedFileName || item.fileName}
                  </p>
                  <DownloadStatusBadge status={item.status} />
                </div>

                <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      item.status === 'completed'
                        ? 'bg-emerald-500'
                        : item.status === 'failed'
                          ? 'bg-rose-500'
                          : 'bg-indigo-500'
                    }`}
                    style={{
                      width: `${
                        item.status === 'completed'
                          ? 100
                          : item.percent > 0
                            ? item.percent
                            : item.status === 'downloading'
                              ? 35
                              : 0
                      }%`,
                    }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-zinc-500">
                  <span>
                    {formatBytes(item.bytesDownloaded)}
                    {item.totalBytes ? ` / ${formatBytes(item.totalBytes)}` : ''}
                  </span>
                  {item.status === 'downloading' && <span>· {formatSpeed(item.speedBps)}</span>}
                  {item.status === 'downloading' && item.etaSeconds !== null && (
                    <span>· {formatEta(item.etaSeconds)}</span>
                  )}
                  {item.attempts > 1 && <span>· Percobaan #{item.attempts}</span>}
                </div>

                {item.error && (
                  <p className="flex items-center gap-1.5 text-[11px] text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate" title={item.error}>
                      {item.error}
                    </span>
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {itemRunning && (
                  <button
                    onClick={() => onCancelItem(activeJob.jobId, item.id)}
                    className="p-2 rounded-lg border border-white/[0.08] text-zinc-400 hover:text-rose-400 hover:border-rose-500/30 transition-colors"
                    title="Batalkan file ini"
                  >
                    <Ban className="w-3.5 h-3.5" />
                  </button>
                )}
                {(item.status === 'failed' || item.status === 'cancelled') && (
                  <button
                    onClick={() => onRetryItem(activeJob.jobId, item.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#09090B] hover:bg-white/[0.05] text-xs text-zinc-200 transition-colors"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                )}
                {item.status === 'completed' && (
                  <a
                    href={api.getFileDownloadUrl(item.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08] bg-[#09090B] hover:bg-white/[0.05] text-xs text-zinc-200 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>File</span>
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
