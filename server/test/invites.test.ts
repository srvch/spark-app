import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

describe('Invitation cards', () => {
  it('lets the host make a card, anyone reply by name, and the host count the replies', async () => {
    const host = await t.login('+919800000201', 'Host');
    const other = await t.login('+919800000202', 'Other');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Sunday walk' });
    await t.deps.db.query("UPDATE sparks SET venue_text = 'Secret gate' WHERE id = $1", [id]);
    expect((await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/invite-link`, headers: { cookie: other.cookie }, payload: {} })).statusCode).toBe(403);
    const { url } = (await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/invite-link`, headers: { cookie: host.cookie }, payload: {} })).json();
    const token = url.slice(url.lastIndexOf('/i/') + 3);

    const page = await t.app.inject({ method: 'GET', url: `/i/${token}` });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Sunday walk');
    expect(page.body).not.toContain('Secret gate');

    const reply = await t.app.inject({ method: 'POST', url: `/i/${token}/rsvp`, payload: { name: 'Ravi', answer: 'going' } });
    expect(reply.statusCode).toBe(200);
    await t.app.inject({ method: 'POST', url: `/i/${token}/rsvp`, payload: { name: 'Asha', answer: 'maybe' } });
    const counts = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/rsvps`, headers: { cookie: host.cookie } })).json();
    expect(counts).toEqual({ going: 1, maybe: 1, no: 0 });
    expect((await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/rsvps`, headers: { cookie: other.cookie } })).statusCode).toBe(403);
  });

  it('refuses a bad link, and a reply to a cancelled Spark', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/i/not-a-token' })).statusCode).toBe(404);
    const host = await t.login('+919800000203', 'Host');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, status: 'cancelled' });
    await t.deps.db.query("INSERT INTO spark_invites (token, spark_id, created_by) VALUES ($1, $2, $3)", ['b'.repeat(48), id, host.userId]);
    expect((await t.app.inject({ method: 'POST', url: `/i/${'b'.repeat(48)}/rsvp`, payload: { name: 'Ravi', answer: 'going' } })).statusCode).toBe(410);
  });
});

describe('Invitation replies with names', () => {
  it('lists the replies by name for the host only', async () => {
    const host = await t.login('+919800000204', 'Host');
    const other = await t.login('+919800000205', 'Other');
    const id = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Chai walk' });
    const { url } = (await t.app.inject({ method: 'POST', url: `/api/sparks/${id}/invite-link`, headers: { cookie: host.cookie }, payload: {} })).json();
    const token = url.slice(url.lastIndexOf('/i/') + 3);
    await t.app.inject({ method: 'POST', url: `/i/${token}/rsvp`, payload: { name: 'Ravi', answer: 'going' } });
    const list = (await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/replies`, headers: { cookie: host.cookie } })).json();
    expect(list.replies).toHaveLength(1);
    expect(list.replies[0]).toMatchObject({ name: 'Ravi', answer: 'going' });
    expect((await t.app.inject({ method: 'GET', url: `/api/sparks/${id}/replies`, headers: { cookie: other.cookie } })).statusCode).toBe(403);
  });
});
