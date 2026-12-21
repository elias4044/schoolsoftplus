import type { Board } from './model';

export const maxStorage = 40_000_000;
export const maxFiles = 100;
export const retentionDays = [0, 7, 30, 90, 365, -1];
export const day = 86400000;
export function retain(board: Board, days: number, now = Date.now()): Board {
  const activity =
    days === 0
      ? []
      : board.activity.filter((a) => days < 0 || a.at > now - days * day).slice(0, 200);
  return activity.length === board.activity.length ? board : { ...board, activity };
}
export function nextExpiry(board: Board, days: number) {
  return days > 0 && board.activity.length
    ? Math.min(...board.activity.map((a) => a.at)) + days * day
    : null;
}
export function references(board: Board) {
  const ids = new Set<string>();
  for (const c of board.cards) if (c.kind === 'file' && c.ref) ids.add(c.ref);
  for (const s of [board.settings, ...board.topics.map((t) => t.settings)]) {
    if (typeof s?.wallpaper === 'string' && s.wallpaper.startsWith('file:'))
      ids.add(s.wallpaper.slice(5));
  }
  return ids;
}
export type Upload = {
  id: string;
  name: string;
  type: string;
  size: number;
  storage?: 'r2';
  created?: number;
  pending?: number;
};
export type StorageReport = {
  unreadable: number;
  configured: boolean;
  days: number;
  count: number;
  bytes: number;
  events: number;
  embedded: number;
  files: (Upload & { subjects: string[] })[];
  deleting: boolean;
  pending: number;
};
