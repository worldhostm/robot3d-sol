import { z } from 'zod';

const bool = z.union([z.boolean(), z.string()]).transform((v) => (typeof v === 'boolean' ? v : v === 'true' || v === '1'));

export const envSchema = z
  .object({
    APP_ENV: z.enum(['local', 'test', 'staging', 'production']).default('local'),
    PORT: z.coerce.number().int().default(4100),
    TZ: z.string().default('UTC'),
    DATABASE_URL: z.string().min(1),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL: z.string().default('14d'),
    WEB_ORIGIN: z.string().default('http://localhost:3100'),
    WEB_BASE_URL: z.string().default('http://localhost:3100'),
    R2_ACCOUNT_ID: z.string().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),
    R2_BUCKET: z.string().optional(),
    CDN_BASE_URL: z.string().optional(),
    SIGNED_URL_TTL_SEC: z.coerce.number().int().min(60).max(86_400).default(900),
    MAIL_PROVIDER: z.enum(['console', 'resend']).default('console'),
    RESEND_API_KEY: z.string().optional(),
    MAIL_FROM: z.string().default('RoboLens <no-reply@robolens.local>'),
    SENTRY_DSN: z.string().optional(),
    SEED_ADMIN_EMAIL: z.string().optional(),
    SEED_ADMIN_PASSWORD: z.string().optional(),
    JOBS_ENABLED: bool.default(true),
  })
  .superRefine((env, ctx) => {
    // 11장: production에서 개발 어댑터가 설정되면 서버 시작을 실패시킨다.
    if (env.APP_ENV === 'production') {
      if (!env.R2_BUCKET) ctx.addIssue({ code: 'custom', path: ['R2_BUCKET'], message: 'stub storage is not allowed in production' });
      if (env.MAIL_PROVIDER === 'console') ctx.addIssue({ code: 'custom', path: ['MAIL_PROVIDER'], message: 'console mail is not allowed in production' });
      if (env.TZ !== 'UTC') ctx.addIssue({ code: 'custom', path: ['TZ'], message: 'server TZ must be UTC' });
    }
    if (env.MAIL_PROVIDER === 'resend' && !env.RESEND_API_KEY) ctx.addIssue({ code: 'custom', path: ['RESEND_API_KEY'], message: 'resend api key required' });
    if (env.R2_BUCKET && (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY)) {
      ctx.addIssue({ code: 'custom', path: ['R2_BUCKET'], message: 'R2 credentials required' });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
    throw new Error(`Invalid environment:\n  ${msg}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
