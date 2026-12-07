import { motion } from 'framer-motion';
import {
  FileText,
  Link2,
  CheckCircle2,
  XCircle,
  HardDrive,
  ArrowRight,
  HardDriveDownload,
  Activity,
} from 'lucide-react';
import { DashboardStats, NavTab } from '../types';
import { formatBytes, formatRelativeTime } from '../utils/format';

interface DashboardProps {
  stats: DashboardStats;
  onNavigate: (tab: NavTab) => void;
}

export function Dashboard({ stats, onNavigate }: DashboardProps) {
  const metrics = [
    {
      label: 'Total PDF Diproses',
      value: String(stats.totalPdfsProcessed),
      icon: FileText,
      accent: 'text-zinc-200',
    },
    {
      label: 'Total Link Ditemukan',
      value: String(stats.totalLinksFound),
      icon: Link2,
      accent: 'text-indigo-400',
    },
    {
      label: 'Berhasil Diunduh',
      value: String(stats.totalFilesDownloaded),
      icon: CheckCircle2,
      accent: 'text-emerald-400',
    },
    {
      label: 'Gagal Diunduh',
      value: String(stats.totalFilesFailed),
      icon: XCircle,
      accent: 'text-rose-400',
    },
    {
      label: 'Total Data Diunduh',
      value: formatBytes(stats.totalBytesDownloaded),
      icon: HardDrive,
      accent: 'text-zinc-200',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-6"
      >
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-indigo-500/10 border border-indigo-500/20 text-xs font-medium text-indigo-300">
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>DriveBatch Engine</span>
          </div>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-100">
            Ekstrak & unduh massal file Google Drive langsung dari PDF
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Unggah satu PDF, sistem membaca anotasi dan teks seluruh halaman, memvalidasi akses
            Google Drive API v3, lalu mengemas seluruh file asli ke dalam satu arsip ZIP secara
            streaming.
          </p>
        </div>

        <button
          onClick={() => onNavigate('scanner')}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-100 text-zinc-950 hover:bg-white text-sm font-medium transition-colors shrink-0"
        >
          <span>Mulai Upload PDF</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </motion.div>

      {/* Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        {metrics.map((m, idx) => {
          const Icon = m.icon;
          return (
            <motion.div
              key={m.label}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="rounded-xl border border-white/[0.08] bg-[#111113] p-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-400">{m.label}</span>
                <Icon className={`w-4 h-4 ${m.accent}`} />
              </div>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-zinc-100 font-mono">
                {m.value}
              </p>
            </motion.div>
          );
        })}
      </div>

      {/* Workflow + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Workflow Guide */}
        <div className="rounded-xl border border-white/[0.08] bg-[#111113] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-zinc-100">Alur Otomatisasi</h3>
          <ol className="space-y-3 text-xs text-zinc-400">
            {[
              ['1. Upload PDF', 'Seret dokumen PDF berisi tautan Google Drive atau Docs.'],
              ['2. Scan & Ekstrak', 'PDF.js membaca hyperlink anotasi, teks, dan URL terpotong.'],
              ['3. Validasi & Pilih', 'Periksa akses file, buka isi folder, lalu pilih target.'],
              ['4. Download & ZIP', 'Concurrent engine mengunduh file dan menyusun ZIP otomatis.'],
            ].map(([title, desc]) => (
              <li key={title} className="p-3 rounded-lg bg-[#0d0d0f] border border-white/[0.06]">
                <p className="font-medium text-zinc-200">{title}</p>
                <p className="mt-0.5 text-zinc-500">{desc}</p>
              </li>
            ))}
          </ol>
        </div>

        {/* Recent Activity */}
        <div className="lg:col-span-2 rounded-xl border border-white/[0.08] bg-[#111113] p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-zinc-400" />
              <h3 className="text-sm font-semibold text-zinc-100">Aktivitas Terbaru</h3>
            </div>
            <span className="text-xs text-zinc-500 font-mono">
              {stats.recentActivity.length} peristiwa
            </span>
          </div>

          {stats.recentActivity.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
              <p className="text-sm text-zinc-400">Belum ada aktivitas pemrosesan.</p>
              <p className="mt-1 text-xs text-zinc-500">
                Unggah PDF pertama Anda di menu Upload & Scanner untuk memulai.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] max-h-80 overflow-y-auto pr-1">
              {stats.recentActivity.map((item) => (
                <div key={item.id} className="py-3 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-zinc-200 truncate">{item.title}</p>
                    <p className="text-xs text-zinc-500 truncate mt-0.5">{item.detail}</p>
                  </div>
                  <span className="text-[11px] text-zinc-500 font-mono shrink-0">
                    {formatRelativeTime(item.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
