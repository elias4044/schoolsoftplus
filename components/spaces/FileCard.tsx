'use client';

import { useEffect, useRef, useState } from 'react';

import { accountFetch } from '@/lib/browser-accounts';
import type { Card, WidgetProps } from '@/lib/spaces/model';

import { useSpaceDialog } from './SpaceDialog';
import { Action, Choice, row, stack, TopicPicker } from './ToolControls';

type Entry = { id: string; name: string; size: number; type: string };
async function request(method: string, id = '', name = '', body?: File) {
  const res = await accountFetch(
    '/api/spaces/files' + (id ? '?id=' + encodeURIComponent(id) : ''),
    {
      method,
      body,
      cache: 'no-store',
      headers: { 'x-space-file': '1', 'x-file-name': encodeURIComponent(name) },
    }
  );
  if (!res.ok)
    throw Error((await res.json().catch(() => null))?.error || 'Could not access file. Try again.');
  return res;
}
function patch({ id, name, size, type }: Entry): Partial<Card> {
  return { title: name, ref: id, data: { name, size, type } };
}
export async function upload(file: File): Promise<Partial<Card>> {
  if (!file.size || file.size > 4000000) throw Error('Choose a non-empty file up to 4 MB.');
  return patch(await (await request('POST', '', file.name, file)).json());
}
export default function FileCard(p: WidgetProps) {
  if (p.shared) return <p>Files are private.</p>;
  return <PrivateFile key={p.card.id + ':' + p.card.ref} {...p} />;
}
function PrivateFile(p: WidgetProps) {
  const ask = useSpaceDialog();
  const { card, board, readOnly, update } = p;
  const id = card.ref || '';
  const name = String(card.data?.name || card.title);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [library, setLibrary] = useState<Entry[]>();
  const [preview, setPreview] = useState<{ url: string; type: string; text?: string }>();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const linked = board.cards.find((c) => c.id === card.data?.related);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url);
    },
    [preview]
  );
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
    }
  }
  async function view(download: boolean) {
    const blob = await (await request('GET', id)).blob();
    if (download) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } else {
      const text =
        blob.type === 'text/plain'
          ? new TextDecoder().decode(await blob.slice(0, 32000).arrayBuffer(), {
              stream: blob.size > 32000,
            })
          : undefined;
      if (!mounted.current) return;
      setPreview({ type: blob.type, url: URL.createObjectURL(blob), text });
    }
  }
  async function remove(key: string, label: string) {
    if (!(await ask('Permanently delete ' + label + ' from all cards?'))) return;
    void run(async () => {
      await request('DELETE', key);
      setLibrary((list) => list?.filter((f) => f.id !== key));
      if (key === id) update({ ref: '', title: 'File', data: {} });
    });
  }
  const supported = [
    'image/png',
    'image/jpeg',
    'image/webp',
    'application/pdf',
    'text/plain',
  ].includes(String(card.data?.type));
  return (
    <fieldset disabled={busy} aria-busy={busy} className={stack}>
      {id ? (
        <>
          <p className="break-all">
            {name} · {Math.ceil(Number(card.data?.size || 0) / 1000)} KB
          </p>
          <div className={row}>
            {supported && (
              <Action onClick={() => (preview ? setPreview(undefined) : run(() => view(false)))}>
                {preview ? 'Close preview' : 'Preview'}
              </Action>
            )}
            <Action onClick={() => run(() => view(true))}>Download</Action>
            {!readOnly && (
              <>
                <Action
                  onClick={async () => {
                    const next = await ask('Keep the original file extension.', name);
                    if (next && next !== name)
                      void run(async () => {
                        const file: Entry = await (await request('PATCH', id, next)).json();
                        update({ title: file.name, data: { ...card.data, name: file.name } });
                        setLibrary(undefined);
                      });
                  }}
                >
                  Rename
                </Action>
                <Action onClick={() => update({ ref: '', title: 'File', data: {} })}>Detach</Action>
                <Action onClick={() => remove(id, name)}>Delete file</Action>
              </>
            )}
          </div>
          {!supported && <p>Download to open in your document or presentation app.</p>}
          {preview &&
            (preview.type.startsWith('image/') ? (
              <a
                href={preview.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View full image"
                className="block h-48 bg-contain bg-center bg-no-repeat"
                style={{ backgroundImage: 'url(' + preview.url + ')' }}
              />
            ) : preview.type === 'application/pdf' ? (
              <>
                <iframe className="h-72 w-full" title={name} src={preview.url} />
                <p>If your browser cannot display the PDF, use Download.</p>
              </>
            ) : (
              <pre className="max-h-60 overflow-auto break-all whitespace-pre-wrap">
                {preview.text}
                {Number(card.data?.size) > 32000 ? '… (preview truncated)' : ''}
              </pre>
            ))}
          {linked && (
            <Action onClick={() => p.open(linked.id)}>Open {linked.title || linked.kind}</Action>
          )}
          {!readOnly && (
            <>
              <TopicPicker p={p} value={card.topic} change={(topic) => update({ topic })} />
              <Choice
                label="Related material"
                value={linked?.id || ''}
                options={[
                  ['', 'Link to material'],
                  ...board.cards
                    .filter((c) => c.id !== card.id && !c.archived)
                    .map((c) => [c.id, c.title || c.kind] as [string, string]),
                ]}
                onChange={(related) => update({ data: { ...card.data, related } })}
              />
            </>
          )}
        </>
      ) : readOnly ? (
        <p>No file attached.</p>
      ) : (
        <>
          <input
            ref={input}
            hidden
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.pdf,.txt,.docx,.pptx"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void run(async () => update(await upload(file)));
            }}
          />
          <div className={row}>
            <Action onClick={() => input.current?.click()}>Upload file</Action>
            <Action
              onClick={() =>
                library
                  ? setLibrary(undefined)
                  : run(async () => setLibrary(await (await request('GET')).json()))
              }
            >
              {library ? 'Close files' : 'My files'}
            </Action>
          </div>
          <p>PDF, TXT, DOCX, PPTX, JPEG, PNG or WebP · up to 4 MB</p>
          {library && (
            <div className={stack}>
              {!library.length && 'No uploads yet.'}
              {library.map((f) => (
                <div key={f.id} className={row}>
                  <Action
                    className="min-w-0 flex-1 truncate"
                    title={f.name}
                    onClick={() => update(patch(f))}
                  >
                    {f.name}
                  </Action>
                  <Action aria-label={'Delete ' + f.name} onClick={() => remove(f.id, f.name)}>
                    Delete
                  </Action>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {busy && <span role="status">Working…</span>}
      {error && <span role="alert">{error}</span>}
    </fieldset>
  );
}
