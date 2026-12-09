import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Harness, auth, type Session } from './harness';

const h = new Harness();
let admin: Session;
let outsider: Session;
let platform: Session;
let orgId: string;
beforeAll(async () => {
  await h.start();
  await h.reset();
  admin = await h.signup();
  outsider = await h.signup();
  platform = await h.platformAdmin();
  orgId = (await h.createOrg(admin, 'rbac-org')).id;
});
afterAll(() => h.stop());

describe('rbac', () => {
  it('non-member sees 404 (not 403) for org routes', async () => {
    const res = await h.http.get(`/api/v1/orgs/${orgId}`).set(auth(outsider)).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    await h.http.get(`/api/v1/orgs/${orgId}/members`).set(auth(outsider)).expect(404);
    await h.http.patch(`/api/v1/orgs/${orgId}/settings`).set(auth(outsider)).send({ name: 'x' }).expect(404);
    await h.http.get('/api/v1/orgs/not-a-uuid').set(auth(outsider)).expect(404);
  });

  it('role ladder: VIEWER < MAINTAINER < ORG_ADMIN', async () => {
    const viewer = await h.signup();
    const maint = await h.signup();
    await h.addMember(admin, orgId, viewer, 'VIEWER');
    await h.addMember(admin, orgId, maint, 'MAINTAINER');
    await h.http.get(`/api/v1/orgs/${orgId}`).set(auth(viewer)).expect(200);
    await h.http.get(`/api/v1/orgs/${orgId}/invites`).set(auth(viewer)).expect(403);
    await h.http.get(`/api/v1/orgs/${orgId}/invites`).set(auth(maint)).expect(403);
    await h.http.post(`/api/v1/orgs/${orgId}/api-keys`).set(auth(maint)).send({ label: 'x' }).expect(403);
    await h.http.get(`/api/v1/orgs/${orgId}/invites`).set(auth(admin)).expect(200);
  });

  it('platform admin: read-only access to any org, audited; writes still 404', async () => {
    const res = await h.http.get(`/api/v1/orgs/${orgId}`).set(auth(platform)).expect(200);
    expect(res.body.id).toBe(orgId);
    const log = await h.prisma.auditLog.findFirst({ where: { action: 'platform_admin.read', orgId, actorId: platform.user.id } });
    expect(log).not.toBeNull();
    await h.http.patch(`/api/v1/orgs/${orgId}/settings`).set(auth(platform)).send({ name: 'x' }).expect(404);
  });

  it('/admin requires platform admin: anon 401, member 403, platform admin 200', async () => {
    const anon = await h.http.get('/api/v1/admin/parts').expect(401);
    expect(anon.body.error.code).toBe('AUTH_REQUIRED');
    const forb = await h.http.get('/api/v1/admin/parts').set(auth(admin)).expect(403);
    expect(forb.body.error.code).toBe('FORBIDDEN');
    await h.http.post('/api/v1/admin/categories').set(auth(admin)).send({ name: 'x' }).expect(403);
    const ok = await h.http.get('/api/v1/admin/parts').set(auth(platform)).expect(200);
    expect(ok.body).toEqual({ data: [], meta: { nextCursor: null } });
  });

  it('platform-admin-only file kinds are rejected for org users', async () => {
    const res = await h.http.post('/api/v1/files/presign').set(auth(admin)).send({ kind: 'PART_DOCUMENT', fileName: 'a.pdf', contentType: 'application/pdf', sizeBytes: 1000 }).expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    const ok = await h.http.post('/api/v1/files/presign').set(auth(admin)).send({ kind: 'MAINTENANCE_PHOTO', fileName: 'p.jpg', contentType: 'image/jpeg', sizeBytes: 1000 }).expect(201);
    expect(ok.body.key).toMatch(/^maint\//);
    expect(ok.body.method).toBe('PUT');
  });
});
