import { registerMysteryRoutes } from './modules/mystery/routes';
import { registerAvailabilityRoutes, registerSafetyPage } from './modules/availability/routes';
import { registerInviteApi, registerInvitePage } from './modules/invites/routes';
import { registerRecapRoutes } from './modules/features/recap';
import { registerWalkRoute } from './modules/features/walk';
import { registerFeatureRoutes } from './modules/features/routes';
import { registerPaymentPage } from './modules/pro/paymentPage';
import { registerPaymentRoutes } from './modules/pro/payments';
import { registerPlanPage } from './modules/engage/planPage';
import { registerDiagnosticsRoutes } from './modules/diagnostics/routes';
import { setSessionDb } from './lib/auth';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import websocket from '@fastify/websocket';
import { ZodError } from 'zod';
import { config } from './config';
import { AppError } from './errors';
import { registerAuthRoutes } from './modules/auth/routes';
import { registerNotificationRoutes } from './modules/notifications/routes';
import { registerSparkRoutes } from './modules/sparks/routes';
import { registerJoinRoutes } from './modules/joins/routes';
import { registerChatRoutes } from './modules/chat/routes';
import { registerGeoRoutes } from './modules/geo/routes';
import { registerPublicApiRoutes, registerSharePage } from './modules/public/routes';
import { registerFollowRoutes } from './modules/follows/routes';
import { registerHostingRoutes } from './modules/hosting/routes';
import { registerFeedbackRoutes } from './modules/feedback/routes';
import { registerUserRoutes } from './modules/users/routes';
import { registerReviewRoutes } from './modules/reviews/routes';
import { registerSafetyRoutes } from './modules/safety/routes';
import { registerSosRoutes } from './modules/safety/sos';
import { registerPassportRoutes } from './modules/passport/routes';
import { registerMilestoneRoutes } from './modules/milestones/routes';
import { registerTelemetryRoutes } from './modules/telemetry/routes';
import { registerExportRoutes } from './modules/privacy/export';
import { registerLegalPages } from './modules/legal/pages';
import { registerProRoutes } from './modules/pro/routes';
import { registerTravelRoutes } from './modules/pro/travel';
import { registerEngageRoutes } from './modules/engage/routes';
import type { Deps } from './deps';

export function errorHandler(err: Error, _req: FastifyRequest, reply: FastifyReply) {
  if (err instanceof AppError) {
    return reply.status(err.status).send({ code: err.code, message: err.message });
  }
  if (err instanceof ZodError) {
    return reply.status(400).send({ code: 'invalid_input', message: err.issues.map((i) => i.message).join('; ') });
  }
  if ((err as { code?: unknown }).code === '22P02') {
    return reply.status(400).send({ code: 'invalid_input', message: 'Invalid id' });
  }
  const statusCode = (err as { statusCode?: unknown }).statusCode;
  if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
    return reply.status(statusCode).send({ code: 'bad_request', message: err.message });
  }
  console.error(err);
  return reply.status(500).send({ code: 'internal', message: 'Something went wrong' });
}

export interface AppOptions {
  exposeDevOtp?: boolean;
  allowGuests?: boolean;
}

export async function buildApp(deps: Deps, opts: AppOptions = {}): Promise<FastifyInstance> {
  setSessionDb(deps.db);
  const app = Fastify({ logger: false, trustProxy: config.trustProxy });
  await app.register(cookie);
  await app.register(websocket);

  app.setErrorHandler(errorHandler);

  registerSharePage(app, deps);
  registerPlanPage(app, deps);
  registerPaymentPage(app, deps);
  registerInvitePage(app, deps);
  registerSafetyPage(app, deps);
  registerLegalPages(app);

  await app.register(
    async (api) => {
      api.get('/health', async () => ({ ok: true }));
      // Checks the database and Redis. Returns no details, so it is safe to expose to uptime checks.
      api.get('/health/deep', async (_req, reply) => {
        const db = await deps.db.query('SELECT 1').then(() => 'ok', () => 'down');
        const redis = await deps.redis.ping().then((r) => (r === 'PONG' ? 'ok' : 'down'), () => 'down');
        const ok = db === 'ok' && redis === 'ok';
        return reply.status(ok ? 200 : 503).send({ ok, db, redis });
      });
      registerAuthRoutes(api, deps, { exposeDevOtp: opts.exposeDevOtp, allowGuests: opts.allowGuests });
      registerNotificationRoutes(api, deps);
      registerSparkRoutes(api, deps);
      registerJoinRoutes(api, deps);
      registerSafetyRoutes(api, deps);
      registerSosRoutes(api, deps);
      registerPassportRoutes(api, deps);
      registerMilestoneRoutes(api, deps);
      registerTelemetryRoutes(api, deps);
      registerExportRoutes(api, deps);
      registerUserRoutes(api, deps);
      registerReviewRoutes(api, deps);
      registerFeatureRoutes(api, deps);
      registerWalkRoute(api, deps);
      registerRecapRoutes(api, deps);
      registerInviteApi(api, deps);
      registerAvailabilityRoutes(api, deps);
      registerMysteryRoutes(api, deps);
      registerFollowRoutes(api, deps);
      registerHostingRoutes(api, deps);
      registerFeedbackRoutes(api, deps);
      registerGeoRoutes(api, deps);
      registerChatRoutes(api, deps);
      registerProRoutes(api, deps);
      registerTravelRoutes(api, deps);
      registerPaymentRoutes(api, deps);
      registerDiagnosticsRoutes(api, deps);
      registerEngageRoutes(api, deps);
      registerPublicApiRoutes(api, deps);
    },
    { prefix: '/api' },
  );

  return app;
}
