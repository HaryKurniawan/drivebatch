import { Readable } from 'node:stream';
import axios, { AxiosResponse } from 'axios';
import { google, drive_v3 } from 'googleapis';
import { config } from '../config.js';
import {
  AccessStatus,
  AppSettings,
  DriveLinkKind,
  ExportFormatConfig,
  ExtractedLink,
  FolderChildItem,
} from '../types.js';
import { getAuthorizedClient } from './googleOAuth.js';
import { sanitizeFileName, validateGoogleDriveUrl } from './fileValidator.js';

export interface DownloadStreamResult {
  stream: Readable;
  fileName: string;
  mimeType: string;
  totalBytes: number | null;
  exportFormat?: string;
}

const WORKSPACE_MIME_MAP: Record<string, DriveLinkKind> = {
  'application/vnd.google-apps.document': 'google_doc',
  'application/vnd.google-apps.spreadsheet': 'google_sheet',
  'application/vnd.google-apps.presentation': 'google_slide',
  'application/vnd.google-apps.folder': 'drive_folder',
};

export function getExportSpec(
  kind: DriveLinkKind,
  formats: ExportFormatConfig
): { mimeType: string; ext: string; queryFormat: string } | null {
  if (kind === 'google_doc') {
    if (formats.docs === 'pdf') {
      return { mimeType: 'application/pdf', ext: 'pdf', queryFormat: 'pdf' };
    }
    return {
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ext: 'docx',
      queryFormat: 'docx',
    };
  }
  if (kind === 'google_sheet') {
    if (formats.sheets === 'csv') {
      return { mimeType: 'text/csv', ext: 'csv', queryFormat: 'csv' };
    }
    return {
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ext: 'xlsx',
      queryFormat: 'xlsx',
    };
  }
  if (kind === 'google_slide') {
    if (formats.slides === 'pdf') {
      return { mimeType: 'application/pdf', ext: 'pdf', queryFormat: 'pdf' };
    }
    return {
      mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      ext: 'pptx',
      queryFormat: 'pptx',
    };
  }
  return null;
}

export function ensureExtension(fileName: string, ext: string): string {
  const clean = sanitizeFileName(fileName);
  const lower = clean.toLowerCase();
  const suffix = `.${ext.toLowerCase()}`;
  return lower.endsWith(suffix) ? clean : `${clean}${suffix}`;
}

function parseContentDispositionFilename(header?: string): string | null {
  if (!header) return null;
  // RFC 5987: filename*=UTF-8''encoded-name
  const utf8Match = header.match(/filename\*\s*=\s*(?:UTF-8|utf-8)''([^;\s]+)/i);
  if (utf8Match) {
    try {
      return sanitizeFileName(decodeURIComponent(utf8Match[1]));
    } catch {
      return sanitizeFileName(utf8Match[1]);
    }
  }
  const quotedMatch = header.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch) {
    return sanitizeFileName(quotedMatch[1]);
  }
  const plainMatch = header.match(/filename\s*=\s*([^;\s]+)/i);
  if (plainMatch) {
    return sanitizeFileName(plainMatch[1]);
  }
  return null;
}

function createDriveApiClient(sessionId?: string): drive_v3.Drive | null {
  const oauthClient = getAuthorizedClient(sessionId);
  if (oauthClient) {
    return google.drive({ version: 'v3', auth: oauthClient });
  }
  if (config.google.apiKey) {
    return google.drive({ version: 'v3', auth: config.google.apiKey });
  }
  return null;
}

function mapDriveApiError(err: any, hasOAuth: boolean): { status: AccessStatus; message: string } {
  const code = err?.code || err?.response?.status || err?.status;
  const reason = err?.errors?.[0]?.reason || err?.response?.data?.error?.errors?.[0]?.reason || '';
  if (code === 404 || reason === 'notFound') {
    return { status: 'not_found', message: 'File atau folder tidak ditemukan (404).' };
  }
  if (code === 401 || reason === 'authError') {
    return { status: 'requires_auth', message: 'Sesi Google kedaluwarsa atau memerlukan login.' };
  }
  if (code === 403) {
    if (!hasOAuth) {
      return {
        status: 'requires_auth',
        message: 'File privat — hubungkan akun Google Anda untuk mengakses.',
      };
    }
    return {
      status: 'access_denied',
      message: 'Akun Google Anda tidak memiliki izin akses ke file ini (403).',
    };
  }
  return {
    status: 'invalid',
    message: err?.message || 'Gagal memeriksa metadata Google Drive.',
  };
}

/**
 * Recursively lists files inside a Google Drive folder using Drive API v3.
 */
async function listFolderRecursive(
  drive: drive_v3.Drive,
  folderId: string,
  includeSubfolders: boolean,
  prefixPath = '',
  depth = 0,
  maxItems = 400
): Promise<FolderChildItem[]> {
  if (depth > 5) return [];
  const collected: FolderChildItem[] = [];
  let pageToken: string | undefined;

  do {
    const res = await drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: 'nextPageToken, files(id, name, mimeType, size, shortcutDetails)',
      pageSize: 100,
      pageToken,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });

    const files = res.data.files || [];
    for (const f of files) {
      if (collected.length >= maxItems) break;
      if (!f.id || !f.name || !f.mimeType) continue;

      if (f.mimeType === 'application/vnd.google-apps.folder') {
        if (includeSubfolders) {
          const subPath = prefixPath ? `${prefixPath}/${sanitizeFileName(f.name)}` : sanitizeFileName(f.name);
          const nested = await listFolderRecursive(
            drive,
            f.id,
            includeSubfolders,
            subPath,
            depth + 1,
            maxItems - collected.length
          );
          collected.push(...nested);
        }
        continue;
      }

      const targetId =
        f.mimeType === 'application/vnd.google-apps.shortcut' && f.shortcutDetails?.targetId
          ? f.shortcutDetails.targetId
          : f.id;
      const targetMime =
        f.mimeType === 'application/vnd.google-apps.shortcut' && f.shortcutDetails?.targetMimeType
          ? f.shortcutDetails.targetMimeType
          : f.mimeType;

      if (targetMime === 'application/vnd.google-apps.folder') {
        if (includeSubfolders) {
          const subPath = prefixPath ? `${prefixPath}/${sanitizeFileName(f.name)}` : sanitizeFileName(f.name);
          const nested = await listFolderRecursive(
            drive,
            targetId,
            includeSubfolders,
            subPath,
            depth + 1,
            maxItems - collected.length
          );
          collected.push(...nested);
        }
        continue;
      }

      const childKind: DriveLinkKind = WORKSPACE_MIME_MAP[targetMime] || 'drive_file';
      const url =
        childKind === 'drive_file'
          ? `https://drive.google.com/file/d/${targetId}/view`
          : childKind === 'google_doc'
            ? `https://docs.google.com/document/d/${targetId}/edit`
            : childKind === 'google_sheet'
              ? `https://docs.google.com/spreadsheets/d/${targetId}/edit`
              : `https://docs.google.com/presentation/d/${targetId}/edit`;

      collected.push({
        driveId: targetId,
        name: sanitizeFileName(f.name),
        mimeType: targetMime,
        kind: childKind,
        size: f.size ? Number(f.size) : null,
        url,
        path: prefixPath ? `${prefixPath}/${sanitizeFileName(f.name)}` : sanitizeFileName(f.name),
        accessStatus: 'accessible',
      });
    }

    pageToken = res.data.nextPageToken || undefined;
  } while (pageToken && collected.length < maxItems);

  return collected;
}

/**
 * Safely follows Google-domain redirects without allowing SSRF to external/internal URLs.
 */
async function fetchGoogleStreamWithSafeRedirects(
  initialUrl: string,
  options: {
    responseType: 'stream' | 'text';
    signal?: AbortSignal;
    maxRedirects?: number;
  }
): Promise<{ response: AxiosResponse; finalUrl: string }> {
  let currentUrl = initialUrl;
  const maxRedirects = options.maxRedirects ?? 6;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = validateGoogleDriveUrl(currentUrl);
    if (!check.valid) {
      throw new Error(`Redirect blocked by security policy: ${check.reason}`);
    }

    const res = await axios.get(currentUrl, {
      responseType: options.responseType,
      signal: options.signal,
      maxRedirects: 0,
      validateStatus: (status) => status >= 200 && status < 400,
      headers: {
        'User-Agent': 'DriveBatch/1.0 (+https://drive.google.com)',
      },
      timeout: 30000,
    });

    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      // Drain stream if needed before following redirect
      if (options.responseType === 'stream' && res.data && typeof res.data.destroy === 'function') {
        res.data.destroy();
      }
      const nextUrl = new URL(res.headers.location, currentUrl).toString();
      const nextHost = new URL(nextUrl).hostname.toLowerCase();

      if (nextHost === 'accounts.google.com') {
        const authErr: any = new Error('File memerlukan login akun Google.');
        authErr.accessStatus = 'requires_auth';
        throw authErr;
      }
      if (nextHost === 'www.google.com' && nextUrl.includes('/sorry')) {
        const gateErr: any = new Error('Google membatasi permintaan otomatis (CAPTCHA/anti-bot gate).');
        gateErr.accessStatus = 'blocked_by_google_gate';
        throw gateErr;
      }

      currentUrl = nextUrl;
      continue;
    }

    return { response: res, finalUrl: currentUrl };
  }

  throw new Error('Too many redirects from Google Drive');
}

/**
 * Reads a small HTML stream into a UTF-8 string (capped at 512 KB).
 */
async function readStreamAsText(stream: Readable, maxBytes = 512 * 1024): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      stream.destroy();
      break;
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/**
 * Inspects a Google Drive HTML response for virus-scan confirmation forms or access/CAPTCHA gates.
 */
function parseDriveHtmlGateOrConfirm(html: string): {
  type: 'confirm' | 'requires_auth' | 'access_denied' | 'blocked_by_google_gate' | 'not_found';
  confirmUrl?: string;
  fileName?: string;
  message?: string;
} {
  if (/g-recaptcha|recaptcha|unusual traffic|sorry\/index/i.test(html)) {
    return {
      type: 'blocked_by_google_gate',
      message: 'Dibatasi oleh verifikasi keamanan/CAPTCHA Google (tidak dapat dilewati otomatis).',
    };
  }
  if (/ServiceLogin|accounts\.google\.com\/v3\/signin/i.test(html)) {
    return {
      type: 'requires_auth',
      message: 'Memerlukan login Google untuk mengakses file ini.',
    };
  }
  if (/You need access|Request access|Minta akses/i.test(html)) {
    return {
      type: 'access_denied',
      message: 'Akses ditolak — file ini bersifat privat atau memerlukan izin pemilik.',
    };
  }
  if (/Sorry, the file you have requested does not exist|Page not found/i.test(html)) {
    return {
      type: 'not_found',
      message: 'File tidak ditemukan atau sudah dihapus.',
    };
  }

  // Official Google Drive virus-scan confirmation form for large public files
  const formMatch = html.match(/<form[^>]*id=["']download-form["'][^>]*action=["']([^"']+)["'][^>]*>([\s\S]*?)<\/form>/i);
  if (formMatch) {
    const actionUrl = formMatch[1].replace(/&amp;/g, '&');
    const formBody = formMatch[2];
    const targetUrl = new URL(actionUrl);

    const inputRegex = /<input[^>]*type=["']hidden["'][^>]*>/gi;
    let inputTag: RegExpExecArray | null;
    while ((inputTag = inputRegex.exec(formBody)) !== null) {
      const nameMatch = inputTag[0].match(/name=["']([^"']+)["']/i);
      const valMatch = inputTag[0].match(/value=["']([^"']*)["']/i);
      if (nameMatch && valMatch) {
        targetUrl.searchParams.set(nameMatch[1], valMatch[1]);
      }
    }

    const nameFromHtml =
      html.match(/<span class=["']uc-name-size["'][^>]*><a[^>]*>([^<]+)<\/a>/i)?.[1] ||
      html.match(/<title>([^<]+)<\/title>/i)?.[1];

    return {
      type: 'confirm',
      confirmUrl: targetUrl.toString(),
      fileName: nameFromHtml ? sanitizeFileName(nameFromHtml.replace(/\s*-\s*Google Drive$/i, '')) : undefined,
    };
  }

  return {
    type: 'requires_auth',
    message: 'Google mengembalikan halaman HTML alih-alih file biner. Hubungkan akun Google untuk mengunduh.',
  };
}

/**
 * Validates access and retrieves metadata (or folder children) for an extracted Google Drive link.
 */
export async function inspectDriveLink(
  link: ExtractedLink,
  sessionId: string | undefined,
  settings: AppSettings
): Promise<ExtractedLink> {
  const hasOAuth = Boolean(getAuthorizedClient(sessionId));
  const drive = createDriveApiClient(sessionId);

  // 1. If we have Drive API v3 (OAuth or API Key), use official metadata endpoint
  if (drive) {
    try {
      const metaRes = await drive.files.get({
        fileId: link.driveId,
        fields: 'id, name, mimeType, size, capabilities, shortcutDetails',
        supportsAllDrives: true,
      });

      let fileId = metaRes.data.id || link.driveId;
      let fileName = metaRes.data.name || link.driveId;
      let mimeType = metaRes.data.mimeType || 'application/octet-stream';

      if (mimeType === 'application/vnd.google-apps.shortcut' && metaRes.data.shortcutDetails?.targetId) {
        fileId = metaRes.data.shortcutDetails.targetId;
        const targetRes = await drive.files.get({
          fileId,
          fields: 'id, name, mimeType, size',
          supportsAllDrives: true,
        });
        fileName = targetRes.data.name || fileName;
        mimeType = targetRes.data.mimeType || mimeType;
      }

      const detectedKind: DriveLinkKind = WORKSPACE_MIME_MAP[mimeType] || link.kind;
      const exportSpec = getExportSpec(detectedKind, settings.exportFormats);

      if (detectedKind === 'drive_folder') {
        const children = await listFolderRecursive(drive, fileId, settings.includeSubfolders);
        return {
          ...link,
          driveId: fileId,
          kind: 'drive_folder',
          fileName: sanitizeFileName(fileName),
          mimeType,
          fileSize: null,
          accessStatus: 'accessible',
          accessMessage: `Folder berisi ${children.length} file yang dapat diakses.`,
          folderChildren: children,
        };
      }

      const resolvedName = exportSpec ? ensureExtension(fileName, exportSpec.ext) : sanitizeFileName(fileName);
      return {
        ...link,
        driveId: fileId,
        kind: detectedKind,
        fileName: resolvedName,
        mimeType,
        fileSize: metaRes.data.size ? Number(metaRes.data.size) : null,
        exportFormat: exportSpec?.ext,
        accessStatus: 'accessible',
        accessMessage: hasOAuth
          ? 'Terverifikasi via Google Drive API'
          : 'File publik terverifikasi',
      };
    } catch (err: any) {
      const mapped = mapDriveApiError(err, hasOAuth);
      return {
        ...link,
        accessStatus: mapped.status,
        accessMessage: mapped.message,
      };
    }
  }

  // 2. No OAuth & No API Key: probe official public endpoints
  if (link.kind === 'drive_folder') {
    return {
      ...link,
      fileName: `Folder_${link.driveId.slice(0, 8)}`,
      accessStatus: 'requires_auth',
      accessMessage:
        'Hubungkan Akun Google (OAuth) untuk membaca isi dan mengunduh file dalam folder.',
    };
  }

  const exportSpec = getExportSpec(link.kind, settings.exportFormats);
  if (exportSpec) {
    const subPath =
      link.kind === 'google_doc'
        ? 'document'
        : link.kind === 'google_sheet'
          ? 'spreadsheets'
          : 'presentation';
    const exportUrl = `https://docs.google.com/${subPath}/d/${link.driveId}/export?format=${exportSpec.queryFormat}`;

    try {
      const { response } = await fetchGoogleStreamWithSafeRedirects(exportUrl, {
        responseType: 'stream',
      });
      const contentType = String(response.headers['content-type'] || '');
      const dispName = parseContentDispositionFilename(response.headers['content-disposition']);
      const lenHeader = response.headers['content-length'];
      if (response.data && typeof response.data.destroy === 'function') {
        response.data.destroy();
      }

      if (contentType.includes('text/html') && exportSpec.ext !== 'csv') {
        return {
          ...link,
          accessStatus: 'requires_auth',
          accessMessage: 'Dokumen memerlukan login Google atau izin akses publik.',
        };
      }

      return {
        ...link,
        fileName: dispName ? ensureExtension(dispName, exportSpec.ext) : `${link.kind}_${link.driveId.slice(0, 8)}.${exportSpec.ext}`,
        mimeType: exportSpec.mimeType,
        fileSize: lenHeader ? Number(lenHeader) : null,
        exportFormat: exportSpec.ext,
        accessStatus: 'accessible',
        accessMessage: 'Dokumen publik siap diekspor.',
      };
    } catch (err: any) {
      const status = err?.accessStatus || (err?.response?.status === 404 ? 'not_found' : err?.response?.status === 403 ? 'access_denied' : 'requires_auth');
      return {
        ...link,
        accessStatus: status,
        accessMessage: err?.message || 'Tidak dapat mengakses dokumen publik.',
      };
    }
  }

  // Public drive_file probe
  const ucUrl = `https://drive.google.com/uc?export=download&id=${link.driveId}`;
  try {
    const { response } = await fetchGoogleStreamWithSafeRedirects(ucUrl, {
      responseType: 'stream',
    });
    const contentType = String(response.headers['content-type'] || '');
    const dispName = parseContentDispositionFilename(response.headers['content-disposition']);
    const lenHeader = response.headers['content-length'];

    if (!contentType.includes('text/html')) {
      if (response.data && typeof response.data.destroy === 'function') {
        response.data.destroy();
      }
      return {
        ...link,
        fileName: dispName || `file_${link.driveId.slice(0, 10)}`,
        mimeType: contentType || 'application/octet-stream',
        fileSize: lenHeader ? Number(lenHeader) : null,
        accessStatus: 'accessible',
        accessMessage: 'File publik siap diunduh.',
      };
    }

    // Read small HTML confirmation/error page
    const html = await readStreamAsText(response.data);
    const parsed = parseDriveHtmlGateOrConfirm(html);
    if (parsed.type === 'confirm') {
      return {
        ...link,
        fileName: parsed.fileName || `file_${link.driveId.slice(0, 10)}`,
        mimeType: 'application/octet-stream',
        fileSize: null,
        accessStatus: 'accessible',
        accessMessage: 'File publik berukuran besar (konfirmasi resmi Google terdeteksi).',
      };
    }
    return {
      ...link,
      accessStatus: parsed.type,
      accessMessage: parsed.message,
    };
  } catch (err: any) {
    const httpStatus = err?.response?.status;
    let status: AccessStatus = err?.accessStatus || 'invalid';
    let msg = err?.message || 'Gagal memvalidasi URL Google Drive.';
    if (httpStatus === 404) {
      status = 'not_found';
      msg = 'File tidak ditemukan (404).';
    } else if (httpStatus === 403 || httpStatus === 401) {
      status = 'requires_auth';
      msg = 'File memerlukan login Google atau izin akses.';
    }
    return {
      ...link,
      accessStatus: status,
      accessMessage: msg,
    };
  }
}

/**
 * Opens an official readable stream for downloading or exporting a Google Drive file.
 */
export async function openGoogleDriveDownloadStream(
  params: {
    driveId: string;
    kind: DriveLinkKind;
    fileName?: string | null;
    exportFormat?: string;
    exportFormats: ExportFormatConfig;
    sessionId?: string;
  },
  signal?: AbortSignal
): Promise<DownloadStreamResult> {
  const drive = createDriveApiClient(params.sessionId);
  const exportSpec = getExportSpec(params.kind, params.exportFormats);

  // 1. Authenticated or API-Key Drive API v3 download/export
  if (drive) {
    // Retrieve fresh metadata if filename/size missing
    const meta = await drive.files.get(
      {
        fileId: params.driveId,
        fields: 'id, name, mimeType, size',
        supportsAllDrives: true,
      },
      { signal }
    );

    const rawName = meta.data.name || params.fileName || `drive_${params.driveId}`;
    const mimeType = meta.data.mimeType || 'application/octet-stream';
    const detectedKind: DriveLinkKind = WORKSPACE_MIME_MAP[mimeType] || params.kind;
    const activeExportSpec = getExportSpec(detectedKind, params.exportFormats);

    if (activeExportSpec) {
      const exportRes = await drive.files.export(
        { fileId: params.driveId, mimeType: activeExportSpec.mimeType },
        { responseType: 'stream', signal }
      );
      return {
        stream: exportRes.data as unknown as Readable,
        fileName: ensureExtension(rawName, activeExportSpec.ext),
        mimeType: activeExportSpec.mimeType,
        totalBytes: null,
        exportFormat: activeExportSpec.ext,
      };
    }

    const mediaRes = await drive.files.get(
      { fileId: params.driveId, alt: 'media', supportsAllDrives: true },
      { responseType: 'stream', signal }
    );

    return {
      stream: mediaRes.data as unknown as Readable,
      fileName: sanitizeFileName(rawName),
      mimeType,
      totalBytes: meta.data.size ? Number(meta.data.size) : null,
    };
  }

  // 2. Public Google Docs/Sheets/Slides export
  if (exportSpec) {
    const subPath =
      params.kind === 'google_doc'
        ? 'document'
        : params.kind === 'google_sheet'
          ? 'spreadsheets'
          : 'presentation';
    const exportUrl = `https://docs.google.com/${subPath}/d/${params.driveId}/export?format=${exportSpec.queryFormat}`;
    const { response } = await fetchGoogleStreamWithSafeRedirects(exportUrl, {
      responseType: 'stream',
      signal,
    });

    const contentType = String(response.headers['content-type'] || '');
    if (contentType.includes('text/html') && exportSpec.ext !== 'csv') {
      const html = await readStreamAsText(response.data);
      const parsed = parseDriveHtmlGateOrConfirm(html);
      const err: any = new Error(parsed.message || 'Ekspor dokumen membutuhkan izin akses Google.');
      err.nonRetryable = true;
      throw err;
    }

    const dispName = parseContentDispositionFilename(response.headers['content-disposition']);
    const totalBytes = response.headers['content-length']
      ? Number(response.headers['content-length'])
      : null;

    return {
      stream: response.data as Readable,
      fileName: ensureExtension(dispName || params.fileName || params.driveId, exportSpec.ext),
      mimeType: exportSpec.mimeType,
      totalBytes,
      exportFormat: exportSpec.ext,
    };
  }

  // 3. Public Google Drive file download (including official confirmation form for large files)
  const ucUrl = `https://drive.google.com/uc?export=download&id=${params.driveId}`;
  const { response } = await fetchGoogleStreamWithSafeRedirects(ucUrl, {
    responseType: 'stream',
    signal,
  });

  const contentType = String(response.headers['content-type'] || '');
  if (!contentType.includes('text/html')) {
    const dispName = parseContentDispositionFilename(response.headers['content-disposition']);
    const totalBytes = response.headers['content-length']
      ? Number(response.headers['content-length'])
      : null;
    return {
      stream: response.data as Readable,
      fileName: sanitizeFileName(dispName || params.fileName || `file_${params.driveId}`),
      mimeType: contentType || 'application/octet-stream',
      totalBytes,
    };
  }

  const html = await readStreamAsText(response.data);
  const parsed = parseDriveHtmlGateOrConfirm(html);
  if (parsed.type === 'confirm' && parsed.confirmUrl) {
    const confirmed = await fetchGoogleStreamWithSafeRedirects(parsed.confirmUrl, {
      responseType: 'stream',
      signal,
    });
    const confirmedContentType = String(confirmed.response.headers['content-type'] || '');
    if (confirmedContentType.includes('text/html')) {
      const html2 = await readStreamAsText(confirmed.response.data);
      const gate2 = parseDriveHtmlGateOrConfirm(html2);
      const err: any = new Error(gate2.message || 'File memerlukan autentikasi Google.');
      err.nonRetryable = true;
      throw err;
    }
    const dispName = parseContentDispositionFilename(
      confirmed.response.headers['content-disposition']
    );
    const totalBytes = confirmed.response.headers['content-length']
      ? Number(confirmed.response.headers['content-length'])
      : null;
    return {
      stream: confirmed.response.data as Readable,
      fileName: sanitizeFileName(
        dispName || parsed.fileName || params.fileName || `file_${params.driveId}`
      ),
      mimeType: confirmedContentType || 'application/octet-stream',
      totalBytes,
    };
  }

  const err: any = new Error(parsed.message || 'File tidak dapat diunduh tanpa autentikasi.');
  err.nonRetryable = true;
  throw err;
}
