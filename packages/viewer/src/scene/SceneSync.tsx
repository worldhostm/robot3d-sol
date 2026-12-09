import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { computeDisplacements, guideLines } from '@robolens/shared';
import { useSceneApi } from './context.js';
import { MaterialManager } from './materials.js';
import { useViewerStoreApi } from '../store.js';

/**
 * 스토어 → 씬 동기화.
 * - 재질·가시성: sceneVersion이 바뀔 때만 재적용 (격리·숨김·오버레이·hi 스왑)
 * - 분해: 목표 t로 0.4초 easing 애니메이션, 매 프레임 노드 위치 = rest + 누적 변위
 * - 점선 가이드: 조립 위치 → 현재 위치 (루트 노드 아래 mm 좌표)
 */

const EXPLODE_ANIM_MS = 400;

export function SceneSync() {
  const api = useSceneApi();
  const store = useViewerStoreApi();
  const invalidate = useThree((s) => s.invalidate);
  const materials = useMemo(() => new MaterialManager(), []);
  const appliedVersion = useRef(-1);
  const anim = useRef({ current: 0, from: 0, to: 0, startedAt: 0, scope: null as string | null });
  const guides = useRef<THREE.LineSegments | null>(null);

  useEffect(() => () => materials.dispose(), [materials]);

  // sceneVersion 구독 → 다음 프레임 재적용
  useEffect(() => {
    const unsub = store.subscribe((s, prev) => {
      if (s.sceneVersion !== prev.sceneVersion || s.explode !== prev.explode || s.explodeScope !== prev.explodeScope) {
        invalidate();
      }
    });
    return unsub;
  }, [store, invalidate]);

  useFrame(() => {
    const s = store.getState();
    const { registry } = api;
    if (registry.nodes.size === 0) return;

    if (appliedVersion.current !== s.sceneVersion) {
      appliedVersion.current = s.sceneVersion;
      materials.apply(registry, s.index, {
        hiddenNodeIds: s.hiddenNodeIds,
        isolatedNodeId: s.isolatedNodeId,
        overlayOn: s.overlayOn,
        unitStatus: s.unitStatus,
      });
    }

    // 분해 애니메이션
    const a = anim.current;
    const now = performance.now();
    if (a.to !== s.explode || a.scope !== s.explodeScope) {
      a.from = a.current;
      a.to = s.explode;
      a.scope = s.explodeScope;
      a.startedAt = now;
    }
    const k = Math.min(1, (now - a.startedAt) / EXPLODE_ANIM_MS);
    const target = a.from + (a.to - a.from) * k;
    const settled = k >= 1;
    if (!settled) invalidate();
    if (Math.abs(target - a.current) > 1e-4 || !settled || appliedVersion.current === s.sceneVersion) {
      a.current = target;
      const disp = computeDisplacements(s.index, { t: a.current, scopeNodeId: a.scope });
      for (const n of registry.nodes.values()) {
        const d = disp.get(n.nodeId);
        if (d) n.object.position.set(n.restPosition.x + d[0], n.restPosition.y + d[1], n.restPosition.z + d[2]);
        else if (!n.object.position.equals(n.restPosition)) n.object.position.copy(n.restPosition);
      }
      updateGuides(disp);
    }
  });

  function updateGuides(disp: Map<string, [number, number, number]>) {
    const s = store.getState();
    const rootObj = api.registry.nodes.get(s.index.rootId)?.object;
    if (!rootObj) return;
    const lines = guideLines(s.index, disp).filter((l) => !s.hiddenNodeIds.has(l.nodeId));
    if (!guides.current) {
      const geom = new THREE.BufferGeometry();
      const mat = new THREE.LineDashedMaterial({ color: 0x2563eb, dashSize: 18, gapSize: 12, transparent: true, opacity: 0.8 });
      const seg = new THREE.LineSegments(geom, mat);
      seg.name = 'explode-guides';
      seg.frustumCulled = false;
      seg.raycast = () => undefined; // 클릭 대상에서 제외
      guides.current = seg;
    }
    const seg = guides.current;
    if (seg.parent !== rootObj) rootObj.add(seg);
    if (lines.length === 0) {
      seg.visible = false;
      return;
    }
    seg.visible = true;
    const arr = new Float32Array(lines.length * 6);
    lines.forEach((l, i) => {
      arr.set([...l.from, ...l.to], i * 6);
    });
    seg.geometry.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    seg.geometry.computeBoundingSphere();
    seg.computeLineDistances();
  }

  return null;
}
