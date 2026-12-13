'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCheck,
  CheckSquare,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileText,
  FlaskConical,
  LayoutGrid,
  List,
  Search,
  Star,
  X,
} from 'lucide-react';
import { Tabs } from 'radix-ui';

import { localAccountKey } from '@/lib/browser-accounts';
import { useCachedResource, useIsoLayoutEffect } from '@/lib/cache';
import {
  buildInsight,
  COMPLETED_KEY,
  daysUntil,
  fetchCompleted,
  fetchSubjectAssignments,
  fetchSubjectDirectory,
  fetchSubjects,
  readCachedInsight,
  SUBJECTS_KEY,
  type CompletedRow,
  type DueItem,
  type Insight,
  type Subject,
  type Teacher,
} from '@/lib/cache/subjects';
import { cn } from '@/lib/utils';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { ResultPublishedBadge } from '@/components/subjects/ResultPublishedBadge';
import { SubjectBooks } from '@/components/subjects/SubjectBooks';
import { SubjectLink as Link } from '@/components/subjects/SubjectNavigation';
import { SubjectSelect } from '@/components/subjects/SubjectSelect';
import { SubjectSwitcher } from '@/components/subjects/SubjectSwitcher';

type Tab = 'subjects' | 'agenda' | 'completed';
type ViewMode = 'grid' | 'list';
type SortMode = 'name' | 'unread' | 'due';
type FilterMode = 'all' | 'pinned' | 'unread' | 'active';
type CompletedSort = 'newest' | 'oldest' | 'title';

/* 
   Constants / helpers
 */
const PINS_KEY = 'subjects:pins';
const PREFS_KEY = 'subjects:prefs';
const FALLBACK_COLOR = '#56b8c4';
const PAGE_SIZE = 40;

const SORT_LABELS: Record<SortMode, string> = {
  name: 'A–Z',
  unread: 'Unread',
  due: 'Next due',
};

const COMPLETED_SORT_LABELS: Record<CompletedSort, string> = {
  newest: 'Newest',
  oldest: 'Oldest',
  title: 'A–Z',
};

const TYPE_ICON: Record<string, React.ElementType> = {
  Test: FlaskConical,
  Checkpoint: CheckSquare,
  Assessment: ClipboardCheck,
  Planning: FileText,
  'Classroom Activity': ClipboardList,
};

const URGENT = 'oklch(0.70 0.19 25)';
const SOON = 'oklch(0.80 0.14 80)';
const CALM = 'var(--subject-data)';

function patchPrefs(next: Record<string, unknown>) {
  try {
    const cur = JSON.parse(localStorage.getItem(localAccountKey(PREFS_KEY)) ?? '{}') ?? {};
    localStorage.setItem(localAccountKey(PREFS_KEY), JSON.stringify({ ...cur, ...next }));
  } catch {
    /* storage unavailable */
  }
}

function personInitials(name?: string): string {
  if (!name) return '?';
  const w = name.trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] ?? '') + (w.length > 1 ? w[w.length - 1][0] : '')).toUpperCase() || '?';
}

function teacherName(t?: Teacher): string {
  return t ? `${t.firstName} ${t.lastName}`.trim() : '';
}

function dueInfo(dateStr: string): { label: string; color: string } {
  const days = daysUntil(dateStr);
  if (days === null) return { label: 'No date', color: CALM };
  if (days < 0) return { label: 'Overdue', color: URGENT };
  if (days === 0) return { label: 'Today', color: URGENT };
  if (days === 1) return { label: 'Tomorrow', color: SOON };
  if (days <= 2) return { label: `In ${days} days`, color: SOON };
  if (days < 7) return { label: `In ${days} days`, color: CALM };
  const label = new Date(dateStr).toLocaleDateString('en-SE', { day: 'numeric', month: 'short' });
  return { label, color: CALM };
}

function nextDueTime(i?: Insight): number {
  const first = i?.upcoming[0];
  if (!first) return Number.POSITIVE_INFINITY;
  const t = new Date(first.endDate).getTime();
  return isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

function parseResultDate(s: string): Date {
  // "2025-11-26 15:41" -> ISO-ish so Safari parses it too
  return new Date(s.replace(' ', 'T'));
}

function resultTime(s: string): number {
  const t = parseResultDate(s).getTime();
  return isNaN(t) ? 0 : t;
}

function formatResultDate(s: string): string {
  const d = parseResultDate(s);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-SE', { day: 'numeric', month: 'short', year: 'numeric' });
}

function monthLabel(s: string): string {
  const d = parseResultDate(s);
  if (isNaN(d.getTime())) return 'Unknown date';
  return d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

/* 
   Shared small components
 */
function UnreadBadge({ count }: { count?: number }) {
  if (!count || count <= 0) return null;
  return (
    <span
      className="inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums"
      style={{
        background: 'var(--secondary)',
        color: 'var(--foreground)',
        border: '1px solid var(--border)',
      }}
      title={`${count} unread`}
    >
      {count}
      <span className="sr-only"> unread</span>
    </span>
  );
}

function DueChip({ item }: { item: DueItem }) {
  const info = dueInfo(item.endDate);
  return (
    <span
      className="shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium tabular-nums"
      style={{
        color: info.color,
        background: `color-mix(in oklch, ${info.color} 14%, transparent)`,
        border: `1px solid color-mix(in oklch, ${info.color} 30%, transparent)`,
      }}
    >
      {info.label}
    </span>
  );
}

function SearchBox({
  inputRef,
  value,
  onChange,
  placeholder,
  label,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  label: string;
}) {
  const hint = useId();
  return (
    <div className="relative min-w-0 flex-1">
      <span className="sr-only" id={hint}>
        Enter opens the first match. Escape clears your search.
      </span>
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        aria-describedby={hint}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onChange('');
          if (e.key === 'Enter' && value.trim() && !e.nativeEvent.isComposing) {
            e.currentTarget
              .closest('[data-search-panel]')
              ?.querySelector<HTMLAnchorElement>('a[href]')
              ?.click();
          }
        }}
        className="bg-card placeholder:text-muted-foreground border-border-strong h-11 w-full rounded-lg border pr-11 pl-9 text-base @sm:text-sm"
      />
      {value ? (
        <button
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="text-muted-foreground hover:text-foreground absolute top-1/2 right-0 flex size-11 -translate-y-1/2 items-center justify-center rounded-md hover:bg-white/5"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      ) : null}
    </div>
  );
}

/** Small "Updating" hint shown while a background refresh runs on top of cached data. */
function UpdatingHint({ show }: { show: boolean }) {
  if (!show) return null;
  return (
    <span className="text-muted-foreground/70 ml-2 text-xs motion-safe:animate-pulse">
      · Updating
    </span>
  );
}

/* 
   Subjects: card + row
 */

function matches(text: string, query: string) {
  const fold = (v: string) => v.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  const hay = fold(text);
  return fold(query.trim())
    .split(/\s+/)
    .every((term) => hay.includes(term));
}
function subjectText(s: Subject) {
  return [s.subject, ...(s.teachers ?? []).map(teacherName)].join(' ');
}

function SubjectEntry({
  subject,
  insight,
  pinned,
  onToggle,
  compact,
}: {
  subject: Subject;
  insight?: Insight;
  pinned: boolean;
  onToggle: () => void;
  compact: boolean;
}) {
  const names = (subject.teachers ?? []).map(teacherName).filter(Boolean).join(', ');
  const tasks = insight?.upcoming ?? [];
  const color = subject.color || FALLBACK_COLOR;
  return (
    <li
      className={cn(
        'group flex min-w-0 flex-col',
        compact
          ? '@2xl:flex-row @2xl:items-center'
          : 'card-base hover:border-border-strong motion-safe:transition-colors'
      )}
    >
      <div className={cn('flex min-w-0 items-center gap-1 p-2', compact && '@2xl:flex-1')}>
        <Link
          href={`/subjects/${subject.id}`}
          className="hover:bg-overlay-hover flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2"
        >
          <span
            aria-hidden
            className="relative grid h-10 w-8 shrink-0 place-items-center rounded-l-sm rounded-r-md border border-white/10 shadow-sm"
            style={{ backgroundColor: `color-mix(in oklch, ${color} 68%, #151729)` }}
          >
            <span className="absolute inset-y-0 left-1 w-px bg-white/40" />
            <span className="ml-1 text-base font-semibold text-white">
              {subject.subject.trim().charAt(0).toUpperCase()}
            </span>
            <span className="absolute right-0 bottom-0.5 left-1 h-0.5 rounded-l bg-white/75" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block leading-tight font-semibold wrap-anywhere">
              {subject.subject}
            </span>
            {names && (
              <span className="text-muted-foreground mt-1 block truncate text-sm" title={names}>
                {names}
              </span>
            )}
          </span>
          <UnreadBadge count={subject.unreadEntities} />
        </Link>
        <button
          aria-pressed={pinned}
          aria-label={(pinned ? 'Unpin ' : 'Pin ') + subject.subject}
          title={pinned ? 'Unpin subject' : 'Pin subject'}
          className={cn(
            'hover:bg-overlay-hover grid size-11 shrink-0 place-items-center rounded-lg motion-safe:transition-colors',
            pinned ? 'text-amber-400' : 'text-muted-foreground hover:text-foreground'
          )}
          onClick={onToggle}
        >
          <Star className="size-4" fill={pinned ? 'currentColor' : 'none'} />
        </button>
      </div>
      <div
        className={
          compact ? 'min-w-0 px-3 pb-2 @2xl:w-[42%] @2xl:py-2' : 'border-border mx-3 border-t py-1'
        }
      >
        {!insight ? (
          <div className="skeleton my-3 h-4 w-2/3 motion-reduce:animate-none" />
        ) : !insight.ok ? (
          <p className="text-muted-foreground py-3 text-sm">Assignments unavailable</p>
        ) : !tasks.length ? (
          <p className="text-muted-foreground flex min-h-11 items-center gap-2 px-1 text-sm">
            <CheckCheck aria-hidden className="size-4" />
            Nothing due
          </p>
        ) : (
          tasks.slice(0, compact ? 1 : 2).map((item) => (
            <Link
              key={item.id}
              className="hover:bg-overlay-hover flex min-h-11 items-center gap-2 rounded-lg px-1 text-sm"
              href={`/subjects/${subject.id}/${item.id}?type=assignment`}
            >
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              <DueChip item={item} />
            </Link>
          ))
        )}
        {!compact && tasks.length > 2 && (
          <Link
            href={`/subjects/${subject.id}`}
            className="text-brand-strong inline-flex min-h-11 items-center px-1 text-sm font-medium"
          >
            View all {tasks.length} open assignments
          </Link>
        )}
      </div>
    </li>
  );
}

function Agenda({
  subjects,
  insights,
  active,
}: {
  subjects: Subject[];
  insights: Record<string, Insight>;
  active: boolean;
}) {
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState('all');
  const ref = useRef<HTMLInputElement>(null);
  if (!active) return null;
  const tasks = subjects
    .flatMap((subject) =>
      (insights[String(subject.id)]?.upcoming ?? []).map((item) => ({
        subject,
        item,
        days: daysUntil(item.endDate),
      }))
    )
    .filter(
      ({ subject, item, days }) =>
        matches(subjectText(subject) + ' ' + item.title + ' ' + item.type, query) &&
        (period === 'all' ||
          (days !== null && (period === 'late' ? days < 0 : days >= 0 && days < 7)))
    )
    .sort(
      (a, b) =>
        (a.days ?? Infinity) - (b.days ?? Infinity) ||
        (a.item.endTime ?? '').localeCompare(b.item.endTime ?? '')
    );
  const pending = subjects.some((s) => !insights[String(s.id)]);
  const failures = subjects.filter((s) => insights[String(s.id)]?.ok === false);
  return (
    <div data-search-panel>
      <div className="directory-tools">
        <SearchBox
          label="Search open assignments"
          placeholder="Search open work"
          value={query}
          onChange={setQuery}
          inputRef={ref}
        />
        <div className="min-w-0 @sm:w-44">
          <SubjectSelect
            label="Due date"
            value={period}
            onValueChange={setPeriod}
            options={[
              { value: 'all', label: 'All dates' },
              { value: 'week', label: 'Next 7 days' },
              { value: 'late', label: 'Overdue' },
            ]}
          />
        </div>
      </div>
      <p role="status" className="text-muted-foreground mb-3 text-sm">
        {tasks.length} open {tasks.length === 1 ? 'assignment' : 'assignments'}
        {pending ? ' · Checking subjects…' : ''}
      </p>
      {failures.length > 0 && (
        <p className="mb-3 text-sm wrap-anywhere">
          Unavailable for {failures.map((s) => s.subject).join(', ')}
        </p>
      )}
      {!tasks.length && !pending ? (
        <p className="card-base p-8 text-center text-sm">No matching open assignments.</p>
      ) : (
        <ul className="card-base divide-border divide-y">
          {tasks.map(({ subject, item, days }) => (
            <li key={subject.id + ':' + item.id}>
              <Link
                className="hover:bg-overlay-hover flex min-h-16 items-center gap-3 rounded-lg p-3 @sm:px-5"
                href={`/subjects/${subject.id}/${item.id}?type=assignment`}
              >
                <span
                  className="h-10 w-1 shrink-0 rounded-full"
                  style={{ backgroundColor: subject.color || FALLBACK_COLOR }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium wrap-anywhere">{item.title}</span>
                  <span className="text-muted-foreground mt-1 block text-sm wrap-anywhere">
                    {subject.subject} · {item.type}
                  </span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1 text-xs tabular-nums @xl:flex-row @xl:items-center @xl:gap-4">
                  <DueChip item={item} />
                  {days !== null && (
                    <span>
                      {new Date(item.endDate).toLocaleDateString('en-GB', {
                        day: 'numeric',
                        month: 'short',
                      })}{' '}
                      {item.endTime?.slice(0, 5)}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
function SubjectsView({ active, agenda }: { active: boolean; agenda: boolean }) {
  // Cached subject list shows instantly; the API response replaces it when it arrives.
  const {
    data: subjectsData,
    loading,
    refreshing,
    error: subjectsFailed,
    refresh: refreshSubjects,
  } = useCachedResource(SUBJECTS_KEY, fetchSubjects);
  const { data: directory } = useCachedResource('subjects:directory', fetchSubjectDirectory);
  const subjects = useMemo(() => {
    const details = new Map((directory ?? []).map((subject) => [String(subject.id), subject]));
    return (subjectsData ?? []).map((subject) => ({
      ...subject,
      ...details.get(String(subject.id)),
    }));
  }, [subjectsData, directory]);

  const [insights, setInsights] = useState<Record<string, Insight>>({});

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [sort, setSort] = useState<SortMode>('name');
  const [view, setView] = useState<ViewMode>('grid');
  const [pins, setPins] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);

  /* Restore prefs + pins */
  useIsoLayoutEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(localAccountKey(PREFS_KEY)) ?? 'null');
      if (p?.view === 'grid' || p?.view === 'list') setView(p.view);
      if (p?.sort === 'name' || p?.sort === 'unread' || p?.sort === 'due') setSort(p.sort);
      const stored = JSON.parse(localStorage.getItem(localAccountKey(PINS_KEY)) ?? '[]');
      if (Array.isArray(stored)) setPins(stored.map(String));
    } catch {
      /* defaults are fine */
    }
  }, []);

  const togglePin = useCallback((id: string) => {
    setPins((prev) => {
      const next = prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id];
      try {
        localStorage.setItem(localAccountKey(PINS_KEY), JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  /* Hydrate per-subject details from the cache before paint, so cards never flash skeletons */
  useIsoLayoutEffect(() => {
    if (!subjects.length) return;
    setInsights((prev) => {
      let next: Record<string, Insight> | null = null;
      for (const s of subjects) {
        const key = String(s.id);
        if (prev[key]) continue;
        const cached = readCachedInsight(s.id);
        if (cached) (next ??= { ...prev })[key] = cached;
      }
      return next ?? prev;
    });
  }, [subjects]);

  /* Refresh each subject's upcoming work from the API (3 at a time), updating the cache as we go */
  useEffect(() => {
    if (!subjects.length) return;
    let cancelled = false;
    const queue = [...subjects];

    const worker = async () => {
      while (!cancelled) {
        const s = queue.shift();
        if (!s) return;
        const key = String(s.id);
        try {
          const assignments = await fetchSubjectAssignments(s.id);
          if (cancelled) return;
          setInsights((prev) => ({ ...prev, [key]: buildInsight(assignments) }));
        } catch {
          if (cancelled) return;
          // Keep cached details on screen if the refresh fails.
          setInsights((prev) =>
            prev[key]
              ? prev
              : { ...prev, [key]: { ok: false, active: 0, overdue: 0, upcoming: [] } }
          );
        }
      }
    };

    for (let i = 0; i < 3; i++) void worker();
    return () => {
      cancelled = true;
    };
  }, [subjects]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = subjects.filter((s) => {
      if (!matches(subjectText(s), q)) return false;
      if (filter === 'pinned' && !pins.includes(String(s.id))) return false;
      if (filter === 'unread' && !(s.unreadEntities && s.unreadEntities > 0)) return false;
      if (filter === 'active' && !((insights[String(s.id)]?.active ?? 0) > 0)) return false;
      return true;
    });

    list.sort((a, b) => {
      const pa = pins.includes(String(a.id)) ? 0 : 1;
      const pb = pins.includes(String(b.id)) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      if (sort === 'unread') {
        const diff = (b.unreadEntities ?? 0) - (a.unreadEntities ?? 0);
        if (diff) return diff;
      }
      if (sort === 'due') {
        const da = nextDueTime(insights[String(a.id)]);
        const db = nextDueTime(insights[String(b.id)]);
        if (da !== db) return da < db ? -1 : 1;
      }
      return a.subject.localeCompare(b.subject, 'sv');
    });
    return list;
  }, [subjects, insights, query, filter, sort, pins]);

  const unreadSubjects = subjects.filter((s) => (s.unreadEntities ?? 0) > 0).length;
  const filtersActive = query.trim() !== '' || filter !== 'all';

  const pending = subjects.some((s) => !insights[String(s.id)]);
  const filters = [
    { id: 'all', label: 'All', count: subjects.length },
    {
      id: 'pinned',
      label: 'Pinned',
      count: subjects.filter((s) => pins.includes(String(s.id))).length,
    },
    { id: 'unread', label: 'Unread', count: unreadSubjects },
    {
      id: 'active',
      label: 'Open',
      count: pending ? null : subjects.filter((s) => insights[String(s.id)]?.active).length,
    },
  ] as const;
  return (
    <>
      {!loading && subjects.length > 0 && (
        <Agenda subjects={subjects} insights={insights} active={agenda} />
      )}
      <div data-search-panel hidden={!active && !(agenda && (loading || !subjects.length))}>
        {!loading && subjects.length > 0 && (
          <>
            <div className="directory-tools">
              <SearchBox
                inputRef={searchRef}
                value={query}
                onChange={setQuery}
                placeholder="Subject or teacher"
                label="Search subjects or teachers"
              />
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1 @sm:w-36">
                  <SubjectSelect
                    label="Sort subjects"
                    value={sort}
                    onValueChange={(value) => {
                      setSort(value as SortMode);
                      patchPrefs({ sort: value });
                    }}
                    options={(Object.keys(SORT_LABELS) as SortMode[]).map((value) => ({
                      value,
                      label: SORT_LABELS[value],
                    }))}
                  />
                </div>
                <div
                  role="group"
                  aria-label="Subject layout"
                  className="bg-card border-border flex shrink-0 rounded-xl border p-0.5"
                >
                  {(['grid', 'list'] as const).map((mode) => (
                    <button
                      key={mode}
                      onClick={() => {
                        setView(mode);
                        patchPrefs({ view: mode });
                      }}
                      aria-label={mode === 'grid' ? 'Grid view' : 'List view'}
                      aria-pressed={view === mode}
                      className="text-muted-foreground aria-pressed:text-foreground aria-pressed:bg-brand-soft grid size-11 place-items-center rounded-lg motion-safe:transition-colors"
                    >
                      {mode === 'grid' ? (
                        <LayoutGrid className="size-4" />
                      ) : (
                        <List className="size-4" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Filter subjects"
                className="border-border flex w-full flex-wrap gap-1 border-b @xl:w-auto"
              >
                {filters.map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setFilter(f.id)}
                    aria-pressed={filter === f.id}
                    className="text-muted-foreground hover:text-foreground aria-pressed:text-foreground aria-pressed:border-brand-strong flex min-h-11 flex-1 items-center justify-center gap-1.5 border-b-2 border-transparent px-1 text-sm font-medium motion-safe:transition-colors @xs:px-3"
                  >
                    {f.label}
                    {f.count !== null && (
                      <span className="text-muted-foreground hidden text-xs tabular-nums @xs:inline">
                        {f.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <p role="status" className="text-muted-foreground text-sm tabular-nums">
                {filtersActive ? visible.length + ' of ' : ''}
                {subjects.length} subjects
                <UpdatingHint show={refreshing || (pending && filter === 'active')} />
              </p>
            </div>
          </>
        )}

        {loading ? (
          <div className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3 @[85rem]:grid-cols-4">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="bg-card border-border h-36 rounded-[12px] border motion-safe:animate-pulse"
              />
            ))}
          </div>
        ) : subjectsFailed && subjects.length === 0 ? (
          <div role="alert" className="text-muted-foreground py-16 text-center">
            <p className="text-sm">Could not load your subjects.</p>
            <button className="subject-action mt-4" onClick={() => refreshSubjects()}>
              Try again
            </button>
          </div>
        ) : subjects.length === 0 ? (
          <div className="text-muted-foreground py-20 text-center">
            <BookOpen className="mx-auto mb-3 h-8 w-8 opacity-50" />
            <p className="text-sm">No subjects found.</p>
          </div>
        ) : filter === 'active' && pending && !visible.length ? (
          <p className="text-muted-foreground py-10 text-center text-sm">
            Checking open assignments…
          </p>
        ) : visible.length === 0 ? (
          <div className="text-muted-foreground py-20 text-center">
            <Search className="mx-auto mb-3 h-8 w-8 opacity-50" />
            <p className="text-sm">No subjects match your filters.</p>
            <button
              onClick={() => {
                setQuery('');
                setFilter('all');
                searchRef.current?.focus();
              }}
              className="text-brand-strong mt-3 min-h-11 text-sm underline-offset-2 hover:underline"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <ul
            key={view}
            className={cn(
              'motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200',
              view === 'grid'
                ? 'grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3 @[85rem]:grid-cols-4'
                : 'card-base divide-border divide-y'
            )}
          >
            {visible.map((s) => (
              <SubjectEntry
                key={s.id}
                subject={s}
                insight={insights[String(s.id)]}
                compact={view === 'list'}
                pinned={pins.includes(String(s.id))}
                onToggle={() => togglePin(String(s.id))}
              />
            ))}
          </ul>
        )}
      </div>
    </>
  );
}

function CompletedRowItem({ row }: { row: CompletedRow }) {
  const first = row.subjects[0];
  const color = first?.color || FALLBACK_COLOR;
  const Icon = TYPE_ICON[row.assignmentType] ?? ClipboardList;
  const extra = row.subjects.length - 1;

  return (
    <Link
      href={`/subjects/${row.activityId}/${row.assignmentId}?type=assignment`}
      className="group bg-card border-border relative flex items-center gap-3 overflow-hidden rounded-[12px] border py-3 pr-3 pl-4 transition-colors hover:border-white/15 hover:bg-white/3"
    >
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ color: 'var(--muted-foreground)' }}
      >
        <Icon className="h-4 w-4" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <p className="text-base leading-snug font-semibold wrap-anywhere">{row.title.trim()}</p>
          {!row.read && (
            <span
              className="bg-primary h-1.5 w-1.5 shrink-0 rounded-full"
              aria-label="Unread"
              role="img"
            />
          )}
        </div>
        <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-2 text-xs">
          <ResultPublishedBadge />
          <span className="tabular-nums @3xl:hidden">{formatResultDate(row.publishDate)}</span>
          {first && (
            <span
              className="max-w-full rounded-md px-1.5 py-0.5 font-medium wrap-anywhere"
              style={{
                background: `color-mix(in oklch, ${color} 15%, transparent)`,
                color: 'var(--foreground)',
              }}
            >
              {first.name}
              {extra > 0 && ` +${extra}`}
            </span>
          )}
          <span>{row.assignmentType}</span>
          {row.teacher && (
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-white/8 text-[8px] font-semibold">
                {personInitials(row.teacher)}
              </span>
              <span className="truncate">{row.teacher}</span>
            </span>
          )}
        </div>
      </div>

      <span className="text-muted-foreground hidden shrink-0 text-xs tabular-nums @3xl:block">
        {formatResultDate(row.publishDate)}
      </span>
      <ChevronRight className="text-muted-foreground group-hover:text-primary h-4 w-4 shrink-0 transition-colors" />
    </Link>
  );
}

/* 
   Completed view
 */
function CompletedView({ active }: { active: boolean }) {
  const {
    data,
    loading,
    refreshing,
    error: fetchFailed,
  } = useCachedResource(COMPLETED_KEY, fetchCompleted);
  const rows = useMemo(() => data ?? [], [data]);
  // Only show the error state when there's no cached data to fall back on.
  const error = fetchFailed && data === null;

  const [query, setQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [sort, setSort] = useState<CompletedSort>('newest');
  const filterKey = JSON.stringify([query, subjectFilter, typeFilter, unreadOnly, sort]);
  const [pagination, setPagination] = useState({ key: filterKey, limit: PAGE_SIZE });
  const limit = pagination.key === filterKey ? pagination.limit : PAGE_SIZE;
  const searchRef = useRef<HTMLInputElement>(null);

  const subjectOptions = useMemo(() => {
    const map = new Map<string, { name: string; color: string; count: number }>();
    for (const r of rows) {
      for (const s of r.subjects) {
        const cur = map.get(s.name);
        if (cur) cur.count++;
        else map.set(s.name, { name: s.name, color: s.color || FALLBACK_COLOR, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  }, [rows]);

  const typeOptions = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows) map.set(r.assignmentType, (map.get(r.assignmentType) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = rows.filter((r) => {
      if (q) {
        const hay =
          `${r.title} ${r.teacher ?? ''} ${r.subjects.map((s) => s.name).join(' ')}`.toLowerCase();
        if (!matches(hay, q)) return false;
      }
      if (subjectFilter && !r.subjects.some((s) => s.name === subjectFilter)) return false;
      if (typeFilter && r.assignmentType !== typeFilter) return false;
      if (unreadOnly && r.read) return false;
      return true;
    });

    list.sort((a, b) => {
      if (sort === 'title') return a.title.localeCompare(b.title, 'sv');
      const diff = resultTime(b.publishDate) - resultTime(a.publishDate);
      return sort === 'newest' ? diff : -diff;
    });
    return list;
  }, [rows, query, subjectFilter, typeFilter, unreadOnly, sort]);

  const shown = filtered.slice(0, limit);

  const groups = useMemo(() => {
    if (sort === 'title') return [{ label: '', items: shown }];
    const out: { label: string; items: CompletedRow[] }[] = [];
    for (const r of shown) {
      const label = monthLabel(r.publishDate);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(r);
      else out.push({ label, items: [r] });
    }
    return out;
  }, [shown, sort]);

  const unreadCount = rows.filter((r) => !r.read).length;
  const filtersActive =
    query.trim() !== '' || subjectFilter !== null || typeFilter !== null || unreadOnly;

  const clearAll = () => {
    setQuery('');
    setSubjectFilter(null);
    setTypeFilter(null);
    setUnreadOnly(false);
  };

  return (
    <div data-search-panel hidden={!active}>
      <p role="status" className="text-muted-foreground mb-3 text-sm">
        {loading
          ? 'Loading…'
          : filtersActive
            ? `${filtered.length} of ${rows.length} assignments`
            : `${rows.length} assignments${unreadCount > 0 ? ` · ${unreadCount} unread` : ''}`}
        <UpdatingHint show={refreshing && !loading} />
      </p>

      {loading ? (
        <div className="space-y-2">
          <div className="bg-card border-border h-10 rounded-[12px] border motion-safe:animate-pulse" />
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="bg-card border-border h-16 rounded-[12px] border motion-safe:animate-pulse"
            />
          ))}
        </div>
      ) : error ? (
        <div className="text-muted-foreground py-20 text-center">
          <X className="mx-auto mb-3 h-8 w-8 opacity-50" />
          <p className="text-sm">Failed to load completed assignments.</p>
        </div>
      ) : rows.length === 0 ? (
        <div className="text-muted-foreground py-20 text-center">
          <CheckCheck className="mx-auto mb-3 h-8 w-8 opacity-50" />
          <p className="text-sm">Nothing completed yet.</p>
        </div>
      ) : (
        <>
          <div className="mb-4 space-y-2">
            <SearchBox
              inputRef={searchRef}
              value={query}
              onChange={setQuery}
              placeholder="Title, subject or teacher"
              label="Search completed assignments"
            />
            <div className="grid grid-cols-2 gap-2 @3xl:grid-cols-[1fr_1fr_9rem_auto]">
              <SubjectSelect
                label="Subject"
                value={subjectFilter ?? ''}
                onValueChange={(v) => setSubjectFilter(v || null)}
                options={[
                  { value: '', label: 'All subjects' },
                  ...subjectOptions.map((s) => ({
                    value: s.name,
                    label: s.name + ' (' + s.count + ')',
                  })),
                ]}
              />
              <SubjectSelect
                label="Type"
                value={typeFilter ?? ''}
                onValueChange={(v) => setTypeFilter(v || null)}
                options={[
                  { value: '', label: 'All types' },
                  ...typeOptions.map(([value, n]) => ({ value, label: value + ' (' + n + ')' })),
                ]}
              />
              <SubjectSelect
                label="Sort completed assignments"
                value={sort}
                onValueChange={(v) => setSort(v as CompletedSort)}
                options={Object.entries(COMPLETED_SORT_LABELS).map(([value, label]) => ({
                  value,
                  label,
                }))}
              />
              <button
                className="subject-action"
                aria-pressed={unreadOnly}
                onClick={() => setUnreadOnly((v) => !v)}
              >
                Unread ({unreadCount})
              </button>
            </div>
            {filtersActive && (
              <button className="text-brand-strong min-h-11 text-sm font-medium" onClick={clearAll}>
                Clear filters
              </button>
            )}
          </div>
          {filtered.length === 0 ? (
            <div className="text-muted-foreground py-20 text-center">
              <Search className="mx-auto mb-3 h-8 w-8 opacity-50" />
              <p className="text-sm">No assignments match your filters.</p>
              <button
                onClick={clearAll}
                className="text-brand-strong mt-3 text-xs underline-offset-2 hover:underline"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="space-y-5">
              {groups.map((g) => (
                <section key={g.label || 'all'}>
                  {g.label && (
                    <h2 className="text-muted-foreground mb-2 flex items-center gap-2 px-1 text-xs">
                      {g.label}
                      <span className="tabular-nums opacity-60">{g.items.length}</span>
                    </h2>
                  )}
                  <div className="grid gap-2 @5xl:grid-cols-2">
                    {g.items.map((r) => (
                      <CompletedRowItem key={`${r.activityId}-${r.assignmentId}`} row={r} />
                    ))}
                  </div>
                </section>
              ))}

              {filtered.length > shown.length && (
                <div className="flex justify-center pt-2">
                  <button
                    onClick={() => setPagination({ key: filterKey, limit: limit + PAGE_SIZE })}
                    className="bg-card text-muted-foreground hover:text-foreground min-h-11 rounded-lg border border-white/10 px-5 text-xs font-medium transition-colors hover:border-white/20"
                  >
                    Show more ({filtered.length - shown.length} left)
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* 
   Page
 */
export default function SubjectsPage() {
  const [tab, setTab] = useState<Tab>('subjects');
  const [completedVisited, setCompletedVisited] = useState(false);

  useIsoLayoutEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(localAccountKey(PREFS_KEY)) ?? 'null');
      if (p?.tab === 'agenda') setTab('agenda');
      if (p?.tab === 'completed') {
        setTab('completed');
        setCompletedVisited(true);
      }
    } catch {
      /* default tab */
    }
  }, []);

  const switchTab = (t: Tab) => {
    setTab(t);
    if (t === 'completed') setCompletedVisited(true);
    patchPrefs({ tab: t });
  };

  return (
    <Tabs.Root
      value={tab}
      onValueChange={(value) => switchTab(value as Tab)}
      className="@container mx-auto max-w-[96rem] space-y-4 p-4 md:p-6"
    >
      <header className="card-base relative isolate overflow-hidden p-3 @sm:p-5">
        <SubjectBooks />
        <div className="relative flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight @sm:text-2xl">
            <BookOpen className="text-brand-strong hidden size-6 @xs:block" />
            Subjects
          </h1>
          <SubjectSwitcher />
        </div>
        <SegmentedTabs
          label="Subject views"
          className="mt-3"
          value={tab}
          options={[
            { value: 'subjects', label: 'Courses', icon: BookOpen },
            { value: 'agenda', label: 'Agenda', icon: ClipboardList },
            { value: 'completed', label: 'Completed', icon: CheckCheck },
          ]}
        />
      </header>
      <Tabs.Content
        value={tab}
        className="focus-visible:outline-brand-strong rounded-lg focus-visible:outline-2"
      >
        <SubjectsView active={tab === 'subjects'} agenda={tab === 'agenda'} />
        {completedVisited && <CompletedView active={tab === 'completed'} />}
      </Tabs.Content>
    </Tabs.Root>
  );
}
