import { NextRequest, NextResponse } from 'next/server';

import { handleApiError } from '@/app/api/lib/apiError';
import { withValidation } from '@/app/api/lib/routeValidation';
import { createSchoolsoftClient, requireSession } from '@/app/api/lib/schoolsoft';
import { cleanSubjectContent } from '@/app/api/lib/subjectHtml';

export const GET = withValidation(async function GET(req: NextRequest) {
  const session = await requireSession(req);
  if (!session) {
    return NextResponse.json({ success: false, error: 'Not authenticated.' }, { status: 401 });
  }

  const api = createSchoolsoftClient(session.school);
  try {
    const response = await api.get('/rest-api/student/calendar/subject_room/ps_entities', {
      headers: { Cookie: session.cookieString, Accept: 'application/json' },
      responseType: 'json',
    });
    if (!Array.isArray(response.data)) throw new Error('Invalid calendar entities response');
    return NextResponse.json({ success: true, ps_entities: cleanSubjectContent(response.data) });
  } catch (error) {
    return handleApiError(error, 'schedulePsEntities');
  }
});
