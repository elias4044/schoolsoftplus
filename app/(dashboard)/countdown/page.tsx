'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Ellipsis,
  Expand,
  Loader2,
  Maximize2,
  Minimize2,
  Mountain,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import { Dialog as Modal } from 'radix-ui';

import { apiFetch } from '@/lib/api-client';
import { useRegisterCommandActions } from '@/lib/command-actions';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageCommand } from '@/components/page-command';

import styles from './countdown.module.css';
import { Landscape } from './landscape';

type CountdownCategory = 'exam' | 'holiday' | 'birthday' | 'event' | 'deadline' | 'custom';
type CountdownTheme = 'violet' | 'rose' | 'amber' | 'emerald' | 'sky' | 'slate';

interface Countdown {
  id: string;
  title: string;
  description: string;
  targetDate: number;
  category: CountdownCategory;
  theme: CountdownTheme;
  emoji: string;
  pinned: boolean;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

const THEMES: { id: CountdownTheme; label: string; from: string; to: string }[] = [
  {
    id: 'violet',
    label: 'Violet',
    from: 'oklch(0.65 0.22 278)',
    to: 'oklch(0.55 0.25 295)',
  },
  {
    id: 'rose',
    label: 'Rose',
    from: 'oklch(0.68 0.22 10)',
    to: 'oklch(0.58 0.26 340)',
  },
  {
    id: 'amber',
    label: 'Amber',
    from: 'oklch(0.78 0.17 75)',
    to: 'oklch(0.68 0.20 55)',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    from: 'oklch(0.70 0.18 148)',
    to: 'oklch(0.60 0.22 165)',
  },
  {
    id: 'sky',
    label: 'Sky',
    from: 'oklch(0.72 0.17 220)',
    to: 'oklch(0.62 0.22 240)',
  },
  {
    id: 'slate',
    label: 'Slate',
    from: 'oklch(0.60 0.04 255)',
    to: 'oklch(0.48 0.05 265)',
  },
];

const CATEGORIES: { id: CountdownCategory; label: string; emoji: string }[] = [
  { id: 'exam', label: 'Exam', emoji: '📝' },
  { id: 'holiday', label: 'Holiday', emoji: '🌴' },
  { id: 'birthday', label: 'Birthday', emoji: '🎂' },
  { id: 'event', label: 'Event', emoji: '🎉' },
  { id: 'deadline', label: 'Deadline', emoji: '⚡' },
  { id: 'custom', label: 'Custom', emoji: '⏳' },
];

function color(c: Countdown) {
  return (THEMES.find((t) => t.id === c.theme) ?? THEMES[0]).from;
}
const date = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
const category = (c: Countdown) => CATEGORIES.find((x) => x.id === c.category)?.label;
function progress(c: Countdown, now: number) {
  return now >= c.targetDate
    ? 100
    : Math.max(0, (100 * (now - c.createdAt)) / Math.max(1, c.targetDate - c.createdAt));
}

function Clock({ item, seconds = true }: { item: Countdown; seconds?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);
  const precision = seconds ? 1 : 60;
  const left = Math.max(0, Math.ceil((item.targetDate - now) / (1000 * precision)) * precision);
  if (!left)
    return (
      <p role="status" className={cn(styles.enter, 'text-4xl font-semibold sm:text-6xl')}>
        Time’s up!
      </p>
    );
  const values = [
    Math.floor(left / 86400),
    Math.floor(left / 3600) % 24,
    Math.floor(left / 60) % 60,
    left % 60,
  ];
  return (
    <div role="timer" className={styles.clock} data-long={values[0] > 999}>
      {values.slice(0, seconds ? 4 : 3).map((value, i) => (
        <div className={styles.unit} key={i}>
          <span className="flex">
            {String(value)
              .padStart(2, '0')
              .split('')
              .map((digit, j) => (
                <span className={styles.digit} key={j + digit}>
                  {digit}
                </span>
              ))}
          </span>
          <small>{['Days', 'Hours', 'Minutes', 'Seconds'][i]}</small>
        </div>
      ))}
    </div>
  );
}

function Cinema({
  items,
  initial,
  now,
  close,
}: {
  items: Countdown[];
  initial: Countdown;
  now: number;
  close: () => void;
}) {
  const [index, setIndex] = useState(() => items.indexOf(initial));
  const [scene, setScene] = useState(true);
  const [seconds, setSeconds] = useState(true);
  const [native, setNative] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const item = items[index];
  function move(delta: number) {
    setIndex((i) => (i + delta + items.length) % items.length);
  }
  useEffect(() => {
    const sync = () => setNative(document.fullscreenElement === ref.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  return (
    <Modal.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Modal.Portal>
        <Modal.Overlay className="fixed inset-0 z-[99] bg-black" />
        <Modal.Content
          ref={ref}
          aria-describedby={undefined}
          className={styles.cinema}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') move(1);
            if (e.key === 'ArrowLeft') move(-1);
          }}
        >
          {scene && <Landscape color={color(item)} full />}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center">
              <button title="Show landscape" aria-pressed={scene} onClick={() => setScene(!scene)}>
                <Mountain />
              </button>
              <button
                title="Show seconds"
                aria-pressed={seconds}
                onClick={() => setSeconds(!seconds)}
              >
                <Timer />
              </button>
            </div>
            <div className="flex">
              {document.fullscreenEnabled && (
                <button
                  title={native ? 'Exit browser fullscreen' : 'Enter browser fullscreen'}
                  onClick={() => {
                    void (
                      native ? document.exitFullscreen() : ref.current?.requestFullscreen()
                    )?.catch(() => setNative(false));
                  }}
                >
                  {native ? <Minimize2 /> : <Maximize2 />}
                </button>
              )}
              <Modal.Close aria-label="Close cinematic view">
                <X />
              </Modal.Close>
            </div>
          </div>
          <div
            key={item.id}
            className={cn(styles.enter, 'mx-auto w-full space-y-[3dvh] text-center')}
          >
            <Modal.Title className="mx-auto max-w-4xl text-[clamp(1.25rem,4.6vmin,4rem)] leading-tight font-semibold tracking-tight wrap-anywhere">
              {item.emoji} {item.title}
            </Modal.Title>
            <Clock item={item} seconds={seconds} />
            <p className="text-sm font-medium sm:text-lg">{date.format(item.targetDate)}</p>
            {item.description && (
              <p
                className={cn(styles.note, 'mx-auto max-w-xl text-sm wrap-anywhere text-white/80')}
              >
                {item.description}
              </p>
            )}
          </div>
          <div className="flex min-h-11 items-center justify-center gap-3 text-sm tabular-nums">
            <span className="text-xs text-white/85">
              {Math.floor(progress(item, now))}% elapsed
            </span>
            {items.length > 1 && (
              <>
                <span aria-hidden className="h-4 w-px bg-white/25" />
                <button aria-label="Previous countdown" onClick={() => move(-1)}>
                  <ChevronLeft />
                </button>
                {index + 1} / {items.length}
                <button aria-label="Next countdown" onClick={() => move(1)}>
                  <ChevronRight />
                </button>
              </>
            )}
          </div>
        </Modal.Content>
      </Modal.Portal>
    </Modal.Root>
  );
}
interface FormState {
  title: string;
  description: string;
  targetDate: string; // datetime-local value
  category: CountdownCategory;
  theme: CountdownTheme;
  emoji: string;
  pinned: boolean;
}

const DEFAULT_FORM: FormState = {
  title: '',
  description: '',
  targetDate: '',
  category: 'custom',
  theme: 'violet',
  emoji: '⏳',
  pinned: false,
};

function countdownToForm(c: Countdown): FormState {
  const d = new Date(c.targetDate);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const local = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return {
    title: c.title,
    description: c.description,
    targetDate: local,
    category: c.category,
    theme: c.theme,
    emoji: c.emoji,
    pinned: c.pinned,
  };
}

function CountdownForm({
  initial = DEFAULT_FORM,
  onSubmit,
  onCancel,
  saving,
}: {
  initial?: FormState;
  onSubmit: (f: FormState) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [f, setF] = useState<FormState>(initial);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setF((prev) => ({ ...prev, [k]: v }));

  const handleCategoryChange = (cat: CountdownCategory) => {
    const found = CATEGORIES.find((c) => c.id === cat);
    if (found) set('emoji', found.emoji);
    set('category', cat);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (f.title.trim() && !saving) onSubmit(f);
      }}
      className="space-y-4"
    >
      {/* Title */}
      <div className="space-y-1.5">
        <Label className="text-xs" htmlFor="count-title">
          Title *
        </Label>
        <Input
          id="count-title"
          maxLength={200}
          value={f.title}
          onChange={(e) => set('title', e.target.value)}
          placeholder="Summer break, Final exam…"
          required
          className="h-11"
        />
      </div>

      {/* Description */}
      <div className="space-y-1.5">
        <Label className="text-xs" htmlFor="count-description">
          Description
        </Label>
        <Input
          id="count-description"
          maxLength={2000}
          value={f.description}
          onChange={(e) => set('description', e.target.value)}
          placeholder="Optional short note"
          className="h-11"
        />
      </div>

      {/* Target date */}
      <div className="space-y-1.5">
        <Label className="text-xs" htmlFor="count-date">
          Target date & time *
        </Label>
        <Input
          id="count-date"
          type="datetime-local"
          value={f.targetDate}
          onChange={(e) => set('targetDate', e.target.value)}
          required
          className="h-11"
        />
      </div>

      {/* Category */}
      <div className="space-y-1.5">
        <Label className="text-xs">Category</Label>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              aria-pressed={f.category === c.id}
              type="button"
              onClick={() => handleCategoryChange(c.id)}
              className={cn(
                'flex min-h-10 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition-colors',
                f.category === c.id
                  ? 'border-brand bg-brand-soft text-brand-strong'
                  : 'text-muted-foreground border-border hover:bg-overlay-hover'
              )}
            >
              <span>{c.emoji}</span>
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Emoji override */}
      <div className="space-y-1.5">
        <Label className="text-xs" htmlFor="count-icon">
          Emoji
        </Label>
        <Input
          id="count-icon"
          value={f.emoji}
          onChange={(e) => set('emoji', e.target.value)}
          placeholder="⏳"
          maxLength={8}
          className="h-11 w-24"
        />
      </div>

      {/* Theme */}
      <div className="space-y-1.5">
        <Label className="text-xs">Color theme</Label>
        <div className="flex flex-wrap gap-2">
          {THEMES.map((t) => (
            <button
              key={t.id}
              aria-label={t.label}
              aria-pressed={f.theme === t.id}
              type="button"
              onClick={() => set('theme', t.id)}
              className={cn(
                'size-9 rounded-full border-2 transition-transform',
                f.theme === t.id
                  ? 'ring-foreground ring-offset-popover border-transparent ring-2 ring-offset-2'
                  : 'scale-100 border-transparent'
              )}
              style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
              title={t.label}
            />
          ))}
        </div>
      </div>

      {/* Pin toggle */}
      <label className="flex cursor-pointer items-center gap-2 select-none">
        <input
          type="checkbox"
          checked={f.pinned}
          onChange={(e) => set('pinned', e.target.checked)}
          className="accent-brand size-5"
        />
        <span className="text-muted-foreground text-xs">Pin to top</span>
      </label>

      {/* Actions */}
      <div className="flex gap-2 pt-1">
        <Button type="submit" disabled={saving || !f.title.trim()} className="flex-1">
          {saving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
          <span className="ml-1.5">Save</span>
        </Button>
        <Button type="button" variant="ghost" disabled={saving} onClick={onCancel} className="px-3">
          Cancel
        </Button>
      </div>
    </form>
  );
}

const tabs = ['Upcoming', 'Finished', 'Archived'] as const;
type Tab = (typeof tabs)[number];
function group(c: Countdown, now: number): Tab {
  return c.archived ? 'Archived' : c.targetDate <= now ? 'Finished' : 'Upcoming';
}
function remaining(c: Countdown, now: number) {
  const mins = Math.ceil((c.targetDate - now) / 60000);
  if (mins <= 0) return 'Finished';
  if (mins >= 1440) return Math.floor(mins / 1440) + 'd ' + (Math.floor(mins / 60) % 24) + 'h';
  return mins >= 60 ? Math.floor(mins / 60) + 'h ' + (mins % 60) + 'm' : mins + 'm';
}
type Editor = { id?: string; initial: FormState };

export default function CountdownPage() {
  const [items, setItems] = useState<Countdown[]>([]);
  const [now, setNow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('Upcoming');
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<Editor>();
  const [deleting, setDeleting] = useState<Countdown>();
  const [cinema, setCinema] = useState<{ items: Countdown[]; initial: Countdown }>();
  const [focusId, setFocusId] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<{ countdowns: Countdown[] }>('/api/countdowns', { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setNow(Date.now());
          setItems(data.countdowns);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('Could not load countdowns.');
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [retry]);

  const next = items.reduce(
    (min, c) => (c.targetDate > now ? Math.min(min, c.targetDate) : min),
    Infinity
  );
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setTimeout(tick, Math.min(60000, Math.max(1, next - Date.now())));
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [next, now]);

  const upcoming = items
    .filter((c) => group(c, now) === 'Upcoming')
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.targetDate - b.targetDate);
  const featured = upcoming.find((c) => c.id === focusId) ?? upcoming[0];
  const list =
    tab === 'Upcoming'
      ? upcoming
      : items.filter((c) => group(c, now) === tab).sort((a, b) => b.targetDate - a.targetDate);
  const filtered = list.filter((c) =>
    [c.title, c.description, category(c)]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase())
  );
  function dismiss() {
    if (!busy) {
      setDeleting(undefined);
      setEditor(undefined);
      setError('');
    }
  }
  async function save(id?: string, patch?: Partial<Countdown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await apiFetch<{ countdown: Countdown }>('/api/countdowns', {
        params: { id },
        method: !patch ? 'DELETE' : id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: patch ? JSON.stringify(patch) : undefined,
      });
      setItems((old) =>
        !patch
          ? old.filter((x) => x.id !== id)
          : id
            ? old.map((x) => (x.id === id ? result.countdown : x))
            : [result.countdown, ...old]
      );
      if (editor) {
        setTab(group(result.countdown, Date.now()));
        setQuery('');
        setFocusId(result.countdown.id);
      } else if (patch?.pinned !== undefined) setFocusId(undefined);
      setNow(Date.now());
      setDeleting(undefined);
      setEditor(undefined);
    } catch {
      setError('Could not save your changes. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  const message = error && (
    <p role="alert" className="text-destructive text-sm">
      {error}
    </p>
  );
  useRegisterCommandActions(
    'countdown',
    editor || deleting || cinema
      ? []
      : [
          ...tabs.map((name) => ({
            id: 'countdown-' + name,
            group: 'Countdowns',
            label: 'Show ' + name.toLowerCase() + ' countdowns',
            icon: Timer,
            run: () => {
              setTab(name);
              setQuery('');
            },
          })),
          ...(featured
            ? [
                {
                  id: 'cinema',
                  group: 'Countdowns',
                  label: 'Open fullscreen countdown',
                  description: featured.title,
                  icon: Expand,
                  run: () => setCinema({ items: upcoming, initial: featured }),
                },
              ]
            : []),
        ]
  );
  return (
    <div className="@container mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <PageCommand
        actions={{
          new: () => {
            setError('');
            setEditor({ initial: DEFAULT_FORM });
          },
        }}
      />
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight @sm:text-2xl">
          <Timer className="text-brand-strong size-6" />
          Countdowns
        </h1>
        <Button
          size="sm"
          className="h-11 @sm:h-10"
          disabled={busy || loading || !!(error && !items.length)}
          onClick={() => {
            setError('');
            setEditor({ initial: DEFAULT_FORM });
          }}
        >
          <Plus />
          New<span className="hidden @sm:inline"> countdown</span>
        </Button>
      </header>
      {!editor && !deleting && message}
      {loading ? (
        <div className="skeleton h-72 rounded-2xl" aria-label="Loading countdowns" />
      ) : error && !items.length && !editor ? (
        <Button
          variant="outline"
          onClick={() => {
            setLoading(true);
            setError('');
            setRetry((x) => x + 1);
          }}
        >
          Retry
        </Button>
      ) : (
        <>
          {featured && (
            <section className="relative isolate overflow-hidden rounded-2xl bg-slate-950 text-white">
              <Landscape color={color(featured)} />
              <div className="relative flex items-center justify-between px-4 pt-3 @sm:px-7 @sm:pt-5">
                <span className="flex items-center gap-2 text-sm text-white/85">
                  {featured.pinned ? (
                    <>
                      <Pin className="size-4" />
                      Pinned
                    </>
                  ) : featured.targetDate === next ? (
                    'Up next'
                  ) : (
                    'Featured'
                  )}{' '}
                  · {category(featured)}
                </span>
                <Button
                  variant="ghost"
                  className="h-11 bg-black/25 px-3 text-white hover:bg-black/50 hover:text-white"
                  aria-label="Open cinematic view"
                  onClick={() => setCinema({ items: upcoming, initial: featured })}
                >
                  <Expand />
                  <span className="hidden @xs:inline">Fullscreen</span>
                </Button>
              </div>
              <div
                key={featured.id}
                className={cn(styles.enter, 'relative space-y-5 px-4 pt-3 pb-6 @sm:px-7 @sm:pb-8')}
              >
                <div>
                  <h2 className="line-clamp-2 max-w-2xl text-2xl font-semibold tracking-tight wrap-anywhere @sm:text-4xl">
                    {featured.emoji} {featured.title}
                  </h2>
                  <p className="mt-1 text-sm text-white/85">{date.format(featured.targetDate)}</p>
                </div>
                <Clock key={featured.id} item={featured} />
                <div className="flex max-w-md items-center gap-3 text-xs text-white/85">
                  <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/25">
                    <div
                      className="h-full origin-left rounded-full bg-white motion-safe:transition-transform"
                      style={{ transform: 'scaleX(' + progress(featured, now) / 100 + ')' }}
                    />
                  </div>
                  {Math.floor(progress(featured, now))}% elapsed
                </div>
              </div>
            </section>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="bg-overlay border-border flex w-full rounded-xl border p-1 @2xl:w-auto">
              {tabs.map((t) => (
                <button
                  key={t}
                  aria-pressed={tab === t}
                  className={cn(
                    'h-10 flex-1 rounded-lg px-1 text-xs font-medium transition-colors @xs:px-3 @xs:text-sm',
                    tab === t
                      ? 'text-brand-strong bg-brand-soft'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ))}
            </div>
            <label className="relative w-full @2xl:w-60">
              <Search className="text-muted-foreground absolute top-3 left-3 size-4" />
              <Input
                type="search"
                aria-label="Search countdowns"
                placeholder="Search events or categories"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-10 pl-9"
              />
            </label>
          </div>
          <div className="card-base divide-border divide-y" key={tab}>
            {filtered.map((c) => (
              <div
                key={c.id}
                className={cn(styles.enter, 'flex items-center gap-1 p-2 @sm:gap-3 @sm:p-3')}
              >
                <button
                  className="hover:bg-overlay-hover flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-left @sm:p-2"
                  onClick={() => setCinema({ items: filtered, initial: c })}
                  aria-label={'Open ' + c.title + ' in cinematic view'}
                >
                  <span className="hidden text-2xl @xs:block">{c.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-semibold">
                      {c.pinned && (
                        <Pin className="text-brand-strong size-3.5 shrink-0" aria-label="Pinned" />
                      )}
                      <span className="truncate">{c.title}</span>
                    </span>
                    <span className="text-muted-foreground block text-xs @sm:text-sm">
                      <span className="hidden @sm:inline">{category(c)} · </span>
                      {date.format(c.targetDate)}
                    </span>
                    {c.description && (
                      <span className="text-muted-foreground mt-1 block truncate text-xs">
                        {c.description}
                      </span>
                    )}
                  </span>
                  <span className="w-16 shrink-0 text-right text-xs font-semibold tabular-nums @sm:w-28 @sm:text-sm">
                    {remaining(c, now)}
                    <span className="bg-muted mt-2 block h-1 overflow-hidden rounded-full">
                      <span
                        className="block h-full rounded-full"
                        style={{ background: color(c), width: progress(c, now) + '%' }}
                      />
                    </span>
                  </span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      disabled={busy}
                      size="icon"
                      className="size-11"
                      variant="ghost"
                      aria-label={'Actions for ' + c.title}
                    >
                      <Ellipsis />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {tab === 'Upcoming' && featured.id !== c.id && (
                      <DropdownMenuItem onSelect={() => setFocusId(c.id)}>
                        <Timer />
                        Feature countdown
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      onSelect={() => {
                        setError('');
                        setEditor({ id: c.id, initial: countdownToForm(c) });
                      }}
                    >
                      <Pencil />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        setError('');
                        setEditor({
                          initial: { ...countdownToForm(c), targetDate: '', pinned: false },
                        });
                      }}
                    >
                      <Copy />
                      Duplicate
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void save(c.id, { pinned: !c.pinned })}>
                      {c.pinned ? (
                        <>
                          <PinOff />
                          Unpin
                        </>
                      ) : (
                        <>
                          <Pin />
                          Pin to top
                        </>
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => void save(c.id, { archived: !c.archived })}>
                      {c.archived ? (
                        <>
                          <ArchiveRestore />
                          Restore
                        </>
                      ) : (
                        <>
                          <Archive />
                          Archive
                        </>
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive"
                      onSelect={() => {
                        setError('');
                        setDeleting(c);
                      }}
                    >
                      <Trash2 />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))}
            {!filtered.length && (
              <div className="text-muted-foreground space-y-3 px-4 py-10 text-center text-sm">
                <p>
                  {query.trim()
                    ? 'No matching countdowns.'
                    : 'No ' + tab.toLowerCase() + ' countdowns.'}
                </p>
                {query.trim() ? (
                  <Button variant="outline" onClick={() => setQuery('')}>
                    Clear search
                  </Button>
                ) : (
                  tab === 'Upcoming' && (
                    <Button variant="outline" onClick={() => setEditor({ initial: DEFAULT_FORM })}>
                      <Plus />
                      Create a countdown
                    </Button>
                  )
                )}
              </div>
            )}
          </div>
        </>
      )}
      {cinema && <Cinema {...cinema} now={now} close={() => setCinema(undefined)} />}
      <Dialog
        open={!!editor || !!deleting}
        onOpenChange={(open) => {
          if (!open) dismiss();
        }}
      >
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>
              {deleting ? 'Delete countdown?' : editor?.id ? 'Edit countdown' : 'New countdown'}
            </DialogTitle>
          </DialogHeader>
          {message}
          {editor && (
            <CountdownForm
              initial={editor.initial}
              onCancel={dismiss}
              saving={busy}
              onSubmit={(f) =>
                void save(editor.id, {
                  ...f,
                  title: f.title.trim(),
                  targetDate: new Date(f.targetDate).getTime(),
                })
              }
            />
          )}
          {deleting && (
            <>
              <p className="text-muted-foreground text-sm wrap-anywhere">
                “{deleting.title}” will be permanently deleted.
              </p>
              <div className="flex justify-end gap-2">
                <Button disabled={busy} variant="ghost" onClick={dismiss}>
                  Cancel
                </Button>
                <Button loading={busy} variant="destructive" onClick={() => void save(deleting.id)}>
                  Delete
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
