import fs from 'node:fs/promises';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { deduplicateLinks, RawMatchedLink } from './googleDriveParser.js';
import { ExtractedLink } from '../types.js';

const URL_REGEX = /(?:https?:\/\/)?(?:drive|docs)\.google\.com\/[^\s<>"'()\[\]{}]+/gi;
const NEW_URL_START_REGEX = /^(?:https?:\/\/|www\.|(?:drive|docs)\.google\.com\/)/i;
const URL_CONT_TOKEN_REGEX = /^([a-zA-Z0-9_\-/?=&.%+:#~]+)/;

interface PositionedSpan {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Reconstructs visual lines from PDF.js text content items sorted top-to-bottom, left-to-right.
 */
function buildVisualLines(items: any[]): string[] {
  const spans: PositionedSpan[] = [];
  for (const item of items) {
    if (!item || typeof item.str !== 'string') continue;
    const text = item.str;
    if (!text) continue;
    const tr = item.transform || [1, 0, 0, 1, 0, 0];
    spans.push({
      str: text,
      x: Number(tr[4]) || 0,
      y: Number(tr[5]) || 0,
      width: Number(item.width) || 0,
      height: Math.abs(Number(tr[3])) || Math.abs(Number(tr[0])) || 10,
    });
  }

  if (spans.length === 0) return [];

  // Sort top-to-bottom (descending Y in PDF coordinate space), then left-to-right
  spans.sort((a, b) => {
    if (Math.abs(a.y - b.y) > 2.5) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const rows: PositionedSpan[][] = [];
  for (const span of spans) {
    const lastRow = rows[rows.length - 1];
    if (!lastRow || Math.abs(lastRow[0].y - span.y) > Math.max(2.5, lastRow[0].height * 0.35)) {
      rows.push([span]);
    } else {
      lastRow.push(span);
    }
  }

  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let line = '';
    let prevEnd = 0;
    for (let i = 0; i < row.length; i++) {
      const span = row[i];
      if (i > 0) {
        const gap = span.x - prevEnd;
        const spaceThreshold = Math.max(1.5, span.height * 0.22);
        if (gap > spaceThreshold && !line.endsWith(' ') && !span.str.startsWith(' ')) {
          line += ' ';
        }
      }
      line += span.str;
      prevEnd = span.x + span.width;
    }
    return line.trim();
  });
}

/**
 * Extracts single-line and multiline-wrapped Google Drive URLs from page lines.
 */
function extractUrlsFromLines(lines: string[], page: number): RawMatchedLink[] {
  const results: RawMatchedLink[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;

    URL_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = URL_REGEX.exec(line)) !== null) {
      const matchedText = match[0];
      const matchEndIndex = match.index + matchedText.length;
      const remainderOnLine = line.slice(matchEndIndex).trim();

      // Always record the direct single-line URL
      results.push({
        rawUrl: matchedText,
        page,
        sourceType: 'text',
      });

      // Check if URL wraps across subsequent lines (at the end of current line)
      if (remainderOnLine === '' || remainderOnLine === '\u00AD') {
        let combined = matchedText.replace(/\u00AD$/, '');
        let nextIdx = i + 1;

        while (nextIdx < lines.length) {
          const nextLine = lines[nextIdx].trim();
          if (!nextLine || NEW_URL_START_REGEX.test(nextLine)) {
            break;
          }
          // Skip obvious list bullets or page footer labels
          if (/^(?:[•*\-]\s+|page\s+\d+)/i.test(nextLine)) {
            break;
          }

          const tokenMatch = nextLine.match(URL_CONT_TOKEN_REGEX);
          if (!tokenMatch) break;

          const contToken = tokenMatch[1];
          const looksLikeUrlContinuation =
            /[\/\-_?=&]$/.test(combined) ||
            /^[\/?=&\-_]/.test(contToken) ||
            /\/(?:view|edit|preview|export|sharing)/i.test(contToken) ||
            /usp=sharing/i.test(contToken) ||
            // Likely a wrapped Drive ID fragment if combined ends right inside an ID or prefix
            /(?:\/d\/|\/folders\/|id=)[a-zA-Z0-9_-]*$/.test(combined);

          if (!looksLikeUrlContinuation) {
            break;
          }

          combined += contToken;
          // Only keep walking if the continuation token consumed the entire next line
          if (contToken.length < nextLine.length) {
            break;
          }
          nextIdx++;
        }

        if (combined !== matchedText) {
          results.push({
            rawUrl: combined,
            page,
            sourceType: 'multiline_text',
          });
        }
      }
    }
  }

  return results;
}

export interface PdfExtractionOutput {
  pageCount: number;
  totalRawMatches: number;
  links: ExtractedLink[];
  durationMs: number;
}

export async function extractLinksFromPdf(
  filePath: string,
  onPageProgress?: (scannedPage: number, totalPages: number) => void
): Promise<PdfExtractionOutput> {
  const startTime = Date.now();
  const fileBuffer = await fs.readFile(filePath);
  const data = new Uint8Array(fileBuffer);

  const loadingTask = pdfjsLib.getDocument({
    data,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    isEvalSupported: false,
    useSystemFonts: true,
  });

  const pdfDoc = await loadingTask.promise;
  const pageCount = pdfDoc.numPages;
  const rawMatches: RawMatchedLink[] = [];

  try {
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);

      // 1. Extract hyperlink annotations embedded in PDF objects
      const annotations = await page.getAnnotations({ intent: 'display' });
      for (const annot of annotations) {
        const candidateUrl = annot?.url || annot?.unsafeUrl;
        if (typeof candidateUrl === 'string' && candidateUrl.trim()) {
          if (/(?:drive|docs)\.google\.com/i.test(candidateUrl)) {
            rawMatches.push({
              rawUrl: candidateUrl,
              page: pageNum,
              sourceType: 'annotation',
            });
          }
        }
      }

      // 2. Extract visible & wrapped URLs from page text
      const textContent = await page.getTextContent();
      const lines = buildVisualLines(textContent.items as any[]);
      const textMatches = extractUrlsFromLines(lines, pageNum);
      rawMatches.push(...textMatches);

      if (onPageProgress) {
        onPageProgress(pageNum, pageCount);
      }
    }
  } finally {
    await pdfDoc.destroy();
  }

  const links = deduplicateLinks(rawMatches);

  return {
    pageCount,
    totalRawMatches: rawMatches.length,
    links,
    durationMs: Date.now() - startTime,
  };
}
