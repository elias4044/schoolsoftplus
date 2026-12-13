import assert from 'node:assert/strict';
import { test } from 'node:test';

import { menuCalendar, menuDays, menuText } from '../app/(dashboard)/lunch/menu';
import { schoolDay } from '../lib/event-series';
import { localDateKey } from '../lib/schedule-utils';
import { lunchWeekFor } from '../lib/useLunchWeek';

test('Lunch switches at Saturday midnight in Stockholm and stays on the same week on Monday', () => {
  for (const [stamp, expected] of [
    ['2026-12-11T22:59:59Z', '2026-12-07'],
    ['2026-12-11T23:00:00Z', '2026-12-14'],
    ['2026-12-13T10:00:00Z', '2026-12-14'],
    ['2026-12-13T23:00:00Z', '2026-12-14'],
    ['2026-03-29T12:00:00Z', '2026-03-30'],
    ['2026-10-25T12:00:00Z', '2026-10-26'],
  ]) {
    assert.equal(localDateKey(lunchWeekFor(schoolDay(stamp)).home.monday), expected);
  }
});

test('Upcoming menus use ISO week years at New Year', () => {
  const { home } = lunchWeekFor('2025-12-27');
  assert.equal(home.week, 1);
  assert.equal(home.year, 2026);
  assert.equal(localDateKey(home.monday), '2025-12-29');
  assert.equal(lunchWeekFor('2026-12-26').home.week, 53);
  assert.equal(lunchWeekFor('2027-01-02').home.week, 1);
});

test('Menu exports follow the selected filter and keep missing days distinct', () => {
  const monday = new Date('2026-12-14T12:00:00');
  const data = [
    { dayId: 2, dishes: [{ dish: 'Fish' }] },
    {
      dayId: 1,
      dishes: [
        { dishType: 'Dagens', dish: 'Chicken' },
        { dishType: 'Vegetariskt', dish: 'Ärtsoppa, bröd; smör\r\n\r\n' + 'Ö'.repeat(50) },
      ],
    },
  ];
  const days = menuDays(monday, data, 'veg');
  assert.equal(days[0].meals.length, 2);
  assert.equal(days[1].empty, 'No veg option marked');
  assert.equal(days[2].empty, 'No menu listed');
  assert.ok(!menuText('Menu', days).includes('Chicken'));
  const ics = menuCalendar(days);
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 1);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261214'));
  assert.ok(ics.includes('Ärtsoppa\\, bröd\\; smör'));
  assert.ok(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75));
  assert.equal(menuDays(monday, data, 'all')[0].meals.length, 3);
});
