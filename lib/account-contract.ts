export const ACTIVE_ACCOUNT_COOKIE = 'ssp_active_account';
export const LEGACY_ACCOUNT = 'legacy';
export const NO_ACCOUNT = 'none';
export const MAX_SAVED_ACCOUNTS = 4;
export const ACCOUNT_CHANGE_EVENT = 'ssp:account-change';

export interface SavedAccount {
  id: string;
  school: string;
  username: string;
  userId: string;
  name?: string;
}

export function accountCookieName(account: string, name: string) {
  return account === LEGACY_ACCOUNT ? name : `ssp_${account}_${name.slice(4)}`;
}
