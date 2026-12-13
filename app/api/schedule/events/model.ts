import sanitizeHtml from 'sanitize-html';

import { validEventLink, type EventDetails } from '@/lib/event-details';
import { readWeeklySeries, schoolDay, weekdays } from '@/lib/event-series';
import { getDb } from '@/app/api/lib/firebaseAdmin';
import { InputError, isObject } from '@/app/api/lib/routeValidation';
import type { VerifiedSession } from '@/app/api/lib/schoolsoft';

function field(value: unknown, max: number, optional = false) {
  if (typeof value !== 'string' || value.length > max || (!optional && !value.trim()))
    throw new InputError('Invalid or missing event field.');
  return value.trim();
}
function dateTime(value: unknown) {
  const time = field(value, 16).replace(' ', 'T');
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(time) ||
    !Number.isFinite(Date.parse(time + 'Z')) ||
    new Date(time + 'Z').toISOString().slice(0, 16) !== time
  )
    throw new InputError('Invalid event date or time.');
  return time;
}
function instant(value: unknown, fallback: Date) {
  if (value === undefined) return fallback.toISOString();
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)))
    throw new InputError('Invalid series date.');
  return new Date(value).toISOString();
}
export function eventPayload(body: Record<string, unknown>) {
  const start = dateTime(body.fromdate ?? body.startDate),
    end = dateTime(body.todate ?? body.endDate);
  if (end <= start) throw new InputError('The event must end after it starts.');
  const allDay = body.allday ?? body.allDay ?? false;
  if (![0, 1, true, false].includes(allDay as boolean | number))
    throw new InputError('Invalid all-day value.');
  const series = body.eventSeries ?? {};
  if (!isObject(series)) throw new InputError('Invalid event series.');
  const repeat = readWeeklySeries(series);
  if (series.weekInterval !== undefined && series.weekInterval !== 0) {
    if (
      !repeat ||
      repeat.weekInterval > 52 ||
      schoolDay(repeat.end) < schoolDay(repeat.start) ||
      weekdays.some((day) => typeof series[day] !== 'boolean') ||
      (repeat.id !== '' && !/^[1-9]\d*$/.test(String(repeat.id)))
    )
      throw new InputError('Choose repeat days and a valid end date.');
    repeat.start = instant(repeat.start, new Date());
    repeat.end = instant(repeat.end, new Date());
  }
  const until = new Date(start + 'Z');
  until.setUTCMonth(until.getUTCMonth() + 3);
  const description = sanitizeHtml(field(body.description ?? '', 30000, true), {
    allowedTags: ['p', 'br', 'strong', 'em', 'u', 's', 'a', 'hr', 'ul', 'ol', 'li', 'blockquote'],
    transformTags: {
      b: 'strong',
      i: 'em',
      strike: 's',
      div: 'p',
      a: sanitizeHtml.simpleTransform('a', {
        target: '_blank',
        rel: 'noopener noreferrer nofollow',
      }),
    },
    allowedAttributes: { a: ['href', 'rel', 'target'] },
    allowedSchemes: ['https', 'http', 'mailto'],
    allowProtocolRelative: false,
  });
  return {
    name: field(body.name, 200),
    allday: Number(allDay),
    fromdate: start.replace('T', ' '),
    todate: end.replace('T', ' '),
    description,
    eventSeries: repeat ?? {
      id: '',
      weekInterval: 0,
      monday: false,
      tuesday: false,
      wednesday: false,
      thursday: false,
      friday: false,
      saturday: false,
      sunday: false,
      start: instant(series.start, new Date(start + 'Z')),
      end: instant(series.end, until),
    },
    userType: 'student',
  };
}

export function eventDetailsRef(session: VerifiedSession, id: unknown) {
  if ((typeof id !== 'string' && typeof id !== 'number') || !/^[1-9]\d{0,15}$/.test(String(id)))
    throw new InputError('Invalid event ID.');
  const owner = encodeURIComponent(
    JSON.stringify([session.school, session.sessionData.organization?.id ?? null, session.userId])
  );
  return getDb().collection('calendar_details_v1').doc(owner).collection('events').doc(String(id));
}
export function parseDetails(value: unknown): EventDetails {
  if (
    !isObject(value) ||
    !Array.isArray(value.links) ||
    value.links.length > 20 ||
    !Array.isArray(value.tasks) ||
    value.tasks.length > 50
  )
    throw new InputError('Invalid event details.');
  return {
    location: field(value.location, 200, true),
    notes: field(value.notes, 5000, true),
    tasks: value.tasks.map((task) => {
      if (!isObject(task) || typeof task.done !== 'boolean') throw new InputError('Invalid task.');
      return { text: field(task.text, 300), done: task.done };
    }),
    links: value.links.map((link) => {
      if (!isObject(link)) throw new InputError('Invalid link.');
      const href = field(link.href, 2048);
      if (!validEventLink(href)) throw new InputError('Invalid event link.');
      return { label: field(link.label, 200), href };
    }),
  };
}
