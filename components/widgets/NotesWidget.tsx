'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Archive, FileText, Globe, StickyNote } from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { WidgetSize } from '@/lib/widgets/types';
import type { NoteStatus } from '@/app/api/lib/notesDb';

import {
  widgetDetailClassName,
  WidgetEmpty,
  WidgetItemIcon,
  widgetLinkClassName,
  widgetListClassName,
  WidgetLoading,
  widgetRowClassName,
  widgetTitleClassName,
} from './WidgetContent';

interface Note {
  id: string;
  title: string;
  content: string;
  status: NoteStatus;
  updatedAt: number;
}
interface Props {
  size: WidgetSize;
}

const STATUS_ICON: Record<NoteStatus, typeof FileText> = {
  draft: FileText,
  published: Globe,
  archived: Archive,
};
function stripMd(md: string) {
  return md
    .replace(/[#*_`~>[\]!]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function NotesWidget({ size }: Props) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    apiFetch<{ notes: Note[] }>('/api/notes')
      .then((d) => setNotes(Array.isArray(d.notes) ? d.notes : []))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  const compact = size.endsWith('x1');

  if (loading) return <WidgetLoading />;
  if (failed) return <WidgetEmpty icon={StickyNote}>Notes could not be loaded.</WidgetEmpty>;
  if (!notes.length) return <WidgetEmpty icon={StickyNote}>No notes yet.</WidgetEmpty>;

  return (
    <ul className={widgetListClassName}>
      {notes.slice(0, compact ? 3 : 8).map((note) => (
        <li key={note.id}>
          <Link
            href={'/notes?id=' + encodeURIComponent(note.id)}
            className={cn(widgetRowClassName, widgetLinkClassName)}
          >
            <WidgetItemIcon icon={STATUS_ICON[note.status] ?? FileText} />
            <div className="min-w-0 flex-1">
              <p className={cn(widgetTitleClassName, 'truncate')}>
                {note.title || 'Untitled note'}
              </p>
              <p className={cn(widgetDetailClassName, 'mt-1 truncate')}>
                <span className="capitalize">{note.status}</span>
                {!compact && note.content && (
                  <>
                    {' '}
                    {'/'} {stripMd(note.content)}
                  </>
                )}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
