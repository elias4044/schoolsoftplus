'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  HardDrive,
  Layers,
  Plus,
  Users,
} from 'lucide-react';

import { localAccountKey } from '@/lib/browser-accounts';
import type { Lesson } from '@/lib/schedule-utils';
import { clock, subjectOptions } from '@/lib/spaces/lessons';
import { emptyBoard } from '@/lib/spaces/model';
import { clearPersonalStorage, local, readLocal } from '@/lib/spaces/sync';
import { Button } from '@/components/ui/button';
import { LessonBar, LessonLink, MatchingSettings, useLessons } from '@/components/spaces/Lessons';
import Share from '@/components/spaces/Share';
import { SpaceDialogs } from '@/components/spaces/SpaceDialog';
import Storage from '@/components/spaces/Storage';
import Workspace from '@/components/spaces/Workspace';

import { Choice, Modal } from '../flashcards/controls';

import './workspace.css';

function Spaces({ initial }: { initial: string }) {
  const [manual, set] = useState(initial);
  const [offset, week] = useState(0);
  const [picker, show] = useState(false);
  const [privacy, storage] = useState(false);
  useEffect(() => {
    function erased(e: StorageEvent) {
      if (e.key === localAccountKey('spaces:erased') && e.newValue) {
        clearPersonalStorage();
        window.location.replace('/dashboard');
      }
    }
    window.addEventListener('storage', erased);
    return () => window.removeEventListener('storage', erased);
  }, []);
  const [groups, group] = useState(false);
  const [project, name] = useState('');
  const [chosen, setChosen] = useState<Lesson>();
  const { subjects, rows, next, now, match, catalog, schedule } = useLessons();
  const auto = chosen
    ? (rows.find((l) => l.date === chosen.date && l.eventId === chosen.eventId) ?? chosen)
    : next;
  const recent = readLocal('recentSubject', '');
  const fallback = subjects.some((s) => String(s.id) === recent) || !subjects.length ? recent : '';
  const id = manual || match(auto) || fallback;
  const active =
    auto && match(auto) === id ? auto : rows.find((l) => clock(l, now).live && match(l) === id);
  const shared = id.startsWith('group-');
  function select(value: string, label = '') {
    set(value);
    setChosen(undefined);
    name(label);
    show(false);
    group(false);
    week(0);
  }
  useEffect(() => {
    if (id && !shared) local('recentSubject', id);
  }, [id, shared]);
  const options = subjectOptions(subjects);
  const title = shared ? project || 'Group project' : (options[id] ?? 'Subject ' + id);
  return (
    <div className="space-root flex h-full min-h-[480px] flex-col overflow-hidden">
      <header className="flex flex-wrap items-center gap-2 px-3 py-2 md:px-5">
        <div className="mr-auto flex min-w-0 flex-1 items-center gap-2">
          <span className="bg-brand-dim text-brand-strong hidden size-10 shrink-0 place-items-center rounded-xl sm:grid">
            <Layers size={21} />
          </span>
          <div className="max-w-64 min-w-0 flex-1">
            <Choice
              label="Select Space"
              options={{
                pick: 'Choose a Space',
                ...options,
                ...(id && !options[id] ? { [id]: title } : {}),
              }}
              value={id || 'pick'}
              change={(v) => select(v === 'pick' ? '' : v)}
            />
          </div>
        </div>
        <Button
          variant="ghost"
          title="Storage & privacy"
          aria-label="Storage & privacy"
          onClick={() => storage(true)}
        >
          <HardDrive />
          <span className="hidden xl:inline">Storage</span>
        </Button>
        <Button variant="ghost" title="Lessons" aria-label="Lessons" onClick={() => show(true)}>
          <CalendarDays />
          <span className="hidden sm:inline">Lessons</span>
        </Button>
        <Button variant="ghost" aria-label="Group projects" onClick={() => group(true)}>
          <Users />
          <span className="hidden lg:inline">Projects</span>
        </Button>
        <Button
          variant="secondary"
          aria-label="Quick capture"
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent('spaces-capture', { detail: { subject: shared ? '' : id } })
            )
          }
        >
          <Plus />
          <span className="hidden sm:inline">Capture</span>
        </Button>
      </header>
      {!shared && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-2 text-sm md:px-6">
          {active ? (
            <LessonBar lesson={active} now={now} />
          ) : auto && !match(auto) ? (
            <button onClick={() => show(true)}>Link {auto.name} to a Space ↗</button>
          ) : (
            <span className="text-muted-foreground">
              {schedule.loading
                ? 'Checking timetable…'
                : manual
                  ? 'Manual selection'
                  : 'Between lessons'}
            </span>
          )}
          {manual && (
            <button className="text-brand-strong font-medium" onClick={() => select('')}>
              Follow timetable
            </button>
          )}
          {(catalog.error || schedule.error) && (
            <button
              onClick={() => {
                catalog.refresh();
                schedule.refresh();
              }}
            >
              Retry school data
            </button>
          )}
        </div>
      )}
      {id ? (
        <Workspace
          key={id}
          id={id}
          title={title}
          lesson={active}
          now={now}
          lock={() => {
            set(id);
            setChosen(active);
          }}
          select={select}
        />
      ) : (
        <div className="m-auto max-w-xl p-6 text-center">
          <h1 className="text-2xl font-semibold">Your Spaces</h1>
          <p className="text-muted-foreground my-3">
            {catalog.loading
              ? 'Loading subjects…'
              : 'Pick a subject, or match a lesson to open it automatically.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {Object.entries(options).map(([v, n]) => (
              <Button key={v} variant="secondary" onClick={() => select(v)}>
                {n}
              </Button>
            ))}
          </div>
        </div>
      )}
      {picker && (
        <Modal dismissOutside title="Lesson spaces" close={() => show(false)}>
          <MatchingSettings />
          <WeekPicker
            offset={offset}
            week={week}
            choose={(l, id) => {
              set(id);
              setChosen(l);
              show(false);
            }}
          />
          <Button variant="secondary" onClick={() => select('')}>
            Return to current lesson
          </Button>
        </Modal>
      )}

      {privacy && <Storage subjects={options} close={() => storage(false)} />}
      {groups && (
        <Modal wide dismissOutside title="Group projects" close={() => group(false)}>
          <Share id={shared ? id : ''} board={emptyBoard()} select={select} />
        </Modal>
      )}
    </div>
  );
}
function Route() {
  const params = useSearchParams();
  const value = params.get('subject') ?? '';
  const initial = /^(\d{1,16}|group-[a-f0-9-]{36})$/.test(value)
    ? value
    : params.has('resume') || !readLocal('follow', true)
      ? readLocal('recentSubject', '')
      : '';
  return (
    <SpaceDialogs key={params.toString()}>
      <Spaces initial={initial} />
    </SpaceDialogs>
  );
}
export default function Page() {
  return (
    <Suspense>
      <Route />
    </Suspense>
  );
}

function WeekPicker({
  offset,
  week,
  choose,
}: {
  offset: number;
  week: (value: number) => void;
  choose: (l: Lesson, id: string) => void;
}) {
  const { rows, match, week: number, now, schedule } = useLessons(offset);
  return (
    <>
      <div className="flex items-center justify-between">
        <Button
          aria-label="Previous week"
          variant="ghost"
          onClick={() => {
            week(offset - 1);
          }}
        >
          <ChevronLeft />
        </Button>
        Week {number}
        <Button
          aria-label="Next week"
          variant="ghost"
          onClick={() => {
            week(offset + 1);
          }}
        >
          <ChevronRight />
        </Button>
      </div>
      {rows.map((l) => (
        <div
          key={l.date + ':' + l.eventId}
          className="bg-card hover:border-brand/40 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 grid gap-3 rounded-2xl border p-3 transition-colors"
        >
          <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs font-medium">
            {new Date(l.date + 'T12:00:00').toLocaleDateString(undefined, {
              weekday: 'long',
              day: 'numeric',
              month: 'short',
            })}
            {l.teachingGroup && (
              <span className="bg-muted ml-auto rounded-lg px-2 py-1">{l.teachingGroup}</span>
            )}
          </div>
          <LessonBar lesson={l} now={now} />
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
              <LessonLink
                name={l.name}
                teachingGroup={l.teachingGroup}
                subjectHint={l.subject}
                inline
              />
            </div>
            <Button
              disabled={!match(l)}
              onClick={() => {
                choose(l, match(l));
              }}
            >
              Open
            </Button>
          </div>
        </div>
      ))}
      {schedule.error ? (
        <Button variant="secondary" onClick={() => schedule.refresh()}>
          Retry schedule
        </Button>
      ) : (
        !rows.length && <p>{schedule.loading ? 'Checking timetable…' : 'No lessons this week.'}</p>
      )}
    </>
  );
}
