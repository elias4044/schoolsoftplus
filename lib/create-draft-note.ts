import { apiFetch } from '@/lib/api-client';
import type { Note } from '@/components/NoteEditor';

export function createDraftNote() {
  return apiFetch<{ note: Note }>('/api/notes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Untitled', content: '', status: 'draft' }),
  });
}
