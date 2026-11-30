export function parseTrustProxy(value: string | undefined): boolean | number | string {
  const v = (value ?? '').trim();
  if (v === '' || v === 'false') return false;
  if (v === 'true') return true;
  if (/^\d+$/.test(v)) return Number(v);
  return v;
}

export const computeIsDevLike = (nodeEnv: string | undefined): boolean =>
  nodeEnv === 'development' || nodeEnv === 'test';

const isDevLike = computeIsDevLike(process.env.NODE_ENV);

export const DEV_JWT_SECRET = 'dev-secret-change-me';

export interface ProductionCheckInput {
  isDevLike: boolean;
  jwtSecret: string;
  smsDriver: string;
  msg91AuthKey: string;
  msg91TemplateId: string;
  adminPhones: string[];
}

/** Throws one Error listing every problem when running outside development/test (unset NODE_ENV counts). */
export function assertProductionConfig(cfg: ProductionCheckInput): void {
  if (cfg.isDevLike) return;
  const problems: string[] = [];
  if (!cfg.jwtSecret || cfg.jwtSecret === DEV_JWT_SECRET || cfg.jwtSecret.length < 32) {
    problems.push('JWT_SECRET must be set to a random value of at least 32 characters (not the development default)');
  }
  if (cfg.smsDriver !== 'msg91') problems.push("SMS_DRIVER must be 'msg91'");
  if (!cfg.msg91AuthKey) problems.push('MSG91_AUTH_KEY must be set');
  if (!cfg.msg91TemplateId) problems.push('MSG91_TEMPLATE_ID must be set');
  if (cfg.adminPhones.length === 0) problems.push('ADMIN_PHONES must list at least one admin phone');
  if (problems.length > 0) {
    throw new Error(
      `Refusing to start: invalid production configuration (set NODE_ENV=development for local work):\n- ${problems.join('\n- ')}`,
    );
  }
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://spark:spark@localhost:5433/spark',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6380/0',
  jwtSecret: process.env.JWT_SECRET ?? DEV_JWT_SECRET,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  isDevLike,
  isProd: !isDevLike,
  // Guest sessions need no phone number. On by default only for local work; production must opt in (ALLOW_GUESTS=true).
  allowGuests: process.env.ALLOW_GUESTS ? process.env.ALLOW_GUESTS === 'true' : isDevLike,
  adminPhones: (process.env.ADMIN_PHONES ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  smsDriver: process.env.SMS_DRIVER ?? 'console',
  msg91AuthKey: process.env.MSG91_AUTH_KEY ?? '',
  msg91TemplateId: process.env.MSG91_TEMPLATE_ID ?? '',
  // Absolute origin used in share links and previews, e.g. https://spark.example. Falls back to the request's own host.
  publicOrigin: (process.env.PUBLIC_ORIGIN ?? '').replace(/\/$/, ''),
  // The Host Pro trial stays off until payments are connected. Set PRO_TRIAL=true to offer it.
  proTrialEnabled: process.env.PRO_TRIAL === 'true',
  geocoderUrl: process.env.GEOCODER_URL ?? 'https://nominatim.openstreetmap.org',
  geocoderUserAgent: process.env.GEOCODER_USER_AGENT ?? 'Spark/1.0 (set GEOCODER_USER_AGENT with a contact)',
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? '',
  vapidSubject: process.env.VAPID_SUBJECT ?? 'mailto:admin@example.com',
  // Razorpay for Host Pro. Without the keys, checkout says payments are not set up yet.
  // Walking routes come from an OSRM server. The public one only has driving routes; point this at your own walking server.
  walkRouterUrl: (process.env.WALK_ROUTER_URL ?? 'https://router.project-osrm.org').replace(/\/$/, ''),
  walkRouterProfile: process.env.WALK_ROUTER_PROFILE ?? 'foot',
  razorpayKeyId: process.env.RAZORPAY_KEY_ID ?? '',
  razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET ?? '',
  razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? '',
  // Host Pro price in paise (100 paise = ₹1), for one 30-day period.
  proPricePaise: Number(process.env.PRO_PRICE_PAISE ?? 29900),
};
