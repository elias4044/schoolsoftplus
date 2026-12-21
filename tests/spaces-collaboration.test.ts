import assert from 'node:assert/strict';
import { test } from 'node:test';

import { applyChanges, changes } from '../lib/spaces/changes';
import { mergeBoards } from '../lib/spaces/merge';
import { emptyBoard, uid } from '../lib/spaces/model';
import { isGroup, sharedKinds, validateBoard } from '../lib/spaces/validation';

const card = { id: 'a', kind: 'sticky' as const, title: 'Example' };
const board = { ...emptyBoard(), cards: [card] };
test('group identifiers are single document IDs', () => {
  assert.ok(isGroup('group-' + uid()));
  assert.ok(!isGroup('group-../1'));
});
test('private and shared card boundaries', () => {
  for (const kind of sharedKinds)
    validateBoard(
      {
        ...board,
        cards: [
          { ...card, kind, data: { entries: [{ id: 'one', text: 'Question', detail: 'Answer' }] } },
        ],
      },
      true
    );
  for (const extra of [
    { kind: 'results' },
    { kind: 'deck' },
    { ref: 'note' },
    { data: { nested: { ref: 'secret' } } },
  ]) {
    const value = { ...board, cards: [{ ...card, ...extra }] };
    validateBoard(value, false);
    assert.throws(() => validateBoard(value, true));
  }
});
test('backgrounds are embedded only on personal boards', () => {
  const custom = { ...board, settings: { wallpaper: 'data:image/jpeg;base64,AAAA' } };
  validateBoard(custom, false);
  assert.throws(() => validateBoard(custom, true));
  assert.throws(() =>
    validateBoard({ ...board, settings: { wallpaper: 'https://example.org' } }, false)
  );
});
test('bounded JSON and valid rendered values', () => {
  assert.throws(() =>
    validateBoard({ ...board, settings: { custom: [null, 1, false, { a: 'yes' }] } }, true)
  );
  for (const extra of [
    { title: {} },
    { layout: { free: { x: 1 } } },
    { data: { entries: [{ id: 'a', text: 'question', detail: {} }] } },
    { data: JSON.parse('{"__proto__":{}}') },
    { data: { n: Infinity } },
    { text: '🙂'.repeat(180000) },
  ]) {
    assert.throws(() => validateBoard({ ...board, cards: [{ ...card, ...extra }] }, true));
  }
  assert.throws(() => validateBoard({ ...board, cards: [card, card] }, true));
});

test('shared edits send only modified objects and reject unknown or duplicate IDs', () => {
  const next = { ...board, cards: [{ ...card, text: 'new' }] };
  const patch = changes(board, next);
  assert.deepEqual(patch, { cards: next.cards });
  assert.deepEqual(applyChanges(board, patch), next);
  assert.equal(changes(board, emptyBoard()), null);
  for (const bad of [
    { cards: [card, card] },
    { cards: [{ id: 'missing' }] },
    { settings: {} },
    { cards: [null] },
    {},
  ])
    assert.equal(applyChanges(board, bad), null);
});
test('independent edits combine across objects, properties and nested checklist entries', () => {
  const base = {
    ...board,
    cards: [
      {
        ...card,
        data: {
          entries: [
            { id: 'a', text: 'a' },
            { id: 'b', text: 'b' },
          ],
        },
      },
    ],
  };
  const left = structuredClone(base),
    right = structuredClone(base);
  left.cards[0].title = 'Left';
  left.cards[0].data.entries[0].text = 'Local';
  right.cards[0].data.entries[1].text = 'Remote';
  right.cards.push({ ...right.cards[0], id: 'other' });
  const { board: merged, conflict } = mergeBoards(base, left, right);
  assert.equal(conflict, false);
  assert.equal(merged.cards.length, 2);
  assert.equal(merged.cards[0].title, 'Left');
  assert.deepEqual(merged.cards[0].data?.entries, [
    { id: 'a', text: 'Local' },
    { id: 'b', text: 'Remote' },
  ]);
});
test('conflicts retain unrelated remote edits and flag deleted objects', () => {
  const mine = { ...board, cards: [{ ...card, text: 'mine' }] };
  const theirs = { ...board, cards: [{ ...card, text: 'theirs', title: 'New' }] };
  const merged = mergeBoards(board, mine, theirs);
  assert.ok(merged.conflict);
  assert.deepEqual(merged.board.cards, [{ ...card, title: 'New', text: 'mine' }]);
  assert.ok(mergeBoards(board, mine, emptyBoard()).conflict);
  assert.equal(mergeBoards(board, mine, mine).conflict, false);
});

test('private board integrity checks cover invalid tasks, links, layout and reserved topics', () => {
  for (const entries of [
    [null],
    [{ id: 'item', text: 'Task', parent: 'missing' }],
    [{ id: 'cycle', text: 'Task', parent: 'cycle' }],
  ]) {
    assert.throws(() =>
      validateBoard({ ...board, cards: [{ ...card, kind: 'tasks', data: { entries } }] }, false)
    );
  }
  for (const invalid of [
    { topics: [{ id: 'all', name: 'All' }] },
    { edges: [{ id: 'edge', from: 'a', to: 'missing' }] },
    { cards: [{ ...card, topic: 'missing' }] },
    { cards: [{ ...card, layout: { free: { x: 1e90, y: 0, w: 1, h: 1 } } }] },
  ])
    assert.throws(() => validateBoard({ ...board, ...invalid }, false));
});
