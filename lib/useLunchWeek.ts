'use client';

import { useState, useSyncExternalStore } from 'react';

import { getWeek, lunchToday } from '@/lib/cache/lunch';
import { schoolMidnight } from '@/lib/event-series';
import { localDateKey } from '@/lib/schedule-utils';

function subscribe(onChange: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function schedule() {
    clearTimeout(timer);
    const tomorrow = new Date(lunchToday() + 'T12:00:00');
    tomorrow.setDate(tomorrow.getDate() + 1);
    timer = setTimeout(
      update,
      Math.max(100, Date.parse(schoolMidnight(localDateKey(tomorrow))) - Date.now() + 50)
    );
  }
  function update() {
    onChange();
    schedule();
  }
  schedule();
  document.addEventListener('visibilitychange', update);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', update);
  };
}

// Follow the school calendar until someone explicitly browses another week.
export function lunchWeekFor(today: string) {
  const weekday = (new Date(today + 'T12:00:00').getDay() + 6) % 7;
  const current = getWeek(0, today);
  const home = weekday >= 5 ? getWeek(1, today) : current;
  return { weekday, current, home };
}

export function useLunchWeek() {
  const today = useSyncExternalStore(subscribe, lunchToday, lunchToday);
  const [selected, setSelected] = useState<string | null>(null);
  const { weekday, current, home } = lunchWeekFor(today);
  const visible = selected ? getWeek(0, selected) : home;
  const offset = Math.round((visible.monday.getTime() - current.monday.getTime()) / 604800000);
  function moveWeek(delta: number) {
    setSelected((previous) => {
      if (!delta) return null;
      const next = getWeek(delta, previous ?? localDateKey(home.monday));
      return next.monday.getTime() === home.monday.getTime() ? null : localDateKey(next.monday);
    });
  }
  return {
    ...visible,
    today,
    weekday,
    offset,
    moveWeek,
    atHome: visible.monday.getTime() === home.monday.getTime(),
  };
}
