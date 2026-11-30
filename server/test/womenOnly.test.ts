import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildTestApp, completeProfile, insertSpark, type TestCtx } from './helpers';

let t: TestCtx;
beforeAll(async () => (t = await buildTestApp()));
beforeEach(() => t.reset());
afterAll(() => t.close());

const HOUR = 3_600_000;
const BLR = { lat: 12.9716, lng: 77.5946 };

async function setGender(userId: string, gender: string, photo: boolean): Promise<void> {
  await t.deps.db.query('UPDATE users SET gender = $2, avatar = $3 WHERE id = $1', [userId, gender, photo ? 'data:image/jpeg;base64,AAAA' : null]);
}

async function womenOnlySpark(hostId: string): Promise<string> {
  const id = await insertSpark(t.deps.db, { hostId, startsAt: new Date(Date.now() + 2 * HOUR), lat: BLR.lat, lng: BLR.lng, title: 'Women only run' });
  await t.deps.db.query("UPDATE sparks SET audience = 'women_only' WHERE id = $1", [id]);
  return id;
}

describe('Women-only Sparks', () => {
  it('lets only a woman host one, and refuses a host who is not a woman', async () => {
    const man = await t.login('+919800000601', 'Man');
    const woman = await t.login('+919800000602', 'Woman');
    await completeProfile(t.deps.db, man.userId);
    await completeProfile(t.deps.db, woman.userId);
    await setGender(man.userId, 'man', true);
    await setGender(woman.userId, 'woman', true);
    const body = {
      title: 'Women only run', category: 'fitness', areaLabel: 'Koramangala', venueText: 'Park gate',
      lat: BLR.lat, lng: BLR.lng, durationMin: 60, capacity: 5, joinMode: 'instant', audience: 'women_only',
      startsAt: new Date(Date.now() + 3 * HOUR).toISOString(),
    };
    const refused = await t.app.inject({ method: 'POST', url: '/api/sparks', headers: { cookie: man.cookie }, payload: body });
    expect(refused.statusCode).toBe(403);
    const allowed = await t.app.inject({ method: 'POST', url: '/api/sparks', headers: { cookie: woman.cookie }, payload: body });
    expect(allowed.statusCode).toBe(201);
  });

  it('shows a women-only Spark in the feed only to women', async () => {
    const host = await t.login('+919800000603', 'Host');
    const man = await t.login('+919800000604', 'Man');
    const woman = await t.login('+919800000605', 'Woman');
    await setGender(man.userId, 'man', true);
    await setGender(woman.userId, 'woman', true);
    const id = await womenOnlySpark(host.userId);
    const feedFor = async (cookie: string) => {
      const res = (await t.app.inject({ method: 'GET', url: `/api/sparks/feed?lat=${BLR.lat}&lng=${BLR.lng}&radiusM=5000`, headers: { cookie } })).json();
      return (res.items ?? res).map((s: { id: string }) => s.id);
    };
    expect(await feedFor(man.cookie)).not.toContain(id);
    expect(await feedFor(woman.cookie)).toContain(id);
  });

  it('refuses a man, and a woman without a photo, and lets a woman with a photo join', async () => {
    const host = await t.login('+919800000606', 'Host');
    const man = await t.login('+919800000607', 'Man');
    const noPhoto = await t.login('+919800000608', 'NoPhoto');
    const woman = await t.login('+919800000609', 'Woman');
    // completeProfile sets a photo, so it runs first; the photo is then set or cleared per case.
    for (const u of [man, noPhoto, woman]) await completeProfile(t.deps.db, u.userId);
    await setGender(man.userId, 'man', true);
    await setGender(noPhoto.userId, 'woman', false);
    await setGender(woman.userId, 'woman', true);
    const id = await womenOnlySpark(host.userId);
    const join = (cookie: string) => t.app.inject({ method: 'POST', url: `/api/sparks/${id}/join`, headers: { cookie }, payload: {} });

    const m = await join(man.cookie);
    expect(m.statusCode).toBe(403);
    expect(m.json().code ?? m.json().error).toBe('women_only');
    const np = await join(noPhoto.cookie);
    expect(np.json().code ?? np.json().error).toBe('photo_required');
    const w = await join(woman.cookie);
    expect(w.statusCode).toBe(200);
  });
});
