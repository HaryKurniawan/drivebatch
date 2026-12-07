export type DriveLinkKind =
  | 'drive_file'
  | 'drive_folder'
  | 'google_doc'
  | 'google_sheet'
  | 'google_slide';

export type AccessStatus =
  | 'unknown'
  | 'accessible'
  | 'requires_auth'
  | 'access_denied'
  | 'not_found'
  | 'blocked_by_google_gate'
  | 'invalid';

export type SourceExtractionType = 'annotation' | 'text' | 'multiline_text';

export interface ExportFormatConfig {
  docs: 'docx' | 'pdf';
  sheets: 'xlsx' | 'csv';
  slides: 'pptx' | 'pdf';
}

export interface AppSettings {
  maxConcurrentDownloads: number;
  autoRetry: boolean;
  maxRetries: number;
  exportFormats: ExportFormatConfig;
  zipCompressionLevel: 0 | 6 | 9;
  includeSubfolders: boolean;
  theme: 'dark' | 'midnight';
}

export interface FolderChildItem {
  driveId: string;
  name: string;
  mimeType: string;
  kind: DriveLinkKind;
  size: number | null;
  url: string;
  path: string;
  accessStatus: AccessStatus;
}

export interface ExtractedLink {
  id: string;
  driveId: string;
  kind: DriveLinkKind;
  url: string;
  rawUrls: string[];
  pages: number[];
  sourceTypes: SourceExtractionType[];
  fileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  accessStatus: AccessStatus;
  accessMessage?: string;
  exportFormat?: string;
  folderChildren?: FolderChildItem[];
}

export interface UploadedPdfInfo {
  pdfId: string;
  originalName: string;
  size: number;
  uploadedAt: string;
  filePath: string;
}

export interface PdfScanResult {
  pdfId: string;
  fileName: string;
  fileSize: number;
  pageCount: number;
  scannedPages: number;
  totalRawMatches: number;
  uniqueLinksCount: number;
  links: ExtractedLink[];
  scanDurationMs: number;
}

export type DownloadItemStatus =
  | 'queued'
  | 'downloading'
  | 'retrying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface DownloadItemInput {
  id: string;
  driveId: string;
  kind: DriveLinkKind;
  url: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  exportFormat?: string;
  relativePath?: string;
}

export interface DownloadItemState {
  id: string;
  driveId: string;
  kind: DriveLinkKind;
  url: string;
  fileName: string;
  savedFileName?: string;
  mimeType?: string | null;
  exportFormat?: string;
  relativePath?: string;
  status: DownloadItemStatus;
  bytesDownloaded: number;
  totalBytes: number | null;
  percent: number;
  speedBps: number;
  etaSeconds: number | null;
  attempts: number;
  error?: string;
  localPath?: string;
}

export type JobStatus = 'running' | 'completed' | 'partial' | 'failed' | 'cancelled';
export type ZipStatus = 'idle' | 'generating' | 'ready' | 'failed';

export interface DownloadJobState {
  jobId: string;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
  totalFiles: number;
  completedFiles: number;
  failedFiles: number;
  cancelledFiles: number;
  bytesDownloaded: number;
  totalBytes: number;
  overallPercent: number;
  speedBps: number;
  etaSeconds: number | null;
  zipStatus: ZipStatus;
  zipFileName?: string;
  zipSize?: number;
  zipPath?: string;
  zipError?: string;
  items: DownloadItemState[];
}

export interface DashboardStats {
  totalPdfsProcessed: number;
  totalLinksFound: number;
  totalFilesDownloaded: number;
  totalFilesFailed: number;
  totalBytesDownloaded: number;
  recentActivity: ActivityLogItem[];
}

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  type: 'upload' | 'scan' | 'download_start' | 'download_complete' | 'download_error' | 'zip_ready' | 'auth';
  title: string;
  detail: string;
}
