import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { useSceneApi } from './context';
import { useViewerStoreApi } from '../store';
import type { ViewerAssets } from '../types';

/**
 * 모델 로더 (계획서 4.2 ModelLoader).
 * low.glb를 먼저 올려 표시하고, 상위 어셈블리별 hi GLB를 순서대로 받아 서브트리를 통째로 교체한다.
 * Meshopt 디코더는 three 패키지 안의 모듈을 번들에 포함한다(공장 내부망 대비, CDN 미사용).
 */

function makeLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

function loadGltf(loader: GLTFLoader, url: string, onProgress?: (ratio: number) => void): Promise<GLTF> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      resolve,
      (ev) => {
        if (ev.total > 0 && onProgress) onProgress(ev.loaded / ev.total);
      },
      (err) => reject(err instanceof Error ? err : new Error(String(err))),
    );
  });
}

function disposeSubtree(obj: THREE.Object3D) {
  obj.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.disposeBoundsTree?.();
      m.geometry.dispose();
    }
  });
}

export function ModelLoader({ assets }: { assets: ViewerAssets }) {
  const api = useSceneApi();
  const store = useViewerStoreApi();
  const invalidate = useThree((s) => s.invalidate);
  const cancelled = useRef(false);

  useEffect(() => {
    cancelled.current = false;
    const loader = makeLoader();
    const { registry, rootGroup } = api;
    const s = store.getState();
    s.setLowLoading('loading', 0);

    (async () => {
      let lowScene: THREE.Group;
      try {
        const gltf = await loadGltf(loader, assets.low, (r) => store.getState().setLowLoading('loading', r));
        if (cancelled.current) return;
        lowScene = gltf.scene;
        rootGroup.add(lowScene);
        registry.register(lowScene);
        api.modelBox = new THREE.Box3().setFromObject(lowScene, true);
        store.getState().setLowLoading('done', 1);
        performance.mark?.('rl:low-loaded');
        store.getState().bumpScene();
        if (!store.getState().cameraRequest && !store.getState().hasInitialCamera) store.getState().requestCamera({ kind: 'reset' });
        invalidate();
      } catch (e) {
        if (cancelled.current) return;
        store.getState().setLowLoading('error');
        store.getState().setError(`3D 모델을 불러오지 못했습니다: ${(e as Error).message}`);
        return;
      }

      // 상위 어셈블리별 고해상도. 선택된 부품의 최상위 어셈블리를 먼저.
      const { index } = store.getState();
      const pending = new Set(index.topLevelIds.filter((id) => index.byId.get(id)?.hiAsset && assets.hi[id]));
      while (pending.size && !cancelled.current) {
        const sel = store.getState().selectedNodeId;
        const selTop = sel ? index.topLevelIds.find((t) => t === sel || isUnder(index, t, sel)) : null;
        const next = selTop && pending.has(selTop) ? selTop : [...pending][0]!;
        pending.delete(next);
        store.getState().setHiLoading(next, 'loading');
        try {
          const gltf = await loadGltf(loader, assets.hi[next]!);
          if (cancelled.current) return;
          let hiNode: THREE.Object3D | null = null;
          gltf.scene.traverse((o) => {
            if (!hiNode && o.userData.nodeId === next) hiNode = o;
          });
          const low = registry.nodes.get(next)?.object;
          if (!hiNode || !low || !low.parent) throw new Error(`hi asset for ${next} has no matching node`);
          const parent = low.parent;
          registry.unregister(low);
          parent.remove(low);
          disposeSubtree(low);
          parent.add(hiNode);
          registry.register(hiNode);
          store.getState().setHiLoading(next, 'done');
          store.getState().bumpScene();
          invalidate();
        } catch {
          if (cancelled.current) return;
          store.getState().setHiLoading(next, 'error');
        }
      }
    })();

    return () => {
      cancelled.current = true;
      for (const child of [...rootGroup.children]) {
        rootGroup.remove(child);
        disposeSubtree(child);
      }
      registry.nodes.clear();
      registry.meshToNode.clear();
      registry.meshes = [];
    };
    // assets 객체가 바뀔 때만 다시 로드
  }, [assets.low]);

  return null;
}

function isUnder(index: { byId: ReadonlyMap<string, { parentId: string | null }> }, ancestor: string, id: string) {
  let cur = index.byId.get(id);
  while (cur && cur.parentId !== null) {
    if (cur.parentId === ancestor) return true;
    cur = index.byId.get(cur.parentId);
  }
  return false;
}
