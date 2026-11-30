import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const get = (cookie: string, url: string) => t.app.inject({ method: 'GET', url, headers: { cookie } });
const post = (cookie: string, url: string, payload?: object) => t.app.inject({ method: 'POST', url, headers: { cookie }, payload: payload as object });
const del = (cookie: string, url: string) => t.app.inject({ method: 'DELETE', url, headers: { cookie } });
const soon = (min: number) => new Date(Date.now() + min * 60_000);

async function setup() {
  const host = await t.login('+919876543210', 'Host');
  const guest = await t.login('+919876543211', 'Guest');
  const other = await t.login('+919876543212', 'Other');
  const sparkId = await insertSpark(t.deps.db, { hostId: host.userId, title: 'Morning run club', startsAt: soon(180), capacity: 3 });
  await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [sparkId, guest.userId]);
  return { host, guest, other, sparkId };
}

describe('Spark note and address', () => {
  it('shows the address to members only', async () => {
    const { host, other, sparkId } = await setup();
    await t.deps.db.query(`UPDATE sparks SET address = '12 Main Road' WHERE id = $1`, [sparkId]);
    expect((await get(host.cookie, `/api/sparks/${sparkId}`)).json().address).toBe('12 Main Road');
    expect((await get(other.cookie, `/api/sparks/${sparkId}`)).json().address).toBeUndefined();
  });

  it('reports the viewer role', async () => {
    const { host, guest, other, sparkId } = await setup();
    expect((await get(host.cookie, `/api/sparks/${sparkId}`)).json().myRole).toBe('host');
    expect((await get(guest.cookie, `/api/sparks/${sparkId}`)).json().myRole).toBe('member');
    expect((await get(other.cookie, `/api/sparks/${sparkId}`)).json().myRole).toBeNull();
  });
});

describe('Browse search and filters', () => {
  const near = 'lat=12.9716&lng=77.5946&radiusM=5000';

  it('searches by Spark name and area', async () => {
    const viewer = await t.login('+919800000999', 'Neighbour');
    const { host, sparkId } = await setup();
    await t.deps.db.query(`UPDATE sparks SET area_label = 'Koramangala' WHERE id = $1`, [sparkId]);
    const byName = (await get(viewer.cookie, `/api/sparks?${near}&q=morning`)).json();
    expect(byName.map((s: { id: string }) => s.id)).toEqual([sparkId]);
    const byArea = (await get(viewer.cookie, `/api/sparks?${near}&q=koram`)).json();
    expect(byArea.length).toBe(1);
    expect((await get(viewer.cookie, `/api/sparks?${near}&q=zzz`)).json()).toEqual([]);
  });

  it('limits "now" to Sparks starting within an hour', async () => {
    const viewer = await t.login('+919800000999', 'Neighbour');
    const { host, sparkId } = await setup();
    expect((await get(viewer.cookie, `/api/sparks?${near}&when=now`)).json()).toEqual([]);
    await t.deps.db.query(`UPDATE sparks SET starts_at = now() + interval '20 minutes', ends_at = now() + interval '80 minutes' WHERE id = $1`, [sparkId]);
    expect((await get(viewer.cookie, `/api/sparks?${near}&when=now`)).json().length).toBe(1);
  });

  it('hides full Sparks when asked for spots only', async () => {
    const { host, guest, sparkId } = await setup();
    await t.deps.db.query(`UPDATE sparks SET capacity = 2 WHERE id = $1`, [sparkId]);
    expect((await get(host.cookie, `/api/sparks?${near}&hasSpots=true`)).json()).toEqual([]);
    expect((await get(guest.cookie, `/api/sparks?${near}`)).json().length).toBe(1);
  });

  it('sorts by spots left', async () => {
    const viewer = await t.login('+919800000999', 'Neighbour');
    const { host } = await setup();
    await insertSpark(t.deps.db, { hostId: host.userId, title: 'Other', startsAt: soon(200), capacity: 10 });
    const list = (await get(viewer.cookie, `/api/sparks?${near}&sort=spots`)).json();
    expect(list[0].title).toBe('Other');
  });
});

describe('Admins', () => {
  it('only the host adds or removes admins', async () => {
    const { host, guest, other, sparkId } = await setup();
    expect((await post(guest.cookie, `/api/sparks/${sparkId}/admins/${guest.userId}`)).statusCode).toBe(403);
    expect((await post(host.cookie, `/api/sparks/${sparkId}/admins/${guest.userId}`)).statusCode).toBe(200);
    expect((await post(guest.cookie, `/api/sparks/${sparkId}/admins/${other.userId}`)).statusCode).toBe(403);
    expect((await del(guest.cookie, `/api/sparks/${sparkId}/admins/${guest.userId}`)).statusCode).toBe(403);
    expect((await del(host.cookie, `/api/sparks/${sparkId}/admins/${guest.userId}`)).statusCode).toBe(200);
  });

  it('only joined members can become admins', async () => {
    const { host, other, sparkId } = await setup();
    const res = await post(host.cookie, `/api/sparks/${sparkId}/admins/${other.userId}`);
    expect(res.statusCode).toBe(422);
  });

  it('an admin can remove a member but not another admin', async () => {
    const { host, guest, other, sparkId } = await setup();
    await t.deps.db.query(`INSERT INTO joins (spark_id, user_id, status) VALUES ($1, $2, 'joined')`, [sparkId, other.userId]);
    await post(host.cookie, `/api/sparks/${sparkId}/admins/${guest.userId}`);
    expect((await del(guest.cookie, `/api/sparks/${sparkId}/members/${other.userId}`)).statusCode).toBe(200);
    await t.deps.db.query("UPDATE joins SET status = 'joined' WHERE spark_id = $1 AND user_id = $2", [sparkId, other.userId]);
    await post(host.cookie, `/api/sparks/${sparkId}/admins/${other.userId}`);
    const res = await del(guest.cookie, `/api/sparks/${sparkId}/members/${other.userId}`);
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('admins_cannot_remove_admins');
  });

  it('members list shows admin and check-in status', async () => {
    const { host, guest, sparkId } = await setup();
    await post(host.cookie, `/api/sparks/${sparkId}/admins/${guest.userId}`);
    const list = (await get(host.cookie, `/api/sparks/${sparkId}/chat/members`)).json().members;
    expect(list.find((m: { userId: string }) => m.userId === guest.userId)).toMatchObject({ isAdmin: true, checkedIn: false });
  });
});

describe('Hiding a message', () => {
  it('the host or an admin can hide a message, a member cannot', async () => {
    const { host, guest, sparkId } = await setup();
    const msg = (await post(guest.cookie, `/api/sparks/${sparkId}/messages`, { body: 'hello' })).json();
    expect((await post(guest.cookie, `/api/sparks/${sparkId}/messages/${msg.id}/hide`)).statusCode).toBe(403);
    expect((await post(host.cookie, `/api/sparks/${sparkId}/messages/${msg.id}/hide`)).statusCode).toBe(200);
    const list = (await get(host.cookie, `/api/sparks/${sparkId}/messages`)).json().messages;
    expect(list[0]).toMatchObject({ hidden: true, body: '' });
  });
});

describe('Blocks list and notifications', () => {
  it('lists people you have blocked', async () => {
    const { host, other } = await setup();
    await post(host.cookie, '/api/blocks', { userId: other.userId });
    const res = await get(host.cookie, '/api/blocks');
    expect(res.json().blocked).toEqual([{ userId: other.userId, displayName: 'Other' }]);
  });

  it('a notification can be hidden from the list', async () => {
    const { host, guest, sparkId } = await setup();
    await post(guest.cookie, `/api/sparks/${sparkId}/messages`, { body: 'hi there' });
    const before = (await get(host.cookie, '/api/notifications')).json();
    expect(before.items.length).toBeGreaterThan(0);
    const id = before.items[0].id;
    expect((await del(host.cookie, `/api/notifications/${id}`)).statusCode).toBe(200);
    const after = (await get(host.cookie, '/api/notifications')).json();
    expect(after.items.find((i: { id: string }) => i.id === id)).toBeUndefined();
  });

  it('a single notification can be marked read, and only by its owner', async () => {
    const { host, guest, sparkId } = await setup();
    await post(guest.cookie, `/api/sparks/${sparkId}/messages`, { body: 'read me' });
    const items = (await get(host.cookie, '/api/notifications')).json().items;
    const id = items[0].id;
    expect((await post(guest.cookie, `/api/notifications/${id}/read`)).statusCode).toBe(404);
    expect((await post(host.cookie, `/api/notifications/${id}/read`)).statusCode).toBe(200);
    const again = (await get(host.cookie, '/api/notifications')).json();
    expect(again.items.find((i: { id: string }) => i.id === id).read).toBe(true);
    expect((await post(host.cookie, `/api/notifications/${id}/read`)).statusCode).toBe(404);
  });
});
