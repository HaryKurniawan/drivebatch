import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  UploadCloud,
  FileText,
  ScanSearch,
  CheckCircle2,
  Loader2,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';
import { PdfScanResult, UploadedPdfResponse } from '../types';
import { formatBytes } from '../utils/format';

interface UploadScannerProps {
  uploadedPdf: UploadedPdfResponse | null;
  scanResult: PdfScanResult | null;
  isUploading: boolean;
  isScanning: boolean;
  scanProgress: number;
  error: string | null;
  onFileSelected: (file: File) => void;
  onStartScan: () => void;
  onViewLinks: () => void;
}

export function UploadScanner({
  uploadedPdf,
  scanResult,
  isUploading,
  isScanning,
  scanProgress,
  error,
  onFileSelected,
  onStartScan,
  onViewLinks,
}: UploadScannerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onFileSelected(file);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Drag & Drop Zone */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        onClick={() => !isUploading && !isScanning && inputRef.current?.click()}
        className={`relative rounded-2xl border-2 border-dashed p-10 text-center cursor-pointer transition-all ${
          isDragging
            ? 'border-indigo-400 bg-indigo-500/[0.06]'
            : 'border-white/[0.12] bg-[#111113] hover:border-white/[0.22] hover:bg-[#141417]'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFileSelected(file);
            e.target.value = '';
          }}
        />

        <div className="w-12 h-12 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center mx-auto">
          {isUploading ? (
            <Loader2 className="w-5 h-5 text-indigo-400 animate-spin" />
          ) : (
            <UploadCloud className="w-5 h-5 text-zinc-300" />
          )}
        </div>

        <h3 className="mt-4 text-sm font-semibold text-zinc-100">
          {isUploading ? 'Mengunggah PDF...' : 'Seret & lepas file PDF di sini'}
        </h3>
        <p className="mt-1.5 text-xs text-zinc-400">
          Atau klik untuk memilih file PDF dari perangkat Anda (maksimal 50 MB)
        </p>
        <p className="mt-3 text-[11px] text-zinc-500 font-mono">
          Mendukung drive.google.com/file, /open, /uc, /folders & docs.google.com
        </p>
      </motion.div>

      {/* Error Message */}
      {error && (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-4 flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <p className="text-xs text-rose-300">{error}</p>
        </div>
      )}

      {/* Uploaded File Metadata & Scanner Control */}
      {uploadedPdf && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5 space-y-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5 text-indigo-400" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-zinc-100 truncate">{uploadedPdf.fileName}</p>
                <div className="mt-0.5 flex items-center gap-3 text-xs text-zinc-400 font-mono">
                  <span>{formatBytes(uploadedPdf.fileSize)}</span>
                  {scanResult && <span>· {scanResult.pageCount} halaman</span>}
                  {scanResult && (
                    <span className="text-emerald-400">
                      · {scanResult.uniqueLinksCount} link ditemukan
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                onClick={onStartScan}
                disabled={isScanning || isUploading}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium bg-zinc-100 text-zinc-950 hover:bg-white disabled:opacity-50 transition-colors"
              >
                {isScanning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Memindai...</span>
                  </>
                ) : (
                  <>
                    <ScanSearch className="w-3.5 h-3.5" />
                    <span>{scanResult ? 'Scan Ulang' : 'Start Scan'}</span>
                  </>
                )}
              </button>

              {scanResult && scanResult.uniqueLinksCount > 0 && (
                <button
                  onClick={onViewLinks}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium border border-indigo-500/30 bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 transition-colors"
                >
                  <span>Lihat Hasil</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Scanning Progress */}
          {(isScanning || scanResult) && (
            <div className="space-y-2 pt-2 border-t border-white/[0.06]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400 flex items-center gap-1.5">
                  {scanResult && !isScanning ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-zinc-200">
                        Scan selesai dalam {scanResult.scanDurationMs} ms
                      </span>
                    </>
                  ) : (
                    <span>Membaca anotasi hyperlink & teks halaman PDF...</span>
                  )}
                </span>
                <span className="font-mono text-zinc-300">{scanProgress}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                  style={{ width: `${scanProgress}%` }}
                />
              </div>
            </div>
          )}

          {/* Scan Summary Breakdown */}
          {scanResult && (
            <div className="grid grid-cols-3 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-[#0d0d0f] border border-white/[0.06]">
                <p className="text-[11px] text-zinc-500">Halaman Dipindai</p>
                <p className="mt-1 text-base font-semibold font-mono text-zinc-100">
                  {scanResult.pageCount}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#0d0d0f] border border-white/[0.06]">
                <p className="text-[11px] text-zinc-500">Total Match Mentah</p>
                <p className="mt-1 text-base font-semibold font-mono text-zinc-100">
                  {scanResult.totalRawMatches}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#0d0d0f] border border-white/[0.06]">
                <p className="text-[11px] text-zinc-500">Link Unik Bersih</p>
                <p className="mt-1 text-base font-semibold font-mono text-emerald-400">
                  {scanResult.uniqueLinksCount}
                </p>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </div>
  );
}
