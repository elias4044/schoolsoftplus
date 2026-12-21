import { useState } from 'react';
import { Lightbulb, PartyPopper, RotateCcw } from 'lucide-react';

import { ratings, schedule, shuffled, type Card, type Rating } from '@/lib/flashcards';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { ErrorText, Modal, request, useAction } from './controls';

export type Session = { cards: Card[]; mode: 'Review' | 'Practice' | 'Write'; reverse?: boolean };
function Frame({ inline, ...props }: React.ComponentProps<typeof Modal> & { inline: boolean }) {
  return inline ? (
    <section className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between">
        {props.title}
        <Button variant="ghost" disabled={props.busy} onClick={props.close}>
          Exit
        </Button>
      </div>
      {props.children}
    </section>
  ) : (
    <Modal {...props} />
  );
}
export function Study({
  inline = false,
  session,
  close,
  update,
}: {
  inline?: boolean;
  session: Session;
  close: () => void;
  update: (cards: Card[]) => void;
}) {
  const [queue, setQueue] = useState(() => shuffled(session.cards));
  const [results, setResults] = useState<Rating[]>([]);
  const [revealed, reveal] = useState(false);
  const [answer, setAnswer] = useState('');
  const [hint, showHint] = useState(false);
  const [mode, setMode] = useState(session.mode);
  const { busy, run, error } = useAction();
  const card = queue[results.length];
  const review = mode === 'Review';
  const writing = mode === 'Write';
  const missed = queue.filter((_, i) => results[i] === 'Again' || results[i] === 'Hard');
  const front = session.reverse ? card?.back : card?.front;
  const back = session.reverse ? card?.front : card?.back;
  const choices = review ? ratings : (['Again', 'Good'] as const);
  function rate(rating: Rating) {
    if (!revealed || busy || !card) return;
    run(async () => {
      if (review) {
        const response = await request<{ card: Card }>(
          '/api/flashcards/' + card.deckId + '/cards/' + card.id,
          { rating, expectedLastReview: card.lastReview },
          'PATCH'
        );
        update([response.card]);
      }
      setResults([...results, rating]);
      reveal(false);
      setAnswer('');
      showHint(false);
    });
  }
  return (
    <Frame
      inline={inline}
      title={
        card ? mode + ' · ' + (results.length + 1) + ' of ' + queue.length : 'Session complete'
      }
      close={close}
      busy={busy}
      wide
    >
      {!card ? (
        <div className="grid justify-items-center gap-5 py-5 text-center">
          <PartyPopper className="text-brand-strong size-12" />
          <p className="text-2xl font-semibold">
            {queue.length - missed.length} of {queue.length} confident (
            {Math.round((100 * (queue.length - missed.length)) / queue.length)}% accuracy)
          </p>
          <p className="text-muted-foreground text-sm">
            {review ? 'Your review dates are saved.' : 'Practice leaves review dates unchanged.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {missed.length > 0 && (
              <Button
                variant="secondary"
                onClick={() => {
                  setMode('Practice');
                  setQueue(shuffled(missed));
                  setResults([]);
                }}
              >
                <RotateCcw />
                Retry {missed.length}
              </Button>
            )}
            <Button onClick={close}>Done</Button>
          </div>
        </div>
      ) : (
        <div
          className="grid min-w-0 gap-4"
          onKeyDown={(e) => {
            if (e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLInputElement) return;
            if (e.key === ' ' && !revealed && !(e.target instanceof HTMLButtonElement)) {
              e.preventDefault();
              reveal(true);
            }
            if (revealed && choices[Number(e.key) - 1] && !e.repeat)
              rate(choices[Number(e.key) - 1]);
          }}
        >
          <div className="bg-muted h-1 overflow-hidden rounded-full">
            <div
              className="bg-brand h-full motion-safe:transition-all"
              style={{ width: (100 * results.length) / queue.length + '%' }}
            />
          </div>
          <div
            key={card.id}
            style={{ transform: revealed ? 'rotateY(180deg)' : 'rotateY(0deg)' }}
            className="bg-card motion-safe:animate-in motion-safe:fade-in grid min-h-56 content-center justify-items-center gap-4 rounded-2xl border px-4 py-8 text-center shadow-sm motion-safe:transition-transform motion-safe:duration-300"
            aria-live="polite"
          >
            <div
              className="grid w-full min-w-0 justify-items-center gap-3"
              style={{ transform: revealed ? 'rotateY(180deg)' : 'none' }}
            >
              <span className="text-muted-foreground text-xs font-medium tracking-widest uppercase">
                {session.reverse ? 'Answer' : 'Question'}
              </span>
              <p className="max-w-full text-xl font-semibold wrap-anywhere whitespace-pre-wrap sm:text-2xl">
                {front || '—'}
              </p>
              {!revealed &&
                card.hint &&
                !session.reverse &&
                (hint ? (
                  <p className="max-w-full text-sm wrap-anywhere">{card.hint}</p>
                ) : (
                  <Button variant="ghost" onClick={() => showHint(true)}>
                    <Lightbulb />
                    Show hint
                  </Button>
                ))}
              {revealed && (
                <div className="motion-safe:animate-in motion-safe:slide-in-from-bottom-2 grid w-full gap-3 border-t pt-5">
                  {writing && (
                    <p className="text-sm wrap-anywhere">
                      {answer.trim().normalize().toLowerCase() ===
                      back.trim().normalize().toLowerCase()
                        ? 'Exact match'
                        : 'Your answer · ' + answer}
                    </p>
                  )}
                  <span className="text-brand-strong text-xs font-medium tracking-widest uppercase">
                    {session.reverse ? 'Question' : 'Answer'}
                  </span>
                  <p className="text-lg wrap-anywhere whitespace-pre-wrap">{back || '—'}</p>
                </div>
              )}
            </div>
          </div>
          {writing && !revealed && (
            <Input
              key={card.id}
              autoFocus
              aria-label="Your answer"
              value={answer}
              placeholder="Type your answer…"
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  reveal(true);
                }
              }}
            />
          )}
          {revealed ? (
            <div
              className={'grid gap-2 ' + (review ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}
            >
              {choices.map((rating, i) => (
                <Button
                  key={rating}
                  autoFocus={i === 0}
                  disabled={busy}
                  variant={rating === 'Good' ? 'default' : 'secondary'}
                  className="h-16 flex-col gap-1"
                  onClick={() => rate(rating)}
                >
                  <span>
                    {i + 1} · {review ? rating : i ? 'Got it' : 'Missed'}
                  </span>
                  {review && (
                    <span className="text-xs font-normal">
                      {rating === 'Again' ? '10 min' : schedule(card, rating, 0).interval + ' d'}
                    </span>
                  )}
                </Button>
              ))}
            </div>
          ) : (
            <Button
              key={'show' + card.id}
              autoFocus={!writing}
              size="lg"
              onClick={() => reveal(true)}
            >
              {writing ? 'Check answer' : 'Reveal answer'}
            </Button>
          )}
          <ErrorText message={error} />
          <p className="text-muted-foreground text-center text-xs">
            {review
              ? 'Ratings schedule your next review.'
              : 'Practice only · Review dates stay the same.'}{' '}
            {writing ? 'Enter to check' : 'Space to reveal'} · {review ? '1–4' : '1–2'} to rate
          </p>
        </div>
      )}
    </Frame>
  );
}
