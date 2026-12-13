'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy, Download, RefreshCw, Trash2 } from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { accountFetch } from '@/lib/browser-accounts';
import { categories, type CalendarSettings, type Subscription } from '@/lib/calendar-export';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import { Reveal, ScheduleCheck, ScheduleConfirm } from './schedule-controls';

const endpoint = '/api/schedule/ical';
type Result = { subscription: Subscription | null };
type SettingsResult = { settings: CalendarSettings };

export function CalendarExport({ onClose }: { onClose: () => void }) {
  const [link, setLink] = useState<Subscription | null>();
  const [settings, setSettings] = useState<CalendarSettings>();
  const [draft, setDraft] = useState<CalendarSettings>();
  const [showUrl, setShowUrl] = useState(false);
  const [confirm, setConfirm] = useState<'discard' | 'remove'>();
  const [manage, setManage] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [revision, reload] = useState(0);
  const locked = useRef(false);
  useEffect(() => {
    let active = true;
    Promise.allSettled([
      apiFetch<Result>(endpoint),
      apiFetch<SettingsResult>(endpoint + '?resource=settings'),
    ]).then(([sub, prefs]) => {
      if (!active) return;
      if (sub.status === 'fulfilled') {
        setLink(sub.value.subscription);
        setName(sub.value.subscription?.description ?? '');
      } else setError('We couldn’t check for an existing link. Creating another is disabled.');
      if (prefs.status === 'fulfilled') {
        setSettings(prefs.value.settings);
        setDraft(prefs.value.settings);
      }
      setBusy(false);
    });
    return () => {
      active = false;
    };
  }, [revision]);
  const changed = JSON.stringify(draft) !== JSON.stringify(settings);
  function check() {
    setBusy(true);
    setError('');
    setMessage('');
    setShowUrl(false);
    setLink(undefined);
    setSettings(undefined);
    setDraft(undefined);
    reload((v) => v + 1);
  }
  async function run(action: () => Promise<void>) {
    if (locked.current || busy) return;
    locked.current = true;
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not finish. Check again.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  const json = (method: string, body: unknown) => ({
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  function changeLink(method: 'POST' | 'PUT' | 'DELETE') {
    void run(async () => {
      try {
        const result = await apiFetch<Result>(
          endpoint,
          json(method, method === 'POST' ? { confirm: true } : { id: link?.id, description: name })
        );
        setShowUrl(false);
        setLink(result.subscription);
        setName(result.subscription?.description ?? '');
        setMessage(
          !result.subscription
            ? 'Link removed.'
            : method === 'POST'
              ? 'Your private calendar link is ready.'
              : result.subscription.url !== link?.url
                ? 'The link changed. Replace it in your calendar app.'
                : 'Calendar name saved.'
        );
      } catch (e) {
        setLink(undefined);
        throw e;
      }
    });
  }
  function download() {
    void run(async () => {
      const response = await accountFetch(endpoint + '?download=1&id=' + link?.id);
      if (!response.ok || !response.headers.get('content-type')?.startsWith('text/calendar'))
        throw new Error('Could not download your calendar. Check again.');
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'SchoolSoft.ics';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMessage('Open SchoolSoft.ics in your calendar app to import the events.');
    });
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          if (changed) setConfirm('discard');
          else onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-xl">
        {confirm && (
          <ScheduleConfirm
            title={confirm === 'discard' ? 'Discard your changes?' : 'Remove private link?'}
            message={
              confirm === 'discard'
                ? 'Your calendar choices will stay as they were.'
                : 'Calendar updates will stop for everyone using this link. Previously imported copies will remain.'
            }
            action={confirm === 'discard' ? 'Discard' : 'Remove link'}
            onCancel={() => setConfirm(undefined)}
            onConfirm={() => {
              if (confirm === 'discard') onClose();
              else changeLink('DELETE');
            }}
          />
        )}
        <DialogHeader>
          <DialogTitle>Export my calendar</DialogTitle>
          <DialogDescription>
            Use your SchoolSoft schedule in Apple Calendar, Google Calandar or Outlook. Private
            SchoolSoft+ notes and tasks stay here.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">What to include</h3>
          <Button size="xs" variant="ghost" disabled={busy || changed} onClick={check}>
            <RefreshCw /> Check again
          </Button>
        </div>
        {draft ? (
          <fieldset disabled={busy} className="grid grid-cols-2 gap-2 text-sm">
            {(Object.keys(categories) as (keyof typeof categories)[]).map((key) => (
              <label key={key} className="flex items-center gap-2 py-1">
                <ScheduleCheck
                  checked={draft[key]}
                  onChange={(v) => {
                    setDraft({ ...draft, [key]: v });
                    setMessage('');
                  }}
                />
                {categories[key]}
              </label>
            ))}
            <Reveal show={changed} className="col-span-2">
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() =>
                    run(async () => {
                      const result = await apiFetch<SettingsResult>(
                        endpoint + '?resource=settings',
                        json('PUT', draft)
                      );
                      setSettings(result.settings);
                      setDraft(result.settings);
                      setMessage('Calendar choices saved.');
                    })
                  }
                >
                  Save choices
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setDraft(settings)}>
                  Undo
                </Button>
              </div>
            </Reveal>
          </fieldset>
        ) : (
          <p className="text-muted-foreground text-sm">
            {busy ? 'Checking SchoolSoft…' : 'Calendar choices are unavailable. Check again.'}
          </p>
        )}
        {link !== undefined && (
          <div className="border-border space-y-3 border-t pt-4 text-sm">
            <h3 className="font-semibold">Keep your calendar updated</h3>
            <p className="text-muted-foreground">
              Copy the link. In your calendar app, choose “Subscribe” or “From URL” and paste it.
              Updates can take a few hours.
            </p>
            <p>Keep this link private. Anyone with it can read the items you include.</p>
            {link ? (
              <>
                <div className="flex min-w-0 gap-2">
                  <Input
                    aria-label="Private calendar link"
                    type="text"
                    autoComplete="off"
                    readOnly
                    value={showUrl ? link.url : 'Private calendar link'}
                    onFocus={(e) => e.target.select()}
                  />
                  <Button
                    size="sm"
                    disabled={busy || changed}
                    onClick={() =>
                      run(async () => {
                        try {
                          await navigator.clipboard.writeText(link.url);
                        } catch {
                          setShowUrl(true);
                          throw new Error('Select and copy the link above.');
                        }
                        setMessage('Private link copied.');
                      })
                    }
                  >
                    <Copy /> Copy link
                  </Button>
                </div>
                <button
                  type="button"
                  className="text-muted-foreground text-xs underline underline-offset-2"
                  onClick={() => setShowUrl(!showUrl)}
                >
                  {showUrl ? 'Hide link' : 'Show private link'}
                </button>
                <div>
                  <button
                    type="button"
                    className="flex items-center gap-1 font-medium"
                    aria-expanded={manage}
                    onClick={() => setManage(!manage)}
                  >
                    Manage link
                    <ChevronDown
                      className={
                        'size-4 transition-transform motion-reduce:transition-none ' +
                        (manage ? 'rotate-180' : '')
                      }
                    />
                  </button>
                  <Reveal show={manage}>
                    <div className="mt-3 flex items-center gap-2">
                      <Input
                        aria-label="Calendar name"
                        maxLength={200}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !name.trim() || name.trim() === link.description}
                        onClick={() => changeLink('PUT')}
                      >
                        Rename
                      </Button>
                    </div>
                    <p className="text-muted-foreground mt-2 text-xs">
                      Renaming may change your link. Removing it stops future updates.
                    </p>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive mt-2"
                      disabled={busy}
                      onClick={() => setConfirm('remove')}
                    >
                      <Trash2 /> Remove link
                    </Button>
                  </Reveal>
                </div>
              </>
            ) : (
              <>
                <p className="text-muted-foreground">
                  SchoolSoft needs one private link for both subscriptions and downloads.
                </p>
                <Button disabled={busy || changed || !settings} onClick={() => changeLink('POST')}>
                  Create private link
                </Button>
              </>
            )}
            <div className="border-border space-y-2 border-t pt-4">
              <h3 className="font-semibold">Download a one-time copy</h3>
              <p className="text-muted-foreground">
                Open the .ics file in your calendar app. This copy won’t update when your schedule
                changes. Importing it twice can create duplicates.
              </p>
              <Button
                variant="outline"
                size="sm"
                disabled={busy || changed || !link}
                onClick={download}
              >
                <Download /> Download SchoolSoft.ics
              </Button>
            </div>
          </div>
        )}
        {busy && link !== undefined && (
          <p role="status" className="text-sm">
            Working…
          </p>
        )}
        {message && (
          <p role="status" className="text-sm">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
