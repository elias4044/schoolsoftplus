import { NextRequest, NextResponse } from 'next/server';

import {
  applyAuthV2Cookies,
  AuthV2Error,
  refreshAuthV2Session,
  syncPasskeyRefreshToken,
} from '@/app/api/auth/v2/lib';
import { getSessionCookie } from '@/app/api/lib/accountCookies';
import { withValidation } from '@/app/api/lib/routeValidation';

/**
 * POST /api/auth/v2/token-refresh
 *
 * Uses the stored SchoolSoft refresh token to:
 *  1. Obtain a new SchoolSoft access token.
 *  2. Re-derive a fresh JSESSIONID session via the eva-apps endpoint.
 *  3. Overwrite all session cookies so the user continues seamlessly.
 *
 * Called automatically by the client when the session approaches expiry
 * (the `ssp_ss_token_expires` cookie holds the Unix timestamp).
 */
export const POST = withValidation(async function POST(req: NextRequest) {
  const refreshToken = getSessionCookie(req, 'ssp_ss_refresh_token');
  const school = getSessionCookie(req, 'ssp_school') ?? 'engelska';
  const orgid = getSessionCookie(req, 'ssp_ss_orgid') ?? '18';
  const username = getSessionCookie(req, 'ssp_username') ?? '';

  if (!refreshToken) {
    return NextResponse.json(
      { success: false, error: 'No refresh token available. Please log in again.' },
      { status: 401 }
    );
  }

  try {
    const session = await refreshAuthV2Session({
      school,
      refreshToken,
      orgid,
      usernameHint: username,
      requireBrowserSession: false,
    });

    const res = NextResponse.json({ success: true, expiresAt: session.ssTokenExpiresAt });
    applyAuthV2Cookies(res, session);
    const { ensureAccountMigration } = await import('@/app/api/lib/accountMigration');
    await ensureAccountMigration({
      userId: session.userId,
      username: session.username,
      school: session.school,
    });
    await syncPasskeyRefreshToken(session.userId, session.school, session.refreshToken);
    return res;
  } catch (error) {
    if (error instanceof AuthV2Error) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }

    console.error('[auth/v2/token-refresh] error:', (error as Error).message);
    return NextResponse.json(
      { success: false, error: 'Could not refresh the SchoolSoft session.' },
      { status: 500 }
    );
  }
});
