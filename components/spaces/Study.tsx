import { useEffect, useState } from 'react';
import {
  BookOpen,
  CircleHelp,
  Clock3,
  GraduationCap,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Timer,
} from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { ratings, type Card as Flash, type Rating } from '@/lib/flashcards';
import { uid, type Activity } from '@/lib/spaces/model';
import {
  history,
  methods,
  plan,
  sessions,
  useMaterials,
  type Material,
  type Props,
  type Step,
} from '@/lib/spaces/study';
import { local, readLocal } from '@/lib/spaces/sync';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { AnswerReveal, Meter, Reveal, Selection, SelectionBox } from './Controls';

const methodIcons = {
  Read: BookOpen,
  Flashcards: Layers,
  Quiz: CircleHelp,
  Corrections: RotateCcw,
};
const methodColors = {
  Read: 'bg-sky-500',
  Flashcards: 'bg-violet-500',
  Quiz: 'bg-emerald-500',
  Corrections: 'bg-amber-500',
};
const panel = 'rounded-2xl bg-card border border-border p-4 space-y-4 min-w-0';
const row = 'flex flex-wrap gap-2 items-center';
const time = (s: number) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
function Check({ label, on, change }: { label: string; on: boolean; change: () => void }) {
  return (
    <label className="hover:bg-muted/60 flex min-h-10 cursor-pointer items-center gap-2 rounded-lg px-1">
      <SelectionBox checked={on} onChange={change} />
      {label}
    </label>
  );
}
export function History({ events }: { events: Activity[] }) {
  const groups = sessions(events);
  return (
    <Reveal
      className={panel}
      title={
        <>
          Study history · {groups.length} {groups.length === 1 ? 'session' : 'sessions'}
        </>
      }
    >
      {!events.length && <p>No study sessions recorded yet.</p>}
      {groups.map((e) => (
        <div key={e.id} className="border-t pt-3">
          <strong>{new Date(e.at).toLocaleString()}</strong>
          <p>
            {e.label} · {time(Math.round((e.minutes ?? 0) * 60))} active
            {e.total ? ' · ' + e.correct + '/' + e.total + ' correct' : ''}
          </p>
        </div>
      ))}
    </Reveal>
  );
}

type Point = { source: string; flash?: string };
type Checkpoint = {
  lesson: string;
  difficulty?: string;
  index: number;
  position: number;
  elapsed: number;
  since: number;
  missed: Point[];
  steps: { method: Step['method']; seconds: number; items: Point[] }[];
};
const checkpointKey = (p: Props) => 'study:' + p.subjectId + ':' + p.topic;
const pointer = (m: Material): Point => ({ source: m.source.id, flash: m.cards?.[0]?.id });
function restore(points: Point[], items: Material[]) {
  return points.flatMap(({ source, flash }) => {
    const item = items.find((m) => m.source.id === source);
    if (!item) return [];
    if (!flash) return [item];
    const card = item.cards?.find((c) => c.id === flash);
    return card ? [{ ...item, cards: [card] }] : [];
  });
}
export default function Study(props: Props) {
  return <Planner key={JSON.stringify([props.subjectId, props.topic])} {...props} />;
}
function Planner(props: Props) {
  const { board, topic } = props;
  const data = useMaterials(props);
  const [minutes, duration] = useState('30');
  const [excluded, set] = useState<string[]>([]);
  const [weak, prioritize] = useState(true);
  const [overdue, include] = useState(true);
  const [difficulty, choose] = useState('Balanced');
  const [resume, resuming] = useState<Checkpoint>();
  const saved =
    board.settings.tracking === false
      ? null
      : readLocal<Checkpoint | null>(checkpointKey(props), null);
  const [active, start] = useState<Step[]>();
  const topics = board.topics.filter((t) => !t.archived);
  const [selected, select] = useState<string[] | null>(topic ? [topic] : null);
  const chosen = (id: string) => !selected || selected.includes(id);
  const available = data.items.filter((m) => m.cards?.length || m.text?.trim());
  const enabled = (id: string) => !excluded.includes(id);
  function option(id: string, label: string) {
    return (
      <Check
        key={id}
        label={label}
        on={enabled(id)}
        change={() => set(enabled(id) ? [...excluded, id] : excluded.filter((x) => x !== id))}
      />
    );
  }
  const filtered = available.filter((m) => chosen(m.source.topic ?? ''));
  const steps = plan(
    board,
    filtered.filter((m) => enabled('card' + m.source.id)),
    data.upcoming.filter((t) => enabled('task' + t.id)),
    data.now,
    Number(minutes),
    methods.filter(enabled),
    weak,
    overdue,
    difficulty
  );
  if (active)
    return (
      <Session
        steps={active}
        initial={resume}
        resumedMisses={restore(resume?.missed ?? [], data.items)}
        props={props}
        difficulty={difficulty}
        close={() => {
          resuming(undefined);
          local(checkpointKey(props), null);
          start(undefined);
          data.retry();
        }}
      />
    );
  return (
    <div className="mx-auto max-w-6xl space-y-4 text-sm wrap-anywhere">
      <header className="flex flex-wrap items-center gap-3">
        <span className="bg-brand-dim text-brand-strong grid size-11 shrink-0 place-items-center rounded-2xl">
          <GraduationCap />
        </span>
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Build a study session</h2>
          <p className="text-muted-foreground">
            {data.loading
              ? 'Finding materials…'
              : filtered.length +
                (filtered.length === 1 ? ' available material' : ' available materials')}{' '}
            · {topics.find((t) => t.id === topic)?.name ?? 'All topics'}
          </p>
        </div>
      </header>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-4">
        <section className={panel}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="study-duration" className="flex items-center gap-2 font-semibold">
              <Clock3 size={16} />
              Time available
            </label>
            <div className="flex items-center gap-2">
              <Input
                id="study-duration"
                inputMode="numeric"
                className="w-16 text-center tabular-nums"
                value={minutes}
                onChange={(e) => duration(e.target.value.replace(/\D/g, '').slice(0, 3))}
              />{' '}
              min
            </div>
          </div>
          <Selection
            label="Session length"
            value={minutes}
            animate={board.settings.motion !== false}
            options={['10', '20', '30', '45', '60'].map((v) => ({ label: v + 'm', value: v }))}
            onChange={duration}
          />
          {(!Number(minutes) || Number(minutes) > 240) && (
            <p role="alert" className="text-destructive">
              Choose between 1 and 240 minutes.
            </p>
          )}
          <fieldset>
            <legend className="mb-2 font-semibold">Difficulty</legend>
            <Selection
              label="Difficulty"
              value={difficulty}
              animate={board.settings.motion !== false}
              options={['Gentle', 'Balanced', 'Challenge'].map((v) => ({ label: v, value: v }))}
              onChange={choose}
            />
            <p className="text-muted-foreground mt-2">
              {difficulty === 'Gentle'
                ? 'More time per card, with hints.'
                : difficulty === 'Challenge'
                  ? 'Difficult cards first, without hints.'
                  : 'Mix new and familiar cards with optional hints.'}
            </p>
          </fieldset>
          <fieldset>
            <legend className="font-semibold">Methods</legend>
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.6rem),1fr))] gap-2">
              {methods.map((m) => {
                const Icon = methodIcons[m];
                return (
                  <label
                    key={m}
                    className="has-data-[state=checked]:border-brand/40 has-data-[state=checked]:bg-brand-dim flex cursor-pointer items-center gap-2 rounded-xl border p-3 transition-colors"
                  >
                    <Icon className="text-brand-strong size-4 shrink-0" />
                    <span className="flex-1">{m}</span>
                    <SelectionBox
                      checked={enabled(m)}
                      onChange={() =>
                        set(enabled(m) ? [...excluded, m] : excluded.filter((x) => x !== m))
                      }
                    />
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="border-y py-2">
            <Check label="Prioritize weak areas" on={weak} change={() => prioritize(!weak)} />
            <Check
              label="Include overdue flashcards"
              on={overdue}
              change={() => include(!overdue)}
            />
          </div>
          {!!topics.length && (
            <Reveal title={<> Topics · {selected?.length ?? 'All'}</>}>
              <Button variant="ghost" onClick={() => select(null)}>
                Select all
              </Button>
              {[...topics, { id: '', name: 'Without a topic' }].map((t) => (
                <Check
                  key={t.id}
                  label={t.name}
                  on={chosen(t.id)}
                  change={() =>
                    select(
                      chosen(t.id)
                        ? (selected ?? [...topics.map((x) => x.id), '']).filter((x) => x !== t.id)
                        : [...(selected ?? []), t.id]
                    )
                  }
                />
              ))}
            </Reveal>
          )}
          <Reveal title={<> Assessments & deadlines</>}>
            <p>Prioritize materials connected by topic or board links.</p>
            {data.upcoming.map((t) => option('task' + t.id, t.title + ' · ' + t.endDate))}
            {!data.upcoming.length && <p>No active deadlines loaded.</p>}
          </Reveal>
          <Reveal
            title={
              <>
                {' '}
                Materials · {filtered.filter((m) => enabled('card' + m.source.id)).length} selected
              </>
            }
          >
            {filtered.map(({ source: c }) =>
              option(
                'card' + c.id,
                [c.title, c.kind, topics.find((t) => t.id === c.topic)?.name]
                  .filter(Boolean)
                  .join(' · ')
              )
            )}
          </Reveal>
        </section>
        <div className="space-y-4">
          <section className={panel}>
            <h3 className="flex items-center gap-2 text-lg font-semibold">
              <Timer />
              Your plan{' '}
              <span className="text-brand-strong ml-auto text-sm font-medium">
                {steps.length ? minutes + ' min' : ''}
              </span>
            </h3>
            {data.error && (
              <p role="alert">
                Some materials or deadlines could not load.{' '}
                <Button variant="link" onClick={data.retry}>
                  Retry
                </Button>
              </p>
            )}
            {data.loading ? (
              <p role="status">Loading study materials…</p>
            ) : !steps.length ? (
              <p role="status">
                Choose 1–240 minutes and matching materials. Add a note for reading or a deck with
                question and answer pairs for practice.
              </p>
            ) : (
              <>
                <div className="flex h-2.5 gap-1 overflow-hidden rounded-full" aria-hidden>
                  {steps.map((step) => (
                    <span
                      key={step.method}
                      className={
                        methodColors[step.method] + ' rounded-sm motion-safe:transition-[flex-grow]'
                      }
                      style={{ flexGrow: step.seconds }}
                    />
                  ))}
                </div>
                <ol className="divide-y">
                  {steps.map((s, i) => (
                    <li className="sp-appear flex gap-3 py-4" key={s.method}>
                      <span className="bg-brand-dim text-brand-strong grid size-7 shrink-0 place-items-center rounded-full">
                        {i + 1}
                      </span>
                      <div className="flex-1">
                        <strong className="inline-flex items-center gap-1.5">
                          <i className={'size-2 rounded-full ' + methodColors[s.method]} />
                          {s.method}
                        </strong>
                        <p className="text-muted-foreground">
                          {s.items.length
                            ? s.items.length +
                              (s.items.length === 1 ? ' item · ' : ' items · ') +
                              [...new Set(s.items.map((m) => m.source.title))].join(', ')
                            : 'Revisit missed answers if needed'}
                        </p>
                      </div>
                      <span className="tabular-nums">{time(s.seconds)}</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
            {saved && (
              <Button
                className="w-full"
                variant="secondary"
                disabled={data.loading || !data.items.length}
                onClick={() => {
                  const loaded = saved.steps.map((s) => ({
                    ...s,
                    items: restore(s.items, data.items),
                  }));
                  choose(saved.difficulty ?? 'Balanced');
                  const step = saved.steps[saved.index];
                  const points =
                    step?.method === 'Corrections' ? saved.missed : (step?.items ?? []);
                  resuming({
                    ...saved,
                    position: restore(points.slice(0, saved.position), data.items).length,
                  });
                  start(loaded);
                }}
              >
                Resume last session
              </Button>
            )}
            <Button
              className="w-full"
              size="lg"
              disabled={!steps.length || data.loading}
              onClick={() => start(steps)}
            >
              <Play />
              Start session
            </Button>
            {board.settings.tracking === false && (
              <p>Study history is off. Flashcard ratings still update your deck.</p>
            )}
          </section>
          <History events={history(board, topic)} />
        </div>
      </div>
    </div>
  );
}

function Session({
  initial,
  resumedMisses,
  steps,
  props,
  difficulty,
  close,
}: {
  initial?: Checkpoint;
  resumedMisses: Material[];
  steps: Step[];
  props: Props;
  difficulty: string;
  close: () => void;
}) {
  const [lesson] = useState(() => initial?.lesson ?? 'study-' + uid());
  const [index, stepTo] = useState(initial?.index ?? 0);
  const [position, move] = useState(initial?.position ?? 0);
  const [missed, miss] = useState<Material[]>(resumedMisses);
  const [records, record] = useState<Activity[]>(() =>
    props.board.activity.filter((e) => e.lesson === lesson)
  );
  const [updated, save] = useState(new Map<string, Flash>());
  const [elapsed, tick] = useState(initial?.elapsed ?? 0);
  const [since, mark] = useState(initial?.since ?? 0);
  const [paused, pause] = useState(!!initial);
  const [busy, wait] = useState(false);
  const [error, fail] = useState(false);
  const [answer, type] = useState('');
  const [shown, reveal] = useState(false);
  const key = checkpointKey(props);
  const tracking = props.board.settings.tracking !== false;
  useEffect(() => {
    if (!tracking || index >= steps.length) {
      local(key, null);
      return;
    }
    local(key, {
      lesson,
      difficulty,
      index,
      position,
      elapsed,
      since,
      missed: missed.map(pointer),
      steps: steps.map((s) => ({ ...s, items: s.items.map(pointer) })),
    });
  }, [key, tracking, lesson, difficulty, index, position, elapsed, since, missed, steps]);
  const step = steps[index];
  const items = step?.method === 'Corrections' ? missed : (step?.items ?? []);
  const item = items[position];
  const original = item?.cards?.[0];
  const card = original && (updated.get(original.id) ?? original);
  const quiz = step?.method === 'Quiz';
  const remaining = (step?.seconds ?? 0) - elapsed;
  const running = !!step && !paused && !busy && remaining > 0 && !!item;
  useEffect(() => {
    if (!step || !running) return;
    const started = performance.now();
    let counted = 0;
    const timer = setInterval(() => {
      const total = Math.floor((performance.now() - started) / 1000);
      const delta = total - counted;
      counted = total;
      if (delta) tick((value) => Math.min(step.seconds, value + delta));
    }, 250);
    return () => clearInterval(timer);
  }, [running, index, step]);
  useEffect(() => {
    function hide() {
      if (document.hidden) pause(true);
    }
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, []);
  function next(action: 'next' | 'skip' | 'repeat' | 'finish', correct?: boolean) {
    if (item) {
      const event: Activity = {
        id: uid(),
        lesson,
        at: new Date().getTime(),
        label: (action === 'skip' || action === 'finish' ? 'Skipped ' : '') + step.method,
        topic: item.source.topic,
        card: item.source.id,
        minutes: (elapsed - since) / 60,
        ...(correct === undefined ? {} : { total: 1, correct: Number(correct) }),
      };
      if (props.board.settings.tracking !== false) props.log(event);
      record([...records, event]);
      if (correct && card) miss(missed.filter((m) => m.cards?.[0]?.id !== card.id));
      if (correct === false && !missed.some((m) => m.cards?.[0].id === card?.id))
        miss([...missed, item]);
    }
    type('');
    reveal(false);
    fail(false);
    pause(false);
    if (action === 'next' && position + 1 < items.length && remaining > 0) {
      move(step.method === 'Corrections' && correct ? position : position + 1);
      mark(elapsed);
    } else {
      stepTo(action === 'finish' ? steps.length : action === 'repeat' ? index : index + 1);
      move(0);
      tick(0);
      mark(0);
    }
  }
  async function rate(rating: Rating) {
    if (!card || busy) return;
    if (item.source.kind === 'quiz') {
      next('next', rating !== 'Again' && rating !== 'Hard');
      return;
    }
    wait(true);
    try {
      const result = await apiFetch<{ card: Flash }>(
        '/api/flashcards/' +
          encodeURIComponent(card.deckId) +
          '/cards/' +
          encodeURIComponent(card.id),
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rating, expectedLastReview: card.lastReview }),
        }
      );
      save(new Map(updated).set(card.id, result.card));
      next('next', rating !== 'Again' && rating !== 'Hard');
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  const normalize = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const right = card && normalize(answer) === normalize(card.back);
  const summary = sessions(records)[0];
  if (!step)
    return (
      <section className={panel}>
        <h2 className="text-xl font-semibold" role="status">
          Session summary
        </h2>
        <p>
          {time(Math.round((summary?.minutes ?? 0) * 60))} active · {summary?.correct ?? 0}/
          {summary?.total ?? 0} correct ·{' '}
          {records.filter((e) => e.label.startsWith('Skipped')).length} skipped
        </p>
        <p>
          {missed.length
            ? 'Next time, practice these prompts before adding new cards.'
            : records.some((e) => e.label.startsWith('Skipped'))
              ? 'Return to the skipped activities next time.'
              : 'Try recalling the main ideas tomorrow without looking at your notes.'}
        </p>
        {missed.map((m) => (
          <Reveal key={m.cards![0].id} title={<> {m.cards![0].front}</>}>
            {m.cards![0].back}
          </Reveal>
        ))}
        <Button onClick={close}>Plan another session</Button>
      </section>
    );
  return (
    <section className={panel + ' mx-auto max-w-3xl wrap-anywhere'}>
      <div className={row}>
        <h2 className="flex-1 text-lg font-semibold" aria-live="polite">
          {index + 1}/{steps.length} · {step.method}
        </h2>
        <span role="timer" className="text-xl tabular-nums">
          {time(remaining)}
        </span>
        <Button variant="secondary" disabled={busy} onClick={() => pause(!paused)}>
          {paused ? <Play /> : <Pause />}
          {paused ? 'Resume' : 'Pause'}
        </Button>
      </div>
      <Meter
        className="accent-brand w-full"
        aria-label="Activity time used"
        value={elapsed}
        max={step.seconds}
      />
      {paused ? (
        <p>Paused</p>
      ) : !item ? (
        <p>No mistakes to review.</p>
      ) : (
        <>
          {!remaining && <p role="status">Time’s up. Finish this item or skip ahead.</p>}
          <div
            key={index + '-' + position}
            className="sp-appear bg-brand-dim space-y-4 rounded-2xl p-5 sm:p-8"
          >
            <p className="text-sm" aria-live="polite">
              {item.source.title} · {position + 1}/{items.length}
            </p>
            <p
              className={
                card ? 'text-xl font-semibold whitespace-pre-wrap' : 'leading-7 whitespace-pre-wrap'
              }
            >
              {card ? card.front : item.text}
            </p>
            {card?.hint && difficulty !== 'Challenge' && (
              <Reveal key={card.id} defaultOpen={difficulty === 'Gentle'} title={<> Hint</>}>
                {card.hint}
              </Reveal>
            )}
            {card && quiz && !shown && (
              <form
                className={row}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (answer.trim()) reveal(true);
                }}
              >
                <Input
                  aria-label="Your answer"
                  value={answer}
                  onChange={(e) => type(e.target.value)}
                />
                <Button disabled={!answer.trim()}>Check answer</Button>
              </form>
            )}
            {card && (shown || step.method === 'Corrections') && (
              <AnswerReveal>
                {quiz && (
                  <p>
                    {right ? 'Correct' : 'Different wording or incorrect'} · Your answer: {answer}
                  </p>
                )}
                <strong>{card.back}</strong>
              </AnswerReveal>
            )}
          </div>
          {error && (
            <p role="alert">
              Rating not saved. Retry or skip and reopen the deck to check for changes.
            </p>
          )}
          <div className={row}>
            {step.method === 'Flashcards' ? (
              !shown ? (
                <Button onClick={() => reveal(true)}>Reveal answer</Button>
              ) : (
                <>
                  {ratings.map((r) => (
                    <Button key={r} disabled={busy} onClick={() => rate(r)}>
                      {r}
                    </Button>
                  ))}
                  <p className="text-sm">
                    Again and Hard go to corrections.{' '}
                    {item.source.kind === 'quiz'
                      ? 'Practice ratings stay in this session.'
                      : 'Ratings update your deck.'}
                  </p>
                </>
              )
            ) : quiz ? (
              !shown ? null : (
                <>
                  <Button onClick={() => next('next', right)}>Continue</Button>
                  {!right && (
                    <Button variant="secondary" onClick={() => next('next', true)}>
                      Accept equivalent answer
                    </Button>
                  )}
                </>
              )
            ) : (
              <Button onClick={() => next('next')}>Continue</Button>
            )}
          </div>
        </>
      )}
      <div className={row}>
        <Button disabled={busy || paused} variant="secondary" onClick={() => next('repeat')}>
          Repeat activity
        </Button>
        <Button disabled={busy || paused} variant="secondary" onClick={() => next('skip')}>
          Skip activity
        </Button>
        <Button disabled={busy} variant="ghost" onClick={() => next('finish')}>
          End session
        </Button>
      </div>
    </section>
  );
}
