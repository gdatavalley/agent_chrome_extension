// What leaves the computer, and to whom, beside every button that starts it:
// signing in for credits, and adding a key. The Chrome Web Store asks for this
// inside the product, before anything is sent, and not everyone goes through
// the welcome screens, which say the same (docs/store/submission-pack.md).
import { t } from '../i18n/core';

const small = { color: 'var(--ink-60)', fontSize: 13, maxWidth: '58ch' };

export function WhatIsSent({ mode, style }: { mode: 'credits' | 'ownKey'; style?: React.CSSProperties }) {
  return (
    <div className="prose" style={{ ...small, margin: '0 0 8px', ...style }}>
      <p style={{ margin: '0 0 8px' }}>{t(mode === 'credits' ? 'ui.sent.credits' : 'ui.sent.ownKey')}</p>
      <p style={{ margin: 0 }}>{t('ui.sent.private')}</p>
    </div>
  );
}

export function WhatAccountKeeps() {
  return <p className="prose" style={{ ...small, margin: '0 0 16px' }}>{t('ui.sent.account')}</p>;
}
