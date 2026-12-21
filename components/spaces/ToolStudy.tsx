import { useState } from 'react';

import type { WidgetProps } from '@/lib/spaces/model';

import { AnswerReveal, DateField, Reveal } from './Controls';
import { useSpaceDialog } from './SpaceDialog';
import {
  Action,
  Choice,
  Copy,
  row,
  stack,
  TopicPicker,
  useEntries,
  type Entry,
} from './ToolControls';
import { calculate } from './toolMath';

export function Calculator(p: WidgetProps) {
  const ask = useSpaceDialog();
  const [input, set] = useState('');
  const [result, show] = useState('');
  const [science, toggle] = useState(false);
  const [large, expand] = useState(false);
  const { entries, save } = useEntries(p);
  const [local, remember] = useState<Entry[]>([]);
  const history = p.readOnly ? local : entries;
  function press(key: string) {
    if (key === '=') {
      try {
        const value = calculate(input);
        show(value);
        const next = [{ id: crypto.randomUUID(), text: input, detail: value }, ...history].slice(
          0,
          30
        );
        if (p.readOnly) remember(next);
        else save(next);
      } catch {
        show('Invalid expression');
      }
      return;
    }
    set(key === 'C' ? '' : key === '⌫' ? input.slice(0, -1) : input + key);
    show('');
  }
  return (
    <>
      <div className={row}>
        <Action aria-pressed={science} onClick={() => toggle(!science)}>
          {science ? 'Basic' : 'Scientific'}
        </Action>
        <Action onClick={() => expand(!large)}>{large ? 'Shrink' : 'Expand'}</Action>
      </div>
      <input
        className="text-right font-mono"
        aria-label="Expression"
        maxLength={300}
        value={input}
        onChange={(ev) => {
          set(ev.target.value);
          show('');
        }}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') {
            ev.preventDefault();
            press('=');
          }
        }}
      />
      {result && (
        <div className={row}>
          <output className="flex-1 text-right text-xl">{result}</output>
          {result !== 'Invalid expression' && <Copy text={result} />}
        </div>
      )}
      {science && <small>Angles in radians · log base 10</small>}
      <div className="grid grid-cols-4 gap-1">
        {(
          (science ? 'sin( cos( tan( sqrt( ln( log( π e ' : '') +
          'C ⌫ % ^ ( ) ÷ × 7 8 9 - 4 5 6 + 1 2 3 = 0 .'
        )
          .split(' ')
          .map((key) => (
            <Action
              key={key}
              className={
                (large ? 'h-14 text-lg ' : 'h-9 ') +
                (key === '0' ? 'col-span-3 ' : '') +
                'min-w-0 px-0'
              }
              variant={key === '=' ? 'default' : 'soft'}
              onClick={() => press(key)}
            >
              {key}
            </Action>
          ))}
      </div>
      <Reveal title={<> History ({history.length})</>}>
        <div className={stack}>
          {history.map((e) => (
            <Action
              key={e.id}
              onClick={() => {
                set(e.detail || '');
                show('');
              }}
            >
              {e.text} = {e.detail}
            </Action>
          ))}
          {history.length > 0 && (
            <Action
              onClick={async () => {
                if (await ask('Clear calculation history?')) {
                  if (p.readOnly) remember([]);
                  else save([]);
                }
              }}
            >
              Clear
            </Action>
          )}
        </div>
      </Reveal>
    </>
  );
}

function QuizRound({ questions }: { questions: Entry[] }) {
  const [index, advance] = useState(0);
  const [guess, set] = useState('');
  const [answer, reveal] = useState(false);
  const [score, mark] = useState(0);
  const q = questions[index];
  function next(correct: boolean) {
    advance(q ? index + 1 : 0);
    mark(q ? score + Number(correct) : 0);
    set('');
    reveal(false);
  }
  if (!q)
    return (
      <div role="status">
        {score} of {questions.length} correct <Action onClick={() => next(false)}>Retry</Action>
      </div>
    );
  return (
    <div className={stack + ' bg-brand-dim rounded-xl p-3'}>
      <small>
        Question {index + 1} of {questions.length}
      </small>
      <strong>{q.text}</strong>
      <input
        aria-label="Your answer"
        placeholder="Your answer"
        value={guess}
        readOnly={answer}
        onChange={(ev) => set(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') reveal(true);
        }}
      />
      {answer ? (
        <>
          <AnswerReveal>
            {guess.trim().toLowerCase() === q.detail?.trim().toLowerCase()
              ? 'Exact match! '
              : 'Answer · '}
            {q.detail}
          </AnswerReveal>
          <div className={row}>
            <Action onClick={() => next(false)}>Missed it</Action>
            <Action onClick={() => next(true)}>Got it</Action>
          </div>
        </>
      ) : (
        <Action onClick={() => reveal(true)}>Reveal answer</Action>
      )}
    </div>
  );
}

// Render common equation notation without interpreting HTML or executing TeX.
function Equation({ text }: { text: string }) {
  return (
    <div className="text-center font-serif text-2xl italic">
      {text
        .split(/(\\frac\{[^{}]+\}\{[^{}]+\}|\\sqrt\{[^{}]+\}|[\^_](?:\{[^{}]+\}|\w))/g)
        .map((part, i) => {
          if (i % 2 === 0) return part;
          const [a, b] = Array.from(part.matchAll(/\{([^{}]+)\}/g), (m) => m[1]);
          if (b)
            return (
              <span key={i} className="inline-grid align-middle text-lg">
                <span className="border-b border-current">{a}</span>
                {b}
              </span>
            );
          if (part.startsWith('\\sqrt'))
            return (
              <span key={i}>
                √<span className="overline">{a}</span>
              </span>
            );
          return part[0] === '^' ? (
            <sup key={i}>{a || part.slice(1)}</sup>
          ) : (
            <sub key={i}>{a || part.slice(1)}</sub>
          );
        })}
    </div>
  );
}

export function Collection(p: WidgetProps) {
  const { entries, edit, remove, append } = useEntries(p);
  const [query, search] = useState('');
  const [category, filter] = useState('');
  const { kind } = p.card;
  const quiz = kind === 'quiz',
    formula = kind === 'formula',
    timeline = kind === 'timeline';
  const label = quiz ? 'Question' : formula ? 'Formula' : timeline ? 'Event' : 'Branch';
  const ready = entries.filter((e) => e.text.trim() && e.detail?.trim());
  const visible = entries.filter(
    (e) =>
      (!category || category === e.category) &&
      [e.text, e.detail, e.category].join(' ').toLowerCase().includes(query.toLowerCase())
  );
  if (timeline) visible.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const notes = p.board.cards.filter((c) => c.kind === 'note' && !c.archived);
  return (
    <>
      {quiz &&
        (ready.length ? (
          <QuizRound key={JSON.stringify(ready)} questions={ready} />
        ) : (
          <p>Add a question and answer to start.</p>
        ))}
      {formula && (
        <>
          <input
            type="search"
            aria-label="Search formulas"
            placeholder="Search formulas…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <Choice
            label="Category"
            value={category}
            options={[
              ['', 'All categories'],
              ...new Set(entries.map((e) => e.category || '').filter(Boolean)),
            ]}
            onChange={filter}
          />
          {!p.readOnly && (
            <code className="text-xs">{'x^2 · a_{ij} · \\frac{a}{b} · \\sqrt{x}'}</code>
          )}
          {!visible.length && <small>No formulas found</small>}
        </>
      )}
      {kind === 'map' && (
        <div className="bg-brand-dim rounded-full p-2 text-center font-semibold">
          {p.card.title || 'Central idea'}
        </div>
      )}
      {!p.readOnly && (
        <Action
          onClick={() => {
            search('');
            append({ category });
          }}
        >
          + {label}
        </Action>
      )}
      {(!quiz || !p.readOnly) &&
        visible.map((e) => {
          const note = notes.find((n) => n.id === e.note);
          return (
            <section
              key={e.id}
              className={
                stack +
                (timeline || kind === 'map'
                  ? ' border-brand ml-2 border-l-2 pl-3'
                  : ' rounded-xl border p-2')
              }
            >
              {timeline && (
                <DateField
                  aria-label="Event date"
                  disabled={p.readOnly}
                  value={e.due || ''}
                  onChange={(next) => edit(e, { due: next })}
                />
              )}
              {formula && (
                <>
                  <Equation text={e.text} />
                  <div className={row}>
                    <small>{e.category}</small>
                    <Copy text={e.text} />
                    {note && <Action onClick={() => p.open(note.id)}>{note.title}</Action>}
                  </div>
                </>
              )}
              {p.readOnly ? (
                <>
                  {!formula && <strong>{e.text}</strong>}
                  <p>{e.detail}</p>
                </>
              ) : (
                <>
                  <input
                    aria-label={label}
                    placeholder={label}
                    value={e.text}
                    onChange={(ev) => edit(e, { text: ev.target.value })}
                  />
                  <textarea
                    rows={2}
                    placeholder={quiz ? 'Answer' : 'Explanation'}
                    aria-label={quiz ? 'Answer' : 'Explanation'}
                    value={e.detail || ''}
                    onChange={(ev) => edit(e, { detail: ev.target.value })}
                  />
                  {formula && (
                    <>
                      <input
                        aria-label="Category"
                        placeholder="Category"
                        value={e.category || ''}
                        onChange={(ev) => edit(e, { category: ev.target.value })}
                      />
                      <TopicPicker p={p} value={e.topic} change={(topic) => edit(e, { topic })} />
                      <Choice
                        label="Linked note"
                        value={e.note || ''}
                        options={[
                          ['', 'No linked note'],
                          ...notes.map((n) => [n.id, n.title || 'Untitled'] as [string, string]),
                        ]}
                        onChange={(note) => edit(e, { note })}
                      />
                    </>
                  )}
                  <Action onClick={() => remove(e)}>Remove {label}</Action>
                </>
              )}
            </section>
          );
        })}
    </>
  );
}
