import { useEffect, useState } from 'react';

import { apiFetch } from '@/lib/api-client';
import { useCachedResource } from '@/lib/cache';
import {
  fetchSubjectCoursework,
  subjectCourseworkKey,
  type SubjectCoursework,
} from '@/lib/cache/subjects';
import type { Card as Flash } from '@/lib/flashcards';

import type { Activity, Board, Card } from './model';

export type Props = {
  board: Board;
  subjectId: string;
  topic: string;
  open: (id: string) => void;
  log: (event: Activity) => void;
  study: () => void;
};
type Task = SubjectCoursework['assignments'][number];
export type Material = { source: Card; text?: string; created?: number; cards?: Flash[] };
export const methods = ['Read', 'Flashcards', 'Quiz', 'Corrections'] as const;
export type Method = (typeof methods)[number];
export type Step = { method: Method; items: Material[]; seconds: number };
export const day = 86400000;
export const difficult = (c: Flash) =>
  !!c.lastReview && (c.easeFactor < 2.5 || c.repetitions === 0);
export const matches = (c: Card, t: Task) =>
  c.kind === 'assignment' &&
  c.ref === String(t.id) &&
  (c.data?.entityType ?? 'ASSIGNMENT') === t.entityType;
export const connected = (board: Board, a: Card, b: Card) =>
  a.id === b.id ||
  (!!a.topic && a.topic === b.topic) ||
  board.edges.some((e) => (e.from === a.id && e.to === b.id) || (e.from === b.id && e.to === a.id));
export function visible(board: Board, topic: string) {
  const archived = new Set(board.topics.filter((t) => t.archived).map((t) => t.id));
  return board.cards.filter(
    (c) => !c.archived && !archived.has(c.topic ?? '') && (!topic || topic === c.topic)
  );
}
export function useMaterials({ board, subjectId }: Props) {
  const coursework = useCachedResource(subjectCourseworkKey(subjectId), (force) =>
    fetchSubjectCoursework(subjectId, force)
  );
  const sources = visible(board, '').filter((c) =>
    ['note', 'deck', 'sticky', 'summary', 'formula', 'code', 'quiz'].includes(c.kind)
  );
  const key = JSON.stringify(sources.map((c) => [c.kind, c.ref, c.id]));
  const [revision, reload] = useState(0);
  const [data, set] = useState<{ key: string; items: Material[]; errors: number }>();
  const [now, clock] = useState(Date.now);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const refs = JSON.parse(key) as [string, string | null, string][];
    const items: Material[] = [];
    let errors = 0;
    async function worker() {
      while (refs.length && !signal.aborted) {
        const [kind, ref, id] = refs.shift()!;
        const source = { kind, id } as Card;
        try {
          if (kind === 'deck' && ref) {
            const { cards } = await apiFetch<{ cards: Flash[] }>(
              '/api/flashcards/' + encodeURIComponent(ref),
              { signal }
            );
            items.push({ source, cards });
          } else if (kind === 'note' && ref) {
            const { note } = await apiFetch<{
              note: { content: string; createdAt: number; status: string };
            }>('/api/notes/' + encodeURIComponent(ref), { signal });
            if (note.status !== 'archived')
              items.push({ source, text: note.content, created: note.createdAt });
          } else items.push({ source });
        } catch {
          errors++;
        }
      }
    }
    Promise.all(Array.from({ length: 4 }, worker)).then(() => {
      if (!signal.aborted) {
        set({ key, items, errors });
        clock(Date.now());
      }
    });
    const update = () => reload((v) => v + 1);
    window.addEventListener('focus', update);
    const timer = setInterval(() => clock(Date.now()), 60000);
    return () => {
      window.removeEventListener('focus', update);
      controller.abort();
      clearInterval(timer);
    };
  }, [key, revision]);
  const loaded = data?.key === key ? data : undefined;
  const items = sources.flatMap((source) => {
    if (source.kind === 'quiz' && Array.isArray(source.data?.entries)) {
      const cards: Flash[] = source.data.entries
        .filter((e) => e?.text?.trim() && e.detail?.trim())
        .map((e) => ({
          id: JSON.stringify([source.id, e.id]),
          deckId: '',
          front: e.text,
          back: e.detail,
          hint: '',
          tags: [],
          starred: false,
          repetitions: 0,
          easeFactor: 2.5,
          interval: 0,
          nextReview: now,
          lastReview: null,
          createdAt: 0,
          updatedAt: 0,
        }));
      return [{ source, cards, text: undefined }];
    }
    const m = loaded?.items.find((i) => i.source.id === source.id);
    return m ? [{ ...m, source, text: m.text ?? source.text }] : [];
  });
  const tasks = (coursework.data?.assignments ?? []).filter((t) => t.entityType === 'ASSIGNMENT');
  const upcoming = tasks
    .filter((t) => ['UPCOMING', 'ONGOING'].includes(t.status) && t.submissionStatus !== 'SUBMITTED')
    .sort((a, b) => Date.parse(a.endDate) - Date.parse(b.endDate));
  return {
    items,
    now,
    tasks,
    upcoming,
    loading: !loaded || coursework.loading,
    error: !!loaded?.errors || !!coursework.error,
    retry: () => {
      set(undefined);
      reload((v) => v + 1);
      coursework.refresh();
    },
  };
}

export function plan(
  board: Board,
  items: Material[],
  targets: Task[],
  now: number,
  minutes: number,
  enabled: readonly Method[],
  weak: boolean,
  overdue: boolean,
  difficulty: string
): Step[] {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) return [];
  const due = targets.map((t) => ({
    days: (Date.parse(t.endDate) - now) / day,
    links: visible(board, '').filter((c) => matches(c, t)),
  }));
  function priority(c: Card) {
    const last = history(board, c.topic ?? '').find((e) => e.card === c.id);
    const deadline = Math.max(
      0,
      ...due.map((d) =>
        d.links.some((l) => connected(board, l, c)) ? 40 + 30 / (1 + Math.max(0, d.days || 0)) : 0
      )
    );
    return (
      deadline +
      (last?.label.includes('Skipped') ? 30 : 0) +
      (last ? Math.min(14, (now - last.at) / day) : 14) +
      (weak && last?.total ? 20 * (1 - (last.correct ?? 0) / last.total) : 0)
    );
  }
  function weight(c: Flash) {
    return (
      (c.nextReview <= now ? 20 + Math.min(15, (now - c.nextReview) / day) : 0) +
      (weak && difficult(c) ? 25 : 0) +
      (difficulty === 'Challenge' && difficult(c)
        ? 30
        : difficulty === 'Gentle' && !difficult(c)
          ? 25
          : 0)
    );
  }
  const seen = new Set<string>();
  const sorted = items
    .map((m) => ({ ...m, priority: priority(m.source) }))
    .sort((a, b) => b.priority - a.priority)
    .filter((m) => {
      const key = m.source.kind + ':' + (m.source.ref || m.source.id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const reads = sorted.filter((m) => m.text?.trim());
  const decks = sorted
    .flatMap((m) =>
      (m.cards ?? [])
        .filter(
          (c) => c.front.trim() && c.back.trim() && (overdue || !c.lastReview || c.nextReview > now)
        )
        .map((c) => ({ ...m, cards: [c], priority: m.priority + weight(c) }))
    )
    .sort((a, b) => b.priority - a.priority);
  const selected = methods.filter(
    (m) =>
      enabled.includes(m) &&
      (m === 'Read'
        ? reads.length
        : m === 'Corrections'
          ? decks.length && enabled.some((x) => x === 'Flashcards' || x === 'Quiz')
          : decks.length)
  );
  const weights: number[] = selected.map((m) => (m === 'Read' || m === 'Corrections' ? 1 : 2));
  let left = minutes * 60;
  let used = 0;
  return selected.map((method, i) => {
    const seconds = Math.round((left * weights[i]) / weights.slice(i).reduce((a, b) => a + b));
    left -= seconds;
    const count = Math.ceil(
      seconds / (method === 'Read' ? 180 : difficulty === 'Gentle' ? 60 : 30)
    );
    const pool = method === 'Read' ? reads : [...decks.slice(used), ...decks.slice(0, used)];
    if (method === 'Flashcards') used = Math.min(count, decks.length);
    return {
      method,
      seconds,
      items: method === 'Corrections' ? [] : pool.slice(0, count),
    };
  });
}

export function history(board: Board, topic: string) {
  return board.activity
    .filter((e) => e.lesson?.startsWith('study-') && (!topic || topic === e.topic))
    .sort((a, b) => b.at - a.at);
}
export function sessions(events: Activity[]) {
  const groups = new Map<string, Activity>();
  for (const event of events) {
    const id = event.lesson!;
    const group = groups.get(id) ?? {
      id,
      at: event.at,
      label: '',
      minutes: 0,
      total: 0,
      correct: 0,
    };
    group.minutes = (group.minutes ?? 0) + (event.minutes ?? 0);
    group.total = (group.total ?? 0) + (event.total ?? 0);
    group.correct = (group.correct ?? 0) + (event.correct ?? 0);
    group.label = [...new Set([event.label, ...group.label.split(' · ').filter(Boolean)])].join(
      ' · '
    );
    groups.set(id, group);
  }
  return [...groups.values()];
}
