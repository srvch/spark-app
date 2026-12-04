import { limitAction } from '../../lib/ratelimit';
import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../../lib/auth';
import { audit, track } from '../../lib/telemetry';
import type { Deps } from '../../deps';
import { checkIn, decideRequest, joinSpark, leaveSpark, markCame, markNoShow, removeMember, setAdmin } from './service';

type P = { id: string; userId?: string };

export function registerJoinRoutes(app: FastifyInstance, deps: Deps): void {
  app.post('/sparks/:id/join', { preHandler: requireAuth }, async (req) => {
    await limitAction(deps, `rl:join:${req.userId}`, 30, 3600);
    const result = await joinSpark(deps, req.userId, (req.params as P).id);
    await track(deps.db, 'join', req.userId);
    const { rows } = await deps.db.query("SELECT count(*)::int AS n FROM joins WHERE user_id = $1 AND status = 'joined'", [req.userId]);
    if (rows[0].n === 1) await track(deps.db, 'first_join', req.userId);
    return result;
  });
  app.post('/sparks/:id/checkin', { preHandler: requireAuth }, async (req) => {
    await checkIn(deps, req.userId, (req.params as P).id);
    await track(deps.db, 'checkin', req.userId);
    return { checkedIn: true };
  });
  app.post('/sparks/:id/leave', { preHandler: requireAuth }, async (req) => {
    await leaveSpark(deps, req.userId, (req.params as P).id);
    return { ok: true };
  });
  app.post('/sparks/:id/requests/:userId/accept', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await decideRequest(deps, req.userId, p.id, p.userId, true);
    return { ok: true };
  });
  app.post('/sparks/:id/requests/:userId/decline', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await decideRequest(deps, req.userId, p.id, p.userId, false);
    return { ok: true };
  });
  app.delete('/sparks/:id/members/:userId', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await removeMember(deps, req.userId, p.id, p.userId);
    await audit(deps.db, req.userId, 'member_removed', { type: 'spark', id: p.id }, { member_id: p.userId });
    return { ok: true };
  });
  app.post('/sparks/:id/admins/:userId', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await setAdmin(deps, req.userId, p.id, p.userId, true);
    await audit(deps.db, req.userId, 'spark_admin_granted', { type: 'spark', id: p.id }, { user_id: p.userId });
    return { ok: true };
  });
  app.delete('/sparks/:id/admins/:userId', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await setAdmin(deps, req.userId, p.id, p.userId, false);
    await audit(deps.db, req.userId, 'spark_admin_removed', { type: 'spark', id: p.id }, { user_id: p.userId });
    return { ok: true };
  });
  app.post('/sparks/:id/members/:userId/came', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await markCame(deps, req.userId, p.id, p.userId);
    return { ok: true };
  });
  app.post('/sparks/:id/members/:userId/no-show', { preHandler: requireAuth }, async (req) => {
    const p = req.params as Required<P>;
    await markNoShow(deps, req.userId, p.id, p.userId);
    return { ok: true };
  });
}
