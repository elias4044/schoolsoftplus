'use client';

import { useEffect, useState } from 'react';
import { BookOpen, Layers, StickyNote } from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { CommandEmpty, CommandGroup, CommandItem } from '@/components/ui/command';

type Entry = { id: string; title: string; updatedAt: number };
type Deck = Entry & { cardCount: number; subjectName?: string; tags: string[] };
type Note = Entry & { status: string };
export type StudyView = 'notes' | 'decks' | 'study';

async function loadEntries(notes: boolean, signal: AbortSignal) {
  if (notes) return (await apiFetch<{ notes: Note[] }>('/api/notes?summary=1', { signal })).notes;
  return (await apiFetch<{ decks: Deck[] }>('/api/flashcards', { signal })).decks;
}

export function StudyCommands({
  view,
  browse,
  navigate,
}: {
  view: StudyView;
  browse: boolean;
  navigate: (href: string) => void;
}) {
  const notes = view === 'notes';
  const review = view === 'study';
  const [entries, setEntries] = useState<(Note | Deck)[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        loadEntries(notes, controller.signal)
          .then((data) => {
            if (!controller.signal.aborted) setEntries(data);
          })
          .catch(() => {
            if (!controller.signal.aborted) setFailed(true);
          });
      },
      browse ? 0 : 180
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [notes, attempt, browse]);

  const label = notes ? 'Notes' : review ? 'Study a deck' : 'Flashcard decks';
  if (failed)
    return (
      <button
        className="min-h-11 px-4 text-sm"
        onClick={() => {
          setFailed(false);
          retry((n) => n + 1);
        }}
      >
        Retry loading {notes ? 'notes' : 'decks'}
      </button>
    );
  if (!entries)
    return browse ? (
      <p className="p-4 text-sm" role="status">
        Loading {notes ? 'notes' : 'decks'}…
      </p>
    ) : null;
  const items = entries.filter((entry) => !review || ('cardCount' in entry && entry.cardCount > 0));
  const Icon = notes ? StickyNote : review ? BookOpen : Layers;
  return (
    <>
      {browse && (
        <CommandEmpty>
          {items.length
            ? 'No matches found.'
            : review
              ? 'No decks with cards to study.'
              : 'No ' + label.toLowerCase() + ' yet.'}
        </CommandEmpty>
      )}
      <CommandGroup heading={label}>
        {items.map((item) => {
          const title = item.title.trim() || 'Untitled';
          const id = encodeURIComponent(item.id);
          const detail =
            'status' in item
              ? item.status
              : [item.subjectName, item.cardCount + (item.cardCount === 1 ? ' card' : ' cards')]
                  .filter(Boolean)
                  .join(' · ');
          const date = new Date(item.updatedAt).toLocaleDateString();
          return (
            <CommandItem
              key={item.id}
              value={[title, view, item.id].join(' ')}
              keywords={[
                title.normalize('NFD').replace(/\p{M}/gu, ''),
                detail,
                ...('tags' in item ? (item.tags ?? []) : []),
              ]}
              onSelect={() =>
                navigate(
                  notes
                    ? '/notes?note=' + id
                    : '/flashcards?deck=' + id + (review ? '&review=1' : '')
                )
              }
            >
              <Icon className="text-muted-foreground size-4 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium" title={title}>
                  {title}
                </span>
                <span className="text-muted-foreground block truncate text-xs">
                  {detail} · {date}
                </span>
              </span>
            </CommandItem>
          );
        })}
      </CommandGroup>
    </>
  );
}
