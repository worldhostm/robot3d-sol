import * as THREE from 'three';
import { ancestorsOf, type LifeStatus, type ManifestIndex, type UnitStatus } from '@robolens/shared';
import type { NodeRegistry } from './registry.js';

/**
 * 재질 관리 (계획서 4.2 Highlighter 격리 · 6.3 상태 오버레이).
 * 메시마다 재질을 복제하지 않고 공유 재질 3종(고스트·주의·교체 필요)으로 교체한다.
 * 원래 재질은 userData.originalMaterial에 보관한다.
 */

export const STATUS_COLORS: Record<Exclude<LifeStatus, 'OK' | 'UNKNOWN'>, number> = {
  WARN: 0xf59e0b,
  REPLACE: 0xdc2626,
};

export class MaterialManager {
  readonly ghost = new THREE.MeshStandardMaterial({
    color: 0x9aa3ad,
    transparent: true,
    opacity: 0.15,
    depthWrite: false,
    metalness: 0.2,
    roughness: 0.7,
  });
  readonly warn = new THREE.MeshStandardMaterial({ color: STATUS_COLORS.WARN, metalness: 0.3, roughness: 0.5 });
  readonly replace = new THREE.MeshStandardMaterial({
    color: STATUS_COLORS.REPLACE,
    metalness: 0.3,
    roughness: 0.5,
    emissive: new THREE.Color(0x7f1d1d),
    emissiveIntensity: 0.25,
  });

  apply(
    registry: NodeRegistry,
    index: ManifestIndex,
    opts: {
      hiddenNodeIds: ReadonlySet<string>;
      isolatedNodeId: string | null;
      overlayOn: boolean;
      unitStatus: UnitStatus | null;
    },
  ) {
    // 1) 가시성: 숨긴 노드(와 그 자손)는 노드 객체 자체를 숨긴다
    for (const n of registry.nodes.values()) {
      const hidden = ancestorsOf(index, n.nodeId).some((a) => opts.hiddenNodeIds.has(a.id));
      if (n.object.visible === hidden) n.object.visible = !hidden;
    }

    // 2) 재질
    const isolatedSet = opts.isolatedNodeId ? new Set(underIds(index, opts.isolatedNodeId)) : null;
    for (const mesh of registry.meshes) {
      const nodeId = mesh.userData.nodeId as string;
      const original = mesh.userData.originalMaterial as THREE.Material;
      let next: THREE.Material = original;
      if (isolatedSet && !isolatedSet.has(nodeId)) {
        next = this.ghost;
      } else if (opts.overlayOn && opts.unitStatus && !(mesh as THREE.InstancedMesh).isInstancedMesh) {
        const st = opts.unitStatus.byNodeId[nodeId]?.status;
        if (st === 'WARN') next = this.warn;
        else if (st === 'REPLACE') next = this.replace;
      }
      if (mesh.material !== next) mesh.material = next;
    }
  }

  dispose() {
    this.ghost.dispose();
    this.warn.dispose();
    this.replace.dispose();
  }
}

function underIds(index: ManifestIndex, nodeId: string): string[] {
  const out = [nodeId];
  const stack = [...(index.children.get(nodeId) ?? [])];
  while (stack.length) {
    const n = stack.pop()!;
    out.push(n.id);
    stack.push(...(index.children.get(n.id) ?? []));
  }
  return out;
}
