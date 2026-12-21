import { readWeeklySeries, type WeeklySeries } from './event-series';
import { isCancelled, localDateKey, timeStr, type Lesson } from './schedule-utils';

type CalendarKind = 'lesson' | 'event' | 'coursework' | 'assignment';

export interface CalendarItem {
  id: string;
  kind: CalendarKind;
  title: string;
  label: string;
  startDay: string;
  endDay: string;
  start: string;
  end: string;
  allDay: boolean;
  color?: string;
  teachingGroup?: string;
  lessonSubject?: string;
  detail?: string;
  cancelled?: boolean;
  attendance?: Lesson['attendance'];
  lessonDescription?: string;
  description?: string;
  href?: string;
  schoolAnnouncement?: boolean;
  editable?: boolean;
  preserveSeries?: boolean;
  series?: WeeklySeries;
}

export function scheduleStatus(item: CalendarItem) {
  if (item.cancelled) return 'Cancelled';
  const record = item.attendance;
  if (!record || !['present', 'närvarande'].includes(record.name.toLowerCase()))
    return record?.name;
  return record.absence && record.absence > 0 ? `${record.absence} min absent` : undefined;
}

export interface TimeSlot {
  start: string;
  end: string;
  items: CalendarItem[];
}

export function isScheduleItemVisible(item: CalendarItem) {
  const isCoursework = item.kind === 'assignment' || item.kind === 'coursework';
  return !isCoursework || (!item.allDay && item.startDay === item.endDay);
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function numericId(value: unknown) {
  const id = typeof value === 'number' || typeof value === 'string' ? String(value) : '';
  return /^[1-9]\d*$/.test(id) ? id : '';
}

function parseDate(value: unknown) {
  const raw = text(value);
  if (!/^\d{4}-\d{2}-\d{2}(?:$|[T ])/.test(raw)) return null;
  const date = new Date(raw + (raw.length === 10 ? 'T00:00:00' : ''));
  if (!Number.isFinite(date.getTime())) return null;
  return { day: localDateKey(date), time: raw.length > 10 ? timeStr(raw) : '' };
}

export function offsetDay(day: string, offset: number) {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() + offset);
  return localDateKey(date);
}

function lastDay(startDay: string, endDay: string, allDay: boolean, endTime: string) {
  if (endDay <= startDay) return startDay;
  return allDay && endTime === '00:00' ? offsetDay(endDay, -1) : endDay;
}

export function lessonCalendarItem(lesson: Lesson): CalendarItem {
  const kind = lesson.category && lesson.category !== 'lesson' ? 'event' : 'lesson';
  return {
    id: `${kind}:${lesson.eventId}`,
    kind,
    title: lesson.name,
    cancelled: isCancelled(lesson),
    attendance: kind === 'lesson' && !isCancelled(lesson) ? lesson.attendance : undefined,
    lessonDescription: lesson.description !== lesson.name.trim() ? lesson.description : undefined,
    ...(lesson.subject ? { lessonSubject: lesson.subject } : {}),
    label: kind === 'lesson' ? 'Lesson' : 'Event',
    startDay: lesson.date,
    endDay: lastDay(lesson.date, lesson.endDay ?? lesson.date, lesson.allDay ?? false, lesson.end),
    start: lesson.start,
    end: lesson.end,
    allDay: lesson.allDay ?? false,
    color: lesson.eventColor,
    teachingGroup: lesson.teachingGroup,
    detail: [lesson.room, lesson.teacher].filter(Boolean).join(' · '),
  };
}

export function schoolCalendarItem(
  value: unknown,
  source: 'event' | 'coursework'
): CalendarItem | null {
  const raw = record(value);
  const id = numericId(source === 'event' ? raw.eventId : raw.entityId);
  const title = text(raw.name);
  const start = parseDate(raw.startDate);
  const end = parseDate(raw.endDate);
  if (!id || !title || !start) return null;

  const allDay = raw.allDay === true || !start.time;
  const category = text(raw.category).toLowerCase();
  const series = source === 'event' ? readWeeklySeries(raw.eventSeries) : undefined;
  const seriesData = record(raw.eventSeries);
  const isAssignment = source === 'coursework' && category === 'assignment';
  const roomId = numericId(raw.activityId);
  const planningId = numericId(raw.planningId);
  const href =
    roomId && isAssignment
      ? `/subjects/${roomId}/${id}`
      : roomId && planningId
        ? `/subjects/${roomId}/${planningId}?type=planning`
        : undefined;

  return {
    id: `${isAssignment ? 'assignment' : source}:${id}`,
    kind: source,
    editable:
      source === 'event' &&
      (raw.editable === true ||
        raw.editable === 1 ||
        raw.editable === 'true' ||
        raw.editable === '1' ||
        (raw.editable == null && category === 'privateevent')),
    series,
    preserveSeries:
      source === 'event' && !series && !!raw.eventSeries && seriesData.weekInterval !== 0,
    schoolAnnouncement:
      source === 'event' &&
      category === 'schoolcalendarevent' &&
      allDay &&
      lastDay(start.day, end?.day ?? start.day, allDay, end?.time ?? '') > start.day,
    title,
    label:
      source === 'event'
        ? category === 'privateevent'
          ? 'Personal event'
          : category === 'schoolcalendarevent'
            ? 'School event'
            : 'Event'
        : text(raw.typeName) || 'Coursework',
    startDay: start.day,
    endDay: lastDay(start.day, end?.day ?? start.day, allDay, end?.time ?? ''),
    start: start.time,
    end: end?.time || start.time,
    allDay,
    color: text(raw.eventColor),
    teachingGroup: text(raw.teachingGroup),
    detail: [raw.activity, raw.room, raw.teacher].map(text).filter(Boolean).join(' · '),
    description: text(raw.description) || text(raw.strippedDescription),
    href,
  };
}

export function assignmentCalendarItem(value: unknown): CalendarItem | null {
  const raw = record(value);
  const id = numericId(raw.id);
  const subject = numericId(raw.activityId);
  const title = text(raw.title);
  const deadline = parseDate(raw.sortDate);
  if (!id || !title || !deadline) return null;

  const submitted = ['SUBMITTED', 'FINISHED'].includes(text(raw.submissionStatus));
  return {
    id: `assignment:${id}`,
    kind: 'assignment',
    title,
    label: submitted ? 'Submitted' : 'Assignment due',
    startDay: deadline.day,
    endDay: deadline.day,
    start: deadline.time,
    end: deadline.time,
    allDay: false,
    detail: text(raw.subTitle),
    href: subject ? `/subjects/${subject}/${id}` : undefined,
  };
}

export function buildCalendarDay(items: CalendarItem[], day: string) {
  const untimed: CalendarItem[] = [];
  const slots = new Map<string, TimeSlot>();

  for (const item of items) {
    if (item.startDay > day || item.endDay < day) continue;
    if (item.allDay || item.kind === 'assignment' || item.startDay !== item.endDay || !item.end) {
      untimed.push(item);
      continue;
    }

    const end = item.end < item.start ? item.start : item.end;
    const key = `${item.start}-${end}`;
    const slot = slots.get(key);
    if (slot) slot.items.push(item);
    else slots.set(key, { start: item.start, end, items: [item] });
  }

  return {
    untimed: untimed.sort((a, b) => a.start.localeCompare(b.start)),
    slots: Array.from(slots.values()).sort(
      (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)
    ),
  };
}

// A recurring event may share its SchoolSoft ID across several dates.
function occurrenceKey(item: CalendarItem) {
  return item.kind === 'event' ? item.id + ':' + item.startDay : item.id;
}
export function mergeScheduleItems(
  lessons: Lesson[],
  personal: boolean,
  events: CalendarItem[] | null,
  coursework: CalendarItem[] | null,
  assignments: CalendarItem[] | null
) {
  const merged = new Map<string, CalendarItem>();
  for (const lesson of lessons) {
    // Only the weekly calendar owns personal events. The lesson feed can retain deleted copies.
    if (
      personal &&
      ['event', 'privateevent', 'calendarevent', 'schoolcalendarevent'].includes(
        lesson.category?.trim().toLowerCase() ?? ''
      )
    )
      continue;
    const item = lessonCalendarItem(lesson);
    merged.set(occurrenceKey(item), item);
  }
  if (personal) {
    for (const source of [events, coursework, assignments]) {
      for (const item of source ?? []) {
        const key = occurrenceKey(item);
        const previous = merged.get(key);
        // Keep the assignment deadline, while carrying over coursework description and links.
        merged.set(
          key,
          previous
            ? {
                ...previous,
                ...item,
                description:
                  item.kind === 'event'
                    ? item.description
                    : item.description || previous.description,
                href: item.href || previous.href,
              }
            : item
        );
      }
    }
  }
  return [...merged.values()].filter(isScheduleItemVisible);
}

export function weekendItemCount(items: CalendarItem[], monday: string) {
  const saturday = offsetDay(monday, 5),
    sunday = offsetDay(monday, 6);
  return items.filter(
    (item) => !item.schoolAnnouncement && item.startDay <= sunday && item.endDay >= saturday
  ).length;
}
