import { createHash, randomUUID } from 'node:crypto';

import type { Board } from '@/lib/spaces/model';
import { maxFiles, maxStorage, references, type Upload } from '@/lib/spaces/privacy';
import { check } from '@/lib/spaces/validation';

import { getDb } from '../lib/firebaseAdmin';
import { configured, object } from './r2';
import { boards } from './store';

export const chunkSize = 800000;
type Root = FirebaseFirestore.DocumentReference;
export type FileEntry = Upload;
export type Catalog = { files?: FileEntry[]; days?: number; deleting?: boolean; reset?: number };
export function catalog(user: string) {
  return getDb().collection('space_files_v1').doc(createHash('sha256').update(user).digest('hex'));
}
export const files = (snap: FirebaseFirestore.DocumentSnapshot): FileEntry[] =>
  snap.data()?.files ?? [];
export function available(state?: Catalog) {
  check(
    !state?.deleting,
    'Personal data deletion in progress. Resume it in Storage & privacy.',
    423
  );
}
export function chunks(root: Root, file: Upload) {
  return Array.from({ length: Math.ceil(file.size / chunkSize) }, (_, i) =>
    root.collection('chunks').doc(file.id + '-' + i)
  );
}
export async function read(root: Root, file: Upload) {
  const bytes =
    file.storage === 'r2'
      ? await object('GET', root.id, file.id)
      : Buffer.concat((await getDb().getAll(...chunks(root, file))).map((doc) => doc.get('bytes')));
  check(bytes.length === file.size, 'File incomplete', 503);
  return bytes;
}
export async function upload(
  root: Root,
  name: string,
  type: string,
  bytes: Buffer,
  legacy?: Upload,
  verify = false
) {
  check(configured(), 'Private R2 storage is not configured.', 503);
  const entry: FileEntry = legacy ?? {
    name,
    type,
    size: bytes.length,
    id: randomUUID(),
    storage: 'r2',
    created: Date.now(),
  };
  const pending = Date.now();
  const db = getDb();
  // Reserve before writing bytes so interrupted transfers remain discoverable for deletion.
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(root);
    available(snap.data());
    const list = files(snap);
    if (legacy) {
      const old = list.find((f) => f.id === legacy.id);
      check(
        old && !old.storage && (!old.pending || Date.now() - old.pending > 120000),
        'Transfer in progress. Try again in two minutes.',
        409
      );
      old.pending = pending;
    } else {
      check(
        list.length < maxFiles && list.reduce((sum, f) => sum + f.size, entry.size) <= maxStorage,
        'Storage full. Remove unused files first.',
        413
      );
      list.unshift({ ...entry, pending });
    }
    tx.set(root, { files: list }, { merge: true });
  });
  try {
    await object('PUT', root.id, entry.id, bytes);
    if (legacy || verify)
      check(
        (await object('GET', root.id, entry.id)).equals(bytes),
        'Migration verification failed',
        503
      );
    return await db.runTransaction(async (tx) => {
      const snap = await tx.get(root);
      available(snap.data());
      const list = files(snap);
      const file = list.find((f) => f.id === entry.id);
      check(file && file.pending === pending, 'Upload changed. Retry.', 409);
      if (legacy) for (const ref of chunks(root, file)) tx.delete(ref);
      file.storage = 'r2';
      delete file.pending;
      tx.set(root, { files: list }, { merge: true });
      return file;
    });
  } catch (error) {
    // Keep the reservation if cleanup fails. An administrator can restore R2 access and retry.
    try {
      // A lost commit response must never delete an already finalized object.
      const current = files(await root.get()).find((f) => f.id === entry.id);
      if (!current && !legacy) {
        // New uploads use unique IDs, so a removed reservation cannot be reused.
        await object('DELETE', root.id, entry.id);
        throw error;
      }
      if (current?.pending !== pending) throw error;
      await object('DELETE', root.id, entry.id);
      await db.runTransaction(async (tx) => {
        const list = files(await tx.get(root));
        const file = list.find((f) => f.id === entry.id && f.pending === pending);
        if (!file) return;
        delete file.pending;
        tx.update(root, { files: legacy ? list : list.filter((f) => f !== file) });
      });
    } catch {}
    throw error;
  }
}
export async function updateReferences(
  tx: FirebaseFirestore.Transaction,
  user: string,
  id: string,
  mode: 'unused' | 'delete' | 'rename',
  name = ''
) {
  const prefix = user + '_';
  const docs = await tx.get(
    boards()
      .orderBy('__name__')
      .startAt(prefix)
      .endAt(prefix + '\uf8ff')
  );
  for (const doc of docs.docs) {
    const json = doc.get('json');
    if (!json || !json.includes(id)) continue;
    const board: Board = JSON.parse(json);
    if (!references(board).has(id)) continue;
    check(mode !== 'unused', 'File is in use. Refresh storage.', 409);
    for (const c of board.cards) {
      if (c.kind !== 'file' || c.ref !== id) continue;
      if (mode === 'rename') {
        if (!c.data?.name || c.title === c.data.name) c.title = name;
        c.data = { ...c.data, name };
      } else {
        c.title = 'File';
        c.ref = '';
        c.data = {};
      }
    }
    if (mode === 'delete')
      for (const s of [board.settings, ...board.topics.map((t) => t.settings)])
        if (s?.wallpaper === 'file:' + id) delete s.wallpaper;
    const changed = JSON.stringify(board);
    check(Buffer.byteLength(changed) <= 700000, 'Rename exceeds board size limit', 413);
    tx.update(doc.ref, { json: changed, version: doc.get('version') + 1 });
  }
}
export async function removeFile(
  root: Root,
  id: string,
  reset = false,
  user?: string,
  unused = false
) {
  const db = getDb();
  const file = await db.runTransaction(async (tx) => {
    const snap = await tx.get(root);
    if (!reset) available(snap.data());
    if (user) await updateReferences(tx, user, id, unused ? 'unused' : 'delete');
    const list = files(snap);
    const item = list.find((f) => f.id === id);
    check(item, 'File unavailable', 404);
    check(
      !item.pending || Date.now() - item.pending > 120000,
      'A transfer is in progress. Retry in two minutes.',
      409
    );
    if (item.storage === 'r2' || item.pending) {
      item.pending = Date.now();
      tx.update(root, { files: list });
      return item;
    }
    for (const ref of chunks(root, item)) tx.delete(ref);
    tx.update(root, { files: list.filter((f) => f.id !== id) });
  });
  if (!file) return;
  await object('DELETE', root.id, id);
  await db.runTransaction(async (tx) => {
    const list = files(await tx.get(root));
    if (!file.storage) for (const ref of chunks(root, file)) tx.delete(ref);
    tx.update(root, { files: list.filter((f) => f.id !== id) });
  });
}
