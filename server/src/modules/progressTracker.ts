import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import type { DownloadJobState } from '../types.js';

class ProgressTracker extends EventEmitter {
  private clients = new Map<string, Set<Response>>();
  private lastEmitTime = new Map<string, number>();

  public subscribe(jobId: string, res: Response, initialSnapshot?: DownloadJobState): void {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let set = this.clients.get(jobId);
    if (!set) {
      set = new Set();
      this.clients.set(jobId, set);
    }
    set.add(res);

    if (initialSnapshot) {
      this.writeEvent(res, 'snapshot', initialSnapshot);
    }

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': heartbeat\n\n');
      }
    }, 15000);

    res.on('close', () => {
      clearInterval(heartbeat);
      const currentSet = this.clients.get(jobId);
      if (currentSet) {
        currentSet.delete(res);
        if (currentSet.size === 0) {
          this.clients.delete(jobId);
        }
      }
    });
  }

  public emitProgress(job: DownloadJobState, force = false): void {
    const now = Date.now();
    const last = this.lastEmitTime.get(job.jobId) || 0;
    if (!force && now - last < 150) {
      return;
    }
    this.lastEmitTime.set(job.jobId, now);

    const clients = this.clients.get(job.jobId);
    if (!clients || clients.size === 0) return;

    const payload = this.serializeSafeJob(job);
    for (const res of clients) {
      if (!res.writableEnded) {
        this.writeEvent(res, 'progress', payload);
      }
    }
  }

  public emitDone(job: DownloadJobState): void {
    this.lastEmitTime.set(job.jobId, Date.now());
    const clients = this.clients.get(job.jobId);
    if (!clients || clients.size === 0) return;

    const payload = this.serializeSafeJob(job);
    for (const res of clients) {
      if (!res.writableEnded) {
        this.writeEvent(res, 'done', payload);
      }
    }
  }

  private writeEvent(res: Response, event: string, data: unknown): void {
    try {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    } catch {
      // Ignore write error on closed sockets
    }
  }

  public serializeSafeJob(job: DownloadJobState): Omit<DownloadJobState, 'zipPath'> & {
    items: Array<Omit<DownloadJobState['items'][number], 'localPath'>>;
  } {
    const { zipPath: _zipPath, ...rest } = job;
    return {
      ...rest,
      items: job.items.map(({ localPath: _localPath, ...itemRest }) => itemRest),
    };
  }
}

export const progressTracker = new ProgressTracker();
