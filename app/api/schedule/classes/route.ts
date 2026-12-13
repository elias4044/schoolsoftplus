import { NextRequest, NextResponse } from 'next/server';

import { handleApiError } from '@/app/api/lib/apiError';
import { isObject, withValidation } from '@/app/api/lib/routeValidation';
import { createSchoolsoftClient, requireSession } from '@/app/api/lib/schoolsoft';

export const GET = withValidation(async function GET(req: NextRequest) {
  const session = await requireSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 });
  }

  const api = createSchoolsoftClient(session.school);
  try {
    const response = await api.get('/rest-api/student/calendar/options/class', {
      headers: { Cookie: session.cookieString, Accept: 'application/json' },
      responseType: 'json',
    });
    if (!Array.isArray(response.data)) throw new Error('Invalid class options response');
    const classes = new Map<string, { id: string; label: string; groupBy: string | null }>();
    for (const option of response.data) {
      if (!isObject(option) || typeof option.id !== 'string' || typeof option.label !== 'string') {
        continue;
      }
      if (!/^\d+$/.test(option.id) || !option.label.trim() || classes.has(option.id)) continue;
      classes.set(option.id, {
        id: option.id,
        label: option.label.trim(),
        groupBy: typeof option.groupBy === 'string' ? option.groupBy : null,
      });
    }
    return NextResponse.json({ success: true, classes: Array.from(classes.values()) });
  } catch (error) {
    return handleApiError(error, 'scheduleClasses');
  }
});
