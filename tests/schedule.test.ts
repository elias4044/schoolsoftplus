import assert from 'node:assert/strict';
import { test } from 'node:test';

import { schedulePreview } from '../lib/cache/schedule';
import { buildCalendarDay, lessonCalendarItem, scheduleStatus } from '../lib/schedule-calendar';
import { isCancelled, mapScheduleEvent } from '../lib/schedule-utils';

const slot = {
  eventId: 1,
  category: 'lesson',
  name: 'Science',
  startDate: '2026-12-16T10:00',
  endDate: '2026-12-16T11:00',
};
const marked = {
  ...slot,
  status: 2,
  description: 'Lab activity',
  studentLessonStatus: {
    lessonId: 1,
    name: 'Present',
    status: 54,
    statusType: 1,
    absence: 0,
    reason: 'Deviation',
    comment: 'Example',
  },
};

test('SchoolSoft label wins over a deviation code and zero minutes is preserved', () => {
  const lesson = mapScheduleEvent(marked)!;
  const item = lessonCalendarItem(lesson);
  assert.deepEqual(item.attendance, {
    name: 'Present',
    reason: 'Deviation',
    comment: 'Example',
    absence: 0,
  });
  assert.equal(item.lessonDescription, 'Lab activity');
  assert.equal(mapScheduleEvent(marked, false)?.attendance, undefined);
  const preview = schedulePreview([lesson])[0];
  assert.ok(!('attendance' in preview) && !('description' in preview));
});

test('missing, malformed and mismatched records never imply absence', () => {
  for (const studentLessonStatus of [null, {}, { name: '  ' }, { lessonId: 2, name: 'Absent' }]) {
    const item = lessonCalendarItem(
      mapScheduleEvent({ ...slot, status: -1, studentLessonStatus })!
    );
    assert.equal(item.attendance, undefined);
    assert.equal(item.cancelled, false);
  }
});

test('cancellation overrides stale attendance and preserves parallel lessons', () => {
  const cancelled = mapScheduleEvent({ ...marked, status: 3 })!;
  const active = mapScheduleEvent({ ...slot, eventId: 2, status: -1 })!;
  assert.ok(isCancelled(cancelled));
  assert.equal(isCancelled({ ...cancelled, category: 'event' }), false);
  const day = buildCalendarDay([cancelled, active].map(lessonCalendarItem), active.date);
  assert.deepEqual(
    day.slots[0].items.map((item) => item.cancelled),
    [true, false]
  );
  assert.equal(day.slots[0].items[0].attendance, undefined);
  assert.equal(schedulePreview([cancelled])[0].status, 3);
});

test('overview keeps groups and presence in details but shows exceptions', () => {
  const item = lessonCalendarItem(
    mapScheduleEvent({ ...marked, room: '101', teacher: 'Teacher', teachingGroup: 'Group A' })!
  );
  assert.equal(item.detail, '101 · Teacher');
  assert.equal(item.teachingGroup, 'Group A');
  assert.equal(scheduleStatus(item), undefined);
  assert.equal(item.attendance?.name, 'Present');
  assert.equal(
    scheduleStatus({ ...item, attendance: { name: 'Present', absence: 12 } }),
    '12 min absent'
  );
  assert.equal(scheduleStatus({ ...item, attendance: { name: 'Absent' } }), 'Absent');
  assert.equal(scheduleStatus({ ...item, attendance: { name: 'Late' } }), 'Late');
  assert.equal(scheduleStatus({ ...item, cancelled: true }), 'Cancelled');
});
