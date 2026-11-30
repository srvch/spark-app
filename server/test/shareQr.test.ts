import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Share QR code', () => {
  it('returns the Spark link and a PNG QR code for it', async () => {
    const host = await t.login('+919800000021', 'Host');
    const sparkId = await insertSpark(t.deps.db, { hostId: host.userId });
    const res = await t.app.inject({ method: 'GET', url: `/api/sparks/${sparkId}/share-qr`, headers: { cookie: host.cookie } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.link.endsWith(`/s/${sparkId}`)).toBe(true);
    expect(body.qr).toMatch(/^data:image\/png;base64,/);
  });

  it('needs sign-in, and does not give a code for a cancelled Spark', async () => {
    const host = await t.login('+919800000022', 'Host');
    const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, status: 'cancelled' });
    const anon = await t.app.inject({ method: 'GET', url: `/api/sparks/${sparkId}/share-qr` });
    expect(anon.statusCode).toBe(401);
    const cancelled = await t.app.inject({ method: 'GET', url: `/api/sparks/${sparkId}/share-qr`, headers: { cookie: host.cookie } });
    expect(cancelled.statusCode).toBe(404);
  });
});
