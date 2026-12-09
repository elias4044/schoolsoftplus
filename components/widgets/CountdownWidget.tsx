'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, Pin, Timer } from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { cn } from '@/lib/utils';

import {
  widgetDetailClassName,
  WidgetEmpty,
  WidgetItemIcon,
  widgetListClassName,
  WidgetLoading,
  widgetRowClassName,
  widgetTitleClassName,
} from './WidgetContent';

interface Countdown {
  id: string;
  title: string;
  targetDate: number;
  pinned: boolean;
  archived: boolean;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });

function timeRemaining(targetDate: number, now: number) {
  const totalSeconds = Math.max(0, Math.floor((targetDate - now) / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor(totalSeconds / 3600) % 24;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;

  if (targetDate <= now) return 'Ended';
  if (days > 0) return days + 'd ' + hours + 'h left';
  return hours + 'h ' + minutes + 'm ' + seconds + 's left';
}

export default function CountdownWidget() {
  const [countdowns, setCountdowns] = useState<Countdown[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    apiFetch<{ countdowns: Countdown[] }>('/api/countdowns')
      .then((response) => {
        const items = Array.isArray(response.countdowns) ? response.countdowns : [];
        setCountdowns(
          items
            .filter((item) => !item.archived && Number.isFinite(item.targetDate))
            .sort(
              (first, second) =>
                Number(second.pinned) - Number(first.pinned) || first.targetDate - second.targetDate
            )
        );
      })
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  const hasActiveCountdown = countdowns.some((item) => item.targetDate > now);

  useEffect(() => {
    if (!hasActiveCountdown) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveCountdown]);

  if (loading) return <WidgetLoading />;
  if (failed) return <WidgetEmpty icon={Timer}>Countdowns could not be loaded.</WidgetEmpty>;
  if (!countdowns.length) return <WidgetEmpty icon={Timer}>No countdowns yet.</WidgetEmpty>;

  return (
    <ul className={widgetListClassName}>
      {countdowns.map((item) => (
        <li key={item.id} className={widgetRowClassName}>
          <WidgetItemIcon icon={item.pinned ? Pin : CalendarDays} />
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                widgetTitleClassName,
                'flex flex-wrap items-baseline justify-between gap-x-3'
              )}
            >
              <span className="min-w-0 break-words">{item.title}</span>
              <span
                className={cn(
                  'shrink-0 text-xs font-semibold tabular-nums',
                  item.targetDate > now ? 'text-brand-strong' : 'text-muted-foreground'
                )}
              >
                {timeRemaining(item.targetDate, now)}
              </span>
            </p>
            <time
              dateTime={new Date(item.targetDate).toISOString()}
              className={cn(widgetDetailClassName, 'mt-1 block')}
            >
              {dateFormat.format(item.targetDate)}
            </time>
          </div>
        </li>
      ))}
    </ul>
  );
}
