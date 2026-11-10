import { vi } from 'vitest';
import { api, ApiError } from './api';

function stub(res: Response | Error) {
  const fn = vi.fn();
  if (res instanceof Error) fn.mockRejectedValueOnce(res);
  else fn.mockResolvedValueOnce(res);
  vi.stubGlobal('fetch', fn);
  return fn;
}
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('api', () => {
  it('wraps a network failure in ApiError(0, network_error)', async () => {
    stub(new TypeError('Failed to fetch'));
    await expect(api('/x')).rejects.toMatchObject({ status: 0, code: 'network_error' });
    stub(new TypeError('Failed to fetch'));
    await expect(api('/x')).rejects.toBeInstanceOf(ApiError);
  });

  it('handles a non-JSON error body', async () => {
    stub(new Response('<html>Bad Gateway</html>', { status: 502 }));
    await expect(api('/x')).rejects.toMatchObject({ status: 502, code: 'error', message: 'Something went wrong' });
  });

  it('handles a JSON null error body without a TypeError', async () => {
    stub(json(500, null));
    const err = await api('/x').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 500, code: 'error', message: 'Something went wrong' });
  });

  it('returns parsed JSON on success', async () => {
    stub(json(200, { a: 1 }));
    expect(await api('/x')).toEqual({ a: 1 });
  });

  it('POSTs JSON with credentials when a body is given', async () => {
    const fn = stub(json(200, {}));
    await api('/x', { body: { q: 1 } });
    expect(fn).toHaveBeenCalledWith('/api/x', expect.objectContaining({
      method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: '{"q":1}',
    }));
  });

  it('GETs with no content-type when there is no body', async () => {
    const fn = stub(json(200, {}));
    await api('/x');
    const init = fn.mock.calls[0][1];
    expect(init.method).toBe('GET');
    expect(init.headers).toBeUndefined();
  });
});
