import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { resolveSelection } from '@robolens/shared';
import { useSceneApi } from './context.js';
import { useViewerStoreApi } from '../store.js';

/**
 * 포인터 입력 → 선택 (계획서 4.2 Picker, 기획서 "기본 조작").
 * R3F 이벤트 대신 캔버스에 직접 리스너를 붙여 BVH raycast 한 번으로 처리한다.
 * - 클릭: 드래그(5px·300ms) 아니면 선택 드릴다운. 빈 곳 클릭은 선택 해제
 * - 더블클릭: 첫 클릭으로 선택된 부품에 카메라 맞추기 (두 번째 클릭은 선택하지 않음)
 * - Alt+클릭: 상위 어셈블리 선택
 * - 길게 누르기(터치 500ms): 상위 선택
 * - 마우스 올리기: 클릭하면 선택될 노드를 외곽선 강조 + 툴팁
 */

const CLICK_MOVE_PX = 5;
const CLICK_MS = 300;
const DBLCLICK_MS = 300;
const LONG_PRESS_MS = 500;

export function Picker() {
  const api = useSceneApi();
  const store = useViewerStoreApi();
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const raycaster = useRef(new THREE.Raycaster());

  useEffect(() => {
    const el = gl.domElement;
    const ray = raycaster.current;
    ray.firstHitOnly = false;
    const ndc = new THREE.Vector2();

    const hitsAt = (clientX: number, clientY: number): string[] => {
      const rect = el.getBoundingClientRect();
      ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const visibleMeshes = api.registry.meshes.filter((m) => isVisibleChain(m));
      const inter = ray.intersectObjects(visibleMeshes, false);
      const ids: string[] = [];
      for (const i of inter) {
        const id = api.registry.nodeIdOf(i.object);
        if (id && !ids.includes(id)) ids.push(id);
        if (ids.length >= 8) break;
      }
      return ids;
    };

    let down: { x: number; y: number; t: number; type: string; id: number } | null = null;
    let lastClickAt = 0;
    let longPressTimer: ReturnType<typeof setTimeout> | null = null;
    let suppressClick = false;
    let hoverRaf = 0;
    let lastMove: PointerEvent | null = null;

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      down = { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType, id: e.pointerId };
      suppressClick = false;
      if (e.pointerType === 'touch') {
        longPressTimer = setTimeout(() => {
          longPressTimer = null;
          suppressClick = true;
          store.getState().selectParentOfCurrent();
          invalidate();
        }, LONG_PRESS_MS);
      }
    };

    const cancelLongPress = () => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_MOVE_PX) cancelLongPress();
      if (e.pointerType !== 'mouse') return;
      lastMove = e;
      if (!hoverRaf) {
        hoverRaf = requestAnimationFrame(() => {
          hoverRaf = 0;
          if (!lastMove) return;
          const s = store.getState();
          if (down) return; // 드래그 중에는 호버 갱신 안 함
          const hits = hitsAt(lastMove.clientX, lastMove.clientY).filter((id) => !s.hiddenNodeIds.has(id));
          const r = resolveSelection(s.index, hits, s.selectedNodeId, { includeFasteners: s.includeFasteners });
          const rect = el.getBoundingClientRect();
          const prev = s.hoverNodeId;
          s.setHover(r?.nodeId ?? null, r ? { x: lastMove.clientX - rect.left, y: lastMove.clientY - rect.top } : null);
          if (prev !== (r?.nodeId ?? null)) invalidate();
        });
      }
    };

    const onUp = (e: PointerEvent) => {
      cancelLongPress();
      if (!down || down.id !== e.pointerId) return;
      const d = down;
      down = null;
      if (suppressClick) return;
      const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      const dt = performance.now() - d.t;
      if (moved > CLICK_MOVE_PX || dt > CLICK_MS) return;

      const now = performance.now();
      const s = store.getState();
      if (now - lastClickAt < DBLCLICK_MS) {
        // 더블클릭: 첫 클릭으로 선택된 노드에 맞추기
        lastClickAt = 0;
        s.requestCamera({ kind: 'fit', nodeId: s.selectedNodeId });
        invalidate();
        return;
      }
      lastClickAt = now;
      const hits = hitsAt(e.clientX, e.clientY);
      if (hits.length === 0) {
        s.selectNode(null);
      } else {
        s.clickHits(hits, { alt: e.altKey });
      }
      invalidate();
    };

    const onLeave = () => {
      store.getState().setHover(null, null);
      invalidate();
    };

    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointercancel', cancelLongPress);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointercancel', cancelLongPress);
      if (hoverRaf) cancelAnimationFrame(hoverRaf);
      cancelLongPress();
    };
  }, [gl, camera, api, store, invalidate]);

  return null;
}

function isVisibleChain(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}
