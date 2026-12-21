import { NextResponse, type NextRequest } from 'next/server';

import type { Board } from '@/lib/spaces/model';
import {
  nextExpiry,
  references,
  retain,
  retentionDays,
  type StorageReport,
} from '@/lib/spaces/privacy';
import { check, validateBoard } from '@/lib/spaces/validation';

import { getDb } from '../../lib/firebaseAdmin';
import { readJsonObject, withValidation } from '../../lib/routeValidation';
import { validate } from '../files/validation';
import { configured } from '../r2';
import { available, catalog, files, read, removeFile, upload, type Catalog } from '../storage';
import { account, boards } from '../store';

async function personal(user: string) {
  const prefix = user + '_';
  const result = await boards()
    .orderBy('__name__')
    .startAt(prefix)
    .endAt(prefix + '\uf8ff')
    .get();
  return result.docs.filter(
    (doc) => doc.id.startsWith(prefix) && /^\d{1,16}$/.test(doc.id.slice(prefix.length))
  );
}
function backgrounds(board: Board) {
  return [board.settings, ...board.topics.map((t) => t.settings)].filter(
    (s) => typeof s?.wallpaper === 'string' && s.wallpaper.startsWith('data:image/jpeg;base64,')
  );
}
async function report(user: string): Promise<StorageReport> {
  const [snap, docs] = await Promise.all([catalog(user).get(), personal(user)]);
  const state: Catalog = snap.data() ?? {};
  const result: StorageReport = {
    unreadable: 0,
    configured: configured(),
    days: state.days ?? -1,
    count: 0,
    bytes: 0,
    events: 0,
    embedded: 0,
    deleting: !!state.deleting,
    pending: files(snap).filter((f) => f.pending).length,
    files: files(snap).map((f) => ({ ...f, subjects: [] })),
  };
  for (const doc of docs) {
    const json = doc.get('json');
    if (!json) continue;
    result.count++;
    result.bytes += Buffer.byteLength(json);
    try {
      const board: Board = JSON.parse(json);
      result.events += board.activity.length;
      result.embedded += backgrounds(board).length;
      const used = references(board);
      for (const f of result.files)
        if (used.has(f.id)) f.subjects.push(doc.id.slice(user.length + 1));
    } catch {
      result.unreadable++;
    }
  }
  return result;
}

export const GET = withValidation(async (req: NextRequest) =>
  NextResponse.json(await report(await account(req)))
);

export const PATCH = withValidation(async (req: NextRequest) => {
  const user = await account(req);
  const { days } = await readJsonObject(req);
  check(typeof days === 'number' && retentionDays.includes(days), 'Choose a retention period.');
  const root = catalog(user),
    db = getDb();
  await db.runTransaction(async (tx) => {
    available((await tx.get(root)).data());
    const prefix = user + '_';
    const docs = await tx.get(
      boards()
        .orderBy('__name__')
        .startAt(prefix)
        .endAt(prefix + '\uf8ff')
    );
    tx.set(root, { days }, { merge: true });
    for (const snap of docs.docs) {
      if (!snap.get('json')) continue;
      const board: Board = JSON.parse(snap.get('json'));
      const pruned = retain(board, days);
      tx.update(snap.ref, {
        expires: nextExpiry(pruned, days),
        ...(pruned !== board
          ? { json: JSON.stringify(pruned), version: snap.get('version') + 1 }
          : {}),
      });
    }
  });
  return NextResponse.json({ ok: true });
});

// Migrate one item per request. A retry skips all completed transfers.
export const POST = withValidation(async (req: NextRequest) => {
  const user = await account(req);
  const body = await readJsonObject(req);
  check(body.action === 'migrate', 'Unknown storage action');
  const root = catalog(user);
  const snap = await root.get();
  available(snap.data());
  const old = files(snap).find((f) => !f.storage);
  if (old) {
    await upload(root, old.name, old.type, await read(root, old), old);
    return NextResponse.json({ moved: true });
  }
  for (const doc of await personal(user)) {
    if (!doc.get('json')) continue;
    let board: Board;
    try {
      board = JSON.parse(doc.get('json'));
      validateBoard(board, false);
    } catch {
      continue;
    }
    const target = backgrounds(board)[0];
    if (!target) continue;
    const bytes = Buffer.from(String(target.wallpaper).split(',')[1], 'base64');
    check(validate('Background.jpg', bytes) === 'image/jpeg', 'Invalid embedded background.');
    const entry = await upload(root, 'Background.jpg', 'image/jpeg', bytes, undefined, true);
    target.wallpaper = 'file:' + entry.id;
    validateBoard(board, false);
    await getDb().runTransaction(async (tx) => {
      available((await tx.get(root)).data());
      const current = await tx.get(doc.ref);
      check(
        current.get('version') === doc.get('version'),
        'Board changed. Original background retained. Review unused uploads.',
        409
      );
      tx.update(doc.ref, { json: JSON.stringify(board), version: doc.get('version') + 1 });
    });
    return NextResponse.json({ moved: true });
  }
  return NextResponse.json({ moved: false });
});

export const DELETE = withValidation(async (req: NextRequest) => {
  const user = await account(req);
  const { confirm } = await readJsonObject(req);
  check(
    confirm === 'DELETE' && req.headers.get('x-space-delete') === 'personal',
    'Type DELETE to confirm.'
  );
  const db = getDb(),
    root = catalog(user);
  const toRemove = await db.runTransaction(async (tx) => {
    const snap = await tx.get(root);
    const list = files(snap);
    check(
      !list.some((f) => f.pending && Date.now() - f.pending < 120000),
      'A transfer is in progress. Retry in two minutes.',
      409
    );
    check(
      configured() || !list.some((f) => f.storage || f.pending),
      'Restore access to the private R2 bucket before deleting.',
      503
    );
    tx.set(root, { deleting: true }, { merge: true });
    return list;
  });
  // Bounded batches permit resumption after a network interruption.
  for (const file of toRemove.slice(0, 5)) await removeFile(root, file.id, true);
  if (toRemove.length > 5)
    return NextResponse.json({ done: false, remaining: toRemove.length - 5 });
  const docs = await personal(user);
  const orphanChunks = await root.collection('chunks').select().limit(350).get();
  const refs = [...orphanChunks.docs, ...docs].map((doc) => doc.ref);
  await db.runTransaction(async (tx) => {
    const state = (await tx.get(root)).data();
    check(state?.deleting && !state.files?.length, 'Deletion state changed. Refresh storage.', 409);
    for (const ref of refs.slice(0, 350)) tx.delete(ref);
    // A content-free generation marker rejects writes from older offline clients.
    if (refs.length < 350) tx.set(root, { reset: Date.now() });
  });
  return NextResponse.json({ done: refs.length < 350, remaining: Math.max(0, refs.length - 350) });
});
