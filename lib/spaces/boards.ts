import { emptyBoard, kinds, uid, type Board, type Card, type Kind, type Topic } from './model';

export const titles: Record<Kind, string> = {
  sticky: 'Sticky note',
  note: 'Notebook',
  deck: 'Flashcards',
  assignment: 'Coursework',
  tasks: 'Tasks',
  results: 'Recent results',
  countdown: 'Countdown',
  whiteboard: 'Whiteboard',
  resource: 'Bookmarks',
  file: 'File',
  calculator: 'Calculator',
  formula: 'Formula sheet',
  history: 'Lesson history',
  timer: 'Focus timer',
  actions: 'Quick actions',
  timeline: 'Timeline',
  code: 'Code snippet',
  map: 'Map',
  quiz: 'Practice questions',
  summary: 'Lesson summary',
};
export const shareable: Kind[] = [
  'sticky',
  'tasks',
  'countdown',
  'resource',
  'timeline',
  'code',
  'formula',
  'summary',
  'quiz',
];
export function makeCard(kind: Kind, patch: Partial<Card> = {}): Card {
  return { id: uid(), kind, title: titles[kind], ...patch };
}
export function starter(
  shared: boolean,
  legacy?: {
    list?: boolean;
    compact?: boolean;
    hideResults?: boolean;
    hideTimer?: boolean;
    active?: boolean;
  }
): Board {
  const board = emptyBoard();
  board.settings = {
    ...(legacy?.compact || legacy?.list ? { mode: 'compact' } : {}),
    hidePast: legacy?.active ?? true,
  };
  board.cards = (
    shared
      ? ['sticky', 'tasks', 'resource']
      : ([
          'sticky',
          'tasks',
          ...(!legacy?.hideResults ? ['results'] : []),
          ...(!legacy?.hideTimer ? ['timer'] : []),
          'history',
        ] as Kind[])
  ).map((k) => makeCard(k as Kind, { id: 'starter:' + k }));
  return board;
}
export function mergeVisible(b: Board, shown: Card[], cards: Card[], edges: Board['edges']): Board {
  const ids = new Set(shown.map((c) => c.id));
  const next = new Set(cards.map((c) => c.id));
  const remaining = b.cards.filter((c) => !ids.has(c.id) && !next.has(c.id));
  const removed = shown.filter((c) => !next.has(c.id)).map((c) => ({ ...c, archived: true }));
  return {
    ...b,
    cards: [...cards, ...remaining, ...removed],
    edges: [
      ...b.edges.filter(
        (e) => (!next.has(e.from) || !next.has(e.to)) && !edges.some((t) => t.id === e.id)
      ),
      ...edges,
    ],
  };
}
export function cloneTopic(board: Board, source: Topic) {
  const topic = { ...source, id: uid(), name: source.name + ' copy', archived: false };
  const cards = board.cards.filter((c) => !c.archived && c.topic === source.id);
  const keys = new Map(cards.map((c) => [c.id, uid()]));
  return {
    ...board,
    topics: [...board.topics, topic],
    cards: [
      ...board.cards,
      ...cards.map((c) => ({
        ...c,
        id: keys.get(c.id)!,
        group: undefined,
        topic: topic.id,
        data:
          c.data && typeof c.data.related === 'string'
            ? { ...c.data, related: keys.get(c.data.related) }
            : c.data,
      })),
    ],
    edges: [
      ...board.edges,
      ...board.edges
        .filter((e) => keys.has(e.from) && keys.has(e.to))
        .map((e) => ({ ...e, id: uid(), from: keys.get(e.from)!, to: keys.get(e.to)! })),
    ],
  };
}
export const templates: Record<string, Kind[]> = {
  Mathematics: ['calculator', 'formula', 'tasks', 'whiteboard', 'assignment', 'sticky'],
  Languages: ['deck', 'formula', 'note', 'resource', 'quiz'],
  Science: ['whiteboard', 'formula', 'note', 'assignment', 'countdown'],
  History: ['timeline', 'resource', 'note', 'quiz'],
  Geography: ['map', 'resource', 'formula', 'note', 'deck'],
  Programming: ['code', 'resource', 'tasks', 'note'],
  General: ['note', 'assignment', 'results', 'resource', 'actions'],
  Minimal: [],
};
export type Blueprint = {
  name: string;
  cards: Pick<Card, 'kind' | 'layout' | 'color' | 'rotation'>[];
};
export function blueprint(name: string, cards: Card[]): Blueprint {
  return {
    name,
    cards: cards.map(({ kind, layout, color, rotation }) => ({ kind, layout, color, rotation })),
  };
}
export function parseTemplate(input: unknown): Blueprint {
  const t = input as Blueprint;
  if (!t || typeof t.name !== 'string' || !Array.isArray(t.cards) || t.cards.length > 300)
    throw Error('Invalid template');
  return {
    name: t.name.slice(0, 80),
    cards: t.cards.map(({ kind, layout, color, rotation }) => {
      if (!kinds.includes(kind)) throw Error('Unknown widget');
      const safe: Card['layout'] = {};
      for (const mode of ['grid', 'free', 'compact'] as const) {
        const b = layout?.[mode];
        if (
          b &&
          [b.x, b.y, b.w, b.h].every((v) => Number.isFinite(v) && Math.abs(v) < 100000) &&
          b.w > 0 &&
          b.h > 0
        )
          safe[mode] = { x: b.x, y: b.y, w: b.w, h: b.h };
      }
      return {
        kind,
        layout: safe,
        color: typeof color === 'string' && /^#[a-f0-9]{6}$/i.test(color) ? color : undefined,
        rotation: Number.isFinite(rotation) ? rotation : undefined,
      };
    }),
  };
}
export function download(name: string, data: unknown) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = name + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
