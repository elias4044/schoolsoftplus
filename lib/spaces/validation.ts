import { InputError, isObject } from '@/app/api/lib/validation';

import { shareable } from './boards';
import { kinds, type Board } from './model';

export const sharedKinds = shareable;
export function isGroup(id: string) {
  return /^group-[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
}
export function check(value: unknown, message = 'Invalid Space data', status = 400): asserts value {
  if (!value) throw new InputError(message, status);
}
type Rule = (value: unknown) => boolean;
const str: Rule = (v) => typeof v === 'string';
const id: Rule = (v) =>
  typeof v === 'string' && v.length > 0 && v.length <= 200 && !reserved.has(v);
const reserved = new Set(['__proto__', 'prototype', 'constructor', 'toString', 'valueOf']);
const bool: Rule = (v) => typeof v === 'boolean';
const num: Rule = (v) => typeof v === 'number' && Number.isFinite(v);
const one =
  (options: readonly string[]): Rule =>
  (v) =>
    typeof v === 'string' && options.includes(v);
function shape(
  required: Record<string, Rule>,
  optional: Record<string, Rule> = {},
  open = false
): Rule {
  const rules = { ...required, ...optional };
  return (v) =>
    isObject(v) &&
    Object.keys(required).every((k) => Object.hasOwn(v, k)) &&
    Object.entries(v).every(([k, item]) => (Object.hasOwn(rules, k) ? rules[k](item) : open));
}
function rows(rule: Rule): Rule {
  return (v) => {
    const seen = new Set<string>();
    return (
      Array.isArray(v) &&
      v.every((item) => {
        if (!rule(item) || seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
    );
  };
}
const size: Rule = (v) => typeof v === 'number' && v > 0 && v <= 100000;
const coordinate: Rule = (v) => typeof v === 'number' && Math.abs(v) <= 1000000;
const box = shape({ x: coordinate, y: coordinate, w: size, h: size }, { z: coordinate });
const settings = shape(
  {},
  {
    mode: one(['free', 'grid', 'compact']),
    locked: bool,
    snap: bool,
    minimap: bool,
    lines: one(['always', 'hover', 'selection', 'hidden']),
    spacing: (v) => typeof v === 'number' && v >= 0 && v <= 256,
    accent: str,
    background: str,
    radius: (v) => typeof v === 'number' && v >= 0 && v <= 256,
    privacy: bool,
    tracking: bool,
    wallpaper: (v) =>
      typeof v === 'string' &&
      v.length <= 120000 &&
      (!v || /^file:[a-f0-9-]{36}$/.test(v) || /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v)),
    opacity: (v) => typeof v === 'number' && v >= 0 && v <= 100,
    paper: str,
    font: str,
    glass: bool,
    autoLink: bool,
    privacyMode: bool,
    motion: bool,
    autoNote: bool,
    summaries: bool,
    hidePast: bool,
    reminder: str,
    shortcuts: (v) => Array.isArray(v) && v.every(str),
    templates: (v) =>
      Array.isArray(v) &&
      v.every(
        shape({
          name: str,
          cards: (c) =>
            Array.isArray(c) &&
            c.every(
              shape(
                { kind: one(kinds) },
                {
                  layout: shape({}, { free: box, grid: box, compact: box }),
                  color: str,
                  rotation: num,
                }
              )
            ),
        })
      ),
  }
);
export function validateBoard(board: unknown, shared: boolean): asserts board is Board {
  let count = 0;
  function visit(v: unknown, depth: number) {
    check(++count <= 100000 && depth <= 20, 'Space data is too complex');
    if (Array.isArray(v)) {
      check(v.length <= 10000);
      for (const item of v) visit(item, depth + 1);
    } else if (isObject(v)) {
      check(Object.getPrototypeOf(v) === Object.prototype);
      for (const [k, item] of Object.entries(v)) {
        check(
          k.length <= 256 &&
            !reserved.has(k) &&
            !(shared && ['ref', 'wallpaper', 'templates'].includes(k))
        );
        visit(item, depth + 1);
      }
    } else check(v === null || str(v) || bool(v) || num(v));
  }
  visit(board, 0);
  check(
    new TextEncoder().encode(JSON.stringify(board)).length <= 700000,
    'Space exceeds 700 KB',
    413
  );
  const entry = shape(
    { id, text: str },
    {
      done: bool,
      parent: str,
      due: str,
      priority: str,
      repeat: str,
      previous: str,
      anchor: (v) => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 31,
      assignment: str,
      assignee: str,
      category: str,
      detail: str,
      note: str,
      topic: str,
    },
    true
  );
  const sharedData = shape(
    {},
    { entries: rows(entry), paper: str, style: str, size: str, url: str, language: str, code: str },
    true
  );
  const card = shape(
    { id, kind: one(shared ? sharedKinds : kinds), title: str },
    {
      text: str,
      ref: str,
      topic: str,
      color: str,
      locked: bool,
      pinned: bool,
      collapsed: bool,
      rotation: num,
      group: str,
      archived: bool,
      layout: shape({}, { free: box, grid: box, compact: box }),
      data: shared ? sharedData : shape({}, { entries: rows(entry) }, true),
    }
  );
  check(
    shape({
      cards: rows(card),
      settings,
      edges: rows(shape({ id, from: id, to: id }, { label: str, color: str, arrow: bool })),
      topics: rows(
        shape(
          { id: (v) => id(v) && v !== 'all' && v !== '_' && v !== 'none', name: str },
          { description: str, color: str, icon: str, archived: bool, year: str, settings }
        )
      ),
      activity: rows(
        shape(
          { id, at: num, label: str },
          { card: str, topic: str, minutes: num, correct: num, total: num, lesson: str }
        )
      ),
    })(board),
    'Invalid board or unsupported card'
  );
  const value = board as Board;
  const ids = new Set(value.cards.map((c) => c.id));
  const topics = new Set(value.topics.map((t) => t.id));
  for (const edge of value.edges)
    check(ids.has(edge.from) && ids.has(edge.to) && edge.from !== edge.to, 'Invalid connection');
  for (const c of value.cards) {
    check(!c.topic || topics.has(c.topic), 'Missing topic');
    if (c.kind === 'tasks' && Array.isArray(c.data?.entries)) {
      const entries = new Map(c.data.entries.map((e) => [e.id, e]));
      for (const e of entries.values())
        if (e.parent)
          check(entries.has(e.parent) && !entries.get(e.parent).parent, 'Invalid subtask');
    }
  }
}
