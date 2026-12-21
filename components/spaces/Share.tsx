'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Users } from 'lucide-react';

import { useAuth } from '@/lib/auth-context';
import { accountFetch } from '@/lib/browser-accounts';
import { canEdit, emptyBoard, uid, type Board, type Card } from '@/lib/spaces/model';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { Reveal, SelectionBox } from './Controls';
import ProjectMembers from './ProjectMembers';
import { useSpaceDialog } from './SpaceDialog';
import { row, stack } from './ToolControls';

type Props = { id: string; select: (id: string, name: string) => void; board: Board };
type Space = { id: string; name: string; role: string; pending: boolean };
type Message = { user: string; text: string; at: number };
export type Details = {
  name: string;
  roster: string;
  names: Record<string, string>;
  user: string;
  role: string;
  members: Record<string, string>;
  invites: Record<string, string>;
  comments: Message[];
  history: Message[];
};
const endpoint = '/api/spaces/groups';
async function request<T>(url: string, body?: unknown, method = 'POST'): Promise<T> {
  const res = await accountFetch(
    url,
    body
      ? {
          signal: AbortSignal.timeout(20000),
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }
      : { signal: AbortSignal.timeout(20000), cache: 'no-store' }
  );
  const data = await res.json();
  if (!res.ok)
    throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status });
  return data;
}
const groupUrl = (id: string) => endpoint + '?id=' + encodeURIComponent(id);
const boardUrl = (id: string) => '/api/spaces?id=' + encodeURIComponent(id);
export default function Share(props: Props) {
  const { session } = useAuth();
  const [managed, manage] = useState(props.id);
  return (
    <Panel
      key={managed + ':' + session?.userId}
      {...props}
      id={managed}
      current={props.id}
      manage={manage}
    />
  );
}
function Panel({
  id,
  select,
  board,
  current,
  manage,
}: Props & { current: string; manage: (id: string) => void }) {
  const ask = useSpaceDialog();
  const shared = id.startsWith('group-');
  const [spaces, list] = useState<Space[]>();
  const [info, details] = useState<Details>();
  const [name, rename] = useState('');
  const [filter, search] = useState('');
  const roster = useRef('');
  const [comment, compose] = useState('');
  const [chosen, choose] = useState<string[]>([]);
  const [busy, working] = useState(false);
  const [error, fail] = useState('');
  const [notice, say] = useState('');
  const [revision, refresh] = useState(0);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useEffect(() => {
    let live = true,
      timer: ReturnType<typeof setTimeout>;
    async function load() {
      if (document.hidden) {
        timer = setTimeout(load, 6000);
        return;
      }
      try {
        const result = shared ? undefined : await request<{ groups: Space[] }>(endpoint);
        if (!live) return;
        if (result) list(result.groups);
        const group = shared
          ? await request<Details>(groupUrl(id) + '&roster=' + encodeURIComponent(roster.current))
          : undefined;
        if (live) {
          roster.current = group?.roster ?? '';
          details((prev) =>
            group && prev?.roster === group.roster ? { ...group, names: prev.names } : group
          );
          fail('');
        }
      } catch (e) {
        if (live) {
          roster.current = '';
          details(undefined);
          fail((e as Error).message);
        }
      }
      if (live) timer = setTimeout(load, 6000);
    }
    void load();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, shared, revision]);
  async function run(fn: () => Promise<void>) {
    working(true);
    say('');
    try {
      await fn();
      refresh((n) => n + 1);
    } catch (e) {
      say((e as Error).message);
    } finally {
      working(false);
    }
  }
  function act(action: string, params: Record<string, string> = {}, done?: () => void) {
    void run(async () => {
      await request(endpoint, { id, action, ...params });
      if (!active.current) return;
      done?.();
      if (action === 'invite') say('Invitation sent.');
      if (action === 'role' || action === 'inviteRole') say('Access updated.');
      if (action === 'rename' && current === id) select(id, params.text.trim());
      if (action === 'leave') {
        manage('');
        if (current === id) select('', '');
      }
    });
  }
  const materials = board.cards.filter(
    (c) =>
      !c.archived &&
      [
        'sticky',
        'note',
        'deck',
        'summary',
        'quiz',
        'code',
        'formula',
        'resource',
        'timeline',
        'tasks',
        'countdown',
      ].includes(c.kind)
  );
  function copy(space: Space) {
    void run(async () => {
      const url = boardUrl(space.id);
      const current = await request<{ board: Board | null; version: number }>(url);
      const dest = current.board ?? emptyBoard();
      const additions: Card[] = [];
      async function convert(c: Card): Promise<Card> {
        const base = { id: uid(), title: c.title };
        if (c.kind === 'deck' && c.ref) {
          const { cards } = await request<{ cards: { front: string; back: string }[] }>(
            '/api/flashcards/' + encodeURIComponent(c.ref)
          );
          return {
            ...base,
            kind: 'quiz',
            data: { entries: cards.map((f) => ({ id: uid(), text: f.front, detail: f.back })) },
          };
        }
        if (c.kind === 'note' && c.ref) {
          const { note } = await request<{ note: { content: string } }>(
            '/api/notes/' + encodeURIComponent(c.ref)
          );
          return { ...base, kind: 'sticky', text: note.content };
        }
        const keys = new Map<string, string>();
        if (Array.isArray(c.data?.entries)) for (const e of c.data.entries) keys.set(e.id, uid());
        const entries = Array.isArray(c.data?.entries)
          ? c.data.entries.map((e) => ({
              id: keys.get(e.id)!,
              parent: keys.get(e.parent),
              done: e.done,
              due: e.due,
              priority: e.priority,
              repeat: e.repeat,
              category: e.category,
              text: String(e.text ?? ''),
              detail: String(e.detail ?? ''),
            }))
          : undefined;
        return {
          ...base,
          kind: c.kind === 'note' ? 'sticky' : c.kind === 'deck' ? 'quiz' : c.kind,
          text: c.text ?? '',
          data: {
            entries,
            ...Object.fromEntries(
              Object.entries(c.data ?? {}).filter(([key]) =>
                ['url', 'code', 'language', 'style', 'size', 'paper', 'date', 'lead'].includes(key)
              )
            ),
          },
        };
      }
      const selected = materials.filter((c) => chosen.includes(c.id));
      for (let i = 0; i < selected.length; i += 4)
        additions.push(...(await Promise.all(selected.slice(i, i + 4).map(convert))));
      await request(
        url,
        { version: current.version, board: { ...dest, cards: [...dest.cards, ...additions] } },
        'PUT'
      );
      choose([]);
      say('Copied to ' + space.name);
    });
  }
  const owner = info?.role === 'owner';
  return (
    <div className={stack + ' text-sm wrap-anywhere'}>
      {error && (
        <p role="alert">
          {error}{' '}
          <Button variant="link" onClick={() => refresh((n) => n + 1)}>
            Retry
          </Button>
        </p>
      )}
      <p role="status">
        {notice || (!(shared ? info : spaces) && !error ? 'Loading Spaces…' : '')}
      </p>
      <fieldset disabled={busy} className={stack + ' gap-4'}>
        {shared ? (
          <div className={row}>
            <Button variant="ghost" onClick={() => manage('')}>
              <ArrowLeft />
              All projects
            </Button>
            {current !== id && info && (
              <Button className="ml-auto" onClick={() => select(id, info.name)}>
                Open board
              </Button>
            )}
          </div>
        ) : (
          <>
            <form
              className={row}
              onSubmit={(e) => {
                e.preventDefault();
                void run(async () => {
                  const space = await request<Space>(endpoint, { action: 'create', text: name });
                  if (active.current) {
                    rename('');
                    select(space.id, space.name);
                  }
                });
              }}
            >
              <Input
                className="min-w-32 flex-1"
                aria-label="New Space name"
                placeholder="Group project name"
                value={name}
                onChange={(e) => rename(e.target.value)}
                maxLength={80}
              />
              <Button disabled={!name.trim()}>Create Space</Button>
            </form>
            {!shared && materials.length > 0 && (
              <Reveal title={<> Copy personal materials ({chosen.length})</>}>
                <p className="text-muted-foreground my-2">
                  Everyone in the destination can read selected items in full, including note text,
                  task lists, questions and answers. Decks become independent quizzes. Attachments,
                  links to school records and study history stay private.
                </p>
                {materials.map((c) => (
                  <label key={c.id} className="flex items-start gap-2 border-t py-3">
                    <SelectionBox
                      checked={chosen.includes(c.id)}
                      onChange={(next) =>
                        choose(next ? [...chosen, c.id] : chosen.filter((k) => k !== c.id))
                      }
                    />
                    <span className="whitespace-pre-wrap">
                      <strong>
                        {c.title} · {c.kind}
                      </strong>
                      {c.text && '\n' + c.text}
                    </span>
                  </label>
                ))}
              </Reveal>
            )}
            {spaces?.length === 0 && <p>No shared Spaces or invitations yet.</p>}
            {spaces && spaces.length > 1 && (
              <Input
                aria-label="Search projects"
                placeholder="Search projects"
                value={filter}
                onChange={(e) => search(e.target.value)}
              />
            )}
            {spaces
              ?.filter((s) => s.name.toLowerCase().includes(filter.trim().toLowerCase()))
              .map((s) => (
                <div key={s.id} className={row + ' rounded-xl border p-3'}>
                  <div className="min-w-24 flex-1">
                    <strong>{s.name}</strong>
                    <p className="text-muted-foreground">
                      {s.pending ? 'Invitation · ' : ''}
                      {s.role}
                    </p>
                  </div>
                  {s.pending ? (
                    <>
                      <Button onClick={() => act('accept', { id: s.id })}>Join</Button>
                      <Button variant="ghost" onClick={() => act('decline', { id: s.id })}>
                        Decline
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button variant="ghost" onClick={() => manage(s.id)}>
                        <Users />
                        {s.role === 'owner' ? 'Manage' : 'Members'}
                      </Button>
                      <Button variant="secondary" onClick={() => select(s.id, s.name)}>
                        Open
                      </Button>
                      {!shared && chosen.length > 0 && canEdit(s.role) && (
                        <Button
                          aria-label={'Copy selected text to ' + s.name}
                          onClick={() => copy(s)}
                        >
                          Copy here
                        </Button>
                      )}
                    </>
                  )}
                </div>
              ))}
          </>
        )}
        {info && (
          <>
            <ProjectMembers info={info} act={act} />
            {!owner && info.role !== 'owner' && (
              <Button
                variant="outline"
                onClick={async () => {
                  if (await ask('Leave this Space?'))
                    act('leave', {}, () => {
                      details(undefined);
                      say('You left the Space.');
                    });
                }}
              >
                Leave Space
              </Button>
            )}
            <h3 className="font-semibold">Comments</h3>
            {info.role !== 'viewer' && (
              <form
                className={row}
                onSubmit={(e) => {
                  e.preventDefault();
                  act('comment', { text: comment }, () => compose(''));
                }}
              >
                <Input
                  aria-label="Group comment"
                  className="min-w-32 flex-1"
                  maxLength={1000}
                  value={comment}
                  onChange={(e) => compose(e.target.value)}
                  placeholder="Write a comment"
                />
                <Button disabled={!comment.trim()}>Post</Button>
              </form>
            )}
            {!info.comments.length && <p>No comments yet.</p>}
            <Messages
              names={info.names}
              items={[...info.comments].reverse()}
              actions={(m) =>
                (info.user === m.user || info.role === 'owner') && (
                  <Button
                    variant="ghost"
                    onClick={async () => {
                      if (await ask('Delete this comment?'))
                        act('deleteComment', { target: m.user, text: String(m.at) });
                    }}
                  >
                    Delete
                  </Button>
                )
              }
            />
            <Reveal title={<> Recent activity</>}>
              <Messages names={info.names} items={info.history} />
            </Reveal>
          </>
        )}
      </fieldset>
    </div>
  );
}
function Messages({
  items,
  names,
  actions,
}: {
  actions?: (m: Message) => React.ReactNode;
  items: Message[];
  names: Record<string, string>;
}) {
  return (
    <ol className="divide-y">
      {items.map((m, i) => (
        <li className="py-2" key={m.at + '-' + i}>
          <small className="text-muted-foreground">
            {names[m.user] || m.user} · {new Date(m.at).toLocaleString()}
          </small>
          <p className="whitespace-pre-wrap">{m.text}</p>
          {actions?.(m)}
        </li>
      ))}
    </ol>
  );
}
