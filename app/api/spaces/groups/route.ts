import { NextResponse, type NextRequest } from 'next/server';

import { uid } from '@/lib/spaces/model';
import { check } from '@/lib/spaces/validation';

import { resolveAccountReference } from '../../lib/accountRegistry';
import { getDb } from '../../lib/firebaseAdmin';
import { assertUserId } from '../../lib/identity';
import { readJsonObject, withValidation } from '../../lib/routeValidation';
import { account, authorize, groupRef, groups, log, type Group } from '../store';

function prune(g: Group) {
  for (const [id, expiry] of Object.entries(g.expires ?? {}))
    if (expiry <= Date.now() || !g.invites[id]) {
      if (g.invites[id]) g.rosterVersion = (g.rosterVersion ?? 0) + 1;
      delete g.invites[id];
      delete g.expires![id];
    }
  g.audience = [...Object.keys(g.members), ...Object.keys(g.invites)];
}
export const GET = withValidation(async (req: NextRequest) => {
  const user = await account(req);
  const id = req.nextUrl.searchParams.get('id');
  if (!id) {
    const list = await groups()
      .where('audience', 'array-contains', user)
      .select('name', 'members', 'invites', 'expires')
      .get();
    return NextResponse.json({
      groups: list.docs.flatMap((doc) => {
        const g = doc.data() as Group;
        prune(g);
        if (!g.audience.includes(user)) return [];
        return {
          id: doc.id,
          name: g.name,
          role: g.members[user] ?? g.invites[user],
          pending: !g.members[user],
        };
      }),
    });
  }
  const g = (await groupRef(id).get()).data() as Group | undefined;
  const role = authorize(g, user);
  prune(g!);
  // No new presence is recorded. Clear legacy cursor records on first access.
  if (!g!.presenceCleared) {
    const ref = groupRef(id);
    const stale = await ref.collection('presence').get();
    const batch = getDb().batch();
    for (const doc of stale.docs) batch.delete(doc.ref);
    batch.update(ref, { presenceCleared: true });
    await batch.commit();
  }
  const invites = role === 'owner' ? g!.invites : {};
  const ids = [...Object.keys(g!.members), ...Object.keys(invites)];
  // Fetch public names only when the roster changes, never on every comments refresh.
  const roster = [g!.rosterVersion ?? 0, Math.floor(Date.now() / 300000)].join('-');
  const names: Record<string, string> = {};
  if (req.nextUrl.searchParams.get('roster') !== roster) {
    const db = getDb();
    const profiles = await db.getAll(...ids.map((id) => db.collection('profiles_v1').doc(id)), {
      fieldMask: ['displayName', 'firstName', 'lastName'],
    });
    for (const doc of profiles) {
      const p = doc.data();
      names[doc.id] =
        p?.displayName || [p?.firstName, p?.lastName].filter(Boolean).join(' ') || doc.id;
    }
  }
  // Check again after fetching profiles so an intervening removal or demotion invalidates the response.
  if (Object.keys(names).length) {
    const latest = (await groupRef(id).get()).data() as Group | undefined;
    if (latest) prune(latest);
    check(
      authorize(latest, user) === role && latest?.rosterVersion === g!.rosterVersion,
      'Membership changed. Refresh the project.',
      409
    );
  }
  return NextResponse.json({
    user,
    role,
    name: g!.name,
    members: g!.members,
    invites,
    roster,
    names,
    comments: g!.comments,
    history: g!.history,
  });
});

function field(v: unknown, max: number) {
  check(typeof v === 'string' && v.trim() && v.length <= max, 'Invalid text');
  return v.trim();
}

export const POST = withValidation(async (req: NextRequest) => {
  const user = await account(req);
  const { action, id, target, role, text } = await readJsonObject(req);
  const db = getDb();
  const limit = db.collection('spaces_group_limits_v1').doc(user);
  await db.runTransaction(async (tx) => {
    const previous = (await tx.get(limit)).data();
    const minute = Math.floor(Date.now() / 60000);
    const count = previous?.minute === minute ? previous.count + 1 : 1;
    check(count <= 60, 'Too many project changes. Retry in a minute.', 429);
    tx.set(limit, { minute, count });
  });
  check(
    typeof action === 'string' &&
      [
        'create',
        'invite',
        'accept',
        'decline',
        'revoke',
        'role',
        'inviteRole',
        'remove',
        'leave',
        'comment',
        'deleteComment',
        'transfer',
        'rename',
      ].includes(action),
    'Unknown project action'
  );
  if (action === 'create') {
    const ref = groupRef('group-' + uid());
    const group: Group = {
      name: field(text, 80),
      presenceCleared: true,
      members: { [user]: 'owner' },
      audience: [user],
      invites: {},
      history: [],
      comments: [],
    };
    log(group, user, 'Created the Space');
    await getDb().runTransaction(async (tx) => {
      const memberships = await tx.get(
        groups().where('audience', 'array-contains', user).limit(100)
      );
      check(memberships.docs.length < 100, 'Project limit reached', 409);
      tx.set(ref, group);
    });
    return NextResponse.json({ id: ref.id, name: group.name });
  }
  const ref = groupRef(field(id, 50));
  const recipient =
    action === 'invite' ? await resolveAccountReference(field(target, 200)) : target;
  const result = await getDb().runTransaction(async (tx) => {
    const g = (await tx.get(ref)).data() as Group | undefined;
    check(g, 'Space unavailable', 403);
    prune(g);
    g.expires ??= {};
    for (const id of Object.keys(g.invites)) g.expires[id] ??= Date.now() + 7 * 86400000;
    if (action === 'accept' || action === 'decline') {
      check(g.invites[user] && !g.members[user], 'Invitation unavailable', 403);
      if (action === 'accept') {
        g.members[user] = g.invites[user];
        log(g, user, 'Joined the Space');
      }
      delete g.invites[user];
    } else {
      const current = authorize(g, user);
      if (action === 'rename') {
        check(current === 'owner', 'Owner required', 403);
        g.name = field(text, 80);
        log(g, user, 'Renamed the project to ' + g.name);
      } else if (action === 'deleteComment') {
        const index = g.comments.findIndex((c) => c.user === target && String(c.at) === text);
        check(index >= 0, 'Comment unavailable', 404);
        check(user === target || current === 'owner', 'Access denied', 403);
        g.comments.splice(index, 1);
        log(g, user, 'Deleted a comment');
      } else if (action === 'comment') {
        check(current !== 'viewer', 'Read only', 403);
        check(g.comments.length < 100, 'Comment limit reached. Remove an old comment first.', 409);
        g.comments = [...g.comments, { user, at: Date.now(), text: field(text, 1000) }];
        log(g, user, 'Posted a comment');
      } else if (action === 'leave') {
        check(current !== 'owner', 'Owners cannot leave');
        delete g.members[user];
        tx.delete(ref.collection('presence').doc(user));
        log(g, user, 'Left the Space');
      } else {
        check(current === 'owner', 'Owner required', 403);
        assertUserId(recipient);
        check(recipient !== user, 'Choose another user');
        if (action === 'invite' || action === 'role' || action === 'inviteRole') {
          check(role === 'editor' || role === 'commenter' || role === 'viewer', 'Invalid role');
          if (action === 'invite') {
            check(
              !g.members[recipient] && !g.invites[recipient],
              'Already invited or a member',
              409
            );
            check(g.audience.length < 50, 'Space is full');
            const aliases = await tx.get(
              getDb().collection('account_aliases').where('userId', '==', recipient).limit(1)
            );
            check(!aliases.empty, 'Unknown SchoolSoft+ account');
            const memberships = await tx.get(
              groups().where('audience', 'array-contains', recipient).limit(100)
            );
            check(memberships.docs.length < 100, 'Recipient project limit reached', 409);
            g.invites[recipient] = role;
            g.expires[recipient] = Date.now() + 7 * 86400000;
            log(g, user, 'Invited ' + recipient + ' as ' + role);
          } else {
            const list = action === 'inviteRole' ? g.invites : g.members;
            check(
              list[recipient] && list[recipient] !== 'owner',
              'Member or invitation unavailable'
            );
            list[recipient] = role;
            log(g, user, 'Changed ' + recipient + ' to ' + role);
          }
        } else if (action === 'transfer') {
          check(Object.hasOwn(g.members, recipient), 'Member unavailable');
          g.members[user] = 'editor';
          g.members[recipient] = 'owner';
          log(g, user, 'Transferred ownership to ' + recipient);
        } else if (action === 'remove') {
          check(g.members[recipient], 'Member unavailable');
          delete g.members[recipient];
          tx.delete(ref.collection('presence').doc(recipient));
          log(g, user, 'Removed ' + recipient);
        } else {
          check(action === 'revoke' && g.invites[recipient], 'Invitation unavailable');
          delete g.invites[recipient];
          log(g, user, 'Revoked invitation for ' + recipient);
        }
      }
    }
    if (
      ['invite', 'accept', 'decline', 'revoke', 'remove', 'leave', 'transfer'].includes(
        String(action)
      )
    )
      g.rosterVersion = (g.rosterVersion ?? 0) + 1;
    prune(g);
    tx.set(ref, g);
    return { ok: true };
  });
  return NextResponse.json(result);
});
