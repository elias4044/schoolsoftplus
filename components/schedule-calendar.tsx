'use client';

import type { CSSProperties, FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  BookOpen,
  CalendarDays,
  CircleCheck,
  CircleMinus,
  ClipboardList,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { schoolDay, schoolMidnight, weekdays, type Weekday } from '@/lib/event-series';
import {
  buildCalendarDay,
  offsetDay,
  scheduleStatus,
  schoolCalendarItem,
  type CalendarItem,
  type TimeSlot,
} from '@/lib/schedule-calendar';
import {
  durationLabel,
  formatMinutes,
  getTimeRange,
  layoutLessons,
  lessonAccent,
  toMinutes,
} from '@/lib/schedule-utils';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { LessonLink } from '@/components/spaces/Lessons';

import { EventDescription } from './event-description';
import { PrivateEventDetails, PrivatePreview, usePrivateDraft } from './event-details';
import {
  Reveal,
  ScheduleCheck,
  ScheduleConfirm,
  ScheduleDate,
  ScheduleSelect,
  ScheduleTime,
} from './schedule-controls';

export interface CalendarDay extends ReturnType<typeof buildCalendarDay> {
  key: string;
  name: string;
  short: string;
  date: string;
  number: number;
  today: boolean;
}

type OpenItems = (items: CalendarItem[]) => void;
const PX_PER_MIN = 2;
const MIN_BLOCK_MINUTES = 10;

const timeRange = (start: string, end: string) => (start === end ? start : `${start}–${end}`);

function itemTime(item: CalendarItem) {
  if (item.allDay) return 'All day';
  if (item.kind === 'assignment') return item.start;
  if (item.startDay !== item.endDay) return 'Multi-day';
  return timeRange(item.start, item.end);
}

function color(item: CalendarItem) {
  if (item.cancelled) return 'var(--destructive)';
  const fallback =
    item.kind === 'event'
      ? 'var(--chart-3)'
      : item.kind === 'lesson'
        ? 'var(--brand)'
        : 'var(--warning)';
  return lessonAccent(item.color, fallback);
}

function ItemIcon({ item }: { item: CalendarItem }) {
  if (item.kind === 'lesson') {
    return (
      <span
        aria-hidden="true"
        className="w-1 shrink-0 self-stretch rounded-full"
        style={{ backgroundColor: color(item) }}
      />
    );
  }
  const Icon = item.kind === 'event' ? CalendarDays : BookOpen;
  return (
    <Icon aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" style={{ color: color(item) }} />
  );
}

function LessonStatus({
  item,
  compact = false,
  expanded = false,
}: {
  item: CalendarItem;
  compact?: boolean;
  expanded?: boolean;
}) {
  const label = expanded && !item.cancelled ? item.attendance?.name : scheduleStatus(item);
  if (!label) return null;
  const present = ['present', 'närvarande'].includes(label.toLowerCase());
  const Icon = item.cancelled ? CircleMinus : present ? CircleCheck : ClipboardList;
  return (
    <span
      title={label}
      className={cn(
        'inline-flex min-w-0 items-center gap-1 text-[11px] leading-[14px] font-medium',
        compact && 'shrink-0',
        item.cancelled
          ? 'text-destructive'
          : present
            ? 'text-emerald-700 dark:text-emerald-400'
            : 'text-foreground'
      )}
    >
      <Icon aria-hidden className="size-3 shrink-0" />
      <span className={compact ? 'sr-only' : 'wrap-anywhere'}>{label}</span>
    </span>
  );
}

function LessonDetails({ item }: { item: CalendarItem }) {
  const record = item.attendance;
  return (
    <>
      {item.lessonDescription && (
        <p className="wrap-anywhere whitespace-pre-wrap">{item.lessonDescription}</p>
      )}
      {item.cancelled ? (
        <div className="bg-destructive/10 flex items-center rounded-lg px-3 py-2">
          <LessonStatus item={item} />
        </div>
      ) : record ? (
        <div className="bg-overlay space-y-2 rounded-lg p-3 text-xs wrap-anywhere">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground">Attendance</span>
            <LessonStatus item={item} expanded />
          </div>
          {record.absence !== undefined && (record.absence > 0 || record.reason) && (
            <p>{record.absence} min absent</p>
          )}
          {record.reason && (
            <p>
              <span className="text-muted-foreground">Reason · </span>
              {record.reason}
            </p>
          )}
          {record.comment && (
            <p className="whitespace-pre-wrap">
              <span className="text-muted-foreground">Comment · </span>
              {record.comment}
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}

function ItemRow({
  items,
  now,
  past,
  showTime,
  onOpen,
}: {
  items: CalendarItem[];
  now?: boolean;
  past?: boolean;
  showTime?: boolean;
  onOpen: OpenItems;
}) {
  const item = items.find((entry) => !entry.cancelled) ?? items[0];
  const cancelledCount = items.filter((entry) => entry.cancelled).length;
  const more = items.length - 1;
  return (
    <button
      type="button"
      onClick={() => onOpen(items)}
      className={cn(
        'hover:bg-overlay-hover focus-visible:ring-ring flex w-full min-w-0 items-start gap-2 rounded-lg px-2 py-2 text-left transition-[background-color,scale] outline-none focus-visible:ring-2 focus-visible:ring-inset active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100',
        now && 'bg-brand-dim ring-brand/25 ring-1 ring-inset'
      )}
    >
      <ItemIcon item={item} />
      <span className={cn('min-w-0 flex-1', past && 'opacity-75')}>
        <span className="flex items-center justify-between gap-1">
          <span
            className={cn(
              'truncate text-sm leading-tight font-medium',
              item.cancelled && 'line-through'
            )}
            title={item.title}
          >
            {item.title}
          </span>
          {more > 0 && (
            <span className="text-muted-foreground bg-overlay shrink-0 rounded px-1 text-[11px] leading-4 tabular-nums">
              <span aria-hidden="true">+{more}</span>
              <span className="sr-only">
                {' '}
                and {more} more {more === 1 ? 'item' : 'items'}
              </span>
            </span>
          )}
        </span>
        {(item.kind !== 'lesson' || showTime || now) && (
          <span className="text-muted-foreground mt-0.5 block text-xs leading-tight tabular-nums">
            {[
              item.kind !== 'lesson' && item.label,
              showTime && itemTime(item),
              showTime && item.kind === 'lesson' && durationLabel(item.start, item.end),
              now && 'Now',
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
        {(scheduleStatus(item) || cancelledCount > 0) && (
          <span className="mt-1 flex flex-wrap items-center gap-x-2">
            {(!more || !item.cancelled) && <LessonStatus item={item} />}
            {more > 0 && cancelledCount > 0 && (
              <span className="text-destructive text-[11px]">{cancelledCount} cancelled</span>
            )}
          </span>
        )}
        {item.detail && (
          <span className="text-muted-foreground mt-0.5 block truncate text-[11px]">
            {item.detail}
          </span>
        )}
      </span>
    </button>
  );
}

function DayCard({
  day,
  minutes,
  onOpen,
  onCreate,
}: {
  day: CalendarDay;
  minutes: number;
  onOpen: OpenItems;
  onCreate?: (day: string) => void;
}) {
  return (
    <section
      className={cn(
        'motion-safe:animate-in motion-safe:fade-in min-w-0 rounded-xl border motion-safe:duration-150',
        day.today ? 'today-card' : 'card-base'
      )}
    >
      <header className="group border-border relative flex min-h-14 flex-wrap items-center justify-between gap-1 border-b px-3 py-2">
        <div className={cn(!day.today && onCreate && 'pr-5')}>
          <h2 className={cn('text-sm font-semibold', day.today && 'text-brand-strong')}>
            {day.name}
          </h2>
          <span className="text-muted-foreground block text-xs tabular-nums">{day.date}</span>
        </div>
        {day.today && (
          <span className="badge-today rounded-full px-2 py-0.5 text-xs font-medium">Today</span>
        )}
        {onCreate && (
          <button
            type="button"
            aria-label={'Add event on ' + day.name + ' ' + day.date}
            title={'Add event on ' + day.date}
            onClick={() => onCreate(day.key)}
            className="hover:bg-brand/5 focus-visible:ring-ring absolute inset-0 flex cursor-pointer items-center justify-end rounded-t-xl px-3 focus-visible:ring-2"
          >
            {!day.today && (
              <Plus
                aria-hidden
                className="text-brand-strong size-3.5 opacity-60 group-hover:opacity-100"
              />
            )}
          </button>
        )}
      </header>
      <div className="space-y-1 p-1.5">
        {day.untimed.map((item) => (
          <ItemRow key={item.id} items={[item]} showTime onOpen={onOpen} />
        ))}
        {day.slots.map((slot) => {
          const end = toMinutes(slot.end);
          return (
            <ItemRow
              key={`${slot.start}-${slot.end}`}
              items={slot.items}
              showTime
              now={
                day.today &&
                minutes >= toMinutes(slot.start) &&
                minutes < end &&
                slot.items.some((item) => !item.cancelled)
              }
              past={day.today && minutes >= end}
              onOpen={onOpen}
            />
          );
        })}
        {!day.untimed.length && !day.slots.length && (
          <p className="text-muted-foreground py-7 text-center text-xs">Nothing scheduled</p>
        )}
      </div>
    </section>
  );
}

export function ScheduleDays({
  days,
  selectedDay,
  onSelectDay,
  minutes,
  onOpen,
  onCreate,
}: {
  days: CalendarDay[];
  selectedDay: number;
  onSelectDay: (index: number) => void;
  minutes: number;
  onOpen: OpenItems;
  onCreate?: (day: string) => void;
}) {
  const current = days[selectedDay] ?? days[0];
  return (
    <>
      <div
        className={cn(
          'hidden items-start gap-3',
          days.length > 5 ? '@6xl:grid' : '@4xl:grid'
        )}
        style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
      >
        {days.map((day) => (
          <DayCard onCreate={onCreate} key={day.key} day={day} minutes={minutes} onOpen={onOpen} />
        ))}
      </div>
      <div className={days.length > 5 ? '@6xl:hidden' : '@4xl:hidden'}>
        <div
          className="border-border bg-card mb-3 grid gap-1 rounded-xl border p-1"
          style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
        >
          {days.map((day, i) => (
            <button
              key={day.key}
              type="button"
              onClick={() => onSelectDay(i)}
              aria-pressed={day.key === current.key}
              aria-current={day.today ? 'date' : undefined}
              className={cn(
                'focus-visible:ring-ring relative isolate flex min-h-11 flex-col items-center justify-center rounded-lg px-0.5 transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none',
                day.key === current.key ? 'text-foreground' : 'text-muted-foreground'
              )}
            >
              {day.key === current.key && (
                <motion.span
                  layoutId={`schedule-mobile-day-${days.length}`}
                  aria-hidden
                  className="bg-brand-soft absolute inset-0 -z-10 rounded-lg"
                  transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                />
              )}
              <span className="text-[11px]">{day.short}</span>
              <span className={cn('text-sm font-semibold', day.today && 'text-brand-strong')}>
                {day.number}
              </span>
            </button>
          ))}
        </div>
        <DayCard
          key={current.key}
          onCreate={onCreate}
          day={current}
          minutes={minutes}
          onOpen={onOpen}
        />
      </div>
    </>
  );
}

export function ScheduleTimetable({
  days,
  minutes,
  onOpen,
  onCreate,
}: {
  days: CalendarDay[];
  minutes: number;
  onOpen: OpenItems;
  onCreate?: (day: string) => void;
}) {
  const range = getTimeRange(
    days.flatMap((day) => day.slots),
    MIN_BLOCK_MINUTES
  );
  const height = (range.end - range.start) * PX_PER_MIN;
  const hours = Array.from(
    { length: (range.end - range.start) / 60 + 1 },
    (_, i) => range.start + i * 60
  );
  const hasUntimed = days.some((day) => day.untimed.length > 0);
  const hasSlots = days.some((day) => day.slots.length);

  if (!onCreate && !hasUntimed && !hasSlots) {
    return (
      <p className="card-base text-muted-foreground px-4 py-10 text-center text-sm">
        Nothing scheduled this week.
      </p>
    );
  }

  return (
    <div
      className="card-base overflow-x-auto"
      role="region"
      aria-label="Weekly timetable"
      data-schedule-grid
      tabIndex={0}
    >
      <div
        className="grid p-2 pb-4"
        style={{
          gridTemplateColumns: `3rem repeat(${days.length}, minmax(0, 1fr))`,
          minWidth: `${3 + days.length * 9}rem`,
        }}
      >
        <div />
        {days.map((day) => (
          <h2
            key={day.key}
            className={cn(
              'motion-safe:animate-in motion-safe:fade-in relative mb-2 rounded-lg px-1 py-3 text-center text-sm font-semibold motion-safe:duration-200',
              day.today ? 'bg-brand-soft text-brand-strong' : 'bg-overlay'
            )}
          >
            {onCreate && (
              <button
                type="button"
                title={'Add event on ' + day.date}
                aria-label={'Add event on ' + day.name + ' ' + day.date}
                onClick={() => onCreate(day.key)}
                className="group hover:bg-brand/5 focus-visible:ring-ring absolute inset-0 flex cursor-pointer items-center justify-end rounded-lg px-2 focus-visible:ring-2"
              >
                <Plus
                  className="text-brand-strong size-3.5 opacity-50 group-hover:opacity-100"
                  aria-hidden
                />
              </button>
            )}
            {day.short} <span className="text-muted-foreground text-xs">{day.number}</span>
          </h2>
        ))}
        {hasUntimed && (
          <>
            <div className="text-muted-foreground px-1 pt-2 text-right text-[10px]">Daily</div>
            {days.map((day) => (
              <div key={day.key} className="border-border space-y-0.5 border-b border-l px-1 pb-2">
                {day.untimed.map((item) => (
                  <ItemRow key={item.id} items={[item]} showTime onOpen={onOpen} />
                ))}
              </div>
            ))}
          </>
        )}
        {hasSlots && (
          <>
            <div className="relative" style={{ height }}>
              {hours.map((hour) => (
                <span
                  key={hour}
                  className="text-muted-foreground absolute right-2 -translate-y-1/2 text-xs tabular-nums"
                  style={{ top: (hour - range.start) * PX_PER_MIN }}
                >
                  {formatMinutes(hour)}
                </span>
              ))}
            </div>
            {days.map((day) => (
              <div
                key={day.key}
                className={cn('border-border relative border-l', day.today && 'bg-brand-dim')}
                style={{ height }}
              >
                {hours.map((hour) => (
                  <div
                    key={hour}
                    className="border-border/60 absolute inset-x-0 border-t"
                    style={{ top: (hour - range.start) * PX_PER_MIN }}
                  />
                ))}
                {layoutLessons(day.slots, MIN_BLOCK_MINUTES).map(
                  ({ lesson: slot, start, end, lane, lanes }) => (
                    <TimeBlock
                      key={`${slot.start}-${slot.end}`}
                      slot={slot}
                      onOpen={onOpen}
                      style={{
                        top: (start - range.start) * PX_PER_MIN + 1,
                        height: (end - start) * PX_PER_MIN - 2,
                        left: `calc(${(lane / lanes) * 100}% + 2px)`,
                        width: `calc(${100 / lanes}% - 4px)`,
                      }}
                    />
                  )
                )}
                {day.today && minutes >= range.start && minutes <= range.end && (
                  <span
                    className="bg-brand pointer-events-none absolute inset-x-0 z-10 h-px"
                    style={{ top: (minutes - range.start) * PX_PER_MIN }}
                  />
                )}
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function TimeBlock({
  slot,
  style,
  onOpen,
}: {
  slot: TimeSlot;
  style: CSSProperties;
  onOpen: OpenItems;
}) {
  const first = slot.items[0];
  const grouped = slot.items.length > 1;
  const height = Number(style.height);
  const times = timeRange(slot.start, slot.end);
  const lines = Math.max(1, Math.floor((height - 4) / 14));
  const count = slot.items.length;
  const showTimes = lines > count && lines !== count * 2;
  const itemLines = lines - Number(showTimes);
  const showDetails = itemLines >= slot.items.length * 2;
  const longDetails = itemLines >= slot.items.length * 3;
  const visible = slot.items.slice(0, itemLines);
  const hiddenCount = slot.items.length - visible.length;
  const label = `${times}\n${slot.items
    .map((item) => [item.title, scheduleStatus(item), item.detail].filter(Boolean).join(' · '))
    .join('\n')}`;

  return (
    <button
      type="button"
      onClick={() => onOpen(slot.items)}
      aria-label={label}
      title={label}
      className="focus-visible:ring-ring absolute overflow-hidden rounded-md border text-left text-xs leading-[14px] transition-[filter,scale] outline-none hover:z-10 hover:brightness-110 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-inset active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100"
      style={{
        ...style,
        background: grouped
          ? 'var(--card)'
          : `color-mix(in oklch, ${color(first)} 18%, var(--card))`,
        borderColor: grouped
          ? 'var(--border-strong)'
          : `color-mix(in oklch, ${color(first)} 44%, var(--border))`,
      }}
    >
      <span
        aria-hidden="true"
        className={cn('absolute inset-0 flex min-w-0 flex-col py-px', grouped && 'px-px')}
      >
        {showTimes && (
          <span className="text-muted-foreground block shrink-0 truncate px-1.5 text-[11px] tabular-nums">
            {times}
          </span>
        )}
        {visible.map((item, index) => {
          const detail =
            item.kind === 'lesson'
              ? [scheduleStatus(item), item.detail].filter(Boolean).join(' · ')
              : [item.label, item.detail].filter(Boolean).join(' · ');
          return (
            <span
              key={item.id}
              className={cn(
                'min-w-0 px-1.5',
                grouped ? 'flex min-h-0 flex-1 flex-col justify-center' : 'block'
              )}
              style={
                grouped
                  ? {
                      background: `color-mix(in oklch, ${color(item)} 15%, var(--card))`,
                      boxShadow: `inset 2px 0 ${color(item)}${index > 0 ? ', inset 0 1px var(--border)' : ''}`,
                    }
                  : undefined
              }
            >
              <span className="flex items-center justify-between gap-1">
                <span
                  className={cn(
                    'min-w-0 flex-1 truncate font-semibold',
                    item.cancelled && 'line-through'
                  )}
                >
                  {item.title}
                </span>
                <LessonStatus item={item} compact />
                {index === 0 && hiddenCount > 0 && (
                  <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">
                    +{hiddenCount}
                  </span>
                )}
              </span>
              {showDetails && detail && (
                <span
                  className={cn(
                    'text-muted-foreground block text-[11px]',
                    longDetails ? 'line-clamp-2 wrap-break-word' : 'truncate'
                  )}
                >
                  {detail}
                </span>
              )}
            </span>
          );
        })}
      </span>
    </button>
  );
}

export function CalendarItemDialog({
  onEdit,
  onDeleted,
  items,
  onClose,
}: {
  onEdit: (event: CalendarItem) => void;
  onDeleted: (event: CalendarItem, detailsCleared: boolean) => void;
  items: CalendarItem[];
  onClose: () => void;
}) {
  const [confirming, setConfirming] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState('');
  async function remove(item: CalendarItem) {
    if (deleting) return;
    setDeleting(true);
    setFailure('');
    try {
      const result = await apiFetch<{ detailsCleared: boolean }>('/api/schedule/events', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: item.id.slice(6) }),
      });
      onDeleted(item, result.detailsCleared);
    } catch {
      setFailure(
        'SchoolSoft could not confirm deletion. Refresh your calendar before trying again.'
      );
    } finally {
      setDeleting(false);
    }
  }
  const returnFocus = useRef<HTMLElement | null>(null);
  const first = items[0];
  if (!first) return null;
  const sameTimes = items.every((item) => item.start === first.start && item.end === first.end);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (open) return;
        if (!deleting) onClose();
      }}
    >
      <DialogContent
        onOpenAutoFocus={() => {
          returnFocus.current =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(event) => {
          if (!returnFocus.current?.isConnected) return;
          event.preventDefault();
          returnFocus.current.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{items.length === 1 ? first.title : 'Parallel schedule items'}</DialogTitle>
          <DialogDescription>
            {first.startDay}
            {first.endDay !== first.startDay && ` – ${first.endDay}`}
            {first.endDay !== first.startDay && !first.allDay
              ? ` · ${first.start} – ${first.end}`
              : sameTimes && itemTime(first) && ` · ${itemTime(first)}`}
          </DialogDescription>
        </DialogHeader>
        {items.map((item) => (
          <div
            key={item.id}
            className="animate-in fade-in slide-in-from-bottom-1 border-border space-y-2 border-t pt-3 text-sm duration-200 motion-reduce:animate-none"
          >
            {items.length > 1 && (
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="font-semibold">{item.title}</p>
                {!sameTimes && (
                  <p className="text-muted-foreground text-xs tabular-nums">{itemTime(item)}</p>
                )}
              </div>
            )}
            <p className="text-muted-foreground">
              {[item.label, item.detail, item.teachingGroup].filter(Boolean).join(' · ')}
            </p>
            {item.kind === 'lesson' && <LessonDetails item={item} />}
            {item.kind === 'lesson' && (
              <LessonLink
                name={item.title}
                teachingGroup={item.teachingGroup}
                subjectHint={item.lessonSubject}
              />
            )}
            {item.series && (
              <p className="text-muted-foreground text-xs">
                Every{' '}
                {item.series.weekInterval === 1 ? 'week' : item.series.weekInterval + ' weeks'} on{' '}
                {weekdays
                  .filter((d) => item.series?.[d])
                  .map((d) => d.slice(0, 3))
                  .join(', ')}{' '}
                until {schoolDay(item.series.end)}
              </p>
            )}
            {item.description && (
              <div
                className="prose prose-sm dark:prose-invert max-w-none wrap-break-word [&_a]:underline [&_hr]:my-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
                dangerouslySetInnerHTML={{ __html: item.description }}
              />
            )}
            {item.kind === 'event' && /^event:[1-9]\d*$/.test(item.id) && (
              <>
                <PrivatePreview id={item.id} />
                {confirming === item.id ? (
                  <div
                    className="animate-in fade-in slide-in-from-bottom-1 border-destructive/40 mt-4 space-y-3 rounded-xl border p-3 motion-reduce:animate-none"
                    role="alert"
                  >
                    <p className="font-medium">Delete “{item.title}” from SchoolSoft?</p>
                    <p className="text-muted-foreground text-xs">
                      This also removes its private details.{' '}
                      {item.series || item.preserveSeries
                        ? 'SchoolSoft may delete the entire series. '
                        : ''}
                      This cannot be undone.
                    </p>
                    {failure && <p className="text-destructive text-xs">{failure}</p>}
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={deleting}
                        onClick={() => setConfirming(undefined)}
                      >
                        Cancel
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        loading={deleting}
                        disabled={!!failure}
                        onClick={() => remove(item)}
                      >
                        Delete event
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 flex items-center justify-between gap-2">
                    {item.editable ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive"
                        disabled={deleting}
                        onClick={() => {
                          setFailure('');
                          setConfirming(item.id);
                        }}
                      >
                        <Trash2 />
                        Delete
                      </Button>
                    ) : (
                      <span className="text-muted-foreground text-xs">Read-only in SchoolSoft</span>
                    )}
                    <Button size="sm" disabled={deleting} onClick={() => onEdit(item)}>
                      <Pencil />
                      {item.editable ? 'Edit' : 'Edit private details'}
                    </Button>
                  </div>
                )}
              </>
            )}
            {item.href && (
              <Button asChild size="sm" variant="outline">
                <Link href={item.href}>Open in Subjects</Link>
              </Button>
            )}
          </div>
        ))}
      </DialogContent>
    </Dialog>
  );
}

export function EventEditor({
  resources,
  onSaved,
  existing,
  day,
  onClose,
}: {
  day: string;
  onClose: () => void;
  existing?: CalendarItem;
  resources: CalendarItem[];
  onSaved: (item: CalendarItem) => void;
}) {
  const editor = useRef<HTMLDivElement>(null);
  const privateDraft = usePrivateDraft(existing?.id);
  const [synced, setSynced] = useState<CalendarItem>();
  const initialHtml = useRef('');
  const [discard, setDiscard] = useState(false);
  const [startTime, setStartTime] = useState(existing?.start || '08:00');
  const [endTime, setEndTime] = useState(existing?.end || '09:00');
  const [changed, setChanged] = useState(false);
  const writable = !existing || !!existing.editable;
  function hasSchoolChanges() {
    return (
      writable &&
      (!existing || changed || (editor.current && editor.current.innerHTML !== initialHtml.current))
    );
  }
  function close() {
    if (saving) return;
    if (privateDraft.dirty || changed) {
      setDiscard(true);
      return;
    }
    finishClose();
  }
  function finishClose() {
    if (synced) onSaved(synced);
    else onClose();
  }

  useEffect(() => {
    if (editor.current && existing?.description) {
      editor.current.innerHTML = existing.description;
      initialHtml.current = editor.current.innerHTML;
    }
  }, [existing]);
  const series = existing?.series;
  const [interval, setIntervalWeeks] = useState(series?.weekInterval ?? 0);
  const [repeatDays, setRepeatDays] = useState<Weekday[]>(
    series ? weekdays.filter((d) => series[d]) : []
  );
  const [until, setUntil] = useState(series ? schoolDay(series.end) : offsetDay(day, 90));
  const [allDay, setAllDay] = useState(existing?.allDay ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [startDay, setStartDay] = useState(day);
  const [endDay, setEndDay] = useState(existing?.endDay ?? day);
  const firstDay = series && startDay === day ? schoolDay(series.start) : startDay;
  const selected = repeatDays.length
    ? repeatDays
    : [weekdays[(new Date(startDay + 'T12:00Z').getUTCDay() + 6) % 7]];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const schoolDirty = hasSchoolChanges();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const startDate = `${startDay}T${allDay ? '00:00' : startTime}`;
    const endDate = allDay ? `${offsetDay(endDay, 1)}T00:00` : `${endDay}T${endTime}`;
    if (!synced && schoolDirty && (!name || endDate <= startDate)) {
      setError(!name ? 'Enter an event name.' : 'The event must end after it starts.');
      return;
    }

    if (
      !synced &&
      schoolDirty &&
      interval &&
      (!firstDay || until < firstDay || !selected.some(Boolean))
    ) {
      setError('Choose a valid repeat range.');
      return;
    }
    setSaving(true);
    setError('');
    let saved = synced ?? existing;
    let wroteSchool = !!synced;
    try {
      const details = privateDraft.prepare();
      if (!synced && schoolDirty) {
        const { event: value } = await apiFetch<{ event: unknown }>('/api/schedule/events', {
          method: existing ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            eventId: existing?.id.slice(6),
            preserveSeriesDay: existing?.preserveSeries ? existing.startDay : undefined,
            eventSeries: interval
              ? {
                  id: series?.id ?? '',
                  weekInterval: interval,
                  start: schoolMidnight(firstDay),
                  end: schoolMidnight(until),
                  ...Object.fromEntries(weekdays.map((d) => [d, selected.includes(d)])),
                }
              : undefined,
            name,
            startDate,
            endDate,
            allDay,
            description: editor.current?.innerHTML ?? '',
          }),
        });
        const created = schoolCalendarItem(value, 'event');
        if (!created)
          throw new Error(
            'SchoolSoft returned an incomplete event. Check your calendar before retrying.'
          );
        saved = created;
        wroteSchool = true;
      }
      if (!saved) throw new Error('No saved event returned.');
      if (details)
        await apiFetch('/api/schedule/events', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId: saved.id.slice(6), details }),
        });
      onSaved(saved);
    } catch (error) {
      if (wroteSchool && saved) {
        setSynced(saved);
        setError(
          'Saved to SchoolSoft. Your private details could not be saved. Retry to save just those details.'
        );
      } else setError(error instanceof Error ? error.message : 'Could not save the event.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {!writable ? existing?.title : existing ? 'Edit event' : 'Add event'}
          </DialogTitle>
          <DialogDescription>
            {!writable
              ? 'SchoolSoft manages this event. You can edit your private details below.'
              : series || existing?.preserveSeries
                ? 'Changes may affect the entire series in SchoolSoft.'
                : 'The name, dates and description sync to your SchoolSoft calendar.'}
          </DialogDescription>
        </DialogHeader>
        <form
          className="animate-in fade-in slide-in-from-right-2 grid gap-4 duration-200 motion-reduce:animate-none"
          onSubmit={submit}
        >
          {writable && !synced && (
            <fieldset
              className="grid min-w-0 gap-3"
              disabled={saving}
              onChange={() => setChanged(true)}
              onInput={() => setChanged(true)}
            >
              <legend className="text-muted-foreground mb-2 text-xs font-medium">
                SchoolSoft calendar
              </legend>
              <label className="grid gap-1.5 text-sm font-medium">
                Name
                <Input name="name" defaultValue={existing?.title} required maxLength={200} />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <ScheduleCheck
                  checked={allDay}
                  onChange={(v) => {
                    setChanged(true);
                    setAllDay(v);
                  }}
                />
                All day
              </label>

              <div className="grid grid-cols-2 gap-3">
                <ScheduleDate
                  label="Start date"
                  value={startDay}
                  onChange={(next) => {
                    setChanged(true);
                    setStartDay(next);
                    if (next > endDay || startDay === endDay) setEndDay(next);
                    if (until < next) setUntil(offsetDay(next, 90));
                  }}
                />
                <ScheduleDate
                  label="End date"
                  value={endDay}
                  min={startDay}
                  onChange={(v) => {
                    setChanged(true);
                    setEndDay(v);
                  }}
                />
              </div>
              <Reveal show={!allDay}>
                <div className="grid grid-cols-2 gap-3">
                  <ScheduleTime
                    label="Start time"
                    value={startTime}
                    onChange={(v) => {
                      setChanged(true);
                      setStartTime(v);
                    }}
                  />
                  <ScheduleTime
                    label="End time"
                    value={endTime}
                    onChange={(v) => {
                      setChanged(true);
                      setEndTime(v);
                    }}
                  />
                </div>
              </Reveal>
              {existing?.preserveSeries ? (
                <p className="text-muted-foreground text-xs">
                  The current repeat schedule will be preserved.
                </p>
              ) : (
                <div className="grid gap-1.5 text-sm font-medium">
                  Repeat
                  <ScheduleSelect
                    label="Repeat"
                    value={String(interval)}
                    onChange={(v) => {
                      setChanged(true);
                      setIntervalWeeks(Number(v));
                    }}
                    options={[
                      ...new Set([0, 1, 2, 3, 4, ...(series ? [series.weekInterval] : [])]),
                    ].map((n) => ({
                      value: String(n),
                      label:
                        n === 0 ? 'Does not repeat' : n === 1 ? 'Weekly' : 'Every ' + n + ' weeks',
                    }))}
                  />
                </div>
              )}
              <Reveal show={interval > 0}>
                <fieldset className="grid gap-3">
                  <legend className="mb-2 text-sm font-medium">Repeat on</legend>
                  <div className="grid grid-cols-7 gap-1">
                    {weekdays.map((d) => (
                      <button
                        type="button"
                        key={d}
                        aria-label={d}
                        aria-pressed={selected.includes(d)}
                        className="border-input aria-pressed:bg-primary aria-pressed:text-primary-foreground h-9 rounded-md border text-xs capitalize transition-[color,background-color,scale] active:scale-95 motion-reduce:transition-none"
                        onClick={() => {
                          if (selected.includes(d) && selected.length === 1) return;
                          setChanged(true);
                          setRepeatDays(
                            selected.includes(d)
                              ? selected.filter((v) => v !== d)
                              : [...selected, d]
                          );
                        }}
                      >
                        {d.slice(0, 3)}
                      </button>
                    ))}
                  </div>
                  <ScheduleDate
                    label="Repeat until"
                    value={until}
                    min={firstDay}
                    onChange={(v) => {
                      setChanged(true);
                      setUntil(v);
                    }}
                  />
                </fieldset>
              </Reveal>
              <EventDescription editor={editor} />
            </fieldset>
          )}
          <fieldset disabled={saving} className="min-w-0">
            <PrivateEventDetails draft={privateDraft} resources={resources} />
          </fieldset>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          {discard && (
            <ScheduleConfirm
              title="Discard changes?"
              message="Your unsaved edits to this event will be lost."
              action="Discard"
              onCancel={() => setDiscard(false)}
              onConfirm={finishClose}
            />
          )}
          <DialogFooter className="bg-popover border-border sticky -bottom-5 z-10 -mx-5 border-t px-5 pt-3 pb-4 sm:-bottom-6 sm:-mx-6 sm:px-6">
            <Button type="button" variant="outline" onClick={close} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              {synced ? 'Retry private details' : existing ? 'Save changes' : 'Save event'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
