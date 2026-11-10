export function parseTrustProxy(value: string | undefined): boolean | number | string {
  const v = (value ?? '').trim();
  if (v === '' || v === 'false') return false;
  if (v === 'true') return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://spark:spark@localhost:5433/spark',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6380/0',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  isProd: process.env.NODE_ENV === 'production',
  adminPhones: (process.env.ADMIN_PHONES ?? '').split(',').filter(Boolean),
  smsDriver: process.env.SMS_DRIVER ?? 'console',
  msg91AuthKey: process.env.MSG91_AUTH_KEY ?? '',
  msg91TemplateId: process.env.MSG91_TEMPLATE_ID ?? '',
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? '',
  vapidSubject: process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com',
};
