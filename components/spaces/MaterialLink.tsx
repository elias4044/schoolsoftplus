'use client';

import { BookOpen, Layers } from 'lucide-react';

import { useCachedResource } from '@/lib/cache';
import { fetchSubjects, SUBJECTS_KEY } from '@/lib/cache/subjects';
import { subjectOptions } from '@/lib/spaces/lessons';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import Related from '@/components/spaces/Related';

export default function MaterialLink({
  subjectId,
  cardId,
}: {
  subjectId?: number | null;
  cardId: string;
}) {
  if (subjectId == null) return null;
  return <Related subjectId={String(subjectId)} cardId={cardId} />;
}

export function NoteSubject({
  value,
  change,
  cardId,
}: {
  value: number | null;
  change: (v: number | null) => void;
  cardId: string;
}) {
  const { data, error, refresh, loading } = useCachedResource(SUBJECTS_KEY, fetchSubjects);
  const options = subjectOptions(data ?? []);
  const current = String(value ?? 'none');
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      <Select value={current} onValueChange={(v) => change(v === 'none' ? null : Number(v))}>
        <SelectTrigger
          aria-label="Note subject"
          className="bg-muted/50 hover:bg-muted min-h-8 w-auto max-w-full min-w-0 gap-1.5 rounded-lg border-transparent px-2 py-1 text-xs transition-colors sm:max-w-64 sm:text-xs"
        >
          <BookOpen className="text-brand-strong size-3.5 shrink-0" />
          <span className="truncate">
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent align="start" position="popper" className="max-h-72 min-w-52">
          <SelectItem value="none">No subject</SelectItem>
          {value != null && !options[current] && (
            <SelectItem value={current} disabled>
              {loading ? 'Loading subject…' : 'Subject ' + current}
            </SelectItem>
          )}
          {Object.entries(options)
            .sort((a, b) => a[1].localeCompare(b[1]))
            .map(([id, name]) => (
              <SelectItem key={id} value={id}>
                {name}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
      {value != null && (
        <Popover>
          <PopoverTrigger className="text-brand-strong hover:bg-brand-dim data-[state=open]:bg-brand-dim inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors">
            <Layers className="size-3.5" />
            Space
          </PopoverTrigger>
          <PopoverContent align="start">
            <MaterialLink subjectId={value} cardId={cardId} />
          </PopoverContent>
        </Popover>
      )}
      {error && (
        <button className="text-xs underline" onClick={() => refresh()}>
          Retry subjects
        </button>
      )}
    </div>
  );
}
