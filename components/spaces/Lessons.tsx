'use client';

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { Clock3, MapPin } from 'lucide-react';

import { useCachedResource } from '@/lib/cache';
import { fetchSchedule, scheduleKey } from '@/lib/cache/schedule';
import { fetchSubjects, SUBJECTS_KEY } from '@/lib/cache/subjects';
import { isoWeek, type Lesson } from '@/lib/schedule-utils';
import {
  clock,
  meetingKey,
  meetings,
  resolveSubject,
  schoolTime,
  subjectOptions,
  type MatchMode,
} from '@/lib/spaces/lessons';
import { local, readLocal } from '@/lib/spaces/sync';
import { Button } from '@/components/ui/button';
import { Choice } from '@/app/(dashboard)/flashcards/controls';

import { Meter } from './Controls';
import Related from './Related';

function listen(fn: () => void) {
  window.addEventListener('spaces-links', fn);
  window.addEventListener('storage', fn);
  return () => {
    window.removeEventListener('spaces-links', fn);
    window.removeEventListener('storage', fn);
  };
}
function useLinks() {
  const raw = useSyncExternalStore(
    listen,
    () => JSON.stringify(readLocal<Record<string, string>>('v1:lessons', {})),
    () => '{}'
  );
  return JSON.parse(raw) as Record<string, string>;
}
function useMatchMode() {
  return useSyncExternalStore(
    listen,
    () => readLocal<MatchMode>('matchMode', 'smart'),
    () => 'smart' as const
  );
}
export function MatchingSettings() {
  const mode = useMatchMode();
  const [failed, setFailed] = useState(false);
  return (
    <section className="bg-muted/50 space-y-2 rounded-2xl p-3">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="mr-auto text-sm">Subject matching</strong>
        <Choice
          label="Subject matching"
          value={mode}
          options={{ smart: 'Smart matching', exact: 'Exact name only', manual: 'Manual only' }}
          change={(value) => {
            setFailed(!local('matchMode', value));
            window.dispatchEvent(new Event('spaces-links'));
          }}
        />
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {mode === 'smart'
          ? 'Uses subject names, English and Swedish abbreviations and teaching groups. Ties stay unlinked.'
          : mode === 'exact'
            ? 'Only unique subject names are matched automatically.'
            : 'Only links you choose are used.'}{' '}
        Your choices apply to recurring lessons in the same group on this device.
      </p>
      {failed && <p role="alert">Could not save this preference.</p>}
    </section>
  );
}
export function useLessons(offset = 0) {
  const [now, set] = useState(() => new Date());
  const day = new Date(schoolTime(now).day + 'T12:00');
  day.setDate(day.getDate() + offset * 7);
  const week = isoWeek(day);
  const links = useLinks();
  const mode = useMatchMode();
  const catalog = useCachedResource(SUBJECTS_KEY, fetchSubjects);
  const schedule = useCachedResource(scheduleKey(week), (force) =>
    fetchSchedule(week, undefined, force ? 0 : 60000)
  );
  const refresh = schedule.refresh;
  useEffect(() => {
    const t = setInterval(() => set(new Date()), 15000);
    const r = setInterval(() => {
      if (!document.hidden) refresh();
    }, 180000);
    return () => {
      clearInterval(t);
      clearInterval(r);
    };
  }, [refresh]);
  const rows = useMemo(() => meetings(schedule.data ?? []), [schedule.data]);

  const subjects = catalog.data ?? [];
  const match = (lesson?: Lesson) =>
    lesson ? String(resolveSubject(lesson, subjects, links, mode)?.id ?? '') : '';
  const next = rows.find((l) => clock(l, now).end > 0 && match(l));
  return { now, rows, next, subjects, match, schedule, catalog, week };
}
export function LessonLink({
  name,
  teachingGroup,
  subjectHint,
  inline = false,
}: {
  name: string;
  teachingGroup?: string;
  subjectHint?: string;
  inline?: boolean;
}) {
  const { data } = useCachedResource(SUBJECTS_KEY, fetchSubjects);
  const links = useLinks();
  const [failed, set] = useState(false);
  const lesson = { name, teachingGroup, subject: subjectHint };
  const key = meetingKey(lesson);
  const mode = useMatchMode();
  const subject = resolveSubject(lesson, data ?? [], links, mode);
  const auto = resolveSubject(lesson, data ?? [], {}, mode);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <div className="min-w-0 flex-1 basis-36">
        <Choice
          label={'Link ' + name + ' to Space'}
          value={
            links[key] && subject && String(subject.id) !== links[key]
              ? 'auto'
              : (links[key] ?? 'auto')
          }
          options={{
            auto: auto
              ? 'Auto · ' + auto.subject
              : mode === 'manual'
                ? 'No manual link'
                : 'Choose a subject',
            none: 'Keep unlinked',
            ...(links[key] && !subject && links[key] !== 'none'
              ? { [links[key]]: 'Unavailable subject — choose again' }
              : {}),
            ...subjectOptions(data ?? []),
          }}
          change={(id) => {
            const next = { ...links };
            if (id === 'auto') delete next[key];
            else next[key] = id;
            set(!local('v1:lessons', next));
            window.dispatchEvent(new Event('spaces-links'));
          }}
        />
      </div>
      {failed && <span role="alert">Storage unavailable</span>}
      {!inline && subject && <Related subjectId={String(subject.id)} />}
    </div>
  );
}
export function LessonBar({ lesson, now }: { lesson: Lesson; now: Date }) {
  const { start, end, duration, live } = clock(lesson, now);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
      <strong className="bg-brand-dim text-brand-strong inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold tabular-nums">
        <Clock3 size={14} />
        {live
          ? end + ' min left'
          : end <= 0
            ? 'Lesson ended'
            : start < 90
              ? 'In ' + start + ' min'
              : new Date(lesson.date + 'T12:00:00').toLocaleDateString(undefined, {
                  day: 'numeric',
                  month: 'short',
                })}
      </strong>
      <span className="font-medium wrap-break-word">
        {lesson.name}{' '}
        <span className="text-muted-foreground ml-1 text-xs tabular-nums">
          {lesson.start}–{lesson.end}
        </span>
      </span>
      {(lesson.room || lesson.teacher) && (
        <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
          {lesson.room && <MapPin size={13} />}
          {[lesson.room, lesson.teacher].filter(Boolean).join(' · ')}
        </span>
      )}
      {live && (
        <Meter
          className="accent-brand h-1.5 w-28"
          aria-label="Lesson progress"
          max={duration}
          value={-start}
        />
      )}
    </div>
  );
}
export function CurrentSpace() {
  const { next, match, now, subjects } = useLessons();
  const matched = match(next);
  const id = matched || readLocal('recentSubject', '');
  const name = subjects.find((s) => String(s.id) === id)?.subject;
  return (
    <div className="grid gap-2 p-2">
      <Link className="text-lg font-semibold" href={id ? '/spaces?subject=' + id : '/spaces'}>
        {name ?? 'Spaces'} ↗
      </Link>
      {next && matched && <LessonBar lesson={next} now={now} />}
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link href="/spaces?resume=1">Continue working</Link>
        </Button>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => window.dispatchEvent(new CustomEvent('spaces-capture'))}
        >
          Quick capture
        </Button>
      </div>
    </div>
  );
}
