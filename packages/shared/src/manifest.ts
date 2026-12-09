import { z } from 'zod';

/**
 * 뷰어가 GLB와 함께 받는 유일한 구조 데이터 (계획서 7.2).
 * 0단계 JSON 픽스처와 1단계 API 응답이 같은 스키마를 통과한다.
 */

export const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
export type Vec3 = z.infer<typeof Vec3>;

export const BBox = z.object({ min: Vec3, max: Vec3 });
export type BBox = z.infer<typeof BBox>;

export const ExplodeSpec = z.object({
  /** 부모 좌표계 기준 단위 벡터 */
  dir: Vec3,
  /** 완전 분해(t=1) 시 이동 거리 (mm) */
  distMm: z.number().nonnegative(),
});
export type ExplodeSpec = z.infer<typeof ExplodeSpec>;

export const ManifestNode = z.object({
  /** GLB extras.nodeId */
  id: z.string().min(1),
  parentId: z.string().min(1).nullable(),
  /** 표시 이름 (매핑된 부품명 우선, 없으면 cad_name) */
  name: z.string(),
  depth: z.number().int().nonnegative(),
  selectable: z.boolean(),
  isFastener: z.boolean(),
  /** 매핑 결과. 어셈블리 노드는 보통 null */
  partNumber: z.string().nullable(),
  explode: ExplodeSpec.nullable(),
  assemblyOrder: z.number().int().nullable(),
  bbox: BBox,
  /** 상위 어셈블리면 고해상도 GLB 키 */
  hiAsset: z.string().nullable(),
});
export type ManifestNode = z.infer<typeof ManifestNode>;

export const KeySpec = z.object({ label: z.string(), value: z.string(), unit: z.string() });
export type KeySpec = z.infer<typeof KeySpec>;

export const PartSummary = z.object({
  name: z.string(),
  category: z.array(z.string()),
  summary: z.string(),
  maker: z.string(),
  keySpecs: z.array(KeySpec).max(6),
  thumbUrl: z.string().nullable(),
  docCount: z.number().int().nonnegative(),
});
export type PartSummary = z.infer<typeof PartSummary>;

export const Manifest = z.object({
  schemaVersion: z.literal(1),
  robot: z.object({
    slug: z.string(),
    name: z.string(),
    maker: z.string(),
    versionId: z.string(),
    version: z.number().int().positive(),
    thumbUrl: z.string().nullable(),
  }),
  units: z.literal('mm'),
  nodes: z.array(ManifestNode).min(1),
  /** partNumber → 카탈로그 요약 */
  parts: z.record(z.string(), PartSummary),
});
export type Manifest = z.infer<typeof Manifest>;

/** 매니페스트를 조회용 인덱스로 바꾼다. 뷰어·API가 공통으로 사용. */
export interface ManifestIndex {
  manifest: Manifest;
  byId: ReadonlyMap<string, ManifestNode>;
  children: ReadonlyMap<string, readonly ManifestNode[]>;
  rootId: string;
  /** 루트 바로 아래 어셈블리 (선택 드릴다운의 첫 단위) */
  topLevelIds: readonly string[];
}

export function indexManifest(manifest: Manifest): ManifestIndex {
  const byId = new Map<string, ManifestNode>();
  const children = new Map<string, ManifestNode[]>();
  let rootId: string | null = null;
  for (const n of manifest.nodes) {
    if (byId.has(n.id)) throw new Error(`duplicate node id: ${n.id}`);
    byId.set(n.id, n);
  }
  for (const n of manifest.nodes) {
    if (n.parentId === null) {
      if (rootId !== null) throw new Error('manifest has more than one root');
      rootId = n.id;
      continue;
    }
    if (!byId.has(n.parentId)) throw new Error(`node ${n.id} has unknown parent ${n.parentId}`);
    const list = children.get(n.parentId) ?? [];
    list.push(n);
    children.set(n.parentId, list);
  }
  if (rootId === null) throw new Error('manifest has no root node');
  const topLevelIds = (children.get(rootId) ?? []).map((n) => n.id);
  return { manifest, byId, children, rootId, topLevelIds };
}

/** 루트에서 nodeId까지의 경로 (루트 포함, nodeId 포함). 모르는 id면 빈 배열. */
export function ancestorsOf(index: ManifestIndex, nodeId: string): ManifestNode[] {
  const path: ManifestNode[] = [];
  let cur = index.byId.get(nodeId);
  while (cur) {
    path.unshift(cur);
    cur = cur.parentId === null ? undefined : index.byId.get(cur.parentId);
  }
  return path;
}

/** nodeId의 모든 자손 id (자기 자신 제외). */
export function descendantIds(index: ManifestIndex, nodeId: string): string[] {
  const out: string[] = [];
  const stack = [...(index.children.get(nodeId) ?? [])];
  while (stack.length) {
    const n = stack.pop()!;
    out.push(n.id);
    const kids = index.children.get(n.id);
    if (kids) stack.push(...kids);
  }
  return out;
}

export function isAncestor(index: ManifestIndex, ancestorId: string, nodeId: string): boolean {
  let cur = index.byId.get(nodeId);
  while (cur && cur.parentId !== null) {
    if (cur.parentId === ancestorId) return true;
    cur = index.byId.get(cur.parentId);
  }
  return false;
}

/** 루트 바로 아래 조상. 루트 자신이나 모르는 id면 null. */
export function topLevelAncestor(index: ManifestIndex, nodeId: string): ManifestNode | null {
  const path = ancestorsOf(index, nodeId);
  return path.length >= 2 ? path[1]! : null;
}

export function bboxCenter(b: BBox): Vec3 {
  return [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
}

export function bboxMaxSide(b: BBox): number {
  return Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
}
