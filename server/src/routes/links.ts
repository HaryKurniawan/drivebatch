import { Router } from 'express';
import { validateGoogleDriveUrl } from '../modules/fileValidator.js';
import { parseGoogleDriveUrl } from '../modules/googleDriveParser.js';
import { inspectDriveLink } from '../modules/googleDriveService.js';
import { getSessionSettings, RequestWithSession } from '../modules/sessionStore.js';
import { ExtractedLink } from '../types.js';

export const linksRouter = Router();

linksRouter.post('/validate', async (req, res) => {
  const { sessionId } = req as RequestWithSession;
  const { links } = req.body as { links?: ExtractedLink[] };

  if (!Array.isArray(links) || links.length === 0) {
    res.status(400).json({ error: 'Daftar links tidak boleh kosong.' });
    return;
  }

  if (links.length > 300) {
    res.status(400).json({ error: 'Maksimal 300 link per batch validasi.' });
    return;
  }

  const settings = getSessionSettings(sessionId);

  // Validate in controlled concurrency batches of 4
  const results: ExtractedLink[] = new Array(links.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < links.length) {
      const idx = cursor++;
      const link = links[idx];

      const urlCheck = validateGoogleDriveUrl(link.url);
      const parsed = parseGoogleDriveUrl(link.url);

      if (!urlCheck.valid || !parsed) {
        results[idx] = {
          ...link,
          accessStatus: 'invalid',
          accessMessage: urlCheck.reason || 'Format URL Google Drive tidak valid.',
        };
        continue;
      }

      const normalizedLink: ExtractedLink = {
        ...link,
        driveId: parsed.driveId,
        kind: parsed.kind,
        url: parsed.canonicalUrl,
      };

      results[idx] = await inspectDriveLink(normalizedLink, sessionId, settings);
    }
  };

  await Promise.all(Array.from({ length: Math.min(4, links.length) }, () => worker()));

  res.json({ links: results });
});
