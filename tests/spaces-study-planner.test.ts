import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Card as Flash } from '../lib/flashcards';
import { emptyBoard, type Card } from '../lib/spaces/model';
import { history, methods, plan, sessions, visible } from '../lib/spaces/study';

const note: Card = { id: 'n', title: 'Genetics', kind: 'note', topic: 'dna' };
const deck: Card = { id: 'd', title: 'Vocabulary', kind: 'deck' };
const flash = (id: string, nextReview: number, easeFactor: number) =>
  ({
    id,
    nextReview,
    easeFactor,
    lastReview: 10,
    repetitions: 1,
    front: id,
    back: 'answer',
  }) as Flash;
const materials = [
  { source: note, text: 'RNA' },
  { source: deck, cards: [flash('easy', 500, 3), flash('hard', 50, 2)] },
];
test('budget, spaced repetition, exclusions and independent quiz', () => {
  const steps = plan(emptyBoard(), materials, [], 100, 30, methods, true, true, 'Balanced');
  assert.deepEqual(
    steps.map((s) => s.seconds),
    [300, 600, 600, 300]
  );
  assert.equal(steps[1].items[0].cards?.[0].id, 'hard');
  const quiz = plan(emptyBoard(), materials, [], 100, 1, ['Quiz'], true, false, 'Gentle');
  assert.equal(quiz[0].items[0].cards?.[0].id, 'easy');
  assert.equal(quiz[0].seconds, 60);
  assert.deepEqual(plan(emptyBoard(), materials, [], 100, 0, methods, true, true, 'Balanced'), []);
});
test('deadline links and incomplete activities change reading order', () => {
  const board = emptyBoard();
  const other = { ...note, id: 'o', topic: 'other' };
  board.cards = [
    other,
    note,
    { kind: 'assignment', id: 'a', ref: '4', topic: 'dna', title: 'Exam' },
  ];
  const items = [{ source: other, text: 'other' }, ...materials];
  const task = { id: 4, entityType: 'ASSIGNMENT', endDate: '2026-03-01' } as Parameters<
    typeof plan
  >[2][number];
  assert.equal(
    plan(board, items, [task], 100, 1, ['Read'], true, true, 'Balanced')[0].items[0].source.id,
    'n'
  );
  board.activity = [
    { id: 's', at: 100, label: 'Skipped Read', card: 'n', topic: 'dna', lesson: 'study-one' },
  ];
  assert.equal(
    plan(board, items, [], 100, 1, ['Read'], true, true, 'Balanced')[0].items[0].source.id,
    'n'
  );
  board.topics = [{ id: 'dna', name: 'DNA', archived: true }];
  assert.deepEqual(visible(board, ''), [other]);
});
test('history excludes unrelated lessons and groups per session', () => {
  const board = emptyBoard();
  const e = {
    id: '1',
    at: 10,
    label: 'Quiz',
    topic: 'dna',
    lesson: 'study-x',
    minutes: 0.5,
    total: 1,
    correct: 1,
  };
  board.activity = [
    e,
    { ...e, id: '2', correct: 0 },
    { ...e, id: '3', lesson: 'math' },
    { ...e, id: '4', topic: 'other' },
  ];
  const rows = sessions(history(board, 'dna'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].minutes, 1);
  assert.equal(rows[0].correct, 1);
  assert.equal(rows[0].total, 2);
});
