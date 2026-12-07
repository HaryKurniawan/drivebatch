import {
  AppSettings,
  AuthStatus,
  DashboardStats,
  DownloadItemInput,
  DownloadJobState,
  ExtractedLink,
  PdfScanResult,
  UploadedPdfResponse,
} from '../types';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...init?.headers,
    },
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Invalid server response' };
  }

  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

export const api = {
  // Auth
  getAuthStatus: () => requestJson<AuthStatus>('/api/auth/status'),
  getGoogleAuthUrl: () => requestJson<{ authUrl: string }>('/api/auth/google?mode=json'),
  logoutGoogle: () => requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  // PDF
  uploadPdf: (file: File) => {
    const form = new FormData();
    form.append('pdf', file);
    return requestJson<UploadedPdfResponse>('/api/pdf/upload', {
      method: 'POST',
      body: form,
    });
  },
  scanPdf: (pdfId: string) =>
    requestJson<PdfScanResult>('/api/pdf/scan', {
      method: 'POST',
      body: JSON.stringify({ pdfId }),
    }),

  // Links
  validateLinks: (links: ExtractedLink[]) =>
    requestJson<{ links: ExtractedLink[] }>('/api/links/validate', {
      method: 'POST',
      body: JSON.stringify({ links }),
    }),

  // Downloads
  startDownload: (items: DownloadItemInput[]) =>
    requestJson<{ job: DownloadJobState }>('/api/download/start', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  getJobs: () => requestJson<{ jobs: DownloadJobState[] }>('/api/download/jobs'),
  getJob: (jobId: string) => requestJson<{ job: DownloadJobState }>(`/api/download/job/${jobId}`),
  cancelDownload: (jobId: string, itemId?: string) =>
    requestJson<{ ok: boolean }>(`/api/download/cancel/${jobId}`, {
      method: 'POST',
      body: JSON.stringify(itemId ? { itemId } : {}),
    }),
  retryDownloadItem: (jobId: string, itemId: string) =>
    requestJson<{ ok: boolean }>(`/api/download/retry/${jobId}/${encodeURIComponent(itemId)}`, {
      method: 'POST',
    }),
  getZipDownloadUrl: (jobId: string) => `/api/download/zip/${jobId}`,
  getFileDownloadUrl: (fileId: string) => `/api/download/file/${encodeURIComponent(fileId)}`,

  // Settings & Stats
  getSettings: () => requestJson<{ settings: AppSettings }>('/api/settings'),
  updateSettings: (patch: Partial<AppSettings>) =>
    requestJson<{ settings: AppSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  getStats: () => requestJson<{ stats: DashboardStats }>('/api/stats'),
};

export function subscribeToJobProgress(
  jobId: string,
  callbacks: {
    onUpdate: (job: DownloadJobState) => void;
    onDone: (job: DownloadJobState) => void;
    onError?: (err: Event) => void;
  }
): () => void {
  const es = new EventSource(`/api/download/progress/${jobId}`, { withCredentials: true });

  const handlePayload = (event: MessageEvent, isDone: boolean) => {
    try {
      const parsed = JSON.parse(event.data) as DownloadJobState;
      if (isDone) {
        callbacks.onDone(parsed);
      } else {
        callbacks.onUpdate(parsed);
      }
    } catch {
      // Ignore malformed chunk
    }
  };

  es.addEventListener('snapshot', (e) => handlePayload(e as MessageEvent, false));
  es.addEventListener('progress', (e) => handlePayload(e as MessageEvent, false));
  es.addEventListener('done', (e) => {
    handlePayload(e as MessageEvent, true);
    es.close();
  });

  es.onerror = (err) => {
    callbacks.onError?.(err);
  };

  return () => {
    es.close();
  };
}
