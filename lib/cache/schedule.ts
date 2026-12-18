import { apiFetch } from '@/lib/api-client';
import { fetchCached } from '@/lib/cache';
import {
  assignmentCalendarItem,
  offsetDay,
  schoolCalendarItem,
  type CalendarItem,
} from '@/lib/schedule-calendar';
import { getWeekBounds, mapScheduleEvent, type Lesson } from '@/lib/schedule-utils';

type Week = ReturnType<typeof getWeekBounds>['week'];

export interface ScheduleClass {
  id: string;
  label: string;
  groupBy: string | null;
}

export const scheduleClassesKey = 'schedule:classes';

type CalendarResource = 'events' | 'coursework' | 'assignments';

export function calendarKey(resource: CalendarResource, monday: string) {
  if (resource === 'events') return 'schedule:events:v3:' + monday;
  return resource === 'coursework' ? 'schedule:coursework' : `schedule:${resource}:${monday}`;
}

export function fetchCalendarResource(
  resource: CalendarResource,
  dates: { monday: string; sunday: string; week: Week },
  force = false
): Promise<CalendarItem[]> {
  return fetchCached(
    calendarKey(resource, dates.monday),
    resource === 'events' ? 0 : resource === 'coursework' ? 300_000 : 60_000,
    async () => {
      let rows: unknown[];
      let mapItem: (row: unknown) => CalendarItem | null;
      switch (resource) {
        case 'events': {
          const response = await apiFetch<{ events: unknown[] }>('/api/schedule/events', {
            params: { year: Number(offsetDay(dates.monday, 3).slice(0, 4)), week: dates.week },
          });
          rows = response.events;
          mapItem = (row) => schoolCalendarItem(row, 'event');
          break;
        }
        case 'coursework': {
          const response = await apiFetch<{ ps_entities: unknown[] }>('/api/schedule/ps_entities');
          rows = response.ps_entities;
          mapItem = (row) => schoolCalendarItem(row, 'coursework');
          break;
        }
        case 'assignments': {
          const response = await apiFetch<{ data: unknown[] }>('/api/dashboard', {
            params: {
              resource: 'assignments',
              from_date: dates.monday,
              to_date: dates.sunday,
              refresh: force ? '1' : undefined,
            },
          });
          rows = response.data;
          mapItem = assignmentCalendarItem;
        }
      }

      if (!Array.isArray(rows)) throw new Error('Invalid calendar response');
      return rows.map(mapItem).filter((item): item is CalendarItem => item !== null);
    },
    force
  );
}

export function fetchScheduleClasses(force = false): Promise<ScheduleClass[]> {
  return fetchCached(
    scheduleClassesKey,
    5 * 60_000,
    async () => {
      const response = await apiFetch<{ classes: ScheduleClass[] }>('/api/schedule/classes');
      if (!Array.isArray(response?.classes)) throw new Error('Invalid schedule classes response');
      return response.classes;
    },
    force
  );
}

export const scheduleKey = (week: Week, classId?: string) =>
  classId === undefined
    ? `schedule:personal:week:${week}`
    : `schedule:class:${classId}:week:${week}`;

export function fetchSchedule(week: Week, classId?: string, maxAgeMs = 0): Promise<Lesson[]> {
  return fetchCached(
    scheduleKey(week, classId),
    maxAgeMs,
    async () => {
      const response = await apiFetch<{ schedule: unknown[] }>('/api/schedule', {
        params: { week, classId },
      });
      if (!Array.isArray(response?.schedule)) throw new Error('Invalid schedule response');
      return response.schedule
        .map((row) => mapScheduleEvent(row, classId === undefined))
        .filter((lesson): lesson is Lesson => lesson !== null);
    },
    false,
    schedulePreview
  );
}

// Only persist timetable fields. Attendance and free text stay in memory.
export function schedulePreview(lessons: Lesson[]): Lesson[] {
  return lessons.map(
    ({
      eventId,
      name,
      teacher,
      room,
      teachingGroup,
      start,
      end,
      date,
      endDay,
      eventColor,
      category,
      allDay,
      status,
    }) => ({
      eventId,
      name,
      teacher,
      room,
      teachingGroup,
      start,
      end,
      date,
      endDay,
      eventColor,
      category,
      allDay,
      status,
    })
  );
}

/**
 * Fetch and cache several weeks, given as offsets from the current week (0 = this week).
 * With `maxAgeMs`, weeks cached more recently than that are skipped.
 */
export async function prefetchScheduleWeeks(
  offsets: number[],
  { classId, maxAgeMs = 0 }: { classId?: string; maxAgeMs?: number } = {}
): Promise<void> {
  await Promise.all(
    offsets.map(async (offset) => {
      const { week } = getWeekBounds(offset);
      try {
        await fetchSchedule(week, classId, maxAgeMs);
      } catch {
        /* prefetch is best-effort */
      }
    })
  );
}

/** Schedule page: this week first, then next week and last week. */
export function prefetchSchedulePage(offsets: number[] = [0, 1, -1]): Promise<void> {
  return prefetchScheduleWeeks(offsets);
}
