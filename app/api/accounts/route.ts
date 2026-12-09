import { NextRequest, NextResponse } from 'next/server';

import {
  activeAccount,
  listSavedAccounts,
  removeSavedAccount,
  selectAccount,
} from '@/app/api/lib/accountCookies';
import { readJsonObject, withValidation } from '@/app/api/lib/routeValidation';

export const GET = withValidation(async function GET(req: NextRequest) {
  return NextResponse.json({ active: activeAccount(req), accounts: listSavedAccounts(req) });
});

export const POST = withValidation(async function POST(req: NextRequest) {
  const { id } = await readJsonObject(req);
  const account = listSavedAccounts(req).find((entry) => entry.id === id);
  if (!account)
    return NextResponse.json({ error: 'This account is no longer saved here.' }, { status: 404 });

  return selectAccount(NextResponse.json({ success: true }), account.id);
});

export const DELETE = withValidation(async function DELETE(req: NextRequest) {
  const { id } = await readJsonObject(req);
  const account = listSavedAccounts(req).find((entry) => entry.id === id);
  if (!account)
    return NextResponse.json({ error: 'This account is no longer saved here.' }, { status: 404 });
  if (account.id === activeAccount(req))
    return NextResponse.json(
      { error: 'Use Sign out to remove the current account.' },
      { status: 409 }
    );

  const res = NextResponse.json({ success: true });
  removeSavedAccount(res, account.id);
  return res;
});
