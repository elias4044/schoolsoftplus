'use client';

import { useEffect, useState } from 'react';
import { BookOpen, CalendarDays, Clock, MapPin } from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { WidgetSize } from '@/lib/widgets/types';

import {
  widgetDetailClassName,
  WidgetEmpty,
  WidgetItemIcon,
  widgetListClassName,
  WidgetLoading,
  widgetRowClassName,
  widgetTitleClassName,
} from './WidgetContent';

interface ScheduleEvent {
  eventId?: number | string;
  name?: string;
  title?: string;
  subject?: string;
  room?: string;
  location?: string;
  startDate?: string;
  endDate?: string;
  start?: string;
  end?: string;
}

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });

export default function ScheduleWidget({ size }: { size: WidgetSize }) {
  const [events, setEvents] = useState<ScheduleEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    apiFetch<{ schedule?: ScheduleEvent[] }>('/api/schedule')
      .then((response) => setEvents(Array.isArray(response.schedule) ? response.schedule : []))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (loading) return <WidgetLoading />;
  if (failed) return <WidgetEmpty icon={CalendarDays}>Schedule could not be loaded.</WidgetEmpty>;

  const today = now.toDateString();
  const lessons = events.flatMap((event) => {
    const start = new Date(event.startDate ?? event.start ?? '');
    const end = new Date(event.endDate ?? event.end ?? '');
    return start.toDateString() === today ? [{ event, start, end }] : [];
  });
  if (!lessons.length) return <WidgetEmpty icon={CalendarDays}>No lessons today.</WidgetEmpty>;

  const firstUpcoming = lessons.findIndex(({ end }) => end > now);
  const compact = size.endsWith('x1');
  const visible = compact && firstUpcoming > 0 ? lessons.slice(firstUpcoming) : lessons;

  return (
    <ol className={widgetListClassName}>
      {visible.map(({ event, start, end }, index) => {
        const active = start <= now && now < end;
        const next = !active && start > now && index === (compact ? 0 : firstUpcoming);
        const room = event.room ?? event.location;

        return (
          <li
            key={event.eventId ?? start.getTime()}
            className={cn(widgetRowClassName, active && 'bg-brand-dim rounded-md')}
          >
            <WidgetItemIcon icon={BookOpen} className={active ? 'text-brand-strong' : undefined} />
            <div className="min-w-0 flex-1">
              <p className={cn(widgetTitleClassName, 'break-words')}>
                {event.name ?? event.title ?? event.subject ?? 'Lesson'}
              </p>
              <div
                className={cn(
                  widgetDetailClassName,
                  'mt-1 flex flex-wrap items-center gap-x-2 gap-y-1'
                )}
              >
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock aria-hidden="true" className="size-3.5" />
                  <time dateTime={start.toISOString()}>{timeFormat.format(start)}</time>
                  {Number.isFinite(end.getTime()) && (
                    <>
                      - <time dateTime={end.toISOString()}>{timeFormat.format(end)}</time>
                    </>
                  )}
                </span>
                {room && (
                  <span className="inline-flex min-w-0 items-center gap-1">
                    <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="break-words">{room}</span>
                  </span>
                )}
                {(active || next) && (
                  <span className="text-brand-strong font-semibold">
                    {active ? 'In progress' : 'Up next'}
                  </span>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
