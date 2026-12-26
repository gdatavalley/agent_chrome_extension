// Sentences with a link or emphasis inside stay whole in the dictionary, so
// a translation can move the link: "Approve it in <a>Settings › Sites</a>."
// rich() fills {params} like t(), then hands each <tag>…</tag> span to the
// renderer of the same name. Tags can't nest.
import { Fragment, type ReactNode } from 'react';
import { t, type Key, type Params } from './core';

export type TagRenderers = Record<string, (chunk: string) => ReactNode>;

export function richText(text: string, tags: TagRenderers): ReactNode {
  const parts: ReactNode[] = [];
  const re = /<(\w+)>(.*?)<\/\1>/gs;
  let last = 0;
  let i = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const render = tags[m[1]!];
    parts.push(<Fragment key={i++}>{render ? render(m[2]!) : m[2]}</Fragment>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export function rich(key: Key, tags: TagRenderers, params?: Params): ReactNode {
  return richText(t(key, params), tags);
}
