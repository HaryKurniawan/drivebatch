import { DriveLinkKind } from '../types';

export function formatBytes(bytes?: number | null): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '—';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, i);
  return `${val >= 10 || i === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[i]}`;
}

export function formatSpeed(bps?: number | null): string {
  if (!bps || bps <= 0) return '0 B/s';
  return `${formatBytes(bps)}/s`;
}

export function formatEta(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || seconds < 0) return '—';
  if (seconds === 0) return '0s';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function formatRelativeTime(iso: string): string {
  const diff = Date.now() - Date.parse(iso);
  if (diff < 5000) return 'baru saja';
  if (diff < 60000) return `${Math.floor(diff / 1000)}d lalu`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m lalu`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}j lalu`;
  return new Date(iso).toLocaleDateString('id-ID');
}

export function getKindLabel(kind: DriveLinkKind): string {
  switch (kind) {
    case 'drive_file':
      return 'Drive File';
    case 'drive_folder':
      return 'Drive Folder';
    case 'google_doc':
      return 'Google Docs';
    case 'google_sheet':
      return 'Google Sheets';
    case 'google_slide':
      return 'Google Slides';
  }
}
