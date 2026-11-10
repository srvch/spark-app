import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['./test/globalSetup.ts'],
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgres://spark:spark@localhost:5433/spark_test',
      REDIS_URL: 'redis://localhost:6380/1',
      JWT_SECRET: 'test-secret',
      SMS_DRIVER: 'console',
      ADMIN_PHONES: '+919000000001',
    },
  },
});
