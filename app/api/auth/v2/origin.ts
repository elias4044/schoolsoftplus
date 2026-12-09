import type { NextRequest } from 'next/server';

const primaryOrigin = 'https://ssp.elias4044.com';
const alternateOrigin = 'https://ssp.e4044.com';
const callbackPath = '/api/auth/v2/callback';

function configuredOrigin() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_APP_URL ?? '');
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.origin;
  } catch {
    // Invalid or absent configuration falls back to the public origins.
  }
}

export function authV2Origin(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const configured = configuredOrigin();
  const origins = new Map(
    [...(configured ? [configured] : []), primaryOrigin, alternateOrigin].map((origin) => [
      new URL(origin).host,
      origin,
    ])
  );

  // Next can expose an internal URL behind a reverse proxy. Accept public
  // host headers only when they identify a known deployment.
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0];
  const host = request.headers.get('host');
  for (const candidate of [forwardedHost, host, requestUrl.host]) {
    const origin = origins.get(candidate?.trim().toLowerCase() ?? '');
    if (origin) return origin;
  }

  if (
    process.env.NODE_ENV !== 'production' &&
    /^(localhost|127\.0\.0\.1|\[::1\])$/.test(requestUrl.hostname)
  ) {
    return requestUrl.origin;
  }

  return configured ?? primaryOrigin;
}

export function authV2CallbackUrl(origin: string) {
  return new URL(callbackPath, origin).href;
}
