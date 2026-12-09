/**
 * 개발·스테이징 시드 (계획서 13.2 S1).
 *  - 플랫폼 관리자 (SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD)
 *  - 데모 조직 demo-factory + ORG_ADMIN·MAINTAINER·VIEWER 계정 (비밀번호 demo-1234!!)
 *  - fixtures/sample-arm/{catalog,manifest,status}.json 기반 부품 26종·분류·로봇 모델·게시 버전·조립 노드·실물 1대
 * 멱등: 모두 upsert. 픽스처가 없으면 `pnpm fixtures` 로 먼저 생성한다.
 */
import 'dotenv/config';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient, type LifeBasis, type LifeStatus, type Prisma } from '@prisma/client';
import { hashPassword } from '../src/auth/password';

const prisma = new PrismaClient();
const FIXTURE_DIR = path.resolve(__dirname, '../../../fixtures/sample-arm');
const SEP = ' > ';

interface CatalogPart {
  name: string;
  category: string[];
  summary: string;
  maker: string;
  keySpecs: { label: string; value: string; unit: string }[];
  ratedLife: { basis: LifeBasis; value: number } | null;
  ratedDays: number | null;
}
interface ManifestNode {
  id: string;
  parentId: string | null;
  name: string;
  depth: number;
  selectable: boolean;
  isFastener: boolean;
  partNumber: string | null;
  explode: { dir: number[]; distMm: number } | null;
  assemblyOrder: number | null;
  bbox: { min: number[]; max: number[] };
  hiAsset: string | null;
}
interface Manifest {
  robot: { slug: string; name: string; maker: string; version: number };
  nodes: ManifestNode[];
}
interface StatusFile {
  serial: string;
  computedAt: string;
  byNodeId: Record<string, { serial: string; status: LifeStatus; remainingPct: number | null; estimatedReplaceAt: string | null; latestUsage: { value: number; at: string } | null; installedAt: string; manufacturedAt: string | null }>;
}

function readJson<T>(name: string): T {
  const file = path.join(FIXTURE_DIR, name);
  if (!existsSync(file)) throw new Error(`${file} 이 없어요. 먼저 \`pnpm fixtures\` 를 실행하세요`);
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

async function upsertUser(email: string, name: string, password: string, isPlatformAdmin = false) {
  const passwordHash = await hashPassword(password);
  return prisma.user.upsert({ where: { email }, create: { email, name, passwordHash, isPlatformAdmin }, update: { name, isPlatformAdmin } });
}

async function ensureCategory(names: string[]) {
  type Cat = { id: string; path: string; depth: number };
  let parent = null as Cat | null;
  for (const name of names) {
    const cur: Cat | null = parent;
    const parentId: string | null = cur ? cur.id : null;
    const existing: Cat | null = await prisma.partCategory.findFirst({ where: { parentId, name }, select: { id: true, path: true, depth: true } });
    parent = existing ?? (await prisma.partCategory.create({ data: { name, parentId, path: cur ? `${cur.path}${SEP}${name}` : name, depth: cur ? cur.depth + 1 : 0 }, select: { id: true, path: true, depth: true } }));
  }
  return parent;
}

/** 표시 라벨 → 범위 필터 키 (shared SPEC_NUM_KEYS). 매핑되지 않는 라벨은 specNums 에 넣지 않는다. */
const SPEC_KEY_BY_LABEL: Record<string, string> = {
  스트로크: 'stroke_mm',
  파지력: 'grip_n',
  무게: 'weight_kg',
  '정격 토크': 'torque_nm',
  '정격 출력': 'power_w',
  '정격 속도': 'speed_rpm',
  감속비: 'ratio',
  가반하중: 'payload_kg',
  리치: 'reach_mm',
};

/** keySpecs 중 숫자로 읽히는 항목을 specNums 로 변환 (범위 필터용) */
function toSpecNums(keySpecs: CatalogPart['keySpecs']) {
  const out: { key: string; value: number; unit: string }[] = [];
  for (const s of keySpecs) {
    const key = SPEC_KEY_BY_LABEL[s.label];
    const n = Number(s.value.replace(/,/g, ''));
    if (key && Number.isFinite(n) && s.unit && !out.some((o) => o.key === key)) out.push({ key, value: n, unit: s.unit });
  }
  return out;
}

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? 'admin@robolens.local';
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'admin-1234!!';
  const admin = await upsertUser(adminEmail, '플랫폼 관리자', adminPassword, true);
  console.log(`platform admin: ${admin.email}`);

  // ---- 데모 조직 ----
  const org = await prisma.org.upsert({ where: { slug: 'demo-factory' }, create: { slug: 'demo-factory', name: '데모 공장' }, update: {} });
  const demoUsers = [
    ['admin@demo.local', '데모 조직 관리자', 'ORG_ADMIN'],
    ['maint@demo.local', '데모 보전 담당', 'MAINTAINER'],
    ['viewer@demo.local', '데모 열람자', 'VIEWER'],
  ] as const;
  for (const [email, name, role] of demoUsers) {
    const u = await upsertUser(email, name, 'demo-1234!!');
    await prisma.orgMember.upsert({ where: { orgId_userId: { orgId: org.id, userId: u.id } }, create: { orgId: org.id, userId: u.id, role }, update: { role } });
  }
  console.log(`org: ${org.slug} (${demoUsers.length} members)`);

  // ---- 카탈로그 ----
  const catalog = readJson<Record<string, CatalogPart>>('catalog.json');
  const manifest = readJson<Manifest>('manifest.json');
  const status = readJson<StatusFile>('status.json');

  const partIdByNumber = new Map<string, string>();
  for (const [partNumber, p] of Object.entries(catalog)) {
    const category = p.category.length ? await ensureCategory(p.category) : null;
    const material = p.keySpecs.find((s) => s.label === '재질')?.value ?? '';
    const data = {
      name: p.name,
      categoryId: category?.id ?? null,
      maker: p.maker,
      summary: p.summary,
      keySpecs: p.keySpecs as unknown as Prisma.InputJsonValue,
      spec: Object.fromEntries(p.keySpecs.map((s) => [s.label, s.unit ? `${s.value} ${s.unit}` : s.value])) as Prisma.InputJsonValue,
      material,
      ratedLifeBasis: p.ratedLife?.basis ?? null,
      ratedLifeValue: p.ratedLife?.value ?? null,
      ratedDays: p.ratedDays,
      inspectInterval: p.ratedDays ? `${p.ratedDays}일` : '',
      visibility: 'PUBLIC' as const,
    };
    const row = await prisma.partModel.upsert({ where: { partNumber }, create: { partNumber, ...data }, update: data });
    await prisma.partSpecNum.deleteMany({ where: { partModelId: row.id } });
    const nums = toSpecNums(p.keySpecs);
    if (nums.length) await prisma.partSpecNum.createMany({ data: nums.map((n) => ({ partModelId: row.id, ...n })) });
    partIdByNumber.set(partNumber, row.id);
  }
  console.log(`parts: ${partIdByNumber.size}`);

  // ---- 로봇 모델 · 게시 버전 · 조립 노드 ----
  const robotCategory = await ensureCategory(['로봇', '6축 다관절']);
  const robot = await prisma.robotModel.upsert({
    where: { slug: manifest.robot.slug },
    create: { slug: manifest.robot.slug, name: manifest.robot.name, maker: manifest.robot.maker, categoryId: robotCategory?.id, summary: '가반하중 20kg 6축 다관절 로봇팔 (데모)', spec: { payloadKg: 20, reachMm: 1700, axes: 6 }, specNums: [{ key: 'payload_kg', value: 20, unit: 'kg' }, { key: 'reach_mm', value: 1700, unit: 'mm' }, { key: 'dof', value: 6, unit: '' }] },
    update: { name: manifest.robot.name, maker: manifest.robot.maker },
  });
  const version = await prisma.modelVersion.upsert({
    where: { robotModelId_version: { robotModelId: robot.id, version: manifest.robot.version } },
    create: { robotModelId: robot.id, version: manifest.robot.version, status: 'PUBLISHED', lowGlbKey: 'fixtures/sample-arm/low.glb', hiPrefix: 'fixtures/sample-arm/hi/', publishedAt: new Date(), polyCountLow: 190_590 },
    update: { status: 'PUBLISHED' },
  });
  await prisma.robotModel.update({ where: { id: robot.id }, data: { currentVersionId: version.id } });

  // 트리 순서(부모 먼저)로 노드 upsert
  const nodeDbId = new Map<string, string>();
  const nodePath = new Map<string, string>();
  const ordered = [...manifest.nodes].sort((a, b) => a.depth - b.depth);
  let sort = 0;
  for (const n of ordered) {
    const parentDbId = n.parentId ? nodeDbId.get(n.parentId) ?? null : null;
    const p = n.parentId ? `${nodePath.get(n.parentId)}.${n.id}` : `r.${n.id}`;
    const partModelId = n.partNumber ? partIdByNumber.get(n.partNumber) ?? null : null;
    const data = {
      parentId: parentDbId,
      path: p,
      depth: n.depth,
      name: n.name,
      cadName: n.name,
      partModelId,
      isFastener: n.isFastener,
      selectable: n.selectable,
      explodeDir: n.explode?.dir ?? [],
      explodeDistMm: n.explode?.distMm ?? null,
      assemblyOrder: n.assemblyOrder,
      bbox: n.bbox as unknown as Prisma.InputJsonValue,
      hiAsset: n.hiAsset,
      mappingSource: partModelId ? ('MIGRATED' as const) : null,
      sortOrder: sort++,
    };
    const row = await prisma.assemblyNode.upsert({ where: { modelVersionId_nodeId: { modelVersionId: version.id, nodeId: n.id } }, create: { modelVersionId: version.id, nodeId: n.id, ...data }, update: data });
    nodeDbId.set(n.id, row.id);
    nodePath.set(n.id, p);
  }
  console.log(`robot model: ${robot.slug} v${version.version} (${nodeDbId.size} nodes)`);

  // ---- 실물 로봇 1대 + 장착 부품 ----
  const unit = await prisma.robotUnit.upsert({
    where: { orgId_serial: { orgId: org.id, serial: status.serial } },
    create: { orgId: org.id, robotModelId: robot.id, serial: status.serial, publicCode: 'RL-DEMO-0017', line: 'A라인', cell: '셀 3', location: '2공장', installedAt: new Date('2024-06-22T00:00:00Z'), operatingHours: 9000 },
    update: {},
  });
  let partUnits = 0;
  for (const [nodeId, s] of Object.entries(status.byNodeId)) {
    const assemblyNodeId = nodeDbId.get(nodeId);
    const node = manifest.nodes.find((n) => n.id === nodeId);
    const partModelId = node?.partNumber ? partIdByNumber.get(node.partNumber) : undefined;
    if (!assemblyNodeId || !partModelId) continue;
    const existing = await prisma.partUnit.findFirst({ where: { robotUnitId: unit.id, assemblyNodeId, removedAt: null } });
    const data = {
      partModelId,
      serial: s.serial,
      manufacturedAt: s.manufacturedAt ? new Date(s.manufacturedAt) : null,
      installedAt: new Date(s.installedAt),
      latestUsage: s.latestUsage?.value ?? null,
      latestUsageAt: s.latestUsage ? new Date(s.latestUsage.at) : null,
      remainingPct: s.remainingPct,
      status: s.status,
      estimatedReplaceAt: s.estimatedReplaceAt ? new Date(s.estimatedReplaceAt) : null,
      computedAt: new Date(status.computedAt),
    };
    if (existing) await prisma.partUnit.update({ where: { id: existing.id }, data });
    else await prisma.partUnit.create({ data: { robotUnitId: unit.id, assemblyNodeId, ...data } });
    partUnits++;
  }
  console.log(`robot unit: ${unit.serial} (${partUnits} part units)`);
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
