import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const hours = (h: number) => new Date(Date.now() + h * 3_600_000);
const pub = (id: string, headers: Record<string, string> = {}) => t.app.inject({ method: 'GET', url: `/api/public/sparks/${id}`, headers });
const share = (id: string, headers: Record<string, string> = {}) => t.app.inject({ method: 'GET', url: `/s/${id}`, headers });

async function make(over: Record<string, unknown> = {}) {
  const host = await t.login('+919876543210', 'Aarav');
  const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Board games', category: 'gaming', ...over } as any);
  return { host, id };
}

describe('GET /api/public/sparks/:id', () => {
  it('needs no sign-in and returns only safe fields', async () => {
    const { id } = await make();
    const res = await pub(id);
    expect(res.statusCode).toBe(200);
    const s = res.json();
    expect(s).toMatchObject({ id, title: 'Board games', category: 'gaming', areaLabel: 'Indiranagar', hostName: 'Aarav', capacity: 6, joinedCount: 1, status: 'active' });
    expect(typeof s.startsAt).toBe('string');
    const text = JSON.stringify(s);
    for (const secret of ['Third Wave', 'venue', 'lat', 'lng', 'hostId', 'members', 'exact']) expect(text.toLowerCase()).not.toContain(secret.toLowerCase());
  });

  it('reports an ended Spark as ended', async () => {
    const { id } = await make({ startsAt: hours(-5), durationMin: 60 });
    expect((await pub(id)).json().status).toBe('ended');
  });

  it('404s for cancelled, unknown and malformed ids', async () => {
    const { id } = await make({ status: 'cancelled' });
    expect((await pub(id)).statusCode).toBe(404);
    expect((await pub('00000000-0000-0000-0000-000000000000')).statusCode).toBe(404);
    expect((await pub('not-a-uuid')).statusCode).toBe(404);
  });

  it('limits each network to 60 reads a minute', async () => {
    const { id } = await make();
    let last = 200;
    for (let i = 0; i < 61; i++) last = (await pub(id)).statusCode;
    expect(last).toBe(429);
  });
});

describe('GET /s/:id (the link people share)', () => {
  it('is an HTML page with preview tags that send people to the public Spark page', async () => {
    const { id } = await make();
    const res = await share(id, { host: 'spark.example' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    const html = res.body;
    expect(html).toContain('<meta property="og:title" content="Board games · Spark">');
    expect(html).toContain('<meta property="og:description" content="Gaming · Indiranagar · 1 of 6 joined. Tap to see when and join.">');
    expect(html).toContain(`<meta property="og:url" content="http://spark.example/s/${id}">`);
    expect(html).toContain('<meta property="og:image" content="http://spark.example/og-spark.png">');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain(`url=/join/${id}`);
  });

  it('shows no venue, no time and no coordinates in the preview', async () => {
    const { id } = await make();
    const html = (await share(id)).body;
    for (const secret of ['Third Wave', '12th Main', '12.97', '77.59']) expect(html).not.toContain(secret);
  });

  it('escapes titles so a Spark cannot inject markup into the page', async () => {
    const { id } = await make({ title: '<script>alert(1)</script> "x" & y' });
    const html = (await share(id)).body;
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &quot;x&quot; &amp; y');
  });

  it('is a friendly 404 page for a missing or cancelled Spark, pointing people home', async () => {
    const { id } = await make({ status: 'cancelled' });
    for (const target of [id, '00000000-0000-0000-0000-000000000000', 'nope']) {
      const res = await share(target);
      expect(res.statusCode).toBe(404);
      expect(res.headers['content-type']).toContain('text/html');
      expect(res.body).toContain('og:title');
      expect(res.body).toContain('url=/');
    }
  });
});
