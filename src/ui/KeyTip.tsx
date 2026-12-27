// Beside every key field (onboarding and Settings › Keys): a key of its own,
// with a spending limit, that the user can delete at the provider (work
// package E: the extension must be able to use the key, so it can't promise
// more than that).
import type { ProviderSpec } from '../llm/providers';
import { displayOrigin } from '../shared/origins';
import { rich } from '../i18n/rich';

export function KeyTip({ spec, style }: { spec: ProviderSpec; style?: React.CSSProperties }) {
  const site = displayOrigin(new URL(spec.keyPage).origin);
  return (
    <p className="prose" style={{ color: 'var(--ink-60)', margin: 0, fontSize: 13, maxWidth: '58ch', ...style }}>
      {rich('keys.tip', {
        link: (text) => <a href={spec.keyPage} target="_blank" rel="noreferrer">{text}</a>,
      }, { site })}
    </p>
  );
}
