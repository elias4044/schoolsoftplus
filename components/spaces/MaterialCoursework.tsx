'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import { useCachedResource } from '@/lib/cache';
import {
  COMPLETED_KEY,
  daysUntil,
  fetchCompleted,
  fetchSubjectCoursework,
  subjectCourseworkKey,
  type SubjectCoursework,
} from '@/lib/cache/subjects';
import type { AssessedCriteriaTab, PartialMoment } from '@/lib/grades/types';
import { uid, type WidgetProps } from '@/lib/spaces/model';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useResource } from '@/app/(dashboard)/flashcards/controls';

import { DateField, Reveal, SelectionBox } from './Controls';

type Task = SubjectCoursework['assignments'][number];
type Detail = {
  assignment: Task & { description?: string };
  sections: { title?: string; content?: string; description?: string }[];
  assessment?: {
    review: string;
    teacherComment: string;
    partialMoments: PartialMoment[];
    assessedCriteriaTabs: AssessedCriteriaTab[];
  };
};
function plain(value: unknown) {
  return typeof value === 'string'
    ? value
        .replace(/<[^>]*>/g, ' ')
        .replaceAll('&nbsp;', ' ')
        .replaceAll('&amp;', '&')
        .trim()
    : '';
}
function Details({
  id,
  subject,
  type = 'assignment',
  result = false,
}: {
  id: string;
  subject: string;
  type?: string;
  result?: boolean;
}) {
  const { data, error, refresh } = useResource<Detail>(
    '/api/assignment/' + encodeURIComponent(id) + '?type=' + type
  );
  if (!data)
    return error ? <Button onClick={refresh}>Retry details</Button> : <p>Loading details…</p>;
  const a = data.assessment;
  return (
    <div className="space-y-2 border-l-2 pl-3">
      {result && a ? (
        <>
          <p className="font-semibold">{plain(a.review)}</p>
          <p>{plain(a.teacherComment)}</p>
          {a.partialMoments?.map((m, i) => (
            <p key={i}>
              {m.name} · {m.points}/{m.max}
            </p>
          ))}
          {a.assessedCriteriaTabs?.map((tab, i) => (
            <p key={i}>
              {tab.content?.name} {tab.assessedCriteria?.map((c) => c.level?.levelEnum).join(', ')}
            </p>
          ))}
        </>
      ) : (
        <>
          <p>{plain(data.assignment.description) || 'No instructions published.'}</p>
          {data.sections?.map((s, i) => (
            <p key={i}>
              {plain(s.title)} {plain(s.description || s.content)}
            </p>
          ))}
        </>
      )}
      <Link
        className="text-brand-strong underline"
        href={'/subjects/' + subject + '/' + encodeURIComponent(id) + '?type=' + type}
      >
        Open assignment
      </Link>
    </div>
  );
}

function Results({ subjectId, board, open }: WidgetProps) {
  const { data, error, refresh } = useCachedResource(COMPLETED_KEY, fetchCompleted);
  const [selected, select] = useState<number>();
  const [all, more] = useState(false);
  const rows = data
    ?.filter((r) => String(r.activityId) === subjectId)
    .sort((a, b) => b.publishDate.localeCompare(a.publishDate));
  return (
    <>
      {error && <Button onClick={refresh}>Retry results</Button>}
      {!data && !error && 'Loading results…'}
      {rows?.length === 0 && 'No published results yet.'}
      {rows?.slice(0, all ? undefined : 3).map((row) => {
        const linked = board.cards.find(
          (c) => c.kind === 'assignment' && c.ref === String(row.assignmentId) && !c.archived
        );
        const show = selected === row.assignmentId;
        return (
          <Reveal
            key={row.assignmentId}
            open={show}
            onOpenChange={(v) => select(v ? row.assignmentId : undefined)}
            title={
              <>
                {row.title}
                <span className="text-muted-foreground block text-xs">
                  {row.publishDate} · {show ? 'Hide result' : 'Reveal result'}
                </span>
              </>
            }
          >
            <Details id={String(row.assignmentId)} subject={subjectId} result />
            {linked && (
              <Button variant="secondary" onClick={() => open(linked.id)}>
                Related assignment
              </Button>
            )}
          </Reveal>
        );
      })}
      {rows && rows.length > 3 && (
        <Button variant="ghost" onClick={() => more(!all)}>
          {all ? 'Recent only' : 'Previous results'}
        </Button>
      )}
    </>
  );
}

type Step = { id: string; text: string; done: boolean };
function Personal({ card, update, readOnly }: WidgetProps) {
  const [text, set] = useState('');
  const [now, tick] = useState(Date.now);
  const reminder = String(card.data?.reminder ?? '');
  useEffect(() => {
    if (!reminder) return;
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [reminder]);
  const steps = (card.data?.steps ?? []) as Step[];
  const save = (steps: Step[]) => update({ data: { ...card.data, steps } });
  return (
    <section className="space-y-2 border-t pt-2">
      <p className="font-medium">
        Personal progress · {steps.filter((s) => s.done).length}/{steps.length}
      </p>
      {steps.map((s) => (
        <div key={s.id} className="flex items-center justify-between">
          <label>
            <SelectionBox
              disabled={readOnly}

              checked={s.done}
              onChange={() => save(steps.map((t) => (t === s ? { ...t, done: !t.done } : t)))}
            />{' '}
            {s.text}
          </label>
          {!readOnly && (
            <Button
              variant="ghost"
              aria-label={'Remove ' + s.text}
              onClick={() => save(steps.filter((t) => t !== s))}
            >
              ×
            </Button>
          )}
        </div>
      ))}
      {!readOnly && (
        <form
          className="flex gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) {
              save([...steps, { text: text.trim(), id: uid(), done: false }]);
              set('');
            }
          }}
        >
          <Input
            aria-label="Personal subtask"
            placeholder="New subtask"
            value={text}
            onChange={(e) => set(e.target.value)}
          />
          <Button>Add</Button>
        </form>
      )}
      <label>
        In-Space reminder
        <DateField
          aria-label="Reminder date"
          withTime
          disabled={readOnly}
          value={reminder}
          onChange={(next) => update({ data: { ...card.data, reminder: next } })}
        />
      </label>
      {reminder && Date.parse(reminder) <= now && (
        <p role="status" className="text-brand-strong">
          Reminder due
        </p>
      )}
    </section>
  );
}

function finished(t: Task) {
  return ['SUBMITTED', 'LATE'].includes(t.submissionStatus) || t.status === 'COMPLETED';
}
function Assignment(props: WidgetProps) {
  const { card, subjectId, update, readOnly, expanded } = props;
  const { data, error, refresh } = useCachedResource(subjectCourseworkKey(subjectId), (force) =>
    fetchSubjectCoursework(subjectId, force)
  );
  const [hide, setHide] = useState(false);
  const [show, toggle] = useState(expanded);
  const entity = String(card.data?.entityType ?? 'ASSIGNMENT').toUpperCase();
  const tasks = data?.assignments.filter((t) => t.entityType === entity);
  const task = tasks?.find((t) => String(t.id) === card.ref);
  const remaining = task?.endDate ? daysUntil(task.endDate) : null;
  const type = entity === 'PLANNING' ? 'planning' : 'assignment';
  return (
    <>
      {error && <Button onClick={refresh}>Retry coursework</Button>}
      {!data && !error && 'Loading coursework…'}
      {!card.ref && tasks ? (
        <>
          <label>
            <SelectionBox checked={hide} onChange={(next) => setHide(next)} /> Hide completed
          </label>
          {tasks
            .filter((t) => !hide || !finished(t))
            .map((t) => (
              <button
                className="text-left hover:underline"
                disabled={readOnly}
                key={t.id}
                onClick={() =>
                  update({
                    title: t.title,
                    ref: String(t.id),
                    data: { ...card.data, entityType: t.entityType },
                  })
                }
              >
                {t.title} · {t.endDate}
              </button>
            ))}
          {!tasks.some((t) => !hide || !finished(t)) && 'No matching assignments.'}
        </>
      ) : (
        card.ref && (
          <>
            {task && (
              <>
                {remaining !== null && (
                  <p
                    className={
                      !finished(task) && remaining < 0
                        ? 'text-destructive font-medium'
                        : 'text-brand-strong'
                    }
                  >
                    {finished(task)
                      ? 'Deadline'
                      : remaining < 0
                        ? 'Overdue'
                        : remaining === 0
                          ? 'Due today'
                          : remaining <= 7
                            ? 'Upcoming'
                            : 'Due'}{' '}
                    · {task.endDate} {task.endTime}
                  </p>
                )}
                <p>
                  SchoolSoft · {task.status} ·{' '}
                  {task.submissionStatus === 'NO_STATUS'
                    ? 'No submission recorded'
                    : task.submissionStatus}
                </p>
              </>
            )}
            <Reveal
              title={show ? 'Hide instructions' : 'View instructions'}
              open={show}
              onOpenChange={toggle}
            >
              <Details id={card.ref} type={type} subject={subjectId} />
            </Reveal>
            <Personal {...props} />
          </>
        )
      )}
    </>
  );
}
export default function Coursework(props: WidgetProps) {
  return props.card.kind === 'results' ? <Results {...props} /> : <Assignment {...props} />;
}
