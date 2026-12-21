'use client';

import { useMemo, useSyncExternalStore } from 'react';

import { ApiError, apiFetch } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { localAccountKey } from '@/lib/browser-accounts';

import { changes } from './changes';
import { mergeBoards } from './merge';
import { canEdit, emptyBoard, type Board, type Card, type ProjectRole } from './model';
import { references, retain } from './privacy';
import { validateBoard } from './validation';

type Snapshot = {
  name?: string;
  days?: number;
  reset?: number;
  board: Board | null;
  version: number;
  role: ProjectRole;
};
type State = Snapshot & { live?: boolean; status: string; remote?: Snapshot; ready: boolean };
const initial: State = { board: null, role: 'viewer', version: 0, status: 'Loading', ready: false };
const stores = new Map<string, SpaceStore>();
export function clearPersonalStorage() {
  for (const store of stores.values()) {
    if (store.shared) continue;
    store.discard();
  }
  try {
    const prefix = localAccountKey('spaces:');
    for (const key of Object.keys(localStorage))
      if (key.startsWith(prefix)) localStorage.removeItem(key);
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith(prefix + 'v2:') && !key.includes(':group-'))
        sessionStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
export function draftFiles() {
  const files = new Set<string>();
  for (const store of stores.values()) {
    if (!store.shared && store.dirty && store.state.board)
      for (const id of references(store.state.board)) files.add(id);
  }
  return files;
}
export function storageBusy() {
  return [...stores.values()].some((s) => !s.shared && (s.writing || s.dirty));
}
export function refreshPersonalStorage(days?: number) {
  for (const store of stores.values()) {
    if (store.shared) continue;
    if (days !== undefined) {
      store.past = [];
      store.future = [];
      store.emit({ days, board: store.state.board ? retain(store.state.board, days) : null });
      store.persist();
    }
    if (store.listeners.size) void store.refresh();
  }
  try {
    const prefix = localAccountKey('spaces:');
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const name = key.slice(prefix.length);
      if (days === 0 && (name.startsWith('study:') || name.startsWith('cursor:')))
        localStorage.removeItem(key);
      if (name.startsWith('v2:') && !name.includes(':group-')) {
        const saved = readLocal<{ dirty?: boolean }>(name, {});
        if (!saved.dirty) localStorage.removeItem(key);
      }
    }
  } catch {}
}
export function readLocal<T>(name: string, fallback: T): T {
  try {
    return (
      JSON.parse(localStorage.getItem(localAccountKey('spaces:' + name)) || 'null') ?? fallback
    );
  } catch {
    return fallback;
  }
}
export function local(name: string, value: unknown) {
  try {
    localStorage.setItem(localAccountKey('spaces:' + name), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
export class SpaceStore {
  epoch = 0;
  storageKey: string;
  discard() {
    this.epoch++;
    this.pendingWrite = undefined;
    this.writing = this.fetching = this.refreshPending = false;
    this.batchStart = 0;
    this.dirty = false;
    this.past = [];
    this.future = [];
    this.base = null;
    this.queued = undefined;
    clearTimeout(this.timer);
    clearInterval(this.interval);
    this.emit({ ...initial, remote: undefined, status: 'Personal data removed' });
  }
  setLive(value: boolean) {
    if (this.state.live !== value) this.emit({ live: value });
  }
  checked = 0;
  base: Board | null = null;
  queued?: { board: Board; version: number };
  refreshPending = false;
  batchStart = 0;
  state = initial;
  listeners = new Set<() => void>();
  writing = false;
  dirty = false;
  fetching = false;
  timer?: ReturnType<typeof setTimeout>;
  interval?: ReturnType<typeof setInterval>;
  url: string;
  shared: boolean;
  past: Board[] = [];
  future: Board[] = [];

  constructor(
    public id: string,
    public key: string
  ) {
    this.storageKey = localAccountKey('spaces:' + key);
    this.url = '/api/spaces?id=' + encodeURIComponent(id);
    this.shared = id.startsWith('group-');
  }
  emit(p: Partial<State>) {
    this.state = { ...this.state, ...p };
    this.listeners.forEach((fn) => fn());
  }
  snapshot = () => this.state;
  subscribe = (fn: () => void) => {
    stores.set(this.key, this);
    this.listeners.add(fn);
    if (this.listeners.size === 1 && this.id) {
      if (!this.shared && !this.state.ready) {
        try {
          const cache = JSON.parse(localStorage.getItem(this.storageKey) ?? 'null');
          if (cache) {
            validateBoard(cache.board, false);
            if (cache.base) validateBoard(cache.base, false);
            if (!Number.isSafeInteger(cache.version) || typeof cache.dirty !== 'boolean')
              throw Error();
          }
          if (cache?.board) {
            this.dirty = cache.dirty;
            this.base = cache.dirty ? (cache.base ?? null) : cache.board;
            this.emit({
              version: cache.version,
              role: 'owner',
              days: cache.days,
              reset: cache.reset,
              board: retain(cache.board, cache.days ?? -1),
              ready: true,
              status: 'Refreshing',
            });
          }
        } catch {
          this.emit({ status: 'Cannot read local draft. Checking server.' });
        }
      }
      void this.refresh();
      this.interval = setInterval(
        () => {
          if (document.hidden || this.writing || this.fetching) return;
          if (!this.state.live || Date.now() - this.checked >= 15000) void this.refresh();
        },
        this.shared ? 5000 : 60000
      );
      window.addEventListener('online', this.retry);
      window.addEventListener('focus', this.retry);
      window.addEventListener('pagehide', this.persist);
      window.addEventListener('beforeunload', this.warn);
    }
    return () => {
      this.listeners.delete(fn);
      if (!this.listeners.size) {
        clearInterval(this.interval);
        window.removeEventListener('online', this.retry);
        window.removeEventListener('focus', this.retry);
        window.removeEventListener('pagehide', this.persist);
        window.removeEventListener('beforeunload', this.warn);
        if (this.dirty) {
          this.persist();
          void this.save();
        }
        if (!this.dirty && !this.writing) {
          this.epoch++;
          this.fetching = false;
          stores.delete(this.key);
          this.base = null;
          this.queued = undefined;
          this.state = initial;
          this.past = [];
          this.future = [];
        }
      }
    };
  };
  warn = (e: BeforeUnloadEvent) => {
    if (this.dirty) {
      this.persist();
      e.preventDefault();
    }
  };
  persist = () => {
    const { board, role, version } = this.state;
    if (board) {
      try {
        const storage = this.shared ? sessionStorage : localStorage;
        if (!this.shared && !this.dirty && typeof sessionStorage !== 'undefined')
          sessionStorage.removeItem(this.storageKey);
        if (this.shared && !this.dirty) storage.removeItem(this.storageKey);
        else
          storage.setItem(
            this.storageKey,
            JSON.stringify({
              base: this.dirty ? this.base : undefined,
              board,
              role,
              version,
              days: this.state.days,
              reset: this.state.reset,
              dirty: this.dirty,
            })
          );
        return true;
      } catch {
        if (this.dirty) this.emit({ status: 'Draft cannot be saved locally. Keep this tab open.' });
      }
    }
    return false;
  };
  retry = () => {
    if (this.dirty && !this.state.remote) void this.save();
    else void this.refresh();
  };
  fail(e: unknown) {
    if (
      e instanceof ApiError &&
      ([401, 403, 404].includes(e.status) ||
        (e.status === 409 && e.message.includes('active account changed')))
    ) {
      if (this.dirty && this.shared) this.persist();
      else
        try {
          if (this.dirty && !this.shared && this.persist()) {
            sessionStorage.setItem(this.storageKey, localStorage.getItem(this.storageKey)!);
          }
          (this.shared ? sessionStorage : localStorage).removeItem(this.storageKey);
        } catch {}
      this.discard();
      this.base = null;
      this.queued = undefined;
      this.dirty = false;
      this.past = [];
      this.future = [];
      this.emit({
        ...initial,
        remote: undefined,
        status: e.status === 409 ? e.message : 'Access unavailable',
      });
      return;
    }
    this.emit({
      status: !navigator.onLine ? 'Offline' : e instanceof Error ? e.message : 'Sync failed',
    });
  }
  incoming(board: Board, version: number) {
    if (
      !this.shared ||
      !this.state.ready ||
      version <= this.state.version ||
      version <= (this.state.remote?.version ?? 0)
    )
      return;
    if (!this.queued || version > this.queued.version) this.queued = { board, version };
    void this.refresh();
  }
  receive(remote: Snapshot) {
    if (!this.shared && remote.reset && (this.state.reset ?? 0) < remote.reset) {
      if (this.state.ready) {
        this.dirty = false;
        this.past = [];
        this.future = [];
        this.base = null;
        clearTimeout(this.timer);
        this.emit({ ...initial, remote: undefined });
      }
      if (readLocal('generation', 0) < remote.reset) {
        try {
          const prefix = localAccountKey('spaces:');
          for (const key of Object.keys(localStorage))
            if (key.startsWith(prefix)) localStorage.removeItem(key);
        } catch {}
        local('generation', remote.reset);
      }
    }
    if (remote.version < this.state.version || remote.version < (this.state.remote?.version ?? 0))
      return;
    if (!this.state.ready && canEdit(remote.role)) {
      try {
        const draft = JSON.parse(sessionStorage.getItem(this.storageKey) || 'null');
        if (draft?.dirty && draft.board) {
          validateBoard(draft.board, this.shared);
          if (draft.base) validateBoard(draft.base, this.shared);
          if (
            !Number.isSafeInteger(draft.version) ||
            draft.version > remote.version ||
            (remote.reset ?? 0) > (draft.reset ?? 0)
          )
            throw Error();
          this.base = draft.base;
          this.dirty = true;
          this.emit({ board: draft.board, version: draft.version, role: remote.role, ready: true });
        }
      } catch {
        this.emit({ status: 'Cannot read project draft' });
      }
    }
    if (!this.shared && this.dirty && this.state.board && remote.days !== undefined) {
      this.emit({ days: remote.days, board: retain(this.state.board, remote.days) });
      this.persist();
    }
    const updated = this.state.version !== remote.version;
    if (updated) {
      const base = this.base,
        incoming = remote.board;
      const rebase = (history: Board[]) => {
        if (!base || !incoming || (!this.shared && remote.days !== this.state.days)) return [];
        const safe: Board[] = [];
        for (let i = history.length - 1; i >= 0; i--) {
          const result = mergeBoards(base, history[i], incoming);
          if (result.conflict) break;
          safe.unshift(this.shared ? result.board : retain(result.board, remote.days ?? -1));
        }
        return safe;
      };
      this.past = rebase(this.past);
      this.future = rebase(this.future);
    }
    if (this.dirty && updated) {
      if (
        this.base &&
        this.state.board &&
        remote.board &&
        !this.state.remote &&
        canEdit(remote.role)
      ) {
        const result = mergeBoards(this.base, this.state.board, remote.board);
        if (!result.conflict) {
          this.base = remote.board;
          this.dirty = JSON.stringify(result.board) !== JSON.stringify(remote.board);
          this.emit({ ...remote, board: result.board, status: this.dirty ? 'Unsaved' : 'Saved' });
          this.persist();
          if (this.dirty) void this.save();
          return;
        }
      }
      this.emit({ remote, status: 'Conflict', role: remote.role });
      return;
    }
    if (this.dirty) {
      this.emit({ role: remote.role });
      if (!canEdit(remote.role)) this.emit({ remote, status: 'Conflict' });
      else void this.save();
      return;
    }
    this.base = remote.board;
    this.emit({
      ...remote,
      board: this.state.ready && !updated ? this.state.board : remote.board,
      ready: true,
      status: 'Saved',
      remote: undefined,
    });
    this.persist();
  }
  async refresh() {
    if (this.fetching || this.writing) {
      this.refreshPending = true;
      return;
    }
    const epoch = this.epoch;
    this.fetching = true;
    try {
      // Verify membership and revision together before accepting a listener payload.
      const candidate = this.queued;
      this.queued = undefined;
      const conditional = this.shared && this.state.ready && (!this.dirty || !!candidate);
      const remote = await apiFetch<Snapshot & { unchanged?: boolean }>(
        this.url + (conditional ? '&since=' + (candidate?.version ?? this.state.version) : ''),
        { cache: 'no-store', signal: AbortSignal.timeout(20000) }
      );
      if (epoch !== this.epoch) return;
      if (this.writing) {
        this.refreshPending = true;
        return;
      }
      this.checked = Date.now();
      if (
        this.writing ||
        (remote.version < this.state.version && (remote.reset ?? 0) <= (this.state.reset ?? 0)) ||
        (!this.listeners.size && this.shared && !this.dirty)
      )
        return;
      if (remote.unchanged && candidate && candidate.version === remote.version) {
        this.receive({
          board: candidate.board,
          version: remote.version,
          role: remote.role,
          name: remote.name,
        });
        return;
      }
      if (remote.unchanged) {
        if (
          this.state.name !== remote.name ||
          this.state.role !== remote.role ||
          (!this.dirty && this.state.status !== 'Saved')
        )
          this.emit({
            name: remote.name,
            role: remote.role,
            ...(!this.dirty ? { status: 'Saved' } : {}),
          });
        return;
      }
      this.receive(remote);
    } catch (e) {
      if (epoch === this.epoch) this.fail(e);
    } finally {
      if (epoch === this.epoch) {
        this.fetching = false;
        this.flushRefresh();
      }
    }
  }
  flushRefresh() {
    if (this.refreshPending && !this.writing && !this.fetching) {
      this.refreshPending = false;
      void this.refresh();
    }
  }
  change = (fn: (b: Board) => Board, history = true) => {
    if (!this.state.ready || !canEdit(this.state.role)) return false;
    const b = this.state.board ?? emptyBoard();
    const edited = fn(b);
    const next = this.shared ? edited : retain(edited, this.state.days ?? -1);
    if (next === b) return;
    if (new TextEncoder().encode(JSON.stringify(next)).length > 700000) {
      this.emit({ status: 'Change exceeds 700 KB and was not applied.' });
      return;
    }
    if (history) {
      this.past = [...this.past.slice(-29), b];

      this.future = [];
    }
    this.dirty = true;
    this.emit({ board: next, status: this.state.remote ? 'Conflict' : 'Unsaved' });
    clearTimeout(this.timer);
    this.persist();
    if (!this.batchStart) this.batchStart = Date.now();
    const delay = this.shared
      ? Math.min(110, Math.max(0, 320 - (Date.now() - this.batchStart)))
      : 650;
    this.timer = setTimeout(this.save, delay);
    return true;
  };
  undo = () => {
    const b = this.past.pop();
    if (b && this.state.board) {
      this.future.push(this.state.board);
      this.change(() => b, false);
    }
  };
  redo = () => {
    const b = this.future.pop();
    if (b && this.state.board) {
      this.past.push(this.state.board);
      this.change(() => b, false);
    }
  };
  resolve = (mine: boolean, expectedVersion?: number) => {
    const remote = this.state.remote;
    if (!remote || (mine && !canEdit(remote.role))) return;
    if (expectedVersion !== undefined && remote.version !== expectedVersion) {
      this.emit({ status: 'New changes arrived. Review the latest conflict.' });
      return;
    }
    this.past = [];
    this.future = [];
    const merged =
      mine && this.base && remote.board && this.state.board
        ? mergeBoards(this.base, this.state.board, remote.board).board
        : this.state.board;
    this.base = remote.board;
    this.dirty = mine;
    this.emit({
      ...remote,
      board: mine ? merged : remote.board,
      remote: undefined,
      status: mine ? 'Unsaved' : 'Saved',
    });
    this.persist();
    if (mine) void this.save();
  };
  async createNote(
    title: string,
    content: string,
    topic?: string,
    lesson?: string,
    capture?: string
  ) {
    const epoch = this.epoch;
    if (this.shared || !(await this.commit()))
      throw Error('Sync the board before creating a note.');
    try {
      const result = await apiFetch<{ card: Card }>(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          title,
          content,
          topic,
          lesson,
          capture,
          version: this.state.version,
        }),
      });
      return result.card;
    } finally {
      if (epoch === this.epoch) void this.refresh();
    }
  }
  private pendingWrite?: Promise<void>;
  commit = async () => {
    const epoch = this.epoch;
    if (this.pendingWrite) await this.pendingWrite;
    if (epoch !== this.epoch || this.state.remote || !canEdit(this.state.role)) return false;
    await this.save();
    return epoch === this.epoch && !this.dirty && this.state.status === 'Saved';
  };
  save = () => {
    if (this.writing) return this.pendingWrite;
    const pending = this.write();
    this.pendingWrite = pending;
    void pending.finally(() => {
      if (this.pendingWrite === pending) this.pendingWrite = undefined;
    });
    return pending;
  };
  private write = async () => {
    if (!this.dirty || this.writing || this.state.remote || !canEdit(this.state.role)) return;
    this.batchStart = 0;
    clearTimeout(this.timer);
    const epoch = this.epoch;
    this.writing = true;
    const { board, version } = this.state;
    this.emit({ status: 'Saving' });
    this.persist();
    let refresh = false;
    try {
      const delta = this.shared && this.base && board ? changes(this.base, board) : null;
      const result = await apiFetch<{ version: number; days?: number; reset?: number }>(this.url, {
        signal: AbortSignal.timeout(20000),
        method: delta ? 'PATCH' : 'PUT',
        body: JSON.stringify(delta ? { changes: delta, version } : { board, version }),
        headers: { 'Content-Type': 'application/json' },
      });
      if (epoch !== this.epoch) return;
      this.base = board;
      this.dirty = board !== this.state.board;
      const saved =
        this.state.board && !this.shared
          ? retain(this.state.board, result.days ?? -1)
          : this.state.board;
      this.emit({ ...result, board: saved, status: this.dirty ? 'Unsaved' : 'Saved' });
      this.persist();
      if (this.dirty) {
        clearTimeout(this.timer);
        this.timer = setTimeout(this.save, this.shared ? 50 : 350);
      }
    } catch (e) {
      if (epoch !== this.epoch) return;
      if (
        e instanceof ApiError &&
        ((e.status === 409 && !e.message.includes('active account changed')) ||
          (this.shared && e.status === 403))
      )
        refresh = true;
      else {
        this.fail(e);
        if (this.dirty && !(e instanceof ApiError && e.status < 500)) {
          clearTimeout(this.timer);
          this.timer = setTimeout(this.save, 15000);
        }
      }
    } finally {
      if (epoch === this.epoch) {
        this.writing = false;
        if (this.queued && this.queued.version <= this.state.version) this.queued = undefined;
        if (refresh) this.refreshPending = true;
        this.flushRefresh();
        if (!this.listeners.size && !this.dirty && stores.get(this.key) === this)
          stores.delete(this.key);
      }
    }
  };
}
export function useSpace(id: string) {
  const { session } = useAuth();
  const store = useMemo(() => {
    const key = 'v2:' + session?.userId + ':' + id;
    let value = stores.get(key);
    if (!value) {
      value = new SpaceStore(id, key);
      stores.set(key, value);
    }
    return value;
  }, [session?.userId, id]);
  const state = useSyncExternalStore(store.subscribe, store.snapshot, () => initial);
  return { store, ...state };
}
