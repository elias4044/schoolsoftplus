import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BookOpen,
  Download,
  Ellipsis,
  Loader2,
  PenLine,
  Play,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { useRegisterCommandActions } from '@/lib/command-actions';
import { progress, type Card, type Deck } from '@/lib/flashcards';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import ShareConversationPicker from '@/components/ShareConversationPicker';
import MaterialLink from '@/components/spaces/MaterialLink';

import { Choice, ErrorText, Modal, request, useAction, useResource } from './controls';
import { Stack } from './design';
import { BatchEditor, CardEditor, DeckEditor } from './editors';
import { Study, type Session } from './study';

function exportCards(deck: Deck, cards: Card[]) {
  const { title, description, color, emoji, tags } = deck;
  const data = {
    deck: { title, description, color, emoji, tags },
    cards: cards.map(({ front, back, hint, tags }) => ({ front, back, hint, tags })),
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  );
  a.download = title.replace(/[^\p{L}\p{N}]+/gu, '_') + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
type Panel =
  | 'edit'
  | 'delete'
  | 'share'
  | 'ai'
  | 'import'
  | 'add'
  | 'practice'
  | { edit: Card }
  | { remove: Card }
  | Session
  | null;
export function DeckView({ id, note, review }: { id: string; note: string; review: boolean }) {
  const url = '/api/flashcards/' + encodeURIComponent(id);
  const resource = useResource<{ deck: Deck; cards: Card[] }>(url);
  const back = (
    <Button asChild variant="ghost">
      <Link href="/flashcards">
        <ArrowLeft />
        All decks
      </Link>
    </Button>
  );
  return (
    <>
      <div className="flex items-center justify-between">
        {back}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Refresh cards"
          disabled={resource.loading}
          onClick={resource.refresh}
        >
          <RefreshCw className={resource.loading ? 'animate-spin' : ''} />
        </Button>
      </div>
      <ErrorText message={resource.error} />
      {resource.error && <Button onClick={resource.refresh}>Retry</Button>}
      {resource.loading && !resource.data && <Loader2 className="mx-auto animate-spin" />}
      {resource.data && (
        <Content
          {...resource.data}
          note={note}
          review={review}
          loading={resource.loading}
          save={(deck, cards) =>
            resource.setData({ deck: { ...deck, cardCount: cards.length }, cards })
          }
        />
      )}
    </>
  );
}
function Content({
  deck,
  cards,
  note,
  review,
  loading,
  save,
}: {
  deck: Deck;
  cards: Card[];
  note: string;
  review: boolean;
  loading: boolean;
  save: (deck: Deck, cards: Card[]) => void;
}) {
  const router = useRouter();
  const [now, tick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const stats = progress(cards, now);
  const due = cards.filter((c) => c.nextReview <= now);
  const [panel, open] = useState<Panel>(() =>
    note
      ? 'ai'
      : !review || !cards.length
        ? null
        : due.length
          ? { mode: 'Review', cards: due }
          : { mode: 'Practice', cards }
  );
  const [search, filter] = useState('');
  const [status, setStatus] = useState('all');
  const [mode, setMode] = useState('normal');
  const action = useAction();
  const url = '/api/flashcards/' + deck.id;
  const visible = cards.filter(
    (c) =>
      (status === 'all' ||
        (status === 'due'
          ? c.nextReview <= now
          : status === 'starred'
            ? c.starred
            : status === 'new'
              ? c.lastReview === null
              : c.repetitions >= 3 && c.interval >= 7)) &&
      [c.front, c.back, c.hint, ...c.tags]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  );
  const current = {
    group: 'Current deck',
    description: deck.title,
    disabled: loading || action.busy,
  };
  useRegisterCommandActions(
    'flashcards',
    panel
      ? []
      : [
          {
            ...current,
            id: 'add-card',
            label: 'Add a new flashcard',
            icon: Plus,
            run: () => open('add'),
          },
          {
            ...current,
            id: 'generate-cards',
            label: 'Generate flashcards with AI',
            icon: Sparkles,
            run: () => open('ai'),
          },
          {
            ...current,
            id: 'edit-deck',
            label: 'Edit deck',
            icon: PenLine,
            run: () => open('edit'),
          },
          {
            ...current,
            id: 'share-deck',
            label: 'Share deck in Messages',
            icon: Share2,
            run: () => open('share'),
          },
          {
            ...current,
            id: 'import-cards',
            label: 'Import cards',
            keywords: 'spreadsheet csv json',
            icon: Upload,
            run: () => open('import'),
          },
          ...(visible.length
            ? [
                {
                  ...current,
                  id: 'export-cards',
                  label: 'Export ' + visible.length + ' visible cards as JSON',
                  icon: Download,
                  run: () => exportCards(deck, visible),
                },
                {
                  ...current,
                  id: 'practice-cards',
                  label: 'Practice visible cards',
                  icon: BookOpen,
                  run: () => open('practice'),
                },
              ]
            : []),
          ...(due.length
            ? [
                {
                  ...current,
                  id: 'study-current',
                  label: 'Review ' + due.length + ' due cards',
                  keywords: 'study current deck',
                  icon: Play,
                  run: () => open({ mode: 'Review', cards: due }),
                },
              ]
            : []),
        ]
  );
  function close() {
    open(null);
    if (note || review) router.replace('/flashcards?deck=' + deck.id, { scroll: false });
  }
  function merge(items: Card[]) {
    const replacements = new Map(items.map((c) => [c.id, c]));
    const updated = cards.map((c) => {
      const replacement = replacements.get(c.id);
      replacements.delete(c.id);
      return replacement ?? c;
    });
    save(deck, [...updated, ...replacements.values()]);
    tick((current) => items.reduce((latest, item) => Math.max(latest, item.updatedAt), current));
  }
  function add(items: Card[]) {
    merge(items);
    close();
    filter('');
    setStatus('all');
  }
  const target = typeof panel === 'object' && panel && 'remove' in panel ? panel.remove : null;
  return (
    <>
      <section className="bg-card grid gap-5 rounded-3xl border p-5 @lg:p-7">
        <div className="flex items-start gap-4">
          <div className="hidden @sm:block">
            <Stack deck={deck} />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            {deck.subjectId != null && (
              <Link
                className="text-brand-strong inline-flex items-center gap-2 text-sm wrap-anywhere hover:underline"
                href={'/subjects/' + deck.subjectId}
              >
                <BookOpen size={16} />
                {deck.subjectName || 'Open subject'}
              </Link>
            )}
            <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere @lg:text-3xl">
              {deck.title}
            </h1>
            <MaterialLink subjectId={deck.subjectId} cardId={'deck:' + deck.id} />
            {deck.description && (
              <p className="text-muted-foreground text-sm wrap-anywhere whitespace-pre-wrap">
                {deck.description}
              </p>
            )}
            {!!deck.tags.length && (
              <p className="text-brand-strong text-sm wrap-anywhere">
                {deck.tags.map((t) => '#' + t).join(' ')}
              </p>
            )}
          </div>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                disabled={loading || action.busy}
                variant="secondary"
                size="icon-lg"
                aria-label="Deck actions"
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => open('edit')}>
                <PenLine />
                Edit deck
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => open('share')}>
                <Share2 />
                Share in Messages
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => open('import')}>
                <Upload />
                Import cards
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!visible.length}
                onSelect={() => exportCards(deck, visible)}
              >
                <Download />
                Export {visible.length} visible cards
              </DropdownMenuItem>
              <DropdownMenuItem className="text-destructive" onSelect={() => open('delete')}>
                <Trash2 />
                Delete deck
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="space-y-3">
          <div className="text-muted-foreground flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <strong className="text-foreground">{cards.length} total</strong>
            <span>{stats.due} due</span>
            <span>{stats.mastered} mastered</span>
            <span>{stats.starred} starred</span>
          </div>
          <div className="bg-muted h-2 overflow-hidden rounded-full">
            <div
              className="bg-brand h-full rounded-full motion-safe:transition-all"
              style={{ width: (100 * stats.mastered) / (cards.length || 1) + '%' }}
            />
          </div>
        </div>
        {!due.length && stats.next !== null && (
          <p className="text-muted-foreground text-sm">
            Next review · {new Date(stats.next).toLocaleString()}
          </p>
        )}
        <fieldset disabled={loading || action.busy} className="flex min-w-0 flex-wrap gap-2">
          {!!due.length && (
            <Button size="lg" onClick={() => open({ mode: 'Review', cards: due })}>
              <Play />
              Review {due.length} due
            </Button>
          )}
          {!!cards.length && (
            <Button
              size="lg"
              variant={due.length ? 'secondary' : 'default'}
              disabled={!visible.length}
              onClick={() => open('practice')}
            >
              Practice {visible.length}
            </Button>
          )}
          <Button
            size="lg"
            variant={cards.length ? 'secondary' : 'default'}
            onClick={() => open('add')}
          >
            <Plus />
            Add card
          </Button>
          <Button size="lg" variant="soft" onClick={() => open('ai')}>
            <Sparkles />
            Generate
          </Button>
          {!cards.length && (
            <Button size="lg" variant="outline" onClick={() => open('import')}>
              <Upload />
              Import
            </Button>
          )}
        </fieldset>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-lg font-semibold" aria-live="polite">
          Cards · {visible.length}
        </h2>
        <Input
          type="search"
          aria-label="Search cards"
          placeholder="Search cards, hints, tags"
          className="h-11 @lg:w-60"
          value={search}
          onChange={(e) => filter(e.target.value)}
        />
        <div className="w-full @sm:w-40">
          <Choice
            label="Filter cards"
            value={status}
            change={setStatus}
            options={{
              all: 'All cards',
              due: 'Due',
              starred: 'Starred',
              new: 'New',
              mastered: 'Mastered',
            }}
          />
        </div>
      </div>
      <ErrorText message={action.error} />
      {!visible.length ? (
        <p className="text-muted-foreground rounded-2xl border border-dashed p-8 text-center">
          {cards.length
            ? 'No cards match these filters.'
            : 'Add a question and answer to start your first review.'}
        </p>
      ) : (
        <div className="grid gap-3">
          {visible.map((c) => (
            <article
              key={c.id}
              className="bg-card grid min-w-0 gap-4 rounded-2xl border p-4 @2xl:grid-cols-[1fr_1.2fr_auto] @2xl:items-center @2xl:p-5"
            >
              <div className="min-w-0">
                <p className="text-brand-strong mb-2 text-xs font-medium">
                  {c.lastReview === null
                    ? 'New'
                    : c.nextReview <= now
                      ? 'Due now'
                      : 'Due ' + new Date(c.nextReview).toLocaleDateString()}
                </p>
                <p className="font-medium wrap-anywhere whitespace-pre-wrap">{c.front}</p>
                <p className="text-muted-foreground text-xs wrap-anywhere">
                  {c.tags.map((t) => '#' + t).join(' ')}
                </p>
              </div>
              <div className="min-w-0 text-sm @2xl:border-l @2xl:pl-5">
                <p className="wrap-anywhere whitespace-pre-wrap">{c.back}</p>
                {c.hint && (
                  <p className="text-muted-foreground mt-2 wrap-anywhere">Hint · {c.hint}</p>
                )}
              </div>
              <fieldset disabled={loading || action.busy} className="flex justify-end">
                <Button
                  size="icon-lg"
                  variant="ghost"
                  aria-label={'Star ' + c.front}
                  aria-pressed={c.starred}
                  onClick={() =>
                    action.run(async () =>
                      merge([
                        (
                          await request<{ card: Card }>(
                            url + '/cards/' + c.id,
                            { starred: !c.starred },
                            'PATCH'
                          )
                        ).card,
                      ])
                    )
                  }
                >
                  <Star className={c.starred ? 'fill-amber-400 text-amber-500' : ''} />
                </Button>
                <Button
                  size="icon-lg"
                  variant="ghost"
                  aria-label={'Edit ' + c.front}
                  onClick={() => open({ edit: c })}
                >
                  <PenLine />
                </Button>
                <Button
                  size="icon-lg"
                  variant="ghost"
                  aria-label={'Delete ' + c.front}
                  onClick={() => open({ remove: c })}
                >
                  <Trash2 />
                </Button>
              </fieldset>
            </article>
          ))}
        </div>
      )}
      {panel === 'edit' && (
        <DeckEditor
          deck={deck}
          close={close}
          save={(d) => {
            save(d, cards);
            close();
          }}
        />
      )}
      {(panel === 'add' || (panel && typeof panel === 'object' && 'edit' in panel)) && (
        <CardEditor
          deck={deck}
          card={panel === 'add' ? undefined : panel.edit}
          close={close}
          save={add}
        />
      )}
      {(panel === 'ai' || panel === 'import') && (
        <BatchEditor deck={deck} ai={panel === 'ai'} noteId={note} close={close} save={add} />
      )}
      {panel === 'share' && (
        <ShareConversationPicker
          card={{
            type: 'flashdeck',
            deckId: deck.id,
            deckTitle: deck.title,
            deckCardCount: cards.length,
            deckColor: deck.color,
            deckDescription: deck.description,
          }}
          onClose={close}
        />
      )}
      {(panel === 'delete' || target) && (
        <Modal title={target ? 'Delete card?' : 'Delete deck?'} close={close} busy={action.busy}>
          <p className="wrap-anywhere">
            Permanently remove{' '}
            {target ? target.front : deck.title + ' and all ' + cards.length + ' cards'}?
          </p>
          <ErrorText message={action.error} />
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button
            loading={action.busy}
            variant="destructive"
            onClick={() =>
              action.run(async () => {
                await apiFetch(url + (target ? '/cards/' + target.id : ''), { method: 'DELETE' });
                if (target) {
                  save(
                    deck,
                    cards.filter((c) => c.id !== target.id)
                  );
                  close();
                } else router.replace('/flashcards');
              })
            }
          >
            Delete
          </Button>
        </Modal>
      )}
      {panel === 'practice' && (
        <Modal title="Practice visible cards" close={close}>
          <p className="text-muted-foreground text-sm">
            Shuffle {visible.length} cards without changing review dates. Use search and filters to
            narrow the set.
          </p>
          <Choice
            label="Practice format"
            value={mode}
            change={setMode}
            options={{
              normal: 'Question first',
              reverse: 'Answer first',
              write: 'Type the answer',
            }}
          />
          <Button
            onClick={() =>
              open({
                cards: visible,
                mode: mode === 'write' ? 'Write' : 'Practice',
                reverse: mode === 'reverse',
              })
            }
          >
            Start practice
          </Button>
        </Modal>
      )}
      {panel && typeof panel === 'object' && 'mode' in panel && (
        <Study session={panel} update={merge} close={close} />
      )}
    </>
  );
}
