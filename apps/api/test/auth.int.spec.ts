import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Harness, auth, cookieOf } from './harness';

const h = new Harness();
beforeAll(async () => {
  await h.start();
  await h.reset();
});
afterAll(() => h.stop());

describe('auth', () => {
  it('signup → me → duplicate email 409', async () => {
    const s = await h.signup({ name: '김보전' });
    expect(s.token).toBeTruthy();
    expect(s.cookie).toMatch(/^rl_refresh=/);
    const me = await h.http.get('/api/v1/me').set(auth(s)).expect(200);
    expect(me.body).toMatchObject({ email: s.user.email, name: '김보전', isPlatformAdmin: false, memberships: [] });
    expect(me.body.passwordHash).toBeUndefined();

    const dup = await h.http.post('/api/v1/auth/signup').send({ email: s.user.email, password: 'password-1234!', name: 'x' }).expect(409);
    expect(dup.body.error.code).toBe('EMAIL_TAKEN');
    expect(dup.body.requestId).toBeTruthy();
  });

  it('validation error envelope', async () => {
    const res = await h.http.post('/api/v1/auth/signup').send({ email: 'nope', password: 'short', name: '' }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION');
  });

  it('login wrong password → 401 INVALID_CREDENTIALS (same for unknown email)', async () => {
    const s = await h.signup();
    const a = await h.http.post('/api/v1/auth/login').send({ email: s.user.email, password: 'wrong-password-1' }).expect(401);
    const b = await h.http.post('/api/v1/auth/login').send({ email: 'ghost@test.local', password: 'wrong-password-1' }).expect(401);
    expect(a.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(b.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('refresh rotates the cookie; reusing the old one revokes the family', async () => {
    const s = await h.signup();
    const r1 = await h.http.post('/api/v1/auth/refresh').set('Cookie', s.cookie).expect(200);
    const c1 = cookieOf(r1);
    expect(c1).not.toBe(s.cookie);
    expect(r1.body.accessToken).toBeTruthy();

    // 이전 토큰 재사용 → 탈취 의심, 가족 전체 폐기
    await h.http.post('/api/v1/auth/refresh').set('Cookie', s.cookie).expect(401);
    await h.http.post('/api/v1/auth/refresh').set('Cookie', c1).expect(401);
  });

  it('refresh with foreign Origin → 403, without cookie → 401', async () => {
    const s = await h.signup();
    await h.http.post('/api/v1/auth/refresh').set('Cookie', s.cookie).set('Origin', 'https://evil.example').expect(403);
    await h.http.post('/api/v1/auth/refresh').expect(401);
  });

  it('logout clears cookie and revokes refresh', async () => {
    const s = await h.signup();
    const out = await h.http.post('/api/v1/auth/logout').set('Cookie', s.cookie).expect(204);
    expect(String(out.headers['set-cookie'])).toContain('rl_refresh=;');
    await h.http.post('/api/v1/auth/refresh').set('Cookie', s.cookie).expect(401);
  });

  it('protected route without token → 401 AUTH_REQUIRED, with garbage → 401', async () => {
    const a = await h.http.get('/api/v1/me').expect(401);
    expect(a.body.error.code).toBe('AUTH_REQUIRED');
    await h.http.get('/api/v1/me').set('Authorization', 'Bearer not-a-jwt').expect(401);
  });

  it('PATCH me updates name', async () => {
    const s = await h.signup();
    const res = await h.http.patch('/api/v1/me').set(auth(s)).send({ name: '새 이름' }).expect(200);
    expect(res.body.name).toBe('새 이름');
  });

  it('health is public and responses are no-store', async () => {
    const res = await h.http.get('/api/v1/health/live').expect(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.headers['x-request-id']).toBeTruthy();
  });
});
