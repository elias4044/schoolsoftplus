import { NextRequest, NextResponse } from 'next/server';

import { schoolCalendarItem } from '@/lib/schedule-calendar';
import { isoWeek } from '@/lib/schedule-utils';
import { handleApiError } from '@/app/api/lib/apiError';
import { InputError, readJsonObject, withValidation } from '@/app/api/lib/routeValidation';
import { createSchoolsoftClient, requireSession } from '@/app/api/lib/schoolsoft';
import { cleanSubjectContent } from '@/app/api/lib/subjectHtml';

import { eventDetailsRef, eventPayload, parseDetails } from './model';

const calendar = '/rest-api/student/calendar/event';

export const GET = withValidation(async function GET(req: NextRequest) {
  const session = await requireSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 });
  }

  const params = req.nextUrl.searchParams;
  if (params.has('eventId')) {
    const snapshot = await eventDetailsRef(session, params.get('eventId')).get();
    return NextResponse.json({
      success: true,
      details: snapshot.exists ? parseDetails(snapshot.data()) : null,
    });
  }
  const week = params.get('week'),
    year = params.get('year');
  if (!week || !year) throw new InputError('Specify an ISO year and week.');
  const api = createSchoolsoftClient(session.school);
  try {
    const response = await api.get(calendar + '/year/' + Number(year) + '/week/' + Number(week), {
      headers: { Cookie: session.cookieString, Accept: 'application/json' },
      responseType: 'json',
    });
    const events = Array.isArray(response.data) ? response.data : response.data?.events;
    if (!Array.isArray(events)) throw new Error('Invalid calendar events response');
    return NextResponse.json({ success: true, events: cleanSubjectContent(events) });
  } catch (error) {
    return handleApiError(error, 'scheduleEvents');
  }
});

export const POST = withValidation(async function POST(req: NextRequest) {
  const contentType = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return NextResponse.json(
      { success: false, error: 'Expetced application/json.' },
      { status: 415 }
    );
  }

  const session = await requireSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 });
  }

  const event = eventPayload(await readJsonObject(req));
  const api = createSchoolsoftClient(session.school);
  try {
    const response = await api.post(calendar, event, {
      headers: { Cookie: session.cookieString, Accept: 'application/json' },
      responseType: 'json',
    });
    if (!response.data || typeof response.data !== 'object' || !response.data.eventId) {
      throw new Error('Invalid calendar event response');
    }
    return NextResponse.json(
      { success: true, event: cleanSubjectContent(response.data) },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error, 'scheduleEvents');
  }
});

export const PUT = withValidation(async function PUT(req: NextRequest) {
  const session = await requireSession(req);
  if (!session)
    return NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 });
  const body = await readJsonObject(req);

  if (!('details' in body)) {
    if (
      !/^[1-9]\d{0,15}$/.test(String(body.eventId)) ||
      !['number', 'string'].includes(typeof body.eventId)
    )
      throw new InputError('Invalid event ID.');
    const payload = eventPayload(body);
    const api = createSchoolsoftClient(session.school);
    try {
      // Keep SchoolSoft's original recurrence when its read format cannot be edited here.
      if (body.preserveSeriesDay !== undefined) {
        const date = String(body.preserveSeriesDay);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new InputError('Invalid event date.');
        const anchor = new Date(date + 'T12:00:00Z');
        const week = isoWeek(anchor);
        anchor.setUTCDate(anchor.getUTCDate() + 3 - ((anchor.getUTCDay() + 6) % 7));
        const result = await api.get(
          calendar + '/year/' + anchor.getUTCFullYear() + '/week/' + week,
          {
            headers: { Cookie: session.cookieString, Accept: 'application/json' },
            responseType: 'json',
          }
        );
        const rows = Array.isArray(result.data) ? result.data : result.data?.events;
        const original =
          Array.isArray(rows) &&
          rows.find(
            (row) =>
              String(row?.eventId) === String(body.eventId) && row.startDate?.slice(0, 10) === date
          );
        if (!original?.eventSeries || !schoolCalendarItem(original, 'event')?.editable)
          throw new InputError('The event changed. Refresh your calendar.', 409);
        payload.eventSeries = original.eventSeries;
      }
      const response = await api.put(calendar + '/' + body.eventId, payload, {
        headers: { Cookie: session.cookieString, Accept: 'application/json' },
        responseType: 'json',
      });
      if (response.data?.eventId && String(response.data.eventId) !== String(body.eventId))
        throw new Error('Unexpected updated event');
      if (
        !response.data?.eventId &&
        response.data !== '' &&
        response.data != null &&
        String(response.data) !== String(body.eventId)
      )
        throw new Error('Unexpected update response');
      return NextResponse.json({
        success: true,
        // An empty PUT response still represents a saved event. Normalize it like a weekly read.
        event: cleanSubjectContent({
          eventId: body.eventId,
          name: payload.name,
          startDate: payload.fromdate.replace(' ', 'T'),
          endDate: payload.todate.replace(' ', 'T'),
          description: payload.description,
          allDay: !!payload.allday,
          category: 'privateEvent',
          editable: true,
          eventSeries:
            body.preserveSeriesDay || payload.eventSeries.weekInterval ? payload.eventSeries : null,
          ...(response.data?.eventId ? response.data : {}),
        }),
      });
    } catch (error) {
      return handleApiError(error, 'scheduleEvents');
    }
  }
  const ref = eventDetailsRef(session, body.eventId);
  const details = parseDetails(body.details);
  if (!details.location && !details.notes && !details.tasks.length && !details.links.length)
    await ref.delete();
  else await ref.set(details);
  return NextResponse.json({ success: true, details });
});

export const DELETE = withValidation(async function DELETE(req: NextRequest) {
  const session = await requireSession(req);
  if (!session) throw new InputError('Not authenticated.', 401);
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json')
    throw new InputError('Expected JSON.', 415);
  const { eventId } = await readJsonObject(req);
  if (!['number', 'string'].includes(typeof eventId) || !/^[1-9]\d{0,15}$/.test(String(eventId)))
    throw new InputError('Invalid event ID.');
  const api = createSchoolsoftClient(session.school);
  try {
    const result = await api.delete(calendar + '/' + eventId, {
      headers: { Cookie: session.cookieString, Accept: 'application/json' },
    });
    if (
      result.data === false ||
      result.data?.success === false ||
      (typeof result.data === 'string' && result.data.trim().startsWith('<'))
    )
      throw new Error('Deletion not confirmed.');
  } catch (error) {
    return handleApiError(error, 'scheduleDelete');
  }
  try {
    await eventDetailsRef(session, eventId).delete();
  } catch {
    return NextResponse.json({ success: true, detailsCleared: false });
  }
  return NextResponse.json({ success: true, detailsCleared: true });
});
