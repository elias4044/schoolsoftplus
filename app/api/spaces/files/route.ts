import type { NextRequest } from 'next/server';

import { check } from '@/lib/spaces/validation';

import { getDb } from '../../lib/firebaseAdmin';
import { readRequestBytes, withValidation } from '../../lib/routeValidation';
import { available, catalog, files, read, removeFile, updateReferences, upload } from '../storage';
import { account } from '../store';
import { extension, maxBytes, validate } from './validation';

const headers = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
};
function json(data: unknown, status = 200) {
  return Response.json(data, { headers, status });
}
function error(message: string, status: number) {
  return json({ error: message }, status);
}

const handle = withValidation(async (req: NextRequest) => {
  check(req.headers.get('x-space-file') === '1', 'Private files only.', 403);
  const user = await account(req);
  const root = catalog(user);
  const id = req.nextUrl.searchParams.get('id');
  if (req.method === 'GET') {
    const snap = await root.get();
    available(snap.data());
    const list = files(snap).filter((f) => !f.pending || !f.storage);
    if (id === null) return json(list);
    const file = list.find((f) => f.id === id);
    if (!file) return error('File unavailable.', 404);
    const data = await read(root, file);
    const range = req.headers.get('range');
    let start = 0,
      end = data.length - 1;
    if (range) {
      const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (parts) {
        start = parts[1] ? Number(parts[1]) : Math.max(0, data.length - Number(parts[2]));
        if (parts[1] && parts[2]) end = Math.min(end, Number(parts[2]));
      }
      if (!parts || start > end)
        return new Response(null, {
          status: 416,
          headers: { ...headers, 'Content-Range': 'bytes */' + data.length },
        });
    }
    return new Response(new Uint8Array(data.subarray(start, end + 1)), {
      status: range ? 206 : 200,
      headers: {
        ...headers,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(end - start + 1),
        ...(range ? { 'Content-Range': 'bytes ' + start + '-' + end + '/' + data.length } : {}),
        'Content-Type': file.type,
        'Content-Disposition':
          "attachment; filename*=UTF-8''" +
          encodeURIComponent(file.name).replace(
            /['()*]/g,
            (c) => '%' + c.charCodeAt(0).toString(16)
          ),
        'Content-Security-Policy': "sandbox; default-src 'none'",
      },
    });
  }

  if (req.method === 'DELETE') {
    check(id, 'File required');
    await removeFile(root, id, false, user, req.nextUrl.searchParams.get('unused') === '1');
    return json({ deleted: true });
  }
  let name = '';
  try {
    name = decodeURIComponent(req.headers.get('x-file-name') ?? '').trim();
  } catch {
    return error('Invalid filename.', 400);
  }
  check(extension(name), 'Choose a valid PDF, TXT, DOCX, PPTX, PNG, JPEG or WebP filename.');
  if (req.method === 'POST') {
    const bytes = await readRequestBytes(req, maxBytes);
    const type = validate(name, bytes);
    check(type, 'The file is invalid or does not match its extension.', 415);
    return json(await upload(root, name, type, bytes), 201);
  }
  return getDb().runTransaction(async (tx) => {
    const snap = await tx.get(root);
    available(snap.data());
    const list = files(snap);
    const file = list.find((f) => f.id === id);
    check(file && !file.pending, 'File unavailable.', 404);
    check(extension(name) === extension(file.name), 'Keep the original file extension.');
    await updateReferences(tx, user, file.id, 'rename', name);
    file.name = name;
    tx.update(root, { files: list });
    return json(file);
  });
});
export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
