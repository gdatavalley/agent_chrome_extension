// Links to the public pages: privacy policy, terms, refunds, support. The
// texts live on the website only (docs/store/*.md, built by website/build.mjs),
// so a correction needs no store review. A build without the website's address
// shows no links at all, and `npm run zip` refuses to package one.
import { t, type Key } from '../i18n/core';
import { SITE_URL } from '../shared/build';

const PAGES = {
  privacy: 'ui.links.privacy',
  terms: 'ui.links.terms',
  refunds: 'ui.links.refunds',
  support: 'ui.links.support',
} as const satisfies Record<string, Key>;

export function SiteLinks({ pages, style }: { pages: Array<keyof typeof PAGES>; style?: React.CSSProperties }) {
  if (!SITE_URL) return null;
  return (
    <div className="meta" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', ...style }}>
      {pages.map((page) => (
        <a key={page} href={`${SITE_URL}/${page}`} target="_blank" rel="noreferrer">{t(PAGES[page])}</a>
      ))}
    </div>
  );
}
