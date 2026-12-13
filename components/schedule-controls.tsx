'use client';

import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CalendarDays, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { Checkbox } from 'radix-ui';

import { offsetDay } from '@/lib/schedule-calendar';
import { localDateKey } from '@/lib/schedule-utils';
import { cn } from '@/lib/utils';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function ScheduleCheck({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange?: (value: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <Checkbox.Root
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onCheckedChange={(v) => onChange?.(v === true)}
      className="border-input focus-visible:ring-ring data-[state=checked]:border-brand data-[state=checked]:bg-brand data-[state=checked]:text-brand-foreground grid size-4.5 shrink-0 place-items-center rounded-md border transition-[background-color,border-color,scale] focus-visible:ring-2 enabled:active:scale-90 motion-reduce:transition-none"
    >
      <Checkbox.Indicator className="animate-in zoom-in-50 fade-in duration-150 motion-reduce:animate-none">
        <Check className="size-3.5" strokeWidth={3} />
      </Checkbox.Indicator>
    </Checkbox.Root>
  );
}

type Option = { value: string; label: string; disabled?: boolean };
export function ScheduleSelect({
  label,
  value,
  onChange,
  options,
  placeholder,
  compact,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  compact?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger
        aria-label={label}
        className={cn(
          'hover:bg-overlay-hover h-10 min-h-10 min-w-0 gap-1 rounded-lg text-sm transition-colors [&>svg]:shrink-0 [&>svg]:transition-transform data-[state=open]:[&>svg]:rotate-180 motion-reduce:[&>svg]:transition-none',
          compact &&
            'justify-center gap-0 border-0 bg-transparent px-1 tabular-nums focus:ring-offset-0 [&>svg]:size-3'
        )}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="z-[70] max-h-[min(18rem,var(--radix-select-content-available-height))]">
        {options.map((o) => (
          <SelectItem
            key={o.value}
            value={o.value}
            disabled={o.disabled}
            className="data-[state=checked]:bg-brand-soft min-h-9 max-w-sm break-words"
          >
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function ScheduleConfirm({
  title,
  message,
  action,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  action: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog
      open
      onOpenChange={(v) => {
        if (!v) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={onConfirm}>
            {action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function Reveal({
  show,
  children,
  className,
}: {
  show: boolean;
  children: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          className={cn('min-w-0', className)}
          initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
          animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
          exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
          transition={{ duration: reduced ? 0 : 0.18, ease: [0.2, 0.8, 0.2, 1] }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function numbers(count: number) {
  return Array.from({ length: count }, (_, i) => {
    const label = String(i).padStart(2, '0');
    return { value: label, label };
  });
}
const hours = numbers(24),
  minutes = numbers(60);
export function ScheduleTime({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const [hour, minute] = value.split(':');
  return (
    <div className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      <div
        role="group"
        aria-label={label}
        className="border-input bg-background grid grid-cols-[1fr_auto_1fr] items-center rounded-lg border"
      >
        <ScheduleSelect
          compact
          label={label + ' hour'}
          value={hour}
          options={hours}
          onChange={(h) => onChange(h + ':' + minute)}
        />
        <span aria-hidden className="text-muted-foreground">
          :
        </span>
        <ScheduleSelect
          compact
          label={label + ' minute'}
          value={minute}
          options={minutes}
          onChange={(m) => onChange(hour + ':' + m)}
        />
      </div>
    </div>
  );
}

const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' });
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short' });
const months = Array.from({ length: 12 }, (_, i) => ({
  value: String(i),
  label: monthName.format(new Date(2026, i, 1)),
}));
const asDate = (key: string) => new Date(key + 'T12:00:00');
function shiftMonth(day: string, amount: number) {
  const d = asDate(day);
  const wanted = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + amount);
  d.setDate(Math.min(wanted, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return localDateKey(d);
}
export function ScheduleDate({
  label,
  value,
  min = '2000-01-01',
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  onChange: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(value);
  const active = useRef<HTMLButtonElement>(null);
  const today = localDateKey(new Date());
  const first = cursor.slice(0, 7) + '-01';
  const month = asDate(first).getMonth();
  const year = asDate(first).getFullYear();
  const lowerYear = Math.max(year - 10, asDate(min).getFullYear());
  const start = offsetDay(first, -((asDate(first).getDay() + 6) % 7));
  function choose(day: string) {
    onChange(day);
    setOpen(false);
  }
  function move(next: string, focus = false) {
    setCursor(next < min ? min : next);
    if (focus) requestAnimationFrame(() => active.current?.focus());
  }
  function navigate(e: KeyboardEvent<HTMLButtonElement>, day: string) {
    const dow = (asDate(day).getDay() + 6) % 7;
    const delta: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -dow,
      End: 6 - dow,
    };
    if (e.key in delta) move(offsetDay(day, delta[e.key]), true);
    else if (e.key === 'PageUp' || e.key === 'PageDown')
      move(shiftMonth(day, (e.key === 'PageUp' ? -1 : 1) * (e.shiftKey ? 12 : 1)), true);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  return (
    <div className="grid min-w-0 gap-1.5 text-sm font-medium">
      {label}
      <Popover
        open={open}
        onOpenChange={(v) => {
          if (v) move(value);
          setOpen(v);
        }}
      >
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            aria-label={label + ', ' + shortDate.format(asDate(value))}
            className="h-10 min-w-0 justify-start gap-1.5 rounded-lg px-2 text-xs font-normal sm:px-3 sm:text-sm"
          >
            <CalendarDays className="text-muted-foreground size-4 shrink-0" />
            <span className="truncate">{shortDate.format(asDate(value))}</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          aria-label={label}
          className="z-[65] w-[19rem] p-3"
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            active.current?.focus();
          }}
        >
          <div className="mb-2 flex items-center justify-between">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="Previous month"
              disabled={first <= min}
              onClick={() => move(shiftMonth(cursor, -1))}
            >
              <ChevronLeft />
            </Button>
            <div className="grid grid-cols-2 gap-1">
              <ScheduleSelect
                compact
                label="Month"
                value={String(month)}
                onChange={(v) => move(shiftMonth(cursor, Number(v) - month))}
                options={months.map((m) => ({
                  ...m,
                  disabled:
                    year === asDate(min).getFullYear() && Number(m.value) < asDate(min).getMonth(),
                }))}
              />
              <ScheduleSelect
                compact
                label="Year"
                value={String(year)}
                onChange={(v) => move(shiftMonth(cursor, 12 * (Number(v) - year)))}
                options={Array.from({ length: year + 11 - lowerYear }, (_, i) => ({
                  value: String(lowerYear + i),
                  label: String(lowerYear + i),
                }))}
              />
            </div>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="Next month"
              onClick={() => move(shiftMonth(cursor, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <span className="sr-only" aria-live="polite">
            {months[month].label} {year}
          </span>
          <div aria-hidden className="text-muted-foreground grid grid-cols-7 text-center text-xs">
            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
              <span className="py-1" key={d}>
                {d}
              </span>
            ))}
          </div>
          <div
            key={first}
            className="animate-in fade-in slide-in-from-bottom-1 grid grid-cols-7 gap-y-0.5 duration-150 motion-reduce:animate-none"
          >
            {Array.from({ length: 42 }, (_, i) => {
              const day = offsetDay(start, i);
              return (
                <button
                  key={day}
                  ref={day === cursor ? active : null}
                  type="button"
                  tabIndex={day === cursor ? 0 : -1}
                  disabled={day < min}
                  aria-label={fullDate.format(asDate(day))}
                  aria-pressed={day === value}
                  aria-current={day === today ? 'date' : undefined}
                  onKeyDown={(e) => navigate(e, day)}
                  onClick={() => choose(day)}
                  className={cn(
                    'hover:bg-overlay-hover focus-visible:ring-ring aria-pressed:bg-brand aria-pressed:text-brand-foreground h-9 rounded-lg text-sm tabular-nums transition-[background-color,scale] focus-visible:ring-2 active:scale-90 disabled:pointer-events-none disabled:opacity-30 motion-reduce:transition-none',
                    day.slice(0, 7) !== first.slice(0, 7) && 'text-muted-foreground',
                    day === today && 'ring-brand ring-1 ring-inset'
                  )}
                >
                  {Number(day.slice(-2))}
                </button>
              );
            })}
          </div>
          <div className="border-border mt-2 flex justify-between border-t pt-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={today < min}
              onClick={() => choose(today)}
            >
              Today
            </Button>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
