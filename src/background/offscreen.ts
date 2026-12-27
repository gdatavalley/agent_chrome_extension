// Offscreen document lifecycle. One document orchestrates every loop (§3.4).
// Reason WORKERS exists for long-running background work; justification is
// required by Chrome and shown in review.
let creating: Promise<void> | null = null;

export async function hasOffscreen(): Promise<boolean> {
  const existing = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL('offscreen.html')],
  }).catch(() => []);
  return existing.length > 0;
}

export async function ensureOffscreen(): Promise<void> {
  if (await hasOffscreen()) return;

  creating ??= chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: ['WORKERS'],
      justification: 'Hosts the agent loops that drive tabs during a run',
    })
    .finally(() => {
      creating = null;
    });
  return creating;
}

/** Ends every loop where it stands. */
export async function closeOffscreen(): Promise<void> {
  await creating?.catch(() => {});
  await chrome.offscreen.closeDocument().catch(() => {}); // there was none
}
