/* eslint-disable @typescript-eslint/no-require-imports -- Isolated TypeScript module tests. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');
const { NextRequest, NextResponse } = require('next/server');

function createLoader(stubs = {}, env = process.env) {
  const cache = new Map();
  function load(filename) {
    filename = path.resolve(filename);
    if (cache.has(filename)) return cache.get(filename);
    const loaded = { exports: {} };
    cache.set(filename, loaded.exports);
    const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText;
    vm.runInNewContext(
      source,
      {
        module: loaded,
        exports: loaded.exports,
        Buffer,
        URL,
        URLSearchParams,
        TextEncoder,
        TextDecoder,
        // Request parsing and schema validation must share a JSON object prototype.
        JSON,
        Object,
        Headers,
        Date,
        process: { env },
        crypto,
        Request,
        Response,
        AbortSignal,
        setTimeout,
        clearTimeout,
        clearInterval,
        localStorage: stubs.localStorage,
        sessionStorage: stubs.sessionStorage,
        navigator: { onLine: true },
        fetch: stubs.fetch,
        console,
        require: (name) => {
          if (name in stubs) return stubs[name];
          if (name.startsWith('@/')) return load(`${name.slice(2)}.ts`);
          if (name.startsWith('.')) return load(path.resolve(path.dirname(filename), `${name}.ts`));
          return require(name);
        },
      },
      { filename }
    );
    return loaded.exports;
  }
  return load;
}

function createStore(initial = {}, { failCommit, retry = false } = {}) {
  const data = new Map(Object.entries(structuredClone(initial)));
  const commits = [];
  let nextId = 0;
  let attempts = 0;
  let pending = Promise.resolve();
  const snapshot = (ref) => ({
    id: ref.id,
    ref,
    exists: data.has(ref.path),
    get: (key) => structuredClone(data.get(ref.path)?.[key]),
    data: () => structuredClone(data.get(ref.path)),
  });
  function collection(name, filters = [], max = Infinity, after = '') {
    return {
      doc(id = `generated-${++nextId}`) {
        const ref = {
          id,
          path: `${name}/${id}`,
          get: async () => snapshot(ref),
          set: async (value) => data.set(ref.path, structuredClone(value)),
          collection: (child) => collection(`${name}/${id}/${child}`),
          delete: async () => data.delete(ref.path),
        };
        return ref;
      },
      where: (field, operator, value) => {
        assert.ok(['==', 'array-contains'].includes(operator));
        return collection(name, [...filters, [field, value, operator]], max, after);
      },
      select: () => collection(name, filters, max, after),
      orderBy: () => collection(name, filters, max, after),
      startAt: (lo) => ({
        endAt: (hi) => ({
          get: async () => {
            const { docs } = await collection(name, filters, max, after).get();
            return { docs: docs.filter((d) => d.id >= lo && d.id <= hi) };
          },
        }),
      }),
      startAfter: (cursor) => collection(name, filters, max, cursor.ref.path),
      limit: (limit) => collection(name, filters, limit, after),
      async get() {
        const docs = [...data.entries()]
          .filter(
            ([key, value]) =>
              key.startsWith(`${name}/`) &&
              !key.slice(name.length + 1).includes('/') &&
              key > after &&
              filters.every(([field, expected, operator]) =>
                operator === 'array-contains'
                  ? value[field]?.includes(expected)
                  : value[field] === expected
              )
          )
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(0, max)
          .map(([key]) => snapshot(collection(name).doc(key.slice(name.length + 1))));
        return { docs, size: docs.length, empty: docs.length === 0 };
      },
    };
  }
  const db = {
    collection,
    runTransaction(callback) {
      const operation = pending.then(async () => {
        let writes;
        const run = async () => {
          writes = [];
          return callback({
            get: (target) => target.get(),
            set: (ref, value, options) =>
              writes.push([options?.merge ? 'update' : 'set', ref.path, value]),
            update: (ref, value) => writes.push(['update', ref.path, value]),
            delete: (ref) => writes.push(['delete', ref.path]),
          });
        };
        if (retry) await run();
        const result = await run();
        assert.ok(writes.length <= 500, 'transaction exceeds write limit');
        if (++attempts === failCommit) throw new Error('Injected commit failure');
        for (const [type, key, value] of writes) {
          if (type === 'delete') data.delete(key);
          else
            data.set(key, structuredClone(type === 'set' ? value : { ...data.get(key), ...value }));
        }
        commits.push(writes);
        return result;
      });
      pending = operation.catch(() => {});
      return operation;
    },
  };
  const load = createLoader({ './firebaseAdmin': { db, getDb: () => db } });
  return { data, commits, load, db };
}

test('returning accounts migrate independently while shared IDs, messages, and offline peers survive', async () => {
  const first = { username: 'first.last', userId: '123456', school: 'engelska' };
  const second = { username: 'second.last', userId: '654321', school: 'engelska' };
  const oldHandle = Buffer.from('first.last@engelska').toString('base64url');
  const newHandle = Buffer.from('123456@engelska').toString('base64url');
  const { data, load, commits } = createStore(
    {
      'notes_v2/mine': { username: first.username, content: 'unchanged' },
      'notes_v2/theirs': { username: second.username, content: 'private' },
      'profiles_v1/first.last': { displayName: 'First' },
      'profiles_v1/second.last': { displayName: 'Second' },
      'dashboard_layouts/first.last': { widgets: ['notes'] },
      'grade_tracker_v1/first.last_10': {
        username: first.username,
        subjectId: 10,
        assessments: [1],
      },
      'conversations_v1/encryption-salt': {
        type: 'dm',
        participants: [first.username, second.username],
        participantNames: { 'first.last': 'First', 'second.last': 'Second' },
        lastReadAt: { first: { last: 20 }, 'first.last': 30 },
        lastSenderUsername: first.username,
      },
      'messages_v1/old': {
        conversationId: 'encryption-salt',
        senderUsername: first.username,
        content: 'ciphertext',
        reactions: { like: [first.username, second.username] },
      },
      'friendships_v1/random-legacy-id': {
        userA: first.username,
        userB: second.username,
        requestedBy: first.username,
        status: 'accepted',
      },
      'group_invites_v1/legacy-invite': {
        invitedUsername: first.username,
        invitedBy: second.username,
      },
      'referrals_v1/first.last': {
        code: 'ABCDEFGH',
        referredUsers: [{ username: second.username, joinedAt: 1 }],
      },
      'referral_codes_v1/ABCDEFGH': { username: first.username },
      [`passkey_users/${oldHandle}`]: {
        username: first.username,
        school: first.school,
        encryptedRefreshToken: 'secret',
      },
      [`passkey_users/${oldHandle}/credentials/device`]: { publicKey: 'keep', signCount: 3 },
      'stats/loginStats': {
        total_logins: 5,
        users: [
          { username: first.username, login_count: 3, data: { notes: ['legacy'] } },
          { username: second.username, login_count: 2 },
        ],
      },
    },
    { retry: true }
  );
  const migration = load('app/api/lib/accountMigration.ts');
  await Promise.all([
    migration.ensureAccountMigration(first),
    migration.ensureAccountMigration(first),
  ]);
  assert.equal(data.get('notes_v2/mine').userId, first.userId);
  assert.equal(data.get('notes_v2/mine').username, undefined);
  assert.equal(data.get('notes_v2/theirs').username, second.username);
  assert.equal(data.get('profiles_v1/123456').loginUsername, first.username);
  assert.equal(data.has('profiles_v1/first.last'), false);
  assert.equal(data.get('grade_tracker_v1/123456_10').assessments[0], 1);
  assert.equal(
    data.get('conversations_v1/encryption-salt').participantIds.join(','),
    '123456,second.last'
  );
  assert.equal(data.get('conversations_v1/encryption-salt').lastReadAt['123456'], 30);
  assert.equal(data.get('messages_v1/old').content, 'ciphertext');
  assert.equal(data.get(`passkey_users/${newHandle}/credentials/device`).publicKey, 'keep');
  assert.equal(data.get('passkey_credential_index/device').userHandle, newHandle);
  assert.equal(data.has(`passkey_users/${oldHandle}`), false);
  assert.equal(data.get('stats/loginStats').users.length, 1);
  assert.equal(data.get('legacy_user_data/123456').entries[0].data.notes[0], 'legacy');
  assert.equal(data.get('login_users/123456').loginCount, 3);
  const before = commits.length;
  await migration.ensureAccountMigration(first);
  assert.equal(commits.length, before);

  await migration.ensureAccountMigration(second);
  const conversation = data.get('conversations_v1/encryption-salt');
  assert.equal(conversation.participantIds.join(','), '123456,654321');
  const { normalizeMessageIdentity } = load('lib/accountReferences.ts');
  const message = normalizeMessageIdentity(
    data.get('messages_v1/old'),
    conversation.participantAliases
  );
  assert.equal(message.senderUserId, '123456');
  assert.equal(message.reactions.like.join(','), '123456,654321');
  const friendship = await load('app/api/lib/friendsDb.ts').getFriendship('123456', '654321');
  assert.equal(friendship.id, 'random-legacy-id');
  assert.equal(data.get('group_invites_v1/legacy-invite').invitedById, '654321');
  assert.equal(await load('app/api/lib/referralDb.ts').creditReferral('123456', '654321'), false);
  assert.equal(data.get('stats/loginStats').total_logins, 5);
});

test('completed migration uses one alias read and caches only the matching account', async () => {
  const identity = { username: 'first.last', userId: '123456', school: 'engelska' };
  let reads = 0;
  const db = {
    collection: (name) => ({
      doc: (id) => ({
        get: async () => {
          assert.equal(name, 'account_aliases');
          assert.equal(id, identity.username);
          reads++;
          return { data: () => ({ ...identity, migrationVersion: 1 }) };
        },
      }),
    }),
    runTransaction: async () => assert.fail('completed account opened a transaction'),
  };
  const { ensureAccountMigration } = createLoader({ './firebaseAdmin': { db, getDb: () => db } })(
    'app/api/lib/accountMigration.ts'
  );
  await Promise.all([ensureAccountMigration(identity), ensureAccountMigration(identity)]);
  await ensureAccountMigration({ ...identity, username: 'First.Last', school: 'Engelska' });
  assert.equal(reads, 1);
});

test('lazy migration resumes after failure, preserves newer records, and rejects conflicting claims', async () => {
  const identity = { username: 'first.last', userId: '123456', school: 'engelska' };
  const { data, load } = createStore(
    {
      'profiles_v1/first.last': { displayName: 'Old', bio: 'legacy bio' },
      'profiles_v1/123456': { displayName: 'New' },
      'notes_v2/mine': { username: identity.username, content: 'keep' },
    },
    { failCommit: 3 }
  );
  const { ensureAccountMigration } = load('app/api/lib/accountMigration.ts');
  await assert.rejects(ensureAccountMigration(identity), /Injected commit failure/);
  assert.equal(data.get('account_aliases/first.last').migrationVersion, undefined);
  await ensureAccountMigration(identity);
  assert.equal(data.get('profiles_v1/123456').displayName, 'New');
  assert.equal(data.get('profiles_v1/123456').bio, 'legacy bio');
  assert.equal(
    [...data.keys()].some((key) => key.startsWith('account_migration_conflicts/')),
    true
  );
  await assert.rejects(ensureAccountMigration({ ...identity, userId: '654321' }), /already linked/);
  assert.equal(data.has('profiles_v1/654321'), false);
});

test('lazy migration pages owner records while deleting matches and changing their query fields', async () => {
  const initial = Object.fromEntries(
    Array.from({ length: 205 }, (_, index) => [
      `notes_v2/note-${String(index).padStart(3, '0')}`,
      { username: 'first.last', content: String(index) },
    ])
  );
  const { data, load } = createStore(initial);
  await load('app/api/lib/accountMigration.ts').ensureAccountMigration({
    username: 'first.last',
    userId: '123456',
    school: 'engelska',
  });
  assert.equal(
    [...data.entries()].filter(
      ([key, value]) => key.startsWith('notes_v2/') && value.userId === '123456'
    ).length,
    205
  );
});

const routePaths = [
  'notes',
  'notes/[id]',
  'notes/[id]/share',
  'notes/shared/[token]',
  'flashcards',
  'flashcards/[deckId]',
  'flashcards/[deckId]/cards',
  'flashcards/[deckId]/cards/[cardId]',
  'flashcards/import',
  'countdowns',
];
const context = {
  params: Promise.resolve({ id: 'note', deckId: 'deck', cardId: 'card', token: 'a'.repeat(40) }),
};
const request = (method, body) =>
  new NextRequest('http://localhost/api/test?id=countdown', {
    method,
    ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
function loadRoute(route, authenticated = true, overrides = {}) {
  const noWrite = () => {
    throw new Error('Unexpected database mutation');
  };
  const database = new Proxy(
    { getDeckById: async () => ({ id: 'deck' }) },
    {
      get: (target, key) => target[key] ?? noWrite,
    }
  );
  return createLoader({
    '@/app/api/lib/authenticatedUser': {
      getAuthenticatedUserId: async () => (authenticated ? 'first.last' : null),
    },
    '@/app/api/lib/notesDb': database,
    '@/app/api/lib/flashcardsDb': database,
    '@/app/api/lib/countdownsDb': database,
    '@/app/api/lib/statsHelper': { trackNoteCreated: noWrite },
    ...overrides,
  })(`app/api/${route}/route.ts`);
}

test('palette note summaries return only display fields and leave full notes intact', async () => {
  const summary = { id: 'note', title: 'Swedish verbs', status: 'draft', updatedAt: 123 };
  const note = { ...summary, content: 'Private text', shareToken: 'secret', userId: 'first.last' };
  const { GET } = loadRoute('notes', true, {
    '@/app/api/lib/notesDb': {
      getNotesByUser: async (userId) => {
        assert.equal(userId, note.userId);
        return [note];
      },
    },
  });
  const result = await GET(new NextRequest('http://localhost/api/notes?summary=1'));
  assert.deepEqual((await result.json()).notes, [summary]);
  const full = await GET(new NextRequest('http://localhost/api/notes'));
  assert.deepEqual((await full.json()).notes, [note]);
});

test('dashboard reads the current Stockholm school week and forwards each resource independently', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2024-12-29T23:30:00Z') });
  const calls = [];
  const api = { defaults: { baseURL: 'https://sms.schoolsoft.se/engelska' } };
  const upstreamData = [{ id: 123 }];
  const { GET } = loadRoute('dashboard', true, {
    '@/app/api/lib/schoolsoft': {
      requireSession: async () => ({ school: 'engelska', cookieString: 'JSESSIONID=example' }),
      createSchoolsoftClient: (school) => {
        assert.equal(school, 'engelska');
        return api;
      },
      getRequestSession: () => null,
    },
    '@/app/api/lib/schoolsoftReadCache': {
      cachedSchoolsoftGet: async (client, cookies, path, options) => {
        assert.equal(client, api);
        assert.equal(cookies, 'JSESSIONID=example');
        calls.push({ path, force: options.force });
        return { data: upstreamData };
      },
    },
    '@/app/api/lib/statsHelper': { trackAssignmentsFetch: () => {} },
  });
  for (const resource of ['assignments', 'results', 'bookings']) {
    const response = await GET(
      new NextRequest(`http://localhost/api/dashboard?resource=${resource}&refresh=1`)
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: upstreamData });
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  }
  assert.deepEqual(calls, [
    {
      path: '/rest-api/student/startpage/assignments?from_date=2024-12-30&to_date=2025-01-05',
      force: true,
    },
    { path: '/rest-api/student/startpage/assessments?limit=6&onlyUnRead=false', force: true },
    {
      path: '/rest-api/student/startpage/timebooking/current?limit=6&onlyShowUnread=false',
      force: true,
    },
  ]);
  const invalid = await GET(new NextRequest('http://localhost/api/dashboard?resource=unknown'));
  assert.equal(invalid.status, 400);
  assert.equal(calls.length, 3);
});

test('dashboard layout saves new and legacy widgets only for the requesting account', async () => {
  const saved = [];
  const { PUT } = loadRoute('layout', true, {
    '@/app/api/lib/layoutDb': {
      saveLayout: async (account, layout) => saved.push({ account, layout }),
    },
  });
  const layout = {
    version: 1,
    widgets: ['homework', 'next-lesson', 'results', 'bookings', 'shortcuts'].map((widgetId) => ({
      instanceId: widgetId,
      widgetId,
      size: '2x1',
    })),
  };
  const save = (account) =>
    PUT(
      new NextRequest(`http://localhost/api/layout?account=${account}`, {
        method: 'PUT',
        body: JSON.stringify({ layout }),
      })
    );
  assert.equal((await save('another.account')).status, 401);
  assert.equal(saved.length, 0);
  const response = await save('first.last');
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).layout, layout);
  assert.equal(saved[0].account, 'first.last');
});

test('dashboard appearance changes persist even when the widgets stay the same', async () => {
  const { load, commits } = createStore();
  const layoutDb = load('app/api/lib/layoutDb.ts');
  const { GET, PUT } = loadRoute('layout', true, { '@/app/api/lib/layoutDb': layoutDb });
  const url = 'http://localhost/api/layout?account=first.last';
  const widgets = [
    { instanceId: 'schedule', widgetId: 'schedule', size: '2x2', highlighted: true },
  ];
  const save = (appearance) =>
    PUT(
      new NextRequest(url, {
        method: 'PUT',
        body: JSON.stringify({ layout: { version: 1, widgets, appearance } }),
      })
    );
  const appearance = { accent: 'lagoon', density: 'compact', showPlanner: true };
  assert.equal((await save(appearance)).status, 200);
  const updated = { ...appearance, showPlanner: false };
  assert.equal((await save(updated)).status, 200);
  assert.equal((await save({ ...updated, density: 'invalid' })).status, 400);
  const response = await GET(new NextRequest(url));
  const { layout } = await response.json();
  assert.deepEqual(layout.appearance, updated);
  assert.deepEqual(layout.widgets, widgets);
  assert.equal(commits.flat().length, 2);
});

test('message sends accept null or omitted replies and validate reply IDs before writing', async () => {
  const writes = [];
  const route = createLoader({
    '@/app/api/lib/schoolsoft': {
      requireSession: async () => ({ userId: '123456', school: 'engelska', cookieString: '' }),
      getRequestSession: () => null,
    },
    '@/app/api/lib/messagingDb': {
      getConversation: async () => ({ participantIds: ['123456', '654321'], encrypted: false }),
      getReplyMessage: async (id) => ({ id, content: 'Original', senderDisplayName: 'Other' }),
      createMessage: async (...args) => {
        writes.push(args);
        return { id: `sent-${writes.length}`, content: args[3], replyTo: args[4] };
      },
    },
    '@/app/api/lib/notesDb': {},
    '@/app/api/lib/flashcardsDb': {},
    '@/app/api/lib/profileDb': { getProfile: async () => ({ displayName: 'Sender' }) },
    '@/app/api/lib/statsHelper': { trackMessageSent: () => {} },
    './accountRegistry': { isAccountReference: () => true },
  })('app/api/conversations/[conversationId]/route.ts');
  for (const body of [
    { content: 'Hello', replyTo: null },
    { content: 'Hello' },
    { content: 'Hello', replyTo: { messageId: 'original' } },
  ]) {
    const response = await route.POST(
      new NextRequest('http://localhost/api/conversations/conversation', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ conversationId: 'conversation' }) }
    );
    assert.equal(response.status, 200);
    assert.equal((await response.json()).success, true);
  }
  assert.equal(writes[0][4], null);
  assert.equal(writes[1][4], null);
  assert.equal(writes[2][4].messageId, 'original');
  for (const replyTo of [{}, { messageId: 'bad/path' }, 'original', []]) {
    const response = await route.POST(
      new NextRequest('http://localhost/api/conversations/conversation', {
        method: 'POST',
        body: JSON.stringify({ content: 'Hello', replyTo }),
      }),
      { params: Promise.resolve({ conversationId: 'conversation' }) }
    );
    assert.equal(response.status, 400);
  }
  assert.equal(writes.length, 3);
});

test('every private handler rejects missing authentication', async () => {
  for (const route of routePaths.filter((name) => !name.includes('shared/'))) {
    for (const [method, handler] of Object.entries(loadRoute(route, false))) {
      const response = await handler(request(method), context);
      assert.equal(response.status, 401, `${method} ${route}`);
      assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
    }
  }
});

test('all body-writing routes reject malformed JSON and non-object bodies before writing', async () => {
  for (const route of routePaths) {
    if (route.includes('/share')) continue;
    for (const [method, handler] of Object.entries(loadRoute(route))) {
      if (!['POST', 'PUT', 'PATCH'].includes(method)) continue;
      for (const body of ['{', 'null', '[]', 'true', '42', '"text"']) {
        assert.equal(
          (await handler(request(method, body), context)).status,
          400,
          `${method} ${route}: ${body}`
        );
      }
    }
  }
});

test('invalid fields and empty updates cannot reach persistence', async () => {
  const cases = [
    ['notes', 'POST', { status: 'unknown' }],
    ['notes', 'POST', { title: {} }],
    ['notes', 'POST', { content: 'x'.repeat(200001) }],
    ['notes/[id]', 'PUT', {}],
    ['flashcards', 'POST', { title: 'Deck', subjectId: 1.5 }],
    ['flashcards/[deckId]', 'PATCH', { title: ' ' }],
    ['flashcards/[deckId]', 'PATCH', { tags: [123] }],
    ['flashcards/[deckId]/cards', 'POST', { cards: [{ front: 'ok' }, null] }],
    ['flashcards/[deckId]/cards', 'POST', { cards: Array(501).fill({ front: 'ok' }) }],
    ['flashcards/[deckId]/cards/[cardId]', 'PATCH', { rating: 'Good' }],
    ['flashcards/[deckId]/cards/[cardId]', 'PATCH', { rating: 'Pass', expectedLastReview: null }],
    [
      'flashcards/[deckId]/cards/[cardId]',
      'PATCH',
      { rating: 'Good', expectedLastReview: null, interval: 10 },
    ],
    ['flashcards/[deckId]/cards/[cardId]', 'PATCH', { starred: 1 }],
    ['flashcards/[deckId]/cards/[cardId]', 'PATCH', { nextReview: -1 }],
    ['flashcards/[deckId]/cards/[cardId]', 'PATCH', '{"easeFactor":1e999}'],
    ['flashcards/[deckId]/cards/[cardId]', 'PATCH', { repetitions: 0.5 }],
    ['flashcards/import', 'POST', { deckId: 'bad/path' }],
    ['countdowns', 'POST', { title: 'Exam', targetDate: 1e20 }],
    ['countdowns', 'PATCH', { category: 'unknown' }],
    ['countdowns', 'PATCH', { theme: 'unknown' }],
    ['countdowns', 'PATCH', { title: ' ' }],
    ['countdowns', 'PATCH', {}],
  ];
  for (const [route, method, body] of cases) {
    assert.equal(
      (await loadRoute(route)[method](request(method, body), context)).status,
      400,
      `${route}: ${JSON.stringify(body)}`
    );
  }
});

test('oversized bodies return 413', async () => {
  const response = await loadRoute('notes').POST(
    request('POST', JSON.stringify({ content: 'x'.repeat(4_000_000) })),
    context
  );
  assert.equal(response.status, 413);
});

test('public notes only expose explicitly allowed fields and reject invalid tokens', async () => {
  let reads = 0;
  const route = loadRoute('notes/shared/[token]', true, {
    '@/app/api/lib/notesDb': {
      getNoteByShareToken: async () => {
        reads++;
        return {
          id: 'note',
          title: 'Title',
          content: 'Body',
          status: 'draft',
          createdAt: 1,
          updatedAt: 2,
          userId: 'private',
          shareToken: 'secret',
          futurePrivateField: 'secret',
        };
      },
    },
  });
  const response = await route.GET(request('GET'), context);
  assert.deepEqual(
    Object.keys((await response.json()).note).sort(),
    ['id', 'title', 'content', 'status', 'createdAt', 'updatedAt'].sort()
  );
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.equal(
    (await route.GET(request('GET'), { params: Promise.resolve({ token: 'bad' }) })).status,
    400
  );
  assert.equal(reads, 1);
});

const deckPath = 'flashcard_decks_v1/deck';
const cardPath = 'flashcard_cards_v1/card';
const initialCards = () => ({
  [deckPath]: { userId: 'first.last', cardCount: 1 },
  'flashcard_decks_v1/other': { userId: 'first.last', cardCount: 5 },
  [cardPath]: { userId: 'first.last', deckId: 'deck', front: 'Question', back: 'Answer' },
});
const cardInput = { front: 'Question', back: 'Answer', hint: '', tags: [] };

test('card updates and deletions require both the owner and actual parent deck', async () => {
  const store = createStore(initialCards());
  const api = store.load('app/api/lib/flashcardsDb.ts');
  for (const [deckId, username] of [
    ['other', 'first.last'],
    ['deck', 'outsider'],
  ]) {
    assert.equal(await api.updateCard('card', deckId, username, { front: 'changed' }), null);
    assert.equal(await api.deleteCard('card', deckId, username), false);
  }
  assert.equal(store.data.get(cardPath).front, 'Question');
  assert.equal(store.commits.flat().length, 0);
});

test('repeated concurrent deletes decrement the count once', async () => {
  const store = createStore(initialCards());
  const api = store.load('app/api/lib/flashcardsDb.ts');
  const results = await Promise.all(
    Array.from({ length: 10 }, () => api.deleteCard('card', 'deck', 'first.last'))
  );
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(store.data.get(deckPath).cardCount, 0);
  assert.equal(store.data.has(cardPath), false);
});

test('failed card writes do not leave orphan cards or incorrect counts', async () => {
  const store = createStore(initialCards(), { failCommit: 1 });
  const api = store.load('app/api/lib/flashcardsDb.ts');
  await assert.rejects(api.createCard('deck', 'first.last', cardInput), /Injected commit failure/);
  assert.equal(store.data.get(deckPath).cardCount, 1);
  assert.equal(
    [...store.data.keys()].filter((key) => key.startsWith('flashcard_cards_v1/')).length,
    1
  );
});

test('card creation refuses missing and foreign decks', async () => {
  const store = createStore(initialCards());
  const api = store.load('app/api/lib/flashcardsDb.ts');
  assert.equal(await api.createCard('missing', 'first.last', cardInput), null);
  assert.equal(await api.createCard('deck', 'outsider', cardInput), null);
  assert.equal(store.commits.flat().length, 0);
});

test('500-card imports survive transaction retries with accurate counts and fresh study progress', async () => {
  const store = createStore(
    { [deckPath]: { userId: 'first.last', cardCount: 0 } },
    { retry: true }
  );
  const api = store.load('app/api/lib/flashcardsDb.ts');
  const cards = await api.bulkCreateCards('deck', 'first.last', Array(500).fill(cardInput));
  assert.equal(cards.length, 500);
  assert.equal(new Set(cards.map((card) => card.id)).size, 500);
  assert.equal(store.data.get(deckPath).cardCount, 500);
  assert.equal(store.commits.length, 2);
  assert.ok(cards.every((card) => card.repetitions === 0 && card.lastReview === null));
});

test('a later failed import chunk preserves counts for the committed cards', async () => {
  const store = createStore(
    { [deckPath]: { userId: 'first.last', cardCount: 0 } },
    { failCommit: 2 }
  );
  const api = store.load('app/api/lib/flashcardsDb.ts');
  await assert.rejects(
    api.bulkCreateCards('deck', 'first.last', Array(500).fill(cardInput)),
    /Injected commit failure/
  );
  assert.equal(store.data.get(deckPath).cardCount, 400);
  assert.equal(
    [...store.data.keys()].filter((key) => key.startsWith('flashcard_cards_v1/')).length,
    400
  );
});

test('large deck deletion stays within write limits and preserves other decks', async () => {
  const initial = initialCards();
  initial[deckPath].cardCount = 1001;
  for (let index = 0; index < 1000; index++)
    initial[`flashcard_cards_v1/card-${index}`] = { userId: 'first.last', deckId: 'deck' };
  initial['flashcard_cards_v1/other-card'] = { userId: 'first.last', deckId: 'other' };
  const store = createStore(initial);
  const api = store.load('app/api/lib/flashcardsDb.ts');
  assert.equal(await api.deleteDeck('deck', 'outsider'), false);
  assert.equal(await api.deleteDeck('deck', 'first.last'), true);
  assert.equal(store.data.has(deckPath), false);
  assert.equal([...store.data.values()].filter((value) => value.deckId === 'deck').length, 0);
  assert.equal(store.data.has('flashcard_cards_v1/other-card'), true);
});

test('identical note, countdown, deck, and card updates do not write', async () => {
  const store = createStore({
    ...initialCards(),
    'notes_v2/note': { userId: 'first.last', title: 'Title', shareToken: null, updatedAt: 123 },
    'countdowns_v1/countdown': { userId: 'first.last', title: 'Title', updatedAt: 123 },
  });
  const notes = store.load('app/api/lib/notesDb.ts');
  const countdowns = store.load('app/api/lib/countdownsDb.ts');
  const flashcards = store.load('app/api/lib/flashcardsDb.ts');
  assert.equal((await notes.updateNote('note', 'first.last', { title: 'Title' })).updatedAt, 123);
  assert.equal(
    (await countdowns.updateCountdown('countdown', 'first.last', { title: 'Title' })).updatedAt,
    123
  );
  await notes.revokeShareToken('note', 'first.last');
  await flashcards.updateDeck('deck', 'first.last', { tags: [] });
  await flashcards.updateCard('card', 'deck', 'first.last', { front: 'Question', tags: [] });
  assert.equal(store.commits.flat().length, 0);
});

test('deck-copy failures clean up the newly created copy', async () => {
  let deleted;
  const route = loadRoute('flashcards/import', true, {
    '@/app/api/lib/flashcardsDb': {
      getDeckByIdAny: async () => ({ userId: 'owner', title: 'Shared' }),
      canImportDeck: async () => true,
      getCardsByDeck: async (id, username) => {
        assert.equal(username, 'owner');
        return [cardInput];
      },
      createDeck: async (username) => {
        assert.equal(username, 'first.last');
        return { id: 'copy' };
      },
      bulkCreateCards: async () => {
        throw new Error('Import failed');
      },
      deleteDeck: async (id) => {
        deleted = id;
      },
    },
  });
  assert.equal((await route.POST(request('POST', { deckId: 'deck' }), context)).status, 500);
  assert.equal(deleted, 'copy');
});

test('deck imports require an active share message in a conversation the requester belongs to', async () => {
  const sourceDeck = { id: 'deck', userId: 'owner' };
  const message = {
    senderUserId: 'owner',
    conversationId: 'conversation',
    deletedAt: null,
    shareCard: { type: 'flashdeck', deckId: 'deck' },
  };
  for (const [sharedMessage, participantIds, allowed] of [
    [message, ['recipient'], true],
    [message, ['outsider'], false],
    [{ ...message, deletedAt: 123 }, ['recipient'], false],
    [{ ...message, senderUserId: 'outsider' }, ['recipient'], false],
    [{ ...message, shareCard: { type: 'flashdeck', deckId: 'other' } }, ['recipient'], false],
  ]) {
    const store = createStore({
      'messages_v1/message': sharedMessage,
      'conversations_v1/conversation': { participantIds },
    });
    const api = store.load('app/api/lib/flashcardsDb.ts');
    assert.equal(await api.canImportDeck(sourceDeck, 'recipient', 'message'), allowed);
    assert.equal(await api.canImportDeck(sourceDeck, 'recipient'), false);
    assert.equal(await api.canImportDeck(sourceDeck, 'recipient', 'missing'), false);
    assert.equal(await api.canImportDeck(sourceDeck, 'owner'), true);
  }
});

test('unauthorized imports do not read source cards or create a copy', async () => {
  const route = loadRoute('flashcards/import', true, {
    '@/app/api/lib/flashcardsDb': {
      getDeckByIdAny: async () => ({ id: 'deck', userId: 'owner' }),
      canImportDeck: async () => false,
    },
  });
  assert.equal((await route.POST(request('POST', { deckId: 'deck' }), context)).status, 404);
});

test('valid creates, metadata edits, and study reviews preserve their response contracts', async () => {
  const cases = [
    ['notes', 'POST', {}, 'createNote', 'note', 201],
    ['notes/[id]', 'PUT', { content: 'Updated' }, 'updateNote', 'note', 200],
    ['flashcards', 'POST', { title: 'Deck' }, 'createDeck', 'deck', 201],
    ['flashcards/[deckId]', 'PATCH', { subjectId: null, color: 'sky' }, 'updateDeck', 'deck', 200],
    ['flashcards/[deckId]/cards', 'POST', { front: 'Question' }, 'createCard', 'card', 201],
    ['flashcards/[deckId]/cards', 'POST', { cards: [cardInput] }, 'bulkCreateCards', 'cards', 201],
    [
      'flashcards/[deckId]/cards/[cardId]',
      'PATCH',
      { rating: 'Good', expectedLastReview: null },
      'updateCard',
      'card',
      200,
    ],
    [
      'flashcards/[deckId]/cards/[cardId]',
      'PATCH',
      { repetitions: 2, interval: 6, easeFactor: 2.5, nextReview: 1000, lastReview: null },
      'updateCard',
      'card',
      200,
    ],
    [
      'countdowns',
      'POST',
      { title: 'Exam', targetDate: 1000, category: 'exam' },
      'createCountdown',
      'countdown',
      201,
    ],
    ['countdowns', 'PATCH', { pinned: true }, 'updateCountdown', 'countdown', 200],
  ];
  for (const [routePath, method, body, operation, key, status] of cases) {
    let calls = 0;
    const database = {
      getDeckById: async () => ({ id: 'deck' }),
      [operation]: async (...args) => {
        calls++;
        assert.ok(args.includes('first.last'));
        return key === 'cards' ? [{ id: 'created' }] : { id: 'created' };
      },
    };
    const route = loadRoute(routePath, true, {
      '@/app/api/lib/notesDb': database,
      '@/app/api/lib/flashcardsDb': database,
      '@/app/api/lib/countdownsDb': database,
      '@/app/api/lib/statsHelper': { trackNoteCreated: () => {} },
    });
    const response = await route[method](request(method, body), context);
    assert.equal(response.status, status, routePath);
    const result = await response.json();
    assert.equal(result.success, true);
    assert.ok(result[key]);
    assert.equal(calls, 1);
  }
});

test('username verification has an upstream deadline and handles malformed session responses', async () => {
  let responseData = { user: { userName: 'First.Last' } };
  const auth = createLoader({
    axios: {
      get: async (url, config) => {
        assert.equal(config.timeout, 5000);
        assert.ok(config.signal instanceof AbortSignal);
        return { status: 200, data: responseData };
      },
    },
  })('app/api/lib/auth.ts');
  assert.equal(await auth.authUserWithUsername('cookie', ' FIRST.LAST '), true);
  responseData = {};
  assert.equal(await auth.authUserWithUsername('cookie', 'first.last'), false);
});

test('message changes require the URL conversation and its current membership', async () => {
  const initial = {
    'conversations_v1/first': { participantIds: ['123456'], type: 'dm' },
    'conversations_v1/second': { participantIds: ['123456'], type: 'group', adminUserId: '123456' },
    'messages_v1/message': {
      conversationId: 'first',
      senderUserId: '123456',
      content: 'Original',
      deletedAt: null,
    },
  };
  const store = createStore(initial);
  const api = store.load('app/api/lib/messagingDb.ts');
  assert.equal(await api.editMessage('message', 'second', '123456', 'Changed'), null);
  assert.equal(await api.deleteMessage('message', 'second', '123456'), false);
  assert.equal(await api.editMessage('message', 'first', '654321', 'Changed'), null);
  assert.equal(store.data.get('messages_v1/message').content, 'Original');
  assert.equal((await api.editMessage('message', 'first', '123456', 'Changed')).content, 'Changed');
  await api.setMessagePinned('message', 'first', '123456', true);
  await api.setMessagePinned('message', 'first', '123456', true);
  assert.equal(store.data.get('messages_v1/message').pinned, true);
});

test('passkey challenges cannot be consumed twice', async () => {
  const store = createStore({
    'passkey_challenges/challenge': { challenge: 'test', type: 'authentication', userHandle: '' },
  });
  // Preserve a Timestamp-shaped object without relying on structuredClone methods.
  const timestamp = require('firebase-admin/firestore').Timestamp.now();
  const db = {
    collection: (name) => ({ doc: (id) => ({ path: `${name}/${id}` }) }),
    runTransaction: async (callback) => {
      let deleted = false;
      const result = await callback({
        get: async (ref) => ({
          exists: store.data.has(ref.path),
          data: () => ({ ...store.data.get(ref.path), createdAt: timestamp }),
        }),
        delete: (ref) => {
          store.data.delete(ref.path);
          deleted = true;
        },
      });
      assert.ok(deleted || result === null);
      return result;
    },
  };
  const api = createLoader({ './firebaseAdmin': { db, getDb: () => db } })(
    'app/api/lib/passkeyDb.ts'
  );
  assert.ok(await api.consumeChallenge('challenge'));
  assert.equal(await api.consumeChallenge('challenge'), null);
});

test('group creation stores ID members and leaving transfers administration', async () => {
  const store = createStore();
  const api = store.load('app/api/lib/messagingDb.ts');
  const group = await api.createGroupChat({
    creatorUserId: '123456',
    creatorDisplayName: 'Creator',
    groupName: 'Group',
    members: [{ userId: '654321', displayName: 'Member' }],
  });
  assert.equal(group.participantIds.join(','), '123456,654321');
  assert.equal(group.participantNames['654321'], 'Member');
  assert.equal(group.adminUserId, '123456');
  const left = await api.removeGroupMember(group.id, '123456', '123456');
  assert.equal(left.adminUserId, '654321');
  assert.equal(left.participantIds.join(','), '654321');
  assert.equal(await api.updateGroupInfo(group.id, '123456', { groupName: 'Forbidden' }), null);
});

function browserCookieJar(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    request(path, init) {
      return new NextRequest('https://ssp.test' + path, {
        ...init,
        headers: {
          ...init?.headers,
          cookie: Array.from(
            values,
            ([name, value]) => `${name}=${encodeURIComponent(value)}`
          ).join('; '),
        },
      });
    },
    apply(response) {
      for (const cookie of response.cookies.getAll()) {
        if (cookie.maxAge === 0) values.delete(cookie.name);
        else values.set(cookie.name, cookie.value);
      }
    },
  };
}

test('adding and switching accounts preserves legacy credentials and scopes refreshes', async () => {
  const load = createLoader({
    './schoolsoft': { getRequestSession: () => undefined },
  });
  const accounts = load('app/api/lib/accountCookies.ts');
  const handlers = load('app/api/accounts/route.ts');
  const { ACTIVE_ACCOUNT_COOKIE, accountCookieName } = load('lib/account-contract.ts');
  const jar = browserCookieJar({
    ssp_school: 'school-a',
    ssp_username: 'old.account',
    ssp_userid: '1',
    ssp_jsessionid: 'old-session',
  });
  const login = NextResponse.json({ success: true });
  login.cookies.set('ssp_jsessionid', 'new-session');
  login.cookies.set('ssp_ss_refresh_token', 'private-refresh');
  const signedIn = accounts.saveSignedInAccount(jar.request('/api/login'), login, {
    school: 'school-b',
    username: 'new.account',
    userId: '2',
  });
  const id = signedIn.cookies.get(ACTIVE_ACCOUNT_COOKIE).value;
  const refreshCookieName = accountCookieName(id, 'ssp_ss_refresh_token');
  assert.equal(signedIn.cookies.has('ssp_jsessionid'), false);
  assert.equal(signedIn.cookies.get(refreshCookieName).httpOnly, true);
  assert.equal(signedIn.cookies.get(refreshCookieName).path, '/api');
  jar.apply(signedIn);
  assert.equal(
    accounts.getSessionCookie(jar.request('/api/session'), 'ssp_jsessionid'),
    'new-session'
  );

  const listed = await handlers.GET(jar.request('/api/accounts'));
  const listedBody = await listed.text();
  assert.equal(JSON.parse(listedBody).accounts.length, 2);
  assert.doesNotMatch(listedBody, /private-refresh|old-session|new-session/);

  const pendingRequest = jar.request('/api/session');
  const switched = await handlers.POST(
    jar.request('/api/accounts', {
      method: 'POST',
      headers: { 'x-ssp-account': id },
      body: JSON.stringify({ id: 'legacy' }),
    })
  );
  assert.equal(switched.status, 200);
  jar.apply(switched);

  const refresh = NextResponse.json({ success: true });
  refresh.cookies.set('ssp_jsessionid', 'new-session-renewed');
  jar.apply(accounts.scopeSessionCookies(refresh, accounts.activeAccount(pendingRequest)));
  assert.equal(
    accounts.getSessionCookie(jar.request('/api/session'), 'ssp_jsessionid'),
    'old-session'
  );

  const staleChange = await handlers.POST(
    jar.request('/api/accounts', {
      method: 'POST',
      headers: { 'x-ssp-account': id },
      body: JSON.stringify({ id: 'legacy' }),
    })
  );
  assert.equal(staleChange.status, 409);

  const switchBack = await handlers.POST(
    jar.request('/api/accounts', {
      method: 'POST',
      headers: { 'x-ssp-account': 'legacy' },
      body: JSON.stringify({ id }),
    })
  );
  jar.apply(switchBack);
  assert.equal(
    accounts.getSessionCookie(jar.request('/api/session'), 'ssp_jsessionid'),
    'new-session-renewed'
  );
});

test('signing out removes only the active account and late refreshes cannot revive it', async () => {
  const load = createLoader({ './schoolsoft': { getRequestSession: () => undefined } });
  const accounts = load('app/api/lib/accountCookies.ts');
  const logout = load('app/api/logout/route.ts');
  const handlers = load('app/api/accounts/route.ts');
  const jar = browserCookieJar();

  function signIn(userId) {
    const response = NextResponse.json({ success: true });
    response.cookies.set('ssp_jsessionid', 'session-' + userId);
    jar.apply(
      accounts.saveSignedInAccount(jar.request('/api/login'), response, {
        school: 'school',
        username: 'account-' + userId,
        userId,
      })
    );
  }

  signIn('1');
  signIn('2');
  const signedIn = jar.request('/api/session');
  const removed = accounts.activeAccount(signedIn);
  jar.apply(await logout.POST(jar.request('/api/logout', { method: 'POST' })));
  const late = NextResponse.json({ success: true });
  late.cookies.set('ssp_jsessionid', 'late-session');
  jar.apply(accounts.scopeSessionCookies(late, removed));

  assert.equal(accounts.getSessionCookie(jar.request('/api/session'), 'ssp_jsessionid'), undefined);
  const saved = accounts.listSavedAccounts(jar.request('/api/accounts'));
  assert.deepEqual(
    Array.from(saved, ({ userId }) => userId),
    ['1']
  );
  const denied = await handlers.POST(
    jar.request('/api/accounts', {
      method: 'POST',
      body: JSON.stringify({ id: removed }),
    })
  );
  assert.equal(denied.status, 404);
});

test('both browser login routes keep the selected public origin through the callback', async () => {
  const load = createLoader(
    {
      './schoolsoft': { getRequestSession: () => undefined },
      '@/app/api/lib/mobileAuth': {
        makePkcePair: () => ({ verifier: 'verifier', challenge: 'challenge' }),
        makeState: () => 'state',
        exchangeCodeForToken: async () => ({ access_token: 'test-access' }),
        fetchSchoolsoftSession: async () => ({
          username: 'test.user',
          userId: 42,
          firstName: 'Test',
          lastName: 'User',
        }),
      },
      '@/app/api/auth/v2/lib': { applyAuthV2Cookies: () => {} },
      '@/app/api/lib/accountMigration': { ensureAccountMigration: async () => {} },
      '@/app/api/lib/loginStats': { recordLogin: async () => {} },
      '@/app/api/lib/schoolsoftCookies': {
        requestSchoolsoftCookies: async () => ({ cookies: [] }),
      },
      '@/app/api/lib/statsHelper': { trackLoginEvent: () => {} },
    },
    { NODE_ENV: 'production', NEXT_PUBLIC_APP_URL: 'https://ssp.elias4044.com' }
  );
  const callback = load('app/api/auth/v2/callback/route.ts').GET;
  for (const [requestOrigin, headers, expected] of [
    ['https://ssp.elias4044.com', {}, 'https://ssp.elias4044.com'],
    ['https://ssp.e4044.com', {}, 'https://ssp.e4044.com'],
    [
      'http://localhost:3000',
      { host: 'internal:3000', 'x-forwarded-host': 'ssp.e4044.com' },
      'https://ssp.e4044.com',
    ],
    ['https://ssp.e4044.com', { 'x-forwarded-host': 'untrusted.test' }, 'https://ssp.e4044.com'],
  ]) {
    for (const path of ['initiate', 'initiate/external']) {
      const initiate = load(`app/api/auth/v2/${path}/route.ts`).GET;
      const res = await initiate(
        new NextRequest(`${requestOrigin}/api/auth/v2/${path}?add=1`, { headers })
      );
      const upstream = new URL(res.headers.get('location'));
      const params = upstream.hash
        ? new URLSearchParams(upstream.hash.split('?')[1])
        : upstream.searchParams;
      const redirectUri = `${expected}/api/auth/v2/callback`;
      assert.equal(params.get('redirect_uri'), redirectUri);
      if (params.has('RelayState')) {
        const relay = new URLSearchParams(params.get('RelayState').split('?')[1]);
        assert.equal(relay.get('redirect_uri'), redirectUri);
      }
      const pkce = res.cookies.get('ssp_v2_pkce').value;
      assert.equal(JSON.parse(pkce).redirectUri, redirectUri);

      for (const [query, expectedPath] of [
        ['code=code&state=state', '/dashboard'],
        ['error=access_denied', '/login'],
      ]) {
        const result = await callback(
          new NextRequest(`${requestOrigin}/api/auth/v2/callback?${query}`, {
            headers: { ...headers, cookie: `ssp_v2_pkce=${encodeURIComponent(pkce)}` },
          })
        );
        const destination = new URL(result.headers.get('location'));
        assert.equal(destination.origin, expected);
        assert.equal(destination.pathname, expectedPath);
        if (expectedPath === '/login') assert.equal(destination.searchParams.get('add'), '1');
      }
    }
  }
});

test('AuthV2 allows configured and local origins but ignores unknown production hosts', () => {
  const production = createLoader(
    {},
    {
      NODE_ENV: 'production',
      NEXT_PUBLIC_APP_URL: 'https://school.example',
    }
  )('app/api/auth/v2/origin.ts');
  assert.equal(
    production.authV2Origin(
      new NextRequest('https://untrusted.test/a', {
        headers: { host: 'untrusted.test', 'x-forwarded-host': 'untrusted.test' },
      })
    ),
    'https://school.example'
  );
  assert.equal(
    production.authV2Origin(
      new NextRequest('http://internal/a', {
        headers: { host: 'school.example' },
      })
    ),
    'https://school.example'
  );

  const development = createLoader(
    {},
    {
      NODE_ENV: 'development',
      NEXT_PUBLIC_APP_URL: 'https://ssp.elias4044.com',
    }
  )('app/api/auth/v2/origin.ts');
  assert.equal(
    development.authV2Origin(new NextRequest('http://localhost:3000/a')),
    'http://localhost:3000'
  );
});

test('calendar events use the ISO week endpoint and student creation payload', async () => {
  const calls = [];
  const event = {
    eventId: 355874,
    name: '404412',
    startDate: '2026-12-07T16:30',
    endDate: '2026-12-07T17:00',
    category: 'privateEvent',
    allDay: false,
  };
  const school = {
    ...event,
    eventId: 198426,
    allDay: true,
    category: 'schoolCalendarEvent',
    startDate: '2026-08-05T16:21',
    endDate: '2027-08-11T16:21',
    description: '<p><a href="https://example.org">Calendar</a></p><script>bad()</script>',
  };
  const session = { userId: '123', school: 'engelska', sessionData: { organization: { id: 42 } } };
  const { db } = createStore();
  const load = createLoader({
    './schoolsoft': { getRequestSession: () => undefined },
    '@/app/api/lib/firebaseAdmin': { getDb: () => db },
    '@/app/api/lib/schoolsoft': {
      requireSession: async () => session,
      createSchoolsoftClient: () => ({
        get: async (url) => {
          calls.push({ url });
          return { data: [event, school] };
        },
        post: async (url, body) => {
          calls.push({ url, body });
          return { data: event };
        },
      }),
    },
  });
  const route = load('app/api/schedule/events/route.ts');
  const endpoint = 'http://localhost/api/schedule/events';
  const get = async (query) => (await route.GET(new NextRequest(endpoint + query))).json();
  const send = (method, body) =>
    route[method](
      new NextRequest(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
  const result = await get('?year=2026&week=50');
  assert.equal(calls[0].url, '/rest-api/student/calendar/event/year/2026/week/50');
  const { schoolCalendarItem } = load('lib/schedule-calendar.ts');
  assert.equal(schoolCalendarItem(result.events[0], 'event').start, '16:30');
  assert.equal(schoolCalendarItem(result.events[1], 'event').schoolAnnouncement, true);
  assert.match(result.events[1].description, /Calendar/);
  assert.doesNotMatch(result.events[1].description, /script/);
  const description =
    '<p><b>Study</b><em><s><u>today</u></s></em></p><hr><ol><li>Task</li></ol><a href="javascript:bad()">Link</a>';
  assert.equal((await send('POST', { ...event, description, notes: 'secret' })).status, 201);
  const { url, body } = calls[1];
  assert.equal(url, '/rest-api/student/calendar/event');
  assert.equal(body.fromdate, '2026-12-07 16:30');
  assert.equal(body.todate, '2026-12-07 17:00');
  assert.equal(body.allday, 0);
  assert.equal(body.userType, 'student');
  assert.equal(body.eventSeries.weekInterval, 0);
  assert.ok(body.description.includes('<strong>Study</strong><em><s><u>today'));
  assert.doesNotMatch(JSON.stringify(body), /secret|javascript/);
  assert.equal((await send('POST', { ...event, endDate: event.startDate })).status, 400);
  const details = {
    location: '314',
    notes: 'private',
    tasks: [{ text: 'Read', done: false }],
    links: [{ label: 'Math', href: '/subjects/123/456' }],
  };
  const put = (value) => send('PUT', { eventId: event.eventId, details: value });
  assert.equal((await put(details)).status, 200);
  assert.deepEqual((await get('?eventId=355874')).details, details);
  session.userId = '456';
  assert.equal((await get('?eventId=355874')).details, null);
  session.userId = '123';
  assert.equal(
    (await put({ ...details, links: [{ label: 'Bad', href: 'javascript:bad()' }] })).status,
    400
  );
  await put({ location: '', notes: '', tasks: [], links: [] });
  assert.equal((await get('?eventId=355874')).details, null);
  assert.equal(calls.length, 2);
});

test('calendar fetch uses the ISO week year for a Monday in late December', async () => {
  let params;
  const load = createLoader({
    '@/lib/cache': { fetchCached: (_key, _ttl, run) => run() },
    '@/lib/api-client': {
      apiFetch: async (_url, options) => {
        params = options.params;
        return { events: [] };
      },
    },
  });
  const { fetchCalendarResource } = load('lib/cache/schedule.ts');
  await fetchCalendarResource('events', { monday: '2025-12-29', sunday: '2026-01-04', week: 1 });
  assert.equal(params.year, 2026);
  assert.equal(params.week, 1);
});

function calendarApi(resource, api, db) {
  const load = createLoader({
    './schoolsoft': { getRequestSession: () => null },
    '@/app/api/lib/firebaseAdmin': { getDb: () => db },
    '@/app/api/lib/schoolsoft': {
      requireSession: async () => ({
        school: 'engelska',
        userId: '123',
        cookieString: 'session',
        sessionData: {},
      }),
      createSchoolsoftClient: () => api,
    },
  });
  const route = load('app/api/schedule/' + resource + '/route.ts');
  return (method, body, query = '') =>
    route[method](
      new NextRequest('http://localhost/api/schedule/' + resource + query, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
}

test('repeating events preserve Stockholm dates, selected days and series IDs on edit', async () => {
  const { schoolMidnight, schoolDay } = createLoader()('lib/event-series.ts');
  assert.equal(schoolMidnight('2026-12-12'), '2026-12-11T23:00:00.000Z');
  assert.equal(schoolMidnight('2026-06-12'), '2026-06-11T22:00:00.000Z');
  assert.equal(schoolDay(schoolMidnight('2027-03-28')), '2027-03-28');
  const series = {
    id: '',
    weekInterval: 1,
    monday: false,
    tuesday: false,
    wednesday: true,
    thursday: true,
    friday: false,
    saturday: true,
    sunday: false,
    start: schoolMidnight('2026-12-12'),
    end: schoolMidnight('2027-03-12'),
  };
  const body = {
    name: 'Study',
    fromdate: '2026-12-12 22:00',
    todate: '2026-12-12 22:30',
    allday: 0,
    eventSeries: series,
  };
  const calls = [];
  const send = calendarApi('events', {
    post: async (path, data) => {
      calls.push({ path, data });
      return { data: { eventId: 123 } };
    },
    put: async (path, data) => {
      calls.push({ path, data });
      return { data: '' };
    },
  });
  assert.equal((await send('POST', body)).status, 201);
  assert.deepEqual(structuredClone(calls[0].data.eventSeries), series);
  assert.equal(
    (await send('PUT', { ...body, eventId: 123, eventSeries: { ...series, id: 456 } })).status,
    200
  );
  assert.equal(calls[1].path, '/rest-api/student/calendar/event/123');
  assert.equal(calls[1].data.eventSeries.id, 456);
  assert.equal(
    (
      await send('POST', {
        ...body,
        eventSeries: { ...series, wednesday: false, thursday: false, saturday: false },
      })
    ).status,
    400
  );
  assert.equal(calls.length, 2);
});

function guardStore() {
  let reserved = false;
  const doc = {
    async create() {
      if (reserved) throw new Error('Already exists');
      reserved = true;
      return { writeTime: 1 };
    },
    async get() {
      return { updateTime: reserved ? 1 : null };
    },
    async delete() {
      reserved = false;
    },
  };
  return { collection: () => ({ doc: () => doc }) };
}
test('calendar link creation fails closed on errors, malformed replies and ambiguous POST results', async () => {
  let posts = 0;
  let reply;
  const send = calendarApi(
    'ical',
    {
      get: async () => {
        if (!reply) throw new Error('500');
        return reply;
      },
      post: async () => {
        posts++;
        throw new Error('timeout');
      },
    },
    guardStore()
  );
  for (reply of [
    undefined,
    { status: 200, data: null },
    { status: 200, data: [] },
    { status: 200, data: { id: 123, url: 'https://example.org' } },
  ]) {
    assert.equal((await send('POST', { confirm: true })).status, 502);
  }
  assert.equal(posts, 0);
  reply = { status: 204 };
  assert.equal((await send('POST', { confirm: true })).status, 502);
  assert.equal((await send('POST', { confirm: true })).status, 409);
  assert.equal(posts, 1);
});
test('calendar subscription uses a single upstream POST across concurrent requests, downloads and renames', async () => {
  let link = null,
    posts = 0;
  const root = '/rest-api/student/ical/subscription';
  const send = calendarApi(
    'ical',
    {
      get: async (path) => {
        if (path === '/rest-api/ical-feed/student/token')
          return { data: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR' };
        assert.equal(path, root);
        return link ? { status: 200, data: link } : { status: 204 };
      },
      post: async (path) => {
        assert.equal(path, root);
        posts++;
        link = {
          id: 125,
          description: 'School',
          url: 'https://sms.schoolsoft.se/engelska/rest-api/ical-feed/student/token',
        };
        return { data: '125' };
      },
      put: async (path, data) => {
        assert.equal(path, root + '/125');
        link = data;
        return { data };
      },
      delete: async (path) => {
        assert.equal(path, root + '/125');
        link = null;
      },
    },
    guardStore()
  );
  const create = () => send('POST', { confirm: true });
  const requests = await Promise.all([create(), create(), create()]);
  assert.equal(requests.filter((r) => r.status === 201).length, 1);
  assert.equal((await create()).status, 200);
  assert.equal(
    (await send('PUT', { id: 125, description: 'Updated', url: 'https://example.org' })).status,
    200
  );
  assert.equal(link.description, 'Updated');
  const file = await send('GET', undefined, '?download=1&id=125');
  assert.match(file.headers.get('Content-Disposition'), /SchoolSoft.ics/);
  assert.equal(await file.text(), 'BEGIN:VCALENDAR\r\nEND:VCALENDAR');
  assert.equal((await send('DELETE', { id: 126 })).status, 409);
  assert.equal((await send('DELETE', { id: 125 })).status, 200);
  assert.equal(link, null);
  assert.equal(posts, 1);
});
test('calendar settings require the account settings ID and all seven choices', async () => {
  const prefs = {
    id: 2010,
    fetchLessons: true,
    fetchCalendarEvents: true,
    fetchTimeBookings: true,
    fetchAssignments: false,
    fetchPlannings: true,
    fetchLunchMenu: true,
    fetchLeavePickup: false,
  };
  const send = calendarApi('ical', {
    get: async () => ({ data: prefs }),
    put: async (path, data) => {
      assert.equal(path, '/rest-api/student/ical/settings/2010');
      return { data };
    },
  });
  const update = (body) => send('PUT', body, '?resource=settings');
  assert.equal((await update({ ...prefs, id: 2 })).status, 409);
  assert.equal((await update({ id: 2010 })).status, 400);
  assert.deepEqual((await (await update(prefs)).json()).settings, prefs);
});

test('personal calendar ignores stale lesson copies and keeps each actual series occurrence', () => {
  const { schoolCalendarItem, mergeScheduleItems, weekendItemCount, buildCalendarDay } =
    createLoader()('lib/schedule-calendar.ts');
  const monday = '2026-12-07';
  const lesson = {
    eventId: 1,
    category: 'lesson',
    name: 'Math',
    date: monday,
    start: '10:00',
    end: '11:00',
  };
  const stale = { ...lesson, eventId: 2, category: 'privateEvent', name: 'Removed' };
  const rows = mergeScheduleItems([lesson, stale], true, [], null, null);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Math');
  const event = {
    eventId: 2,
    category: 'privateEvent',
    editable: true,
    name: 'Study',
    startDate: '2026-12-12T10:00',
    endDate: '2026-12-12T10:30',
  };
  const sat = schoolCalendarItem(event, 'event');
  const sun = schoolCalendarItem(
    { ...event, startDate: '2026-12-13T10:00', endDate: '2026-12-13T10:30' },
    'event'
  );
  const notice = schoolCalendarItem(
    {
      ...event,
      eventId: 3,
      editable: false,
      category: 'schoolCalendarEvent',
      startDate: '2026-01-01',
      endDate: '2027-01-01',
      allDay: true,
    },
    'event'
  );
  assert.equal(weekendItemCount([notice], monday), 0);
  const items = mergeScheduleItems([lesson, stale], true, [sat, sun, notice], [], []);
  assert.equal(weekendItemCount(items, monday), 2);
  assert.equal(buildCalendarDay(items, monday).slots[0].items.length, 1);
  assert.equal(buildCalendarDay(items, sat.startDay).slots[0].items[0].editable, true);
  assert.equal(weekendItemCount(items, '2026-12-14'), 0);
  assert.equal(weekendItemCount([{ ...sat, endDay: sun.endDay }], monday), 1);
});

test('editability follows SchoolSoft even with a nonstandard category or series', async () => {
  const { schoolCalendarItem } = createLoader()('lib/schedule-calendar.ts');
  const row = {
    eventId: 123,
    name: 'Study',
    editable: true,
    startDate: '2026-12-12T10:00',
    endDate: '2026-12-12T10:30',
    eventSeries: { id: 42 },
  };
  const item = schoolCalendarItem(row, 'event');
  assert.equal(item.editable, true);
  assert.equal(item.preserveSeries, true);
  assert.equal(
    schoolCalendarItem({ ...row, category: 'privateEvent', editable: false }, 'event').editable,
    false
  );
  assert.equal(
    schoolCalendarItem({ ...row, eventSeries: null, editable: '1' }, 'event').editable,
    true
  );
  let saved;
  const send = calendarApi('events', {
    get: async (path) => {
      assert.equal(path, '/rest-api/student/calendar/event/year/2026/week/50');
      return { data: [row] };
    },
    put: async (path, payload) => {
      saved = payload;
      return { data: '' };
    },
  });
  const result = await send('PUT', {
    ...row,
    name: 'Edited',
    eventSeries: undefined,
    preserveSeriesDay: item.startDay,
  });
  assert.equal(result.status, 200);
  assert.equal(saved.eventSeries.id, 42);
  assert.equal(saved.name, 'Edited');
});

test('deletion removes private details only after the SchoolSoft delete succeeds', async () => {
  const { db } = createStore();
  let accepted = false;
  const calls = [];
  const send = calendarApi(
    'events',
    {
      delete: async (path) => {
        calls.push(path);
        return { data: accepted ? '' : false };
      },
    },
    db
  );
  const details = { location: '', notes: 'keep this', links: [], tasks: [] };
  const read = async () => (await (await send('GET', undefined, '?eventId=123')).json()).details;
  assert.equal((await send('PUT', { eventId: 123, details })).status, 200);
  assert.equal((await send('DELETE', { eventId: '../1' })).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await send('DELETE', { eventId: 123 })).status, 502);
  assert.deepEqual(await read(), details);
  accepted = true;
  const response = await send('DELETE', { eventId: 123 });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).detailsCleared, true);
  assert.equal(await read(), null);
  assert.equal(calls[1], '/rest-api/student/calendar/event/123');
});

test('flashcard reviews are scheduled once and stale ratings conflict', async () => {
  const store = createStore(initialCards());
  const api = store.load('app/api/lib/flashcardsDb.ts');
  const rate = () =>
    api.updateCard('card', 'deck', 'first.last', {}, { rating: 'Good', expectedLastReview: null });
  const first = await rate();
  assert.equal(first.nextReview - first.lastReview, 86400000);
  assert.equal(first.repetitions, 1);
  await assert.rejects(rate(), { status: 409 });
  assert.equal(store.data.get(cardPath).repetitions, 1);
  await api.updateCard('card', 'deck', 'first.last', { starred: true });
  const decks = await api.getDeckOverview('first.last');
  assert.equal(decks.find((d) => d.id === 'deck').progress.starred, 1);
  assert.equal(decks.find((d) => d.id === 'deck').progress.due, 0);
  assert.equal((await api.getDeckOverview('outsider')).length, 0);
});

test('flashcard scheduling handles lapses and long intervals', () => {
  const { schedule } = createLoader()('lib/flashcards.ts');
  const card = { interval: 10, easeFactor: 1.3, repetitions: 4 };
  const lapse = schedule(card, 'Again', 100);
  assert.equal(lapse.repetitions, 0);
  assert.equal(lapse.nextReview, 600100);
  assert.equal(lapse.easeFactor, 1.3);
  assert.ok(schedule(card, 'Easy', 0).interval > schedule(card, 'Good', 0).interval);
  assert.equal(schedule({ ...card, interval: 3650 }, 'Easy', 0).interval, 3650);
});

test('flashcard imports keep Unicode content and strip private fields', () => {
  const { parseImport } = createLoader()('lib/flashcards.ts');
  const [row] = parseImport('Vilken färg?\tBlå\tHimmel');
  assert.equal(row.back, 'Blå');
  assert.equal(row.hint, 'Himmel');
  const [clean] = parseImport(
    JSON.stringify({ cards: [{ ...row, userId: 'private', nextReview: 100 }] })
  );
  assert.equal(clean.userId, undefined);
  assert.equal(clean.nextReview, undefined);
  assert.throws(() => parseImport('missing answer'));
  assert.throws(() => parseImport('[null]'));
});

test('Spaces enforce private ownership, project roles, version checks and deletion tombstones', async () => {
  const id = 'group-' + crypto.randomUUID();
  const { db, data } = createStore({
    ['spaces_groups_v1/' + id]: {
      members: { amy: 'owner', bob: 'editor', eve: 'viewer' },
      history: [],
    },
  });
  let user = 'amy';
  const load = createLoader({
    '../lib/firebaseAdmin': { getDb: () => db },
    '../lib/authenticatedUser': { getAuthenticatedUserId: () => user },
    './schoolsoft': { getRequestSession: () => null },
    './accountCookies': { activeAccount: () => 'current', scopeSessionCookies: (r) => r },
  });
  const api = load('app/api/spaces/route.ts');
  const board = { cards: [], topics: [], activity: [], edges: [], settings: {} };
  const call = (method, key, version = 0, account = 'current') =>
    api[method](
      new NextRequest('https://localhost/api/spaces?id=' + key, {
        method,
        headers: { 'x-ssp-account': account, 'content-type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify({ board, version }),
      })
    );
  const createLesson = (version) =>
    api.POST(
      new NextRequest('https://localhost/api/spaces?id=43', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          lesson: '2026-12-18:3',
          version,
          title: 'Math',
          content: 'example',
        }),
      })
    );
  assert.equal((await createLesson(0)).status, 200);
  assert.equal((await createLesson(0)).status, 409);
  assert.equal((await createLesson(1)).status, 200);
  const notes = [...data.keys()].filter((k) => k.startsWith('notes_v2/'));
  assert.equal(notes.length, 1);
  assert.equal(
    'notes_v2/' + JSON.parse(data.get('spaces_boards_v1/amy_43').json).cards[0].ref,
    notes[0]
  );
  assert.equal((await call('PUT', '42')).status, 200);
  assert.equal((await call('PUT', '42')).status, 409);
  assert.equal((await call('GET', '42', 1, 'other')).status, 409);
  user = 'bob';
  assert.equal((await (await call('GET', '42')).json()).board, null);
  assert.equal((await call('PUT', id)).status, 200);
  assert.equal((await call('DELETE', id, 1)).status, 403);
  user = 'eve';
  assert.equal((await call('GET', id)).status, 200);
  assert.equal((await call('PUT', id, 1)).status, 403);
  delete data.get('spaces_groups_v1/' + id).members.eve;
  assert.equal((await call('GET', id)).status, 403);
  user = 'amy';
  assert.equal((await call('DELETE', '42', 1)).status, 200);
  assert.equal((await call('PUT', '42', 1)).status, 409);
  user = null;
  assert.equal((await call('GET', '42')).status, 401);
});

test('Spaces permissions apply to pending invites, comments, board patches, renames and removal', async () => {
  const id = 'group-' + crypto.randomUUID();
  const key = 'spaces_groups_v1/' + id;
  const { db, data } = createStore({
    [key]: {
      name: 'Team',
      members: { 1: 'owner', 2: 'editor' },
      invites: { 3: 'editor' },
      audience: ['1', '2', '3'],
      history: [],
      comments: [],
    },
    [key + '/presence/2']: { x: 0.2, y: 0.3, at: 1 },
    'profiles_v1/2': { displayName: 'Two', bio: 'private' },
  });
  db.batch = () => ({
    delete: (ref) => data.delete(ref.path),
    update: (ref, value) => Object.assign(data.get(ref.path), value),
    commit: async () => {},
  });
  db.getAll = (...args) => Promise.all(args.slice(0, -1).map((ref) => ref.get()));
  let user = '1';
  const load = createLoader({
    '../lib/firebaseAdmin': { getDb: () => db },
    '../../lib/firebaseAdmin': { getDb: () => db },
    '../lib/authenticatedUser': { getAuthenticatedUserId: () => user },
    './schoolsoft': { getRequestSession: () => null },
    './accountCookies': { activeAccount: () => 'current', scopeSessionCookies: (r) => r },
  });
  const api = load('app/api/spaces/route.ts');
  const groups = load('app/api/spaces/groups/route.ts');
  const call = (handler, method, body, extra = '') =>
    handler(
      new NextRequest('https://localhost/api/spaces?id=' + id + extra, {
        method,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    );
  const act = (action, params = {}) =>
    call(groups.POST, 'POST', { action, id, ...params }).then((r) => r.status);
  const card = { id: 'a', kind: 'sticky', title: 'Test' };
  const board = { cards: [card], topics: [], activity: [], edges: [], settings: {} };
  const patch = (version, item) =>
    call(api.PATCH, 'PATCH', { version, changes: { cards: [item] } });
  assert.equal((await call(api.PUT, 'PUT', { version: 0, board })).status, 200);
  assert.equal(await act('presence', { x: 0, y: 0 }), 400);
  assert.equal(await act('rename', { text: 'Science' }), 200);
  assert.equal(data.get(key).name, 'Science');
  assert.equal(await act('inviteRole', { target: '3', role: 'commenter' }), 200);
  assert.equal(await act('role', { target: '2', role: 'owner' }), 400);
  user = '2';
  assert.equal(await act('rename', { text: 'Unauthorized' }), 403);
  assert.equal(await act('role', { target: '3', role: 'editor' }), 403);
  const details = await (await call(groups.GET, 'GET')).json();
  assert.equal(details.names['2'], 'Two');
  assert.equal(data.has(key + '/presence/2'), false);
  assert.deepEqual(details.invites, {});
  assert.equal((await patch(1, { ...card, ref: 'private' })).status, 400);
  assert.equal((await patch(1, { ...card, text: 'Updated' })).status, 200);
  assert.equal((await patch(1, card)).status, 409);
  assert.equal((await (await call(api.GET, 'GET', undefined, '&since=2')).json()).unchanged, true);
  user = '3';
  assert.equal((await call(api.GET, 'GET')).status, 403);
  assert.equal(await act('accept'), 200);
  assert.equal(await act('comment', { text: 'Hello' }), 200);
  assert.equal(
    await act('deleteComment', { target: '3', text: String(data.get(key).comments[0].at) }),
    200
  );
  assert.equal(data.get(key).comments.length, 0);
  assert.equal((await patch(2, card)).status, 403);
  user = '1';
  assert.equal(await act('role', { target: '3', role: 'viewer' }), 200);
  user = '3';
  assert.equal(await act('comment', { text: 'blocked' }), 403);
  user = '1';
  assert.equal(await act('remove', { target: '3' }), 200);
  assert.equal(await act('transfer', { target: '2' }), 200);
  assert.equal(data.get(key).members['2'], 'owner');
  assert.equal(data.get(key).members['1'], 'editor');
  user = '3';
  assert.equal((await call(api.GET, 'GET', undefined, '&since=2')).status, 403);
});

test('Spaces storage isolates R2 uploads, protects references, migrates and erases personal content', async () => {
  const id = crypto.randomUUID();
  const owner = require('node:crypto').createHash('sha256').update('11').digest('hex');
  const path = 'space_files_v1/' + owner;
  const chunk = path + '/chunks/' + id + '-0';
  const { data, db } = createStore({
    [path]: { files: [{ id, name: 'Old.txt', type: 'text/plain', size: 3 }] },
    [chunk]: { bytes: Buffer.from('abc') },
    'spaces_boards_v1/111_2': { json: '{}', version: 2 },
    'spaces_boards_v1/group-sample': { json: '{}', version: 1 },
    'notes_v2/separate': { userId: '11' },
  });
  db.getAll = async (...refs) => Promise.all(refs.map((ref) => ref.get()));
  const objects = new Map();
  let user = '11',
    corrupt = false;
  const load = createLoader(
    {
      '../lib/firebaseAdmin': { getDb: () => db },
      '../../lib/firebaseAdmin': { getDb: () => db },
      '../lib/authenticatedUser': { getAuthenticatedUserId: () => user },
      './schoolsoft': { getRequestSession: () => null },
      './accountCookies': { activeAccount: () => 'current', scopeSessionCookies: (r) => r },
      fetch: async (url, init) => {
        assert.ok(url.includes('/r2/buckets/demo/objects/spaces-' + owner + '-'));
        assert.equal(init.headers.Authorization, 'Bearer test');
        assert.equal(url.includes('Old.txt'), false);
        if (init.method === 'GET') return new Response(corrupt ? 'bad' : objects.get(url));
        if (init.method === 'PUT') objects.set(url, init.body);
        if (init.method === 'DELETE') objects.delete(url);
        return Response.json({ success: true });
      },
    },
    { SPACES_R2_API_TOKEN: 'test', SPACES_R2_ACCOUNT_ID: 'a'.repeat(32), SPACES_R2_BUCKET: 'demo' }
  );
  const files = load('app/api/spaces/files/route.ts'),
    privacy = load('app/api/spaces/privacy/route.ts'),
    boards = load('app/api/spaces/route.ts');
  const call = (api, method, query = '', body, headers = {}) =>
    api[method](
      new NextRequest('https://localhost/api/spaces' + query, {
        method,
        headers: {
          'x-ssp-account': 'current',
          'x-space-file': '1',
          'x-file-name': 'Example.txt',
          ...headers,
        },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      })
    );
  const migrate = () => call(privacy, 'POST', '', { action: 'migrate' });
  corrupt = true;
  assert.equal((await migrate()).status, 503);
  assert.ok(data.has(chunk));
  corrupt = false;
  assert.equal((await migrate()).status, 200);
  assert.equal(data.has(chunk), false);
  assert.equal(await (await call(files, 'GET', '?id=' + id)).text(), 'abc');
  const partial = await call(files, 'GET', '?id=' + id, undefined, { range: 'bytes=1-2' });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), 'bytes 1-2/3');
  assert.equal(await partial.text(), 'bc');
  assert.equal(
    (await call(files, 'GET', '?id=' + id, undefined, { range: 'bytes=3-' })).status,
    416
  );
  const uploaded = await call(files, 'POST', '', 'new');
  assert.equal(uploaded.status, 201);
  const file = await uploaded.json();
  assert.equal(file.storage, 'r2');
  assert.equal(objects.size, 2);
  user = '111';
  assert.equal((await call(files, 'GET', '?id=' + file.id)).status, 404);
  user = '11';
  const board = {
    cards: [{ id: 'one', kind: 'file', ref: id, title: 'Old', archived: true }],
    topics: [{ id: 'topic', name: 'Biology', settings: { wallpaper: 'file:' + file.id } }],
    settings: {
      wallpaper:
        'data:image/jpeg;base64,' +
        Buffer.from([255, 216, 255, 192, 0, 11, 8, 0, 1, 0, 1, 1, 1, 17, 0, 255, 217]).toString(
          'base64'
        ),
    },
    activity: [
      { id: 'old', at: 10, label: 'old' },
      { id: 'new', at: Date.now(), label: 'new' },
    ],
    edges: [],
  };
  const put = () => call(boards, 'PUT', '?id=2', { board, version: 0 });
  assert.equal((await put()).status, 200);
  assert.equal((await migrate()).status, 200);
  assert.ok(
    JSON.parse(data.get('spaces_boards_v1/11_2').json).settings.wallpaper.startsWith('file:')
  );
  const usage = await (await call(privacy, 'GET')).json();
  assert.equal(usage.embedded, 0);
  assert.equal(usage.count, 1);
  assert.ok(usage.files.every((f) => f.subjects[0] === '2'));
  assert.equal((await call(files, 'DELETE', '?unused=1&id=' + id)).status, 409);
  assert.equal((await call(privacy, 'PATCH', '', { days: 3 })).status, 400);
  assert.equal((await call(privacy, 'PATCH', '', { days: 7 })).status, 200);
  assert.equal(JSON.parse(data.get('spaces_boards_v1/11_2').json).activity.length, 1);
  assert.equal((await call(privacy, 'PATCH', '', { days: 0 })).status, 200);
  assert.equal(JSON.parse(data.get('spaces_boards_v1/11_2').json).activity.length, 0);
  assert.equal((await call(privacy, 'DELETE', '', { confirm: 'DELETE' })).status, 400);
  assert.equal(objects.size, 3);
  const related = {
    ...board,
    settings: {},
    topics: [],
    cards: [
      {
        id: 'attachment',
        title: 'Example.txt',
        kind: 'file',
        ref: file.id,
        data: { name: 'Example.txt' },
      },
    ],
  };
  for (const key of [3, 4])
    assert.equal(
      (await call(boards, 'PUT', '?id=' + key, { board: related, version: 0 })).status,
      200
    );
  assert.equal(
    (await call(files, 'PATCH', '?id=' + file.id, undefined, { 'x-file-name': 'Updated.txt' }))
      .status,
    200
  );
  for (const key of [3, 4])
    assert.equal(
      JSON.parse(data.get('spaces_boards_v1/11_' + key).json).cards[0].title,
      'Updated.txt'
    );
  assert.equal((await call(files, 'DELETE', '?id=' + file.id)).status, 200);
  for (const key of [3, 4])
    assert.equal(JSON.parse(data.get('spaces_boards_v1/11_' + key).json).cards[0].ref, '');
  assert.equal((await call(boards, 'PUT', '?id=3', { board: related, version: 3 })).status, 422);
  const erased = await call(
    privacy,
    'DELETE',
    '',
    { confirm: 'DELETE' },
    { 'x-space-delete': 'personal' }
  );
  assert.equal(erased.status, 200);
  assert.equal((await erased.json()).done, true);
  assert.equal(objects.size, 0);
  assert.equal(data.has('spaces_boards_v1/11_2'), false);
  assert.ok(
    data.has('spaces_boards_v1/111_2') &&
      data.has('spaces_boards_v1/group-sample') &&
      data.has('notes_v2/separate')
  );
  assert.deepEqual(Object.keys(data.get(path)), ['reset']);
  assert.equal((await put()).status, 409);
});

test('Spaces journals immediately and ignores writes that complete after discard', async () => {
  const storage = new Map();
  let resolve;
  const response = new Promise((r) => {
    resolve = r;
  });
  const load = createLoader({
    '@/lib/auth-context': {},
    '@/lib/api-client': { apiFetch: () => response, ApiError: Error },
    '@/lib/browser-accounts': { localAccountKey: (k) => k },
    localStorage: { setItem: (k, v) => storage.set(k, v) },
  });
  const { SpaceStore } = load('lib/spaces/sync.ts');
  const store = new SpaceStore('7', 'draft');
  const board = { cards: [], edges: [], topics: [], activity: [], settings: {} };
  store.receive({ version: 1, role: 'owner', board });
  store.change((b) => ({ ...b, settings: { snap: true } }));
  const saved = JSON.parse(storage.get('spaces:draft'));
  assert.equal(saved.dirty, true);
  assert.equal(saved.board.settings.snap, true);
  const writing = store.save();
  store.discard();
  storage.clear();
  resolve({ version: 2 });
  await writing;
  assert.equal(store.state.board, null);
  assert.equal(storage.size, 0);
});

test('Spaces waits for a new revision when capturing during an existing save', async () => {
  let finish;
  const calls = [];
  const load = createLoader({
    '@/lib/auth-context': {},
    '@/lib/api-client': {
      apiFetch: (_, init) => {
        calls.push(JSON.parse(init.body));
        if (calls.length === 1)
          return new Promise((r) => {
            finish = r;
          });
        return Promise.resolve({ version: 3 });
      },
      ApiError: Error,
    },
    '@/lib/browser-accounts': { localAccountKey: (k) => k },
    localStorage: { setItem() {} },
  });
  const { SpaceStore } = load('lib/spaces/sync.ts');
  const store = new SpaceStore('7', 'draft');
  const board = { cards: [], edges: [], topics: [], activity: [], settings: {} };
  store.receive({ version: 1, role: 'owner', board });
  store.change((b) => ({ ...b, settings: { snap: true } }));
  void store.save();
  store.change((b) => ({ ...b, settings: { snap: true, locked: true } }));
  const result = store.commit();
  finish({ version: 2 });
  assert.equal(await result, true);
  assert.deepEqual(
    calls.map((c) => c.version),
    [1, 2]
  );
  assert.equal(calls[1].board.settings.locked, true);
  assert.equal(store.dirty, false);
});

test('Spaces keeps independent edits on personal conflicts and refuses stale resolution', async () => {
  const load = createLoader({
    '@/lib/auth-context': {},
    '@/lib/api-client': { apiFetch: async () => ({ version: 4 }), ApiError: Error },
    '@/lib/browser-accounts': { localAccountKey: (k) => k },
    localStorage: { setItem() {} },
  });
  const { SpaceStore } = load('lib/spaces/sync.ts');
  const store = new SpaceStore('7', 'draft');
  const board = { cards: [], edges: [], topics: [], activity: [], settings: { accent: 'red' } };
  store.receive({ version: 1, role: 'owner', board });
  store.change((b) => ({ ...b, settings: { accent: 'green' } }));
  for (const version of [2, 3])
    store.receive({
      version,
      role: 'owner',
      board: { ...board, settings: { accent: 'blue', radius: version } },
    });
  store.resolve(true, 2);
  assert.equal(store.state.remote.version, 3);
  store.resolve(true, 3);
  await store.commit();
  assert.equal(store.state.board.settings.radius, 3);
  assert.equal(store.state.board.settings.accent, 'green');
  assert.equal(store.dirty, false);
});

test('live board snapshots wait for fresh membership and respect demotion', async () => {
  let done;
  const response = new Promise((resolve) => {
    done = resolve;
  });
  const load = createLoader({
    '@/lib/auth-context': {},
    '@/lib/api-client': { apiFetch: () => response, ApiError: Error },
    '@/lib/browser-accounts': { localAccountKey: (k) => k },
    sessionStorage: { getItem: () => null, removeItem() {} },
  });
  const { SpaceStore } = load('lib/spaces/sync.ts');
  const store = new SpaceStore('group-demo', 'demo');
  const board = { cards: [], edges: [], topics: [], activity: [], settings: {} };
  store.listeners.add(() => {});
  store.receive({ version: 1, role: 'editor', board });
  store.incoming({ ...board, settings: { locked: true } }, 2);
  assert.equal(store.state.version, 1);
  done({ version: 2, unchanged: true, role: 'viewer' });
  await response;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(store.state.version, 2);
  assert.equal(store.state.role, 'viewer');
  assert.equal(
    store.change(() => board),
    false
  );
});
