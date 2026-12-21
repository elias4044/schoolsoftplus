import { createHash } from 'node:crypto';
import { cert, deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

import { nextExpiry, retain } from '../lib/spaces/privacy.ts';

const encoded = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
if (!encoded) throw new Error('Missing FIREBASE_SERVICE_ACCOUNT_KEY');
const app = initializeApp({
  credential: cert(JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'))),
});
const db = getFirestore(app);
const now = Date.now();
let cleared = 0,
  pruned = 0;
try {
  // This retired subcollection has no active writers. Leave other presence features alone.
  for await (const group of db.collection('spaces_groups_v1').select('presenceCleared').stream()) {
    if (group.get('presenceCleared')) continue;
    const stale = await group.ref.collection('presence').select().limit(400).get();
    const batch = db.batch();
    for (const doc of stale.docs) batch.delete(doc.ref);
    if (stale.size < 400) batch.update(group.ref, { presenceCleared: true });
    await batch.commit();
    cleared += stale.size;
  }
  for await (const doc of db
    .collection('spaces_boards_v1')
    .where('expires', '<=', now)
    .select()
    .stream()) {
    const match = /^(.+)_\d{1,16}$/.exec(doc.id);
    if (!match) continue;
    const owner = createHash('sha256').update(match[1]).digest('hex');
    const root = db.collection('space_files_v1').doc(owner);
    const removed = await db.runTransaction(async (tx) => {
      const state = (await tx.get(root)).data();
      const current = await tx.get(doc.ref);
      if (state?.deleting || !current.get('json')) return 0;
      const board = JSON.parse(current.get('json'));
      const days = state?.days ?? -1;
      const kept = retain(board, days, now);
      tx.update(doc.ref, {
        expires: nextExpiry(kept, days),
        ...(kept !== board
          ? { json: JSON.stringify(kept), version: current.get('version') + 1 }
          : {}),
      });
      return board.activity.length - kept.activity.length;
    });
    pruned += removed;
  }
  console.log('Legacy cursors removed', cleared, 'Activity entries expired', pruned);
} finally {
  await deleteApp(app);
}
