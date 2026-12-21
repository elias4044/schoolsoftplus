import { useState } from 'react';
import { Archive, ArrowUp, Copy, FolderOpen, Trash2 } from 'lucide-react';

import {
  blueprint,
  cloneTopic,
  download,
  makeCard,
  parseTemplate,
  templates,
  titles,
  type Blueprint,
} from '@/lib/spaces/boards';
import { emptyBoard, uid, type Board, type Settings, type Topic } from '@/lib/spaces/model';
import { local, readLocal } from '@/lib/spaces/sync';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Choice } from '@/app/(dashboard)/flashcards/controls';

import { ColorPicker, Range, Reveal, SelectionBox, UploadButton } from './Controls';

type Props = {
  commit: () => Promise<boolean>;
  historyDisabled: boolean;
  panel: string;
  id: string;
  board: Board;
  change: (fn: (b: Board) => Board) => void;
  settings: Settings;
  configure: (patch: Settings) => void;
  active: string;
  switchTopic: (v: string) => void;
  shared: boolean;
  readonly: boolean;
  shortcuts: string[];
  labels: Record<string, string>;
  show: (v: string) => void;
};
async function compressBackground(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8000000)
    throw new Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1100 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error();
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.78, 0.56, 0.35, 0.2]) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length <= 120000) {
        const blob = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error())), 'image/jpeg', quality)
        );
        const result = await (
          await import('./FileCard')
        ).upload(new File([blob], 'Background.jpg', { type: blob.type }));
        return 'file:' + result.ref;
      }
    }
    throw new Error();
  } finally {
    bitmap.close();
  }
}
export default function Panels({
  commit,
  historyDisabled,
  panel,
  id,
  board,
  change,
  settings,
  configure,
  active,
  switchTopic,
  shared,
  readonly,
  shortcuts,
  labels,
  show,
}: Props) {
  const [name, set] = useState('');
  const [query, filter] = useState('');
  const [confirm, ask] = useState('');
  const [notice, say] = useState('');
  const [bp, choose] = useState<Blueprint>();
  const [defaults, save] = useState({
    follow: readLocal('follow', true),
    landing: readLocal('landing', false),
    captureKey: readLocal('captureKey', 'j'),
  });
  const custom = Array.isArray(settings.templates) ? (settings.templates as Blueprint[]) : [];
  function topic(t: Topic, p: Partial<Topic>) {
    change((b) => ({ ...b, topics: b.topics.map((v) => (v.id === t.id ? { ...v, ...p } : v)) }));
  }
  function create(name: string, card?: string) {
    if (!name.trim()) return;
    const t = { id: uid(), name, year: String(new Date().getFullYear()) };
    change((b) => ({
      ...b,
      topics: [...b.topics, t],
      cards: b.cards.map((c) => (c.id === card ? { ...c, topic: t.id } : c)),
    }));
    set('');
  }
  function up<T>(rows: T[], i: number) {
    const copy = [...rows];
    copy.splice(i - 1, 0, ...copy.splice(i, 1));
    return copy;
  }
  function device(p: Partial<typeof defaults>) {
    save({ ...defaults, ...p });
    for (const [k, v] of Object.entries(p)) if (!local(k, v)) say('Browser storage unavailable.');
  }
  const archive = board.cards.filter((c) => c.archived);
  if (panel === 'Topics')
    return (
      <>
        {!readonly && (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              create(name);
            }}
          >
            <Input placeholder="New topic" value={name} onChange={(e) => set(e.target.value)} />
            <Button type="submit" disabled={!name.trim()}>
              Create
            </Button>
          </form>
        )}
        <Input
          placeholder="Find topics or school years"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        {board.topics.map(
          (t, i) =>
            [t.year, t.name, t.description]
              .join(' ')
              .toLowerCase()
              .includes(query.toLowerCase()) && (
              <div key={t.id} className="grid gap-2 rounded-xl border p-3">
                <button
                  className="flex items-center gap-2 text-left font-semibold"
                  disabled={t.archived}
                  onClick={() => switchTopic(t.id)}
                >
                  <FolderOpen color={t.color} />
                  {t.icon} {t.name} ·{' '}
                  {board.cards.filter((c) => !c.archived && c.topic === t.id).length} materials{' '}
                  {t.archived ? '(archived)' : ''}
                </button>
                {!readonly && (
                  <Reveal title={<> Edit topic</>}>
                    <div className="mt-2 grid gap-2">
                      {(['name', 'description', 'icon', 'year'] as const).map((k) => (
                        <Input
                          aria-label={k}
                          key={k}
                          placeholder={k}
                          value={t[k] ?? ''}
                          onChange={(e) => topic(t, { [k]: e.target.value })}
                        />
                      ))}
                      <div className="flex flex-wrap items-center gap-2">
                        <ColorPicker
                          aria-label="Topic color"

                          value={t.color || '#607fff'}
                          onChange={(next) => topic(t, { color: next })}
                        />
                        <Button
                          disabled={!i}
                          aria-label="Move up"
                          variant="secondary"
                          onClick={() => change((b) => ({ ...b, topics: up(b.topics, i) }))}
                        >
                          <ArrowUp />
                        </Button>
                        <Button variant="secondary" onClick={() => change((b) => cloneTopic(b, t))}>
                          <Copy />
                          Copy
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => topic(t, { archived: !t.archived })}
                        >
                          <Archive />
                          {t.archived ? 'Restore' : 'Archive'}
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() =>
                            confirm === t.id
                              ? change((b) => ({
                                  ...b,
                                  topics: b.topics.filter((x) => x.id !== t.id),
                                  cards: b.cards.map((c) =>
                                    c.topic === t.id ? { ...c, topic: undefined } : c
                                  ),
                                }))
                              : ask(t.id)
                          }
                        >
                          <Trash2 />
                          {confirm === t.id ? 'Delete topic and keep materials' : 'Delete'}
                        </Button>
                      </div>
                    </div>
                  </Reveal>
                )}
              </div>
            )
        )}
        {!readonly &&
          board.cards
            .filter((c) => !c.topic && c.data?.entityType === 'PLANNING' && !c.archived)
            .slice(0, 6)
            .map((c) => (
              <Button variant="secondary" key={c.id} onClick={() => create(c.title, c.id)}>
                Use planning · {c.title}
              </Button>
            ))}
      </>
    );
  if (readonly) return <p>Only editors can change this board.</p>;
  if (panel === 'Templates' && !shared) {
    const choices = Object.entries(templates).map(
      ([name, list]) => ({ name, cards: list.map((kind) => ({ kind })) }) as Blueprint
    );
    return (
      <>
        <div className="sp-buttons">
          {[...choices, ...custom].map((t, i) => (
            <button key={i} onClick={() => choose(t)}>
              {t.name}
            </button>
          ))}
        </div>
        {bp && (
          <div className="grid gap-2 rounded-xl border p-3">
            <strong>{bp.name}</strong>
            <p className="text-sm">Remov optional cards from the preview before applying.</p>
            <div className="flex flex-wrap gap-1">
              {bp.cards.map((c, i) => (
                <Button
                  key={i}
                  size="sm"
                  variant="secondary"
                  onClick={() => choose({ ...bp, cards: bp.cards.filter((_, j) => i !== j) })}
                >
                  {titles[c.kind]} ×
                </Button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  const t = { id: uid(), name: bp.name };
                  change((b) => ({
                    ...b,
                    topics: active ? b.topics : [...b.topics, t],
                    cards: [
                      ...b.cards,
                      ...bp.cards.map((c) => makeCard(c.kind, { ...c, topic: active || t.id })),
                    ],
                  }));
                  switchTopic(active || t.id);
                }}
              >
                {active ? 'Append to topic' : 'Create topic'}
              </Button>
              <Button variant="secondary" onClick={() => download('template', bp)}>
                Export
              </Button>
            </div>
          </div>
        )}
        <Input placeholder="Template name" value={name} onChange={(e) => set(e.target.value)} />
        <Button
          disabled={!name.trim()}
          onClick={() => {
            configure({
              templates: [
                ...custom,
                bp
                  ? { ...bp, name }
                  : blueprint(
                      name,
                      board.cards.filter((c) => !c.archived && (!active || active === c.topic))
                    ),
              ],
            });
            set('');
            choose(undefined);
          }}
        >
          {bp ? 'Save preview as copy' : 'Save layout without content'}
        </Button>
        <label>
          Import template
          <UploadButton
            accept=".json"
            onChange={async (e) => {
              try {
                const file = e.target.files?.[0];
                if (!file || file.size > 300000) throw Error();
                choose(parseTemplate(JSON.parse(await file.text())));
                say('');
              } catch {
                say('Invalid template');
              }
            }}
          />
        </label>
        <p role="status">{notice}</p>
      </>
    );
  }
  if (panel === 'Archive')
    return (
      <>
        {!archive.length && <p>No archived cards.</p>}
        {archive.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-2">
            <span>{c.title}</span>
            <Button
              variant="secondary"
              onClick={() =>
                change((b) => ({
                  ...b,
                  cards: b.cards.map((v) => (v.id === c.id ? { ...v, archived: false } : v)),
                }))
              }
            >
              Restore
            </Button>
            <Button
              variant="destructive"
              onClick={() =>
                confirm === c.id
                  ? change((b) => ({
                      ...b,
                      cards: b.cards.filter((v) => v.id !== c.id),
                      edges: b.edges.filter((e) => e.from !== c.id && e.to !== c.id),
                    }))
                  : ask(c.id)
              }
            >
              {confirm === c.id ? 'Confirm removal' : 'Remove from board'}
            </Button>
          </div>
        ))}
      </>
    );
  if (panel === 'Data')
    return (
      <>
        <Button onClick={() => download('space-' + id, board)}>Export board JSON</Button>
        {!shared && (
          <>
            <p>
              Restore an exported board as a replacement. Export your current version first.
              External notes, decks and files remain linked by ID.
            </p>
            <UploadButton
              accept=".json"
              onChange={async (e) => {
                try {
                  const file = e.target.files?.[0];
                  if (!file || file.size > 700000) throw Error();
                  const value = JSON.parse(await file.text());
                  const validateBoard: typeof import('@/lib/spaces/validation').validateBoard = (
                    await import('@/lib/spaces/validation')
                  ).validateBoard;
                  validateBoard(value, false);
                  change(() => value);
                  say(
                    (await commit())
                      ? 'Board restored.'
                      : 'Restore not confirmed. Check sync status.'
                  );
                } catch {
                  say('Could not restore this backup.');
                }
              }}
            />
            <Button
              variant="destructive"
              onClick={() => {
                if (confirm === 'clear') {
                  change(() => ({ ...emptyBoard(), settings: { autoLink: false } }));
                  say('Board cleared. Linked school materials are preserved.');
                  ask('');
                } else ask('clear');
              }}
            >
              {confirm === 'clear'
                ? 'Confirm clearing all personal board content'
                : 'Clear workspace'}
            </Button>
          </>
        )}
        <p role="status">{notice}</p>
      </>
    );
  const toggles = {
    snap: 'Snap cards',
    locked: 'Lock layout',
    minimap: 'Minimap',
    glass: 'Glass cards',
    motion: 'Animations',
    ...(!shared
      ? {
          autoLink: 'Automatically link school materials',
          privacy: 'Hide personal material previews',
          hidePast: 'Hide completed coursework',
          tracking: historyDisabled ? 'History disabled in Storage & privacy' : 'Activity history',
          summaries: 'Lesson summaries',
          autoNote: 'Create a lesson notebook card',
        }
      : {}),
  };
  return (
    <>
      <p className="text-muted-foreground text-sm">
        {active ? 'Topic overrides' : 'Subject preferences'}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice
          label="Paper"
          options={{ dots: 'Dots', lines: 'Ruled', squares: 'Squared', plain: 'Plain' }}
          value={String(settings.paper || 'dots')}
          change={(paper) => configure({ paper })}
        />
        <Choice
          label="Connections"
          options={{
            always: 'Show connections',
            hover: 'On hover',
            selection: 'On selection',
            hidden: 'Hide connections',
          }}
          value={settings.lines ?? 'always'}
          change={(lines) => configure({ lines: lines as Settings['lines'] })}
        />
        <Choice
          label="Typography"
          options={{ sans: 'Default font', serif: 'Serif', mono: 'Monospace' }}
          value={String(settings.font || 'sans')}
          change={(font) => configure({ font })}
        />
        {!shared && (
          <div className="space-y-2 sm:col-span-2">
            <label className="grid gap-1">
              Background image
              <UploadButton
                accept="image/png,image/jpeg,image/webp"

                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    configure({ wallpaper: await compressBackground(file) });
                    say('Background uploaded to private storage.');
                  } catch (error) {
                    say(
                      error instanceof Error && error.message
                        ? error.message
                        : 'Choose a smaller JPEG, PNG or WebP under 8 MB.'
                    );
                  }
                }}
              />
            </label>
            {!!settings.wallpaper && (
              <Button variant="secondary" onClick={() => configure({ wallpaper: '' })}>
                Clear image
              </Button>
            )}
          </div>
        )}
        {(['accent', 'background'] as const).map((k) => (
          <label key={k} className="flex items-center gap-3 capitalize">
            {k}
            <ColorPicker
              aria-label={k}

              value={settings[k] || '#6381ef'}
              onChange={(next) => configure({ [k]: next })}
            />
          </label>
        ))}
        {(['radius', 'spacing', 'opacity'] as const).map((k) => (
          <label key={k} className="grid capitalize">
            {k}
            <Range
              label={k}

              min={k === 'opacity' ? 55 : k === 'spacing' ? 8 : 0}
              max={k === 'opacity' ? 100 : 48}
              value={Number(settings[k] ?? (k === 'opacity' ? 96 : 16))}
              onChange={(next) => configure({ [k]: next })}
            />
          </label>
        ))}
        {Object.entries(toggles).map(([k, label]) => (
          <label key={k}>
            <SelectionBox
              disabled={k === 'tracking' && historyDisabled}
              checked={Boolean(
                settings[k] ?? ['autoLink', 'motion', 'tracking', 'summaries'].includes(k)
              )}
              onChange={(next) => configure({ [k]: next })}
            />{' '}
            {label}
          </label>
        ))}
      </div>
      {!shared && (
        <>
          <Reveal title={<> Quick actions</>}>
            {Object.entries(labels).map(([k, label]) => (
              <div key={k} className="flex items-center justify-between">
                <label>
                  <SelectionBox
                    checked={shortcuts.includes(k)}
                    onChange={() =>
                      configure({
                        shortcuts: shortcuts.includes(k)
                          ? shortcuts.filter((v) => v !== k)
                          : [...shortcuts, k],
                      })
                    }
                  />{' '}
                  {label}
                </label>
                {shortcuts.includes(k) && (
                  <Button
                    aria-label={'Move ' + label + ' up'}
                    disabled={!shortcuts.indexOf(k)}
                    variant="ghost"
                    onClick={() => configure({ shortcuts: up(shortcuts, shortcuts.indexOf(k)) })}
                  >
                    <ArrowUp />
                  </Button>
                )}
              </div>
            ))}
          </Reveal>
          <Reveal title={<> Device defaults</>}>
            <div className="grid gap-3 py-3">
              <Choice
                label="Quick capture shortcut"
                options={{ j: 'Alt + J', b: 'Alt + B', y: 'Alt + Y', off: 'Disabled' }}
                value={defaults.captureKey}
                change={(captureKey) => device({ captureKey })}
              />
              <label>
                <SelectionBox
                  checked={defaults.follow}
                  onChange={() => device({ follow: !defaults.follow })}
                />{' '}
                Follow lessons on open
              </label>
              <label>
                <SelectionBox
                  checked={defaults.landing}
                  onChange={() => device({ landing: !defaults.landing })}
                />{' '}
                Open Spaces after sign-in
              </label>
              <Button
                variant="secondary"
                onClick={() => {
                  const { mode, accent, background, font, radius, spacing, opacity, paper, lines } =
                    settings;
                  say(
                    local('defaults', {
                      mode,
                      accent,
                      background,
                      font,
                      radius,
                      spacing,
                      opacity,
                      paper,
                      lines,
                    })
                      ? 'Appearance saved for new subjects.'
                      : 'Storage unavailable.'
                  );
                }}
              >
                Use appearance for new subjects
              </Button>
            </div>
          </Reveal>
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          onClick={() =>
            change((b) => ({
              ...b,
              cards: b.cards.map((c) =>
                !active || c.topic === active ? { ...c, layout: undefined } : c
              ),
            }))
          }
        >
          Reset layout
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            configure({
              mode: 'grid',
              paper: 'dots',
              accent: undefined,
              background: undefined,
              glass: false,
              spacing: 16,
              opacity: 96,
              radius: 14,
              font: 'sans',
            })
          }
        >
          Reset appearance
        </Button>
        <Button onClick={() => show('')}>Done</Button>
      </div>
      <p role="status">{notice}</p>
    </>
  );
}
