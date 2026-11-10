import Fastify, { type FastifyInstance } from 'fastify';
import cookie from '@fastify/cookie';
import { ZodError } from 'zod';
import { AppError } from './errors';
import { requireAuth } from './lib/auth';
import type { Deps } from './deps';

export async function buildApp(deps: Deps): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await app.register(cookie);

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ code: err.code, message: err.message });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({ code: 'invalid_input', message: err.issues.map((i) => i.message).join('; ') });
    }
    console.error(err);
    return reply.status(500).send({ code: 'internal', message: 'Something went wrong' });
  });

  await app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true }));
      api.get('/me', { preHandler: requireAuth }, async (req) => ({ userId: req.userId }));
    },
    { prefix: '/api' },
  );

  void deps;
  return app;
}
