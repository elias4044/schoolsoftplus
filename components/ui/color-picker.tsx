'use client';

import { useId, useState, type PointerEvent } from 'react';
import { Check } from 'lucide-react';
import { Slider } from 'radix-ui';

import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

// ReUI popover pattern, constrained to the opaque hex format accepted by Spaces.
const presets = [
  '#f87171',
  '#fb923c',
  '#facc15',
  '#84cc16',
  '#10b981',
  '#14b8a6',
  '#06b6d4',
  '#38bdf8',
  '#3b82f6',
  '#6366f1',
  '#a78bfa',
  '#d946ef',
  '#ec4899',
  '#f43f5e',
  '#92400e',
  '#111827',
  '#475569',
  '#94a3b8',
  '#e2e8f0',
  '#ffffff',
];
type HSV = { h: number; s: number; v: number };
function parse(hex: string): HSV {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const v = Math.max(r, g, b),
    delta = v - Math.min(r, g, b);
  const sector = !delta
    ? 0
    : v === r
      ? (g - b) / delta
      : v === g
        ? (b - r) / delta + 2
        : (r - g) / delta + 4;
  return { h: (sector * 60 + 360) % 360, s: v ? delta / v : 0, v };
}
function format({ h, s, v }: HSV) {
  function channel(offset: number) {
    const k = (offset + h / 60) % 6;
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))))
      .toString(16)
      .padStart(2, '0');
  }
  return '#' + channel(5) + channel(3) + channel(1);
}
export function ColorPicker({
  value,
  onChange,
  disabled,
  'aria-label': label = 'Color',
}: {
  value: string;
  onChange: (s: string) => void;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  const help = useId();
  const [hsv, setHSV] = useState(() => parse(value));
  const [draft, set] = useState(value);
  function update(next: HSV) {
    setHSV(next);
    const hex = format(next);
    set(hex);
    if (hex !== value.toLowerCase()) onChange(hex);
  }
  function pick(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const unit = (x: number) => Math.max(0, Math.min(1, x));
    update({
      ...hsv,
      s: unit((e.clientX - r.left) / r.width),
      v: unit(1 - (e.clientY - r.top) / r.height),
    });
  }
  const { h, s, v } = hsv;
  return (
    <Popover
      onOpenChange={(open) => {
        if (open) {
          set(value);
          setHSV(parse(value));
        }
      }}
    >
      <PopoverTrigger
        type="button"
        disabled={disabled}
        aria-label={label}
        className="border-background ring-border focus-visible:ring-brand size-8 shrink-0 cursor-pointer rounded-full border-4 shadow ring-1 hover:ring-2"
        style={{ backgroundColor: value }}
      />
      <PopoverContent aria-label={label + ' picker'} className="w-68 space-y-3">
        <span className="sr-only" id={help}>
          Left and right change saturation. Up and down change brightness.
        </span>
        <div
          className="relative h-32 cursor-crosshair touch-none rounded-lg outline-offset-2"
          role="slider"
          aria-label="Saturation and brightness"
          aria-valuenow={Math.round(s * 100)}
          aria-valuetext={
            Math.round(s * 100) + '% saturation, ' + Math.round(v * 100) + '% brightness'
          }
          aria-describedby={help}
          tabIndex={0}
          style={{
            background:
              'linear-gradient(transparent,black),linear-gradient(to right,white,transparent),hsl(' +
              h +
              ' 100% 50%)',
          }}
          onPointerDown={(e) => {
            if (e.button === 0) {
              e.currentTarget.setPointerCapture(e.pointerId);
              pick(e);
            }
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e);
          }}
          onKeyDown={(e) => {
            if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
            e.preventDefault();
            e.stopPropagation();
            const change = (x: number, positive: string, negative: string) =>
              Math.max(
                0,
                Math.min(
                  1,
                  x +
                    (e.shiftKey ? 0.1 : 0.01) *
                      (e.key === positive ? 1 : e.key === negative ? -1 : 0)
                )
              );
            update({
              h,
              s: change(s, 'ArrowRight', 'ArrowLeft'),
              v: change(v, 'ArrowUp', 'ArrowDown'),
            });
          }}
        >
          <span
            className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ring-1 ring-black/30"
            style={{ left: s * 100 + '%', top: (1 - v) * 100 + '%', backgroundColor: format(hsv) }}
          />
        </div>
        <Slider.Root
          min={0}
          max={360}
          value={[h]}
          onValueChange={([next]) => update({ ...hsv, h: next })}
          className="relative flex h-6 cursor-pointer touch-none items-center"
        >
          <Slider.Track
            className="h-3 flex-1 rounded-full"
            style={{
              background: 'linear-gradient(to right,red,yellow,lime,cyan,blue,magenta,red)',
            }}
          />
          <Slider.Thumb
            aria-label="Hue"
            className="block size-4 rounded-full border-2 border-white shadow ring-1 ring-black/30"
            style={{ backgroundColor: 'hsl(' + h + ' 100% 50%)' }}
          />
        </Slider.Root>
        <div className="flex items-center gap-2">
          <span className="size-8 shrink-0 rounded-lg border" style={{ backgroundColor: value }} />
          <Input
            aria-label="Hex color"
            className="font-mono"
            maxLength={7}
            value={draft}
            onBlur={() => set(value)}
            onChange={(e) => {
              const hex = e.target.value;
              set(hex);
              if (/^#?[0-9a-f]{6}$/i.test(hex))
                update(parse(hex.startsWith('#') ? hex : '#' + hex));
            }}
          />
        </div>
        <div className="grid grid-cols-5 gap-2">
          {presets.map((color) => (
            <button
              type="button"
              key={color}
              aria-label={color}
              aria-pressed={color === value.toLowerCase()}
              className="grid h-7 cursor-pointer place-items-center rounded-lg border hover:scale-110 motion-safe:transition-transform"
              style={{ backgroundColor: color }}
              onClick={() => update(parse(color))}
            >
              {color === value.toLowerCase() && (
                <Check className="size-4 text-white drop-shadow-md" />
              )}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
