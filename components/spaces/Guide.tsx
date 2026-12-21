import { useState } from 'react';
import {
  ArrowRight,
  ChartNoAxesColumn,
  CheckCircle2,
  GraduationCap,
  PanelTop,
  RotateCcw,
} from 'lucide-react';

import { uid, type Card, type Edge } from '@/lib/spaces/model';
import { Button } from '@/components/ui/button';

import Canvas from './Canvas';
import { Meter } from './Controls';

const lessons = [
  [
    'Capture an idea',
    'Type in the practice note. On your own board, use Add or Quick Capture to save ideas during a lesson.',
  ],
  [
    'Explore the board',
    'Scroll over the dots to zoom. Over a card, hold Ctrl or Command while scrolling. Try the zoom buttons too.',
  ],
  [
    'Arrange your cards',
    'Drag the grip on the card header. Drag blank space to pan. Fit all cards brings everything back.',
  ],
  [
    'Add a second idea',
    'Double-click empty space or right-click and choose Add sticky note. You can also use Workspace actions.',
  ],
  [
    'Connect two ideas',
    'Drag the link handle to the other card. You can also tap the handle, then Choose a destination, or focus it and press Enter.',
  ],
];
type Sample = { cards: Card[]; edges: Edge[] };
function sample(step: number): Sample {
  const stacked = step === 4 && window.matchMedia('(max-width: 560px)').matches;
  return {
    cards: ['First idea', 'Example'].slice(0, step === 4 ? 2 : 1).map((title, i) => ({
      id: String(i),
      kind: 'sticky',
      title,
      text: step ? (i ? 'Condensnation' : 'The water cycle') : '',
      layout: {
        free: {
          x: 12 + i * (stacked ? 0 : 260),
          y: 16 + i * (stacked ? 158 : 54),
          w: 220,
          h: stacked ? 128 : 152,
        },
      },
    })),
    edges: [],
  };
}
export default function Guide({
  shared,
  finish,
}: {
  shared: boolean;
  finish: (tab: string) => void;
}) {
  const [step, go] = useState(0);
  const [reset, restart] = useState(0);
  const [done, mark] = useState<number[]>([]);
  const complete = () => mark((list) => (list.includes(step) ? list : [...list, step]));
  const lesson = lessons[step];
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <div className="text-muted-foreground flex items-center justify-between gap-2 text-xs font-medium">
        <span>Practice board · Changes stay here</span>
        <span>
          {done.length}/{lessons.length} tried
        </span>
      </div>
      <Meter value={step + 1} max={lessons.length + 1} aria-label="Tour progress" />
      {lesson ? (
        <>
          <div key={step} className="motion-safe:animate-in motion-safe:fade-in" aria-live="polite">
            <h3 className="flex items-center gap-2 text-lg font-semibold">
              {step + 1}. {lesson[0]}
              {done.includes(step) && (
                <CheckCircle2 className="text-brand-strong size-5" aria-label="Completed" />
              )}
            </h3>
            <p className="text-muted-foreground">{lesson[1]}</p>
          </div>
          <Practice key={step + '-' + reset} step={step} complete={complete} />
        </>
      ) : (
        <div className="grid gap-3 py-2">
          <h3 className="text-lg font-semibold">Choose where to start</h3>
          <p className="text-muted-foreground">
            {shared
              ? 'Project members can see edits on the shared board. Use your personal subjects for Study and Insights.'
              : 'Use Lessons to match your timetable to subjects. Switch topics to organize each unit, then turn your materials into a study plan.'}
          </p>
          {(['Board', 'Study', 'Insights'] as const).slice(0, shared ? 1 : 3).map((name, i) => {
            const Icon = [PanelTop, GraduationCap, ChartNoAxesColumn][i];
            return (
              <button
                key={name}
                onClick={() => finish(name)}
                className="hover:bg-muted flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-left"
              >
                <Icon className="text-brand-strong shrink-0" />
                <span>
                  <strong>{name}</strong>
                  <span className="text-muted-foreground block">
                    {
                      [
                        'Organize cards and topics',
                        'Build a timed practice session',
                        'Review progress and upcoming work',
                      ][i]
                    }
                  </span>
                </span>
                <ArrowRight className="ml-auto size-4 shrink-0" />
              </button>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <Button variant="ghost" disabled={!step} onClick={() => go(step - 1)}>
          Back
        </Button>
        {lesson && (
          <>
            <Button variant="ghost" aria-label="Reset practice" onClick={() => restart(reset + 1)}>
              <RotateCcw />
            </Button>
            <Button className="ml-auto" onClick={() => go(step + 1)}>
              {done.includes(step) ? 'Next' : 'Skip step'}
              <ArrowRight />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
function Practice({ step, complete }: { step: number; complete: () => void }) {
  const [history, set] = useState(() => [sample(step)]);
  const [index, move] = useState(0);
  const [jump, focus] = useState<{ id: string; at: number }>();
  const { cards, edges } = history[index];
  function commit(next: Card[], links: Edge[]) {
    const live = next.filter((c) => !c.archived);
    const box = live.find((c) => c.id === '0')?.layout?.free;
    if (
      (step === 0 && live.some((c) => c.text?.trim())) ||
      (step === 2 && box && (box.x !== 12 || box.y !== 16)) ||
      (step === 3 && live.length > 1) ||
      (step === 4 && links.length)
    )
      complete();
    set([...history.slice(0, index + 1), { cards: live, edges: links }]);
    move(index + 1);
  }
  return (
    <div className="bg-muted/30 relative h-[clamp(16rem,39dvh,22rem)] min-w-0 overflow-hidden rounded-xl border">
      <Canvas
        allowed={['sticky']}
        storageKey=""
        fitInitially={step === 4}
        settings={{ minimap: false, mode: 'free' }}
        readOnly={false}
        cards={cards}
        edges={edges}
        commit={commit}
        onZoom={step === 1 ? zoomed : undefined}
        jump={jump}
        focus={(id) => focus({ id, at: Date.now() })}
        create={(_, patch) =>
          commit(
            [...cards, { ...patch, id: patch?.id ?? uid(), kind: 'sticky', title: 'New idea' }],
            edges
          )
        }
        undo={() => move(Math.max(0, index - 1))}
        redo={() => move(Math.min(history.length - 1, index + 1))}
        render={(card) => (
          <textarea
            aria-label="Practice note"
            className="size-full resize-none rounded-lg p-2"
            placeholder="Write an idea…"
            value={card.text || ''}
            onChange={(e) =>
              commit(
                cards.map((c) => (c.id === card.id ? { ...c, text: e.target.value } : c)),
                edges
              )
            }
          />
        )}
      />
    </div>
  );
  function zoomed(k: number) {
    if (k !== 1) complete();
  }
}
