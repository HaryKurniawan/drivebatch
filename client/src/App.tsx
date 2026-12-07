import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, subscribeToJobProgress } from './api/client';
import {
  AppSettings,
  AuthStatus,
  DashboardStats,
  DownloadItemInput,
  DownloadItemState,
  DownloadJobState,
  ExtractedLink,
  FolderChildItem,
  NavTab,
  PdfScanResult,
  UploadedPdfResponse,
} from './types';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { ToastContainer } from './components/ToastContainer';
import { useToast } from './hooks/useToast';
import { Dashboard } from './pages/Dashboard';
import { UploadScanner } from './pages/UploadScanner';
import { ExtractedLinks } from './pages/ExtractedLinks';
import { DownloadCenter } from './pages/DownloadCenter';
import { CompletedDownloads } from './pages/CompletedDownloads';
import { Settings } from './pages/Settings';

const DEFAULT_SETTINGS: AppSettings = {
  maxConcurrentDownloads: 3,
  autoRetry: true,
  maxRetries: 2,
  exportFormats: { docs: 'docx', sheets: 'xlsx', slides: 'pptx' },
  zipCompressionLevel: 6,
  includeSubfolders: true,
  theme: 'dark',
};

const EMPTY_STATS: DashboardStats = {
  totalPdfsProcessed: 0,
  totalLinksFound: 0,
  totalFilesDownloaded: 0,
  totalFilesFailed: 0,
  totalBytesDownloaded: 0,
  recentActivity: [],
};

export function App() {
  const { toasts, push: pushToast, dismiss: dismissToast } = useToast();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [authStatus, setAuthStatus] = useState<AuthStatus>({ configured: false, connected: false });
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [stats, setStats] = useState<DashboardStats>(EMPTY_STATS);

  // PDF & Scan state
  const [uploadedPdf, setUploadedPdf] = useState<UploadedPdfResponse | null>(null);
  const [scanResult, setScanResult] = useState<PdfScanResult | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanError, setScanError] = useState<string | null>(null);

  // Links state
  const [links, setLinks] = useState<ExtractedLink[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isValidating, setIsValidating] = useState(false);

  // Downloads state
  const [jobs, setJobs] = useState<DownloadJobState[]>([]);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const sseUnsubRef = useRef<(() => void) | null>(null);

  const refreshStatsAndJobs = useCallback(async () => {
    try {
      const [statsRes, jobsRes] = await Promise.all([api.getStats(), api.getJobs()]);
      setStats(statsRes.stats);
      setJobs(jobsRes.jobs);
    } catch {
      // Ignore transient refresh failure
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    (async () => {
      try {
        const [auth, cfg, st, jb] = await Promise.all([
          api.getAuthStatus(),
          api.getSettings(),
          api.getStats(),
          api.getJobs(),
        ]);
        setAuthStatus(auth);
        setSettings(cfg.settings);
        setStats(st.stats);
        setJobs(jb.jobs);
        if (jb.jobs.length > 0) {
          setActiveJobId(jb.jobs[0].jobId);
        }
      } catch {
        // Initial boot fallback
      }
    })();

    const params = new URLSearchParams(window.location.search);
    const authParam = params.get('auth');
    if (authParam === 'success') {
      pushToast({
        type: 'success',
        title: 'Akun Google Terhubung',
        description: 'OAuth 2.0 aktif untuk mengakses file privat dan folder Drive.',
      });
      window.history.replaceState({}, '', window.location.pathname);
    } else if (authParam === 'error') {
      const reason = params.get('reason') || 'Autentikasi dibatalkan';
      pushToast({
        type: 'error',
        title: 'Gagal Menghubungkan Google',
        description: reason,
      });
      window.history.replaceState({}, '', window.location.pathname);
    }

    return () => {
      sseUnsubRef.current?.();
    };
  }, [pushToast]);

  const attachJobSse = useCallback(
    (jobId: string) => {
      sseUnsubRef.current?.();
      sseUnsubRef.current = subscribeToJobProgress(jobId, {
        onUpdate: (updatedJob) => {
          setJobs((prev) => {
            const exists = prev.some((j) => j.jobId === updatedJob.jobId);
            if (!exists) return [updatedJob, ...prev];
            return prev.map((j) => (j.jobId === updatedJob.jobId ? updatedJob : j));
          });
        },
        onDone: (finalJob) => {
          setJobs((prev) => prev.map((j) => (j.jobId === finalJob.jobId ? finalJob : j)));
          void refreshStatsAndJobs();

          if (finalJob.zipStatus === 'ready') {
            pushToast({
              type: 'success',
              title: 'ZIP Selesai Dibuat',
              description: `${finalJob.completedFiles} file berhasil dikemas ke ${finalJob.zipFileName}.`,
            });
          } else if (finalJob.status === 'failed') {
            pushToast({
              type: 'error',
              title: 'Download Gagal',
              description: 'Seluruh item dalam antrean gagal diunduh.',
            });
          } else if (finalJob.status === 'cancelled') {
            pushToast({
              type: 'warning',
              title: 'Download Dibatalkan',
              description: 'Proses unduhan telah dihentikan.',
            });
          }
        },
      });
    },
    [pushToast, refreshStatsAndJobs]
  );

  const handleConnectGoogle = async () => {
    try {
      const { authUrl } = await api.getGoogleAuthUrl();
      window.location.href = authUrl;
    } catch (err: any) {
      pushToast({
        type: 'warning',
        title: 'Google OAuth Belum Dikonfigurasi',
        description: err?.message || 'Periksa Settings & .env untuk kredensial Google OAuth.',
      });
      setActiveTab('settings');
    }
  };

  const handleDisconnectGoogle = async () => {
    try {
      await api.logoutGoogle();
      const auth = await api.getAuthStatus();
      setAuthStatus(auth);
      pushToast({ type: 'info', title: 'Akun Google Diputuskan' });
      void refreshStatsAndJobs();
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Gagal Memutuskan Akun', description: err?.message });
    }
  };

  const handleFileSelected = async (file: File) => {
    setScanError(null);
    setScanResult(null);
    setScanProgress(0);
    setIsUploading(true);

    try {
      const res = await api.uploadPdf(file);
      setUploadedPdf(res);
      pushToast({
        type: 'success',
        title: 'PDF Berhasil Diunggah',
        description: res.fileName,
      });
      void refreshStatsAndJobs();
    } catch (err: any) {
      const msg = err?.message || 'Gagal mengunggah file PDF.';
      setScanError(msg);
      pushToast({ type: 'error', title: 'Upload Gagal', description: msg });
    } finally {
      setIsUploading(false);
    }
  };

  const handleValidateLinks = useCallback(
    async (targetLinks?: ExtractedLink[]) => {
      const toCheck = targetLinks || links;
      if (toCheck.length === 0) return;

      setIsValidating(true);
      try {
        const { links: validated } = await api.validateLinks(toCheck);
        const byId = new Map(validated.map((v) => [v.id, v]));
        setLinks((prev) => prev.map((item) => byId.get(item.id) || item));
        pushToast({
          type: 'info',
          title: 'Validasi Akses Selesai',
          description: `${validated.filter((v) => v.accessStatus === 'accessible').length} dari ${validated.length} tautan dapat diakses.`,
        });
      } catch (err: any) {
        pushToast({
          type: 'error',
          title: 'Gagal Memeriksa Akses',
          description: err?.message,
        });
      } finally {
        setIsValidating(false);
      }
    },
    [links, pushToast]
  );

  const handleStartScan = async () => {
    if (!uploadedPdf) return;
    setScanError(null);
    setIsScanning(true);
    setScanProgress(15);

    const timer = setInterval(() => {
      setScanProgress((p) => (p < 85 ? p + 12 : p));
    }, 220);

    try {
      const result = await api.scanPdf(uploadedPdf.pdfId);
      clearInterval(timer);
      setScanProgress(100);
      setScanResult(result);
      setLinks(result.links);
      setSelectedIds(new Set(result.links.map((l) => l.id)));

      if (result.uniqueLinksCount > 0) {
        pushToast({
          type: 'success',
          title: 'Scan PDF Berhasil',
          description: `${result.uniqueLinksCount} tautan Google Drive ditemukan di ${result.pageCount} halaman.`,
        });
        // Automatically validate extracted links
        setIsValidating(true);
        api
          .validateLinks(result.links)
          .then(({ links: validated }) => {
            setLinks(validated);
          })
          .catch(() => {})
          .finally(() => setIsValidating(false));
      } else {
        pushToast({
          type: 'warning',
          title: 'Tidak Ada Tautan Google Drive',
          description: `Memindai ${result.pageCount} halaman tanpa menemukan link Google Drive.`,
        });
      }

      void refreshStatsAndJobs();
    } catch (err: any) {
      clearInterval(timer);
      setScanProgress(0);
      const msg = err?.message || 'Gagal memindai PDF.';
      setScanError(msg);
      pushToast({ type: 'error', title: 'Scan Gagal', description: msg });
    } finally {
      setIsScanning(false);
    }
  };

  const launchDownloadJob = async (items: DownloadItemInput[]) => {
    if (items.length === 0) {
      pushToast({
        type: 'warning',
        title: 'Tidak Ada File Siap Unduh',
        description: 'Pastikan link dapat diakses atau ekspansi folder terlebih dahulu.',
      });
      return;
    }

    try {
      const { job } = await api.startDownload(items);
      setJobs((prev) => [job, ...prev]);
      setActiveJobId(job.jobId);
      setActiveTab('downloads');
      attachJobSse(job.jobId);

      pushToast({
        type: 'info',
        title: 'Download Dimulai',
        description: `Mengunduh ${items.length} file ke antrean...`,
      });
    } catch (err: any) {
      pushToast({
        type: 'error',
        title: 'Gagal Memulai Download',
        description: err?.message,
      });
    }
  };

  const handleStartDownloadSelected = () => {
    const selectedLinks = links.filter((l) => selectedIds.has(l.id));
    const items: DownloadItemInput[] = [];

    for (const link of selectedLinks) {
      if (link.kind === 'drive_folder') {
        if (link.folderChildren && link.folderChildren.length > 0) {
          for (const child of link.folderChildren) {
            items.push({
              id: `${child.kind}:${child.driveId}`,
              driveId: child.driveId,
              kind: child.kind,
              url: child.url,
              fileName: child.name,
              mimeType: child.mimeType,
              fileSize: child.size,
              relativePath: `${link.fileName || 'Folder'}/${child.path}`,
            });
          }
        } else {
          pushToast({
            type: 'warning',
            title: `Folder ${link.fileName || link.driveId} Kosong / Terkunci`,
            description:
              link.accessMessage ||
              'Klik Cek Akses atau hubungkan Google Account untuk membaca isi folder.',
          });
        }
      } else {
        items.push({
          id: link.id,
          driveId: link.driveId,
          kind: link.kind,
          url: link.url,
          fileName: link.fileName,
          mimeType: link.mimeType,
          fileSize: link.fileSize,
          exportFormat: link.exportFormat,
        });
      }
    }

    void launchDownloadJob(items);
  };

  const handleDownloadFolderChildren = (children: FolderChildItem[]) => {
    const items: DownloadItemInput[] = children.map((child) => ({
      id: `${child.kind}:${child.driveId}`,
      driveId: child.driveId,
      kind: child.kind,
      url: child.url,
      fileName: child.name,
      mimeType: child.mimeType,
      fileSize: child.size,
      relativePath: child.path,
    }));
    void launchDownloadJob(items);
  };

  const handleCancelJob = async (jobId: string) => {
    try {
      await api.cancelDownload(jobId);
      pushToast({ type: 'warning', title: 'Membatalkan semua unduhan...' });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Gagal Membatalkan', description: err?.message });
    }
  };

  const handleCancelItem = async (jobId: string, itemId: string) => {
    try {
      await api.cancelDownload(jobId, itemId);
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Gagal Membatalkan Item', description: err?.message });
    }
  };

  const handleRetryItem = async (jobId: string, itemId: string) => {
    try {
      await api.retryDownloadItem(jobId, itemId);
      attachJobSse(jobId);
      pushToast({ type: 'info', title: 'Mengulangi unduhan file...' });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Gagal Mengulangi', description: err?.message });
    }
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    try {
      const { settings: updated } = await api.updateSettings(patch);
      setSettings(updated);
      pushToast({ type: 'success', title: 'Pengaturan Disimpan' });
    } catch (err: any) {
      pushToast({ type: 'error', title: 'Gagal Menyimpan Pengaturan', description: err?.message });
    }
  };

  const activeJob = useMemo(
    () => jobs.find((j) => j.jobId === activeJobId) || jobs[0] || null,
    [jobs, activeJobId]
  );

  const downloadItemsById = useMemo(() => {
    const map = new Map<string, DownloadItemState>();
    for (const job of [...jobs].reverse()) {
      for (const item of job.items) {
        map.set(item.id, item);
      }
    }
    return map;
  }, [jobs]);

  const activeDownloadsCount = useMemo(
    () =>
      activeJob && activeJob.status === 'running'
        ? activeJob.items.filter(
            (i) => i.status === 'queued' || i.status === 'downloading' || i.status === 'retrying'
          ).length
        : 0,
    [activeJob]
  );

  const completedFilesCount = useMemo(
    () => jobs.reduce((acc, j) => acc + j.completedFiles, 0),
    [jobs]
  );

  return (
    <div className="min-h-screen flex bg-[var(--bg-root)] text-zinc-100">
      {/* Desktop Sidebar */}
      <div className="hidden lg:flex">
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          linksCount={links.length}
          activeDownloadsCount={activeDownloadsCount}
          completedCount={completedFilesCount}
          authStatus={authStatus}
          onConnectGoogle={handleConnectGoogle}
        />
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 flex">
            <Sidebar
              activeTab={activeTab}
              onSelectTab={(tab) => {
                setActiveTab(tab);
                setMobileNavOpen(false);
              }}
              linksCount={links.length}
              activeDownloadsCount={activeDownloadsCount}
              completedCount={completedFilesCount}
              authStatus={authStatus}
              onConnectGoogle={handleConnectGoogle}
            />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <Header
          activeTab={activeTab}
          authStatus={authStatus}
          onConnectGoogle={handleConnectGoogle}
          onToggleMobileNav={() => setMobileNavOpen((v) => !v)}
        />

        <main className="flex-1 p-5 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <Dashboard stats={stats} onNavigate={setActiveTab} />
          )}

          {activeTab === 'scanner' && (
            <UploadScanner
              uploadedPdf={uploadedPdf}
              scanResult={scanResult}
              isUploading={isUploading}
              isScanning={isScanning}
              scanProgress={scanProgress}
              error={scanError}
              onFileSelected={handleFileSelected}
              onStartScan={handleStartScan}
              onViewLinks={() => setActiveTab('links')}
            />
          )}

          {activeTab === 'links' && (
            <ExtractedLinks
              links={links}
              selectedIds={selectedIds}
              downloadItemsById={downloadItemsById}
              isValidating={isValidating}
              onToggleSelect={(id) => {
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(id)) next.delete(id);
                  else next.add(id);
                  return next;
                });
              }}
              onSelectAll={(ids) => setSelectedIds(new Set(ids))}
              onRemoveLinks={(ids) => {
                const removeSet = new Set(ids);
                setLinks((prev) => prev.filter((l) => !removeSet.has(l.id)));
                setSelectedIds((prev) => {
                  const next = new Set(prev);
                  ids.forEach((id) => next.delete(id));
                  return next;
                });
              }}
              onValidateLinks={handleValidateLinks}
              onStartDownloadSelected={handleStartDownloadSelected}
              onDownloadFolderChildren={handleDownloadFolderChildren}
            />
          )}

          {activeTab === 'downloads' && (
            <DownloadCenter
              activeJob={activeJob}
              onCancelJob={handleCancelJob}
              onCancelItem={handleCancelItem}
              onRetryItem={handleRetryItem}
              onGoCompleted={() => setActiveTab('completed')}
            />
          )}

          {activeTab === 'completed' && <CompletedDownloads jobs={jobs} />}

          {activeTab === 'settings' && (
            <Settings
              settings={settings}
              authStatus={authStatus}
              onUpdateSettings={handleUpdateSettings}
              onConnectGoogle={handleConnectGoogle}
              onDisconnectGoogle={handleDisconnectGoogle}
            />
          )}
        </main>
      </div>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
