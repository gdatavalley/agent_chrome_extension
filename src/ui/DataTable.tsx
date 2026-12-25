// A table of collected rows and its downloads (approved canvas: "Automation
// page, Data tab"). Used for an automation's table and for a General
// conversation's. Everything here is on the device: the downloads are made in
// the page and saved with a plain <a download>, so no downloads permission.
// The Excel and ZIP libraries load only when their button is pressed.
import { useEffect, useMemo, useState } from 'react';
import { db, useLiveQuery, shortWhen } from './shared';
import { send } from '../shared/messages';
import { dateLabel, excelValue, exportFileName, newRows, toCsv } from '../collect/export';
import type { DataRow, Dataset, FieldKind, MediaRecord } from '../shared/types';

export { newRows };

const SHOWN = 200; // rows drawn; the downloads always hold all of them

type Show = 'all' | 'new';

export function useDataset(datasetId: string | undefined): Dataset | null | undefined {
  return useLiveQuery(() => (datasetId ? db.datasets.get(datasetId).then((d) => d ?? null) : null), [datasetId]);
}

// Newest first; rows from one run keep the order they had on the page.
function useRows(datasetId: string): DataRow[] | undefined {
  return useLiveQuery(
    () => db.rows.where('datasetId').equals(datasetId).toArray()
      .then((rows) => rows.sort((a, b) => b.collectedAt - a.collectedAt || (a.id ?? 0) - (b.id ?? 0))),
    [datasetId],
  );
}

function useMedia(datasetId: string): MediaRecord[] | undefined {
  return useLiveQuery(() => db.media.where('datasetId').equals(datasetId).toArray(), [datasetId]);
}

function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const mediaKey = (rowKey: string, columnId: string) => `${rowKey}\u0000${columnId}`;

export function DataTable({ dataset, title }: { dataset: Dataset; title: string }) {
  const rows = useRows(dataset.id);
  const media = useMedia(dataset.id);
  const [show, setShow] = useState<Show>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Object URLs for the stored previews, released when the page moves on.
  const previews = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of media ?? []) if (m.preview) map.set(mediaKey(m.rowKey, m.columnId), URL.createObjectURL(m.preview));
    return map;
  }, [media]);
  useEffect(() => () => { for (const url of previews.values()) URL.revokeObjectURL(url); }, [previews]);

  if (!rows) return null;
  const fresh = newRows(rows);
  const listed = show === 'new' && fresh.runId ? rows.filter((r) => r.runId === fresh.runId) : rows;
  const cols = dataset.columns;
  const withPreview = (media ?? []).filter((m) => m.preview).length;

  const run = async (what: string, job: () => Promise<void>) => {
    setError(null);
    setBusy(what);
    try {
      await job();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  const csv = () => run('csv', async () => {
    download(new Blob([toCsv(cols, rows)], { type: 'text/csv;charset=utf-8' }), exportFileName(title, 'csv'));
  });

  const excel = () => run('excel', async () => {
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    const data = [
      cols.map((c) => ({ value: c.name, fontWeight: 'bold' as const })),
      ...rows.map((r) => cols.map((c) => excelValue(c.kind, r.values[c.id]))),
    ];
    const blob = await writeXlsxFile(data, { sheet: 'Data', columns: cols.map((c) => ({ width: c.kind === 'text' ? 60 : 24 })) }).toBlob();
    download(blob, exportFileName(title, 'xlsx'));
  });

  // Named after the row's place in the CSV and Excel files: row-3-image.jpg.
  const zip = () => run('zip', async () => {
    const { zipSync } = await import('fflate');
    const position = new Map(rows.map((r, i) => [r.key, i + 1]));
    const files: Record<string, Uint8Array> = {};
    for (const m of media ?? []) {
      if (!m.preview) continue;
      const n = position.get(m.rowKey);
      const col = cols.find((c) => c.id === m.columnId);
      if (n == null || !col) continue;
      const name = `row-${n}-${col.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || col.id}.jpg`;
      files[name] = new Uint8Array(await m.preview.arrayBuffer());
    }
    const out = zipSync(files, { level: 0 }); // JPEGs don't compress further
    download(new Blob([out], { type: 'application/zip' }), exportFileName(`${title} images`, 'zip'));
  });

  const clear = () => {
    if (!confirm(`Delete all ${rows.length} collected rows and their previews? The automation keeps its columns and collects again on its next run.`)) return;
    void send({ type: 'dataset:clear', datasetId: dataset.id }).catch((err: unknown) => setError(String(err)));
  };

  const th: React.CSSProperties = {
    fontSize: 11, fontWeight: 400, color: 'var(--ink-60)', textAlign: 'left',
    padding: '10px 8px', borderTop: '1px solid var(--rule)', borderBottom: '1px solid var(--rule)',
  };
  const td: React.CSSProperties = { padding: '10px 8px', borderBottom: '1px solid var(--rule)', verticalAlign: 'top' };
  const mono: React.CSSProperties = { fontFamily: 'var(--font-data)', fontSize: 12 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span>
          {rows.length === 1 ? '1 row.' : `${rows.length} rows.`}
          {fresh.runId && fresh.at != null && (
            <span style={{ color: 'var(--ink-60)' }}> {fresh.count} new in the last run, {shortWhen(fresh.at).replace(/^Today /, 'today ').replace(/^Yesterday /, 'yesterday ')}.</span>
          )}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {fresh.runId && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ink-60)' }}>
              Show
              <select className="input" style={{ height: 30 }} value={show} onChange={(e) => setShow(e.target.value as Show)}>
                <option value="all">All rows</option>
                <option value="new">New in the last run</option>
              </select>
            </label>
          )}
          <button className="btn btn--outline" style={{ height: 30, padding: '0 10px' }} disabled={rows.length === 0 || busy != null} onClick={() => void csv()}>Download CSV</button>
          <button className="btn btn--outline" style={{ height: 30, padding: '0 10px' }} disabled={rows.length === 0 || busy != null} onClick={() => void excel()}>
            {busy === 'excel' ? 'Preparing…' : 'Download Excel'}
          </button>
          {withPreview > 0 && (
            <button className="btn btn--outline" style={{ height: 30, padding: '0 10px' }} disabled={busy != null} onClick={() => void zip()}>
              {busy === 'zip' ? 'Preparing…' : 'Images (ZIP)'}
            </button>
          )}
        </div>
      </div>
      {error && <div className="alert">{error}</div>}

      {rows.length === 0 ? (
        <p className="prose" style={{ color: 'var(--ink-60)', margin: 0 }}>Nothing collected yet. The next run fills this table.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: Math.max(560, cols.length * 120 + 110), borderCollapse: 'separate', borderSpacing: 0 }}>
            <thead>
              <tr>
                {cols.map((c) => <th key={c.id} scope="col" style={th}>{c.name}</th>)}
                <th scope="col" style={{ ...th, width: 110 }}>Collected</th>
              </tr>
            </thead>
            <tbody>
              {listed.slice(0, SHOWN).map((r, i) => (
                <tr key={r.id ?? i}>
                  {cols.map((c, j) => (
                    <td key={c.id} style={td}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                        <CellValue kind={c.kind} value={r.values[c.id]} preview={previews.get(mediaKey(r.key, c.id))} mono={mono} />
                        {j === 0 && r.runId === fresh.runId && <span className="pill">new</span>}
                      </div>
                    </td>
                  ))}
                  <td style={{ ...td, ...mono, color: 'var(--ink-60)' }}>{shortWhen(r.collectedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {listed.length > SHOWN && (
        <p className="meta" style={{ margin: 0, color: 'var(--ink-60)' }}>
          Showing the newest {SHOWN} of {listed.length}. The downloads include every row.
        </p>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 16, flexWrap: 'wrap' }}>
        <p className="meta" style={{ margin: 0, color: 'var(--ink-60)', maxWidth: '62ch' }}>
          Images are small previews with a link to the original. Videos are kept as a still and a link. The data stays on this device.
        </p>
        {rows.length > 0 && (
          <button className="btn--danger" style={{ background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }} onClick={clear}>
            Delete collected data
          </button>
        )}
      </div>
    </div>
  );
}

function CellValue({
  kind, value, preview, mono,
}: { kind: FieldKind; value: string | undefined; preview?: string; mono: React.CSSProperties }) {
  if (!value) return <span style={{ color: 'var(--ink-60)' }}>None</span>;
  const safe = /^https?:\/\//i.test(value);
  if (kind === 'image' || kind === 'video') {
    const thumb = preview
      ? <img src={preview} alt="" style={{ width: 48, height: 32, objectFit: 'cover', borderRadius: 2, display: 'block' }} />
      : <span className="meta" style={{ color: 'var(--ink-60)' }}>{kind === 'video' ? 'Video' : 'Image'}</span>;
    return safe
      ? <a href={value} target="_blank" rel="noreferrer noopener" aria-label={kind === 'video' ? 'Open the video' : 'Open the image'}>{thumb}</a>
      : thumb;
  }
  if (kind === 'link') {
    return safe ? <a href={value} target="_blank" rel="noreferrer noopener" title={value}>Open</a> : <span style={mono}>{value}</span>;
  }
  if (kind === 'date') return <span style={mono} title={value}>{dateLabel(value)}</span>;
  if (kind === 'number') return <span style={mono}>{value}</span>;
  return (
    <span style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={value.length > 160 ? value : undefined}>
      {value}
    </span>
  );
}
