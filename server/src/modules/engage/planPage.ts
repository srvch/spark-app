import type { FastifyInstance } from 'fastify';
import type { Deps } from '../../deps';
import { config } from '../../config';

const esc = (v: unknown): string =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** A time shown for Bengaluru, where Sparks are today. */
const when = (iso: string): string =>
  new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function pageHtml(title: string, body: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Spark</title>
<style>
body{margin:0;font-family:-apple-system,Inter,"Helvetica Neue",Arial,sans-serif;background:#F4F6F3;color:#0E1714;padding:max(24px,env(safe-area-inset-top,0px)) max(16px,env(safe-area-inset-right,0px)) 24px max(16px,env(safe-area-inset-left,0px))}
.card{max-width:420px;margin:0 auto;background:#fff;border-radius:22px;padding:24px;box-shadow:0 2px 6px rgba(14,23,20,.08)}
.kicker{font-size:12px;font-weight:700;color:#0E8C6A;letter-spacing:.4px;text-transform:uppercase}
h1{font-size:26px;letter-spacing:-.5px;margin:8px 0 16px}
dl{display:grid;grid-template-columns:auto 1fr;gap:10px 16px;margin:0 0 20px;font-size:15px}
dt{color:#6B7A72}dd{margin:0;font-weight:600}
a.btn{display:block;text-align:center;background:#0E8C6A;color:#fff;text-decoration:none;font-weight:700;padding:14px;border-radius:16px}
p.muted{color:#6B7A72;font-size:14px;line-height:1.5}
</style></head><body><div class="card">${body}</div></body></html>`;
}

/**
 * The public page for a shared plan link. Anyone with the link can read it, and it stops working when the Spark ends.
 * The sharer's name, the Spark, its time and where it is. Nothing about who else is going.
 */
export function registerPlanPage(app: FastifyInstance, deps: Deps): void {
  app.get('/plan/:token', async (req, reply) => {
    const token = (req.params as { token: string }).token;
    reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'no-store');
    if (!/^[0-9a-f]{32}$/.test(token)) {
      return reply.status(404).send(pageHtml('Not found', '<h1>This link is not valid</h1><p class="muted">Ask your friend to send it again.</p>'));
    }
    const { rows } = await deps.db.query(
      `SELECT p.expires_at, p.spark_id, u.display_name AS sharer, s.title, s.starts_at, s.area_label, s.venue_text, s.status, h.display_name AS host
       FROM plan_shares p JOIN sparks s ON s.id = p.spark_id JOIN users u ON u.id = p.user_id JOIN users h ON h.id = s.host_id
       WHERE p.token = $1`,
      [token],
    );
    const r = rows[0];
    if (!r) {
      return reply.status(404).send(pageHtml('Not found', '<h1>This link is not valid</h1><p class="muted">Ask your friend to send it again.</p>'));
    }
    if (new Date(r.expires_at).getTime() <= Date.now()) {
      return reply.status(410).send(pageHtml('Plan ended', '<h1>This plan has ended</h1><p class="muted">The Spark is over, so this link no longer works.</p>'));
    }
    const origin = config.publicOrigin || `${req.protocol}://${req.hostname}`;
    const cancelled = r.status !== 'active';
    const body = `
      <div class="kicker">${esc(r.sharer ?? 'A friend')} is going</div>
      <h1>${esc(r.title)}</h1>
      ${cancelled ? '<p class="muted"><strong>This Spark was cancelled.</strong></p>' : ''}
      <dl>
        <dt>When</dt><dd>${esc(when(r.starts_at))}</dd>
        <dt>Where</dt><dd>${esc(r.venue_text || r.area_label)}</dd>
        <dt>Hosted by</dt><dd>${esc(r.host ?? 'a neighbour')}</dd>
      </dl>
      <a class="btn" href="${esc(`${origin}/s/${r.spark_id}`)}">See the Spark</a>
      <p class="muted">Open in the Spark app to join.</p>`;
    return pageHtml(r.title, body);
  });
}
