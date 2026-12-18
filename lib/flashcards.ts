import type { FlashCardPublic, FlashDeckPublic } from '@/app/api/lib/flashcardsDb';

export type Card = FlashCardPublic;
export type Deck = FlashDeckPublic;
export type Draft = Pick<Card, 'front' | 'back' | 'hint' | 'tags'>;
export const ratings = ['Again', 'Hard', 'Good', 'Easy'] as const;
export type Rating = (typeof ratings)[number];
const day = 86400000;

export function schedule(
  card: Pick<Card, 'interval' | 'easeFactor' | 'repetitions'>,
  rating: Rating,
  now: number
) {
  const { interval: previous, repetitions: n, easeFactor: ease } = card;
  const repetitions = rating === 'Again' ? 0 : n + 1;
  const easeFactor = Math.min(
    4,
    Math.max(1.3, ease + { Again: -0.2, Hard: -0.15, Good: 0, Easy: 0.15 }[rating])
  );
  const good = n === 0 ? 1 : n === 1 ? Math.max(6, previous + 1) : Math.round(previous * ease);
  const interval = Math.min(
    3650,
    {
      Again: 1,
      Hard: n === 0 ? 1 : Math.ceil(previous * 1.2),
      Good: good,
      Easy: Math.max(4, Math.ceil(good * 1.5)),
    }[rating]
  );
  return {
    repetitions,
    easeFactor,
    interval,
    lastReview: now,
    nextReview: now + (rating === 'Again' ? 600000 : interval * day),
  };
}

export type Progress = { due: number; mastered: number; starred: number; next: number | null };
export function progress(
  cards: Pick<Card, 'nextReview' | 'repetitions' | 'interval' | 'starred'>[],
  now: number
): Progress {
  const result: Progress = { due: 0, mastered: 0, starred: 0, next: null };
  for (const c of cards) {
    if (c.nextReview <= now) result.due++;
    if (c.repetitions >= 3 && c.interval >= 7) result.mastered++;
    if (c.starred) result.starred++;
    if (result.next === null || result.next > c.nextReview) result.next = c.nextReview;
  }
  return result;
}

export function shuffled<T>(items: T[]) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function parseImport(source: string): Draft[] {
  const text = source.trim();
  const data = /^[{[]/.test(text)
    ? JSON.parse(text)
    : text
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => {
          const [front, back, hint, ...extra] = line.split('\t');
          if (!back || extra.length)
            throw Error(
              'Use one row per card with tab-separated questions, answers and optional hints.'
            );
          return { front, back, hint };
        });
  const rows = Array.isArray(data) ? data : data?.cards;
  if (!Array.isArray(rows) || !rows.length || rows.length > 400)
    throw Error('Choose between 1 and 400 cards per import.');
  return rows.map((row, i) => {
    const { front, back, hint = '', tags = [] } = row ?? {};
    if (
      typeof front !== 'string' ||
      typeof back !== 'string' ||
      (!front.trim() && !back.trim()) ||
      front.length > 2000 ||
      back.length > 2000 ||
      typeof hint !== 'string' ||
      hint.length > 500 ||
      !Array.isArray(tags) ||
      tags.length > 10 ||
      tags.some((t) => typeof t !== 'string' || t.length > 40)
    )
      throw Error('Invalid text or tags on card ' + (i + 1));
    return { front: front.trim(), back: back.trim(), hint, tags };
  });
}
