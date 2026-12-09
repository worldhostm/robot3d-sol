import * as THREE from 'three';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';

/**
 * 로드된 Object3D ↔ nodeId 양방향 맵 (계획서 4.2 NodeRegistry).
 * GLTFLoader는 glTF extras를 userData에 넣으므로 userData.nodeId로 노드를 찾는다.
 * extras.nodeId가 없는 메시는 가장 가까운 조상의 nodeId를 상속한다.
 */

let patched = false;
export function patchThreeForBvh() {
  if (patched) return;
  patched = true;
  // drei가 번들한 구버전 three-mesh-bvh의 모듈 보강과 타입이 충돌하므로 any로 할당한다
  const geomProto = THREE.BufferGeometry.prototype as any;
  geomProto.computeBoundsTree = computeBoundsTree;
  geomProto.disposeBoundsTree = disposeBoundsTree;
  (THREE.Mesh.prototype as any).raycast = acceleratedRaycast;
}

export interface RegisteredNode {
  nodeId: string;
  object: THREE.Object3D;
  /** 로드 직후 부모 좌표계 위치 (분해 변위의 기준) */
  restPosition: THREE.Vector3;
  meshes: THREE.Mesh[];
}

export class NodeRegistry {
  readonly nodes = new Map<string, RegisteredNode>();
  readonly meshToNode = new Map<THREE.Mesh, string>();
  /** raycast 대상 (모든 메시) */
  meshes: THREE.Mesh[] = [];

  /** root 아래 서브트리를 등록한다. 이미 있는 nodeId는 교체(hi-res 스왑). */
  register(root: THREE.Object3D) {
    const stack: Array<{ obj: THREE.Object3D; inherited: string | null }> = [{ obj: root, inherited: null }];
    while (stack.length) {
      const { obj, inherited } = stack.pop()!;
      const own = typeof obj.userData.nodeId === 'string' ? (obj.userData.nodeId as string) : null;
      const nodeId = own ?? inherited;
      if (own) {
        this.nodes.set(own, { nodeId: own, object: obj, restPosition: obj.position.clone(), meshes: [] });
      }
      if ((obj as THREE.Mesh).isMesh && nodeId) {
        const mesh = obj as THREE.Mesh;
        this.meshToNode.set(mesh, nodeId);
        this.nodes.get(nodeId)?.meshes.push(mesh);
        if (!mesh.geometry.boundsTree) mesh.geometry.computeBoundsTree();
        if (!mesh.userData.originalMaterial) mesh.userData.originalMaterial = mesh.material;
        mesh.userData.nodeId = nodeId;
      }
      for (const c of obj.children) stack.push({ obj: c, inherited: nodeId });
    }
    this.rebuildMeshList();
  }

  /** 서브트리를 등록 해제한다(hi-res 스왑 시 저해상도 제거). */
  unregister(root: THREE.Object3D) {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) this.meshToNode.delete(obj as THREE.Mesh);
      const id = obj.userData.nodeId as string | undefined;
      if (id && this.nodes.get(id)?.object === obj) this.nodes.delete(id);
    });
    this.rebuildMeshList();
  }

  private rebuildMeshList() {
    this.meshes = [...this.meshToNode.keys()];
  }

  nodeIdOf(obj: THREE.Object3D): string | null {
    return this.meshToNode.get(obj as THREE.Mesh) ?? null;
  }

  /** nodeId 아래(자손 포함)의 모든 메시 */
  meshesUnder(nodeId: string): THREE.Mesh[] {
    const n = this.nodes.get(nodeId);
    if (!n) return [];
    const out: THREE.Mesh[] = [];
    n.object.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && this.meshToNode.has(o as THREE.Mesh)) out.push(o as THREE.Mesh);
    });
    return out;
  }

  worldBox(nodeId: string, target = new THREE.Box3()): THREE.Box3 | null {
    const n = this.nodes.get(nodeId);
    if (!n) return null;
    target.makeEmpty();
    n.object.updateWorldMatrix(true, true);
    target.setFromObject(n.object, true);
    return target.isEmpty() ? null : target;
  }
}
