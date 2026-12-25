// Sites whose terms forbid automated data collection. Collect data stays
// generic and never blocks them: the user sees a reminder and decides. The
// list is short on purpose: well-known sites that restrict accounts for it.
const RESTRICTED: Array<{ domain: string; name: string }> = [
  { domain: 'linkedin.com', name: 'LinkedIn' },
  { domain: 'facebook.com', name: 'Facebook' },
  { domain: 'instagram.com', name: 'Instagram' },
  { domain: 'x.com', name: 'X' },
  { domain: 'twitter.com', name: 'X' },
];

function hostOf(urlOrOrigin: string): string | null {
  try {
    return new URL(urlOrOrigin).hostname.toLowerCase();
  } catch {
    return null;
  }
}

// The site's display name when its terms forbid collection, else null.
export function restrictedSite(urlOrOrigin: string): string | null {
  const host = hostOf(urlOrOrigin);
  if (!host) return null;
  const hit = RESTRICTED.find((r) => host === r.domain || host.endsWith(`.${r.domain}`));
  return hit ? hit.name : null;
}

export function firstRestricted(sites: string[]): string | null {
  for (const s of sites) {
    const name = restrictedSite(s);
    if (name) return name;
  }
  return null;
}

export function restrictedReminder(name: string): string {
  return `Reminder: ${name}'s terms prohibit automated data collection, and accounts that do it can be restricted.`;
}
