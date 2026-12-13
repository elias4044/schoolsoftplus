import { NextRequest, NextResponse } from 'next/server';

import { isoWeek } from '@/lib/schedule-utils';
import { handleApiError } from '@/app/api/lib/apiError';
import { withValidation } from '@/app/api/lib/routeValidation';
import { createSchoolsoftClient, requireSession } from '@/app/api/lib/schoolsoft';
import { trackScheduleView } from '@/app/api/lib/statsHelper';

export const GET = withValidation(async function GET(req: NextRequest) {
  const sess = await requireSession(req);
  if (!sess) {
    return NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 });
  }

  const { cookieString: cookies, school } = sess;
  const api = createSchoolsoftClient(school);

  const { searchParams } = req.nextUrl;
  const weekParam = searchParams.get('week');
  const week = weekParam === null ? isoWeek(new Date()) : Number(weekParam);
  const classId = searchParams.get('classId');
  if (
    classId !== null &&
    (!/^\d+$/.test(classId) || !Number.isSafeInteger(Number(classId)) || Number(classId) < 1)
  ) {
    return NextResponse.json({ success: false, error: 'Invalid class ID.' }, { status: 400 });
  }

  const calendar = '/rest-api/student/calendar';
  const source = classId === null ? calendar : `${calendar}/class/${classId}`;

  try {
    const response = await api.get(`${source}/lessons/week/${week}`, {
      headers: { Cookie: cookies, Accept: 'application/json' },
      responseType: 'json',
    });

    type Lesson = {
      eventId?: number | string;
      startDate?: string;
      endDate?: string;
    };

    const payload = response.data;
    if (!payload || typeof payload !== 'object') throw new Error('Invalid lessons response');
    const lessons: Lesson[] = Array.isArray(payload) ? payload : Object.values(payload);
    const uniqueLessons = new Map<string, Lesson & { startDate: string }>();

    for (const lesson of lessons) {
      if (!lesson?.eventId || !lesson.startDate) continue;
      // The same slot can hold several lessons, even on a personal timetable.
      const key = String(lesson.eventId);
      if (!uniqueLessons.has(key))
        uniqueLessons.set(key, { ...lesson, startDate: lesson.startDate });
    }

    const schedule = Array.from(uniqueLessons.values()).sort(
      (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
    );

    trackScheduleView();
    return NextResponse.json({ success: true, schedule, week });
  } catch (error) {
    return handleApiError(error, 'schedule');
  }
});
