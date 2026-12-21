import { useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { uid, type WidgetProps } from '@/lib/spaces/model';

import { DateField, Meter, Reveal, SelectionBox } from './Controls';
import {
  Action,
  Assignment,
  Choice,
  row,
  stack,
  useDeadlines,
  useEntries,
  type Entry,
} from './ToolControls';
import { webLink } from './toolMath';

const papers: Record<string, string> = {
  Honey: '#fff0af',
  Mint: '#c7f5de',
  Rose: '#ffd9e2',
  Sky: '#d8ebff',
  Plain: 'transparent',
};
export function Sticky(p: WidgetProps) {
  const { card, readOnly } = p;
  const { entries, edit, remove, append } = useEntries(p);
  const data = card.data ?? {};
  const [preview, toggle] = useState(false);
  const text = card.text ?? '';
  const paper = String(data.paper ?? 'Honey');
  const style = String(data.style ?? 'Blank');
  const size = String(data.size ?? 'Medium');
  const patch = (key: string, value: string) => p.update({ data: { ...data, [key]: value } });
  const checked = entries.map((e) => '- [' + (e.done ? 'x' : ' ') + '] ' + e.text).join('\n');
  return (
    <>
      <div
        className={stack + ' rounded-xl p-3'}
        style={{
          backgroundColor: papers[paper],
          color: paper === 'Plain' ? undefined : '#22252c',
          fontSize: size === 'Large' ? 20 : size === 'Small' ? 14 : 16,
          backgroundImage:
            style === 'Ruled'
              ? 'repeating-linear-gradient(transparent 0 25px,#38486026 25px 26px)'
              : style === 'Dots'
                ? 'radial-gradient(#38486033 1px, transparent 1px)'
                : undefined,
          backgroundSize: style === 'Dots' ? '14px 14px' : undefined,
        }}
      >
        {preview || readOnly ? (
          <div className="space-y-1 whitespace-pre-wrap [&_a]:underline [&_h1]:text-xl [&_h2]:text-lg [&_li]:ml-5 [&_ol]:list-decimal [&_ul]:list-disc">
            <Markdown
              remarkPlugins={[remarkGfm]}
              skipHtml
              components={{
                img: () => null,
                a: ({ href, children }) => (
                  <a href={webLink(href ?? '')?.href} target="_blank" rel="noopener noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {text}
            </Markdown>
          </div>
        ) : (
          <textarea
            aria-label="Sticky note Markdown"
            placeholder="Write a note… **bold** or [link](https://…)"
            className="w-full !border-transparent !bg-transparent !p-0 leading-[26px] text-inherit placeholder:text-current/60"
            rows={p.expanded ? 10 : 4}
            value={text}
            onChange={(e) => p.update({ text: e.target.value })}
          />
        )}
        {entries.map((e) => (
          <div key={e.id} className={row}>
            <SelectionBox
              disabled={readOnly}
              aria-label={'Complete ' + e.text}
              checked={!!e.done}
              onChange={() => edit(e, { done: !e.done })}
            />
            <input
              readOnly={readOnly}
              aria-label="Checklist item"
              className={'min-w-0 flex-1 !bg-transparent ' + (e.done ? 'line-through' : '')}
              value={e.text}
              onChange={(ev) => edit(e, { text: ev.target.value })}
            />
            {!readOnly && (
              <button aria-label={'Remove ' + e.text} onClick={() => remove(e)}>
                ×
              </button>
            )}
          </div>
        ))}
      </div>
      {!readOnly && (
        <>
          <div className={row}>
            <Action onClick={() => toggle(!preview)}>{preview ? 'Edit' : 'Preview'}</Action>
            <Action onClick={() => append()}>+ Check</Action>
            <Action
              onClick={() =>
                p.add('note', {
                  title: card.title,
                  text: [text, checked].filter(Boolean).join('\n\n'),
                })
              }
            >
              Make note
            </Action>
          </div>
          <Reveal title={<> Paper & type</>}>
            <div className={row}>
              <Choice
                label="Paper"
                value={paper}
                options={Object.keys(papers)}
                onChange={(v) => patch('paper', v)}
              />
              <Choice
                label="Pattern"
                value={style}
                options={['Blank', 'Ruled', 'Dots']}
                onChange={(v) => patch('style', v)}
              />
              <Choice
                label="Type size"
                value={size}
                options={['Small', 'Medium', 'Large']}
                onChange={(v) => patch('size', v)}
              />
            </div>
          </Reveal>
        </>
      )}
    </>
  );
}

function nextDate(due: string | undefined, repeat: string, anchor?: number) {
  const date = due ? new Date(due + 'T12:00') : new Date();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  do {
    if (repeat === 'Monthly') {
      const day = anchor ?? date.getDate();
      date.setMonth(date.getMonth() + 2, 0);
      date.setDate(Math.min(day, date.getDate()));
    } else date.setDate(date.getDate() + (repeat === 'Weekly' ? 7 : 1));
  } while (date < today);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function Tasks(p: WidgetProps) {
  const { entries, edit, append, remove, save } = useEntries(p);
  const { items, warning } = useDeadlines(p);
  const [lesson, setLesson] = useState('');
  const completed = entries.filter((e) => e.done).length;
  const { readOnly } = p;
  function complete(e: Entry) {
    if (!e.done) p.log('Completed ' + (e.text || 'task').slice(0, 100));
    const next = entries.map((i) =>
      i === e || i.parent === e.id
        ? { ...i, done: !e.done }
        : i.id === e.parent && e.done
          ? { ...i, done: false }
          : i
    );
    if (e.parent) {
      const parent = next.findIndex((i) => i.id === e.parent);
      if (parent >= 0)
        next[parent] = {
          ...next[parent],
          done: next.every((i) => i.parent !== e.parent || i.done),
        };
    }
    if (!e.done && e.repeat && e.repeat !== 'Once' && !entries.some((i) => i.previous === e.id)) {
      const anchor = e.anchor ?? (e.due ? Number(e.due.slice(-2)) : new Date().getDate());
      const id = uid();
      next.push(
        { ...e, id, previous: e.id, anchor, due: nextDate(e.due, e.repeat, anchor), done: false },
        ...entries
          .filter((i) => i.parent === e.id)
          .map((i) => ({ ...i, id: uid(), parent: id, done: false }))
      );
    }
    save(next);
  }
  function renderTask(e: Entry) {
    const siblings = entries.filter((i) => i.parent === e.parent);
    const index = siblings.indexOf(e);
    function move(id: string) {
      const from = entries.findIndex((i) => i.id === id && i.parent === e.parent);
      if (from < 0) return;
      const next = [...entries];
      next.splice(entries.indexOf(e), 0, ...next.splice(from, 1));
      save(next);
    }
    const assignment = items.find((a) => String(a.id) === e.assignment);
    return (
      <div
        key={e.id}
        className={stack + (e.parent ? ' ml-5 border-l pl-2' : ' border-t pt-2')}
        onDragOver={(ev) => {
          if (!readOnly) ev.preventDefault();
        }}
        onDrop={(ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          if (!readOnly) move(ev.dataTransfer.getData('application/x-space-task'));
        }}
      >
        <div className={row}>
          {!readOnly && (
            <span
              draggable
              className="cursor-grab"
              title="Drag to reorder"
              onDragStart={(ev) => {
                ev.stopPropagation();
                ev.dataTransfer.setData('application/x-space-task', e.id);
              }}
            >
              ⠿
            </span>
          )}
          <SelectionBox
            aria-label={'Complete ' + e.text}
            checked={!!e.done}
            disabled={readOnly}
            onChange={() => complete(e)}
          />
          <input
            className={
              'min-w-0 flex-1 ' +
              (e.done
                ? 'motion-safe:animate-in motion-safe:zoom-in-95 line-through opacity-60'
                : '')
            }
            aria-label="Task"
            placeholder="Task…"
            value={e.text}
            readOnly={readOnly}
            onChange={(ev) => edit(e, { text: ev.target.value })}
          />
        </div>
        {p.shared && (
          <input
            aria-label="Assigned to"
            placeholder="Assigned to"
            readOnly={readOnly}
            value={e.assignee ?? ''}
            onChange={(event) => edit(e, { assignee: event.target.value })}
          />
        )}
        {(e.due || e.priority || e.repeat || assignment) && (
          <small className="text-muted-foreground">
            {[e.priority, e.due, e.repeat, assignment?.title].filter(Boolean).join(' · ')}
          </small>
        )}
        {!readOnly && (
          <Reveal aria-label={'Options for ' + e.text} title={<> Details</>}>
            <div className={row}>
              <DateField
                aria-label="Due date"
                value={e.due || ''}
                onChange={(next) => edit(e, { due: next })}
              />
              <Choice
                label="Priority"
                value={e.priority || 'Normal'}
                options={['Low', 'Normal', 'High']}
                onChange={(priority) => edit(e, { priority })}
              />
              {!e.parent && (
                <Choice
                  label="Repeat"
                  value={e.repeat || 'Once'}
                  options={['Once', 'Daily', 'Weekly', 'Monthly']}
                  onChange={(repeat) => edit(e, { repeat })}
                />
              )}
              <Assignment
                items={items}
                value={e.assignment}
                change={(assignment) =>
                  edit(e, {
                    assignment,
                    due:
                      items.find((a) => String(a.id) === assignment)?.endDate?.slice(0, 10) ||
                      e.due,
                  })
                }
              />
              <Action
                disabled={!index}
                onClick={() => {
                  const next = [...entries];
                  next.splice(
                    entries.indexOf(siblings[index - 1]),
                    0,
                    ...next.splice(entries.indexOf(e), 1)
                  );
                  save(next);
                }}
              >
                Up
              </Action>
              <Action
                disabled={index === siblings.length - 1}
                onClick={() => move(siblings[index + 1].id)}
              >
                Down
              </Action>
              {!e.parent && <Action onClick={() => append({ parent: e.id })}>+ Subtask</Action>}
              <Action onClick={() => remove(e)}>Remove</Action>
            </div>
          </Reveal>
        )}
        {!e.parent && entries.filter((i) => i.parent === e.id).map(renderTask)}
      </div>
    );
  }
  return (
    <>
      <div className={row}>
        <Meter
          aria-label="Task progress"
          className="accent-brand min-w-0 flex-1"
          value={completed}
          max={entries.length || 1}
        />
        <span role="status">
          {completed}/{entries.length} done
        </span>
      </div>
      {warning}
      {!readOnly && <Action onClick={() => append()}>+ Task</Action>}
      {entries.filter((e) => !e.parent).map(renderTask)}
      {!readOnly && completed < entries.length && (
        <Reveal title={<> Carry unfinished tasks forward</>}>
          <div className={row}>
            <DateField
              aria-label="Next lesson"
              value={lesson}
              onChange={(next) => setLesson(next)}
            />
            <Action
              disabled={!lesson}
              onClick={() => {
                save(entries.map((i) => (i.done ? i : { ...i, due: lesson })));
                setLesson('');
              }}
            >
              Reschedule
            </Action>
          </div>
        </Reveal>
      )}
    </>
  );
}
