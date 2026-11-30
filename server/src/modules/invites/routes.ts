import { limitAction } from '../../lib/ratelimit';
import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';
import { requireAuth } from '../../lib/auth';
import { config } from '../../config';

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

const when = (iso: string): string =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** Host side: make an invitation card for a Spark, and see the replies. */
export function registerInviteApi(app: FastifyInstance, deps: Deps): void {
  app.post('/sparks/:id/invite-link', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows } = await deps.db.query('SELECT host_id, status FROM sparks WHERE id = $1', [sparkId]);
    if (!rows[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (rows[0].host_id !== req.userId) throw new AppError(403, 'forbidden', 'Only the host can invite people this way');
    if (rows[0].status !== 'active') throw new AppError(410, 'spark_closed', 'This Spark is cancelled or has ended');
    const token = randomBytes(24).toString('hex');
    await deps.db.query('INSERT INTO spark_invites (token, spark_id, created_by) VALUES ($1, $2, $3)', [token, sparkId, req.userId]);
    const origin = config.publicOrigin || `${req.protocol}://${req.hostname}`;
    return { url: `${origin}/i/${token}` };
  });

  // Replies with names, newest first. Host only.
  app.get('/sparks/:id/replies', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows: s } = await deps.db.query('SELECT host_id FROM sparks WHERE id = $1', [sparkId]);
    if (!s[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (s[0].host_id !== req.userId) throw new AppError(403, 'forbidden', 'Only the host can see replies');
    const { rows } = await deps.db.query(
      `SELECT id, name, answer, created_at FROM spark_rsvps WHERE spark_id = $1 ORDER BY created_at DESC LIMIT 200`,
      [sparkId],
    );
    return { replies: rows.map((r) => ({ id: r.id, name: r.name, answer: r.answer, createdAt: new Date(r.created_at).toISOString() })) };
  });

  app.get('/sparks/:id/rsvps', { preHandler: requireAuth }, async (req) => {
    const sparkId = (req.params as { id: string }).id;
    const { rows: s } = await deps.db.query('SELECT host_id FROM sparks WHERE id = $1', [sparkId]);
    if (!s[0]) throw new AppError(404, 'not_found', 'Spark not found');
    if (s[0].host_id !== req.userId) throw new AppError(403, 'forbidden', 'Only the host can see replies');
    const { rows } = await deps.db.query(
      `SELECT answer, count(*)::int AS n FROM spark_rsvps WHERE spark_id = $1 GROUP BY answer`,
      [sparkId],
    );
    const counts: Record<string, number> = { going: 0, maybe: 0, no: 0 };
    for (const r of rows) counts[r.answer] = r.n;
    return counts;
  });
}

/** Public side: the invitation card page, and the reply it sends. No account is needed. */
export function registerInvitePage(app: FastifyInstance, deps: Deps): void {
  const replySchema = z.object({ name: z.string().trim().min(1).max(40), answer: z.enum(['going', 'maybe', 'no']) });

  app.get('/i/:token', async (req, reply) => {
    const token = (req.params as { token: string }).token;
    reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'no-store');
    if (!/^[0-9a-f]{48}$/.test(token)) {
      return reply.status(404).send(page('Not found', '<h1>This invitation is not valid</h1>'));
    }
    const { rows } = await deps.db.query(
      `SELECT s.title, s.starts_at, s.area_label, s.capacity, s.status, h.display_name AS host,
         (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined') AS joined
       FROM spark_invites i JOIN sparks s ON s.id = i.spark_id JOIN users h ON h.id = s.host_id WHERE i.token = $1`,
      [token],
    );
    const r = rows[0];
    if (!r) return reply.status(404).send(page('Not found', '<h1>This invitation is not valid</h1>'));
    const open = r.status === 'active' && new Date(r.starts_at).getTime() > Date.now() - 3 * 3_600_000;
    const left = Math.max(0, r.capacity - r.joined);
    const body = `
      <p class="kicker">${esc(r.host ?? 'Someone')} invites you</p>
      <h1>${esc(r.title)}</h1>
      <dl><dt>When</dt><dd>${esc(when(r.starts_at))}</dd><dt>Where</dt><dd>${esc(r.area_label)}</dd><dt>Spots</dt><dd>${left} left</dd></dl>
      <p class="muted">The exact venue is shared with people who join on Spark.</p>
      ${open ? `<form id="rsvp">
        <input id="name" maxlength="40" placeholder="Your first name" required>
        <div class="row">
          <button type="button" data-answer="going">I’m going</button>
          <button type="button" data-answer="maybe" class="soft">Maybe</button>
          <button type="button" data-answer="no" class="soft">Can’t make it</button>
        </div>
        <p id="msg" class="muted"></p>
      </form>` : '<p class="muted">This invitation has closed.</p>'}
      <script>
        const token = ${JSON.stringify(token)};
        document.querySelectorAll('[data-answer]').forEach((b) => b.addEventListener('click', async () => {
          const name = document.getElementById('name').value.trim();
          const msg = document.getElementById('msg');
          if (!name) { msg.textContent = 'Add your first name first.'; return; }
          const res = await fetch('/i/' + token + '/rsvp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, answer: b.dataset.answer }) });
          msg.textContent = res.ok ? 'Thanks, your reply is sent.' : 'Could not send your reply. Try again.';
        }));
      </script>`;
    return page(r.title, body);
  });

  app.post('/i/:token/rsvp', async (req) => {
    // Anyone with the link can reply, so replies from one address are limited.
    await limitAction(deps, `rl:rsvp:${req.ip}`, 30, 3600);
    const token = (req.params as { token: string }).token;
    if (!/^[0-9a-f]{48}$/.test(token)) throw new AppError(404, 'not_found', 'Invitation not found');
    const { name, answer } = replySchema.parse(req.body);
    const { rows } = await deps.db.query(
      `SELECT s.id, s.status, s.starts_at FROM spark_invites i JOIN sparks s ON s.id = i.spark_id WHERE i.token = $1`,
      [token],
    );
    const s = rows[0];
    if (!s) throw new AppError(404, 'not_found', 'Invitation not found');
    if (s.status !== 'active' || new Date(s.starts_at).getTime() <= Date.now() - 3 * 3_600_000) {
      throw new AppError(410, 'invite_closed', 'This invitation has closed');
    }
    await deps.db.query('INSERT INTO spark_rsvps (spark_id, name, answer) VALUES ($1, $2, $3)', [s.id, name, answer]);
    return { ok: true };
  });
}

function page(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Spark</title>
<style>
body{margin:0;font-family:-apple-system,Inter,"Helvetica Neue",Arial,sans-serif;background:#F4F6F3;color:#0E1714;padding:max(24px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) 24px max(16px,env(safe-area-inset-left,0px))}
.card{max-width:420px;margin:0 auto;background:#fff;border-radius:22px;padding:24px;box-shadow:0 2px 6px rgba(14,23,20,.08)}
.kicker{font-size:12px;font-weight:700;color:#0E8C6A;text-transform:uppercase;letter-spacing:.4px;margin:0}
h1{font-size:26px;letter-spacing:-.5px;margin:8px 0 16px}
dl{display:grid;grid-template-columns:auto 1fr;gap:8px 16px;margin:0 0 14px;font-size:15px}dt{color:#6B7A72}dd{margin:0;font-weight:600}
input{width:100%;box-sizing:border-box;height:48px;border-radius:14px;border:1px solid #DDE5E0;padding:0 14px;font-size:16px;margin:8px 0 12px}
.row{display:flex;flex-direction:column;gap:8px}
button{height:50px;border:0;border-radius:16px;background:#0E8C6A;color:#fff;font-size:16px;font-weight:700}
button.soft{background:#EEF3F0;color:#0E1714}
.muted{color:#6B7A72;font-size:14px;line-height:1.5}
</style></head><body><div class="card">${body}</div></body></html>`;
}
