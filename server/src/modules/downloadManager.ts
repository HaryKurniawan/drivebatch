import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { v4 as uuidv4 } from 'uuid';
import { config } from '../config.js';
import {
  ActivityLogItem,
  AppSettings,
  DashboardStats,
  DownloadItemInput,
  DownloadItemState,
  DownloadItemStatus,
  DownloadJobState,
} from '../types.js';
import { openGoogleDriveDownloadStream } from './googleDriveService.js';
import { progressTracker } from './progressTracker.js';
import { generateJobZip } from './zipGenerator.js';
import { resolveSafePath, sanitizeFileName } from './fileValidator.js';

interface InternalJobContext {
  state: DownloadJobState;
  jobDir: string;
  filesDir: string;
  sessionId?: string;
  settings: AppSettings;
  abortController: AbortController;
  itemAbortControllers: Map<string, AbortController>;
  cancelled: boolean;
}

class DownloadManager {
  private jobs = new Map<string, InternalJobContext>();
  private fileIndex = new Map<string, { localPath: string; fileName: string; mimeType?: string | null }>();

  public stats: DashboardStats = {
    totalPdfsProcessed: 0,
    totalLinksFound: 0,
    totalFilesDownloaded: 0,
    totalFilesFailed: 0,
    totalBytesDownloaded: 0,
    recentActivity: [],
  };

  public recordActivity(
    type: ActivityLogItem['type'],
    title: string,
    detail: string
  ): void {
    this.stats.recentActivity.unshift({
      id: uuidv4(),
      timestamp: new Date().toISOString(),
      type,
      title,
      detail,
    });
    if (this.stats.recentActivity.length > 30) {
      this.stats.recentActivity.length = 30;
    }
  }

  public getJob(jobId: string): DownloadJobState | undefined {
    return this.jobs.get(jobId)?.state;
  }

  public getAllJobs(): DownloadJobState[] {
    return Array.from(this.jobs.values())
      .map((ctx) => ctx.state)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  public getDownloadableFile(fileId: string): { localPath: string; fileName: string; mimeType?: string | null } | undefined {
    return this.fileIndex.get(fileId);
  }

  public async startJob(
    itemsInput: DownloadItemInput[],
    sessionId: string | undefined,
    settings: AppSettings
  ): Promise<DownloadJobState> {
    const jobId = uuidv4();
    const jobDir = resolveSafePath(config.jobsDir, jobId);
    const filesDir = resolveSafePath(jobDir, 'files');
    await fsp.mkdir(filesDir, { recursive: true });

    const items: DownloadItemState[] = itemsInput.map((input) => ({
      id: input.id,
      driveId: input.driveId,
      kind: input.kind,
      url: input.url,
      fileName: sanitizeFileName(input.fileName || `drive_${input.driveId.slice(0, 10)}`),
      mimeType: input.mimeType || null,
      exportFormat: input.exportFormat,
      relativePath: input.relativePath,
      status: 'queued',
      bytesDownloaded: 0,
      totalBytes: input.fileSize ?? null,
      percent: 0,
      speedBps: 0,
      etaSeconds: null,
      attempts: 0,
    }));

    const initialTotalBytes = items.reduce((acc, item) => acc + (item.totalBytes || 0), 0);

    const state: DownloadJobState = {
      jobId,
      status: 'running',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      totalFiles: items.length,
      completedFiles: 0,
      failedFiles: 0,
      cancelledFiles: 0,
      bytesDownloaded: 0,
      totalBytes: initialTotalBytes,
      overallPercent: 0,
      speedBps: 0,
      etaSeconds: null,
      zipStatus: 'idle',
      items,
    };

    const ctx: InternalJobContext = {
      state,
      jobDir,
      filesDir,
      sessionId,
      settings: {
        ...settings,
        maxConcurrentDownloads: Math.min(Math.max(settings.maxConcurrentDownloads || 3, 1), 6),
      },
      abortController: new AbortController(),
      itemAbortControllers: new Map(),
      cancelled: false,
    };

    this.jobs.set(jobId, ctx);
    this.recordActivity(
      'download_start',
      `Download dimulai (${items.length} file)`,
      `Job ${jobId.slice(0, 8)} dengan concurrency ${ctx.settings.maxConcurrentDownloads}`
    );

    // Run queue asynchronously in background
    void this.executeJob(ctx);

    return state;
  }

  public cancelJob(jobId: string): boolean {
    const ctx = this.jobs.get(jobId);
    if (!ctx) return false;

    ctx.cancelled = true;
    ctx.abortController.abort();
    for (const ctrl of ctx.itemAbortControllers.values()) {
      ctrl.abort();
    }

    for (const item of ctx.state.items) {
      if (item.status === 'queued' || item.status === 'downloading' || item.status === 'retrying') {
        item.status = 'cancelled';
        item.speedBps = 0;
        item.etaSeconds = null;
      }
    }

    this.recomputeAggregates(ctx);
    ctx.state.status = 'cancelled';
    progressTracker.emitDone(ctx.state);
    return true;
  }

  public cancelItem(jobId: string, itemId: string): boolean {
    const ctx = this.jobs.get(jobId);
    if (!ctx) return false;
    const item = ctx.state.items.find((i) => i.id === itemId);
    if (!item) return false;

    const itemCtrl = ctx.itemAbortControllers.get(itemId);
    if (itemCtrl) {
      itemCtrl.abort();
    }
    if (item.status === 'queued' || item.status === 'downloading' || item.status === 'retrying') {
      item.status = 'cancelled';
      item.speedBps = 0;
      item.etaSeconds = null;
      this.recomputeAggregates(ctx);
      progressTracker.emitProgress(ctx.state, true);
      return true;
    }
    return false;
  }

  public async retryItem(jobId: string, itemId: string): Promise<boolean> {
    const ctx = this.jobs.get(jobId);
    if (!ctx) return false;
    const item = ctx.state.items.find((i) => i.id === itemId);
    if (!item || (item.status !== 'failed' && item.status !== 'cancelled')) return false;

    ctx.cancelled = false;
    item.status = 'queued';
    item.error = undefined;
    item.bytesDownloaded = 0;
    item.percent = 0;
    item.speedBps = 0;
    item.etaSeconds = null;

    if (ctx.state.status !== 'running') {
      ctx.state.status = 'running';
      ctx.state.zipStatus = 'idle';
      ctx.abortController = new AbortController();
      void this.executeSingleRetryPass(ctx, item);
    }
    this.recomputeAggregates(ctx);
    progressTracker.emitProgress(ctx.state, true);
    return true;
  }

  private async executeSingleRetryPass(ctx: InternalJobContext, item: DownloadItemState): Promise<void> {
    await this.downloadWithRetries(ctx, item);
    await this.finalizeJob(ctx);
  }

  private async executeJob(ctx: InternalJobContext): Promise<void> {
    const queue = [...ctx.state.items];
    const concurrency = ctx.settings.maxConcurrentDownloads;

    const worker = async () => {
      while (!ctx.cancelled) {
        const nextItem = queue.shift();
        if (!nextItem) break;
        if (nextItem.status === 'cancelled') continue;
        await this.downloadWithRetries(ctx, nextItem);
      }
    };

    const workers = Array.from({ length: Math.min(concurrency, Math.max(1, queue.length)) }, () =>
      worker()
    );
    await Promise.all(workers);
    await this.finalizeJob(ctx);
  }

  private async finalizeJob(ctx: InternalJobContext): Promise<void> {
    this.recomputeAggregates(ctx);

    const completedItems = ctx.state.items.filter((i) => i.status === 'completed');
    const failedItems = ctx.state.items.filter((i) => i.status === 'failed');

    if (ctx.cancelled && completedItems.length === 0) {
      ctx.state.status = 'cancelled';
      progressTracker.emitDone(ctx.state);
      return;
    }

    if (completedItems.length > 0) {
      ctx.state.zipStatus = 'generating';
      progressTracker.emitProgress(ctx.state, true);
      try {
        const zipRes = await generateJobZip(
          ctx.jobDir,
          ctx.state.jobId,
          completedItems,
          ctx.settings.zipCompressionLevel
        );
        ctx.state.zipStatus = 'ready';
        ctx.state.zipFileName = zipRes.zipFileName;
        ctx.state.zipSize = zipRes.zipSize;
        ctx.state.zipPath = zipRes.zipPath;

        this.recordActivity(
          'zip_ready',
          `ZIP selesai dibuat (${zipRes.includedCount} file)`,
          `${zipRes.zipFileName} (${(zipRes.zipSize / (1024 * 1024)).toFixed(2)} MB)`
        );
      } catch (err: any) {
        ctx.state.zipStatus = 'failed';
        ctx.state.zipError = err?.message || 'Gagal membuat arsip ZIP.';
      }
    }

    if (ctx.cancelled) {
      ctx.state.status = 'cancelled';
    } else if (failedItems.length === 0 && completedItems.length > 0) {
      ctx.state.status = 'completed';
    } else if (completedItems.length > 0 && failedItems.length > 0) {
      ctx.state.status = 'partial';
    } else {
      ctx.state.status = 'failed';
    }

    this.recomputeAggregates(ctx);
    progressTracker.emitDone(ctx.state);
  }

  private async downloadWithRetries(ctx: InternalJobContext, item: DownloadItemState): Promise<void> {
    const maxAttempts = ctx.settings.autoRetry ? Math.max(1, ctx.settings.maxRetries + 1) : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (ctx.cancelled || item.status === 'cancelled') {
        item.status = 'cancelled';
        return;
      }

      item.attempts = attempt;
      item.status = attempt > 1 ? 'retrying' : 'downloading';
      item.bytesDownloaded = 0;
      item.percent = 0;
      item.speedBps = 0;
      item.etaSeconds = null;
      item.error = undefined;
      this.recomputeAggregates(ctx);
      progressTracker.emitProgress(ctx.state, true);

      const itemAbort = new AbortController();
      ctx.itemAbortControllers.set(item.id, itemAbort);

      const onJobAbort = () => itemAbort.abort();
      ctx.abortController.signal.addEventListener('abort', onJobAbort, { once: true });

      let tempFilePath: string | null = null;
      try {
        const streamResult = await openGoogleDriveDownloadStream(
          {
            driveId: item.driveId,
            kind: item.kind,
            fileName: item.fileName,
            exportFormat: item.exportFormat,
            exportFormats: ctx.settings.exportFormats,
            sessionId: ctx.sessionId,
          },
          itemAbort.signal
        );

        item.fileName = streamResult.fileName;
        item.savedFileName = streamResult.fileName;
        item.mimeType = streamResult.mimeType;
        if (streamResult.exportFormat) {
          item.exportFormat = streamResult.exportFormat;
        }
        if (streamResult.totalBytes && streamResult.totalBytes > 0) {
          item.totalBytes = streamResult.totalBytes;
        }

        // Preserve relative folder path structure inside saved filename on disk (flat unique file per item ID)
        const diskFileName = `${item.id.replace(/[^a-zA-Z0-9_-]/g, '_')}_${sanitizeFileName(streamResult.fileName)}`;
        tempFilePath = resolveSafePath(ctx.filesDir, diskFileName);

        let lastSampleTime = Date.now();
        let lastSampleBytes = 0;

        const meter = new Transform({
          transform: (chunk: Buffer, _encoding, callback) => {
            item.bytesDownloaded += chunk.length;

            const now = Date.now();
            const dtMs = now - lastSampleTime;
            if (dtMs >= 250) {
              const deltaBytes = item.bytesDownloaded - lastSampleBytes;
              item.speedBps = Math.round((deltaBytes / dtMs) * 1000);
              lastSampleTime = now;
              lastSampleBytes = item.bytesDownloaded;

              if (item.totalBytes && item.totalBytes > 0) {
                item.percent = Math.min(99, Math.round((item.bytesDownloaded / item.totalBytes) * 100));
                if (item.speedBps > 0) {
                  item.etaSeconds = Math.ceil((item.totalBytes - item.bytesDownloaded) / item.speedBps);
                }
              } else {
                // Unknown Content-Length during export: show active progress without faking 100%
                item.percent = 0;
                item.etaSeconds = null;
              }
              this.recomputeAggregates(ctx);
              progressTracker.emitProgress(ctx.state);
            }

            callback(null, chunk);
          },
        });

        const writeStream = fs.createWriteStream(tempFilePath);
        await pipeline(streamResult.stream, meter, writeStream, { signal: itemAbort.signal });

        const stat = await fsp.stat(tempFilePath);
        if (stat.size === 0) {
          throw new Error('File yang diunduh kosong (0 bytes).');
        }

        item.bytesDownloaded = stat.size;
        item.totalBytes = stat.size;
        item.percent = 100;
        item.speedBps = 0;
        item.etaSeconds = 0;
        item.status = 'completed';
        item.localPath = tempFilePath;

        this.fileIndex.set(item.driveId, {
          localPath: tempFilePath,
          fileName: item.savedFileName || item.fileName,
          mimeType: item.mimeType,
        });
        this.fileIndex.set(item.id, {
          localPath: tempFilePath,
          fileName: item.savedFileName || item.fileName,
          mimeType: item.mimeType,
        });

        this.stats.totalFilesDownloaded += 1;
        this.stats.totalBytesDownloaded += stat.size;
        this.recordActivity(
          'download_complete',
          `Berhasil mengunduh ${item.fileName}`,
          `${(stat.size / 1024).toFixed(1)} KB`
        );

        this.recomputeAggregates(ctx);
        progressTracker.emitProgress(ctx.state, true);
        return;
      } catch (err: any) {
        if (tempFilePath) {
          await fsp.unlink(tempFilePath).catch(() => {});
        }

        const statusAfterAbort = item.status as DownloadItemStatus;
        if (itemAbort.signal.aborted || ctx.cancelled || statusAfterAbort === 'cancelled') {
          item.status = 'cancelled';
          item.speedBps = 0;
          item.etaSeconds = null;
          this.recomputeAggregates(ctx);
          progressTracker.emitProgress(ctx.state, true);
          return;
        }

        const httpStatus = err?.response?.status;
        const isNonRetryable =
          Boolean(err?.nonRetryable) ||
          httpStatus === 401 ||
          httpStatus === 403 ||
          httpStatus === 404;

        if (isNonRetryable || attempt >= maxAttempts) {
          item.status = 'failed';
          item.speedBps = 0;
          item.etaSeconds = null;
          item.error = err?.message || 'Gagal mengunduh file dari Google Drive.';
          this.stats.totalFilesFailed += 1;
          this.recordActivity('download_error', `Gagal: ${item.fileName}`, item.error || 'Error');
          this.recomputeAggregates(ctx);
          progressTracker.emitProgress(ctx.state, true);
          return;
        }

        // Exponential backoff before retry
        await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
      } finally {
        ctx.itemAbortControllers.delete(item.id);
        ctx.abortController.signal.removeEventListener('abort', onJobAbort);
      }
    }
  }

  private recomputeAggregates(ctx: InternalJobContext): void {
    const items = ctx.state.items;
    let completed = 0;
    let failed = 0;
    let cancelled = 0;
    let bytesDownloaded = 0;
    let totalBytes = 0;
    let speedBps = 0;
    let knownSizeCount = 0;

    for (const item of items) {
      if (item.status === 'completed') completed++;
      else if (item.status === 'failed') failed++;
      else if (item.status === 'cancelled') cancelled++;

      bytesDownloaded += item.bytesDownloaded;
      if (item.totalBytes && item.totalBytes > 0) {
        totalBytes += item.totalBytes;
        knownSizeCount++;
      } else {
        totalBytes += item.bytesDownloaded;
      }

      if (item.status === 'downloading') {
        speedBps += item.speedBps;
      }
    }

    ctx.state.completedFiles = completed;
    ctx.state.failedFiles = failed;
    ctx.state.cancelledFiles = cancelled;
    ctx.state.bytesDownloaded = bytesDownloaded;
    ctx.state.totalBytes = totalBytes;
    ctx.state.speedBps = speedBps;
    ctx.state.updatedAt = new Date().toISOString();

    if (items.length === 0) {
      ctx.state.overallPercent = 0;
    } else if (knownSizeCount === items.length && totalBytes > 0) {
      ctx.state.overallPercent = Math.min(100, Math.round((bytesDownloaded / totalBytes) * 100));
    } else {
      const doneCount = completed + failed + cancelled;
      const activePartial = items
        .filter((i) => i.status === 'downloading')
        .reduce((acc, i) => acc + i.percent / 100, 0);
      ctx.state.overallPercent = Math.min(
        100,
        Math.round(((doneCount + activePartial) / items.length) * 100)
      );
    }

    if (speedBps > 0 && totalBytes > bytesDownloaded) {
      ctx.state.etaSeconds = Math.ceil((totalBytes - bytesDownloaded) / speedBps);
    } else {
      ctx.state.etaSeconds = null;
    }
  }

  /**
   * Cleans up expired temporary upload & job directories older than configured retention.
   */
  public async cleanupExpiredTempFiles(): Promise<void> {
    const cutoff = Date.now() - config.tempRetentionMs;

    for (const [jobId, ctx] of this.jobs.entries()) {
      if (ctx.state.status === 'running') continue;
      const updatedMs = Date.parse(ctx.state.updatedAt);
      if (updatedMs < cutoff) {
        await fsp.rm(ctx.jobDir, { recursive: true, force: true }).catch(() => {});
        for (const item of ctx.state.items) {
          this.fileIndex.delete(item.driveId);
          this.fileIndex.delete(item.id);
        }
        this.jobs.delete(jobId);
      }
    }

    const uploadEntries = await fsp.readdir(config.uploadDir, { withFileTypes: true }).catch(() => []);
    for (const entry of uploadEntries) {
      const fullPath = path.join(config.uploadDir, entry.name);
      const stat = await fsp.stat(fullPath).catch(() => null);
      if (stat && stat.mtimeMs < cutoff) {
        await fsp.rm(fullPath, { recursive: true, force: true }).catch(() => {});
      }
    }
  }
}

export const downloadManager = new DownloadManager();
