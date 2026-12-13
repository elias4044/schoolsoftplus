'use client';

import { useEffect, useState } from 'react';
import { ExternalLink, Plus, X } from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { fetchSubjects, type Subject } from '@/lib/cache/subjects';
import { validEventLink, type EventDetails } from '@/lib/event-details';
import type { CalendarItem } from '@/lib/schedule-calendar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { ScheduleCheck, ScheduleSelect } from './schedule-controls';

const empty: EventDetails = { location: '', notes: '', tasks: [], links: [] };
const endpoint = '/api/schedule/events';

function useDetails(id?: string) {
  const [details, setDetails] = useState<EventDetails | undefined>(id ? undefined : empty);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!id) return;
    let active = true;
    apiFetch<{ details: EventDetails | null }>(endpoint, { params: { eventId: id.slice(6) } })
      .then((result) => {
        if (active) setDetails(result.details ?? empty);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [id, attempt]);
  const placeholder = failed ? (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={() => {
        setFailed(false);
        setAttempt((v) => v + 1);
      }}
    >
      Retry loading private details
    </Button>
  ) : (
    <p role="status" className="text-muted-foreground text-xs">
      Loading private details…
    </p>
  );
  return { details, placeholder };
}

export function PrivatePreview({ id }: { id: string }) {
  const { details, placeholder } = useDetails(id);
  if (!details) return placeholder;
  const { location, notes, links, tasks } = details;
  if (!location && !notes && !links.length && !tasks.length) return null;
  return (
    <section className="border-border mt-4 space-y-2 border-t pt-3">
      <h3 className="text-muted-foreground text-xs font-medium">Private in SchoolSoft+</h3>
      {location && <p className="font-medium wrap-anywhere">{location}</p>}
      {notes && <p className="wrap-anywhere whitespace-pre-wrap">{notes}</p>}
      {tasks.length > 0 && (
        <ul className="space-y-1">
          {tasks.map((task, i) => (
            <li className="flex items-start gap-2 wrap-anywhere" key={i}>
              <ScheduleCheck label={task.text} checked={task.done} disabled />
              <span className={task.done ? 'text-muted-foreground line-through' : ''}>
                {task.text}
              </span>
            </li>
          ))}
        </ul>
      )}
      {links.map((link, i) => (
        <a
          key={i}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-2 wrap-anywhere underline underline-offset-4"
        >
          <ExternalLink className="size-3 shrink-0" />
          {link.label}
        </a>
      ))}
    </section>
  );
}

export function usePrivateDraft(id?: string) {
  const { details, placeholder } = useDetails(id);
  const [changes, setChanges] = useState<Partial<EventDetails>>({});
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const data = { ...empty, ...details, ...changes };
  const dirty = !!label || !!url || Object.keys(changes).length > 0;
  function update(patch: Partial<EventDetails>) {
    setChanges((prev) => ({ ...prev, ...patch }));
  }
  function prepare() {
    if (!dirty || !details) return;
    const draft = { ...data, tasks: data.tasks.filter((task) => task.text.trim()) };
    if (url.trim()) {
      if (url.trim().startsWith('/') || !validEventLink(url.trim()) || draft.links.length >= 20)
        throw new Error('Enter a valid web address.');
      draft.links = [
        ...draft.links,
        { href: url.trim(), label: label.trim() || new URL(url.trim()).hostname },
      ];
    } else if (label.trim()) throw new Error('Enter an address for the link.');
    return draft;
  }
  return {
    data,
    dirty,
    prepare,
    update,
    label,
    setLabel,
    url,
    setUrl,
    placeholder: details ? null : placeholder,
  };
}

export function PrivateEventDetails({
  draft,
  resources,
}: {
  draft: ReturnType<typeof usePrivateDraft>;
  resources: CalendarItem[];
}) {
  const { data, update, label, setLabel, url, setUrl, placeholder } = draft;
  const [subjects, setSubjects] = useState<Subject[]>([]);
  useEffect(() => {
    let active = true;
    fetchSubjects()
      .then((rows) => {
        if (active) setSubjects(rows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  if (placeholder) return placeholder;
  const { links, tasks } = data;
  const choices = new Map<string, string>();
  for (const subject of subjects) choices.set('/subjects/' + subject.id, subject.subject);
  for (const item of resources) if (item.href) choices.set(item.href, item.title);
  function addLink(href: string, title: string) {
    update({ links: [...links, { href, label: title.slice(0, 200) }] });
  }

  return (
    <section className="border-border border-t pt-4 text-sm">
      <h3 className="font-semibold">Private details</h3>
      <p className="text-muted-foreground mb-3 text-xs">
        Only visible to you in SchoolSoft+. These stay off SchoolSoft.
      </p>
      <fieldset className="grid min-w-0 gap-3 disabled:opacity-70">
        <Input
          aria-label="Location"
          placeholder="Room or meeting place"
          maxLength={200}
          value={data.location}
          onChange={(e) => update({ location: e.target.value })}
        />
        <textarea
          className="border-input focus-visible:ring-ring/40 min-h-16 rounded-lg border bg-transparent px-3 py-2 focus-visible:ring-2"
          aria-label="Private notes"
          placeholder="Private notes"
          maxLength={5000}
          value={data.notes}
          onChange={(e) => update({ notes: e.target.value })}
        />
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="font-medium">
              Checklist{' '}
              {tasks.length > 0 && ' · ' + tasks.filter((t) => t.done).length + '/' + tasks.length}
            </span>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              disabled={tasks.length >= 50}
              onClick={() => update({ tasks: [...tasks, { text: '', done: false }] })}
            >
              <Plus /> Add task
            </Button>
          </div>
          {tasks.map((task, i) => (
            <div
              key={i}
              className="animate-in fade-in slide-in-from-top-1 flex items-center gap-2 duration-150 motion-reduce:animate-none"
            >
              <ScheduleCheck
                label={'Complete ' + (task.text || 'task')}
                checked={task.done}
                onChange={(done) =>
                  update({ tasks: tasks.map((t, j) => (i === j ? { ...task, done } : t)) })
                }
              />
              <Input
                aria-label={'Task ' + (i + 1)}
                placeholder="What needs doing?"
                maxLength={300}
                className={task.done ? 'text-muted-foreground line-through' : ''}
                value={task.text}
                onChange={(e) =>
                  update({
                    tasks: tasks.map((t, j) => (i === j ? { ...task, text: e.target.value } : t)),
                  })
                }
              />
              <Button
                type="button"
                variant="ghost"
                size="xs"
                aria-label={'Remove task ' + (i + 1)}
                onClick={() => update({ tasks: tasks.filter((_, j) => i !== j) })}
              >
                <X />
              </Button>
            </div>
          ))}
        </div>
        <div className="grid min-w-0 gap-2">
          <span className="font-medium">Links</span>
          {links.map(({ href, label }, i) => (
            <div key={i} className="flex min-w-0 items-center justify-between gap-2">
              <a
                className="flex min-w-0 items-center gap-2 underline underline-offset-4"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="size-3 shrink-0" />
                <span className="truncate">{label}</span>
              </a>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                aria-label={'Remove ' + label}
                onClick={() => update({ links: links.filter((_, j) => i !== j) })}
              >
                <X />
              </Button>
            </div>
          ))}
          {links.length < 20 && (
            <>
              {choices.size > 0 && (
                <ScheduleSelect
                  label="Link a subject or schoolwork"
                  placeholder="Link a subject or this week's work"
                  value=""
                  onChange={(href) => {
                    if (choices.has(href)) addLink(href, choices.get(href)!);
                  }}
                  options={[...choices].map(([value, label]) => ({
                    value,
                    label,
                    disabled: links.some((link) => link.href === value),
                  }))}
                />
              )}
              <div className="flex min-w-0 items-center gap-1">
                <Input
                  aria-label="Link name"
                  placeholder="Link name"
                  maxLength={200}
                  value={label}
                  onChange={(e) => {
                    setLabel(e.target.value);
                  }}
                />
                <Input
                  aria-label="Web address"
                  placeholder="https://"
                  type="url"
                  maxLength={2048}
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="Add web link"
                  disabled={!validEventLink(url.trim()) || url.trim().startsWith('/')}
                  onClick={() => {
                    addLink(url.trim(), label.trim() || new URL(url.trim()).hostname);
                    setUrl('');
                    setLabel('');
                  }}
                >
                  <Plus />
                </Button>
              </div>
            </>
          )}
        </div>
      </fieldset>
    </section>
  );
}
