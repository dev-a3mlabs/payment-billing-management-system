import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(5000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  SESSION_MAX_HOURS: z.coerce.number().int().positive().default(12),
  // A hop count (Railway: 1) or an Express preset such as 'loopback' (local, ngrok).
  TRUST_PROXY: z
    .string()
    .default('loopback')
    .transform((value) => (/^\d+$/.test(value) ? Number(value) : value)),
  FINGERPRINT_SECRET_API_KEY: z.string().min(1, 'FINGERPRINT_SECRET_API_KEY is required'),
  FINGERPRINT_REGION: z.enum(['global', 'eu', 'ap']).default('global'),
  CLOUDFLARE_SECRET_API_KEY: z.string().min(1, 'CLOUDFLARE_SECRET_API_KEY is required'),
  MFA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'MFA_ENCRYPTION_KEY must be 64 hex characters'),
  // Where the backend publishes (on Railway, the private network address).
  NTFY_BASE_URL: z.url('NTFY_BASE_URL must be a valid URL'),
  // Where phones subscribe; shown to the user, so no trailing slash.
  NTFY_PUBLIC_URL: z.url('NTFY_PUBLIC_URL must be a valid URL').transform((url) => url.replace(/\/+$/, '')),
  NTFY_ACCESS_TOKEN: z.string().min(1, 'NTFY_ACCESS_TOKEN is required'),
  // The frontend page a push opens when tapped.
  APP_URL: z.url('APP_URL must be a valid URL'),
  // Opens POST /api/v1/public/transactions without login, for local testing. Never turn on in production.
  DUMMY_PAYMENT_API_ENABLED: z.stringbool().default(false),
  TELEGRAM_BOT_TOKEN: z.string().min(1, 'TELEGRAM_BOT_TOKEN is required'),
  // The bot's @username without the @, e.g. paybilling_alerts_bot.
  TELEGRAM_BOT_USERNAME: z.string().regex(/^\w{5,32}$/, 'TELEGRAM_BOT_USERNAME must be the bot username without @'),
  // Telegram sends it back in a header on every webhook call; letters, digits, _ and - only.
  TELEGRAM_WEBHOOK_SECRET: z
    .string()
    .regex(/^[\w-]{32,256}$/, 'TELEGRAM_WEBHOOK_SECRET must be 32-256 letters, digits, _ or -'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', z.flattenError(parsed.error).fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
