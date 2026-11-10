import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../src/app';
import { buildTestApp, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('app shell', () => {
  it('serves health', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('returns 401 JSON for protected routes without a session', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/api/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json().code).toBe('unauthenticated');
  });

  describe('error handler', () => {
    function run(err: unknown) {
      const out: { status?: number; body?: any } = {};
      const reply: any = {
        status(n: number) {
          out.status = n;
          return reply;
        },
        send(b: unknown) {
          out.body = b;
          return reply;
        },
      };
      errorHandler(err as Error, {} as any, reply);
      return out;
    }

    it('maps Fastify client errors to their 4xx status', () => {
      const err = Object.assign(new Error('Unsupported Media Type'), { statusCode: 415 });
      const out = run(err);
      expect(out.status).toBe(415);
      expect(out.body).toEqual({ code: 'bad_request', message: 'Unsupported Media Type' });
    });

    it('returns 500 internal for unknown errors without leaking the message', () => {
      const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
      const out = run(new Error('secret db detail'));
      spy.mockRestore();
      expect(out.status).toBe(500);
      expect(out.body.code).toBe('internal');
      expect(JSON.stringify(out.body)).not.toContain('secret');
    });
  });
});
