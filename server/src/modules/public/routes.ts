import type { FastifyInstance, FastifyRequest } from 'fastify';
import { config } from '../../config';
import type { Deps } from '../../deps';
import { AppError } from '../../errors';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const READS_PER_MINUTE = 60;

const CATEGORY_LABELS: Record<string, string> = {
  study: 'Study',
  fitness: 'Fitness',
  cowork: 'Co-work',
  hobby: 'Hobby',
  gaming: 'Gaming',
  volunteer: 'Volunteer',
};

/** The only facts a stranger may see. Never the exact venue, coordinates, or who else is going. */
interface PublicSpark {
  id: string;
  title: string;
  description: string;
  category: string;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  capacity: number;
  joinMode: string;
  joinedCount: number;
  hostName: string | null;
  status: 'active' | 'ended';
}

async function findPublic(deps: Deps, id: string): Promise<PublicSpark | null> {
  if (!UUID.test(id)) return null;
  const { rows } = await deps.db.query(
    `SELECT s.id, s.title, s.description, s.category, s.area_label, s.starts_at, s.ends_at, s.capacity, s.join_mode,
       (SELECT count(*)::int FROM joins j WHERE j.spark_id = s.id AND j.status = 'joined') AS joined_count,
       u.display_name AS host_name
     FROM sparks s JOIN users u ON u.id = s.host_id
     WHERE s.id = $1 AND s.status = 'active'`,
    [id],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.category,
    areaLabel: r.area_label,
    startsAt: new Date(r.starts_at).toISOString(),
    endsAt: new Date(r.ends_at).toISOString(),
    capacity: r.capacity,
    joinMode: r.join_mode,
    joinedCount: r.joined_count,
    hostName: r.host_name,
    status: new Date(r.ends_at).getTime() < Date.now() ? 'ended' : 'active',
  };
}

async function limit(deps: Deps, req: FastifyRequest): Promise<void> {
  const key = `pub:rl:${req.ip}`;
  const res = await deps.redis.multi().incr(key).expire(key, 60, 'NX').exec();
  if (Number(res?.[0]?.[1] ?? 0) > READS_PER_MINUTE) throw new AppError(429, 'rate_limited', 'Too many requests. Try again in a minute.');
}

export function registerPublicApiRoutes(app: FastifyInstance, deps: Deps): void {
  app.get('/public/sparks/:id', async (req) => {
    await limit(deps, req);
    const spark = await findPublic(deps, (req.params as { id: string }).id);
    if (!spark) throw new AppError(404, 'not_found', 'This Spark is not available');
    return spark;
  });
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function page(o: { title: string; description: string; url: string; image: string; to: string }): string {
  const t = escapeHtml(o.title);
  const d = escapeHtml(o.description);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t}</title>
<meta name="description" content="${d}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Spark">
<meta property="og:title" content="${t}">
<meta property="og:description" content="${d}">
<meta property="og:url" content="${escapeHtml(o.url)}">
<meta property="og:image" content="${escapeHtml(o.image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${t}">
<meta name="twitter:description" content="${d}">
<meta name="twitter:image" content="${escapeHtml(o.image)}">
<meta http-equiv="refresh" content="0; url=${escapeHtml(o.to)}">
<link rel="canonical" href="${escapeHtml(o.url)}">
</head><body><p><a href="${escapeHtml(o.to)}">Open in Spark</a></p>
<script>location.replace(${JSON.stringify(o.to).replace(/</g, '\\u003c')})</script></body></html>`;
}

/** The link people share. Chat apps read the tags; people are sent on to the app's public page. */
export function registerSharePage(app: FastifyInstance, deps: Deps): void {
  app.get('/s/:id', async (req, reply) => {
    const origin = config.publicOrigin || `${req.protocol}://${req.hostname}`;
    const id = (req.params as { id: string }).id;
    const image = `${origin}/og-spark.png`;
    let spark: PublicSpark | null = null;
    try {
      await limit(deps, req);
      spark = await findPublic(deps, id);
    } catch (err) {
      if (!(err instanceof AppError)) throw err; // rate limited: fall through to the generic page
    }
    reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'public, max-age=300');
    if (!spark) {
      return reply.status(404).send(
        page({ title: 'Spark · Small meetups near you', description: 'Find and host small, local meetups.', url: `${origin}/`, image, to: '/' }),
      );
    }
    // No time, no street, no coordinates: only what a stranger may see.
    const label = CATEGORY_LABELS[spark.category] ?? spark.category;
    return reply.send(
      page({
        title: `${spark.title} · Spark`,
        description: `${label} · ${spark.areaLabel} · ${spark.joinedCount} of ${spark.capacity} joined. Tap to see when and join.`,
        url: `${origin}/s/${spark.id}`,
        image,
        to: `/join/${spark.id}`,
      }),
    );
  });
}
