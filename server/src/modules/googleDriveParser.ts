import { DriveLinkKind, ExtractedLink, SourceExtractionType } from '../types.js';
import { isValidDriveId, validateGoogleDriveUrl } from './fileValidator.js';

export interface RawMatchedLink {
  rawUrl: string;
  page: number;
  sourceType: SourceExtractionType;
}

export interface ParsedDriveUrl {
  driveId: string;
  kind: DriveLinkKind;
  canonicalUrl: string;
}

/**
 * Strips common trailing punctuation that gets attached when URLs appear in prose.
 */
export function cleanRawUrl(raw: string): string {
  let cleaned = raw.trim().replace(/[\u200B-\u200D\uFEFF\u00AD]/g, '');
  if (/^(?:drive|docs)\.google\.com\//i.test(cleaned)) {
    cleaned = `https://${cleaned}`;
  }
  cleaned = cleaned.replace(/[.,;:!?)\]>'"]+$/, '');
  return cleaned;
}

/**
 * Parses a URL into a Google Drive/Docs resource descriptor if it matches known formats.
 */
export function parseGoogleDriveUrl(rawUrl: string): ParsedDriveUrl | null {
  const cleaned = cleanRawUrl(rawUrl);
  const validation = validateGoogleDriveUrl(cleaned);
  if (!validation.valid || !validation.url) {
    return null;
  }

  const url = validation.url;
  const host = url.hostname.toLowerCase();
  const pathname = url.pathname;

  // 1. drive.google.com/drive/folders/FOLDER_ID (including /drive/u/0/folders/FOLDER_ID)
  if (host === 'drive.google.com') {
    const folderMatch = pathname.match(/\/drive(?:\/u\/\d+)?\/folders\/([a-zA-Z0-9_-]+)/);
    if (folderMatch && isValidDriveId(folderMatch[1])) {
      const folderId = folderMatch[1];
      return {
        driveId: folderId,
        kind: 'drive_folder',
        canonicalUrl: `https://drive.google.com/drive/folders/${folderId}`,
      };
    }

    // 2. drive.google.com/file/d/FILE_ID/...
    const fileMatch = pathname.match(/\/file(?:\/u\/\d+)?\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch && isValidDriveId(fileMatch[1])) {
      const fileId = fileMatch[1];
      return {
        driveId: fileId,
        kind: 'drive_file',
        canonicalUrl: `https://drive.google.com/file/d/${fileId}/view`,
      };
    }

    // 3. drive.google.com/open?id=FILE_ID or drive.google.com/uc?id=FILE_ID or folderview?id=
    if (pathname === '/open' || pathname === '/uc' || pathname === '/folderview') {
      const idParam = url.searchParams.get('id');
      if (idParam && isValidDriveId(idParam)) {
        const kind: DriveLinkKind = pathname === '/folderview' ? 'drive_folder' : 'drive_file';
        return {
          driveId: idParam,
          kind,
          canonicalUrl:
            kind === 'drive_folder'
              ? `https://drive.google.com/drive/folders/${idParam}`
              : `https://drive.google.com/file/d/${idParam}/view`,
        };
      }
    }
  }

  // 4. drive.usercontent.google.com/download?id=FILE_ID
  if (host === 'drive.usercontent.google.com') {
    const idParam = url.searchParams.get('id');
    if (idParam && isValidDriveId(idParam)) {
      return {
        driveId: idParam,
        kind: 'drive_file',
        canonicalUrl: `https://drive.google.com/file/d/${idParam}/view`,
      };
    }
  }

  // 5. docs.google.com/{document|spreadsheets|presentation}/d/FILE_ID
  if (host === 'docs.google.com') {
    const docMatch = pathname.match(
      /\/(document|spreadsheets|presentation)(?:\/u\/\d+)?\/d\/([a-zA-Z0-9_-]+)/
    );
    if (docMatch && isValidDriveId(docMatch[2])) {
      const subtype = docMatch[1];
      const fileId = docMatch[2];
      const kindMap: Record<string, DriveLinkKind> = {
        document: 'google_doc',
        spreadsheets: 'google_sheet',
        presentation: 'google_slide',
      };
      const kind = kindMap[subtype];
      return {
        driveId: fileId,
        kind,
        canonicalUrl: `https://docs.google.com/${subtype}/d/${fileId}/edit`,
      };
    }
  }

  return null;
}

/**
 * Deduplicates matched Google Drive links by canonical resource key (kind + driveId),
 * preserving page numbers, raw URLs, and extraction source types.
 */
export function deduplicateLinks(rawMatches: RawMatchedLink[]): ExtractedLink[] {
  const map = new Map<string, ExtractedLink>();

  for (const match of rawMatches) {
    const parsed = parseGoogleDriveUrl(match.rawUrl);
    if (!parsed) continue;

    const key = `${parsed.kind}:${parsed.driveId}`;
    const existing = map.get(key);
    const cleanedRaw = cleanRawUrl(match.rawUrl);

    if (existing) {
      if (!existing.rawUrls.includes(cleanedRaw)) {
        existing.rawUrls.push(cleanedRaw);
      }
      if (!existing.pages.includes(match.page)) {
        existing.pages.push(match.page);
        existing.pages.sort((a, b) => a - b);
      }
      if (!existing.sourceTypes.includes(match.sourceType)) {
        existing.sourceTypes.push(match.sourceType);
      }
    } else {
      map.set(key, {
        id: key,
        driveId: parsed.driveId,
        kind: parsed.kind,
        url: parsed.canonicalUrl,
        rawUrls: [cleanedRaw],
        pages: [match.page],
        sourceTypes: [match.sourceType],
        fileName: null,
        mimeType: null,
        fileSize: null,
        accessStatus: 'unknown',
      });
    }
  }

  return Array.from(map.values());
}
