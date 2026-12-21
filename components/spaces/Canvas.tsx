'use client';

import React, { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlarmClock,
  Archive,
  ArrowDownToLine,
  ArrowUpToLine,
  Bookmark,
  BookOpen,
  Calculator,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  ClipboardPaste,
  Clock3,
  Code2,
  Copy,
  CopyPlus,
  Ellipsis,
  GraduationCap,
  GripVertical,
  Group,
  Hand,
  History,
  Layers,
  LayoutGrid,
  Link2,
  ListChecks,
  Lock,
  MapIcon,
  Maximize2,
  Milestone,
  Minus,
  MousePointerSquareDashed,
  NotebookPen,
  Paperclip,
  PenTool,
  Pin,
  PinOff,
  Plus,
  RotateCw,
  Scan,
  Scissors,
  Sigma,
  StickyNote,
  TextQuote,
  Undo2,
  Ungroup,
  Unlock,
  X,
  Zap,
} from 'lucide-react';

import { accountFetch } from '@/lib/browser-accounts';
import { titles } from '@/lib/spaces/boards';
import {
  uid,
  type Box,
  type Card,
  type Edge,
  type Kind,
  type Mode,
  type Settings,
} from '@/lib/spaces/model';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';

import { ColorPicker, SelectionArea, SelectionBox } from './Controls';

import './canvas.css';

const menuIcons: Record<string, typeof Archive> = {
  Focus: Maximize2,
  Connections: Link2,
  Lock,
  Unlock,
  Pin,
  Unpin: PinOff,
  Expand: ChevronDown,
  Collapse: Minus,
  Group,
  Ungroup,
  'Bring to front': ArrowUpToLine,
  'Send to back': ArrowDownToLine,
  'Rotate sticky': RotateCw,
  Copy,
  Cut: Scissors,
  Duplicate: CopyPlus,
  Archive,
  'Add sticky note': StickyNote,
  'Paste cards': ClipboardPaste,
  'Organize layout': LayoutGrid,
  'Restore previous layout': Undo2,
  'Reset layout': RotateCw,
  'Select all': MousePointerSquareDashed,
};

const symbols: Record<Kind, typeof Archive> = {
  actions: Zap,
  countdown: AlarmClock,
  code: Code2,
  formula: Sigma,
  map: MapIcon,
  quiz: CircleHelp,
  summary: TextQuote,
  timeline: Milestone,
  note: NotebookPen,
  deck: Layers,
  timer: Clock3,
  tasks: ListChecks,
  results: GraduationCap,
  history: History,
  assignment: ClipboardList,
  file: Paperclip,
  whiteboard: PenTool,
  calculator: Calculator,
  resource: Bookmark,
  sticky: StickyNote,
};
type Props = {
  allowed: readonly Kind[];
  cards: Card[];
  edges: Edge[];
  settings: Settings;
  storageKey: string;
  fitInitially?: boolean;
  onZoom?: (zoom: number) => void;
  readOnly: boolean;
  render: (card: Card) => React.ReactNode;
  collaborative?: boolean;
  commit: (cards: Card[], edges: Edge[], history?: boolean) => void;
  focus: (id: string) => void;
  create: (kind: Kind, patch: Partial<Card>, before?: string | null) => void;
  jump?: { id: string; at: number };
  undo: () => void;
  redo: () => void;
};
type Point = { x: number; y: number };
type View = Point & { k: number };
type Boxes = Map<string, Box>;
type Bundle = { cards: Card[]; edges: Edge[] };
type Drag = {
  type: 'pan' | 'select' | 'move' | 'resize' | 'link' | 'pinch';
  start: Point;
  view: View;
  id: string;
  side: string;
  ids: string[];
  distance?: number;

  initial: Boxes;
  add: boolean;
};
const home = { x: 0, y: 0, k: 1 };
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const world = (p: Point, v: View) => ({ x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k });
const center = (b: Box) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const intersects = (a: Box, b: Box) =>
  a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
const rounded = (n: number, s: number) => Math.round(n / s) * s;
function bounds(boxes: Box[]) {
  if (!boxes.length) return { x: 0, y: 0, w: 320, h: 256 };
  const x = Math.min(...boxes.map((b) => b.x)),
    y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
  };
}
function arranged(
  cards: Card[],
  mode: Mode,
  width: number,
  gap: number,
  reset = false,
  organize = false
) {
  const boxes: Boxes = new Map();
  // Only test obstacles that share a vertical band with the new card.
  const bands = new Map<number, Box[]>();
  const band = (y: number) => Math.floor(clamp(y, -1100000, 1100000) / 512);
  function insert(id: string, box: Box) {
    boxes.set(id, box);
    if (mode === 'compact') return;
    for (let i = band(box.y); i <= band(box.y + box.h); i++) {
      const items = bands.get(i);
      if (items) items.push(box);
      else bands.set(i, [box]);
    }
  }
  function collision(box: Box) {
    for (let i = band(box.y); i <= band(box.y + box.h); i++) {
      const hit = bands.get(i)?.find((other) => intersects(box, other));
      if (hit) return hit;
    }
  }
  const compact = mode === 'compact';
  const order = compact
    ? [...cards].sort(
        (a, b) =>
          Number(!!b.pinned) - Number(!!a.pinned) ||
          (a.layout?.compact?.y ?? Infinity) - (b.layout?.compact?.y ?? Infinity)
      )
    : cards;
  let y = gap,
    x = gap,
    row = 0;
  for (const c of order) {
    const saved = c.layout?.[mode];
    if (
      !compact &&
      saved &&
      Math.abs(saved.y) <= 1000000 &&
      saved.h > 0 &&
      saved.h <= 100000 &&
      ((!reset && !organize) || c.locked)
    )
      insert(c.id, saved);
  }
  for (const c of order) {
    if (boxes.has(c.id)) continue;
    const saved = reset && !c.locked ? undefined : c.layout?.[mode];
    const autoWidth = Math.max(
      238,
      Math.min(390, Math.floor((width - gap) / Math.max(1, Math.floor((width - gap) / 300))) - gap)
    );
    const w = compact ? Math.max(160, width - 2 * gap) : (saved?.w ?? autoWidth),
      h =
        saved?.h ??
        (c.kind === 'whiteboard'
          ? 410
          : c.kind === 'sticky' || c.kind === 'timer'
            ? 294
            : c.kind === 'history'
              ? 198
              : 258);
    if (!compact) {
      if (x > gap && x + w + gap > width) {
        x = gap;
        y += row + gap;
        row = 0;
      }
      let obstacle;
      while ((obstacle = collision({ x, y, w, h }))) {
        y = Math.max(y + 8, rounded(obstacle.y + obstacle.h + gap, 8));
        x = gap;
        row = 0;
      }
    }
    insert(c.id, { x, y, w, h, z: saved?.z });
    if (compact) y += (c.collapsed ? 44 : h) + gap;
    else {
      x += w + gap;
      row = Math.max(row, h);
    }
  }
  return boxes;
}
function placed(c: Card, mode: Mode, b: Box): Card {
  return { ...c, layout: { ...c.layout, [mode]: b } };
}
function curve(a: Box, b: Box) {
  const p = center(a),
    q = center(b);
  const horizontal = Math.abs(q.x - p.x) / (a.w + b.w) > Math.abs(q.y - p.y) / (a.h + b.h);
  const sign = Math.sign(horizontal ? q.x - p.x : q.y - p.y) || 1;
  if (horizontal) {
    p.x += (sign * a.w) / 2;
    q.x -= (sign * b.w) / 2;
  } else {
    p.y += (sign * a.h) / 2;
    q.y -= (sign * b.h) / 2;
  }
  const pull = sign * Math.max(32, Math.abs(horizontal ? q.x - p.x : q.y - p.y) * 0.5);
  const dx = horizontal ? pull : 0,
    dy = horizontal ? 0 : pull;
  return {
    path: `M${p.x},${p.y} C${p.x + dx},${p.y + dy} ${q.x - dx},${q.y - dy} ${q.x},${q.y}`,
    x: (p.x + q.x) / 2,
    y: (p.y + q.y) / 2,
  };
}
const Body = memo(function Body({ card, render }: Pick<Props, 'render'> & { card: Card }) {
  return <div className="sc-body">{render(card)}</div>;
});
function Icon({
  label,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" className="sc-icon" aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}
function loadView(key: string) {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.k))
      return { ...v, k: clamp(v.k, 0.05, 4) } as View;
  } catch {}
  return home;
}
export default function Canvas(props: Props) {
  return <BoardCanvas key={props.storageKey} {...props} />;
}
function BoardCanvas(props: Props) {
  const mode = props.settings.mode ?? 'free';
  const [selection, setSelection] = useState<string[]>([]);
  const [clipboard, setClipboard] = useState<Bundle | null>(null);
  return (
    <Workspace
      key={props.storageKey + ':' + mode}
      {...props}
      mode={mode}
      selection={selection}
      setSelection={setSelection}
      clipboard={clipboard}
      setClipboard={setClipboard}
    />
  );
}
function Workspace({
  allowed,
  cards,
  edges,
  settings,
  storageKey,
  fitInitially,
  onZoom,
  readOnly,
  render,
  commit,
  collaborative,
  focus,
  create,
  jump,
  undo,
  redo,
  mode,
  selection,
  setSelection,
  clipboard,
  setClipboard,
}: Props & {
  selection: string[];
  setSelection: React.Dispatch<React.SetStateAction<string[]>>;
  mode: Mode;
  clipboard: Bundle | null;
  setClipboard: (value: Bundle) => void;
}) {
  const wallpaper = settings.wallpaper;
  const [activeEditor, setActiveEditor] = useState('');
  const [failedPhoto, failPhoto] = useState<string>();
  const [photo, showPhoto] = useState<{ key: string; url: string }>();
  useEffect(() => {
    if (typeof wallpaper !== 'string' || !/^file:[a-f0-9-]{36}$/.test(wallpaper)) return;
    const controller = new AbortController();
    let url = '';
    void accountFetch('/api/spaces/files?id=' + wallpaper.slice(5), {
      headers: { 'x-space-file': '1' },
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/'))
          throw Error('Image unavailable');
        const blob = await response.blob();
        if (!controller.signal.aborted) {
          url = URL.createObjectURL(blob);
          failPhoto(undefined);
          showPhoto({ key: wallpaper, url });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) failPhoto(wallpaper);
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [wallpaper]);
  const compact = mode === 'compact',
    locked = readOnly || !!settings.locked;
  const step = mode === 'grid' ? 16 : settings.snap ? 8 : 1;
  const gap = rounded(clamp(settings.spacing ?? 16, 8, 64), step > 1 ? step : 8);
  const key = storageKey && storageKey + ':viewport:' + mode;
  const marker = React.useId();
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null),
    pointers = useRef(new Map<number, Point>());
  const [previous, setPrevious] = useState<Boxes | null>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>(() => (key ? loadView(key) : home));

  const [preview, setPreview] = useState<Boxes>(new Map());
  const [rect, setRect] = useState<Box>();
  const [wire, setWire] = useState<{ from: string; to: Point }>();
  const [guides, setGuides] = useState<Partial<Point>>({});
  const [hover, setHover] = useState('');
  const [active, setActive] = useState('');
  const [panel, setPanel] = useState<'cards' | 'board' | 'connections' | 'edge'>();
  const [anchor, setAnchor] = useState<Point>();
  const [selectTool, setSelectTool] = useState(false);
  const [source, setSource] = useState('');
  const [moving, setMoving] = useState(false);
  const space = useRef(false);
  const byId = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const selected = selection.filter((id) => byId.has(id));
  const current = byId.get(selected[0]);
  const edge = edges.find((e) => e.id === active);
  const links = useMemo(
    () => edges.filter((e) => byId.has(e.from) && byId.has(e.to)),
    [edges, byId]
  );
  const base = useMemo(
    () => arranged(cards, mode, size.w || 1080, gap),
    [cards, mode, size.w, gap]
  );
  const boxes = useMemo(
    () =>
      new Map(
        cards.map((c) => {
          const b = preview.get(c.id) ?? base.get(c.id)!;
          return [c.id, c.collapsed ? { ...b, h: 44 } : b];
        })
      ),
    [cards, base, preview]
  );
  const extent = useMemo(() => bounds([...boxes.values()]), [boxes]);
  const [initialExtent] = useState(extent);
  const visible = {
    x: (-view.x - 280) / view.k,
    y: (-view.y - 280) / view.k,
    w: (size.w + 560) / view.k,
    h: (size.h + 560) / view.k,
  };
  const screen = center({ x: 0, y: 0, ...size });
  const mid = world(screen, view);
  function zoom(k: number, p = screen, v = view, origin = p) {
    k = clamp(k, 0.05, 4);
    const a = world(origin, v);
    setView({ x: p.x - a.x * k, y: p.y - a.y * k, k });
  }
  function fit() {
    const k = clamp(Math.min((size.w - 64) / extent.w, (size.h - 96) / extent.h), 0.05, 1.5);
    const p = center(extent);
    setView({ x: screen.x - p.x * k, y: screen.y - 20 - p.y * k, k });
  }
  function navigate(id: string) {
    const b = boxes.get(id);
    if (!b) return;
    setSelection([id]);
    setPanel(undefined);
    if (compact) root.current?.scrollTo({ top: Math.max(0, b.y - gap) });
    else {
      const k = Math.max(
        0.05,
        Math.min(Math.max(view.k, 0.8), (size.w - 32) / b.w, (size.h - 80) / b.h)
      );
      const p = center(b);
      setView({ x: screen.x - p.x * k, y: screen.y - 20 - p.y * k, k });
    }
    root.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const el = root.current!;
    if (fitInitially) {
      const { clientWidth: w, clientHeight: h } = el;
      const k = clamp(Math.min((w - 24) / initialExtent.w, (h - 68) / initialExtent.h), 0.05, 1);
      const p = center(initialExtent);
      setView({ x: w / 2 - p.x * k, y: h / 2 - 24 - p.y * k, k });
    }
    const observer = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    if (compact) el.scrollTop = -loadView(key).y;
    return () => observer.disconnect();
  }, [compact, key, fitInitially, initialExtent]);
  const pendingView = useRef<() => void>(() => {});
  useEffect(() => {
    const flush = () => pendingView.current();
    window.addEventListener('pagehide', flush);
    return () => {
      flush();
      window.removeEventListener('pagehide', flush);
    };
  }, [key]);
  useEffect(() => {
    if (!key) return;
    const save = () => {
      try {
        localStorage.setItem(key, JSON.stringify(view));
      } catch {}
    };
    pendingView.current = save;
    const timer = setTimeout(save, 180);
    return () => {
      clearTimeout(timer);
    };
  }, [key, view]);
  useEffect(() => {
    onZoom?.(view.k);
  }, [view.k, onZoom]);
  const popup = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!panel) return;
    function outside(e: PointerEvent) {
      if (
        !(e.target instanceof Element) ||
        popup.current?.contains(e.target) ||
        e.target.closest('[data-radix-popper-content-wrapper]')
      )
        return;
      setPanel(undefined);
      setSource('');
      setActive('');
    }
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [panel]);
  const lastJump = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (jump && lastJump.current !== jump.at && size.w && boxes.has(jump.id)) {
      lastJump.current = jump.at;
      navigate(jump.id);
    }
  });
  useEffect(() => {
    const el = root.current!;
    function wheel(e: WheelEvent) {
      if (compact || !(e.target instanceof Element)) return;
      const forceZoom = e.ctrlKey || e.metaKey || e.altKey;
      if (!forceZoom && e.target.closest('.sc-card')) return;
      e.preventDefault();
      const r = el.getBoundingClientRect(),
        p = { x: e.clientX - r.left, y: e.clientY - r.top };
      const factor = e.deltaMode === 2 ? el.clientHeight : e.deltaMode ? 16 : 1;
      if (forceZoom || (!e.shiftKey && Math.abs(e.deltaY) >= Math.abs(e.deltaX)))
        setView((v) => {
          const k = clamp(
              v.k *
                Math.exp(
                  -e.deltaY * factor * (e.ctrlKey && Math.abs(e.deltaY) < 20 ? 0.01 : 0.002)
                ),
              0.05,
              4
            ),
            a = world(p, v);
          return { k, x: p.x - a.x * k, y: p.y - a.y * k };
        });
      else
        setView((v) => ({
          ...v,
          x: v.x - (e.shiftKey ? e.deltaY : e.deltaX) * factor,
          y: v.y,
        }));
    }
    el.addEventListener('wheel', wheel, { passive: false, capture: true });
    return () => el.removeEventListener('wheel', wheel, true);
  }, [compact]);

  function group(id: string) {
    const g = byId.get(id)?.group;
    return g ? cards.filter((c) => c.group === g).map((c) => c.id) : [id];
  }
  function change(ids: string[], fn: (c: Card) => Card, unlock = false) {
    if (locked) return;
    commit(
      cards.map((c) => (ids.includes(c.id) && (!c.locked || unlock) ? fn(c) : c)),
      edges
    );
  }
  function apply(next: Boxes, history = true) {
    if (locked) return;
    setPrevious(base);
    commit(
      cards.map((c) => (c.locked || !next.has(c.id) ? c : placed(c, mode, next.get(c.id)!))),
      edges,
      history
    );
  }
  function layout(reset: boolean) {
    apply(arranged(cards, mode, size.w, gap, reset, !reset));
    setView(home);
  }
  function archive() {
    if (locked) return;
    const removed = new Set(selected.filter((id) => !byId.get(id)?.locked));
    commit(
      cards.filter((c) => !removed.has(c.id)),
      edges.filter((e) => !removed.has(e.from) && !removed.has(e.to))
    );
    setSelection([]);
  }
  function bundle() {
    return {
      cards: cards
        .filter((c) => selected.includes(c.id))
        .map((c) => placed(c, mode, base.get(c.id)!)),
      edges: links.filter((e) => selected.includes(e.from) && selected.includes(e.to)),
    };
  }
  function duplicate(data: Bundle | null, point?: Point) {
    if (!data?.cards.length || locked) return;
    const ids = new Map(data.cards.map((c) => [c.id, uid()])),
      groups = new Map<string, string>();
    const original = arranged(data.cards, mode, size.w, gap);
    const origin = center(bounds([...original.values()]));
    const copies = data.cards.map((c) => {
      if (c.group && !groups.has(c.group)) groups.set(c.group, uid());
      const b = original.get(c.id)!;
      const copy = {
        ...structuredClone(c),
        id: ids.get(c.id)!,
        data:
          typeof c.data?.related === 'string'
            ? { ...c.data, related: ids.get(c.data.related) }
            : c.data,
        group: c.group ? groups.get(c.group) : undefined,
        locked: false,
        layout: {},
      };
      return placed(copy, mode, {
        ...b,
        x: rounded(b.x + (point ? point.x - origin.x : 32), step),
        y: rounded(b.y + (point ? point.y - origin.y : 32), step),
      });
    });
    commit(
      [...cards, ...copies],
      [
        ...edges,
        ...data.edges.map((e) => ({ ...e, id: uid(), from: ids.get(e.from)!, to: ids.get(e.to)! })),
      ]
    );
    setSelection([...ids.values()]);
  }
  function add(kind: Kind, p: Point, patch: Partial<Card> = {}) {
    if (locked || !allowed.includes(kind)) return;
    const id = uid();
    if (compact) {
      // Compact mode sorts pinned cards first, then by saved y and list order.
      const before = [...base.keys()].find((key) => {
        const box = boxes.get(key)!;
        return !byId.get(key)?.pinned && p.y < box.y + box.h / 2;
      });
      const slot = before ? byId.get(before)?.layout?.compact : undefined;
      create(
        kind,
        { ...patch, id, layout: slot ? { compact: { ...slot, h: 256 } } : undefined },
        before ?? null
      );
    } else {
      const z = Math.max(0, ...[...base.values()].map((box) => box.z ?? 0)) + 1;
      create(kind, {
        ...patch,
        id,
        layout: {
          [mode]: { x: rounded(p.x - 160, step), y: rounded(p.y - 128, step), w: 320, h: 256, z },
        },
      });
    }
    setSelection([id]);
  }
  function connect(from: string, to: string) {
    setSource('');
    if (locked || from === to || !byId.has(to) || !byId.has(from)) return;
    const found = links.find((e) => e.from === from && e.to === to);
    const e = found ?? { id: uid(), from, to, label: '', arrow: true };
    if (!found) commit(cards, [...edges, e]);
    setActive(e.id);
    setPanel('edge');
    setAnchor(undefined);
  }
  function edit(patch?: Partial<Edge>) {
    if (locked || !edge) return;
    commit(
      cards,
      patch
        ? edges.map((e) => (e === edge ? { ...e, ...patch } : e))
        : edges.filter((e) => e !== edge)
    );
    if (!patch) {
      setActive('');
      setPanel(undefined);
    }
  }
  function local(e: React.PointerEvent | React.MouseEvent) {
    const r = root.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function down(e: React.PointerEvent) {
    const target = e.target as Element;
    // Radix portals bubble through React even though they are outside the canvas.
    // Capturing their pointer here redirects the option's pointerup to the board.
    if (!e.currentTarget.contains(target)) return;
    if (
      e.button === 2 ||
      target.closest(
        '.sc-body,.sc-panel,.sc-dock,.sc-map,input,[data-line],button:not([data-action])'
      )
    )
      return;
    const id = target.closest<HTMLElement>('[data-sc]')?.dataset.sc ?? '';
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
    setPanel(undefined);
    setActive('');
    if (source && id) {
      connect(source, id);
      return;
    }
    setSource('');
    const p = local(e);
    if (!compact) pointers.current.set(e.pointerId, p);
    let type: Drag['type'] = 'pan',
      ids = selected,
      start = p,
      distance;
    const add = e.shiftKey || e.ctrlKey || e.metaKey;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      start = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      type = 'pinch';
    } else if (id && !space.current && e.button === 0) {
      const members = group(id);
      ids = selected.includes(id)
        ? add
          ? selected.filter((i) => !members.includes(i))
          : selected
        : [...new Set([...(add ? selected : []), ...members])];
      setSelection(ids);
      if (locked || !ids.includes(id) || byId.get(id)?.locked || (!action && compact)) return;
      type = action === 'link' ? 'link' : action && action !== 'move' ? 'resize' : 'move';
      if (type === 'link') setWire({ from: id, to: world(p, view) });
    } else {
      if (!add) setSelection([]);
      if (compact) return;
      if (!space.current && e.button === 0 && (add || selectTool)) type = 'select';
    }
    root.current!.focus({ preventScroll: true });
    root.current!.setPointerCapture(e.pointerId);
    drag.current = { type, id, side: action ?? '', start, view, ids, distance, initial: base, add };
  }
  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || !root.current?.hasPointerCapture(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    if (d.type === 'pinch') {
      const [a, b] = [...pointers.current.values()];
      if (a && b)
        zoom(
          (d.view.k * Math.hypot(a.x - b.x, a.y - b.y)) / d.distance!,
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          d.view,
          d.start
        );
      return;
    }
    const a = world(d.start, d.view),
      b = world(p, view);
    let dx = b.x - a.x,
      dy = b.y - a.y;
    if (d.type === 'pan') {
      setView({ ...d.view, x: d.view.x + p.x - d.start.x, y: d.view.y + p.y - d.start.y });
      return;
    }
    if (d.type === 'link') {
      setWire({ from: d.id, to: b });
      return;
    }
    if (d.type === 'select') {
      const r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(dx), h: Math.abs(dy) };
      setRect(r);
      setSelection([
        ...new Set([
          ...(d.add ? d.ids : []),
          ...[...boxes].filter(([, box]) => intersects(box, r)).flatMap(([id]) => group(id)),
        ]),
      ]);
      return;
    }
    const box = d.initial.get(d.id)!;
    const next: Boxes = new Map();
    setMoving(true);
    if (d.type === 'resize') {
      const west = d.side.includes('w'),
        north = d.side.includes('n');
      const w = /[we]/.test(d.side)
        ? Math.max(208, rounded(box.w + (west ? -dx : dx), step))
        : box.w;
      const h = /[ns]/.test(d.side)
        ? Math.max(128, rounded(box.h + (north ? -dy : dy), step))
        : box.h;
      next.set(d.id, {
        ...box,
        w,
        h,
        x: box.x + (west ? box.w - w : 0),
        y: box.y + (north ? box.h - h : 0),
      });
    } else {
      const lines: Partial<Point> = {};
      function align(axis: 'x' | 'y', delta: number) {
        if (!d) return delta;
        const dim = axis === 'x' ? 'w' : 'h';
        const pos = rounded(box[axis] + delta, step);
        let best = 5 / view.k,
          offset = 0;
        for (const [id, other] of d.initial) {
          if (d.ids.includes(id)) continue;
          for (const factor of [0, 0.5, 1]) {
            const goal = other[axis] + factor * other[dim],
              diff = goal - pos - factor * box[dim];
            if (Math.abs(diff) < best && !e.altKey && (step === 1 || diff % step === 0)) {
              best = Math.abs(diff);
              offset = diff;
              lines[axis] = goal;
            }
          }
        }
        return pos + offset - box[axis];
      }
      if (!compact) {
        dx = align('x', dx);
        dy = align('y', dy);
        setGuides(lines);
      }
      for (const id of d.ids) {
        const old = d.initial.get(id)!;
        if (!byId.get(id)?.locked)
          next.set(id, { ...old, x: old.x + (compact ? 0 : dx), y: old.y + dy });
      }
    }
    setPreview(next);
  }
  function clear() {
    drag.current = null;
    pointers.current.clear();
    setMoving(false);
    setPreview(new Map());
    setRect(undefined);
    setWire(undefined);
    setGuides({});
  }
  function up(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (!d || !root.current?.hasPointerCapture(e.pointerId)) return;
    if (d.type === 'link') {
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-sc]')
        ?.dataset.sc;
      if (to && to !== d.id) connect(d.id, to);
      else setSource(d.id);
    }
    if (preview.size && ['move', 'resize'].includes(d.type)) {
      const next = new Map([...base, ...preview]);
      if (compact) {
        let y = gap;
        for (const [id, b] of [...next].sort((a, b) => a[1].y - b[1].y)) {
          next.set(id, { ...b, y });
          y += b.h + gap;
        }
      }
      apply(collaborative && !compact ? preview : next);
    }
    clear();
  }
  function keyboard(e: React.KeyboardEvent) {
    if (!e.currentTarget.contains(e.target as Node)) return;
    if ((e.target as Element).closest('.sc-body,input,textarea,[contenteditable],select')) return;
    const k = e.key.toLowerCase(),
      mod = e.ctrlKey || e.metaKey;
    if (k === 'escape') {
      clear();
      setPanel(undefined);
      setActive('');
      setSource('');
      setSelection([]);
      root.current?.focus();
      return;
    }
    if ((e.target as Element).closest('button,.sc-panel')) return;
    if (k === ' ') space.current = true;
    else if (mod && k === 'a') setSelection(cards.map((c) => c.id));
    else if (mod && k === 'd') duplicate(bundle());
    else if (mod && (k === 'z' || k === 'y')) {
      if (!readOnly) (k === 'y' || e.shiftKey ? redo : undo)();
    } else if (k === 'delete' || k === 'backspace') {
      if (edge) edit();
      else if (current) archive();
    } else if (k === 'enter' && current) focus(current.id);
    else if (!compact && ['+', '=', '-', '0'].includes(k)) {
      if (k === '0') fit();
      else zoom(view.k * (k === '-' ? 0.8 : 1.25));
    } else if (k.startsWith('arrow')) {
      const dx = Number(k === 'arrowright') - Number(k === 'arrowleft'),
        dy = Number(k === 'arrowdown') - Number(k === 'arrowup');
      const amount = e.shiftKey ? step * 10 : step;
      if (!compact && current && !locked)
        change(selected, (c) => {
          const b = base.get(c.id)!;
          return placed(c, mode, { ...b, x: b.x + amount * dx, y: b.y + amount * dy });
        });
      else if (!compact) setView({ ...view, x: view.x - dx * 48, y: view.y - dy * 48 });
      else return;
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }
  function copy(e: React.ClipboardEvent, cut = false) {
    if (!current || e.target !== root.current || readOnly) return;
    e.preventDefault();
    setClipboard(bundle());
    e.clipboardData.setData('application/x-schoolsoft-cards', 'local');
    e.clipboardData.setData('text/plain', 'SchoolSoft+ cards');
    if (cut) archive();
  }
  function paste(e: React.ClipboardEvent) {
    if (locked || e.target !== root.current) return;
    e.preventDefault();
    if (e.clipboardData.getData('application/x-schoolsoft-cards')) return duplicate(clipboard, mid);
    const image = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
    if (image) return;
    const text = e.clipboardData.getData('text/plain').trim();
    if (text) add(/^https?:\/\/\S+$/i.test(text) ? 'resource' : 'sticky', mid, { text });
  }

  const related = new Set<string>();
  const highlighted = new Set([...selected, hover]);
  for (const l of links)
    if (l.id === active || highlighted.has(l.from) || highlighted.has(l.to)) {
      related.add(l.from);
      related.add(l.to);
    }
  function openPanel(name: NonNullable<typeof panel>, p?: Point) {
    setAnchor(p);
    setPanel(name);
  }
  const [contextKind, setContextKind] = useState<'cards' | 'board'>();
  const [insertPoint, setInsertPoint] = useState<Point>();
  const contextTarget = useRef<{ id?: string; point: Point } | null>(null);
  function targetMenu(e: React.MouseEvent) {
    const t = e.target as Element;
    contextTarget.current = {
      id: t.closest<HTMLElement>('[data-sc]')?.dataset.sc,
      point: local(e),
    };
  }
  function contextChange(open: boolean) {
    const target = contextTarget.current;
    if (!open || !target) {
      setContextKind(undefined);
      return;
    }
    clear();
    setPanel(undefined);
    setActive('');
    setSource('');
    setAnchor(target.point);
    setInsertPoint(world(target.point, view));
    const id = target.id;
    setSelection(
      id ? (selected.includes(id) ? [id, ...selected.filter((s) => s !== id)] : group(id)) : []
    );
    setContextKind(id ? 'cards' : 'board');
  }
  const kind = contextKind ?? panel;
  const context = !!contextKind;
  function action(label: string, fn: () => void, disabled = false) {
    const Glyph = menuIcons[label];
    if (
      kind === 'cards' &&
      current?.locked &&
      !['Unlock', 'Focus', 'Connections', 'Copy', 'Duplicate'].includes(label)
    )
      return null;
    const run = () => {
      setPanel(undefined);
      root.current?.focus({ preventScroll: true });
      fn();
    };
    if (!context)
      return (
        <button type="button" disabled={disabled} onClick={run}>
          {Glyph && <Glyph aria-hidden className="text-muted-foreground mr-2 inline size-4" />}
          {label}
        </button>
      );
    return (
      <>
        {['Lock', 'Unlock', 'Copy', 'Archive', 'Organize layout', 'Select all'].includes(label) && (
          <ContextMenuSeparator />
        )}
        <ContextMenuItem
          disabled={disabled}
          onSelect={run}
          className={label === 'Archive' ? 'text-destructive' : undefined}
        >
          {Glyph && <Glyph />}
          {label}
        </ContextMenuItem>
      </>
    );
  }
  const actions = (
    <>
      {context && !locked && insertPoint && (
        <>
          <ContextMenuSub>
            <ContextMenuSubTrigger>
              <Plus aria-hidden />
              Add
            </ContextMenuSubTrigger>
            <ContextMenuSubContent
              className={settings.motion === false ? 'animate-none!' : undefined}
            >
              {allowed.map((type) => {
                const Glyph = symbols[type];
                return (
                  <ContextMenuItem key={type} onSelect={() => add(type, insertPoint)}>
                    <Glyph aria-hidden />
                    {titles[type]}
                  </ContextMenuItem>
                );
              })}
            </ContextMenuSubContent>
          </ContextMenuSub>
          {kind === 'cards' && <ContextMenuSeparator />}
        </>
      )}
      {kind === 'cards' && current && (
        <>
          {action('Focus', () => focus(current.id))}
          {action('Connections', () => openPanel('connections'))}
          {!locked && (
            <>
              {action(current.locked ? 'Unlock' : 'Lock', () =>
                change(selected, (c) => ({ ...c, locked: !current.locked }), true)
              )}
              {action(current.pinned ? 'Unpin' : 'Pin', () =>
                change(selected, (c) => ({ ...c, pinned: !current.pinned }))
              )}
              {action(current.collapsed ? 'Expand' : 'Collapse', () =>
                change(selected, (c) => ({ ...c, collapsed: !current.collapsed }))
              )}
              {selected.length > 1 &&
                action('Group', () => {
                  const group = uid();
                  change(selected, (c) => ({ ...c, group }));
                })}
              {current.group &&
                action('Ungroup', () => change(selected, (c) => ({ ...c, group: undefined })))}
              {!compact && (
                <>
                  {action('Bring to front', () => layer(true))}
                  {action('Send to back', () => layer(false))}
                </>
              )}
              {mode === 'free' &&
                current.kind === 'sticky' &&
                action('Rotate sticky', () =>
                  change(selected, (c) =>
                    c.kind === 'sticky'
                      ? { ...c, rotation: c.rotation === 6 ? -6 : (c.rotation ?? 0) + 3 }
                      : c
                  )
                )}
              {action('Copy', () => {
                setClipboard(bundle());
              })}
              {action('Cut', () => {
                setClipboard(bundle());
                archive();
              })}
              {action('Duplicate', () => duplicate(bundle()))}
              {action('Archive', archive)}
            </>
          )}
        </>
      )}
      {kind === 'board' && (
        <>
          {!locked && (
            <>
              {!context &&
                action('Add sticky note', () => add('sticky', anchor ? world(anchor, view) : mid))}
              {action(
                'Paste cards',
                () => duplicate(clipboard, anchor ? world(anchor, view) : mid),
                !clipboard
              )}
              {action('Organize layout', () => layout(false))}
              {action(
                'Restore previous layout',
                () => {
                  if (previous) apply(previous);
                },
                !previous
              )}
              {action('Reset layout', () => layout(true))}
            </>
          )}
          {action(
            'Select all',
            () => {
              setSelection(cards.map((c) => c.id));
              openPanel('cards');
            },
            !cards.length
          )}
          {context ? null : (
            <>
              <strong>Go to card</strong>
              {cards.map((c) => (
                <button key={c.id} onClick={() => navigate(c.id)}>
                  <BookOpen className="mr-2 inline size-4" />
                  {c.title}
                </button>
              ))}
            </>
          )}
        </>
      )}
    </>
  );
  function layer(front: boolean) {
    const z = [...base.values()].map((b) => b.z ?? 0);
    const level = front ? Math.max(0, ...z) + 1 : Math.min(0, ...z) - 1;
    change(selected, (c) => placed(c, mode, { ...base.get(c.id)!, z: level }));
  }
  const mapBox = bounds([
    extent,
    { ...world({ x: 0, y: 0 }, view), w: size.w / view.k, h: size.h / view.k },
  ]);
  return (
    <div
      className="sc-shell"
      style={
        {
          '--sc-accent': settings.accent || 'var(--brand)',
          '--sc-radius': (settings.radius ?? 14) + 'px',
          backgroundColor: settings.background,
          backgroundImage:
            photo && photo.key === wallpaper
              ? 'url(' + photo.url + ')'
              : typeof settings.wallpaper === 'string' &&
                  /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(settings.wallpaper)
                ? 'url(' + settings.wallpaper + ')'
                : undefined,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        } as React.CSSProperties
      }
    >
      {failedPhoto && failedPhoto === wallpaper && (
        <p role="alert">Background image unavailable.</p>
      )}
      <ContextMenu onOpenChange={contextChange}>
        <ContextMenuTrigger
          asChild
          onContextMenu={targetMenu}
          onPointerDown={(e) => {
            if (e.pointerType !== 'mouse') targetMenu(e);
          }}
        >
          <div
            ref={root}
            tabIndex={0}
            role="region"
            aria-label="Workspace canvas"
            className={
              'sc-canvas' + (compact ? ' sc-compact' : '') + (selectTool ? ' sc-select' : '')
            }
            style={
              compact
                ? undefined
                : {
                    backgroundPosition: view.x + 'px ' + view.y + 'px',
                    backgroundSize:
                      Math.max(8, 16 * view.k) + 'px ' + Math.max(8, 16 * view.k) + 'px',
                  }
            }
            onScroll={(e) => {
              if (compact) setView({ x: 0, y: -e.currentTarget.scrollTop, k: 1 });
            }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={clear}
            onKeyDown={keyboard}
            onKeyUp={(e) => {
              if (e.key === ' ') space.current = false;
            }}
            onBlur={() => {
              space.current = false;
            }}
            onCopy={(e) => copy(e)}
            onCut={(e) => copy(e, true)}
            onPaste={paste}
            onDoubleClick={(e) => {
              if (!e.currentTarget.contains(e.target as Node)) return;
              if (!(e.target as Element).closest('[data-sc],[data-line]'))
                add('sticky', world(local(e), view));
            }}
          >
            {!compact && <div className="sc-surface" />}
            <div
              className="sc-world"
              onContextMenu={(e) => {
                if (
                  !e.currentTarget.contains(e.target as Node) ||
                  (e.target as Element).closest('textarea,input,[contenteditable],a,video') ||
                  window.getSelection()?.toString()
                )
                  e.stopPropagation();
              }}
              onPointerDown={(e) => {
                if (
                  !e.currentTarget.contains(e.target as Node) ||
                  (e.target as Element).closest('textarea,input,[contenteditable],a,video')
                )
                  e.stopPropagation();
              }}
              style={
                compact
                  ? { height: extent.h + gap * 2 + 72 }
                  : { transform: `translate3d(${view.x}px,${view.y}px,0) scale(${view.k})` }
              }
            >
              {!compact && (
                <svg className="sc-lines" width="1" height="1" aria-hidden="true">
                  <defs>
                    <marker
                      id={marker}
                      orient="auto"
                      markerWidth="7"
                      markerHeight="7"
                      refX="7"
                      refY="3.5"
                    >
                      <path d="M0 0 L7 3.5 L0 7Z" fill="context-stroke" />
                    </marker>
                  </defs>
                  {settings.lines !== 'hidden' &&
                    links.map((l) => {
                      const hot =
                        l.id === active || highlighted.has(l.from) || highlighted.has(l.to);
                      if (
                        l.id !== active &&
                        ((settings.lines === 'hover' && hover !== l.from && hover !== l.to) ||
                          (settings.lines === 'selection' &&
                            !selected.includes(l.from) &&
                            !selected.includes(l.to)))
                      )
                        return null;
                      const a = boxes.get(l.from)!,
                        b = boxes.get(l.to)!;
                      if (!intersects(bounds([a, b]), visible)) return null;
                      const line = curve(a, b);
                      return (
                        <g
                          key={l.id}
                          data-line=""
                          className={hot ? 'sc-hot' : ''}
                          style={{
                            color: l.color || 'var(--sc-accent)',
                            opacity: hot ? 1 : hover || current || edge ? 0.34 : 0.75,
                          }}
                          onClick={(e) => {
                            setActive(l.id);
                            openPanel('edge', local(e));
                          }}
                        >
                          <path
                            d={line.path}
                            stroke="transparent"
                            strokeWidth={16 / view.k}
                            fill="none"
                            pointerEvents="stroke"
                          />
                          <path
                            d={line.path}
                            stroke="currentColor"
                            strokeWidth={hot ? 3 : 2}
                            fill="none"
                            markerEnd={l.arrow ? 'url(#' + marker + ')' : undefined}
                          />
                          {l.label && (
                            <text x={line.x} y={line.y} textAnchor="middle" pointerEvents="auto">
                              {l.label}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  {wire && boxes.has(wire.from) && (
                    <path
                      d={curve(boxes.get(wire.from)!, { ...wire.to, w: 0, h: 0 }).path}
                      stroke="var(--sc-accent)"
                      fill="none"
                      strokeWidth="3"
                      strokeDasharray="6 4"
                    />
                  )}
                </svg>
              )}
              {cards.map((c) => {
                const SymbolIcon = symbols[c.kind as keyof typeof symbols] ?? BookOpen;
                const b = boxes.get(c.id)!,
                  chosen = selected.includes(c.id),
                  mutable = !locked && !c.locked;
                const outside = !intersects(b, visible) && !chosen && c.id !== source;
                if (
                  outside &&
                  c.kind !== 'timer' &&
                  c.kind !== 'countdown' &&
                  c.kind !== 'whiteboard' &&
                  c.id !== activeEditor
                )
                  return null;
                return (
                  <section
                    key={c.id}
                    data-sc={c.id}
                    onBlurCapture={(e) => {
                      if (!e.currentTarget.contains(e.relatedTarget))
                        setActiveEditor((old) => (old === c.id ? '' : old));
                    }}
                    aria-label={c.title}
                    data-chosen={chosen || source === c.id}
                    data-related={related.has(c.id)}
                    data-moving={moving && preview.has(c.id)}
                    className="sc-card"
                    data-kind={c.kind}
                    style={{
                      left: b.x,
                      top: b.y,
                      width: b.w,
                      height: b.h,
                      zIndex:
                        (b.z ?? 0) +
                        (chosen ? 15000 : 0) +
                        (c.pinned ? 10000 : 0) +
                        (moving && preview.has(c.id) ? 20000 : 0),
                      transform:
                        mode === 'free' && c.kind === 'sticky'
                          ? `rotate(${c.rotation ?? 0}deg)`
                          : undefined,
                      borderColor: c.color || undefined,
                    }}
                    onPointerEnter={() => setHover(c.id)}
                    onPointerLeave={() => setHover('')}
                    onFocusCapture={(e) => {
                      setActiveEditor(c.id);
                      if (!chosen && !(e.target as Element).closest('[data-action]'))
                        setSelection(group(c.id));
                    }}
                  >
                    <header data-action="move">
                      <GripVertical size={16} />
                      {c.locked && <Lock size={14} />}
                      {c.pinned && <Pin size={14} />}
                      <Icon
                        label={(c.collapsed ? 'Expand ' : 'Collapse ') + c.title}
                        disabled={!mutable}
                        aria-expanded={!c.collapsed}
                        onClick={() => change([c.id], (v) => ({ ...v, collapsed: !v.collapsed }))}
                      >
                        {c.collapsed ? <ChevronRight /> : <ChevronDown />}
                      </Icon>
                      <span className="sc-symbol" aria-hidden>
                        <SymbolIcon size={16} />
                      </span>
                      <input
                        key={c.title}
                        aria-label={'Title of ' + c.title}
                        defaultValue={c.title}
                        title={c.title}
                        readOnly={readOnly || c.locked}
                        placeholder="Untitled"
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') e.currentTarget.value = c.title;
                          if (['Enter', 'Escape'].includes(e.key)) e.currentTarget.blur();
                        }}
                        onBlur={(e) => {
                          const title = e.currentTarget.value.trim() || c.title;
                          if (title !== c.title && !readOnly && !c.locked)
                            commit(
                              cards.map((v) => (v === c ? { ...v, title } : v)),
                              edges
                            );
                        }}
                      />
                      <Icon label={'Focus ' + c.title} onClick={() => focus(c.id)}>
                        <Maximize2 />
                      </Icon>
                      <Icon
                        label={'Actions for ' + c.title}
                        onClick={(e) => {
                          if (!chosen) setSelection(group(c.id));
                          openPanel('cards', local(e));
                        }}
                      >
                        <Ellipsis />
                      </Icon>
                    </header>
                    {!c.collapsed && <Body card={c} render={render} />}
                    {mutable &&
                      !c.collapsed &&
                      (compact ? ['s'] : ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']).map((s) => (
                        <span key={s} className={'sc-size sc-' + s} data-action={s} />
                      ))}
                    {mutable && (
                      <button
                        className="sc-port"
                        type="button"
                        aria-label={'Connect ' + c.title}
                        title="Drag to connect or select a destination"
                        data-action="link"
                        onClick={(e) => {
                          if (!e.detail) {
                            setSource(c.id);
                            openPanel('connections');
                          }
                        }}
                      >
                        <Link2 size={14} />
                      </button>
                    )}
                  </section>
                );
              })}
              {rect && <SelectionArea box={rect} />}
              {guides.x !== undefined && (
                <div
                  className="sc-guide"
                  style={{ left: guides.x, top: visible.y, height: visible.h, width: 1 / view.k }}
                />
              )}
              {guides.y !== undefined && (
                <div
                  className="sc-guide"
                  style={{ top: guides.y, left: visible.x, width: visible.w, height: 1 / view.k }}
                />
              )}
            </div>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent
          className={settings.motion === false ? 'animate-none!' : undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (document.activeElement === document.body)
              root.current?.focus({ preventScroll: true });
          }}
        >
          <ContextMenuLabel>
            {contextKind === 'cards'
              ? selected.length > 1
                ? selected.length + ' selected'
                : current?.title
              : 'Workspace'}
          </ContextMenuLabel>
          {contextKind && actions}
        </ContextMenuContent>
      </ContextMenu>
      {!compact && settings.minimap && cards.length > 0 && (
        <svg
          className="sc-map"
          viewBox={[mapBox.x, mapBox.y, mapBox.w, mapBox.h].join(' ')}
          onPointerDown={(e) => {
            const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
              e.currentTarget.getScreenCTM()!.inverse()
            );
            setView({ ...view, x: screen.x - p.x * view.k, y: screen.y - p.y * view.k });
          }}
        >
          {cards.map((c) => {
            const b = boxes.get(c.id)!;
            return (
              <rect
                key={c.id}
                x={b.x}
                y={b.y}
                width={b.w}
                height={b.h}
                fill={selected.includes(c.id) ? 'var(--sc-accent)' : 'var(--muted-foreground)'}
              />
            );
          })}
          <rect
            x={-view.x / view.k}
            y={-view.y / view.k}
            width={size.w / view.k}
            height={size.h / view.k}
            stroke="var(--sc-accent)"
            strokeWidth={mapBox.w / 90}
            fill="none"
          />
        </svg>
      )}
      <div className="sc-dock">
        {!compact && (
          <>
            <Icon
              label={selectTool ? 'Pan canvas' : 'Rectangle select'}
              aria-pressed={selectTool}
              onClick={() => setSelectTool(!selectTool)}
            >
              {selectTool ? <Hand /> : <MousePointerSquareDashed />}
            </Icon>
            <Icon label="Zoom out" onClick={() => zoom(view.k * 0.8)}>
              <Minus />
            </Icon>
            <button type="button" title="Reset zoom" onClick={() => zoom(1)}>
              {Math.round(view.k * 100)}%
            </button>
            <Icon label="Zoom in" onClick={() => zoom(view.k * 1.25)}>
              <Plus />
            </Icon>
            <Icon label="Fit all cards" onClick={fit}>
              <Scan />
            </Icon>
          </>
        )}
        <Icon label="Browse connections" onClick={() => openPanel('connections')}>
          <Link2 />
        </Icon>
        <Icon label="Workspace actions" onClick={() => openPanel('board')}>
          <Ellipsis />
        </Icon>
      </div>
      {source && !panel && (
        <button className="sc-hint" onClick={() => openPanel('connections')}>
          Choose a destination
        </button>
      )}
      {panel && (
        <div
          ref={popup}
          className={anchor ? 'sc-panel' : 'sc-panel sc-centered'}
          role="dialog"
          aria-label="Workspace actions"
          style={
            anchor
              ? { left: clamp(anchor.x, 6, size.w - 266), top: clamp(anchor.y, 6, size.h - 402) }
              : undefined
          }
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setPanel(undefined);
              setSource('');
              setActive('');
              root.current?.focus();
            }
          }}
        >
          <div>
            <strong>
              {panel === 'cards'
                ? selected.length + ' selected'
                : panel === 'board'
                  ? 'Workspace'
                  : panel === 'edge'
                    ? 'Relationship'
                    : 'Connections'}
            </strong>
            <Icon
              label="Close"
              autoFocus
              onClick={() => {
                setPanel(undefined);
                setSource('');
                setActive('');
                root.current?.focus();
              }}
            >
              <X />
            </Icon>
          </div>
          {!context && actions}
          {panel === 'connections' && (
            <>
              {!source && !links.length && <p>No connections yet</p>}
              {!source &&
                links.map((l) => (
                  <button
                    key={l.id}
                    onClick={() => {
                      setActive(l.id);
                      openPanel('edge');
                    }}
                  >
                    <Link2 className="mr-2 inline size-4" />
                    {byId.get(l.from)?.title} {l.arrow ? '→' : '—'} {byId.get(l.to)?.title}{' '}
                    {l.label}
                  </button>
                ))}
              {!locked && (source || current) && (
                <>
                  <strong>Connect to</strong>
                  {cards
                    .filter((c) => c.id !== (source || current?.id))
                    .map((c) => (
                      <button key={c.id} onClick={() => connect(source || current!.id, c.id)}>
                        <Link2 className="mr-2 inline size-4" />
                        {c.title}
                      </button>
                    ))}
                </>
              )}
            </>
          )}
          {panel === 'edge' && edge && (
            <>
              {[edge.from, edge.to].map((id) => (
                <button key={id} onClick={() => focus(id)}>
                  <Maximize2 className="mr-2 inline size-4" />
                  Open {byId.get(id)?.title}
                </button>
              ))}
              <input
                aria-label="Relationship label"
                placeholder="Relationship label"
                disabled={locked}
                key={edge.id}
                defaultValue={edge.label}
                onBlur={(e) => {
                  if (e.target.value !== edge.label) edit({ label: e.target.value });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                }}
              />
              <label>
                Color{' '}
                <ColorPicker
                  disabled={locked}
                  value={edge.color || '#6366f1'}
                  onChange={(next) => edit({ color: next })}
                />
              </label>
              <label>
                Directional arrow{' '}
                <SelectionBox
                  disabled={locked}
                  checked={!!edge.arrow}
                  onChange={(next) => edit({ arrow: next })}
                />
              </label>
              {!locked && (
                <button type="button" onClick={() => edit()}>
                  <X className="mr-2 inline size-4" />
                  Remove connection
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
