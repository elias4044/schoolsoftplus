import type { Board } from './model';

// Send only changed objects when a revision keeps the same IDs and order.
// Structural operations use a full replacement with the same version check.
const collections = ['cards', 'edges', 'topics'] as const;
type Delta = Partial<Pick<Board, 'cards' | 'edges' | 'topics'>>;
export function changes(base: Board, next: Board): Delta | null {
  if (base.settings !== next.settings || base.activity !== next.activity) return null;
  const delta: Delta = {};
  for (const key of collections) {
    const prev = base[key],
      items = next[key];
    if (items === prev) continue;
    if (items.length !== prev.length || items.some((item, i) => item.id !== prev[i].id))
      return null;
    const edited = items.filter((item, i) => item !== prev[i]);
    if (edited.length) Object.assign(delta, { [key]: edited });
  }
  return Object.keys(delta).length ? delta : null;
}

export function applyChanges(base: Board, delta: unknown): Board | null {
  if (!delta || typeof delta !== 'object' || Array.isArray(delta) || !Object.keys(delta).length)
    return null;
  const result = Object.fromEntries(Object.entries(base)) as Board;
  for (const [key, items] of Object.entries(delta)) {
    const collection = collections.find((k) => k === key);
    if (!collection || !Array.isArray(items) || !items.length) return null;
    const updates = new Map<string, unknown>();
    for (const item of items) {
      if (!item || typeof item.id !== 'string' || updates.has(item.id)) return null;
      updates.set(item.id, item);
    }
    const next = base[collection].map((item) => {
      if (!updates.has(item.id)) return item;
      const replacement = updates.get(item.id);
      updates.delete(item.id);
      return replacement;
    });
    if (updates.size) return null;
    Object.assign(result, { [collection]: next });
  }
  // Caller must validate the reconstructed board before writing.
  return result;
}
