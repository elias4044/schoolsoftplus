import { NextRequest, NextResponse } from 'next/server';

import { NO_ACCOUNT } from '@/lib/account-contract';
import { activeAccount, removeSavedAccount, selectAccount } from '@/app/api/lib/accountCookies';
import { withValidation } from '@/app/api/lib/routeValidation';

export const POST = withValidation(async function POST(req: NextRequest) {
  const res = NextResponse.json({ success: true });
  const active = activeAccount(req);
  if (active !== NO_ACCOUNT) removeSavedAccount(res, active);
  for (const name of ['ssp_pk_challenge_id', 'ssp_pk_auth_challenge_id', 'ssp_v2_pkce']) {
    res.cookies.set(name, '', { path: '/', maxAge: 0 });
  }
  return selectAccount(res, NO_ACCOUNT);
});
