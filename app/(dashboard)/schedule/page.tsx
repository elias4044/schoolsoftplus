'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'framer-motion';
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Plus,
  Printer,
  Users,
} from 'lucide-react';

import { clearCache, useCachedResource } from '@/lib/cache';
import {
  calendarKey,
  fetchCalendarResource,
  fetchSchedule,
  fetchScheduleClasses,
  prefetchScheduleWeeks,
  scheduleClassesKey,
  scheduleKey,
} from '@/lib/cache/schedule';
import {
  buildCalendarDay,
  mergeScheduleItems,
  offsetDay,
  weekendItemCount,
  type CalendarItem,
} from '@/lib/schedule-calendar';
import { getWeekBounds, localDateKey } from '@/lib/schedule-utils';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CalendarExport } from '@/components/calendar-export';
import {
  CalendarItemDialog,
  EventEditor,
  ScheduleDays,
  ScheduleTimetable,
} from '@/components/schedule-calendar';
import { PrintScheduleDialog } from '@/components/schedule-print';

type View = 'days' | 'timetable';

const VIEW_KEY = 'schedule:view';
const PERSONAL_SCHEDULE = 'personal';
const DAY_NAME = new Intl.DateTimeFormat('en-SE', { weekday: 'long' });
const SHORT_DAY = new Intl.DateTimeFormat('en-SE', { weekday: 'short' });
const SHORT_DATE = new Intl.DateTimeFormat('en-SE', { month: 'short', day: 'numeric' });
const EMPTY_CALENDAR: CalendarItem[] = [];

function subscribeView(listener: () => void) {
  window.addEventListener('storage', listener);
  return () => window.removeEventListener('storage', listener);
}

function savedView(): View {
  try {
    if (localStorage.getItem(VIEW_KEY) === 'timetable') return 'timetable';
  } catch {}
  return 'days';
}

function useCalendar(
  resource: Parameters<typeof fetchCalendarResource>[0],
  dates: Parameters<typeof fetchCalendarResource>[1],
  enabled: boolean
) {
  const key = enabled ? calendarKey(resource, dates.monday) : `schedule:inactive:${resource}`;
  return useCachedResource(key, (force) =>
    enabled ? fetchCalendarResource(resource, dates, force) : Promise.resolve(EMPTY_CALENDAR)
  );
}

export default function SchedulePage() {
  const reduced = useReducedMotion();
  const [direction, setDirection] = useState(0);
  const [weekOffset, setWeekOffset] = useState(0);
  const [scheduleSource, setScheduleSource] = useState(PERSONAL_SCHEDULE);
  const [viewOverride, setViewOverride] = useState<View>();
  const storedView = useSyncExternalStore(subscribeView, savedView, () => 'days' as const);
  const view = viewOverride ?? storedView;
  const [selectedDay, setSelectedDay] = useState<number>();
  const [printOpen, setPrintOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [editing, setEditing] = useState<CalendarItem>();
  const [eventDay, setEventDay] = useState<string>();
  const [details, setDetails] = useState<CalendarItem[]>([]);
  const [deleteNotice, setDeleteNotice] = useState('');
  const [weekendKey, setWeekendKey] = useState<string>();
  const [now, setNow] = useState(() => new Date());

  const { monday, week, range, label } = useMemo(() => getWeekBounds(weekOffset), [weekOffset]);
  const start = localDateKey(monday);
  const dates = { monday: start, sunday: offsetDay(start, 6), week };
  const personal = scheduleSource === PERSONAL_SCHEDULE;
  const classId = personal ? undefined : scheduleSource;
  const today = localDateKey(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const dialogOpen = exportOpen || printOpen || !!eventDay || details.length > 0;

  const classes = useCachedResource(scheduleClassesKey, fetchScheduleClasses);
  const classLabel = classes.data?.find((option) => option.id === classId)?.label;
  const lessons = useCachedResource(scheduleKey(week, classId), () => fetchSchedule(week, classId));
  const events = useCalendar('events', dates, personal);
  const refreshEvents = events.refresh;
  useEffect(() => {
    if (!personal) return;
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshEvents();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [personal, refreshEvents]);

  const coursework = useCalendar('coursework', dates, personal);
  const assignments = useCalendar('assignments', dates, personal);

  function changeView(next: View) {
    setDirection(0);
    setViewOverride(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {}
  }

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (dialogOpen || event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented)
        return;
      const target = event.target as HTMLElement;
      if (
        target.closest(
          'input, textarea, select, [role="combobox"], [role="listbox"], [data-schedule-grid]'
        ) ||
        target.isContentEditable
      )
        return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        setSelectedDay(undefined);
        const delta = event.key === 'ArrowLeft' ? -1 : 1;
        setDirection(delta);
        setWeekOffset((offset) => offset + delta);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogOpen]);

  useEffect(() => {
    if (!lessons.refreshing) {
      void prefetchScheduleWeeks([weekOffset + 1, weekOffset - 1], { classId, maxAgeMs: 60_000 });
    }
  }, [classId, weekOffset, lessons.refreshing]);

  const items = useMemo(
    () =>
      mergeScheduleItems(
        lessons.data ?? [],
        personal,
        events.data,
        coursework.data,
        assignments.data
      ),
    [lessons.data, personal, events.data, coursework.data, assignments.data]
  );

  const announcements = items.filter(
    (item) => item.schoolAnnouncement && item.startDay <= dates.sunday && item.endDay >= start
  );
  const allDays = useMemo(() => {
    const daily = items.filter((item) => !item.schoolAnnouncement);
    const weekDays = Array.from({ length: 7 }, (_, index) => {
      const key = offsetDay(start, index);
      const date = new Date(`${key}T12:00:00`);
      return {
        key,
        name: DAY_NAME.format(date),
        short: SHORT_DAY.format(date),
        date: SHORT_DATE.format(date),
        number: date.getDate(),
        today: key === today,
        ...buildCalendarDay(daily, key),
      };
    });
    return weekDays;
  }, [start, today, items]);
  const weekendCount = weekendItemCount(items, start);
  const weekendId = scheduleSource + ':' + start;
  const expanded = weekendCount > 0 && weekendKey === weekendId;
  const days = expanded ? allDays : allDays.slice(0, 5);
  const activeDay = Math.min(
    days.length - 1,
    selectedDay ??
      Math.max(
        0,
        days.findIndex((day) => day.today)
      )
  );
  const visibleItems = items.filter(
    (item) => item.startDay <= days[days.length - 1].key && item.endDay >= start
  );
  const lessonCount = visibleItems.filter((item) => item.kind === 'lesson').length;
  const eventCount = visibleItems.filter((item) => item.kind === 'event').length;
  const courseworkCount = visibleItems.length - lessonCount - eventCount;
  const printLessons = useMemo(
    () => lessons.data?.filter((item) => !item.category || item.category === 'lesson') ?? [],
    [lessons.data]
  );

  const resources = [
    { label: 'lessons', ...lessons },
    ...(personal
      ? [
          { label: 'events', ...events },
          { label: 'coursework', ...coursework },
          { label: 'assignments', ...assignments },
        ]
      : []),
  ];
  const pending = resources.some((resource) => resource.loading);
  const failed = resources.filter((resource) => resource.error);

  function moveWeek(delta: number) {
    setSelectedDay(undefined);
    setDirection(delta || -Math.sign(weekOffset));
    setWeekOffset((offset) => (delta === 0 ? 0 : offset + delta));
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto max-w-7xl p-4 md:p-6">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
              <CalendarDays className="text-brand-strong size-6" />
              Schedule
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {days.length === 7 ? `Week ${week} · ${days[0].date} – ${days[6].date}` : label}
            </p>
          </div>

          <div className="flex max-w-full flex-wrap items-center gap-2">
            {classes.error && classes.data === null ? (
              <Button variant="outline" size="sm" onClick={classes.refresh}>
                <Users aria-hidden="true" /> Retry classes
              </Button>
            ) : (
              <Select
                value={scheduleSource}
                onValueChange={(source) => {
                  setDirection(0);
                  setScheduleSource(source);
                }}
              >
                <SelectTrigger
                  aria-label="Schedule source"
                  className="border-border-strong hover:border-brand/40 hover:bg-overlay-hover h-9 min-h-9 w-auto max-w-full min-w-36 justify-start gap-2 rounded-lg bg-transparent py-0 text-sm font-semibold transition-colors motion-reduce:transition-none [&>svg]:shrink-0 [&>svg:last-child]:ml-auto"
                >
                  <Users aria-hidden="true" className="size-4" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start">
                  <SelectItem value={PERSONAL_SCHEDULE}>My schedule</SelectItem>
                  {classes.data?.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.label}
                    </SelectItem>
                  ))}
                  {!classes.data?.length && (
                    <SelectItem value="class-status" disabled>
                      {classes.refreshing ? 'Loading classes…' : 'No classes available'}
                    </SelectItem>
                  )}
                </SelectContent>
              </Select>
            )}
            <ViewToggle view={view} onChange={changeView} />
            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => moveWeek(-1)}
                aria-label="Previous week"
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => moveWeek(0)}
                disabled={weekOffset === 0}
              >
                Today
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => moveWeek(1)}
                aria-label="Next week"
              >
                <ChevronRight />
              </Button>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPrintOpen(true)}
              disabled={lessons.data === null}
            >
              <Printer /> Print
            </Button>
            {personal && (
              <Button variant="secondary" size="sm" onClick={() => setExportOpen(true)}>
                <Download /> Export
              </Button>
            )}
            {personal && (
              <Button
                size="sm"
                onClick={() =>
                  setEventDay(
                    selectedDay === undefined && today >= start && today <= dates.sunday
                      ? today
                      : days[activeDay].key
                  )
                }
              >
                <Plus /> Add event
              </Button>
            )}
          </div>
        </header>

        {(visibleItems.length > 0 || pending || weekendCount > 0) && (
          <p className="text-muted-foreground mb-2 flex flex-wrap gap-x-3 text-xs" role="status">
            {lessonCount > 0 && (
              <span>
                {lessonCount} {lessonCount === 1 ? 'lesson' : 'lessons'}
              </span>
            )}
            {eventCount > 0 && (
              <span>
                {eventCount} {eventCount === 1 ? 'event' : 'events'}
              </span>
            )}
            {courseworkCount > 0 && (
              <span>
                {courseworkCount} coursework {courseworkCount === 1 ? 'item' : 'items'}
              </span>
            )}
            {pending && <span>Loading schedule items…</span>}
            {weekendCount > 0 && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => {
                  setWeekendKey(expanded ? undefined : weekendId);
                  setSelectedDay(
                    expanded
                      ? undefined
                      : allDays[5].slots.length || allDays[5].untimed.length
                        ? 5
                        : 6
                  );
                }}
                className="animate-in fade-in slide-in-from-top-1 text-brand-strong hover:bg-brand-soft focus-visible:ring-ring ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium focus-visible:ring-2 motion-reduce:animate-none"
              >
                {expanded ? 'Hide weekend' : 'Show weekend'} ({weekendCount}){' '}
                <ChevronDown
                  className={cn(
                    'size-3.5 transition-transform motion-reduce:transition-none',
                    expanded && 'rotate-180'
                  )}
                />
              </button>
            )}
          </p>
        )}

        {announcements.map((item) => (
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground mb-2 block max-w-full truncate text-left text-xs underline underline-offset-4"
            key={item.id}
            onClick={() => setDetails([item])}
          >
            {item.title}
          </button>
        ))}
        {deleteNotice && (
          <div
            role="status"
            className="text-muted-foreground mb-2 flex items-center justify-between text-sm"
          >
            {deleteNotice}
            <Button size="xs" variant="ghost" onClick={() => setDeleteNotice('')}>
              Dismiss
            </Button>
          </div>
        )}
        {failed.length > 0 && (
          <div className="border-border mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 pl-3">
            <p className="text-muted-foreground text-sm" role="status">
              Couldn’t refresh {failed.map(({ label }) => label).join(', ')}.
            </p>
            <Button
              size="xs"
              variant="outline"
              onClick={() => failed.forEach(({ refresh }) => refresh())}
            >
              Try again
            </Button>
          </div>
        )}

        <div className="relative">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={[
                start,
                scheduleSource,
                view,
                pending && !visibleItems.length ? 'loading' : 'ready',
              ].join(':')}
              initial={reduced ? false : { opacity: 0, x: direction * 10, y: direction ? 0 : 4 }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={{ opacity: 0, pointerEvents: 'none' }}
              transition={{ duration: reduced ? 0 : 0.17, ease: [0.2, 0.8, 0.2, 1] }}
            >
              {pending && !visibleItems.length ? (
                <ScheduleSkeleton />
              ) : view === 'timetable' ? (
                <ScheduleTimetable
                  onCreate={personal ? setEventDay : undefined}
                  days={days}
                  minutes={minutes}
                  onOpen={setDetails}
                />
              ) : (
                <ScheduleDays
                  onCreate={personal ? setEventDay : undefined}
                  days={days}
                  selectedDay={activeDay}
                  onSelectDay={setSelectedDay}
                  minutes={minutes}
                  onOpen={setDetails}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        {details.length > 0 && (
          <CalendarItemDialog
            onEdit={(item) => {
              setDetails([]);
              setEditing(item);
              setEventDay(item.startDay);
            }}
            onDeleted={(item, detailsCleared) => {
              setDetails([]);
              setDeleteNotice(
                detailsCleared
                  ? 'Event deleted.'
                  : 'Deleted from SchoolSoft. Private details could not be removed.'
              );
              clearCache('schedule:events:');
              events.refresh();
              lessons.refresh();
            }}
            items={details}
            onClose={() => setDetails([])}
          />
        )}
        {exportOpen && <CalendarExport onClose={() => setExportOpen(false)} />}
        {eventDay && (
          <EventEditor
            resources={[...(assignments.data ?? []), ...(coursework.data ?? [])]}
            existing={editing}
            day={eventDay}
            onClose={() => {
              if (editing) setDetails([editing]);
              setEventDay(undefined);
              setEditing(undefined);
            }}
            onSaved={(event) => {
              setDeleteNotice('');
              setEventDay(undefined);
              setEditing(undefined);
              if (editing) setDetails([event]);
              if (!event.editable) return;
              clearCache('schedule:events:');

              events.refresh();
            }}
          />
        )}
        <PrintScheduleDialog
          open={printOpen}
          onClose={() => setPrintOpen(false)}
          lessons={printLessons}
          monday={monday}
          week={week}
          rangeLabel={classLabel ? `${range} · ${classLabel}` : range}
        />
      </div>
    </MotionConfig>
  );
}

function ViewToggle({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const labels = { days: 'Days', timetable: 'Timetable' } as const;
  return (
    <div className="border-border bg-overlay flex rounded-lg border p-0.5">
      {(Object.keys(labels) as View[]).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          onClick={() => onChange(value)}
          className={cn(
            'focus-visible:ring-ring relative isolate h-8 rounded-md px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-2 motion-reduce:transition-none',
            view === value ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {view === value && (
            <motion.span
              aria-hidden
              layoutId="schedule-view"
              className="bg-brand-soft absolute inset-0 -z-10 rounded-md"
              transition={{ type: 'spring', stiffness: 480, damping: 38 }}
            />
          )}
          {labels[value]}
        </button>
      ))}
    </div>
  );
}

function ScheduleSkeleton() {
  return (
    <div aria-hidden="true" className="grid gap-3 lg:grid-cols-5">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className={cn('card-base space-y-3 p-3', i !== 0 && 'hidden lg:block')}>
          <div className="skeleton h-4 w-20" />
          <div className="skeleton h-14" />
          <div className="skeleton h-14" />
        </div>
      ))}
    </div>
  );
}
