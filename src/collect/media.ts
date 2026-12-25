// Small previews of collected images and video stills. The page has already
// downloaded the image to show it; Page.getResourceContent reads those bytes
// back, so nothing is fetched twice and no host permission is needed for the
// image's server. Shrunk to 160 px JPEG here, in the offscreen document.
// When the bytes aren't there (not loaded yet, evicted), the row keeps the
// link and no preview.
import { cdpExec } from '../agent/cdp';
import { db } from '../memory/db';
import type { Recipe } from '../shared/types';
import type { CollectedRow } from './dedupe';

const PREVIEW_PX = 160;
const MAX_PREVIEWS_PER_RUN = 60;

function bytesOf(content: string, base64: boolean): Uint8Array {
  if (!base64) return new TextEncoder().encode(content);
  const bin = atob(content);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function shrink(bytes: Uint8Array): Promise<Blob> {
  const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]));
  const scale = Math.min(1, PREVIEW_PX / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2d context');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.72 });
}

// Previews for the image and video columns of newly saved rows. Returns how
// many were made. Never throws: a preview is a nicety, never a failure.
export async function capturePreviews(
  runId: string,
  tabId: number,
  datasetId: string,
  recipe: Recipe,
  rows: CollectedRow[],
): Promise<number> {
  const columns = recipe.fields.filter((f) => !f.hidden && (f.kind === 'image' || f.kind === 'video'));
  if (columns.length === 0 || rows.length === 0) return 0;
  let frameId: string;
  try {
    await cdpExec(runId, tabId, 'Page.enable');
    const tree = await cdpExec<{ frameTree: { frame: { id: string } } }>(runId, tabId, 'Page.getFrameTree');
    frameId = tree.frameTree.frame.id;
  } catch {
    return 0;
  }
  const done = new Map<string, Blob | null>(); // one read per address
  let made = 0;
  for (const row of rows) {
    for (const col of columns) {
      const url = row.values[col.id];
      if (!url || !/^https?:/i.test(url)) continue;
      if (!done.has(url)) {
        if (done.size >= MAX_PREVIEWS_PER_RUN) return made;
        try {
          const r = await cdpExec<{ content: string; base64Encoded: boolean }>(
            runId, tabId, 'Page.getResourceContent', { frameId, url },
          );
          done.set(url, await shrink(bytesOf(r.content, r.base64Encoded)));
        } catch {
          done.set(url, null);
        }
      }
      const preview = done.get(url);
      if (!preview) continue;
      await db.media.add({ datasetId, rowKey: row.key, columnId: col.id, url, preview, createdAt: Date.now() });
      made++;
    }
  }
  return made;
}
