// Words that come from a page, before they go into a prompt, a step or an
// approval. A page chooses the names of its own buttons, and in the prompt a
// line of its own could pass for something the user said: a name is one line,
// with nothing invisible in it.

// Soft hyphens, zero-width characters, text direction switches and "tag"
// characters: none of them can be seen, and a model reads all of them.
const INVISIBLE = /[\u00AD\u034F\u061C\u115F\u1160\u17B4\u17B5\u180E\u200B-\u200F\u202A-\u202E\u2060-\u206F\u3164\uFE00-\uFE0F\uFEFF\uFFA0\u{E0000}-\u{E0FFF}]/gu;
const BREAKS = /[\s\u0000-\u001F\u007F-\u009F\u2028\u2029]+/g;

export function oneLine(text: string): string {
  return text.replace(INVISIBLE, '').replace(BREAKS, ' ').trim();
}

// A page's words inside a line of ours: in double quotes that they can't
// close, and short.
export function quoted(text: string, max = 200): string {
  const line = oneLine(text).replace(/["“”]/g, "'").replace(/-{3,}/g, '—');
  return `"${line.length > max ? `${line.slice(0, max)}…` : line}"`;
}
