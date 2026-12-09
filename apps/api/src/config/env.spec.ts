import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://x',
  JWT_ACCESS_SECRET: 'a'.repeat(40),
  JWT_REFRESH_SECRET: 'b'.repeat(40),
};

describe('env', () => {
  it('local 기본값', () => {
    const e = validateEnv(base);
    expect(e.PORT).toBe(4100);
    expect(e.MAIL_PROVIDER).toBe('console');
    expect(e.SIGNED_URL_TTL_SEC).toBe(900);
  });
  it('production에서 스텁 스토리지·콘솔 메일은 거부', () => {
    expect(() => validateEnv({ ...base, APP_ENV: 'production' })).toThrow(/R2_BUCKET|MAIL_PROVIDER/);
  });
  it('R2 버킷이 있으면 자격 증명 필수', () => {
    expect(() => validateEnv({ ...base, R2_BUCKET: 'b' })).toThrow(/R2 credentials/);
  });
});
