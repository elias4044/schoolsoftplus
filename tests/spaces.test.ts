import assert from 'node:assert/strict';
import { test } from 'node:test';

import { validate } from '../app/api/spaces/files/validation';
import {
  blueprint,
  cloneTopic,
  makeCard,
  mergeVisible,
  parseTemplate,
  starter,
} from '../lib/spaces/boards';
import { clock, current, meetingKey, meetings, resolveSubject } from '../lib/spaces/lessons';
import { emptyBoard, uid } from '../lib/spaces/model';
import { validateBoard } from '../lib/spaces/validation';

const a = {
  eventId: 1,
  name: 'English',
  teachingGroup: '9A',
  date: '2026-12-18',
  start: '09:00',
  end: '10:00',
};
const b = { ...a, eventId: 2, start: '09:30', end: '10:30' };
const s = { id: 1, subject: 'english', teachers: [], color: 'blue' };
test('skip cancellations and events, resolve overlaps, use Stockholm time and stop at end', () => {
  const rows = meetings([
    b,
    { ...a, status: 3 },
    { ...a, allDay: true },
    { ...a, category: 'event' },
    a,
  ]);
  assert.deepEqual(rows, [a, b]);
  assert.equal(current(rows, new Date('2026-12-18T08:45:00Z')), a);
  assert.equal(current(rows, new Date('2026-12-18T09:00:00Z')), b);
  assert.equal(clock(b, new Date('2026-12-18T09:00:00Z')).end, 30);
  assert.equal(current(rows, new Date('2026-12-18T09:30:00Z')), undefined);
  assert.equal(current(rows, new Date(2026, 11, 20)), undefined);
});
test('explicit lesson overrides separate groups, duplicate subject names stay unresolved', () => {
  assert.equal(resolveSubject(a, [s], {}), s);
  const subjects = [s, { ...s, id: 2 }];
  const links = { [meetingKey(a)]: '2' };
  assert.equal(resolveSubject(a, subjects, links)?.id, 2);
  assert.equal(resolveSubject({ ...a, teachingGroup: '9B' }, subjects, links), undefined);
  assert.equal(resolveSubject(a, [s], links), s);
  assert.equal(resolveSubject(a, [s], links, 'manual'), undefined);
});
test('canvas updates preserve hidden cards and links across topic filters', () => {
  const x = makeCard('sticky', { text: 'Chapter 4' }),
    y = makeCard('tasks'),
    z = makeCard('deck');
  const edge = { id: uid(), from: y.id, to: z.id, label: 'requires' };
  const result = mergeVisible(
    { ...emptyBoard(), cards: [x, y, z], edges: [edge] },
    [x, y],
    [y],
    []
  );
  assert.equal(result.cards.find((c) => c.id === x.id)?.archived, true);
  assert.equal(
    result.cards.find((c) => c.id === z.id),
    z
  );
  assert.deepEqual(result.edges, [edge]);
  validateBoard(result, false);
});
test('templates retain placement only and refuse unrecognized widgets', () => {
  const item = makeCard('note', {
    ref: 'secret',
    text: 'private',
    layout: { free: { x: -2, y: 3, w: 202, h: 204 } },
  });
  const copy = parseTemplate(JSON.parse(JSON.stringify(blueprint('Revision', [item]))));
  assert.deepEqual(copy.cards[0].layout, item.layout);
  assert.ok(!JSON.stringify(copy).includes('secret') && !JSON.stringify(copy).includes('private'));
  assert.throws(() => parseTemplate({ name: 'Unsafe', cards: [{ kind: 'unknown' }] }));
});
test('topic copies get fresh IDs and independent edges', () => {
  const t = { name: 'Genetics', id: uid() };
  const x = makeCard('sticky', { topic: t.id }),
    y = makeCard('formula', { topic: t.id });
  const board = cloneTopic(
    {
      ...emptyBoard(),
      topics: [t],
      cards: [x, y],
      edges: [{ from: x.id, to: y.id, id: uid(), label: 'Study material' }],
    },
    t
  );
  assert.equal(board.edges[1].from, board.cards[2].id);
  assert.notEqual(board.cards[2].topic, t.id);
  validateBoard(JSON.parse(JSON.stringify(board)), false);
});
test('shared starter is private-data free and 500 card layouts round-trip', () => {
  validateBoard(starter(true), true);
  const large = {
    ...starter(false),
    cards: Array.from({ length: 500 }, (_, i) => makeCard('sticky', { text: String(i) })),
  };
  validateBoard(JSON.parse(JSON.stringify(large)), false);
});
test('file validation rejects renamed executable content and traversal', () => {
  assert.equal(validate('../name.txt', Buffer.from('abc')), null);
  assert.equal(validate('file.pdf', Buffer.from('MZ')), null);
  assert.equal(validate('file.txt', Buffer.from('Övning')), 'text/plain');
});

test('smart subject matching uses aliases, group codes and the supplied subject', () => {
  const math = { ...s, id: 2, subject: 'Mathematics' };
  const chemistry = { ...s, id: 3, subject: 'Kemi' };
  const spanish = { ...s, id: 4, subject: 'Moderna språk – Spanska' };
  const list = [s, math, chemistry, spanish];
  assert.equal(resolveSubject({ name: 'PE' }, [{ ...s, subject: 'Idrott och hälsa' }], {})?.id, 1);
  assert.equal(
    resolveSubject({ name: 'HKK' }, [{ ...s, subject: 'Hem- och konsumentkunskap' }], {})?.id,
    1
  );
  assert.equal(resolveSubject({ name: 'Ma 9B' }, list, {}), math);
  assert.equal(resolveSubject({ name: 'Matematik (åk 9)' }, list, {}), math);
  assert.equal(resolveSubject({ name: 'Lab', teachingGroup: '9A-KE' }, list, {}), chemistry);
  assert.equal(resolveSubject({ name: 'Lab', subject: 'Chemistry' }, list, {}), chemistry);
  assert.equal(resolveSubject({ name: 'Spanish' }, list, {}), spanish);
  assert.equal(resolveSubject({ name: 'Music' }, list, {}), undefined);
  assert.equal(resolveSubject({ name: 'Math / English' }, list, {}), undefined);
});
test('matching mode, explicit opt out, and distinct group suffixes', () => {
  const m = { name: 'Engelska', teachingGroup: '9B' };
  assert.equal(resolveSubject(m, [s], {}, 'exact'), undefined);
  assert.equal(resolveSubject(a, [s], {}, 'manual'), undefined);
  assert.equal(resolveSubject(m, [s], { [meetingKey(m)]: 'none' }), undefined);
  assert.equal(resolveSubject(m, [s], { [meetingKey(m)]: '1' }, 'manual'), s);
  const classes = [
    { ...s, subject: 'English 9A' },
    { ...s, id: 2, subject: 'English 9B' },
  ];
  assert.equal(resolveSubject(m, classes, {}), classes[1]);
  assert.equal(resolveSubject({ name: 'Engelska' }, classes, {}), undefined);
});

test('image size guard handles extreme dimensions and truncated headers', () => {
  const header = Buffer.from([
    255, 216, 255, 192, 0, 11, 8, 255, 255, 255, 255, 1, 1, 17, 0, 255, 217,
  ]);
  assert.equal(validate('large.jpg', header), null);
  for (let i = 0; i < header.length; i++)
    assert.equal(validate('short.jpg', header.subarray(0, i)), null);
  const png = Buffer.alloc(45);
  png.write('89504e470d0a1a0a0000000d49484452', 'hex');
  png.writeUInt32BE(10000, 16);
  png.writeUInt32BE(10000, 20);
  png.write('IEND', 37);
  assert.equal(validate('large.png', png), null);
});
