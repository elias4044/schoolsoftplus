'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import {
  AlarmClock,
  AlertCircle,
  Archive,
  Bookmark,
  BookOpen,
  Calculator,
  ChartNoAxesColumn,
  CircleHelp,
  ClipboardList,
  Clock3,
  CloudCheck,
  CloudOff,
  Code2,
  Database,
  Ellipsis,
  FolderOpen,
  GraduationCap,
  History,
  Layers,
  LayoutGrid,
  LayoutTemplate,
  Link2,
  List,
  ListChecks,
  LoaderCircle,
  Network as MapIcon,
  Maximize2,
  Milestone,
  Minimize2,
  Network,
  NotebookPen,
  PanelTop,
  Paperclip,
  PenTool,
  Plus,
  Redo2,
  Search,
  Settings2,
  Sigma,
  StickyNote,
  TextQuote,
  Undo2,
  Users,
  Zap,
} from 'lucide-react';

import { localAccountKey } from '@/lib/browser-accounts';
import { useRegisterCommandActions } from '@/lib/command-actions';
import { type Lesson } from '@/lib/schedule-utils';
import { download, makeCard, mergeVisible, shareable, starter, titles } from '@/lib/spaces/boards';
import { clock } from '@/lib/spaces/lessons';
import { mergeBoards } from '@/lib/spaces/merge';
import {
  canEdit,
  kinds,
  uid,
  type Activity,
  type Board,
  type Card,
  type Kind,
  type Settings,
  type WidgetProps,
} from '@/lib/spaces/model';
import { local, readLocal, useSpace } from '@/lib/spaces/sync';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Choice, Modal } from '@/app/(dashboard)/flashcards/controls';

import Canvas from './Canvas';
import { Selection } from './Controls';
import Guide from './Guide';
import Insights from './Insights';
import Library from './Library';
import Panels from './Panels';
import ProjectUpdates from './ProjectUpdates';
import Share from './Share';
import Study from './Study';

function CardLoading() {
  return (
    <div role="status" className="space-y-3 p-3 motion-safe:animate-pulse">
      <span className="sr-only">Loading card</span>
      {['w-2/3', 'w-full', 'w-4/5'].map((width) => (
        <div key={width} className={'bg-muted h-3 rounded ' + width} />
      ))}
    </div>
  );
}
const Tools = dynamic(() => import('./Tools'), { loading: CardLoading });
const Material = dynamic(() => import('./Material'), { loading: CardLoading });
const FileCard = dynamic(() => import('./FileCard'), { loading: CardLoading });
const Whiteboard = dynamic(() => import('./Whiteboard'), { loading: CardLoading });
type Props = {
  id: string;
  title: string;
  lesson?: Lesson;
  now: Date;
  lock: () => void;
  select: (id: string, name?: string) => void;
};
type Source = ReturnType<typeof useSpace>;
export default function Workspace(props: Props) {
  const source = useSpace(props.id);
  const { ready, board, status, store, role } = source;
  const shared = props.id.startsWith('group-');
  useEffect(() => {
    if (ready && !board && canEdit(role)) {
      const b = starter(shared, shared ? undefined : readLocal('v1:board:' + props.id, undefined));
      if (!shared) {
        b.settings = { ...readLocal('defaults', {}), ...b.settings };
        const timer = readLocal<{ minutes: number; seconds: number; end: number } | null>(
          'v1:timer:' + props.id,
          null
        );
        if (timer)
          b.cards = b.cards.map((c) =>
            c.kind === 'timer'
              ? { ...c, data: { end: timer.end, work: timer.minutes, left: timer.seconds } }
              : c
          );
      }
      store.change(() => b, false);
    }
  }, [ready, board, role, shared, store, props.id]);
  if (!ready || !board)
    return (
      <div className="m-auto grid justify-items-center gap-3 p-6">
        <Layers className="text-brand-strong" />
        {ready && !canEdit(role) ? 'This board is empty.' : status}
        {status !== 'Loading' && <Button onClick={store.retry}>Refresh</Button>}
      </div>
    );
  return <Desk {...props} source={source} board={board} shared={shared} />;
}
const actions = [
  'sticky',
  'note',
  'tasks',
  'deck',
  'resource',
  'study',
  'calculator',
  'whiteboard',
  'resume',
  'assignment',
];
const actionIcons: Record<string, typeof Plus> = {
  sticky: StickyNote,
  note: NotebookPen,
  deck: Layers,
  tasks: ListChecks,
  history: History,
  timer: Clock3,
  results: ChartNoAxesColumn,
  assignment: ClipboardList,
  file: Paperclip,
  whiteboard: PenTool,
  calculator: Calculator,
  resource: Bookmark,
  code: Code2,
  timeline: Milestone,
  map: MapIcon,
  quiz: CircleHelp,
  formula: Sigma,
  countdown: AlarmClock,
  summary: TextQuote,
  actions: Zap,
  study: GraduationCap,
  resume: History,
  flashcard: Layers,
};
function ActionIcon({ name }: { name: string }) {
  const Glyph = actionIcons[name] ?? Plus;
  return <Glyph aria-hidden className="text-brand-strong size-4 shrink-0" />;
}
const labels: Record<string, string> = {
  ...titles,
  study: 'Study mode',
  resume: 'Continue working',
  flashcard: 'New flashcard',
};
function Desk({
  source,
  board,
  id,
  title,
  shared,
  lesson,
  now,
  lock,
  select,
}: Props & { source: Source; board: Board; shared: boolean }) {
  const { store, status, role, remote, live } = source;
  const syncLabel = shared && status === 'Saved' ? (live ? 'Live' : 'Saved (polling)') : status;
  const { change } = store;
  const readonly = !canEdit(role);
  const params = useSearchParams();
  const [topic, choose] = useState(() => readLocal('topic:' + id, ''));
  const [panel, set] = useState('');
  const [view, tab] = useState('Board');
  const [focus, show] = useState('');
  const [jump, go] = useState<{ id: string; at: number }>();
  const [search, query] = useState('');
  const [wide, full] = useState(false);
  const [error, warn] = useState('');
  const [compact, narrow] = useState(false);
  const [hint, hints] = useState(() => !shared && !readLocal('tour', false));
  const [dismiss, hide] = useState('');
  const [previews, preview] = useState<Record<string, unknown>>({});
  const root = useRef<HTMLDivElement>(null);
  const current = board.topics.find((t) => t.id === topic && !t.archived);
  const active = current?.id ?? '';
  const settings = useMemo<Settings>(
    () => ({
      ...board.settings,
      ...current?.settings,
      ...(source.days === 0 ? { tracking: false } : {}),
      ...(current?.color ? { accent: current.color } : {}),
    }),
    [board.settings, current, source.days]
  );
  const widgetBoard = useMemo(() => ({ ...board, settings }), [board, settings]);
  const mode = settings.mode ?? (compact ? 'compact' : 'grid');
  const allowed = shared ? shareable : [...kinds];
  const available = useMemo(() => {
    const archived = new Set(board.topics.filter((t) => t.archived).map((t) => t.id));
    return board.cards.filter((c) => !c.archived && !archived.has(c.topic ?? ''));
  }, [board.cards, board.topics]);
  const cards = useMemo(
    () =>
      available.filter(
        (c) =>
          (!active || c.topic === active) &&
          !(
            settings.hidePast &&
            c.kind === 'assignment' &&
            c.data?.entityType === 'ASSIGNMENT' &&
            c.data.status &&
            !['ONGOING', 'UPCOMING'].includes(String(c.data.status))
          )
      ),
    [available, active, settings.hidePast]
  );
  const edges = useMemo(() => {
    const ids = new Set(cards.map((c) => c.id));
    return board.edges.filter((e) => ids.has(e.from) && ids.has(e.to));
  }, [cards, board.edges]);
  const focused = board.cards.find((c) => c.id === focus && !c.archived);
  const session = lesson ? lesson.date + ':' + lesson.eventId : '';
  const timing = lesson ? clock(lesson, now) : undefined;
  const shortcuts = Array.isArray(settings.shortcuts)
    ? settings.shortcuts.filter((k) => typeof k === 'string' && Object.hasOwn(labels, k))
    : actions;
  function configure(patch: Settings) {
    change((b) =>
      current
        ? {
            ...b,
            topics: b.topics.map((t) =>
              t.id === active ? { ...t, settings: { ...t.settings, ...patch } } : t
            ),
          }
        : { ...b, settings: { ...b.settings, ...patch } }
    );
  }
  function switchTopic(t: string) {
    lock();
    choose(t);
    local('topic:' + id, t);
    tab('Board');
    set('');
    show('');
  }
  function record(e: Activity) {
    if (shared || settings.tracking === false) return;
    change(
      (b) => ({
        ...b,
        activity: [{ lesson: session, topic: active, ...e }, ...b.activity].slice(0, 200),
      }),
      false
    );
  }
  function log(label: string, card?: string) {
    const previous = store.state.board?.activity[0];
    if (previous?.label === label && previous.card === card && now.getTime() - previous.at < 60000)
      return;
    record({ id: uid(), at: now.getTime(), label, card });
  }
  function navigate(c: Card, expand = true) {
    switchTopic(c.topic || '');
    go((previous) => ({ id: c.id, at: (previous?.at ?? 0) + 1 }));
    if (expand || !cards.some((card) => card.id === c.id)) show(c.id);
    log('Opened ' + c.title, c.id);
  }
  function open(key: string) {
    const c = available.find((c) => c.id === key || c.kind + ':' + c.ref === key);
    if (c) navigate(c);
    else warn('This material is unavailable or archived.');
  }
  function add(kind: Kind, patch: Partial<Card> = {}, link?: string, before?: string | null) {
    if (readonly || !allowed.includes(kind)) return;
    lock();
    const c = makeCard(kind, { topic: active || undefined, ...patch });
    if (shared) delete c.ref;
    change((b) => {
      const next = [...b.cards];
      const index = before === undefined ? 0 : next.findIndex((item) => item.id === before);
      next.splice(index < 0 ? next.length : index, 0, c);
      return {
        ...b,
        cards: next,
        edges: link
          ? [...b.edges, { id: uid(), from: link, to: c.id, label: 'Study material' }]
          : b.edges,
      };
    });
    log('Created ' + c.title, c.id);
    set('');
    tab('Board');
    show('');
    // Canvas inserts already have a position. Keep the current pan and zoom.
    if (before !== undefined || patch.layout?.[mode]) return;
    go((previous) => ({ id: c.id, at: (previous?.at ?? 0) + 1 }));
    if (['note', 'deck', 'file', 'whiteboard', 'summary'].includes(kind)) show(c.id);
  }
  function update(key: string, patch: Partial<Card>) {
    lock();
    const card = board.cards.find((c) => c.id === key);
    if (card && ('text' in patch || 'ref' in patch || card.kind === 'whiteboard'))
      log('Edited ' + card.title, key);
    change((b) => ({ ...b, cards: b.cards.map((c) => (c.id === key ? { ...c, ...patch } : c)) }));
  }
  function openPanel(name: string) {
    lock();
    set(name);
  }
  function resume() {
    const previous = board.activity.find((e) => e.card && available.some((c) => c.id === e.card));
    if (previous?.card) open(previous.card);
    else openPanel('History');
  }
  function run(k: string, link?: string) {
    lock();
    if (k === 'study') {
      show('');
      set('');
      tab('Study');
    } else if (k === 'resume') resume();
    else if (k === 'flashcard')
      window.dispatchEvent(
        new CustomEvent('spaces-capture', { detail: { kind: 'deck', subject: id, topic: active } })
      );
    else if (k === 'assignment' && !link && cards.some((c) => c.kind === 'assignment'))
      navigate(cards.find((c) => c.kind === 'assignment')!);
    else if (allowed.includes(k as Kind)) add(k as Kind, {}, link);
  }
  const requested = params.get('card');
  const missing =
    !!requested && !available.some((c) => c.id === requested || c.kind + ':' + c.ref === requested);
  useEffect(() => {
    if (shared || !missing || params.get('subject') !== id) return;
    const timeout = setTimeout(() => warn('The linked material is unavailable or archived.'), 4000);
    return () => clearTimeout(timeout);
  }, [shared, missing, params, id]);
  const initiated = useRef(false);
  useEffect(() => {
    if (initiated.current || shared || (params.get('subject') && params.get('subject') !== id))
      return;
    const key = params.get('card');
    const item = key && available.find((c) => c.id === key || c.kind + ':' + c.ref === key);
    if (key && !item) return;
    initiated.current = true;
    const action = params.get('action');
    queueMicrotask(() => {
      if (action) run(action, item ? item.id : undefined);
      else if (item) navigate(item);
      else if (params.has('resume')) resume();
    });
  });
  useEffect(() => {
    const box = root.current;
    if (!box) return;
    const observer = new ResizeObserver(() => narrow(box.clientWidth < 650));
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    function esc(e: KeyboardEvent) {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !panel &&
        !focus &&
        !document.querySelector('[role=dialog],[role=menu],[role=listbox],.sc-panel')
      )
        full(false);
    }
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [panel, focus]);
  const creating = useRef('');
  useEffect(() => {
    if (
      shared ||
      !session ||
      !timing?.live ||
      !settings.autoNote ||
      status !== 'Saved' ||
      creating.current === session ||
      board.cards.some(
        (c) => c.kind === 'note' && !c.archived && c.ref && c.data?.lesson === session
      )
    )
      return;
    creating.current = session;
    void store
      .createNote(title + ' - ' + lesson?.date, '', active || undefined, session)
      .catch(() => warn('Lesson notebook could not be created. Check sync and reopen this Space.'))
      .finally(() => {
        creating.current = '';
      });
  }, [
    active,
    settings.autoNote,
    board.cards,
    session,
    timing?.live,
    shared,
    store,
    title,
    lesson?.date,
    status,
  ]);
  const commands = [
    ...(!readonly ? allowed.map((k) => ({ label: 'Add ' + titles[k], fn: () => add(k) })) : []),
    ...['Search', 'Customize', 'History', 'Topics'].map((label) => ({
      label,
      fn: () => openPanel(label),
    })),
    ...board.topics
      .filter((t) => !t.archived)
      .map((t) => ({ label: 'Topic · ' + t.name, fn: () => switchTopic(t.id) })),
    ...cards.map((c) => ({ label: 'Find · ' + c.title, fn: () => navigate(c, false) })),
    ...(['grid', 'compact', 'free'] as const).map((m) => ({
      label: 'Layout · ' + m,
      fn: () => configure({ mode: m }),
    })),
    { label: 'Toggle fullscreen', fn: () => full(!wide) },
    ...(!shared
      ? [
          { label: 'Study', fn: () => run('study') },
          { label: 'Continue working', fn: resume },
        ]
      : []),
  ];
  useRegisterCommandActions(
    'spaces',
    commands.map(({ label, fn }, i) => ({
      label,
      icon: Layers,
      group: 'Spaces',
      run: fn,
      id: 'space-' + i,
    }))
  );
  function shortcutsRow() {
    return (
      <div className="flex flex-wrap gap-2">
        {shortcuts.map((k) => (
          <Button variant="secondary" size="sm" key={k} onClick={() => run(k)}>
            <ActionIcon name={k} />
            {labels[k]}
          </Button>
        ))}
      </div>
    );
  }
  function history() {
    return (
      <div className="grid gap-1">
        {!board.activity.length && <p>No recent activity.</p>}
        {board.activity.map((e) => (
          <button
            key={e.id}
            disabled={!e.card}
            onClick={() => e.card && open(e.card)}
            className="hover:bg-muted rounded-xl p-2 text-left text-sm"
          >
            <small className="text-muted-foreground block">{new Date(e.at).toLocaleString()}</small>
            {e.label}
          </button>
        ))}
      </div>
    );
  }
  function render(c: Card, expanded = false): ReactNode {
    if (shared && !shareable.includes(c.kind)) return null;
    const props: WidgetProps = {
      card: previews[c.id] ? { ...c, data: { ...c.data, preview: previews[c.id] } } : c,
      expanded,
      readOnly: readonly,
      subjectId: id,
      shared,
      board: widgetBoard,
      update: (p) => update(c.id, p),
      log: (label) => log(label, c.id),
      open,
      add: (k, p) => add(k, p, c.id),
    };
    if (c.kind === 'history') return history();
    if (c.kind === 'actions') return shortcutsRow();
    if (c.kind === 'summary')
      return (
        <textarea
          className="h-full min-h-32 w-full resize-none p-2"
          placeholder="What did you work on?"
          aria-label="Lesson summary"
          value={c.text ?? ''}
          readOnly={readonly}
          onChange={(e) => update(c.id, { text: e.target.value })}
        />
      );
    if (c.kind === 'whiteboard') return <Whiteboard {...props} />;
    if (c.kind === 'file') return <FileCard {...props} />;
    if (['note', 'deck', 'assignment', 'results'].includes(c.kind)) return <Material {...props} />;
    return <Tools {...props} />;
  }
  const studies = {
    board: widgetBoard,
    subjectId: id,
    topic: active,
    open,
    log: record,
    study: () => run('study'),
  };
  const classes = [
    'space-desk',
    wide ? 'space-wide' : '',
    settings.motion === false ? 'space-static' : '',
    settings.glass ? 'space-glass' : '',
  ].join(' ');
  const last = board.activity.find((e) => e.card && cards.some((c) => c.id === e.card));
  const keyName = shared ? 'Project' : 'Share';
  const tools = [
    ['Search', Search],
    ['Topics', FolderOpen],
    ['Customize', Settings2],
    [keyName, Users],
  ] as const;

  return (
    <div
      ref={root}
      className={classes}
      data-paper={settings.paper}
      style={
        {
          '--space-accent': settings.accent || 'var(--brand)',
          '--space-step': (settings.spacing ?? 20) + 'px',
          '--space-alpha': String(settings.opacity ?? 96) + '%',
          fontFamily:
            settings.font === 'serif'
              ? 'Georgia,serif'
              : settings.font === 'mono'
                ? 'monospace'
                : undefined,
        } as CSSProperties
      }
      onPasteCapture={async (e) => {
        if (!e.currentTarget.contains(e.target as Node)) return;
        const file = e.clipboardData.files[0];
        if (
          !file ||
          readonly ||
          shared ||
          (e.target as HTMLElement).closest('textarea,input,[contenteditable=true]')
        )
          return;
        e.preventDefault();
        e.stopPropagation();
        try {
          add('file', await (await import('./FileCard')).upload(file));
        } catch {
          warn('Image upload failed. Try a smaller image.');
        }
      }}
    >
      <div className="space-tools">
        <Selection
          label="Workspace view"
          className="sp-segment"
          animate={settings.motion !== false}
          value={view}
          onChange={(v) => {
            lock();
            tab(v);
          }}
          options={[
            { value: 'Board', label: 'Board', icon: PanelTop },
            ...(shared
              ? []
              : [
                  { value: 'Study', label: 'Study', icon: GraduationCap },
                  { value: 'Insights', label: 'Insights', icon: ChartNoAxesColumn },
                ]),
          ]}
        />
        <div className="max-w-56 min-w-0 flex-1 basis-32">
          <Choice
            label="Topic"
            value={active || 'all'}
            change={(v) => switchTopic(v === 'all' ? '' : v)}
            options={{
              all: compact ? 'All' : 'All materials',
              ...Object.fromEntries(
                board.topics
                  .filter((t) => !t.archived)
                  .map((t) => [t.id, [t.icon, t.name].filter(Boolean).join(' ')])
              ),
            }}
          />
        </div>
        {!readonly && (
          <Button onClick={() => openPanel('Add')}>
            <Plus />
            Add
          </Button>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {tools.map(([label, Icon]) => (
            <button
              className="sp-icon"
              key={label}
              title={label}
              aria-label={label}
              onClick={() => openPanel(label)}
            >
              <Icon size={18} />
            </button>
          ))}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button type="button" className="sp-icon" title="More" aria-label="More">
                <Ellipsis size={18} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-52">
              <DropdownMenuItem onSelect={() => openPanel('Guide')}>
                <BookOpen />
                Guide
              </DropdownMenuItem>
              {!shared && (
                <DropdownMenuItem onSelect={() => openPanel('History')}>
                  <History />
                  History
                </DropdownMenuItem>
              )}
              {!shared && !readonly && (
                <DropdownMenuItem onSelect={() => openPanel('Templates')}>
                  <LayoutTemplate />
                  Templates
                </DropdownMenuItem>
              )}
              {!readonly && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => openPanel('Archive')}>
                    <Archive />
                    Archive
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => openPanel('Data')}>
                    <Database />
                    Data
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            className="sp-icon"
            aria-label="Toggle fullscreen"
            title="Fullscreen"
            onClick={() => full(!wide)}
          >
            {wide ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
        </div>
      </div>
      {shared && <ProjectUpdates store={store} />}
      {!shared && board.settings.autoLink !== false && (
        <Library id={id} change={change} preview={preview} />
      )}
      {remote && (
        <div role="alert" className="sp-alert">
          Another device changed this board.{' '}
          <Button variant="secondary" onClick={() => download('unsaved', board)}>
            Export mine
          </Button>
          <Button onClick={() => store.resolve(false, remote.version)}>Use server copy</Button>
          {!readonly && (
            <Button variant="destructive" onClick={() => store.resolve(true, remote.version)}>
              Keep my conflicting edits
            </Button>
          )}
        </div>
      )}
      {error && (
        <button className="sp-alert" onClick={() => warn('')}>
          {error} ×
        </button>
      )}
      {hint && view === 'Board' && (
        <aside className="sp-alert">
          <BookOpen size={18} />{' '}
          <span className="hidden sm:inline">
            Drag a header to move a card. Use its link handle to connect materials.
          </span>{' '}
          <button onClick={() => openPanel('Guide')}>Take the tour</button>
          <button
            className="ml-auto"
            onClick={() => {
              local('tour', true);
              hints(false);
            }}
          >
            Dismiss
          </button>
        </aside>
      )}
      {!shared &&
        timing &&
        timing.end <= 0 &&
        dismiss !== session &&
        settings.summaries !== false && (
          <div className="sp-alert">
            {timing.duration} min lesson ·{' '}
            {board.activity.filter((a) => a.lesson === session).length} activities{' '}
            <button onClick={() => openPanel('History')}>Wrap up lesson</button>
            <button onClick={() => hide(session)}>Dismiss</button>
          </div>
        )}
      {!shared &&
        available
          .filter((c) => c.kind === 'tasks' && c.data?.reminder)
          .map((c) => {
            const entries = c.data?.entries;
            if (!Array.isArray(entries) || !entries[0] || entries[0].done) return null;
            return (
              <div key={c.id} className="sp-alert">
                Reminder &middot; {entries[0].text}
                <button
                  onClick={() =>
                    update(c.id, {
                      data: {
                        ...c.data,
                        entries: [{ ...entries[0], done: true }, ...entries.slice(1)],
                      },
                    })
                  }
                >
                  Done
                </button>
              </div>
            );
          })}
      {!shared && !!settings.reminder && (
        <div className="sp-alert">
          Reminder · {String(settings.reminder)}{' '}
          <button onClick={() => configure({ reminder: '' })}>Done</button>
        </div>
      )}
      {view === 'Board' ? (
        <>
          <div className="sp-strip">
            <Selection
              label="Layout"
              className="sp-segment"
              animate={settings.motion !== false}
              disabled={readonly}
              value={mode}
              onChange={(mode) => configure({ mode })}
              options={
                [
                  { value: 'free', label: 'Freeform', icon: Network },
                  { value: 'grid', label: 'Grid', icon: LayoutGrid },
                  { value: 'compact', label: 'Compact', icon: List },
                ] as const
              }
            />
            <button
              className="sp-icon"
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              disabled={!store.past.length || readonly}
              onClick={store.undo}
            >
              <Undo2 size={16} />
            </button>
            <button
              className="sp-icon"
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              disabled={!store.future.length || readonly}
              onClick={store.redo}
            >
              <Redo2 size={16} />
            </button>
            {!shared && last && (
              <button className="sp-resume" onClick={resume}>
                <History size={15} />
                Continue · {last.label}
              </button>
            )}
            <button
              className="sp-save ml-auto"
              data-state={status}
              aria-label={syncLabel + '. Retry synchronization'}
              onClick={store.retry}
              title={status + ' · retry'}
            >
              {status === 'Saved' ? (
                <CloudCheck />
              ) : status === 'Offline' ? (
                <CloudOff />
              ) : ['Saving', 'Refreshing', 'Unsaved'].includes(status) ? (
                <LoaderCircle className="motion-safe:animate-spin" />
              ) : (
                <AlertCircle />
              )}
              <span className="truncate" role="status">
                {readonly ? (role === 'commenter' ? 'Commenter' : 'Viewer') + ' · ' : ''}
                {syncLabel}
              </span>
            </button>
          </div>
          <div className="relative min-h-0 flex-1">
            <Canvas
              key={active}
              allowed={allowed}
              settings={{ ...settings, mode }}
              readOnly={readonly}
              storageKey={localAccountKey('spaces:view:' + id + ':' + active)}
              cards={cards}
              edges={edges}
              render={(c) => render(c)}
              collaborative={shared}
              commit={(next, links, history) => {
                lock();
                change((latest) => {
                  const edited = mergeVisible(board, cards, next, links);
                  if (board === latest) return edited;
                  const result = mergeBoards(board, edited, latest);
                  if (result.conflict) {
                    warn('The board changed during this action. Please try again.');
                    return latest;
                  }
                  return result.board;
                }, history);
              }}
              focus={open}
              create={(kind, patch, before) => add(kind, patch, undefined, before)}
              jump={jump}
              undo={store.undo}
              redo={store.redo}
            />
            {!cards.length && (
              <div className="pointer-events-none absolute inset-0 grid place-content-center gap-2 text-center">
                <h2 className="text-xl font-semibold">{current?.name || source.name || title}</h2>
                {!readonly && (
                  <Button className="pointer-events-auto" onClick={() => openPanel('Add')}>
                    Add your first card
                  </Button>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <div key={view} className="sp-view min-h-0 flex-1 overflow-auto p-4">
          {view === 'Study' ? <Study {...studies} /> : <Insights {...studies} />}
        </div>
      )}
      {panel && (
        <Modal dismissOutside wide title={panel} close={() => set('')}>
          {panel === 'Guide' ? (
            <Guide
              shared={shared}
              finish={(next) => {
                local('tour', true);
                hints(false);
                set('');
                tab(next);
              }}
            />
          ) : panel === 'Add' ? (
            <>
              <p className="text-muted-foreground text-sm">Quick actions</p>
              {!shared && shortcutsRow()}
              <div className="sp-buttons">
                {allowed.map((k) => (
                  <button key={k} onClick={() => add(k)}>
                    <ActionIcon name={k} />
                    {titles[k]}
                  </button>
                ))}
              </div>
            </>
          ) : panel === 'Search' ? (
            <>
              <Input
                autoFocus
                placeholder="Find materials or topics"
                value={search}
                onChange={(e) => query(e.target.value)}
              />
              {available
                .filter((c) =>
                  [
                    c.title,
                    c.text,
                    JSON.stringify(c.data?.entries),
                    c.data?.url,
                    c.data?.code,
                    settings.privacy ? '' : JSON.stringify(previews[c.id]),
                    titles[c.kind],
                    board.topics.find((t) => t.id === c.topic)?.name,
                  ]
                    .join(' ')
                    .toLowerCase()
                    .includes(search.toLowerCase())
                )
                .map((c) => (
                  <button
                    key={c.id}
                    className="hover:bg-muted rounded-xl p-2 text-left"
                    onClick={() => navigate(c, false)}
                  >
                    {c.title} · {titles[c.kind]}
                  </button>
                ))}
            </>
          ) : panel === keyName ? (
            <Share id={id} board={board} select={select} />
          ) : panel === 'History' ? (
            <>
              <Input
                aria-label="Next lesson reminder"
                placeholder="Remember for next lesson…"
                value={String(settings.reminder ?? '')}
                onChange={(e) => configure({ reminder: e.target.value })}
              />
              <Button
                onClick={() =>
                  add('summary', { title: 'Lesson · ' + new Date().toLocaleDateString() })
                }
              >
                Write a summary
              </Button>
              {history()}
            </>
          ) : (
            <Panels
              commit={store.commit}
              historyDisabled={source.days === 0}
              {...{
                panel,
                board,
                change,
                settings,
                configure,
                active,
                switchTopic,
                shared,
                readonly,
                shortcuts,
                labels,
                id,
              }}
              show={set}
            />
          )}
        </Modal>
      )}
      {focused && (
        <Dialog
          open
          onOpenChange={(v) => {
            if (!v) show('');
          }}
        >
          <DialogContent
            className="h-[94dvh] w-[96vw] max-w-none grid-rows-[auto_auto_1fr] sm:max-w-none"
            aria-describedby={undefined}
          >
            <DialogTitle className="pr-10">{focused.title}</DialogTitle>
            <div className="flex flex-wrap items-center gap-2">
              {!readonly && (
                <div className="w-48">
                  <Choice
                    label="Move card to topic"
                    value={focused.topic || 'none'}
                    options={{
                      none: 'No topic',
                      ...Object.fromEntries(board.topics.map((t) => [t.id, t.name])),
                    }}
                    change={(v) => update(focused.id, { topic: v === 'none' ? undefined : v })}
                  />
                </div>
              )}
              {board.edges
                .filter((e) => [e.from, e.to].includes(focused.id))
                .map((e) => {
                  const target = board.cards.find(
                    (c) => c.id === (e.from === focused.id ? e.to : e.from)
                  );
                  return target && !target.archived ? (
                    <Button key={e.id} variant="secondary" onClick={() => open(target.id)}>
                      <Link2 />
                      {target.title}
                    </Button>
                  ) : null;
                })}
              {!readonly && !shared && (
                <Button
                  variant="secondary"
                  onClick={() => add('tasks', { title: focused.title + ' · Tasks' }, focused.id)}
                >
                  Add linked tasks
                </Button>
              )}
            </div>
            <div className="min-h-0 overflow-auto" key={focused.id}>
              {render(focused, true)}
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
