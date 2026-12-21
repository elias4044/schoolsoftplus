import type { NextRequest } from 'next/server';

import type { ProjectRole } from '@/lib/spaces/model';
import { check, isGroup } from '@/lib/spaces/validation';

import { getAuthenticatedUserId } from '../lib/authenticatedUser';
import { getDb } from '../lib/firebaseAdmin';

export type Role = ProjectRole;
export type Entry = { user: string; at: number; text: string };
export type Group = {
  name: string;
  boardVersion?: number;
  presenceCleared?: boolean;
  rosterVersion?: number;
  members: Record<string, Role>;
  expires?: Record<string, number>;
  invites: Record<string, Role>;
  audience: string[];
  history: Entry[];
  comments: Entry[];
};
export const groups = () => getDb().collection('spaces_groups_v1');
export const boards = () => getDb().collection('spaces_boards_v1');
export async function account(req: NextRequest) {
  check(
    !req.headers.has('sec-fetch-site') || req.headers.get('sec-fetch-site') === 'same-origin',
    'Cross-site request denied',
    403
  );
  const user = await getAuthenticatedUserId(req);
  check(user, 'Unauthorized', 401);
  return user;
}
export function groupRef(id: string) {
  check(isGroup(id), 'Invalid group');
  return groups().doc(id);
}
export function log(group: Group, user: string, text: string) {
  group.history = [{ user, text, at: Date.now() }, ...group.history.slice(0, 99)];
}
export function authorize(group: Group | undefined, user: string) {
  const role = group?.members[user];
  check(
    role === 'owner' || role === 'editor' || role === 'commenter' || role === 'viewer',
    'Access denied',
    403
  );
  return role;
}
