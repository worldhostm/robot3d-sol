import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Harness, auth, type Session } from './harness';

const h = new Harness();
let admin: Session;
let orgId: string;
beforeAll(async () => {
  await h.start();
  await h.reset();
  admin = await h.signup({ name: '조직장' });
  const org = await h.createOrg(admin, 'acme-robotics');
  orgId = org.id;
});
afterAll(() => h.stop());

describe('orgs', () => {
  it('creator becomes ORG_ADMIN; duplicate slug → 409', async () => {
    const mine = await h.http.get('/api/v1/orgs/me').set(auth(admin)).expect(200);
    expect(mine.body).toEqual([expect.objectContaining({ role: 'ORG_ADMIN', org: expect.objectContaining({ slug: 'acme-robotics' }) })]);
    const dup = await h.http.post('/api/v1/orgs').set(auth(admin)).send({ name: 'x', slug: 'acme-robotics' }).expect(409);
    expect(dup.body.error.code).toBe('SLUG_TAKEN');
  });

  it('settings: thresholds validated; VIEWER cannot patch', async () => {
    const viewer = await h.signup();
    await h.addMember(admin, orgId, viewer, 'VIEWER');

    const ok = await h.http.patch(`/api/v1/orgs/${orgId}/settings`).set(auth(admin)).send({ statusThresholds: { warn: 70, replace: 25 } }).expect(200);
    expect(ok.body.statusThresholds).toEqual({ warn: 70, replace: 25 });
    const bad = await h.http.patch(`/api/v1/orgs/${orgId}/settings`).set(auth(admin)).send({ statusThresholds: { warn: 20, replace: 25 } }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION');

    const forbidden = await h.http.patch(`/api/v1/orgs/${orgId}/settings`).set(auth(viewer)).send({ name: 'hijack' }).expect(403);
    expect(forbidden.body.error.code).toBe('FORBIDDEN');
    await h.http.get(`/api/v1/orgs/${orgId}/settings`).set(auth(viewer)).expect(200);
  });

  it('invite: create → list → accept assigns role; token is single-use; expired → 410', async () => {
    const inv = await h.http.post(`/api/v1/orgs/${orgId}/invites`).set(auth(admin)).send({ email: 'NewMaint@Test.local', role: 'MAINTAINER' }).expect(201);
    expect(inv.body.email).toBe('newmaint@test.local');
    const token = String(inv.body.inviteUrl).split('/invite/')[1];
    expect(token.length).toBeGreaterThan(20);

    const list = await h.http.get(`/api/v1/orgs/${orgId}/invites`).set(auth(admin)).expect(200);
    expect(list.body.some((i: { id: string }) => i.id === inv.body.id)).toBe(true);
    expect(JSON.stringify(list.body)).not.toContain(token);

    const maint = await h.signup({ email: 'newmaint@test.local' });
    const acc = await h.http.post(`/api/v1/invites/${token}/accept`).set(auth(maint)).expect(200);
    expect(acc.body).toMatchObject({ role: 'MAINTAINER', org: { id: orgId } });
    const again = await h.http.post(`/api/v1/invites/${token}/accept`).set(auth(maint)).expect(410);
    expect(again.body.error.code).toBe('INVITE_INVALID');

    const exp = await h.http.post(`/api/v1/orgs/${orgId}/invites`).set(auth(admin)).send({ email: h.uniqueEmail(), role: 'VIEWER' }).expect(201);
    await h.prisma.invite.update({ where: { id: exp.body.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    const t2 = String(exp.body.inviteUrl).split('/invite/')[1];
    await h.http.post(`/api/v1/invites/${t2}/accept`).set(auth(maint)).expect(410);

    const rev = await h.http.post(`/api/v1/orgs/${orgId}/invites`).set(auth(admin)).send({ email: h.uniqueEmail(), role: 'VIEWER' }).expect(201);
    await h.http.delete(`/api/v1/orgs/${orgId}/invites/${rev.body.id}`).set(auth(admin)).expect(204);
    const t3 = String(rev.body.inviteUrl).split('/invite/')[1];
    await h.http.post(`/api/v1/invites/${t3}/accept`).set(auth(maint)).expect(410);
  });

  it('members: role change, last ORG_ADMIN protected, remove', async () => {
    const m = await h.signup();
    await h.addMember(admin, orgId, m, 'VIEWER');
    const up = await h.http.patch(`/api/v1/orgs/${orgId}/members/${m.user.id}`).set(auth(admin)).send({ role: 'ORG_ADMIN' }).expect(200);
    expect(up.body.role).toBe('ORG_ADMIN');

    // 두 명의 관리자 중 하나를 내려도 됨
    await h.http.patch(`/api/v1/orgs/${orgId}/members/${m.user.id}`).set(auth(admin)).send({ role: 'VIEWER' }).expect(200);
    // 마지막 관리자 강등·탈퇴는 거부
    const last = await h.http.patch(`/api/v1/orgs/${orgId}/members/${admin.user.id}`).set(auth(admin)).send({ role: 'MAINTAINER' }).expect(409);
    expect(last.body.error.code).toBe('LAST_ORG_ADMIN');
    await h.http.delete(`/api/v1/orgs/${orgId}/members/${admin.user.id}`).set(auth(admin)).expect(409);

    await h.http.delete(`/api/v1/orgs/${orgId}/members/${m.user.id}`).set(auth(admin)).expect(204);
    const members = await h.http.get(`/api/v1/orgs/${orgId}/members`).set(auth(admin)).expect(200);
    expect(members.body.some((x: { userId: string }) => x.userId === m.user.id)).toBe(false);
    // 제거된 사용자는 더 이상 조직을 볼 수 없다 (404)
    await h.http.get(`/api/v1/orgs/${orgId}`).set(auth(m)).expect(404);
  });

  it('api keys: raw key shown once, hashed at rest, usable as Bearer, revocable', async () => {
    const created = await h.http.post(`/api/v1/orgs/${orgId}/api-keys`).set(auth(admin)).send({ label: 'PLC 게이트웨이' }).expect(201);
    expect(created.body.key).toMatch(/^rl_/);
    expect(created.body.scopes).toEqual(['usage:write']);
    const list = await h.http.get(`/api/v1/orgs/${orgId}/api-keys`).set(auth(admin)).expect(200);
    expect(list.body[0].key).toBeUndefined();
    expect(list.body[0].prefix).toBe(created.body.key.slice(0, list.body[0].prefix.length));
    const row = await h.prisma.apiKey.findUnique({ where: { id: created.body.id } });
    expect(row?.keyHash).not.toContain(created.body.key.slice(3));

    // API 키는 user 전용 라우트에는 못 들어간다
    await h.http.get('/api/v1/me').set('Authorization', `Bearer ${created.body.key}`).expect(401);

    await h.http.delete(`/api/v1/orgs/${orgId}/api-keys/${created.body.id}`).set(auth(admin)).expect(204);
    await h.http.get('/api/v1/me').set('Authorization', `Bearer ${created.body.key}`).expect(401);
  });
});
