'use client';

import Link from 'next/link';

import { useSpace } from '@/lib/spaces/sync';
import { Choice } from '@/app/(dashboard)/flashcards/controls';

import { Reveal } from './Controls';

export default function Related({ subjectId, cardId }: { subjectId: string; cardId?: string }) {
  const href =
    '/spaces?subject=' +
    encodeURIComponent(subjectId) +
    (cardId ? '&card=' + encodeURIComponent(cardId) : '');
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Link className="text-brand-strong font-medium hover:underline" href={href}>
        Open Space ↗
      </Link>
      <Reveal title="Materials" className="min-w-28 flex-1">
        <Connections key={subjectId} id={subjectId} cardId={cardId} href={href} />
      </Reveal>
    </div>
  );
}
function Connections({ id, cardId, href }: { id: string; cardId?: string; href: string }) {
  const { board, store, status, ready } = useSpace(id);
  const visible = board?.cards.filter(
    (c) => !c.archived && !board.topics.some((t) => t.archived && t.id === c.topic)
  );
  const c = visible?.find((c) => c.id === cardId || c.kind + ':' + c.ref === cardId);
  const refs = board?.edges.flatMap((e) =>
    e.from === c?.id ? [e.to] : e.to === c?.id ? [e.from] : []
  );
  const cards = visible?.filter((a) => !a.archived && (!cardId || refs?.includes(a.id)));
  return (
    <div className="bg-muted grid w-full gap-2 rounded-xl p-3">
      {!ready ? (
        status
      ) : (
        <>
          {cardId && !c && <p>This material is missing or archived.</p>}
          {c && (
            <Choice
              label="Topic"
              value={c.topic || 'none'}
              options={{
                none: 'No topic',
                ...Object.fromEntries(
                  board!.topics.filter((t) => !t.archived).map((t) => [t.id, t.name])
                ),
              }}
              change={(v) =>
                store.change((b) => ({
                  ...b,
                  cards: b.cards.map((a) =>
                    a.id === c.id ? { ...a, topic: v === 'none' ? undefined : v } : a
                  ),
                }))
              }
            />
          )}
          {cards?.slice(0, 8).map((a) => (
            <Link
              className="truncate hover:underline"
              key={a.id}
              href={'/spaces?subject=' + id + '&card=' + encodeURIComponent(a.id)}
            >
              {a.title}
            </Link>
          ))}
          {!cards?.length && <p>No linked materials yet.</p>}
          <div className="flex flex-wrap gap-3">
            {['tasks', 'note', 'deck', 'study'].map((k) => (
              <Link className="font-medium hover:underline" key={k} href={href + '&action=' + k}>
                {k === 'study' ? 'Study' : '＋ ' + k}
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
