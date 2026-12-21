import { useEffect, useState } from 'react';
import { Check, Pencil, Search, UserPlus, Users, X } from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import type { Details } from './Share';
import { useSpaceDialog } from './SpaceDialog';
import { Choice, row, stack } from './ToolControls';

const roles: [string, string][] = [
  ['viewer', 'Viewer'],
  ['commenter', 'Commenter'],
  ['editor', 'Editor'],
];
const description: Record<string, string> = {
  viewer: 'Can view the board and read comments.',
  commenter: 'Can view and post comments.',
  editor: 'Can edit the board and post comments.',
};
type User = { username: string; displayName: string };
type Act = (action: string, params: Record<string, string>, done?: () => void) => void;

function Invite({ info, act }: { info: Details; act: Act }) {
  const [query, type] = useState('');
  const [selected, choose] = useState<User>();
  const [role, access] = useState('viewer');
  const [results, set] = useState<User[]>([]);
  const [status, say] = useState('');
  const q = query.trim();
  useEffect(() => {
    if (selected || q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { users } = await apiFetch<{ users: User[] }>('/api/users/search', {
          params: { q },
          cache: 'no-store',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        set(users);
        say(users.length ? '' : 'No matches. You can still invite by exact username or ID.');
      } catch {
        if (!controller.signal.aborted) say('Search unavailable. Try an exact username or ID.');
      }
    }, 240);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, selected]);
  function reset() {
    choose(undefined);
    type('');
    set([]);
    say('');
  }
  const target = selected?.username || q;
  const taken = (id: string) =>
    id === info.user || Object.hasOwn(info.members, id) || Object.hasOwn(info.invites, id);
  return (
    <form
      className={stack + ' bg-muted/25 rounded-xl border p-3'}
      onSubmit={(e) => {
        e.preventDefault();
        if (target && !taken(target)) act('invite', { target, role }, reset);
      }}
    >
      <strong className={row}>
        <UserPlus className="text-brand-strong size-4" />
        Invite someone
      </strong>
      {selected ? (
        <div className={row + ' bg-background rounded-lg p-2'}>
          <span className="min-w-0 flex-1">
            {selected.displayName} · {selected.username}
          </span>
          <Button variant="ghost" type="button" aria-label="Clear selection" onClick={reset}>
            <X />
          </Button>
        </div>
      ) : (
        <>
          <Input
            aria-label="Search users"
            autoComplete="off"
            maxLength={100}
            placeholder="Search by username or ID"
            value={query}
            onChange={(e) => {
              const value = e.target.value;
              type(value);
              if (value.trim() !== q) {
                set([]);
                say(value.trim().length < 2 ? '' : 'Searching…');
              }
            }}
          />
          {status && (
            <small role="status" className="text-muted-foreground">
              {status}
            </small>
          )}
          {results.length > 0 && (
            <div className="bg-background grid max-h-48 overflow-auto rounded-lg border p-1">
              {results.map((u) => (
                <button
                  type="button"
                  key={u.username}
                  disabled={taken(u.username)}
                  onClick={() => choose(u)}
                  className="hover:bg-muted focus-visible:bg-muted flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-left disabled:opacity-60"
                >
                  <span>
                    <strong className="block">{u.displayName}</strong>
                    <small>{u.username}</small>
                  </span>
                  {taken(u.username) ? (
                    info.invites[u.username] ? (
                      'Invited'
                    ) : (
                      'Member'
                    )
                  ) : (
                    <UserPlus className="size-4 shrink-0" />
                  )}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <div className={row}>
        <Choice label="Invite as" options={roles} value={role} onChange={access} />
        <Button type="submit" disabled={!target || taken(target)}>
          <UserPlus />
          Invite
        </Button>
      </div>
      <small className="text-muted-foreground">
        {description[role]} Only owners manage access.
      </small>
    </form>
  );
}

export default function ProjectMembers({ info, act }: { info: Details; act: Act }) {
  const ask = useSpaceDialog();
  const [query, filter] = useState('');
  const [scope, show] = useState('all');
  const [draft, rename] = useState<string>();
  const owner = info.role === 'owner';
  const entries = Object.entries({ ...info.members, ...info.invites });
  const visible = entries.filter(([id, role]) => {
    const text = [info.names[id], id, role].join(' ').toLowerCase();
    return (
      text.includes(query.trim().toLowerCase()) &&
      (scope === 'all' || (scope === 'pending' ? info.invites[id] : role === scope))
    );
  });
  return (
    <div className={stack + ' gap-3'}>
      {draft !== undefined && owner ? (
        <form
          className={row}
          onSubmit={(e) => {
            e.preventDefault();
            act('rename', { text: draft }, () => rename(undefined));
          }}
        >
          <Input
            className="min-w-32 flex-1"
            aria-label="Project name"
            maxLength={80}
            value={draft}
            onChange={(e) => rename(e.target.value)}
          />
          <Button disabled={!draft.trim()} aria-label="Save name">
            <Check />
          </Button>
          <Button
            variant="ghost"
            type="button"
            aria-label="Cancel rename"
            onClick={() => rename(undefined)}
          >
            <X />
          </Button>
        </form>
      ) : (
        <div className={row}>
          <h3 className="min-w-0 flex-1 text-lg font-semibold">{info.name}</h3>
          {owner && (
            <Button variant="ghost" onClick={() => rename(info.name)}>
              <Pencil />
              Rename
            </Button>
          )}
        </div>
      )}
      {owner && <Invite info={info} act={act} />}
      <div className={row}>
        <Users className="size-4" />
        <strong>{Object.keys(info.members).length} members</strong>
        {owner && (
          <small className="text-muted-foreground">
            {Object.keys(info.invites).length} pending · {50 - entries.length} places left
          </small>
        )}
      </div>
      <div className={row}>
        <div className="relative min-w-36 flex-1">
          <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
          <Input
            className="pl-9"
            placeholder="Find a member"
            aria-label="Find a member"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
        </div>
        <Choice
          label="Filter members"
          value={scope}
          onChange={show}
          options={[
            ['all', 'All roles'],
            ['owner', 'Owner'],
            ...roles,
            ...(owner ? [['pending', 'Pending'] as [string, string]] : []),
          ]}
        />
      </div>
      <div className="grid min-w-0 divide-y">
        {visible.map(([id, role]) => {
          const pending = !!info.invites[id],
            name = info.names[id] || id;
          return (
            <div className={row + ' py-2'} key={id}>
              <div className="min-w-32 flex-1">
                <strong>
                  {name}
                  {id === info.user ? ' (you)' : ''}
                </strong>
                <small className="text-muted-foreground block">
                  {name !== id ? id + ' · ' : ''}
                  {pending
                    ? 'Invitation pending'
                    : role === 'owner'
                      ? 'Manages this project'
                      : description[role]}
                </small>
              </div>
              {owner && role !== 'owner' ? (
                <div className={row + ' min-w-0'}>
                  <Choice
                    label={'Access for ' + name}
                    options={roles}
                    value={role}
                    onChange={(value) =>
                      act(pending ? 'inviteRole' : 'role', { target: id, role: value })
                    }
                  />
                  <Button
                    variant="ghost"
                    aria-label={(pending ? 'Revoke invitation for ' : 'Remove ') + name}
                    onClick={async () => {
                      if (
                        await ask(
                          (pending ? 'Revoke invitation for ' : 'Remove ') + name + ' (' + id + ')?'
                        )
                      )
                        act(pending ? 'revoke' : 'remove', { target: id });
                    }}
                  >
                    {pending ? 'Revoke' : 'Remove'}
                  </Button>
                  {!pending && (
                    <Button
                      variant="ghost"
                      onClick={async () => {
                        if (
                          await ask(
                            'Make ' +
                              name +
                              ' the owner? You will become an editor and lose project management access.'
                          )
                        )
                          act('transfer', { target: id });
                      }}
                    >
                      Transfer ownership
                    </Button>
                  )}
                </div>
              ) : (
                <span className="bg-muted rounded-lg px-2 py-1 text-xs capitalize">{role}</span>
              )}
            </div>
          );
        })}
        {!visible.length && <p>No members match this filter.</p>}
      </div>
    </div>
  );
}
