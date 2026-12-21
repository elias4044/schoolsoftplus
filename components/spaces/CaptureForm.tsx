import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Bell,
  Check,
  ImagePlus,
  Layers,
  Link2,
  ListChecks,
  NotebookPen,
  Plus,
  StickyNote,
  TextQuote,
  X,
} from 'lucide-react';

import { subjectOptions } from '@/lib/spaces/lessons';
import { uid, type Card, type Kind } from '@/lib/spaces/model';
import { local, readLocal, useSpace } from '@/lib/spaces/sync';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Choice,
  ErrorText,
  Modal,
  request,
  useAction,
  useResource,
} from '@/app/(dashboard)/flashcards/controls';

import type { CaptureDetail } from './Capture';
import { DateField, Selection, UploadButton } from './Controls';
import { useLessons } from './Lessons';
import { webLink } from './toolMath';

const kinds = [
  { value: 'sticky', label: 'Sticky note', icon: StickyNote, placeholder: 'Jot down a thought…' },
  {
    value: 'note',
    label: 'Notebook',
    icon: NotebookPen,
    placeholder: 'First line becomes the title…',
  },
  { value: 'tasks', label: 'Task', icon: ListChecks, placeholder: 'What needs doing?' },
  {
    value: 'reminder',
    label: 'Reminder',
    icon: Bell,
    placeholder: 'Remember for the next lesson…',
  },
  { value: 'deck', label: 'Flashcard', icon: Layers, placeholder: 'Question' },
  { value: 'resource', label: 'Link', icon: Link2, placeholder: 'https://…' },
  { value: 'file', label: 'Image', icon: ImagePlus, placeholder: 'Optional caption' },
  { value: 'summary', label: 'Summary', icon: TextQuote, placeholder: 'What did you learn today?' },
];
export default function CaptureForm({
  detail,
  close,
}: {
  detail: CaptureDetail;
  close: () => void;
}) {
  const lessons = useLessons();
  const [manual, pick] = useState(detail.subject ?? '');
  const recentSubject = readLocal('recentSubject', '');
  const id =
    manual ||
    (lessons.catalog.loading || lessons.schedule.loading
      ? ''
      : lessons.match(lessons.next) ||
        (lessons.subjects.some((s) => String(s.id) === recentSubject) ? recentSubject : '') ||
        String(lessons.subjects[0]?.id ?? ''));
  const [text, set] = useState(detail.text ?? '');
  const [kind, choose] = useState(
    kinds.some((k) => k.value === detail.kind) ? detail.kind! : 'sticky'
  );
  const [topic, select] = useState(detail.topic);
  const [back, answer] = useState('');
  const [file, image] = useState<File>();
  const [deck, setDeck] = useState('');
  const [recent, remember] = useState('');
  const [date, due] = useState('');
  const { store, board, ready, status } = useSpace(id);
  const topics = board?.topics.filter((t) => !t.archived) ?? [];
  const topicId = topic ?? readLocal('topic:' + id, '');
  const dest = topics.find((t) => t.id === topicId)?.id;
  const current = kinds.find((k) => k.value === kind) ?? kinds[0];
  const decks = useResource<{ decks: { id: string; title: string; subjectId: number }[] }>(
    '/api/flashcards?overview=1',
    kind === 'deck'
  );
  const options = decks.data?.decks.filter((d) => String(d.subjectId) === id) ?? [];
  const action = useAction();
  const input = useRef<HTMLTextAreaElement>(null);
  const selectedDeck = options.find((d) => d.id === deck) ?? options[0];
  const valid =
    kind === 'file'
      ? !!file
      : !!text.trim() && (kind !== 'deck' || (!!back.trim() && !!selectedDeck));
  function attach(f?: File) {
    if (!f) return;
    pick(id);
    choose('file');
    image(f);
  }
  const pending = useRef<{ key: string; card: Card } | null>(null);
  async function save() {
    if (!valid) throw Error('Complete the capture first.');
    if (!ready || !id || store.state.remote) throw Error('Choose an available Space.');
    const key = JSON.stringify([
      id,
      kind,
      text,
      back,
      selectedDeck?.id,
      date,
      file?.name,
      file?.lastModified,
    ]);
    let card: Card = {
      id: uid(),
      title: text.trim().split('\n')[0].slice(0, 54) || 'Capture',
      kind: kind as Kind,
      text,
      topic: dest,
    };
    if (pending.current?.key === key) card = { ...pending.current.card, topic: dest };
    if (kind === 'note') {
      pending.current = { key, card };
      finish(await store.createNote(card.title, text, dest, undefined, card.id));
      return;
    }
    if (pending.current?.key !== key) {
      if (kind === 'file') {
        if (!file || !['image/png', 'image/webp', 'image/jpeg'].includes(file.type))
          throw Error('Choose a PNG, JPEG or WebP image.');
        card = { ...card, ...(await (await import('./FileCard')).upload(file)) };
      } else if (kind === 'deck') {
        const d = selectedDeck;
        if (!d) throw Error('Create a deck in this subject first.');
        await request('/api/flashcards/' + d.id + '/cards', { front: text, back });
        card = { ...card, ref: d.id, title: d.title, id: 'deck:' + d.id, text: undefined };
      } else if (kind === 'tasks' || kind === 'reminder') {
        card.kind = 'tasks';
        card.data = {
          reminder: kind === 'reminder',
          entries: [{ id: uid(), text, due: kind === 'reminder' ? '' : date }],
        };
      } else if (kind === 'resource') {
        if (!webLink(text.trim())) throw Error('Use an HTTP or HTTPS address.');
        card.text = text.trim();
      }
    }
    pending.current = { key, card };
    const existing = store.state.board?.cards.find(
      (c) => c.ref && c.ref === card.ref && c.kind === card.kind
    );
    if (existing) card = { ...existing, archived: false, topic: card.topic ?? existing.topic };
    const applied = store.change((b) => ({
      ...b,
      cards: [card, ...b.cards.filter((a) => a.id !== card.id)],
    }));
    if (!applied || !(await store.commit()))
      throw Error('Capture not confirmed. ' + store.state.status + '. Retry after syncing.');
    if (
      store.dirty ||
      store.state.remote ||
      !store.state.board?.cards.some((c) => c.id === card.id)
    )
      throw Error('Capture not confirmed. ' + store.state.status + '. Retry after syncing.');
    finish(card);
  }
  function finish(card: Card) {
    pending.current = null;
    due('');
    local('recentSubject', id);
    remember('/spaces?subject=' + id + '&card=' + encodeURIComponent(card.id));
    set('');
    answer('');
    image(undefined);
    requestAnimationFrame(() => input.current?.focus());
  }
  return (
    <Modal dismissOutside title="Quick capture" close={close} busy={action.busy}>
      <form
        noValidate
        className="grid min-w-0 grid-cols-1 gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          action.run(save);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (valid && ready && !action.busy) e.currentTarget.requestSubmit();
          }
        }}
        onPaste={(e) => {
          const f = e.clipboardData.files[0];
          if (f?.type.startsWith('image/')) {
            e.preventDefault();
            attach(f);
          }
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          if (e.dataTransfer.files.length) {
            e.preventDefault();
            attach(e.dataTransfer.files[0]);
          }
        }}
      >
        <fieldset disabled={action.busy} className="grid min-w-0 grid-cols-1 gap-3">
          <div className="flex flex-wrap gap-2">
            <div className="min-w-0 flex-1 basis-36">
              <span className="text-muted-foreground mb-1 block text-xs font-medium">Space</span>
              <Choice
                label="Destination"
                value={id}
                options={subjectOptions(lessons.subjects)}
                change={(v) => {
                  pick(v);
                  select(undefined);
                  setDeck('');
                }}
              />
            </div>
            {!!topics.length && (
              <div className="min-w-0 flex-1 basis-32">
                <span className="text-muted-foreground mb-1 block text-xs font-medium">Topic</span>
                <Choice
                  label="Topic"
                  value={dest || 'all'}
                  change={(v) => {
                    pick(id);
                    select(v);
                  }}
                  options={{
                    all: 'No topic',
                    ...Object.fromEntries(topics.map((t) => [t.id, t.name])),
                  }}
                />
              </div>
            )}
          </div>
          <Selection
            label="Capture kind"
            className="sp-capture"
            options={kinds}
            value={kind}
            animate={board?.settings.motion !== false}
            onChange={(v) => {
              choose(v);
              input.current?.focus();
            }}
          />
          <div key={kind} className="sp-appear grid min-w-0 grid-cols-1 gap-2">
            {kind === 'file' && (
              <div className="bg-muted/40 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-sm">
                {file ? (
                  <>
                    <ImagePlus size={18} />
                    <span className="min-w-0 truncate">{file.name}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Remove image"
                      type="button"
                      onClick={() => image(undefined)}
                    >
                      <X />
                    </Button>
                  </>
                ) : (
                  <>
                    <UploadButton
                      accept="image/png,image/jpeg,image/webp"
                      label="Choose image"
                      onChange={(e) => attach(e.target.files?.[0])}
                    />
                    <span className="text-muted-foreground">or drop or paste up to 4 MB</span>
                  </>
                )}
              </div>
            )}
            {kind === 'deck' &&
              (options.length ? (
                <Choice
                  label="Deck"
                  options={Object.fromEntries(options.map((d) => [d.id, d.title]))}
                  change={(v) => {
                    pick(id);
                    setDeck(v);
                  }}
                  value={selectedDeck?.id || ''}
                />
              ) : (
                <p className="text-muted-foreground text-sm">
                  {decks.loading ? (
                    'Loading decks…'
                  ) : decks.error ? (
                    <Button type="button" variant="link" onClick={decks.refresh}>
                      Retry decks
                    </Button>
                  ) : (
                    'Create a deck in this subject first.'
                  )}
                </p>
              ))}
            <Textarea
              autoFocus
              ref={input}
              aria-label="Content"
              className="min-h-24 resize-y rounded-xl"
              placeholder={current.placeholder}
              value={text}
              onChange={(e) => {
                pick(id);
                set(e.target.value);
              }}
            />
            {kind === 'deck' && (
              <Textarea
                className="rounded-xl"
                placeholder="Answer"
                aria-label="Answer"
                value={back}
                onChange={(e) => {
                  pick(id);
                  answer(e.target.value);
                }}
              />
            )}
            {kind === 'tasks' && <DateField aria-label="Due date" value={date} onChange={due} />}
          </div>
        </fieldset>
        <ErrorText message={action.error} />
        {!id && (
          <p role="status">
            {lessons.catalog.loading ? 'Finding your subjects…' : 'Select a Space to capture here.'}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
          {recent ? (
            <Link
              className="sp-appear text-brand-strong inline-flex items-center gap-1 font-medium"
              href={recent}
              onClick={close}
            >
              <Check size={14} />
              Open last capture
              <ArrowUpRight size={14} />
            </Link>
          ) : (
            <span className="text-muted-foreground">Ctrl / ⌘ + Enter</span>
          )}
          {status !== 'Saved' && (
            <span role="status">
              {status === 'Conflict'
                ? 'Resolve this conflict in the board before capturing.'
                : status}
            </span>
          )}
          <Button
            type="submit"
            className="ml-auto"
            disabled={!ready || !id || !valid || action.busy || status === 'Conflict'}
          >
            <Plus />
            {action.busy ? 'Capturing…' : 'Capture'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
