import type { Board } from './model';

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const rows = (v: unknown): v is { id: string }[] =>
  Array.isArray(v) &&
  v.every((item) => record(item) && typeof item.id === 'string') &&
  new Set(v.map((item) => item.id)).size === v.length;

// Rebase local edits onto the newest revision. Keep both versions of a
// disputed field for explicit resolution without discarding unrelated edits.
export function mergeBoards(base: Board, mine: Board, theirs: Board) {
  let conflict = false;
  function merge(b: unknown, m: unknown, t: unknown): unknown {
    if (same(b, m)) return t;
    if (same(b, t) || same(m, t)) return m;
    if (rows(b) && rows(m) && rows(t)) {
      const index = (items: { id: string }[]) => new Map(items.map((item) => [item.id, item]));
      const before = index(b),
        local = index(m),
        remote = index(t);
      const common = (items: typeof before) =>
        [...items.keys()].filter((k) => before.has(k) && local.has(k) && remote.has(k));
      const moved = !same(common(before), common(local));
      if (moved && !same(common(before), common(remote)) && !same(common(local), common(remote)))
        conflict = true;
      const order = moved
        ? [...local.keys(), ...remote.keys()]
        : [...remote.keys(), ...local.keys()];
      return [...new Set(order)]
        .map((id) => merge(before.get(id), local.get(id), remote.get(id)))
        .filter((v) => v !== undefined);
    }
    if ((record(b) || b === undefined) && record(m) && record(t)) {
      // Concurrent additions with the same object ID are not independent.
      if (b !== undefined || !('id' in m || 'id' in t)) {
        const keys = new Set([...Object.keys(m), ...Object.keys(t)]);
        return Object.fromEntries(
          [...keys].map((k) => [k, merge(b?.[k], m[k], t[k])]).filter(([, v]) => v !== undefined)
        );
      }
    }
    conflict = true;
    return m;
  }
  const board = merge(base, mine, theirs) as Board;
  return { board, conflict };
}
