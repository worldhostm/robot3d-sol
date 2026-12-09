import { ancestorsOf, type ManifestIndex, type ManifestNode } from './manifest.js';

/**
 * 선택 단위 드릴다운 (계획서 6.1).
 * 처음 클릭은 가장 큰 단위(루트 바로 아래 어셈블리), 선택된 어셈블리 안을 다시 클릭하면 한 단계 아래로 내려간다.
 */

export interface SelectionResult {
  nodeId: string;
  /** 루트 제외, 선택 노드 포함 경로 — 패널 브레드크럼용 */
  breadcrumb: ManifestNode[];
}

export interface ResolveOptions {
  /** 체결 부품을 선택 대상에 포함 (툴바 "체결 부품 포함") */
  includeFasteners: boolean;
}

function toResult(index: ManifestIndex, nodeId: string): SelectionResult {
  const path = ancestorsOf(index, nodeId);
  return { nodeId, breadcrumb: path.slice(1) };
}

/** 노드가 클릭 대상이 될 수 있는가 (체결 부품·비선택 노드 제외) */
export function isHittable(index: ManifestIndex, nodeId: string, opts: ResolveOptions): boolean {
  const n = index.byId.get(nodeId);
  if (!n) return false;
  if (!n.selectable) return false;
  if (n.isFastener && !opts.includeFasteners) return false;
  return true;
}

/**
 * 3D에서 메시를 클릭했을 때 선택할 노드를 정한다.
 * @param hits raycast 교차 순서대로의 nodeId 목록 (가까운 것부터). 체결 부품을 건너뛰기 위해 여러 개를 받는다.
 * @returns 선택 결과. 선택할 것이 없으면 null (선택 변화 없음).
 */
export function resolveSelection(
  index: ManifestIndex,
  hits: readonly string[],
  selectedNodeId: string | null,
  opts: ResolveOptions,
): SelectionResult | null {
  const hitId = hits.find((id) => isHittable(index, id, opts));
  if (!hitId) return null;

  const path = ancestorsOf(index, hitId); // [root, top, ..., hit]
  if (path.length < 2) return null; // 루트 자체를 클릭한 경우는 없음

  if (selectedNodeId === null) return toResult(index, path[1]!.id);

  const selIdx = path.findIndex((n) => n.id === selectedNodeId);
  // 현재 선택이 클릭 경로 밖이면 다시 가장 큰 단위부터
  if (selIdx === -1) return toResult(index, path[1]!.id);
  // 말단까지 내려와 있으면 유지
  if (selIdx === path.length - 1) return toResult(index, selectedNodeId);
  // 한 단계 아래
  return toResult(index, path[selIdx + 1]!.id);
}

/** 트리에서 직접 선택: 드릴다운 없이 해당 노드. 모르는 id면 null. */
export function selectDirect(index: ManifestIndex, nodeId: string): SelectionResult | null {
  if (!index.byId.has(nodeId)) return null;
  if (nodeId === index.rootId) return null;
  return toResult(index, nodeId);
}

/** Alt+클릭 / 길게 누르기 "상위 선택": 부모로 올라간다. 이미 최상위면 그대로. */
export function selectParent(index: ManifestIndex, selectedNodeId: string): SelectionResult | null {
  const n = index.byId.get(selectedNodeId);
  if (!n || n.parentId === null) return null;
  if (n.parentId === index.rootId) return toResult(index, selectedNodeId);
  return toResult(index, n.parentId);
}
