import { FileArchive, Download, CheckCircle2, AlertTriangle } from 'lucide-react';
import { DownloadJobState } from '../types';
import { formatBytes, getKindLabel } from '../utils/format';
import { api } from '../api/client';
import { DownloadStatusBadge } from '../components/StatusBadge';

interface CompletedDownloadsProps {
  jobs: DownloadJobState[];
}

export function CompletedDownloads({ jobs }: CompletedDownloadsProps) {
  const finishedJobs = jobs.filter(
    (j) => j.completedFiles > 0 || j.status === 'completed' || j.status === 'partial'
  );

  if (finishedJobs.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-12 text-center max-w-xl mx-auto">
        <p className="text-sm font-medium text-zinc-200">Belum ada unduhan yang selesai</p>
        <p className="mt-1 text-xs text-zinc-500">
          File yang berhasil diunduh dan paket arsip ZIP akan muncul di halaman ini.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {finishedJobs.map((job) => {
        const succeeded = job.items.filter((i) => i.status === 'completed');
        const failed = job.items.filter((i) => i.status === 'failed');

        return (
          <div
            key={job.jobId}
            className="rounded-2xl border border-white/[0.08] bg-[#111113] overflow-hidden"
          >
            {/* ZIP Summary Header */}
            <div className="p-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#131316]">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center shrink-0">
                  <FileArchive className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-zinc-100">
                      {job.zipFileName || `Archive_${job.jobId.slice(0, 8)}.zip`}
                    </h3>
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
                      {succeeded.length} file
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-400 font-mono">
                    Ukuran ZIP: {formatBytes(job.zipSize)} · Total unduhan:{' '}
                    {formatBytes(job.bytesDownloaded)}
                  </p>
                </div>
              </div>

              {job.zipStatus === 'ready' && (
                <a
                  href={api.getZipDownloadUrl(job.jobId)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white text-xs font-medium transition-colors shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download ZIP</span>
                </a>
              )}
            </div>

            {/* Failed files notice if partial */}
            {failed.length > 0 && (
              <div className="px-5 py-3 bg-amber-500/[0.06] border-b border-amber-500/15 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-200/90">
                  <p className="font-medium">
                    {failed.length} file gagal diunduh (ZIP tetap dibuat dari file yang berhasil):
                  </p>
                  <ul className="mt-1 list-disc list-inside text-amber-300/80 space-y-0.5">
                    {failed.map((f) => (
                      <li key={f.id}>
                        {f.fileName} — {f.error || 'Gagal'}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Individual Files Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.06] text-[11px] uppercase tracking-wider text-zinc-500 bg-[#0d0d0f]">
                    <th className="py-2.5 px-5">Nama File</th>
                    <th className="py-2.5 px-4">Format</th>
                    <th className="py-2.5 px-4">Ukuran</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-5 text-right">Unduh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {succeeded.map((item) => (
                    <tr key={item.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-5 font-medium text-zinc-200">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          <span className="truncate max-w-xs">
                            {item.savedFileName || item.fileName}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-zinc-400 font-mono">
                        {item.exportFormat ? item.exportFormat.toUpperCase() : getKindLabel(item.kind)}
                      </td>
                      <td className="py-3 px-4 text-zinc-400 font-mono">
                        {formatBytes(item.bytesDownloaded)}
                      </td>
                      <td className="py-3 px-4">
                        <DownloadStatusBadge status={item.status} />
                      </td>
                      <td className="py-3 px-5 text-right">
                        <a
                          href={api.getFileDownloadUrl(item.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border border-white/[0.08] bg-[#09090B] hover:bg-white/[0.06] text-zinc-200 transition-colors"
                        >
                          <Download className="w-3 h-3" />
                          <span>Download</span>
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}
