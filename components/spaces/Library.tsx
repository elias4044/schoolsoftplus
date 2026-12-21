import { useEffect } from 'react';

import { useCachedResource } from '@/lib/cache';
import { fetchSubjectAssignments, subjectDetailKey } from '@/lib/cache/subjects';
import { type Board, type Card } from '@/lib/spaces/model';
import { readLocal } from '@/lib/spaces/sync';
import { Button } from '@/components/ui/button';
import { useResource } from '@/app/(dashboard)/flashcards/controls';

type Row = { id: string; title: string; subjectId: number | null; content?: string };
export default function Library({
  id,
  change,
  preview,
}: {
  id: string;
  preview: (data: Record<string, unknown>) => void;
  change: (fn: (b: Board) => Board, history?: boolean) => void;
}) {
  const notes = useResource<{ notes: Row[] }>('/api/notes?preview=1');
  const decks = useResource<{ decks: Row[] }>('/api/flashcards?overview=1');
  const work = useCachedResource(subjectDetailKey(id), (force) =>
    fetchSubjectAssignments(id, force)
  );
  const refreshNotes = notes.refresh,
    refreshDecks = decks.refresh,
    refreshWork = work.refresh;
  useEffect(() => {
    function refresh() {
      refreshNotes();
      refreshDecks();
      refreshWork();
    }
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refreshNotes, refreshDecks, refreshWork]);
  const n = notes.data?.notes,
    d = decks.data?.decks,
    a = work.data;
  useEffect(() => {
    if (!n && !d && !a) return;
    const previews: Record<string, unknown> = {};
    for (const r of n ?? [])
      if (String(r.subjectId) === id) previews['note:' + r.id] = r.content ?? '';
    for (const r of d ?? []) if (String(r.subjectId) === id) previews['deck:' + r.id] = r;
    preview(previews);
    change((b) => {
      const auto: Card[] = [];
      for (const [kind, rows] of [
        ['note', n],
        ['deck', d],
      ] as const)
        for (const r of rows ?? []) {
          if (String(r.subjectId) === id)
            auto.push({
              kind,
              id: kind + ':' + r.id,
              ref: r.id,
              title: r.title || 'Untitled',
              data: { linked: true },
            });
        }
      for (const r of [...(a ?? [])].sort((a, b) =>
        (a.endDate ?? '').localeCompare(b.endDate ?? '')
      ))
        auto.push({
          kind: 'assignment',
          id: r.entityType + ':' + r.id,
          ref: String(r.id),
          title: r.title || r.type,
          data: { linked: true, entityType: r.entityType, status: r.status, endDate: r.endDate },
        });
      const existing = new Set(
        b.cards.map((c) => c.kind + ':' + (c.data?.entityType ?? '') + ':' + c.ref)
      );
      const old = readLocal<{
        pins?: string[];
        positions?: string[];
        colors?: Record<string, number>;
      }>('v1:board:' + id, {});
      const byId = new Map(auto.map((c) => [c.id, c]));
      const ids = new Set(b.cards.map((c) => c.id));
      const fresh = auto
        .filter(
          (c) =>
            !existing.has(c.kind + ':' + (c.data?.entityType ?? '') + ':' + c.ref) && !ids.has(c.id)
        )
        .sort(
          (l, r) => (old.positions?.indexOf(l.id) ?? -1) - (old.positions?.indexOf(r.id) ?? -1)
        );
      const synced = b.cards.map((c) => {
        if (!c.data?.linked) return c;
        const item = byId.get(
          c.ref && (c.kind === 'note' || c.kind === 'deck') ? c.kind + ':' + c.ref : c.id
        );
        if (!item) {
          if (c.archived) return c;
          if (
            (c.kind === 'note' && n) ||
            (c.kind === 'deck' && d) ||
            (c.kind === 'assignment' && a)
          )
            return { ...c, archived: true, data: { ...c.data, detached: true } };
          return c;
        }
        if (
          !c.data.detached &&
          item.title === c.title &&
          item.data?.status === c.data.status &&
          item.data?.endDate === c.data.endDate
        )
          return c;
        return {
          ...c,
          ...(c.data.detached ? { archived: false } : {}),
          title: item.title,
          data: { ...c.data, ...item.data, detached: false },
        };
      });
      if (!fresh.length && synced.every((c, i) => c === b.cards[i])) return b;
      for (const c of fresh) {
        if (old.pins?.includes(c.id)) c.pinned = true;
        if (old.colors?.[c.id] != null)
          c.color = ['#ffe39a', '#aae0ff', '#99e8bf', '#c5adff', '#ffbf90', '#ffb5ce'][
            old.colors[c.id]
          ];
      }
      return { ...b, cards: [...synced, ...fresh] };
    }, false);
  }, [n, d, a, id, change, preview]);
  return (
    <>
      {[notes, decks, work].map((s, i) =>
        s.error ? (
          <Button key={i} size="sm" onClick={s.refresh}>
            Retry {['notes', 'decks', 'coursework'][i]}
          </Button>
        ) : null
      )}
    </>
  );
}
