import type { Pool, PoolClient } from 'pg';
import { AppError } from '../errors';

/** Suspended people can read and sign in, but cannot create, join, chat or follow. */
export async function assertNotSuspended(db: Pool | PoolClient, userId: string): Promise<void> {
  const { rows } = await db.query('SELECT suspended_at FROM users WHERE id = $1', [userId]);
  if (rows[0]?.suspended_at) throw new AppError(403, 'suspended', 'Your account is suspended. You can still look around.');
}
