import { createRequire } from 'node:module';

// The dev server limits sign-in codes per phone and per IP. Every e2e run signs in several accounts from the same
// machine, so clear those limits before the suite starts. Uses the server's own ioredis.
const require = createRequire(new URL('../../server/package.json', import.meta.url));
const Redis: new (url: string) => { keys(p: string): Promise<string[]>; del(...k: string[]): Promise<number>; quit(): Promise<unknown> } = require('ioredis');

// The server reads REDIS_URL: the default is db 0, and the Playwright webServer starts it on db 2.
const URLS = ['redis://localhost:6380/0', 'redis://localhost:6380/2'];

export default async function globalSetup(): Promise<void> {
  for (const url of URLS) {
    const redis = new Redis(url);
    try {
      const keys = await redis.keys('otp:*');
      if (keys.length > 0) await redis.del(...keys);
    } catch {
      // Redis not running yet: the server will fail with a clear error; nothing to clear.
    } finally {
      await redis.quit();
    }
  }
}
