import { describe, expect, it } from 'vitest';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password';

describe('password', () => {
  it('해시·검증 왕복, 다른 비밀번호 거부', async () => {
    const h = await hashPassword('correct horse battery');
    expect(h.startsWith('scrypt$32768$8$1$')).toBe(true);
    expect(await verifyPassword('correct horse battery', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
  });
  it('같은 비밀번호도 솔트가 달라 해시가 다르다', async () => {
    expect(await hashPassword('x'.repeat(12))).not.toBe(await hashPassword('x'.repeat(12)));
  });
  it('손상된 형식·더미 해시는 false', async () => {
    expect(await verifyPassword('a', 'nope')).toBe(false);
    expect(await verifyPassword('a', DUMMY_HASH)).toBe(false);
  });
});
