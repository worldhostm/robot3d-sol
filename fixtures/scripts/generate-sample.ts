/**
 * 0단계 샘플 자산 생성기 (계획서 부록 C, ADR-0001).
 *
 * 출력 (fixtures/sample-arm/):
 *   low.glb                 전체 모델 기본 LOD (Meshopt 압축, 목표 ≤ 2 MB)
 *   hi/{topNodeId}.glb      상위 어셈블리별 고해상도
 *   manifest.json           계획서 7.2 매니페스트 (shared 스키마로 검증)
 *   status.json             실물 상태 요약 (shared computeRemainingLife로 계산)
 *   catalog.json            부품 카탈로그(정격 수명 포함, apps/api 시드 입력)
 *   README.md               통계
 *
 * GLB 규칙 (계획서 8.4): 노드 extras.nodeId, 노드 이름 = CAD 이름, 재질은 색상 기준 공유.
 * 좌표: 루트 노드 scale 0.001(mm → m). 자식 노드 translation은 mm.
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, NodeIO, type Material, type Node } from '@gltf-transform/core';
import { EXTMeshGPUInstancing, EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import {
  Manifest,
  UnitStatus,
  computeRemainingLife,
  type BBox,
  type ManifestNode,
  type NodeUnitStatus,
} from '@robolens/shared';
import { bounds, triangleCount, type Geo } from './geometry.js';
import { MATERIALS, PARTS, ROBOT, type AssemblyDef, type MaterialKey, type NodeDef } from './robot-def.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'sample-arm');
const LOW_DETAIL = 1.8;
const HI_DETAIL = 3.5;

// ---------- 매니페스트 ----------

interface Built {
  nodes: ManifestNode[];
  /** nodeId → bbox (어셈블리는 자손 합집합) */
  bboxById: Map<string, BBox>;
}

function unionBBox(a: BBox | null, b: BBox): BBox {
  if (!a) return { min: [...b.min], max: [...b.max] };
  return {
    min: [Math.min(a.min[0], b.min[0]), Math.min(a.min[1], b.min[1]), Math.min(a.min[2], b.min[2])],
    max: [Math.max(a.max[0], b.max[0]), Math.max(a.max[1], b.max[1]), Math.max(a.max[2], b.max[2])],
  };
}

function worldBBox(def: NodeDef, detail: number): BBox {
  if (def.kind === 'part') {
    const b = bounds(def.geo(detail));
    return {
      min: [b.min[0] + def.center[0], b.min[1] + def.center[1], b.min[2] + def.center[2]],
      max: [b.max[0] + def.center[0], b.max[1] + def.center[1], b.max[2] + def.center[2]],
    };
  }
  if (def.kind === 'fastener') {
    const b = bounds(def.geo(detail));
    let acc: BBox | null = null;
    for (const p of def.positions) {
      acc = unionBBox(acc, {
        min: [b.min[0] + p[0], b.min[1] + p[1], b.min[2] + p[2]],
        max: [b.max[0] + p[0], b.max[1] + p[1], b.max[2] + p[2]],
      });
    }
    return acc!;
  }
  let acc: BBox | null = null;
  for (const c of def.children) acc = unionBBox(acc, worldBBox(c, detail));
  return acc!;
}

function buildManifestNodes(root: AssemblyDef): Built {
  const nodes: ManifestNode[] = [];
  const bboxById = new Map<string, BBox>();
  const walk = (def: NodeDef, parentId: string | null, depth: number) => {
    const bbox = worldBBox(def, LOW_DETAIL);
    bboxById.set(def.id, bbox);
    const isTop = depth === 1;
    if (def.kind === 'assembly') {
      nodes.push({
        id: def.id,
        parentId,
        name: def.name,
        depth,
        selectable: depth > 0,
        isFastener: false,
        partNumber: null,
        explode: def.explode ?? null,
        assemblyOrder: def.assemblyOrder ?? null,
        bbox,
        hiAsset: isTop ? `hi/${def.id}.glb` : null,
      });
      for (const c of def.children) walk(c, def.id, depth + 1);
    } else if (def.kind === 'part') {
      nodes.push({
        id: def.id,
        parentId,
        name: def.name,
        depth,
        selectable: true,
        isFastener: false,
        partNumber: def.partNumber,
        explode: def.explode ?? null,
        assemblyOrder: def.assemblyOrder ?? null,
        bbox,
        hiAsset: null,
      });
    } else {
      nodes.push({
        id: def.id,
        parentId,
        name: def.name,
        depth,
        selectable: true,
        isFastener: true,
        partNumber: def.partNumber,
        explode: null,
        assemblyOrder: null,
        bbox,
        hiAsset: null,
      });
    }
  };
  walk(root, null, 0);
  return { nodes, bboxById };
}

// ---------- GLB ----------

interface GlbStats {
  triangles: number;
  meshes: number;
  nodes: number;
  bytes: number;
}

async function buildGlb(root: AssemblyDef, detail: number, onlyTopId: string | null, file: string): Promise<GlbStats> {
  const doc = new Document();
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  const instancing = doc.createExtension(EXTMeshGPUInstancing).setRequired(true);
  const buffer = doc.createBuffer('geometry');
  const scene = doc.createScene('Scene');

  const materials = new Map<MaterialKey, Material>();
  const material = (key: MaterialKey) => {
    let m = materials.get(key);
    if (!m) {
      const def = MATERIALS[key];
      m = doc
        .createMaterial(key)
        .setBaseColorFactor(def.color)
        .setMetallicFactor(def.metallic)
        .setRoughnessFactor(def.roughness);
      materials.set(key, m);
    }
    return m;
  };

  let triangles = 0;
  let meshes = 0;
  let nodeCount = 0;

  const meshFor = (name: string, geo: Geo, mat: MaterialKey) => {
    const pos = doc.createAccessor(`${name}_POSITION`).setType('VEC3').setArray(geo.positions).setBuffer(buffer);
    const nrm = doc.createAccessor(`${name}_NORMAL`).setType('VEC3').setArray(geo.normals).setBuffer(buffer);
    const idxArr = geo.positions.length / 3 < 65535 ? new Uint16Array(geo.indices) : geo.indices;
    const idx = doc.createAccessor(`${name}_INDICES`).setType('SCALAR').setArray(idxArr).setBuffer(buffer);
    const prim = doc
      .createPrimitive()
      .setAttribute('POSITION', pos)
      .setAttribute('NORMAL', nrm)
      .setIndices(idx)
      .setMaterial(material(mat));
    triangles += triangleCount(geo);
    meshes += 1;
    return doc.createMesh(name).addPrimitive(prim);
  };

  const makeNode = (def: NodeDef): Node => {
    nodeCount += 1;
    const node = doc.createNode(def.cadName).setExtras({ nodeId: def.id });
    if (def.kind === 'assembly') {
      for (const c of def.children) node.addChild(makeNode(c));
    } else if (def.kind === 'part') {
      node.setMesh(meshFor(def.cadName, def.geo(detail), def.material)).setTranslation(def.center);
    } else {
      // 인스턴싱 체결 부품: 노드 하나 + TRANSLATION 배열
      const geo = def.geo(detail);
      node.setMesh(meshFor(def.cadName, geo, 'steel'));
      const tr = new Float32Array(def.positions.length * 3);
      def.positions.forEach((p, i) => tr.set(p, i * 3));
      const batch = instancing.createInstancedMesh();
      batch.setAttribute(
        'TRANSLATION',
        doc.createAccessor(`${def.cadName}_T`).setType('VEC3').setArray(tr).setBuffer(buffer),
      );
      node.setExtension('EXT_mesh_gpu_instancing', batch);
    }
    return node;
  };

  const rootNode = doc.createNode(root.cadName).setExtras({ nodeId: root.id }).setScale([0.001, 0.001, 0.001]);
  nodeCount += 1;
  for (const top of root.children) {
    if (onlyTopId && top.id !== onlyTopId) continue;
    rootNode.addChild(makeNode(top));
  }
  scene.addChild(rootNode);

  await MeshoptEncoder.ready;
  await doc.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));

  const io = new NodeIO()
    .registerExtensions([KHRMeshQuantization, EXTMeshGPUInstancing, EXTMeshoptCompression])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const glb = await io.writeBinary(doc);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, glb);
  return { triangles, meshes, nodes: nodeCount, bytes: glb.byteLength };
}

// ---------- 실물 상태 ----------

const NOW = new Date('2026-12-09T09:00:00+09:00');
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

/** 시나리오: 그리퍼 액추에이터 잔여 8%(교체 필요), 핑거 패드 기간 초과, 감속기 일부 주의, 나머지 정상. */
const SCENARIO: Record<string, { usageFrac?: number; installedDaysAgo: number; rateFrac?: number; noUsage?: boolean }> = {
  'linear-actuator': { usageFrac: 0.92, installedDaysAgo: 700, rateFrac: 0.0012 },
  'guide-block': { usageFrac: 0.61, installedDaysAgo: 700, rateFrac: 0.0012 },
  'pad-left': { usageFrac: 0.3, installedDaysAgo: 196 },
  'pad-right': { usageFrac: 0.28, installedDaysAgo: 196 },
  'j1-reducer': { usageFrac: 0.45, installedDaysAgo: 900, rateFrac: 0.0005 },
  'j2-reducer': { usageFrac: 0.72, installedDaysAgo: 900, rateFrac: 0.0005 },
  'j4-reducer': { usageFrac: 0.1, installedDaysAgo: 900, rateFrac: 0.0005 },
  'j6-reducer': { usageFrac: 0.33, installedDaysAgo: 400, rateFrac: 0.0005 },
  'j1-motor': { usageFrac: 0.12, installedDaysAgo: 900, rateFrac: 0.0005 },
  'j2-motor': { usageFrac: 0.12, installedDaysAgo: 900, rateFrac: 0.0005 },
  'j4-motor': { usageFrac: 0.15, installedDaysAgo: 900, rateFrac: 0.0005 },
  'j5-motor': { usageFrac: 0.12, installedDaysAgo: 900, rateFrac: 0.0005 },
  'cable-harness': { noUsage: true, installedDaysAgo: 900 },
};

function buildStatus(nodes: ManifestNode[]): UnitStatus {
  const byNodeId: Record<string, NodeUnitStatus> = {};
  let serialNo = 300;
  for (const n of nodes) {
    if (!n.partNumber || n.isFastener) continue;
    const cat = PARTS[n.partNumber];
    if (!cat) continue;
    const sc = SCENARIO[n.id] ?? { installedDaysAgo: 900 };
    const installedAt = daysAgo(sc.installedDaysAgo);
    const manufacturedAt = daysAgo(sc.installedDaysAgo + 60);
    const serial = `SN-${String(24 - Math.floor(sc.installedDaysAgo / 365))}-${String(serialNo++).padStart(4, '0')}`;
    const latestUsage =
      cat.ratedLife && sc.usageFrac !== undefined && !sc.noUsage
        ? { value: Math.round(cat.ratedLife.value * sc.usageFrac), at: daysAgo(1) }
        : null;
    const usageRate30d = cat.ratedLife && sc.rateFrac ? cat.ratedLife.value * sc.rateFrac : null;
    const r = computeRemainingLife({
      ratedLife: cat.ratedLife,
      ratedDays: cat.ratedDays,
      latestUsage,
      installedAt,
      usageRate30d,
      now: NOW,
    });
    byNodeId[n.id] = {
      partUnitId: `pu_${n.id}`,
      serial,
      status: r.status,
      remainingPct: r.kind === 'measured' ? r.remainingPct : null,
      estimatedReplaceAt: r.kind === 'measured' ? iso(r.estimatedReplaceAt) : null,
      latestUsage: latestUsage ? { value: latestUsage.value, at: latestUsage.at.toISOString() } : null,
      installedAt: installedAt.toISOString(),
      manufacturedAt: manufacturedAt.toISOString(),
    };
  }
  return { robotUnitId: 'ru_demo_01', serial: 'RB6-2024-0017', computedAt: NOW.toISOString(), byNodeId };
}

// ---------- main ----------

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });

  const { nodes } = buildManifestNodes(ROBOT);
  const parts: Manifest['parts'] = {};
  for (const n of nodes) {
    if (n.partNumber && PARTS[n.partNumber]) {
      const cat = PARTS[n.partNumber]!;
      parts[n.partNumber] = {
        name: cat.name,
        category: cat.category,
        summary: cat.summary,
        maker: cat.maker,
        keySpecs: cat.keySpecs,
        thumbUrl: cat.thumbUrl,
        docCount: cat.docCount,
      };
    }
  }
  const manifest: Manifest = {
    schemaVersion: 1,
    robot: { slug: 'rl-6ax-20', name: ROBOT.name, maker: 'RL로보틱스', versionId: 'mv_demo_01', version: 1, thumbUrl: null },
    units: 'mm',
    nodes,
    parts,
  };
  Manifest.parse(manifest);
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));

  const status = buildStatus(nodes);
  UnitStatus.parse(status);
  await writeFile(path.join(OUT, 'status.json'), JSON.stringify(status, null, 2));
  // API 시드용 카탈로그(정격 수명 포함)
  await writeFile(path.join(OUT, 'catalog.json'), JSON.stringify(PARTS, null, 2));

  const low = await buildGlb(ROBOT, LOW_DETAIL, null, path.join(OUT, 'low.glb'));
  const his: Array<{ id: string } & GlbStats> = [];
  for (const top of ROBOT.children) {
    const s = await buildGlb(ROBOT, HI_DETAIL, top.id, path.join(OUT, 'hi', `${top.id}.glb`));
    his.push({ id: top.id, ...s });
  }

  const mb = (b: number) => (b / 1_048_576).toFixed(2);
  const lines = [
    '# sample-arm (생성물, 커밋하지 않음)',
    '',
    `생성: ${new Date().toISOString()} · \`pnpm fixtures\``,
    '',
    '| 파일 | 삼각형 | 메시 | 노드 | 용량 |',
    '| --- | --- | --- | --- | --- |',
    `| low.glb | ${low.triangles.toLocaleString()} | ${low.meshes} | ${low.nodes} | ${mb(low.bytes)} MB |`,
    ...his.map((h) => `| hi/${h.id}.glb | ${h.triangles.toLocaleString()} | ${h.meshes} | ${h.nodes} | ${mb(h.bytes)} MB |`),
    '',
    `매니페스트 노드 ${nodes.length}개, 부품 모델 ${Object.keys(parts).length}종, 실물 상태 ${Object.keys(status.byNodeId).length}건`,
    '',
    '성능 게이트(계획서 9장): low.glb ≤ 2 MB, 삼각형 ≤ 300,000, hi 합계 ≤ 8 MB',
  ];
  await writeFile(path.join(OUT, 'README.md'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));

  const hiTotal = his.reduce((a, h) => a + h.bytes, 0);
  if (low.bytes > 2 * 1_048_576) throw new Error(`low.glb ${mb(low.bytes)} MB > 2 MB`);
  if (low.triangles > 300_000) throw new Error(`low.glb triangles ${low.triangles} > 300k`);
  if (hiTotal > 8 * 1_048_576) throw new Error(`hi total ${mb(hiTotal)} MB > 8 MB`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
