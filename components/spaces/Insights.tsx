import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  Clock3,
  ListChecks,
  NotebookPen,
  Target,
} from 'lucide-react';

import { useCachedResource } from '@/lib/cache';
import {
  daysUntil,
  fetchSubjectLink,
  fetchSubjectSection,
  subjectLinkKey,
  type SubjectCoursework,
} from '@/lib/cache/subjects';
import {
  connected,
  difficult,
  history,
  matches,
  useMaterials,
  visible,
  type Props,
} from '@/lib/spaces/study';
import { subjectDate } from '@/lib/subjects/presentation';
import { Button } from '@/components/ui/button';
import { SubjectInsights } from '@/components/subjects/SubjectInsights';

import { Reveal, Selection } from './Controls';
import { History } from './Study';

const panel = 'rounded-2xl bg-card border border-border p-4 space-y-3 min-w-0';
const action =
  'flex text-left items-center justify-between gap-2 min-h-11 w-full text-brand-strong hover:bg-brand-dim rounded-xl px-2 py-1 motion-safe:transition-colors';
const grid = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-4';
type Tasks = SubjectCoursework['assignments'];
function Grades({ id, tasks }: { id: string; tasks: Tasks }) {
  const link = useCachedResource(subjectLinkKey(id), (force) => fetchSubjectLink(id, force));
  const holistic = link.data?.subject.holisticAssessmentId;
  return holistic ? <Sequence id={id} holistic={holistic} tasks={tasks} /> : null;
}
function Sequence({ id, holistic, tasks }: { id: string; holistic: number; tasks: Tasks }) {
  const results = useCachedResource(
    'subjects:section:' + id + ':' + holistic + ':results',
    (force) => fetchSubjectSection(id, holistic, 'results', force)
  );
  const groups = new Map<string, string[]>();
  for (const t of [...tasks].sort((a, b) => Date.parse(a.endDate) - Date.parse(b.endDate))) {
    const grade = results.data?.data?.find((r) => r.id === t.id)?.review?.trim();
    if (!grade || !/^[A-F]$/.test(grade) || !t.type || !Number.isFinite(Date.parse(t.endDate)))
      continue;
    groups.set(t.type, [
      ...(groups.get(t.type) ?? []),
      subjectDate(t.endDate) + ' · ' + t.title + ' (' + grade + ')',
    ]);
  }
  return groups.size ? (
    <section className={panel}>
      <h3 className="font-semibold">Reported grades by coursework type</h3>
      <p>Ordered by deadline, oldest first. Tasks may differ in difficulty.</p>
      {[...groups].map(([type, list]) => (
        <p key={type}>
          <strong>{type}</strong> {list.join(' → ')}
        </p>
      ))}
    </section>
  ) : null;
}
function Bars({
  title,
  values,
  unit,
}: {
  title: string;
  values: Map<string, number>;
  unit: string;
}) {
  const max = Math.max(...values.values(), 0);
  return (
    <figure className={panel}>
      <figcaption className="font-semibold">{title}</figcaption>
      {!max ? (
        <p>No recorded activity yet.</p>
      ) : (
        [...values].map(([name, value]) => (
          <div key={name}>
            <div className="flex justify-between gap-2">
              <span>{name}</span>
              <span className="shrink-0 tabular-nums">
                {value.toLocaleString(undefined, { maximumFractionDigits: 2 })}{' '}
                {unit === 'sessions' && value === 1 ? 'session' : unit}
              </span>
            </div>
            <div aria-hidden className="bg-muted mt-1 h-2 overflow-hidden rounded-full">
              <div
                className="sp-meter bg-brand h-full rounded-full motion-safe:transition-[width]"
                style={{ width: (100 * value) / max + '%' }}
              />
            </div>
          </div>
        ))
      )}
    </figure>
  );
}
export default function Insights(props: Props) {
  const { board, subjectId: id, topic, open, study } = props;
  const { items, now, tasks, upcoming, loading, error, retry } = useMaterials(props);
  const cards = visible(board, topic);
  const materials = items.filter((m) => cards.includes(m.source));
  const flash = [
    ...new Map(
      materials.flatMap((m) => (m.cards ?? []).map((c) => [c.id, { c, source: m.source }] as const))
    ).values(),
  ];
  const due = flash.filter(({ c }) => c.nextReview <= now);
  const hard = flash.filter(({ c }) => difficult(c));
  const [period, range] = useState('all');
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0);
  if (period !== 'all') cutoff.setDate(cutoff.getDate() - Number(period) + 1);
  const events = history(board, topic).filter((e) => period === 'all' || e.at >= cutoff.getTime());
  const ratings = events.filter((e) => e.label === 'Flashcards' && e.total);
  const correct = ratings.reduce((sum, e) => sum + (e.correct ?? 0), 0);
  const attempts = ratings.reduce((sum, e) => sum + (e.total ?? 0), 0);
  const minutes = events.reduce((sum, e) => sum + (e.minutes ?? 0), 0);
  const byTopic = new Map<string, number>();
  const dates = new Map<string, Set<string>>();
  for (const e of events) {
    const name = board.topics.find((t) => t.id === e.topic)?.name ?? 'Other';
    byTopic.set(name, (byTopic.get(name) ?? 0) + (e.minutes ?? 0));
    const date = new Date(e.at).toLocaleDateString();
    if (!dates.has(date)) dates.set(date, new Set());
    dates.get(date)!.add(e.lesson!);
  }
  const notes = new Map(materials.filter((m) => m.created).map((m) => [m.source.ref, m.created!]));
  const unfinished = cards.flatMap((c) =>
    c.kind === 'tasks' && Array.isArray(c.data?.entries)
      ? c.data.entries
          .filter((e) => e && !e.done && typeof e.text === 'string' && e.text.trim())
          .map((e) => ({ c, text: String(e.text) }))
      : []
  );
  const next = upcoming.find((t) => (daysUntil(t.endDate) ?? -1) >= 0);
  const linked = next
    ? materials.filter((m) =>
        visible(board, '').some((c) => matches(c, next) && connected(board, c, m.source))
      )
    : [];
  const href = (task: Tasks[number]) =>
    '/subjects/' + encodeURIComponent(id) + '/' + task.id + '?type=assignment';
  const stats = [
    ['Active minutes', minutes.toLocaleString(undefined, { maximumFractionDigits: 2 })],
    [
      'Flashcard recall',
      attempts
        ? Math.round((correct / attempts) * 100) + '% · ' + correct + '/' + attempts
        : 'No ratings',
    ],
    ['Study days', dates.size],
    ['Linked notes', notes.size],
  ];
  return (
    <div className="mx-auto max-w-6xl space-y-5 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-3">
        <div className="mr-auto flex items-center gap-3">
          <span className="bg-brand-dim text-brand-strong grid size-11 shrink-0 place-items-center rounded-2xl">
            <ChartNoAxesColumn />
          </span>
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Study insights</h2>
            <p className="text-muted-foreground">
              {board.topics.find((t) => t.id === topic)?.name ?? 'All topics'}
            </p>
          </div>
        </div>
        <Selection
          className="sp-period"
          label="Activity period"
          animate={board.settings.motion !== false}
          options={[
            { value: '7', label: '7 days' },
            { value: '30', label: '30 days' },
            { value: 'all', label: 'All time' },
          ]}
          value={period}
          onChange={range}
        />
        <Button size="lg" onClick={study}>
          <BookOpen />
          Study now
        </Button>
      </div>
      {loading && <p role="status">Loading linked materials and deadlines…</p>}
      {error && (
        <p role="alert">
          Some data is unavailable. Totals may be incomplete.{' '}
          <Button variant="link" onClick={retry}>
            Retry
          </Button>
        </p>
      )}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-3">
        {stats.map(([label, value], i) => {
          const Icon = [Clock3, Target, CalendarDays, NotebookPen][i];
          return (
            <div key={label} className="bg-card rounded-2xl border p-3 sm:p-4">
              <div className="text-muted-foreground flex items-center gap-2 text-xs font-medium">
                <Icon className="text-brand-strong size-4 shrink-0" />
                {label}
              </div>
              <strong
                key={String(value)}
                className="sp-appear mt-2 block text-xl font-semibold tabular-nums"
              >
                {value}
              </strong>
            </div>
          );
        })}
      </div>
      <p className="text-muted-foreground">
        The period filters study activity. Good and Easy count as recalled. Linked notes and
        deadlines stay current. {board.settings.tracking === false && 'History is off.'}
      </p>
      <section className={panel}>
        <h3 className="flex items-center gap-2 text-lg font-semibold">
          <ListChecks className="text-brand-strong size-5" />
          What to review
        </h3>
        {due.length > 0 && (
          <button className={action} onClick={study}>
            {due.length} flashcards due, including new cards · Start review
            <ArrowUpRight />
          </button>
        )}
        {next && (
          <Link className={action} href={href(next)}>
            {next.title} ·{' '}
            {daysUntil(next.endDate) === 0
              ? 'Due today'
              : 'Due in ' + daysUntil(next.endDate) + ' days'}
            <ArrowUpRight />
          </Link>
        )}
        {linked.length > 0 && (
          <Reveal
            title={
              <>
                {' '}
                {linked.length} materials connected to {next?.title}
              </>
            }
          >
            {linked.map((m) => (
              <button key={m.source.id} className={action} onClick={() => open(m.source.id)}>
                {m.source.title}
              </button>
            ))}
          </Reveal>
        )}
        {hard.length > 0 && (
          <Reveal
            defaultOpen
            title={<> {hard.length} difficult cards · low ease or reset after review</>}
          >
            {hard.map(({ c, source }) => (
              <button key={c.id} className={action} onClick={() => open(source.id)}>
                <span>
                  {c.front}
                  <small className="text-muted-foreground block">
                    {[
                      board.topics.find((t) => t.id === source.topic)?.name,
                      source.title,
                      ...c.tags,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <ArrowUpRight className="shrink-0" />
              </button>
            ))}
          </Reveal>
        )}
        {unfinished.length > 0 && (
          <Reveal title={<> {unfinished.length} unfinished tasks</>}>
            {unfinished.map(({ c, text }, i) => (
              <button className={action} key={i} onClick={() => open(c.id)}>
                {text} · {c.title}
              </button>
            ))}
          </Reveal>
        )}
        {!loading && !due.length && !next && !hard.length && !unfinished.length && (
          <p>No current review reminders.</p>
        )}
      </section>
      <div className={grid}>
        <Bars title="Time by topic" values={byTopic} unit="min" />
        <Bars
          title="Recent study days"
          values={
            new Map(
              [...dates]
                .slice(0, 7)
                .reverse()
                .map(([d, set]) => [d, set.size])
            )
          }
          unit="sessions"
        />
      </div>
      <History events={events} />
      <section className="space-y-4 [--subject-data:var(--brand-strong)]">
        <h2 className="text-xl font-semibold">SchoolSoft · Entire subject</h2>
        <div className={panel}>
          <h3 className="font-semibold">Assignments and assessments</h3>
          <p>
            {tasks.filter((t) => t.submissionStatus === 'SUBMITTED').length} marked submitted across{' '}
            {tasks.length} assignments. Some may not require submission.
          </p>
          {[...upcoming]
            .filter((t) => (daysUntil(t.endDate) ?? -1) >= 0)
            .map((t) => (
              <Link className={action} key={t.id} href={href(t)}>
                {t.title} · {t.type} · {subjectDate(t.endDate)}
                <ArrowUpRight className="shrink-0" />
              </Link>
            ))}
          <Reveal title={<> Assignment history</>}>
            {[...tasks]
              .sort((a, b) => Date.parse(b.endDate) - Date.parse(a.endDate))
              .map((t) => (
                <Link key={t.id} className={action} href={href(t)}>
                  {[t.title, subjectDate(t.endDate), t.status, t.submissionStatus]
                    .filter(Boolean)
                    .join(' · ')}
                </Link>
              ))}
          </Reveal>
        </div>
        <Grades id={id} tasks={tasks} />
        <SubjectInsights id={id} kind="results" currentIds={new Set(tasks.map((t) => t.id))} />
        <SubjectInsights id={id} kind="attendance" currentIds={new Set()} />
      </section>
    </div>
  );
}
