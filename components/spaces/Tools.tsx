'use client';

import { useState } from 'react';

import type { WidgetProps } from '@/lib/spaces/model';

import { Reveal } from './Controls';
import { Countdown, Timer } from './ToolClocks';
import { Action, Assignment, Copy, row, stack, TopicPicker, useDeadlines } from './ToolControls';
import { Sticky, Tasks } from './ToolLists';
import { videoSource, webLink } from './toolMath';
import { Calculator, Collection } from './ToolStudy';

function Resource(p: WidgetProps) {
  const { card, update, readOnly } = p;
  const data = card.data ?? {};
  const { items, warning } = useDeadlines(p);
  const text = card.text || '';
  const url = webLink(text);
  const src = url && videoSource(url);
  const [playing, play] = useState('');
  const assignment = String(data.assignment || '');
  const item = items.find((a) => String(a.id) === assignment);
  function patch(next: Record<string, string>) {
    update({ data: { ...data, ...next } });
  }
  return (
    <>
      {!readOnly && (
        <input
          aria-label="Resource URL"
          type="url"
          placeholder="https://…"
          value={text}
          onChange={(ev) => update({ text: ev.target.value })}
        />
      )}
      {url ? (
        <a
          className="hover:bg-brand-dim block rounded-xl border p-3"
          target="_blank"
          rel="noopener noreferrer"
          href={url.href}
          onClick={() => p.log('Visited ' + card.title)}
        >
          <strong>
            {String(data.icon || '↗')} {url.hostname}
          </strong>
          <p>{String(data.description || url.pathname)}</p>
          <small>{card.group}</small>
        </a>
      ) : (
        text && <span role="alert">Enter an HTTP or HTTPS link without credentials.</span>
      )}
      {src && (
        <>
          <Action onClick={() => play(playing === src ? '' : src)}>
            {playing === src ? 'Close video' : 'Load external video'}
          </Action>
          {playing === src && (
            <iframe
              className="aspect-video w-full rounded-lg"
              title={card.title || 'Video'}
              src={src}
              sandbox="allow-scripts allow-same-origin allow-presentation"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
            />
          )}
        </>
      )}
      {item && (
        <a
          className="underline"
          href={'/subjects/' + encodeURIComponent(p.subjectId) + '/' + item.id}
        >
          {item.title}
        </a>
      )}
      {!readOnly && (
        <Reveal title={<> Bookmark details</>}>
          <div className={stack}>
            <input
              aria-label="Icon"
              maxLength={8}
              placeholder="Icon or emoji"
              value={String(data.icon || '')}
              onChange={(ev) => patch({ icon: ev.target.value })}
            />
            <textarea
              aria-label="Description"
              placeholder="Description"
              value={String(data.description || '')}
              onChange={(ev) => patch({ description: ev.target.value })}
            />
            <input
              aria-label="Group"
              placeholder="Group"
              value={card.group || ''}
              onChange={(ev) => update({ group: ev.target.value })}
            />
            <TopicPicker p={p} value={card.topic} change={(topic) => update({ topic })} />
            {!p.shared && (
              <Assignment
                items={items}
                value={assignment}
                change={(assignment) => patch({ assignment })}
              />
            )}
            {warning}
          </div>
        </Reveal>
      )}
    </>
  );
}

function Code({ card, update, readOnly, expanded }: WidgetProps) {
  return (
    <>
      <div className={row}>
        <input
          className="flex-1"
          aria-label="Language"
          readOnly={readOnly}
          placeholder="Language"
          value={String(card.data?.language || '')}
          onChange={(ev) => update({ data: { ...card.data, language: ev.target.value } })}
        />
        <Copy text={card.text || ''} />
      </div>
      <textarea
        aria-label="Code"
        spellCheck={false}
        autoCapitalize="off"
        className="font-mono"
        rows={expanded ? 18 : 7}
        value={card.text || ''}
        readOnly={readOnly}
        onChange={(ev) => update({ text: ev.target.value })}
      />
    </>
  );
}
const tools = {
  sticky: Sticky,
  tasks: Tasks,
  countdown: Countdown,
  resource: Resource,
  calculator: Calculator,
  formula: Collection,
  timer: Timer,
  timeline: Collection,
  code: Code,
  map: Collection,
  quiz: Collection,
};
export default function Tools(props: WidgetProps) {
  if (!Object.hasOwn(tools, props.card.kind)) return null;
  const Tool = tools[props.card.kind as keyof typeof tools];
  return (
    <div
      className={
        stack +
        ' [&_input]:bg-background [&_textarea]:bg-background [&_input[type=checkbox]]:accent-brand text-sm wrap-anywhere [&_input]:max-w-full [&_input]:min-w-0 [&_input]:rounded-lg [&_input]:border [&_input]:p-2 [&_input[type=checkbox]]:size-5 [&_summary]:cursor-pointer [&_summary]:py-1 [&_textarea]:w-full [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:p-2'
      }
    >
      <Tool key={props.subjectId + props.card.id} {...props} />
    </div>
  );
}
