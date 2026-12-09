import { NextResponse, type NextRequest } from 'next/server';

import {
  accountCookieName,
  ACTIVE_ACCOUNT_COOKIE,
  LEGACY_ACCOUNT,
  MAX_SAVED_ACCOUNTS,
  NO_ACCOUNT,
  type SavedAccount,
} from '@/lib/account-contract';

import { InputError } from './validation';

const sessionCookies = [
  'ssp_jsessionid',
  'ssp_hash',
  'ssp_usertype',
  'ssp_userid',
  'ssp_school',
  'ssp_username',
  'ssp_auth_type',
  'ssp_ss_token',
  'ssp_ss_refresh_token',
  'ssp_ss_token_expires',
  'ssp_ss_orgid',
] as const;
type SessionCookie = (typeof sessionCookies)[number];

const markerPrefix = 'ssp_account_info_';
function cookieOptions() {
  return {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: 30 * 86400,
  };
}

export function activeAccount(req: NextRequest) {
  return req.cookies.get(ACTIVE_ACCOUNT_COOKIE)?.value ?? LEGACY_ACCOUNT;
}

export function getSessionCookie(req: NextRequest, name: SessionCookie) {
  const account = activeAccount(req);
  if (account === NO_ACCOUNT || !/^(?:legacy|[a-f0-9]{32})$/.test(account)) return undefined;
  // A removed account must stay removed even if a refresh response arrives late.
  if (req.cookies.has(ACTIVE_ACCOUNT_COOKIE) && !req.cookies.has(markerPrefix + account))
    return undefined;
  const value = req.cookies.get(accountCookieName(account, name))?.value;
  if (value) return value;
  // Browser-session cookies can expire before an AuthV2 refresh token does.
  if (name === 'ssp_school' || name === 'ssp_username' || name === 'ssp_userid') {
    const info = readAccountInfo(account, req.cookies.get(markerPrefix + account)?.value);
    if (name === 'ssp_school') return info?.school;
    if (name === 'ssp_username') return info?.username;
    return info?.userId;
  }
  return value;
}

function readAccountInfo(id: string, value?: string): SavedAccount | undefined {
  if (!value) return undefined;
  try {
    const info: unknown = JSON.parse(value);
    if (!info || typeof info !== 'object') return undefined;
    const { school, username, userId, name } = info as Partial<SavedAccount>;
    if (typeof school !== 'string' || typeof username !== 'string' || typeof userId !== 'string')
      return undefined;
    return { id, school, username, userId, name: typeof name === 'string' ? name : undefined };
  } catch {
    return undefined;
  }
}

export function listSavedAccounts(req: NextRequest): SavedAccount[] {
  const accounts: SavedAccount[] = [];
  for (const { name, value } of req.cookies.getAll()) {
    if (!name.startsWith(markerPrefix)) continue;
    const id = name.slice(markerPrefix.length);
    if (!/^(?:legacy|[a-f0-9]{32})$/.test(id)) continue;
    const account = readAccountInfo(id, value);
    if (account) accounts.push(account);
  }
  if (!req.cookies.has(ACTIVE_ACCOUNT_COOKIE)) {
    const school = getSessionCookie(req, 'ssp_school');
    const username = getSessionCookie(req, 'ssp_username');
    if (school && username && !accounts.some(({ id }) => id === LEGACY_ACCOUNT)) {
      accounts.push({
        id: LEGACY_ACCOUNT,
        school,
        username,
        userId: getSessionCookie(req, 'ssp_userid') ?? '',
      });
    }
  }
  return accounts;
}

function credentialOptions(name: SessionCookie) {
  const readable = name === 'ssp_auth_type' || name === 'ssp_ss_token_expires';
  return { path: readable ? '/' : '/api', httpOnly: !readable };
}

export function scopeSessionCookies(res: NextResponse, account: string) {
  if (!/^[a-f0-9]{32}$/.test(account)) return res;
  const cookies = res.cookies.getAll();
  if (!cookies.some(({ name }) => sessionCookies.includes(name as SessionCookie))) return res;

  const headers = new Headers(res.headers);
  headers.delete('set-cookie');
  const scoped = new NextResponse(res.body, { status: res.status, headers });
  for (const cookie of cookies) {
    const name = cookie.name as SessionCookie;
    scoped.cookies.set(
      sessionCookies.includes(name)
        ? { ...cookie, ...credentialOptions(name), name: accountCookieName(account, name) }
        : cookie
    );
  }
  return scoped;
}

export function selectAccount(res: NextResponse, id: string) {
  res.cookies.set(ACTIVE_ACCOUNT_COOKIE, id, {
    ...cookieOptions(),
    httpOnly: false,
    maxAge: 365 * 86400,
  });
  return res;
}

export function removeSavedAccount(res: NextResponse, id: string) {
  if (id !== LEGACY_ACCOUNT && !/^[a-f0-9]{32}$/.test(id)) return;
  res.cookies.set(markerPrefix + id, '', { ...cookieOptions(), path: '/api', maxAge: 0 });
  for (const name of sessionCookies) {
    const scope = id === LEGACY_ACCOUNT ? { path: '/' } : credentialOptions(name);
    res.cookies.set(accountCookieName(id, name), '', { ...cookieOptions(), ...scope, maxAge: 0 });
  }
}

export function saveSignedInAccount(
  req: NextRequest,
  res: NextResponse,
  account: Omit<SavedAccount, 'id'>
) {
  const saved = listSavedAccounts(req);
  const existing = saved.find(
    (entry) =>
      entry.school === account.school &&
      (entry.userId && account.userId
        ? entry.userId === account.userId
        : entry.username.toLowerCase() === account.username.toLowerCase())
  );
  if (!existing && saved.length >= MAX_SAVED_ACCOUNTS)
    throw new InputError('Remove a saved account before adding another.', 409);

  // A fresh ID keeps delayed responses from a previous sign-in away from these credentials.
  const id = crypto.randomUUID().replaceAll('-', '');
  res = scopeSessionCookies(res, id);
  if (existing) removeSavedAccount(res, existing.id);
  const legacy = saved.find((entry) => entry.id === LEGACY_ACCOUNT);
  if (
    legacy &&
    existing?.id !== LEGACY_ACCOUNT &&
    !req.cookies.has(markerPrefix + LEGACY_ACCOUNT)
  ) {
    res.cookies.set(markerPrefix + LEGACY_ACCOUNT, JSON.stringify(legacy), {
      ...cookieOptions(),
      path: '/api',
    });
  }
  res.cookies.set(markerPrefix + id, JSON.stringify(account), { ...cookieOptions(), path: '/api' });
  return selectAccount(res, id);
}
