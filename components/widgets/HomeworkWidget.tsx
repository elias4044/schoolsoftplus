'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, CheckCircle2, ClipboardList } from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { WidgetSize } from '@/lib/widgets/types';

import {
  widgetDetailClassName,
  WidgetEmpty,
  WidgetItemIcon,
  widgetLinkClassName,
  widgetListClassName,
  WidgetLoading,
  widgetRowClassName,
  widgetTitleClassName,
} from './WidgetContent';

interface Assignment {
  id: number;
  activityId: number;
  title: string;
  subTitle: string;
  read: boolean;
  submissionStatus: string;
  resultReportStatus: string;
  sortDate: string;
}

interface Props {
  size: WidgetSize;
}

function getWeekAndYear() {
  const now = new Date();
  const jan4 = new Date(now.getFullYear(), 0, 4);
  const startOfWeek1 = new Date(jan4);
  startOfWeek1.setDate(jan4.getDate() - ((jan4.getDay() + 6) % 7));
  const diff = now.getTime() - startOfWeek1.getTime();
  const week = Math.floor(diff / (7 * 24 * 60 * 60 * 1000)) + 1;
  return { week, year: now.getFullYear() };
}

function parseSubject(subTitle: string): string {
  const parts = subTitle.split(',');
  return parts.length >= 3
    ? parts[parts.length - 1].trim()
    : (parts[parts.length - 1]?.trim() ?? '');
}

function formatDue(sortDate: string): string {
  const d = new Date(sortDate);
  if (isNaN(d.getTime())) return sortDate;
  return d.toLocaleDateString('sv-SE', { month: 'short', day: 'numeric' });
}

function isDueSoon(sortDate: string): boolean {
  const d = new Date(sortDate);
  const diff = d.getTime() - Date.now();
  return diff >= 0 && diff < 3 * 24 * 60 * 60 * 1000;
}

export default function AssignmentsWidget({ size }: Props) {
  const [items, setItems] = useState<Assignment[]>([]);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { week, year } = getWeekAndYear();
    apiFetch<{ success: boolean; data: Assignment[] }>(
      `/api/assignments/week?week=${week}&year=${year}`
    )
      .then((d) => setItems(d.data ?? []))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  const compact = size.endsWith('x1');
  const limit = compact ? 3 : 6;

  if (loading) return <WidgetLoading rows={compact ? 2 : 4} />;
  if (failed)
    return <WidgetEmpty icon={ClipboardList}>Assignments could not be loaded.</WidgetEmpty>;
  if (items.length === 0)
    return <WidgetEmpty icon={ClipboardList}>No assignments this week.</WidgetEmpty>;

  return (
    <div className={widgetListClassName}>
      {items.slice(0, limit).map((item) => {
        const subject = parseSubject(item.subTitle);
        const complete = ['SUBMITTED', 'FINISHED'].includes(item.submissionStatus);
        const soon = !complete && isDueSoon(item.sortDate);

        return (
          <Link
            key={item.id}
            href={`/subjects/${item.activityId}/${item.id}`}
            className={cn(widgetRowClassName, widgetLinkClassName)}
          >
            <WidgetItemIcon
              icon={complete ? CheckCircle2 : ClipboardList}
              className={complete ? 'text-emerald-600 dark:text-emerald-400' : undefined}
            />
            <div className="min-w-0 flex-1">
              <p className={cn(widgetTitleClassName, 'line-clamp-2')}>{item.title}</p>
              <div
                className={cn(
                  widgetDetailClassName,
                  'mt-1 flex flex-wrap items-center gap-x-2 gap-y-1'
                )}
              >
                {subject && <span>{subject}</span>}
                <span
                  className={cn(
                    'inline-flex items-center gap-1',
                    soon && 'font-medium text-amber-700 dark:text-amber-300'
                  )}
                >
                  <CalendarDays aria-hidden="true" className="size-3.5" />
                  {formatDue(item.sortDate)}
                  {soon && ' (due soon)'}
                </span>
                {complete && <span>Submitted</span>}
              </div>
            </div>
          </Link>
        );
      })}
      {items.length > limit && (
        <Link
          href="/subjects"
          className={cn(
            widgetLinkClassName,
            'text-brand-strong block px-2 py-2 text-xs font-medium'
          )}
        >
          View {items.length - limit} more
        </Link>
      )}
    </div>
  );
}
