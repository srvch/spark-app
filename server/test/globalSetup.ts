import { createPool } from '../src/db';
import { migrate } from '../src/migrate';

export default async function setup() {
  const db = createPool(process.env.DATABASE_URL ?? 'postgres://spark:spark@localhost:5433/spark_test');
  await migrate(db);
  await db.end();
}
