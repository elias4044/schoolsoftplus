'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Layers, Loader2, Plus, RefreshCw, Search } from 'lucide-react';

import type { Deck, Progress } from '@/lib/flashcards';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageCommand } from '@/components/page-command';

import { Choice, ErrorText, useResource } from './controls';
import { DeckView } from './deck';
import { Stack } from './design';
import { DeckEditor } from './editors';

function Library({ note }: { note: string }) {
  const router = useRouter();
  const { data, error, refresh, loading } = useResource<{
    decks: (Deck & { progress: Progress })[];
  }>('/api/flashcards?overview=1');
  const [search, filter] = useState('');
  const [sort, setSort] = useState('recent');
  const [creating, create] = useState(false);
  const decks = data?.decks ?? [];
  const due = decks.reduce((n, d) => n + d.progress.due, 0);
  const next = decks
    .filter((d) => d.progress.due)
    .sort((a, b) => (a.progress.next ?? 0) - (b.progress.next ?? 0))[0];
  const filtered = decks.filter((d) =>
    [d.title, d.description, d.subjectName, ...d.tags]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  );
  if (sort === 'title') filtered.sort((a, b) => a.title.localeCompare(b.title));
  if (sort === 'due') filtered.sort((a, b) => b.progress.due - a.progress.due);
  function href(id: string) {
    return (
      '/flashcards?deck=' +
      encodeURIComponent(id) +
      (note ? '&note=' + encodeURIComponent(note) : '')
    );
  }
  return (
    <>
      <PageCommand actions={{ new: () => create(true) }} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">Flashcards</h1>
        <div className="flex gap-2">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh decks"
            disabled={loading}
            onClick={refresh}
          >
            <RefreshCw className={loading ? 'animate-spin' : ''} />
          </Button>
          <Button onClick={() => create(true)}>
            <Plus />
            New deck
          </Button>
        </div>
      </header>
      <ErrorText message={error} />
      {error && (
        <Button variant="secondary" onClick={refresh}>
          Retry
        </Button>
      )}
      {loading && !data && <Loader2 aria-label="Loading decks" className="mx-auto animate-spin" />}
      {data && (
        <>
          <section className="bg-brand-dim border-brand/20 relative isolate flex min-h-48 items-center overflow-hidden rounded-3xl border p-6 @lg:p-8">
            <div className="min-w-0 space-y-3 @lg:max-w-[60%]">
              <p className="text-brand-strong flex items-center gap-2 text-sm font-medium">
                <Layers size={17} />
                {note ? 'From Notes' : 'Review queue'}
              </p>
              <h2 className="text-2xl font-semibold tracking-tight @lg:text-3xl">
                {note
                  ? 'Choose a deck for your note'
                  : !decks.length
                    ? 'Build your first deck'
                    : due
                      ? due + ' ' + (due === 1 ? 'card' : 'cards') + ' due'
                      : 'All caught up'}
              </h2>
              {note ? (
                <p className="text-sm">
                  Select a deck below or create one to preview AI cards from your saved note.
                </p>
              ) : next ? (
                <Button asChild>
                  <Link href={href(next.id) + '&review=1'} className="max-w-full">
                    <span className="truncate">Review {next.title}</span>
                    <ArrowRight />
                  </Link>
                </Button>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {decks.length
                    ? 'Open a deck for extra practice or add new cards.'
                    : 'Write your own cards, import a spreadsheet or start with your notes.'}
                </p>
              )}
            </div>
            <div
              aria-hidden
              className="absolute right-[14%] -z-10 hidden scale-[1.8] -rotate-6 @lg:block @2xl:scale-[2.3]"
            >
              <Stack deck={next ?? decks[0]} />
            </div>
          </section>
          {!!decks.length && (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="mr-auto text-lg font-semibold">
                  Your decks{' '}
                  <span className="text-muted-foreground ml-1 text-sm">{decks.length}</span>
                </h2>
                <div className="relative min-w-0 basis-full @lg:basis-60">
                  <Search className="text-muted-foreground absolute top-3 left-3 size-4" />
                  <Input
                    className="h-11 pl-9"
                    type="search"
                    aria-label="Search decks"
                    placeholder="Deck, subject or tag"
                    value={search}
                    onChange={(e) => filter(e.target.value)}
                  />
                </div>
                <div className="w-full @sm:w-40">
                  <Choice
                    label="Sort decks"
                    value={sort}
                    change={setSort}
                    options={{ recent: 'Recently edited', due: 'Most due', title: 'Title A–Z' }}
                  />
                </div>
              </div>
              {!filtered.length && <p role="status">No decks match this search.</p>}
              <div className="grid gap-4 @lg:grid-cols-2 @4xl:grid-cols-3 @7xl:grid-cols-4">
                {filtered.map((deck) => (
                  <Link
                    key={deck.id}
                    href={href(deck.id)}
                    className="group bg-card hover:border-brand/50 focus-visible:ring-ring flex min-w-0 flex-col gap-3 rounded-2xl border p-5 outline-none focus-visible:ring-2 motion-safe:transition motion-safe:hover:-translate-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <Stack deck={deck} />
                      <span
                        className={
                          'rounded-full px-3 py-1 text-xs font-medium ' +
                          (deck.progress.due
                            ? 'bg-brand-dim text-brand-strong'
                            : 'text-muted-foreground')
                        }
                      >
                        {deck.progress.due
                          ? deck.progress.due + ' due'
                          : deck.cardCount
                            ? 'Up to date'
                            : 'Empty'}
                      </span>
                    </div>
                    <div className="mb-auto">
                      <h3
                        title={deck.title}
                        className="line-clamp-2 text-lg font-semibold wrap-anywhere"
                      >
                        {deck.title}
                      </h3>
                      <p className="text-muted-foreground truncate text-sm">
                        {[deck.subjectName, ...deck.tags.map((t) => '#' + t)]
                          .filter(Boolean)
                          .join(' · ') || deck.description}
                      </p>
                    </div>
                    <div className="text-muted-foreground flex justify-between text-xs">
                      <span>
                        {deck.cardCount} {deck.cardCount === 1 ? 'card' : 'cards'}
                      </span>
                      <span>{deck.progress.mastered} mastered</span>
                    </div>
                    <div className="bg-muted h-1 rounded-full">
                      <div
                        className="bg-brand h-full rounded-full"
                        style={{
                          width: (100 * deck.progress.mastered) / (deck.cardCount || 1) + '%',
                        }}
                      />
                    </div>
                  </Link>
                ))}
              </div>
            </>
          )}
        </>
      )}
      {creating && (
        <DeckEditor
          close={() => create(false)}
          save={(d) => {
            create(false);
            router.push(href(d.id));
          }}
        />
      )}
    </>
  );
}
function Workspace({ deck, note, review }: { deck: string; note: string; review: boolean }) {
  return (
    <div className="@container mx-auto max-w-[1440px] space-y-6 p-4 pb-14 sm:p-7 lg:p-9">
      {deck ? (
        <DeckView key={deck + note + review} id={deck} note={note} review={review} />
      ) : (
        <Library note={note} />
      )}
    </div>
  );
}
function Route() {
  const params = useSearchParams();
  return (
    <Workspace
      deck={params.get('deck') ?? ''}
      note={params.get('note') ?? ''}
      review={params.get('review') === '1'}
    />
  );
}
export default function FlashcardsPage() {
  return (
    <Suspense>
      <Route />
    </Suspense>
  );
}
