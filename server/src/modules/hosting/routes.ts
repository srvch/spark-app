import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../../lib/auth';
import type { Deps } from '../../deps';
import { getHostingDashboard } from './service';

export function registerHostingRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/me/hosting', { preHandler: requireAuth }, async (req) => getHostingDashboard(deps, req.userId));
}
