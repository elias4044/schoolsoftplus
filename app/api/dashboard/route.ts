import { NextRequest, NextResponse } from 'next/server';

import { handleApiError } from '@/app/api/lib/apiError';
import { InputError, withValidation } from '@/app/api/lib/routeValidation';
import { createSchoolsoftClient, requireSession } from '@/app/api/lib/schoolsoft';
import { cachedSchoolsoftGet } from '@/app/api/lib/schoolsoftReadCache';
import { trackAssignmentsFetch } from '@/app/api/lib/statsHelper';

const base = '/rest-api/student/startpage';

function assignmentRange(searchParams: URLSearchParams) {
  const from = searchParams.get('from_date');
  const to = searchParams.get('to_date');
  if (from !== null || to !== null) {
    const parse = (value: string | null) => {
      if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
      const time = Date.parse(`${value}T00:00:00Z`);
      return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value
        ? time
        : NaN;
    };
    const days = (parse(to) - parse(from)) / 86_400_000;
    if (!from || !to || !(days >= 0 && days <= 6)) {
      throw new InputError('Provide a valid assignment date range of up to seven days');
    }
    return { from_date: from, to_date: to };
  }

  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Stockholm',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (name: string) => Number(parts.find(({ type }) => type === name)?.value);
  const monday = new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setUTCDate(sunday.getUTCDate() + 6);
  return {
    from_date: monday.toISOString().slice(0, 10),
    to_date: sunday.toISOString().slice(0, 10),
  };
}

function getPath(resource: string | null, searchParams: URLSearchParams) {
  switch (resource) {
    case 'assignments':
      return `${base}/assignments?${new URLSearchParams(assignmentRange(searchParams))}`;
    case 'results':
      return `${base}/assessments?limit=6&onlyUnRead=false`;
    case 'bookings':
      return `${base}/timebooking/current?limit=6&onlyShowUnread=false`;
    default:
      throw new InputError('Invalid dashboard resource');
  }
}

export const GET = withValidation(async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const resource = searchParams.get('resource');
  const session = await requireSession(req);
  if (!session) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  const path = getPath(resource, searchParams);
  try {
    const api = createSchoolsoftClient(session.school);
    const { data } = await cachedSchoolsoftGet(api, session.cookieString, path, {
      force: searchParams.get('refresh') === '1',
    });
    if (!Array.isArray(data)) throw new Error('Invalid SchoolSoft dashboard response');
    if (resource === 'assignments') trackAssignmentsFetch();
    return NextResponse.json({ data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return handleApiError(error, 'dashboard');
  }
});
