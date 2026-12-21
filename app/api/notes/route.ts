import { NextRequest, NextResponse } from 'next/server';

import { getAuthenticatedUserId } from '@/app/api/lib/authenticatedUser';
import { createNote, getNotesByUser } from '@/app/api/lib/notesDb';
import { readJsonObject, validateFields, withValidation } from '@/app/api/lib/routeValidation';
import { trackNoteCreated } from '@/app/api/lib/statsHelper';
import { noteFields } from '@/app/api/lib/studyValidation';

export const GET = withValidation(async function GET(req: NextRequest) {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const notes = await getNotesByUser(userId);
  if (req.nextUrl.searchParams.get('summary') === '1') {
    return NextResponse.json({
      success: true,
      notes: notes.map(({ id, title, status, updatedAt }) => ({ id, title, status, updatedAt })),
    });
  }
  if (req.nextUrl.searchParams.get('preview') === '1')
    return NextResponse.json({
      notes: notes.map(({ id, title, content, subjectId }) => ({
        id,
        title,
        content: content.slice(0, 200),
        subjectId: subjectId ?? null,
      })),
    });
  return NextResponse.json({ success: true, notes });
});

export const POST = withValidation(async function POST(req: NextRequest) {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = (await readJsonObject(req)) as {
    title?: string;
    content?: string;
    status?: string;
    subjectId?: number | null;
  };
  validateFields(body, noteFields);

  const note = await createNote(
    userId,
    body.title ?? 'Untitled',
    body.content ?? '',
    (body.status as 'draft' | 'published' | 'archived') ?? 'draft',
    body.subjectId
  );
  trackNoteCreated();
  return NextResponse.json({ success: true, note }, { status: 201 });
});
