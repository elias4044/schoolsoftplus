import { useCallback, useEffect, useState } from 'react';
import { Check, Sparkles, Trash2 } from 'lucide-react';

import { parseImport, type Card, type Deck, type Draft } from '@/lib/flashcards';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { area, Choice, ErrorText, Modal, request, useAction, useResource } from './controls';
import { COLOR_OPTIONS, COLORS, DECK_ICON_OPTIONS, getDeckIcon } from './design';

type Props = { close: () => void };
function tags(form: FormData) {
  return [
    ...new Set(
      String(form.get('tags'))
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
    ),
  ];
}
function Tags({ initial }: { initial?: string[] }) {
  return (
    <label>
      Tags
      <Input name="tags" defaultValue={initial?.join(', ')} placeholder="Separate with commas" />
    </label>
  );
}
export function DeckEditor({
  deck,
  close,
  save,
}: { deck?: Deck; save: (d: Deck) => void } & Props) {
  const { data, error, refresh } = useResource<{
    subjects: { activityId: string | number; subject: string }[];
  }>('/api/subjects?view=catalog');
  const subjects: Record<string, string> = { none: 'No subject' };
  if (deck?.subjectId != null) subjects[deck.subjectId] = deck.subjectName || 'Linked subject';
  for (const item of data?.subjects ?? [])
    if (Number.isSafeInteger(Number(item.activityId))) subjects[item.activityId] = item.subject;
  const [subject, setSubject] = useState(String(deck?.subjectId ?? 'none'));
  const [color, setColor] = useState(deck?.color ?? 'violet');
  const [icon, setIcon] = useState(deck?.emoji ?? 'book');
  const action = useAction();
  return (
    <Modal title={deck ? 'Edit deck' : 'New deck'} close={close} busy={action.busy}>
      <form
        className="grid gap-4 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          action.run(async () => {
            const result = await request<{ deck: Deck }>(
              deck ? '/api/flashcards/' + deck.id : '/api/flashcards',
              {
                title: form.get('title'),
                description: form.get('description'),
                color,
                emoji: icon,
                tags: tags(form),
                subjectId: subject === 'none' ? null : Number(subject),
                subjectName: subject === 'none' ? null : subjects[subject],
              },
              deck ? 'PATCH' : 'POST'
            );
            save(result.deck);
          });
        }}
      >
        <label>
          Title
          <Input
            name="title"
            placeholder="e.g. Cell biology"
            required
            maxLength={120}
            defaultValue={deck?.title}
          />
        </label>
        <label>
          Description
          <textarea
            name="description"
            rows={2}
            className={area}
            maxLength={500}
            defaultValue={deck?.description}
          />
        </label>
        <Choice label="Subject" options={subjects} value={subject} change={setSubject} />
        {error && (
          <button type="button" onClick={refresh}>
            Retry loading subjects
          </button>
        )}
        <Tags initial={deck?.tags} />
        <div className="flex flex-wrap">
          {COLOR_OPTIONS.map((c) => (
            <button
              type="button"
              key={c.id}
              aria-label={c.label}
              aria-pressed={color === c.id}
              onClick={() => setColor(c.id)}
              className="grid size-10 place-items-center"
            >
              <span
                className="grid size-7 place-items-center rounded-full text-white"
                style={{ background: COLORS[c.id].from }}
              >
                {color === c.id && <Check size={18} />}
              </span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-6 sm:grid-cols-8">
          {DECK_ICON_OPTIONS.map((name) => {
            const Icon = getDeckIcon(name);
            return (
              <button
                key={name}
                type="button"
                className="hover:bg-muted grid h-11 place-items-center rounded-xl"
                aria-label={name}
                aria-pressed={icon === name}
                style={
                  icon === name
                    ? { background: COLORS[color].badge, color: COLORS[color].from }
                    : undefined
                }
                onClick={() => setIcon(name)}
              >
                <Icon size={20} />
              </button>
            );
          })}
        </div>
        <ErrorText message={action.error} />
        <Button loading={action.busy}>{deck ? 'Save changes' : 'Create deck'}</Button>
      </form>
    </Modal>
  );
}

type CardProps = Props & { deck: Deck; save: (cards: Card[]) => void };
export function CardEditor({ deck, card, close, save }: CardProps & { card?: Card }) {
  const action = useAction();
  return (
    <Modal title={card ? 'Edit card' : 'New card'} close={close} busy={action.busy}>
      <form
        className="grid gap-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          action.run(async () => {
            const result = await request<{ card: Card }>(
              '/api/flashcards/' + deck.id + '/cards' + (card ? '/' + card.id : ''),
              {
                front: form.get('front'),
                back: form.get('back'),
                hint: form.get('hint'),
                tags: tags(form),
              },
              card ? 'PATCH' : 'POST'
            );
            save([result.card]);
          });
        }}
      >
        <label>
          Question
          <textarea
            name="front"
            rows={3}
            className={area}
            maxLength={2000}
            defaultValue={card?.front}
            required
          />
        </label>
        <label>
          Answer
          <textarea
            name="back"
            rows={4}
            className={area}
            maxLength={2000}
            defaultValue={card?.back}
            required
          />
        </label>
        <label>
          Hint
          <Input name="hint" maxLength={500} defaultValue={card?.hint} />
        </label>
        <Tags initial={card?.tags} />
        <ErrorText message={action.error} />
        <Button loading={action.busy}>{card ? 'Save changes' : 'Add card'}</Button>
      </form>
    </Modal>
  );
}

function NoteSource({
  id,
  change,
  initialize,
}: {
  id: string;
  change: (id: string, text: string) => void;
  initialize: (text: string) => void;
}) {
  const { data, error, refresh } = useResource<{
    notes: { id: string; title: string; content: string }[];
  }>('/api/notes');
  const selected = data?.notes.find((n) => n.id === id);
  useEffect(() => {
    if (selected) initialize(selected.title + '\n\n' + selected.content);
  }, [selected, initialize]);
  if (error)
    return (
      <Button variant="outline" onClick={refresh}>
        Retry loading notes
      </Button>
    );
  if (!data) return <p>Loading notes…</p>;
  const notes = data.notes;
  if (id !== 'none' && !selected)
    return <p role="alert">Saved note unavailable. Paste your text below.</p>;
  return (
    <Choice
      label="Source note"
      value={id}
      options={{
        none: notes.length ? 'Choose a note' : 'No saved notes',
        ...Object.fromEntries(notes.map((n) => [n.id, n.title || 'Untitled'])),
      }}
      change={(v) => {
        const note = notes.find((n) => n.id === v);
        change(v, note ? note.title + '\n\n' + note.content : '');
      }}
    />
  );
}

export function BatchEditor({
  deck,
  close,
  save,
  ai,
  noteId,
}: CardProps & { ai: boolean; noteId?: string }) {
  const [input, setSource] = useState<string>();
  const source = input ?? '';
  const initialize = useCallback((text: string) => setSource((current) => current ?? text), []);
  const [note, setNote] = useState(noteId || 'none');
  const selectNote = useCallback((id: string, text: string) => {
    setNote(id);
    setSource(text);
  }, []);
  const [count, setCount] = useState('10');
  const [language, setLanguage] = useState('auto');
  const [rows, setRows] = useState<Draft[]>([]);
  const action = useAction();
  return (
    <Modal
      title={rows.length ? 'Check your cards' : ai ? 'Generate with AI' : 'Import cards'}
      close={close}
      busy={action.busy}
      wide
    >
      {!rows.length ? (
        <fieldset disabled={action.busy} className="grid min-w-0 gap-3 text-sm">
          {ai ? (
            <>
              <NoteSource id={note} change={selectNote} initialize={initialize} />
              <div className="flex gap-2">
                <Choice
                  label="Card count"
                  value={count}
                  change={setCount}
                  options={{ 5: '5 cards', 10: '10 cards', 20: '20 cards', 30: '30 cards' }}
                />
                <Choice
                  label="Language"
                  value={language}
                  change={setLanguage}
                  options={{ auto: 'Match source', English: 'English', Swedish: 'Swedish' }}
                />
              </div>
            </>
          ) : (
            <>
              <p>
                Paste spreadsheet rows with a question, answer and optional hint separated by tabs,
                or open a JSON export. Up to 400 cards.
              </p>
              <input
                className="w-full min-w-0"
                type="file"
                accept=".json,.tsv,.txt"
                aria-label="Import file"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) action.run(async () => setSource(await file.text()));
                }}
              />
            </>
          )}
          <textarea
            aria-label="Source text"
            className={area}
            rows={8}
            placeholder={ai ? 'Paste study material or choose a saved note…' : 'Question    Answer'}
            value={source}
            onChange={(e) => setSource(e.target.value)}
          />
          {ai && (
            <p className="text-muted-foreground">
              Generate sends the text above to the AI service. Check it for personal details first.
            </p>
          )}
          <Button
            disabled={!source.trim()}
            loading={action.busy}
            onClick={() =>
              action.run(async () => {
                if (ai) {
                  const result = await request<{ cards: Draft[] }>('/api/ai/flashcards', {
                    text: source,
                    count: Number(count),
                    language: language === 'auto' ? undefined : language,
                  });
                  if (!result.cards.length)
                    throw Error('No cards generated. Try a different passage.');
                  setRows(result.cards);
                } else setRows(parseImport(source));
              })
            }
          >
            {ai ? (
              <>
                <Sparkles />
                Generate
              </>
            ) : (
              'Preview cards'
            )}
          </Button>
        </fieldset>
      ) : (
        <>
          <div className="grid gap-3">
            {rows.map((row, i) => (
              <div key={i} className="flex min-w-0 gap-2 rounded-xl border p-3">
                <div className="min-w-0 flex-1">
                  {(['front', 'back'] as const).map((field) => (
                    <textarea
                      key={field}
                      disabled={action.busy}
                      className={area}
                      aria-label={field + ' ' + (i + 1)}
                      value={row[field]}
                      maxLength={2000}
                      onChange={(e) =>
                        setRows(
                          rows.map((r, j) => (i === j ? { ...r, [field]: e.target.value } : r))
                        )
                      }
                    />
                  ))}
                  {row.hint && <p className="text-sm wrap-anywhere">{row.hint}</p>}
                </div>
                <Button
                  size="icon"
                  disabled={action.busy}
                  variant="ghost"
                  aria-label={'Remove card ' + (i + 1)}
                  onClick={() => setRows(rows.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
          </div>
          <div className="bg-popover sticky bottom-0 flex flex-wrap justify-end gap-2 py-2">
            <Button variant="ghost" disabled={action.busy} onClick={() => setRows([])}>
              Back
            </Button>
            <Button
              loading={action.busy}
              onClick={() =>
                action.run(async () =>
                  save(
                    (
                      await request<{ cards: Card[] }>('/api/flashcards/' + deck.id + '/cards', {
                        cards: rows,
                      })
                    ).cards
                  )
                )
              }
            >
              Add {rows.length} cards
            </Button>
          </div>
        </>
      )}
      <ErrorText message={action.error} />
    </Modal>
  );
}
