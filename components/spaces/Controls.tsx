'use client';

import { useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Upload } from 'lucide-react';
import { Checkbox, Collapsible, Slider } from 'radix-ui';

import { localDateKey } from '@/lib/schedule-utils';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import './controls.css';

export function Reveal({
  title,
  children,
  className,
  defaultOpen,
  open,
  onOpenChange,
  'aria-label': label,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (value: boolean) => void;
  'aria-label'?: string;
}) {
  return (
    <Collapsible.Root
      className={cn('min-w-0', className)}
      defaultOpen={defaultOpen}
      open={open}
      onOpenChange={onOpenChange}
    >
      <Collapsible.Trigger
        type="button"
        aria-label={label}
        className="group/sp hover:text-brand-strong focus-visible:ring-ring bg-muted/40 hover:bg-muted data-[state=open]:bg-brand-dim flex min-h-10 w-full cursor-pointer items-center justify-start gap-2 rounded-lg px-2.5 py-1 text-left text-sm font-medium focus-visible:ring-2 motion-safe:transition-colors"
      >
        <span className="min-w-0 wrap-anywhere">{title}</span>
        <ChevronDown className="text-muted-foreground size-4 shrink-0 group-data-[state=open]/sp:rotate-180 motion-safe:transition-transform" />
      </Collapsible.Trigger>
      <Collapsible.Content className="sp-disclosure">
        <div className="grid min-w-0 grid-cols-1 gap-2 py-2">{children}</div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

export function SelectionBox({
  checked,
  onChange,
  ...props
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  return (
    <Checkbox.Root
      {...props}
      type="button"
      checked={checked}
      onCheckedChange={(v) => onChange(v === true)}
      className="sp-check border-muted-foreground/50 bg-background text-primary-foreground focus-visible:ring-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary inline-grid size-5 shrink-0 place-items-center rounded-md border shadow-sm outline-none focus-visible:ring-2 disabled:opacity-50 motion-safe:transition-colors"
    >
      <Checkbox.Indicator>
        <Check className="size-4 stroke-3" />
      </Checkbox.Indicator>
    </Checkbox.Root>
  );
}

export function SelectionArea({ box }: { box: { x: number; y: number; w: number; h: number } }) {
  return (
    <div
      aria-hidden
      className="sc-rect"
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
    />
  );
}

export function AnswerReveal({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="sp-appear bg-card rounded-xl p-4 text-base whitespace-pre-wrap">
      {children}
    </div>
  );
}

export function Selection<T extends string>({
  options,
  value,
  onChange,
  label,
  className,
  disabled = false,
  animate = true,
}: {
  options: readonly { value: T; label: string; icon?: typeof Check }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  className?: string;
  disabled?: boolean;
  animate?: boolean;
}) {
  const id = useId(),
    reduced = useReducedMotion();
  return (
    <div role="group" aria-label={label} className={cn('sp-options', className)}>
      {options.map(({ value: v, label: title, icon: Icon }) => (
        <button
          type="button"
          key={v}
          title={title}
          aria-label={title}
          disabled={disabled}
          aria-pressed={value === v}
          onClick={() => onChange(v)}
        >
          {value === v && (
            <motion.i
              aria-hidden
              initial={false}
              layoutId={reduced || !animate ? undefined : id}
              transition={{ type: 'spring', stiffness: 480, damping: 38 }}
            />
          )}
          {Icon && <Icon aria-hidden size={16} />}
          <span>{title}</span>
        </button>
      ))}
    </div>
  );
}

export function Meter({
  value,
  max,
  className,
  'aria-label': label = 'Progress',
}: {
  value: number;
  max: number;
  className?: string;
  'aria-label'?: string;
}) {
  const pct = Math.min(100, Math.max(0, max ? (value / max) * 100 : 0));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      className={cn('bg-muted h-2 overflow-hidden rounded-full', className)}
    >
      <div
        className="bg-brand h-full origin-left rounded-full motion-safe:transition-transform motion-safe:duration-300"
        style={{ transform: 'scaleX(' + pct / 100 + ')' }}
      />
    </div>
  );
}

export function Range({
  value,
  min,
  max,
  step = 1,
  className,
  onChange,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  className?: string;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <Slider.Root
      min={min}
      max={max}
      step={step}
      value={[value]}
      onValueChange={([n]) => onChange(n)}
      className={cn('relative flex h-9 w-36 touch-none items-center select-none', className)}
    >
      <Slider.Track className="bg-muted relative h-1.5 flex-1 rounded-full">
        <Slider.Range className="bg-brand absolute h-full rounded-full" />
      </Slider.Track>
      <Slider.Thumb
        aria-label={label}
        className="border-brand bg-background focus-visible:ring-ring block size-4 rounded-full border-2 shadow hover:scale-110 focus-visible:ring-2 active:scale-125 motion-safe:transition-transform"
      />
    </Slider.Root>
  );
}

export { ColorPicker } from '@/components/ui/color-picker';

export function UploadButton({
  accept,
  onChange,
  label = 'Choose file',
}: {
  accept: string;
  onChange: ComponentProps<'input'>['onChange'];
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => input.current?.click()}>
        <Upload />
        {label}
      </Button>
      <input
        type="file"
        ref={input}
        hidden
        accept={accept}
        onChange={(e) => {
          onChange?.(e);
          e.target.value = '';
        }}
      />
    </>
  );
}

export function DateField({
  value,
  onChange,
  withTime,
  disabled,
  'aria-label': label = 'Date',
}: {
  value: string;
  onChange: (v: string) => void;
  withTime?: boolean;
  disabled?: boolean;
  'aria-label'?: string;
}) {
  const [open, show] = useState(false);
  const [date, time = '09:00'] = value.split('T');
  const today = new Date();
  const selected = new Date(date + 'T12:00:00');
  const valid = Number.isFinite(selected.getTime());
  const [month, move] = useState(valid ? selected : today);
  const y = month.getFullYear(),
    m = month.getMonth();
  const offset = (new Date(y, m, 1).getDay() + 6) % 7;
  const [hour, minute] = time.split(':');
  function choose(d: string) {
    onChange(d && withTime ? d + 'T' + time : d);
    if (!withTime || !d) show(false);
  }
  function clock(part: string, n: number, total: number) {
    return (
      <Select
        value={part}
        onValueChange={(v) =>
          onChange((date || localDateKey(today)) + 'T' + (n ? hour + ':' + v : v + ':' + minute))
        }
      >
        <SelectTrigger aria-label={n ? 'Minute' : 'Hour'} className="min-h-9 w-20">
          <SelectValue />
        </SelectTrigger>
        <SelectContent position="popper" className="max-h-48">
          {Array.from({ length: total }, (_, i) => String(i).padStart(2, '0')).map((v) => (
            <SelectItem key={v} value={v}>
              {v}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        if (v) move(valid ? selected : today);
        show(v);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          disabled={disabled}
          type="button"
          variant="outline"
          aria-label={label}
          className="max-w-full justify-start text-sm"
        >
          <CalendarDays />
          {valid
            ? selected.toLocaleDateString(undefined, {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              }) + (withTime ? ' · ' + time : '')
            : label}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-76 p-3 text-sm">
        <div className="flex items-center justify-between font-semibold">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Previous month"
            onClick={() => move(new Date(y, m - 1, 1))}
          >
            <ChevronLeft />
          </Button>
          <span aria-live="polite">
            {month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
          </span>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Next month"
            onClick={() => move(new Date(y, m + 1, 1))}
          >
            <ChevronRight />
          </Button>
        </div>
        <div key={y + '-' + m} className="sp-appear grid grid-cols-7 text-center">
          {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((day) => (
            <span key={day} className="text-muted-foreground py-2 text-xs">
              {day}
            </span>
          ))}
          {Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => {
            const key = localDateKey(new Date(y, m, i + 1));
            return (
              <button
                key={key}
                type="button"
                aria-label={key}
                aria-pressed={date === key}
                style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
                className={cn(
                  'hover:bg-muted aria-pressed:bg-primary aria-pressed:text-primary-foreground aspect-square rounded-lg',
                  key === localDateKey(today) && 'ring-brand ring-1 ring-inset'
                )}
                onClick={() => choose(key)}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
        {withTime && (
          <div className="mt-2 flex items-center justify-center gap-1 border-t pt-2">
            {clock(hour, 0, 24)}:{clock(minute, 1, 60)}
          </div>
        )}
        <div className="mt-2 flex justify-between">
          <Button type="button" size="sm" variant="ghost" onClick={() => choose('')}>
            Clear
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => choose(localDateKey(today))}
          >
            Today
          </Button>
          {withTime && (
            <Button size="sm" type="button" onClick={() => show(false)}>
              Done
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
