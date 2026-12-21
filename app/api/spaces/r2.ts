import { InputError } from '../lib/validation';

function config() {
  const account = process.env.SPACES_R2_ACCOUNT_ID?.trim();
  const bucket = process.env.SPACES_R2_BUCKET?.trim();
  const token = process.env.SPACES_R2_API_TOKEN?.trim();
  if (
    !account ||
    !bucket ||
    !token ||
    !/^([a-f0-9]{32})$/i.test(account) ||
    !/^[-a-z0-9]{3,63}$/.test(bucket)
  )
    return null;
  return {
    base:
      'https://api.cloudflare.com/client/v4/accounts/' +
      account +
      '/r2/buckets/' +
      bucket +
      '/objects/',
    token,
  };
}
export const configured = () => !!config();

// The object name is generated here and never supplied as a URL by a client.
export async function object(
  method: 'GET' | 'PUT' | 'DELETE',
  owner: string,
  id: string,
  bytes?: Buffer
) {
  const settings = config();
  if (!settings) throw new InputError('Private R2 storage is not configured.', 503);
  if (!/^[a-f0-9]{64}$/.test(owner) || !/^[a-f0-9-]{36}$/.test(id))
    throw new InputError('Invalid object identifier');
  try {
    const response = await fetch(settings.base + 'spaces-' + owner + '-' + id, {
      method,
      headers: {
        Authorization: 'Bearer ' + settings.token,
        'Content-Type': 'application/octet-stream',
      },
      body: bytes ? new Uint8Array(bytes) : undefined,
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    });
    if (method === 'DELETE' && response.status === 404) {
      const result = (await response.json()) as { errors?: { message: string }[] };
      if (
        result.errors?.some(
          (e) =>
            typeof e.message === 'string' &&
            /^(?:the )?(?:specified )?(?:object|key) (?:does not exist|not found)[.]?$/i.test(
              e.message
            )
        )
      )
        return Buffer.alloc(0);
    }
    if (!response.ok) throw Error();
    if (method === 'GET') return Buffer.from(await response.arrayBuffer());
    if (response.status !== 204 && (await response.json()).success !== true) throw Error();
    return Buffer.alloc(0);
  } catch {
    throw new InputError(
      'Cloudflare R2 could not complete the request. Retry or check the bucket configuration.',
      503
    );
  }
}
