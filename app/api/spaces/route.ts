import { NextResponse, type NextRequest } from 'next/server';

import { applyChanges } from '@/lib/spaces/changes';
import type { Board } from '@/lib/spaces/model';
import { nextExpiry, references, retain } from '@/lib/spaces/privacy';
import { check, isGroup, validateBoard } from '@/lib/spaces/validation';

import { getDb } from '../lib/firebaseAdmin';
import { readJsonObject, validateFields, withValidation } from '../lib/routeValidation';
import { noteFields } from '../lib/studyValidation';
import { available, catalog, type Catalog } from './storage';
import { account, authorize, boards, groupRef, log, type Group } from './store';

async function handle(req: NextRequest) {
  const user = await account(req);
  const id = req.nextUrl.searchParams.get('id') ?? '';
  const shared = isGroup(id);
  check(
    shared || (/^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id))),
    'Invalid Space id'
  );
  const ref = boards().doc(shared ? id : user + '_' + id);
  const group = shared ? groupRef(id) : null;
  const write = req.method !== 'GET';
  const note = req.method === 'POST';
  check(!note || !shared, 'Notes require a personal board');
  const patch = req.method === 'PATCH';
  check(!patch || shared, 'Only shared projects accept changes');
  const remove = req.method === 'DELETE';
  const body = write ? await readJsonObject(req) : null;
  if (body) {
    check(Number.isSafeInteger(body.version) && Number(body.version) >= 0, 'Invalid version');
    if (note) {
      check(typeof body.title === 'string' && typeof body.content === 'string', 'Invalid note');
      validateFields(body, noteFields);
      check(
        body.lesson === undefined || (typeof body.lesson === 'string' && body.lesson.length <= 160),
        'Invalid lesson'
      );
      check(body.topic === undefined || typeof body.topic === 'string', 'Invalid topic');
    } else if (!remove && !patch) validateBoard(body.board, shared);
  }
  const replacement = remove || !body || patch ? null : JSON.stringify(body.board);
  const result = await getDb().runTransaction(async (tx) => {
    const meta = group ? ((await tx.get(group)).data() as Group | undefined) : undefined;
    const state: Catalog | undefined = group ? undefined : (await tx.get(catalog(user))).data();
    available(state);
    const days = state?.days ?? -1,
      reset = state?.reset ?? 0;
    const role = group ? authorize(meta, user) : 'owner';
    if (write) check(role === 'owner' || (!remove && role === 'editor'), 'Access denied', 403);
    const since = req.nextUrl.searchParams.get('since');
    if (
      !write &&
      meta &&
      since !== null &&
      String(meta.boardVersion) === since &&
      meta.boardVersion !== undefined
    )
      return { unchanged: true, version: meta.boardVersion, role, name: meta.name };
    const data = (await tx.get(ref)).data();
    const version: number = data?.version ?? reset;
    if (!body) {
      const board: Board | null = data?.json ? JSON.parse(data.json) : null;
      if (board && !shared) {
        const pruned = retain(board, days);
        if (pruned !== board) {
          tx.update(ref, {
            json: JSON.stringify(pruned),
            version: version + 1,
            expires: nextExpiry(pruned, days),
          });
          return { board: pruned, version: version + 1, role, days, reset };
        }
      }
      return { board, version, role, days, reset, name: meta?.name };
    }
    check(body.version === version, 'Space changed. Reload before saving.', 409);
    if (!shared && !data) {
      const prefix = user + '_';
      const existing = await tx.get(
        boards()
          .select()
          .orderBy('__name__')
          .startAt(prefix)
          .endAt(prefix + '\uf8ff')
      );
      check(existing.docs.length < 100, 'Personal board limit reached (100).', 413);
    }
    if (note) {
      const board: Board = data?.json
        ? JSON.parse(data.json)
        : { cards: [], edges: [], topics: [], settings: {}, activity: [] };
      check(
        body.capture === undefined ||
          (typeof body.capture === 'string' && /^[a-f0-9-]{36}$/.test(body.capture)),
        'Invalid capture'
      );
      const existing = board.cards.find(
        (c) =>
          c.kind === 'note' &&
          !c.archived &&
          c.ref &&
          ((body.lesson && c.data?.lesson === body.lesson) ||
            (body.capture && c.data?.capture === body.capture))
      );
      if (existing) return { card: existing };
      const refNote = getDb().collection('notes_v2').doc();
      const now = Date.now();
      const card = {
        kind: 'note' as const,
        id: 'note:' + refNote.id,
        ref: refNote.id,
        title: String(body.title),
        ...(body.topic ? { topic: String(body.topic) } : {}),
        data: {
          linked: true,
          ...(body.capture ? { capture: body.capture } : {}),
          ...(body.lesson ? { lesson: body.lesson } : {}),
        },
      };
      board.cards.unshift(card);
      const json = JSON.stringify(board);
      validateBoard(JSON.parse(json), false);
      tx.set(refNote, {
        userId: user,
        subjectId: Number(id),
        title: card.title,
        content: body.content,
        status: 'draft',
        shareToken: null,
        createdAt: now,
        updatedAt: now,
      });
      tx.set(ref, {
        schemaVersion: 1,
        json,
        version: version + 1,
        expires: nextExpiry(board, days),
      });
      return { card };
    }
    if (group && meta && remove) {
      tx.delete(group);
      for (const member of Object.keys(meta.members))
        tx.delete(group.collection('presence').doc(member));
      tx.delete(ref);
    } else {
      // Keep a version tombstone so stale tabs cannot recreate a deleted private board.
      let json = replacement;
      if (patch) {
        const board = data?.json && applyChanges(JSON.parse(data.json), body.changes);
        check(board, 'Invalid object changes');
        validateBoard(board, true);
        json = JSON.stringify(board);
      }
      if (!shared && !remove) {
        const board = retain(body.board as Board, days);
        for (const id of references(board))
          check(
            state?.files?.some((f) => f.id === id && !f.pending),
            'A linked file has been deleted or is being transferred. Refresh the board.',
            422
          );
        tx.set(ref, {
          schemaVersion: 1,
          json: JSON.stringify(board),
          version: version + 1,
          expires: nextExpiry(board, days),
        });
      } else tx.set(ref, { schemaVersion: 1, json, version: version + 1 });
      if (meta && group) {
        log(meta, user, 'Saved board revision ' + (version + 1));
        tx.update(group, { boardVersion: version + 1, history: meta.history });
      }
    }
    return { version: version + 1, days, reset };
  });
  return NextResponse.json(result);
}
export const POST = withValidation(handle);
export const GET = withValidation(handle);
export const PATCH = withValidation(handle);
export const PUT = withValidation(handle);
export const DELETE = withValidation(handle);
