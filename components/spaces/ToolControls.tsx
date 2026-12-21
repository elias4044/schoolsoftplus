import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react';

import { fetchSubjectAssignments, type DetailAssignment } from '@/lib/cache/subjects';
import { uid, type WidgetProps } from '@/lib/spaces/model';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { useSpaceDialog } from './SpaceDialog';

export const row = 'flex flex-wrap items-center gap-1.5';
export const stack = 'grid min-w-0 grid-cols-1 gap-2';
export function Action(props: ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      size="sm"
      variant="soft"
      className="h-auto min-h-9 max-w-full px-2 whitespace-normal"
      {...props}
    />
  );
}
export function Copy({ text }: { text: string }) {
  const [message, set] = useState('');
  return (
    <Action
      disabled={!text}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          set('Copied');
        } catch {
          set('Copy failed');
        }
        setTimeout(() => set(''), 1800);
      }}
    >
      <span role="status">{message || 'Copy'}</span>
    </Action>
  );
}
export function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: (string | [string, string])[];
  onChange: (value: string) => void;
}) {
  return (
    <Select value={value || '_'} onValueChange={(v) => onChange(v === '_' ? '' : v)}>
      <SelectTrigger
        className="min-h-9 w-auto max-w-full min-w-0 flex-auto py-1"
        aria-label={label}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => {
          const [key, text] = typeof option === 'string' ? [option, option] : option;
          return (
            <SelectItem key={key} value={key || '_'}>
              {text}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}
export function useDeadlines(p: WidgetProps, active = true) {
  const [items, set] = useState<DetailAssignment[]>([]);
  const [failed, error] = useState(false);
  const [attempt, retry] = useState(0);
  const enabled = active && !p.shared && !!p.subjectId;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    function refresh(force = false) {
      fetchSubjectAssignments(p.subjectId, force)
        .then((list) => {
          if (live) {
            set(list.filter((a) => a.entityType === 'ASSIGNMENT'));
            error(false);
          }
        })
        .catch(() => {
          if (live) error(true);
        });
    }
    refresh(attempt > 0);
    const interval = setInterval(refresh, 300000);
    return () => {
      live = false;
      clearInterval(interval);
    };
  }, [p.subjectId, enabled, attempt]);
  return {
    items: enabled ? items : [],
    warning:
      enabled && failed ? (
        <Action onClick={() => retry(attempt + 1)}>Retry SchoolSoft</Action>
      ) : null,
  };
}
export function Assignment({
  items,
  value,
  change,
}: {
  items: DetailAssignment[];
  value?: string;
  change: (v: string) => void;
}) {
  return (
    <Choice
      label="Assignment"
      value={value || ''}
      options={[
        ['', 'No assignment'],
        ...items.map((a) => [String(a.id), a.title] as [string, string]),
      ]}
      onChange={change}
    />
  );
}
export type Entry = {
  id: string;
  text: string;
  done?: boolean;
  parent?: string;
  due?: string;
  priority?: string;
  assignee?: string;
  repeat?: string;
  anchor?: number;
  previous?: string;
  assignment?: string;
  category?: string;
  detail?: string;
  note?: string;
  topic?: string;
};
export function useEntries(p: WidgetProps) {
  const ask = useSpaceDialog();
  const data = p.card.data ?? {};
  const entries: Entry[] = Array.isArray(data.entries)
    ? data.entries.filter((e) => e && typeof e.id === 'string' && typeof e.text === 'string')
    : [];
  function save(next: Entry[], extra: Record<string, unknown> = {}) {
    if (!p.readOnly) p.update({ data: { ...data, ...extra, entries: next } });
  }
  function edit(e: Entry, patch: Partial<Entry>) {
    save(entries.map((item) => (item === e ? { ...e, ...patch } : item)));
  }
  function append(patch: Partial<Entry> = {}) {
    save([...entries, { id: uid(), text: '', ...patch }]);
  }
  const latest = useRef({ entries, save, readOnly: p.readOnly });
  useLayoutEffect(() => {
    latest.current = { entries, save, readOnly: p.readOnly };
    return () => {
      latest.current.readOnly = true;
    };
  });
  async function remove(e: Entry) {
    if (await ask('Remove this item and its subtasks?'))
      if (!latest.current.readOnly)
        latest.current.save(
          latest.current.entries.filter((i) => i.id !== e.id && i.parent !== e.id)
        );
  }
  return { entries, edit, append, remove, save };
}
export function TopicPicker({
  p,
  value,
  change,
}: {
  p: WidgetProps;
  value?: string;
  change: (v: string) => void;
}) {
  return (
    <Choice
      label="Topic"
      value={value || ''}
      options={[
        ['', 'No topic'],
        ...p.board.topics.filter((t) => !t.archived).map((t) => [t.id, t.name] as [string, string]),
      ]}
      onChange={change}
    />
  );
}
