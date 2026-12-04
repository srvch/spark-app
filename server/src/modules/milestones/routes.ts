import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { requireAuth } from '../../lib/auth';
import { MILESTONE_KEY, markMilestonesSeen, unseenMilestones } from './service';

/** Milestones to celebrate, and the endpoint that marks them as shown. */
export function registerMilestoneRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/me/milestones', { preHandler: requireAuth }, async (req) => unseenMilestones(deps, req.userId));

  const seenSchema = z.object({ keys: z.array(z.string().regex(MILESTONE_KEY)).max(20) });
  app.post('/me/milestones/seen', { preHandler: requireAuth }, async (req) => {
    const { keys } = seenSchema.parse(req.body);
    await markMilestonesSeen(deps, req.userId, keys);
    return { ok: true };
  });
}
