import {
  bboxCenter,
  bboxMaxSide,
  isAncestor,
  type ExplodeSpec,
  type ManifestIndex,
  type ManifestNode,
  type Vec3,
} from './manifest.js';

/**
 * 분해도 변환 (계획서 6.2).
 * 각 노드는 부모 좌표계 기준 방향·거리를 가지며, 자손은 조상의 변위를 누적해 함께 움직인다.
 * 여기서는 월드(모델) 좌표계가 부모 좌표계와 회전 없이 정렬되어 있다고 가정한다
 * (CAD 변환 단계에서 노드 변환을 메시에 굽고 노드는 평행이동만 남기는 것이 8.2 annotate의 규칙).
 */

export function easeInOutCubic(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export interface ExplodeState {
  /** 0(조립) ~ 1(완전 분해) */
  t: number;
  /** 부분 분해: 이 노드의 자손만 움직인다. null이면 전체 */
  scopeNodeId: string | null;
}

/** 한 노드가 자신의 explode 스펙으로 받는 변위 (조상 누적 제외) */
export function ownDisplacement(spec: ExplodeSpec | null, t: number): Vec3 {
  if (!spec || spec.distMm === 0) return [0, 0, 0];
  const e = easeInOutCubic(t) * spec.distMm;
  return [spec.dir[0] * e, spec.dir[1] * e, spec.dir[2] * e];
}

/**
 * 모든 노드의 누적 변위를 계산한다. 변위가 0인 노드는 맵에 넣지 않는다.
 * 비용은 O(노드 수)이며 매 프레임 호출해도 수백 노드에서는 무시할 수 있다.
 */
export function computeDisplacements(index: ManifestIndex, state: ExplodeState): Map<string, Vec3> {
  const out = new Map<string, Vec3>();
  if (state.t <= 0) return out;
  const scope = state.scopeNodeId;

  const walk = (node: ManifestNode, acc: Vec3, inScope: boolean) => {
    // scope가 지정되면 scope 자신은 움직이지 않고 그 자손만 움직인다
    const nowInScope = scope === null ? true : inScope || node.parentId === scope;
    const own: Vec3 =
      nowInScope && node.id !== index.rootId ? ownDisplacement(node.explode, state.t) : [0, 0, 0];
    const total: Vec3 = [acc[0] + own[0], acc[1] + own[1], acc[2] + own[2]];
    if (total[0] !== 0 || total[1] !== 0 || total[2] !== 0) out.set(node.id, total);
    for (const child of index.children.get(node.id) ?? []) walk(child, total, nowInScope);
  };
  const root = index.byId.get(index.rootId)!;
  walk(root, [0, 0, 0], false);
  return out;
}

/** 점선 가이드 한 개: 조립 위치 중심 → 현재(분해) 위치 중심 */
export interface GuideLine {
  nodeId: string;
  from: Vec3;
  to: Vec3;
}

/** 변위가 있는 노드 중 자기 자신의 explode 스펙이 있는 노드만 가이드를 그린다(자손은 부모 선을 따라감). */
export function guideLines(index: ManifestIndex, displacements: ReadonlyMap<string, Vec3>): GuideLine[] {
  const out: GuideLine[] = [];
  for (const [nodeId, d] of displacements) {
    const n = index.byId.get(nodeId);
    if (!n?.explode || n.explode.distMm === 0) continue;
    const c = bboxCenter(n.bbox);
    out.push({ nodeId, from: c, to: [c[0] + d[0], c[1] + d[1], c[2] + d[2]] });
  }
  return out;
}

/**
 * A-02에서 방향·거리를 정하지 않은 노드의 기본값:
 * 부모 bbox 중심 → 노드 bbox 중심 방향, 거리는 부모 bbox 최대 변의 0.6배.
 * 중심이 겹치면 +Y.
 */
export function defaultExplode(parent: ManifestNode, node: ManifestNode): ExplodeSpec {
  const pc = bboxCenter(parent.bbox);
  const nc = bboxCenter(node.bbox);
  let dir: Vec3 = [nc[0] - pc[0], nc[1] - pc[1], nc[2] - pc[2]];
  const len = Math.hypot(dir[0], dir[1], dir[2]);
  if (len < 1e-6) dir = [0, 1, 0];
  else dir = [dir[0] / len, dir[1] / len, dir[2] / len];
  return { dir, distMm: Math.round(bboxMaxSide(parent.bbox) * 0.6) };
}

/** scope가 유효한가: 선택 노드가 자손을 가진 어셈블리일 때만 부분 분해가 의미 있다 */
export function canScopeExplode(index: ManifestIndex, nodeId: string): boolean {
  return (index.children.get(nodeId)?.length ?? 0) > 0;
}

export { isAncestor };
