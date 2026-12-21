'use client';

import { useEffect, useState } from 'react';
import {
  ArchiveRestore,
  Cloud,
  FileText,
  HardDrive,
  History,
  LoaderCircle,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { localAccountKey } from '@/lib/browser-accounts';
import { maxFiles, maxStorage, type StorageReport } from '@/lib/spaces/privacy';
import {
  clearPersonalStorage,
  draftFiles,
  refreshPersonalStorage,
  storageBusy,
} from '@/lib/spaces/sync';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/app/(dashboard)/flashcards/controls';

import { Meter, Reveal } from './Controls';
import { useSpaceDialog } from './SpaceDialog';
import { Choice } from './ToolControls';

const endpoint = '/api/spaces/privacy';
const options: [string, string][] = [
  ['-1', 'Latest 200 per board'],
  ['365', '1 year'],
  ['90', '90 days'],
  ['30', '30 days'],
  ['7', '7 days'],
  ['0', 'Off · erase history'],
];
const size = (n: number) =>
  n >= 1000000
    ? (n / 1000000).toFixed(2) + ' MB'
    : n >= 1000
      ? Math.ceil(n / 1000) + ' KB'
      : n + ' B';
const get = () => apiFetch<StorageReport>(endpoint, { cache: 'no-store' });
const panel = 'grid grid-cols-1 min-w-0 gap-3 rounded-2xl border bg-muted/20 p-4';
const line = 'flex flex-wrap items-center gap-2';
export default function Storage({
  close,
  subjects,
}: {
  close: () => void;
  subjects: Record<string, string>;
}) {
  const ask = useSpaceDialog();
  const [data, set] = useState<StorageReport>();
  const [filter, show] = useState('all');
  const [busy, work] = useState('');
  const [message, say] = useState('');
  const [error, fail] = useState('');
  const [confirm, type] = useState('');
  useEffect(() => {
    let live = true;
    get()
      .then((v) => {
        if (live) set(v);
      })
      .catch((e) => {
        if (live) fail(e.message);
      });
    return () => {
      live = false;
    };
  }, []);
  async function run(label: string, fn: () => Promise<string>) {
    if (busy) return;
    work(label);
    fail('');
    say('');
    try {
      say(await fn());
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Request failed. Please retry.');
    } finally {
      try {
        set(await get());
      } catch {
        fail('Could not refresh storage. Retry to see current usage.');
      }
      work('');
    }
  }
  const files = data?.files ?? [];
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const drafts = draftFiles();
  const unused = data?.unreadable
    ? []
    : files.filter((f) => !f.subjects.length && !drafts.has(f.id));
  const old = files.filter((f) => !f.storage).length + (data?.embedded ?? 0);
  const items =
    filter === 'all' ? files : filter === 'unused' ? unused : files.filter((f) => !f.storage);
  async function migrate() {
    if (
      !data ||
      !(await ask(
        'Move ' +
          old +
          ' items to the configured private R2 bucket? Verified copies replace legacy storage.'
      ))
    )
      return;
    void run('Moving files', async () => {
      if (storageBusy()) throw Error('Wait for board saves or resolve conflicts before migrating.');
      for (let i = 0; i < old; i++) {
        work('Moving ' + (i + 1) + ' of ' + old);
        const result = await apiFetch<{ moved: boolean }>(endpoint, {
          method: 'POST',
          body: JSON.stringify({ action: 'migrate' }),
        });
        if (!result.moved) break;
      }
      refreshPersonalStorage();
      return 'Migration complete. File references are unchanged.';
    });
  }
  async function retention(value: string) {
    const days = Number(value);
    if (!data || days === data.days) return;
    if (
      (data.days < 0 || (days >= 0 && days < data.days)) &&
      !(await ask(
        days === 0
          ? 'Erase all personal board activity and stop recording new activity?'
          : 'Permanently remove activity older than ' + days + ' days across all personal boards?'
      ))
    )
      return;
    void run('Applying retention', async () => {
      if (storageBusy())
        throw Error('Wait for board saves or resolve conflicts before changing retention.');
      await apiFetch(endpoint, { method: 'PATCH', body: JSON.stringify({ days }) });
      refreshPersonalStorage(days);
      return 'Activity preference saved.';
    });
  }
  async function erase() {
    if (
      confirm !== 'DELETE' ||
      !(await ask(
        'Permanently delete all personal boards, uploads, activity and local Spaces preferences for this account? This cannot be undone.'
      ))
    )
      return;
    void run('Deleting personal data', async () => {
      let more = true;
      while (more) {
        const result = await apiFetch<{ done: boolean; remaining: number }>(endpoint, {
          method: 'DELETE',
          headers: { 'x-space-delete': 'personal' },
          body: JSON.stringify({ confirm }),
        });
        more = !result.done;
        if (more) work('Deleting · ' + result.remaining + ' remaining');
      }
      if (!clearPersonalStorage())
        throw Error(
          'Server data removed. Browser storage was blocked. Clear this site’s local data on this device.'
        );
      localStorage.setItem(localAccountKey('spaces:erased'), String(Date.now()));
      localStorage.removeItem(localAccountKey('spaces:erased'));
      window.location.replace('/dashboard');
      return 'Deleted';
    });
  }
  return (
    <Modal title="Storage & privacy" wide dismissOutside busy={!!busy} close={close}>
      <div className="grid min-w-0 gap-4 text-sm">
        {(busy || message || (!data && !error)) && (
          <p role="status" className={line}>
            {(busy || !data) && <LoaderCircle className="size-4 motion-safe:animate-spin" />}
            {busy || message || 'Checking your storage…'}
          </p>
        )}
        {error && (
          <div role="alert" className="text-destructive">
            {error}{' '}
            <Button
              disabled={!!busy}
              variant="link"
              onClick={() => run('Refreshing', async () => '')}
            >
              Retry
            </Button>
          </div>
        )}
        {data && (
          <fieldset disabled={!!busy} className="grid min-w-0 gap-4">
            <section className={panel}>
              <div className={line}>
                <HardDrive className="text-brand-strong size-5" />
                <strong>Private uploads</strong>
                <span className="ml-auto text-xs">
                  {files.length} / {maxFiles} files
                </span>
              </div>
              <div>
                <strong className="text-2xl tabular-nums">{size(total)}</strong>{' '}
                <span className="text-muted-foreground">of {size(maxStorage)}</span>
              </div>
              <Meter aria-label="Upload storage" value={total} max={maxStorage} />
              <div className="grid grid-cols-2 gap-3">
                <span>
                  <strong className="block">{size(data.bytes)}</strong> {data.count} personal boards
                </span>
                <span>
                  <strong className="block">{size(unused.reduce((n, f) => n + f.size, 0))}</strong>{' '}
                  {unused.length} unused uploads
                </span>
              </div>
              <p className="text-muted-foreground text-xs">
                Board data is counted separately. Archived cards and topic backgrounds count as
                references. Unsaved changes and downloaded backups are not scanned.
              </p>
              <div className={line}>
                <Cloud className="size-4" />
                {data.configured ? 'Private R2 configured' : 'R2 credentials missing'}
              </div>
              {data.unreadable > 0 && (
                <p role="alert">
                  {data.unreadable} boards could not be read. Usage is incomplete and unused file
                  removal is disabled.
                </p>
              )}
              {data.pending > 0 && (
                <p>
                  {data.pending} unfinished transfers. Wait two minutes before removing interrupted
                  uploads.
                </p>
              )}
              {old > 0 && !data.deleting && (
                <Button
                  className="whitespace-normal"
                  disabled={!data.configured}
                  variant="secondary"
                  onClick={migrate}
                >
                  <ArchiveRestore />
                  Move {old} {old === 1 ? 'item' : 'items'} to R2
                </Button>
              )}
            </section>
            {!data.deleting && (
              <>
                <section className={panel}>
                  <div className={line}>
                    <FileText className="size-4" />
                    <strong>Files</strong>
                    <Choice
                      label="Show uploads"
                      options={[
                        ['all', 'All uploads'],
                        ['unused', 'Unused'],
                        ['legacy', 'Firestore'],
                      ]}
                      value={filter}
                      onChange={show}
                    />
                  </div>
                  {!items.length && <p className="text-muted-foreground">No matching uploads.</p>}
                  <ul className="divide-y">
                    {items.map((f) => (
                      <li key={f.id} className={line + ' py-2'}>
                        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                          <strong>{f.name}</strong>
                          <small className="text-muted-foreground block">
                            {size(f.size)} ·{' '}
                            {f.pending ? 'Interrupted' : f.storage ? 'R2' : 'Firestore'} ·{' '}
                            {f.subjects.length
                              ? f.subjects.map((id) => subjects[id] || 'Subject ' + id).join(', ')
                              : drafts.has(f.id)
                                ? 'Unsaved board'
                                : data.unreadable
                                  ? 'Usage unknown'
                                  : 'Unused'}
                          </small>
                        </div>
                        {!data.unreadable && !f.subjects.length && !drafts.has(f.id) && (
                          <Button
                            aria-label={'Delete ' + f.name}
                            variant="ghost"
                            onClick={async () => {
                              if (
                                await ask(
                                  'Permanently delete ' +
                                    f.name +
                                    '? Backups referencing this file will lose access.'
                                )
                              )
                                void run('Removing file', async () => {
                                  if (storageBusy())
                                    throw Error(
                                      'Finish saving your boards before deleting unused files.'
                                    );
                                  await apiFetch(
                                    '/api/spaces/files?id=' +
                                      encodeURIComponent(f.id) +
                                      '&unused=1',
                                    { method: 'DELETE', headers: { 'x-space-file': '1' } }
                                  );
                                  return 'File deleted.';
                                });
                            }}
                          >
                            <Trash2 className="text-destructive" />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
                <section className={panel}>
                  <div className={line}>
                    <History className="size-4" />
                    <strong>Activity history</strong>
                    <span className="ml-auto">{data.events} entries</span>
                  </div>
                  <Choice
                    label="Keep activity"
                    options={options}
                    value={String(data.days)}
                    onChange={retention}
                  />
                  <p className="text-muted-foreground text-xs">
                    Applies to all personal boards, up to 200 entries each. Flashcard ratings and
                    shared project history are separate.
                  </p>
                  <Reveal
                    title={
                      <span className={line}>
                        <ShieldCheck className="size-4" />
                        Who can read my data?
                      </span>
                    }
                  >
                    <p>
                      Access is checked by SchoolSoft+. Uploaded bytes are private, but server
                      administrators can read them. Spaces does not use end-to-end encryption. This
                      browser can keep offline copies and study progress.
                    </p>
                  </Reveal>
                </section>
              </>
            )}
            <section className={panel + ' border-destructive/40'}>
              <strong className="text-destructive">
                {data.deleting ? 'Resume permanent deletion' : 'Delete personal Spaces data'}
              </strong>
              <p>
                Removes all personal boards, archives, topics, history and uploads, including unused
                files. Clears this account’s Spaces preferences and cache on this browser. Other
                devices must reconnect to clear stale boards.
              </p>
              <p>
                Shared projects, comments, independent notes, flashcards, SchoolSoft data and
                exported copies remain. You’ll return to the dashboard.
              </p>
              <Input
                aria-label="Type DELETE to confirm"
                placeholder="Type DELETE to confirm"
                value={confirm}
                onChange={(e) => type(e.target.value)}
              />
              <Button variant="destructive" disabled={confirm !== 'DELETE'} onClick={erase}>
                <Trash2 />
                {data.deleting ? 'Resume deletion' : 'Delete permanently'}
              </Button>
            </section>
          </fieldset>
        )}
      </div>
    </Modal>
  );
}
