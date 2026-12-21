'use client';

import { useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  ArrowUpRight,
  Circle,
  Eraser,
  Highlighter,
  ImagePlus,
  Minus,
  MousePointer2,
  Pencil,
  PenLine,
  PenTool,
  Redo2,
  Square,
  Type,
  Undo2,
} from 'lucide-react';

import { uid, type WidgetProps } from '@/lib/spaces/model';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';

import { ColorPicker, Range } from './Controls';

const tools = {
  Pen: PenTool,
  Pencil,
  Marker: PenLine,
  Highlighter,
  Eraser,
  Line: Minus,
  Arrow: ArrowUpRight,
  Rectangle: Square,
  Ellipse: Circle,
  Text: Type,
  Select: MousePointer2,
};
type Tool = keyof typeof tools;
type Item = {
  id: string;
  kind: Tool | 'Image';
  x: number;
  y: number;
  s: number;
  pts: number[];
  color: string;
  width: number;
  alpha: number;
  content: string;
};
type Gesture = {
  id: number;
  start: DOMPoint;
  item: Item;
  move: boolean;
  erase: boolean;
  next: Item[];
};
const small = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 100000;
function valid(i: Item) {
  return (
    i &&
    typeof i.id === 'string' &&
    typeof i.kind === 'string' &&
    (Object.hasOwn(tools, i.kind) || i.kind === 'Image') &&
    [i.x, i.y, i.s, i.width, i.alpha].every(small) &&
    typeof i.color === 'string' &&
    /^#[a-f0-9]{6}$/i.test(i.color) &&
    Array.isArray(i.pts) &&
    i.pts.length >= 4 &&
    i.pts.length % 2 === 0 &&
    i.pts.every(small) &&
    typeof i.content === 'string' &&
    (i.kind !== 'Image' || /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(i.content))
  );
}
function shape(i: Item) {
  const { pts: p, kind, width: w } = i;
  const x = p[2],
    y = p[3];
  const rect = { x: Math.min(0, x), y: Math.min(0, y), width: Math.abs(x), height: Math.abs(y) };
  switch (kind) {
    case 'Image':
      return <image href={i.content} {...rect} />;
    case 'Text':
      return (
        <text stroke="none" fill={i.color} fontFamily="sans-serif" fontSize={16 + w * 2}>
          {i.content}
        </text>
      );
    case 'Ellipse':
      return <ellipse cx={x / 2} cy={y / 2} rx={rect.width / 2} ry={rect.height / 2} />;
    case 'Rectangle':
      return <rect {...rect} />;
    case 'Arrow': {
      const angle = (Math.atan2(y, x) * 180) / Math.PI,
        l = 12 + w * 2;
      return (
        <>
          <line x2={x} y2={y} />
          <path
            transform={'translate(' + x + ' ' + y + ') rotate(' + angle + ')'}
            d={'M-' + l + ' ' + l / 2 + ' L0 0 L-' + l + ' -' + l / 2}
          />
        </>
      );
    }
    default:
      return (
        <polyline
          points={p.join(' ')}
          strokeLinecap={kind === 'Highlighter' ? 'square' : 'round'}
        />
      );
  }
}
function canvas(width: number, height: number) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, width, height);
  return ctx;
}
async function exportImage(svg: SVGSVGElement) {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.removeAttribute('class');
  copy.setAttribute('width', '2000');
  copy.setAttribute('height', '1200');
  copy.querySelectorAll('g').forEach((g) => g.removeAttribute('style'));
  const url = URL.createObjectURL(
    new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' })
  );
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const ctx = canvas(2000, 1200);
    ctx.drawImage(img, 0, 0);
    const a = document.createElement('a');
    a.download = 'whiteboard.png';
    a.href = ctx.canvas.toDataURL();
    a.click();
  } finally {
    URL.revokeObjectURL(url);
  }
}
function encode(items: Item[]) {
  return { items: items.map((i) => ({ ...i, pts: i.pts.join(',') })) };
}
export default function Whiteboard(p: WidgetProps) {
  if (p.shared) return <p>Private whiteboard</p>;
  return <Drawing key={p.card.id} {...p} />;
}
function Drawing({ card, update, readOnly }: WidgetProps) {
  const raw = card.data?.items;
  const items: Item[] = useMemo(
    () =>
      Array.isArray(raw)
        ? raw
            .map((i) =>
              typeof i?.pts === 'string' ? { ...i, pts: i.pts.split(',').map(Number) } : i
            )
            .filter(valid)
        : [],
    [raw]
  );
  const [label, setLabel] = useState<Item>();
  const [draft, setDraft] = useState<Item[]>();
  const [past, setPast] = useState<Item[][]>([]);
  const [future, setFuture] = useState<Item[][]>([]);
  const [tool, setTool] = useState<Tool>('Pen');
  const [color, setColor] = useState('#2256ce');
  const [width, setWidth] = useState(5);
  const [alpha, setAlpha] = useState(1);
  const [selected, select] = useState('');
  const [full, setFull] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const svg = useRef<SVGSVGElement>(null);

  const input = useRef<HTMLInputElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const active = items.find((i) => i.id === selected);
  function save(next: Item[], direction = 0) {
    if (readOnly) return false;
    const data = encode(next);
    if (
      new TextEncoder().encode(JSON.stringify(data)).length > 500000 ||
      next.length > 2500 ||
      !next.every(valid)
    ) {
      setError(
        'Drawing limit reached (500 KB or 2,500 objects). Remove an object or try a smaller image.'
      );
      return false;
    }
    setError('');
    setPast(direction < 0 ? past.slice(0, -1) : [...past.slice(-39), items]);
    setFuture(direction > 0 ? future.slice(0, -1) : direction < 0 ? [...future, items] : []);
    update({ data });
    return true;
  }
  function change(patch: Partial<Item>) {
    save(items.map((i) => (i === active ? { ...i, ...patch } : i)));
  }
  function point(e: PointerEvent<SVGSVGElement>) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      e.currentTarget.getScreenCTM()!.inverse()
    );
    return new DOMPoint(Math.round(p.x), Math.round(p.y));
  }
  function create(kind: Item['kind'], x: number, y: number): Item {
    return { kind, x, y, id: uid(), color, width, alpha, s: 1, pts: [0, 0, 0.1, 0.1], content: '' };
  }
  function hit(target: Element | null) {
    return target?.closest('[data-object]')?.getAttribute('data-object') || '';
  }
  function down(e: PointerEvent<SVGSVGElement>) {
    if (readOnly || loading || gesture.current || e.button !== 0) return;
    const start = point(e);
    const move = tool === 'Select',
      erase = tool === 'Eraser';
    const id = hit(e.target as Element);
    select(move ? id : '');
    const item = move ? items.find((i) => i.id === id) : create(tool, start.x, start.y);
    if (!item) return;
    if (tool === 'Text') {
      setLabel(item);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const next = move ? items : erase ? items.filter((i) => i.id !== id) : [...items, item];
    gesture.current = { id: e.pointerId, start, item, move, erase, next };
    setDraft(next);
  }
  function drag(e: PointerEvent<SVGSVGElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const { item, start } = g,
      p = point(e),
      x = p.x - start.x,
      y = p.y - start.y;
    if (g.erase) {
      const id = hit(document.elementFromPoint(e.clientX, e.clientY));
      if (!id) return;
      g.next = g.next.filter((i) => i.id !== id);
    } else if (g.move) {
      g.next = items.map((i) => (i.id === item.id ? { ...item, x: item.x + x, y: item.y + y } : i));
    } else {
      const free = ['Pencil', 'Pen', 'Marker', 'Highlighter'].includes(item.kind);
      if (item.pts.length > 100000) return;
      item.pts = free ? [...item.pts, x, y] : [0, 0, x, y];
      g.next = [...items, { ...item }];
    }
    setDraft(g.next);
  }
  function finish(e: PointerEvent<SVGSVGElement>, cancel = false) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    gesture.current = null;
    setDraft(undefined);
    if (!cancel && g.next !== items && (!g.erase || g.next.length !== items.length)) save(g.next);
  }
  async function insert(file: File) {
    if (!['image/jpeg', 'image/webp', 'image/png'].includes(file.type) || file.size > 8000000) {
      setError('Choose a JPEG, PNG or WebP up to 8 MB.');
      return;
    }
    setLoading(true);
    try {
      const image = await createImageBitmap(file);
      try {
        const ratio = Math.min(1, 1000 / image.width, 700 / image.height);
        const ctx = canvas(
          Math.max(1, Math.round(image.width * ratio)),
          Math.max(1, Math.round(image.height * ratio))
        );
        ctx.drawImage(image, 0, 0, ctx.canvas.width, ctx.canvas.height);
        const w = ctx.canvas.width / 2,
          h = ctx.canvas.height / 2;
        const item = {
          ...create('Image', 500 - w / 2, 300 - h / 2),
          alpha: 1,
          pts: [0, 0, w, h],
          content: ctx.canvas.toDataURL('image/jpeg', 0.75),
        };
        if (save([...items, item])) {
          select(item.id);
          setTool('Select');
        }
      } finally {
        image.close();
      }
    } catch {
      setError('Could not read this image.');
    } finally {
      setLoading(false);
    }
  }

  const editor = (
    <div
      className={'flex min-w-0 flex-col gap-2 text-sm ' + (full ? 'h-full' : '')}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <fieldset
        disabled={loading || !!draft}
        className="[&_button]:bg-muted [&_button]:hover:bg-accent [&_button[aria-pressed=true]]:bg-primary [&_button[aria-pressed=true]]:text-primary-foreground flex min-w-0 flex-wrap items-center gap-1 [&_button]:flex [&_button]:min-h-9 [&_button]:min-w-9 [&_button]:items-center [&_button]:justify-center [&_button]:rounded-lg [&_button]:px-2 [&_button]:disabled:opacity-40"
      >
        {!readOnly && (
          <>
            {Object.entries(tools).map(([name, Icon]) => (
              <button
                type="button"
                key={name}
                title={name}
                aria-label={name}
                aria-pressed={name === tool}
                onClick={() => {
                  setTool(name as Tool);
                  select('');
                  setWidth(
                    name === 'Highlighter' ? 30 : name === 'Marker' ? 14 : name === 'Pencil' ? 2 : 5
                  );
                  setAlpha(name === 'Highlighter' ? 0.32 : name === 'Pencil' ? 0.68 : 1);
                  if (name === 'Highlighter') setColor('#facc15');
                  else if (color === '#facc15') setColor('#2256ce');
                }}
              >
                <Icon size={17} />
              </button>
            ))}
            <input
              hidden
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void insert(f);
              }}
            />
            <button
              type="button"
              aria-label="Insert image"
              title="Insert image"
              onClick={() => input.current?.click()}
            >
              <ImagePlus size={18} />
            </button>
            <button
              type="button"
              aria-label="Undo"
              title="Undo"
              disabled={!past.length}
              onClick={() => save(past[past.length - 1], -1)}
            >
              <Undo2 size={18} />
            </button>
            <button
              type="button"
              aria-label="Redo"
              title="Redo"
              disabled={!future.length}
              onClick={() => save(future[future.length - 1], 1)}
            >
              <Redo2 size={18} />
            </button>
            {tool !== 'Eraser' && tool !== 'Select' && (
              <>
                <ColorPicker
                  aria-label="Ink color"

                  value={color}
                  onChange={(next) => setColor(next)}
                />
                <label className="flex items-center gap-1">
                  Size{' '}
                  <Range
                    label="Stroke width"
                    className="w-20"

                    min={1}
                    max={60}
                    value={width}
                    onChange={(next) => setWidth(next)}
                  />
                  {width}
                </label>
                <label className="flex items-center gap-1">
                  Opacity{' '}
                  <Range
                    label="Opacity"
                    className="w-20"

                    min={0.05}
                    step={0.01}
                    max={1}
                    value={alpha}
                    onChange={(next) => setAlpha(next)}
                  />
                  {Math.round(alpha * 100)}%
                </label>
              </>
            )}
            {active && (
              <>
                <button type="button" onClick={() => change({ s: Math.max(0.1, active.s / 1.2) })}>
                  Smaller
                </button>
                <button type="button" onClick={() => change({ s: Math.min(10, active.s * 1.2) })}>
                  Larger
                </button>
                {active.kind === 'Text' && (
                  <button
                    type="button"
                    onClick={() => {
                      setLabel(active);
                    }}
                  >
                    Edit text
                  </button>
                )}
                <button type="button" onClick={() => save(items.filter((i) => i !== active))}>
                  Remove
                </button>
              </>
            )}
          </>
        )}
        <button
          type="button"
          onClick={() => exportImage(svg.current!).catch(() => setError('Could not export image.'))}
        >
          Save PNG
        </button>
        <button
          type="button"
          onClick={() => {
            setFull(!full);
          }}
        >
          {full ? 'Exit fullscreen' : 'Fullscreen'}
        </button>
      </fieldset>
      {error && <span role="alert">{error}</span>}
      {label && (
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const content = label.content?.trim();
            if (!content) return;
            const next = { ...label, content };
            save(
              items.some((i) => i.id === label.id)
                ? items.map((i) => (i.id === label.id ? next : i))
                : [...items, next]
            );
            setLabel(undefined);
          }}
        >
          <input
            autoFocus
            aria-label="Drawing text"
            className="min-w-0 flex-1 rounded-md border p-1"
            maxLength={500}
            placeholder="Drawing text"
            value={label.content ?? ''}
            onChange={(e) => setLabel({ ...label, content: e.target.value })}
          />
          <button type="submit">Apply</button>
          <button type="button" onClick={() => setLabel(undefined)}>
            Cancel
          </button>
        </form>
      )}
      <svg
        ref={svg}
        aria-label="Drawing surface"
        viewBox="0 0 1000 600"
        className={
          'ring-border w-full shrink-0 rounded-lg bg-white ring-1 select-none ' +
          (full ? 'min-h-40 flex-1 ' : 'aspect-5/3 ') +
          (readOnly ? '' : 'cursor-crosshair touch-none')
        }
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={(e) => finish(e)}
        onLostPointerCapture={(e) => finish(e, true)}
        onPointerCancel={(e) => finish(e, true)}
      >
        {(draft ?? items).map((i) => (
          <g
            key={i.id}
            data-object={i.id}
            transform={'translate(' + i.x + ' ' + i.y + ') scale(' + i.s + ')'}
            stroke={i.color}
            fill="none"
            strokeWidth={i.width}
            strokeLinejoin="round"
            opacity={i.alpha}
            style={selected === i.id ? { filter: 'drop-shadow(0 0 6px #1577ff)' } : undefined}
          >
            {shape(i)}
          </g>
        ))}
      </svg>
    </div>
  );
  return (
    <>
      {!full && editor}
      <Dialog
        open={full}
        onOpenChange={(open) => {
          if (!open) {
            gesture.current = null;
            setDraft(undefined);
            setFull(false);
          }
        }}
      >
        <DialogContent
          aria-describedby={undefined}
          className="h-dvh max-h-dvh w-screen max-w-none rounded-none p-3 pr-12 sm:pr-12"
        >
          <DialogTitle className="sr-only">Fullscreen whiteboard</DialogTitle>
          {full && editor}
        </DialogContent>
      </Dialog>
    </>
  );
}
