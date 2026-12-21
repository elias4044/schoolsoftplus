'use client';

import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';

import { progress, type Card, type Deck } from '@/lib/flashcards';
import type { WidgetProps } from '@/lib/spaces/model';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import type { Note } from '@/components/NoteEditor';
import {
  Choice,
  ErrorText,
  request,
  useAction,
  useResource,
} from '@/app/(dashboard)/flashcards/controls';
import { BatchEditor, CardEditor, DeckEditor } from '@/app/(dashboard)/flashcards/editors';
import { Study, type Session } from '@/app/(dashboard)/flashcards/study';

import { Meter } from './Controls';
import Coursework from './MaterialCoursework';

const Editor = dynamic(() => import('@/components/NoteEditor'));

export default function Material(props: WidgetProps) {
  const { card, board, shared } = props;
  const [loaded, load] = useState('');
  const preview = card.data?.preview;
  const key = [props.subjectId, card.kind, card.ref].join(':');
  if (!['note', 'deck', 'assignment', 'results'].includes(card.kind)) return null;
  if (shared || board.settings.privacy)
    return <p className="text-muted-foreground text-sm">Private material hidden</p>;
  if (
    card.ref &&
    preview != null &&
    !props.expanded &&
    loaded !== key &&
    (card.kind === 'deck' || card.kind === 'note')
  ) {
    const p = preview as {
      content?: string;
      cardCount?: number;
      progress?: { due: number; mastered: number };
    };
    return (
      <div className="space-y-2 text-sm">
        <p className="line-clamp-5 wrap-anywhere whitespace-pre-wrap">
          {typeof preview === 'string'
            ? preview
            : card.kind === 'note'
              ? String(p.content ?? '')
              : String(p.cardCount ?? 0) +
                ' cards · ' +
                (p.progress?.due ?? 0) +
                ' due · ' +
                (p.progress?.mastered ?? 0) +
                ' mastered'}
        </p>
        <Button onClick={() => load(key)}>Open {card.kind}</Button>
      </div>
    );
  }
  return (
    <div key={key} className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      {card.kind === 'assignment' || card.kind === 'results' ? (
        <Coursework {...props} />
      ) : !card.ref ? (
        <Picker {...props} />
      ) : card.kind === 'note' ? (
        <Writing {...props} />
      ) : (
        <Cards {...props} />
      )}
    </div>
  );
}

type Item = { id: string; title: string; subjectId: number | null };
function Picker({ card, subjectId, update, readOnly }: WidgetProps) {
  const note = card.kind === 'note';
  const url = note ? '/api/notes' : '/api/flashcards';
  const list = useResource<{ notes?: Item[]; decks?: Item[] }>(url + (note ? '?preview=1' : ''));
  const [title, setTitle] = useState(card.title);
  const action = useAction();
  const items = (list.data?.notes ?? list.data?.decks ?? []).filter(
    (i) => String(i.subjectId) === subjectId
  );
  function attach(item: Item) {
    update({ ref: item.id, title: item.title || 'Untitled' });
  }
  if (readOnly) return <p>No {card.kind} linked</p>;
  return (
    <>
      {note && card.text && <p className="line-clamp-4 whitespace-pre-wrap">{card.text}</p>}
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(async () => {
            const result = await request<{ note: Item; deck: Item }>(url, {
              title: title.trim() || 'Untitled',
              subjectId: Number(subjectId),
              ...(note ? { content: card.text ?? '' } : {}),
            });
            attach(note ? result.note : result.deck);
          });
        }}
      >
        <Input
          className="min-w-24 flex-1"
          aria-label="Title"
          maxLength={note ? 500 : 120}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button loading={action.busy}>Create {card.kind}</Button>
      </form>
      <ErrorText message={action.error} />
      {list.error ? (
        <Button onClick={list.refresh}>Retry loading library</Button>
      ) : (
        !!items.length &&
        !action.busy && (
          <Choice
            label="Embed existing material"
            value="choose"
            options={{
              choose: 'Embed existing ' + card.kind,
              ...Object.fromEntries(
                items.map((i) => [
                  i.id,
                  (i.title || 'Untitled') +
                    (String(i.subjectId) === subjectId ? ' · This subject' : ''),
                ])
              ),
            }}
            change={(id) => {
              const item = items.find((i) => i.id === id);
              if (item) attach(item);
            }}
          />
        )
      )}
    </>
  );
}

function Writing({ board, card, update, readOnly, expanded, log }: WidgetProps) {
  const resource = useResource<{ note: Note }>('/api/notes/' + encodeURIComponent(card.ref!));
  const [editing, edit] = useState(false);
  const { refresh } = resource;
  useEffect(() => {
    if (editing) return;
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [editing, refresh]);
  const note = resource.data?.note;
  return (
    <>
      {resource.error && <Button onClick={refresh}>Retry loading note</Button>}
      {note ? (
        <>
          <p className={expanded ? 'whitespace-pre-wrap' : 'line-clamp-5 whitespace-pre-wrap'}>
            {note.content || 'Empty note'}
          </p>
          <div className="flex flex-wrap gap-2">
            {!readOnly && <Button onClick={() => edit(true)}>Write</Button>}
            <Button variant="secondary" asChild>
              <Link href={'/notes?id=' + encodeURIComponent(note.id)}>Open in Notes</Link>
            </Button>
          </div>
          {editing && !readOnly && (
            <Dialog open onOpenChange={edit}>
              <DialogContent
                aria-describedby={undefined}
                className="h-[90dvh] max-w-5xl grid-rows-[auto_minmax(0,1fr)]"
              >
                <DialogTitle>Write in Spaces</DialogTitle>
                <Editor
                  embedded
                  rememberPosition={board.settings.tracking !== false}
                  note={note}
                  onUpdate={(next) => {
                    resource.setData({ note: next });
                    log('Edited ' + next.title);
                    if (next.title !== card.title) update({ title: next.title });
                  }}
                  onDelete={() => {
                    edit(false);
                    update({ ref: '', title: 'Note' });
                  }}
                />
              </DialogContent>
            </Dialog>
          )}
        </>
      ) : (
        resource.loading && 'Loading note…'
      )}
    </>
  );
}

function Cards({ card, readOnly, update, log }: WidgetProps) {
  const resource = useResource<{ deck: Deck; cards: Card[] }>(
    '/api/flashcards/' + encodeURIComponent(card.ref!)
  );
  const [panel, show] = useState<'add' | 'edit' | 'import' | Session | null>(null);
  const [now, tick] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  if (!resource.data)
    return resource.error ? (
      <Button onClick={resource.refresh}>Retry loading deck</Button>
    ) : (
      <p>Loading deck…</p>
    );
  const { cards, deck } = resource.data;
  const stats = progress(cards, now);
  const difficult = cards.filter(
    (c) => c.starred || (c.lastReview !== null && (c.repetitions === 0 || c.easeFactor < 2.5))
  );
  function close() {
    show(null);
    tick(Date.now());
  }
  const editor = {
    deck,
    close,
    save: (added: Card[]) => {
      resource.setData({ deck, cards: [...cards, ...added] });
      close();
    },
  };
  if (panel && typeof panel === 'object' && !readOnly)
    return (
      <Study
        inline
        session={panel}
        close={close}
        update={(items) => {
          log('Practiced ' + deck.title);
          resource.setData({
            deck,
            cards: cards.map((c) => items.find((i) => i.id === c.id) ?? c),
          });
        }}
      />
    );
  return (
    <>
      <p>
        {stats.mastered}/{cards.length} mastered · {stats.due} due
      </p>
      <Meter
        className="accent-brand w-full"
        aria-label="Mastery"
        value={stats.mastered}
        max={cards.length || 1}
      />
      <div className="flex flex-wrap gap-2">
        {!readOnly && (
          <>
            {!!stats.due && (
              <Button
                onClick={() =>
                  show({ mode: 'Review', cards: cards.filter((c) => c.nextReview <= now) })
                }
              >
                Review due
              </Button>
            )}
            {!!cards.length && (
              <Button variant="secondary" onClick={() => show({ mode: 'Practice', cards })}>
                Practice all
              </Button>
            )}
            {!!difficult.length && (
              <Button
                variant="secondary"
                onClick={() => show({ mode: 'Practice', cards: difficult })}
              >
                Difficult ({difficult.length})
              </Button>
            )}
            <Button variant="secondary" onClick={() => show('add')}>
              Add card
            </Button>
            <Button variant="ghost" onClick={() => show('import')}>
              Import
            </Button>
            <Button variant="ghost" onClick={() => show('edit')}>
              Edit deck
            </Button>
            {panel === 'add' && <CardEditor {...editor} />}
            {panel === 'import' && <BatchEditor {...editor} ai={false} />}
            {panel === 'edit' && (
              <DeckEditor
                deck={deck}
                close={close}
                save={(next) => {
                  resource.setData({ deck: next, cards });
                  update({ title: next.title });
                  close();
                }}
              />
            )}
          </>
        )}
        <Button variant="outline" asChild>
          <Link href={'/flashcards?deck=' + encodeURIComponent(deck.id)}>Full deck</Link>
        </Button>
      </div>
    </>
  );
}
