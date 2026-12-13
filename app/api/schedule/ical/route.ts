import { NextRequest, NextResponse } from 'next/server';

import { categories, type CalendarSettings, type Subscription } from '@/lib/calendar-export';
import { getDb } from '@/app/api/lib/firebaseAdmin';
import {
  InputError,
  isObject,
  readJsonObject,
  withValidation,
} from '@/app/api/lib/routeValidation';
import { createSchoolsoftClient, requireSession } from '@/app/api/lib/schoolsoft';

const root = '/rest-api/student/ical/';
const subscriptions = root + 'subscription';
const settingsPath = root + 'settings';
const uncertain =
  'SchoolSoft could not confirm the calendar link. Check again before making changes.';

function settings(data: unknown): CalendarSettings {
  if (!isObject(data) || !Number.isSafeInteger(data.id) || Number(data.id) < 1)
    throw new InputError('Calendar settings unavailable.');
  const result = { id: data.id } as CalendarSettings;
  for (const key of Object.keys(categories) as (keyof typeof categories)[]) {
    const value = data[key];
    if (typeof value !== 'boolean') throw new InputError('Incomplete calendar settings.');
    result[key] = value;
  }
  return result;
}

async function handle(req: NextRequest) {
  const session = await requireSession(req);
  if (!session) throw new InputError('Not authenticated.', 401);
  const { school, userId, cookieString } = session;
  const api = createSchoolsoftClient(school);
  const options = { headers: { Cookie: cookieString, Accept: 'application/json, text/plain' } };
  const params = req.nextUrl.searchParams;
  const method = req.method;
  if (method !== 'GET' && req.headers.get('content-type')?.split(';')[0] !== 'application/json')
    throw new InputError('Expected JSON.', 415);
  const body = method === 'GET' ? {} : await readJsonObject(req);

  function parseLink(data: unknown): Subscription {
    const prefix = 'https://sms.schoolsoft.se/' + school + '/rest-api/ical-feed/student/';
    if (
      !isObject(data) ||
      !Number.isSafeInteger(data.id) ||
      Number(data.id) < 1 ||
      typeof data.url !== 'string' ||
      !data.url.startsWith(prefix) ||
      !/^[a-zA-Z0-9_-]+$/.test(data.url.slice(prefix.length))
    )
      throw new InputError(uncertain, 502);
    return {
      id: Number(data.id),
      description: typeof data.description === 'string' ? data.description : '',
      url: data.url,
    };
  }
  async function current() {
    const { status, data } = await api.get(subscriptions, options);
    if (status === 204) return null;
    return parseLink(data);
  }
  try {
    if (params.get('resource') === 'settings') {
      const existing = settings((await api.get(settingsPath, options)).data);
      if (method === 'GET') return NextResponse.json({ settings: existing });
      if (method !== 'PUT' || body.id !== existing.id)
        throw new InputError('Reload calendar settings.', 409);
      const response = await api.put(settingsPath + '/' + existing.id, settings(body), options);
      return NextResponse.json({ settings: settings(response.data) });
    }
    const link = await current();
    if (method === 'GET') {
      if (params.get('download') !== '1') return NextResponse.json({ subscription: link });
      if (!link || String(link.id) !== params.get('id')) throw new InputError(uncertain, 409);
      const feed = await api.get(new URL(link.url).pathname.slice(school.length + 1), {
        responseType: 'text',
        headers: { Accept: 'text/calendar' },
      });
      if (
        typeof feed.data !== 'string' ||
        !feed.data.trim().startsWith('BEGIN:VCALENDAR') ||
        !feed.data.trim().endsWith('END:VCALENDAR')
      )
        throw new InputError('SchoolSoft did not return a calendar file.', 502);
      return new NextResponse(feed.data, {
        headers: {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': 'attachment; filename="SchoolSoft.ics"',
          'Cache-Control': 'private, no-store',
        },
      });
    }
    // Atomic across tabs, devices and server instances. Never retry a POST with an unknown outcome.
    const guard = () =>
      getDb()
        .collection('ical_subscription_guards_v1')
        .doc(encodeURIComponent(school + ':' + userId));
    if (method === 'POST') {
      if (body.confirm !== true) throw new InputError('Confirm calendar link creation.');
      if (link) return NextResponse.json({ subscription: link });
      const ref = guard();
      let reservation;
      try {
        reservation = await ref.create({ requestedAt: Date.now() });
      } catch {
        throw new InputError(
          'Link creation is blocked because a previous request may still be active. Check SchoolSoft for an existing link.',
          409
        );
      }
      // If the second read fails, no POST was attempted, so releasing this reservation is safe.
      try {
        const existing = await current();
        if (existing) return NextResponse.json({ subscription: existing });
      } catch (error) {
        await ref.delete({ lastUpdateTime: reservation.writeTime });
        throw error;
      }
      const response = await api.post(subscriptions, undefined, options);
      const created = await current();
      if (!created || String(created.id) !== String(response.data).trim())
        throw new InputError(uncertain, 502);
      return NextResponse.json({ subscription: created }, { status: 201 });
    }
    if (!link || body.id !== link.id) throw new InputError('The link changed. Check again.', 409);
    const path = subscriptions + '/' + link.id;
    if (method === 'DELETE') {
      const before = await guard().get();
      await api.delete(path, options);
      if (await current()) throw new InputError(uncertain, 409);
      if (before.updateTime) await guard().delete({ lastUpdateTime: before.updateTime });
      return NextResponse.json({ subscription: null });
    }
    if (
      typeof body.description !== 'string' ||
      !body.description.trim() ||
      body.description.length > 200
    )
      throw new InputError('Enter a calendar name.');
    const updated = await api.put(path, { ...link, description: body.description.trim() }, options);
    return NextResponse.json({ subscription: parseLink(updated.data) });
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError(
      params.get('resource') === 'settings'
        ? 'Could not confirm your calendar settings.'
        : uncertain,
      502
    );
  }
}
export const GET = withValidation(handle);
export const POST = withValidation(handle);
export const PUT = withValidation(handle);
export const DELETE = withValidation(handle);
