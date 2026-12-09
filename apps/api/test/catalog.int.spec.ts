import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Harness, auth, type Session } from './harness';

const h = new Harness();
let pa: Session;
let user: Session;
beforeAll(async () => {
  await h.start();
  await h.reset();
  pa = await h.platformAdmin();
  user = await h.signup();
});
afterAll(() => h.stop());

const part = (n: number, extra: Record<string, unknown> = {}) => ({
  partNumber: `TP-${String(n).padStart(3, '0')}`,
  name: `테스트 부품 ${n}`,
  maker: 'RL로보틱스',
  summary: `부품 ${n} 요약`,
  keySpecs: [{ label: '길이', value: String(100 + n), unit: 'mm' }],
  spec: { 길이: `${100 + n} mm`, 재질: 'S45C' },
  specNums: [{ key: 'stroke_mm', value: 100 + n, unit: 'mm' }],
  material: 'S45C',
  ratedLife: n % 3 === 0 ? { basis: 'CYCLES', value: 1_000_000 } : null,
  ...extra,
});

describe('catalog', () => {
  let rootId: string;
  let childId: string;

  it('categories: tree, rename cascades to descendant paths, delete guarded', async () => {
    const root = await h.http.post('/api/v1/admin/categories').set(auth(pa)).send({ name: '엔드이펙터' }).expect(201);
    rootId = root.body.id;
    const child = await h.http.post('/api/v1/admin/categories').set(auth(pa)).send({ name: '그리퍼', parentId: rootId }).expect(201);
    childId = child.body.id;
    const leaf = await h.http.post('/api/v1/admin/categories').set(auth(pa)).send({ name: '평행형', parentId: childId }).expect(201);
    expect(leaf.body.path).toBe('엔드이펙터 > 그리퍼 > 평행형');
    await h.http.post('/api/v1/admin/categories').set(auth(pa)).send({ name: '그리퍼', parentId: rootId }).expect(400);

    await h.http.patch(`/api/v1/admin/categories/${childId}`).set(auth(pa)).send({ name: '그립퍼' }).expect(200);
    const tree = await h.http.get('/api/v1/categories').expect(200);
    expect(tree.headers['cache-control']).toContain('public');
    const node = tree.body.find((c: { id: string }) => c.id === rootId);
    expect(node.children[0].path).toBe('엔드이펙터 > 그립퍼');
    expect(node.children[0].children[0].path).toBe('엔드이펙터 > 그립퍼 > 평행형');

    const blocked = await h.http.delete(`/api/v1/admin/categories/${rootId}`).set(auth(pa)).expect(400);
    expect(blocked.body.error.details.children).toBe(1);
    await h.http.delete(`/api/v1/admin/categories/${leaf.body.id}`).set(auth(pa)).expect(204);
  });

  it('S1 gate: register 60 parts, paginate and search', async () => {
    for (let i = 1; i <= 60; i++) {
      await h.http.post('/api/v1/admin/parts').set(auth(pa)).send(part(i, { categoryId: i % 2 ? childId : rootId })).expect(201);
    }
    const dup = await h.http.post('/api/v1/admin/parts').set(auth(pa)).send(part(1)).expect(409);
    const badKey = await h.http.post('/api/v1/admin/parts').set(auth(pa)).send(part(61, { specNums: [{ key: 'lengthMm', value: 1, unit: 'mm' }] })).expect(400);
    expect(badKey.body.error.details.issues[0].path).toBe('specNums.0.key');
    expect(dup.body.error.code).toBe('PART_NUMBER_TAKEN');

    const p1 = await h.http.get('/api/v1/admin/parts?limit=50').set(auth(pa)).expect(200);
    expect(p1.body.data).toHaveLength(50);
    expect(p1.body.meta.nextCursor).toBeTruthy();
    const p2 = await h.http.get(`/api/v1/admin/parts?limit=50&cursor=${p1.body.meta.nextCursor}`).set(auth(pa)).expect(200);
    expect(p2.body.data).toHaveLength(10);
    expect(p2.body.meta.nextCursor).toBeNull();
    expect(new Set([...p1.body.data, ...p2.body.data].map((p: { partNumber: string }) => p.partNumber)).size).toBe(60);

    const search = await h.http.get('/api/v1/admin/parts?search=tp-01').set(auth(pa)).expect(200);
    expect(search.body.data.map((p: { partNumber: string }) => p.partNumber)).toEqual(['TP-010', 'TP-011', 'TP-012', 'TP-013', 'TP-014', 'TP-015', 'TP-016', 'TP-017', 'TP-018', 'TP-019']);
    const byCat = await h.http.get(`/api/v1/admin/parts?categoryId=${rootId}&limit=100`).set(auth(pa)).expect(200);
    expect(byCat.body.data).toHaveLength(30);
    expect(byCat.body.data[0].category).toBe('엔드이펙터');
  });

  it('public detail by part number; patch; specNums replaced', async () => {
    const pub = await h.http.get('/api/v1/parts/TP-003').expect(200);
    expect(pub.body).toMatchObject({ partNumber: 'TP-003', name: '테스트 부품 3', ratedLife: { basis: 'CYCLES', value: 1_000_000 }, category: { id: childId, path: ['엔드이펙터', '그립퍼'] } });
    expect(pub.body.specNums).toEqual([{ key: 'stroke_mm', value: 103, unit: 'mm' }]);
    expect(pub.body.compatibleRobots).toEqual([]);

    await h.http.patch(`/api/v1/admin/parts/${pub.body.id}`).set(auth(pa)).send({ name: '바뀐 이름', specNums: [{ key: 'weight_kg', value: 1.5, unit: 'kg' }], ratedLife: null }).expect(200);
    const after = await h.http.get('/api/v1/parts/TP-003').expect(200);
    expect(after.body.name).toBe('바뀐 이름');
    expect(after.body.ratedLife).toBeNull();
    expect(after.body.specNums).toEqual([{ key: 'weight_kg', value: 1.5, unit: 'kg' }]);
    await h.http.get('/api/v1/parts/NOPE-1').expect(404);
    await h.http.patch(`/api/v1/admin/parts/${pub.body.id}`).set(auth(user)).send({ name: 'x' }).expect(403);
  });

  it('visibility ORG: hidden from anonymous and unrelated users, visible to platform admin', async () => {
    await h.http.post('/api/v1/admin/parts').set(auth(pa)).send(part(900, { visibility: 'ORG' })).expect(201);
    await h.http.get('/api/v1/parts/TP-900').expect(404);
    await h.http.get('/api/v1/parts/TP-900').set(auth(user)).expect(404);
    await h.http.get('/api/v1/parts/TP-900').set(auth(pa)).expect(200);
  });

  it('documents: presign (stub) → attach → signed url; private part doc hidden', async () => {
    const detail = await h.http.get('/api/v1/parts/TP-005').expect(200);
    const pre = await h.http.post('/api/v1/files/presign').set(auth(pa)).send({ kind: 'PART_DOCUMENT', fileName: 'TP-005 datasheet.pdf', contentType: 'application/pdf', sizeBytes: 123_456 }).expect(201);
    expect(pre.body.key).toMatch(/^docs\/[0-9a-f-]{36}\/TP-005_datasheet\.pdf$/);
    expect(pre.body.publicUrl).toBeNull();
    const tooBig = await h.http.post('/api/v1/files/presign').set(auth(pa)).send({ kind: 'PART_DOCUMENT', fileName: 'x.pdf', contentType: 'application/pdf', sizeBytes: 999_000_000 }).expect(400);
    expect(tooBig.body.error.code).toBe('VALIDATION');

    const doc = await h.http.post(`/api/v1/admin/parts/${detail.body.id}/documents`).set(auth(pa)).send({ kind: 'DATASHEET', title: '데이터시트', fileKey: pre.body.key, pageCount: 12 }).expect(201);
    const withDoc = await h.http.get('/api/v1/parts/TP-005').expect(200);
    expect(withDoc.body.documents).toEqual([expect.objectContaining({ id: doc.body.id, kind: 'DATASHEET', title: '데이터시트', pageCount: 12 })]);
    expect(JSON.stringify(withDoc.body)).not.toContain(pre.body.key);

    const url = await h.http.get(`/api/v1/documents/${doc.body.id}/url`).expect(200);
    expect(url.body.url).toContain('__stub-download');
    expect(url.body.expiresInSec).toBe(900);

    await h.http.delete(`/api/v1/admin/parts/${detail.body.id}/documents/${doc.body.id}`).set(auth(pa)).expect(204);
    await h.http.get(`/api/v1/documents/${doc.body.id}/url`).expect(404);
  });

  it('robot models + compat: create, public list/detail, part ↔ robot compat, alternatives', async () => {
    const robot = await h.http.post('/api/v1/admin/models').set(auth(pa)).send({ slug: 'rl-6ax-20', name: 'RL-6AX-20', maker: 'RL로보틱스', summary: '6축', spec: { payloadKg: 20 }, specNums: [{ key: 'payload_kg', value: 20, unit: 'kg' }] }).expect(201);
    await h.http.post('/api/v1/admin/models').set(auth(pa)).send({ slug: 'rl-6ax-20', name: 'dup', maker: 'x' }).expect(409);
    await h.http.post('/api/v1/admin/models').set(auth(pa)).send({ slug: 'hidden-bot', name: '비공개', maker: 'x', visibility: 'ORG' }).expect(201);

    const list = await h.http.get('/api/v1/robot-models').expect(200);
    expect(list.body.map((r: { slug: string }) => r.slug)).toEqual(['rl-6ax-20']);
    const detail = await h.http.get('/api/v1/robot-models/rl-6ax-20').expect(200);
    expect(detail.body).toMatchObject({ slug: 'rl-6ax-20', currentVersion: null, category: null });
    await h.http.get('/api/v1/robot-models/hidden-bot').expect(404);
    await h.http.get('/api/v1/robot-models/hidden-bot').set(auth(pa)).expect(200);

    const p7 = await h.http.get('/api/v1/parts/TP-007').expect(200);
    const p8 = await h.http.get('/api/v1/parts/TP-008').expect(200);
    await h.http.post(`/api/v1/admin/parts/${p7.body.id}/compat`).set(auth(pa)).send({ targetType: 'ROBOT_MODEL', targetId: robot.body.id, relation: 'COMPATIBLE' }).expect(201);
    await h.http.post(`/api/v1/admin/parts/${p7.body.id}/compat`).set(auth(pa)).send({ targetType: 'PART_MODEL', targetId: p8.body.id, relation: 'ALTERNATIVE' }).expect(201);
    await h.http.post(`/api/v1/admin/parts/${p7.body.id}/compat`).set(auth(pa)).send({ targetType: 'PART_MODEL', targetId: p7.body.id, relation: 'ALTERNATIVE' }).expect(400);

    const after = await h.http.get('/api/v1/parts/TP-007').expect(200);
    expect(after.body.compatibleRobots).toEqual([expect.objectContaining({ slug: 'rl-6ax-20' })]);
    expect(after.body.alternatives).toEqual([expect.objectContaining({ partNumber: 'TP-008' })]);
    // 매핑된 버전이 없으니 robots 는 빈 배열
    const robots = await h.http.get('/api/v1/parts/TP-007/robots').expect(200);
    expect(robots.body).toEqual([]);
  });

  it('delete part: free part ok, audit logged', async () => {
    const p = await h.http.get('/api/v1/parts/TP-060').expect(200);
    await h.http.delete(`/api/v1/admin/parts/${p.body.id}`).set(auth(pa)).expect(204);
    await h.http.get('/api/v1/parts/TP-060').expect(404);
    const log = await h.prisma.auditLog.findFirst({ where: { action: 'part.delete', targetId: p.body.id } });
    expect(log?.actorId).toBe(pa.user.id);
  });
});
