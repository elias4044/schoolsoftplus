import { accountCookieName, ACTIVE_ACCOUNT_COOKIE, LEGACY_ACCOUNT } from './account-contract';

function readCookie(name: string) {
  if (typeof document === 'undefined') return undefined;
  return document.cookie
    .split(/;\s*/)
    .find((cookie) => cookie.startsWith(name + '='))
    ?.slice(name.length + 1);
}

export function browserActiveAccount() {
  return readCookie(ACTIVE_ACCOUNT_COOKIE) ?? LEGACY_ACCOUNT;
}

let documentAccount: string | undefined;

export function currentDocumentAccount() {
  if (typeof document === 'undefined') return LEGACY_ACCOUNT;
  return (documentAccount ??= browserActiveAccount());
}

export function browserSessionCookie(name: 'ssp_auth_type' | 'ssp_ss_token_expires') {
  return readCookie(accountCookieName(currentDocumentAccount(), name));
}

export function localAccountKey(key: string) {
  const account = currentDocumentAccount();
  return account === LEGACY_ACCOUNT ? key : `account:${account}:${key}`;
}

export function accountFetch(input: string | URL | Request, init?: RequestInit) {
  if (typeof window === 'undefined') return fetch(input, init);
  const url = new URL(input instanceof Request ? input.url : input, window.location.href);
  if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/'))
    return fetch(input, init);

  const headers = new Headers(
    init?.headers ?? (input instanceof Request ? input.headers : undefined)
  );
  headers.set('x-ssp-account', currentDocumentAccount());
  return fetch(input, { ...init, headers });
}
