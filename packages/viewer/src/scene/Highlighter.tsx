import { useEffect, useState } from 'react';
import type * as THREE from 'three';
import { EffectComposer, Outline } from '@react-three/postprocessing';
import { useThree } from '@react-three/fiber';
import { useSceneApi } from './context.js';
import { useViewerStore, useViewerStoreApi } from '../store.js';

/**
 * 선택·호버 외곽선 (계획서 4.2 Highlighter, 기획서 "강조 표현").
 * 선택: 브랜드 파랑 외곽선 + 약한 발광. 호버: 얇은 회색. 두 패스만 쓴다.
 */

const SELECT_COLOR = 0x2563eb;
const HOVER_COLOR = 0x64748b;

export function Highlighter() {
  const api = useSceneApi();
  const store = useViewerStoreApi();
  const selectedNodeId = useViewerStore((s) => s.selectedNodeId);
  const hoverNodeId = useViewerStore((s) => s.hoverNodeId);
  const sceneVersion = useViewerStore((s) => s.sceneVersion);
  const lowLoaded = useViewerStore((s) => s.loading.low === 'done');
  const invalidate = useThree((s) => s.invalidate);
  const [selected, setSelected] = useState<THREE.Object3D[]>([]);
  const [hovered, setHovered] = useState<THREE.Object3D[]>([]);

  useEffect(() => {
    const sel = selectedNodeId ? api.registry.meshesUnder(selectedNodeId) : [];
    const hov = hoverNodeId && hoverNodeId !== selectedNodeId ? api.registry.meshesUnder(hoverNodeId) : [];
    setSelected(sel);
    setHovered(hov);
    invalidate();
  }, [api, selectedNodeId, hoverNodeId, sceneVersion, lowLoaded, invalidate, store]);

  return (
    <EffectComposer multisampling={0} autoClear={false} enabled>
      <Outline
        selection={selected}
        visibleEdgeColor={SELECT_COLOR}
        hiddenEdgeColor={SELECT_COLOR}
        edgeStrength={5}
        pulseSpeed={0}
        blur
        xRay
        width={1024}
      />
      <Outline
        selection={hovered}
        visibleEdgeColor={HOVER_COLOR}
        hiddenEdgeColor={HOVER_COLOR}
        edgeStrength={2.5}
        pulseSpeed={0}
        xRay={false}
        width={1024}
      />
    </EffectComposer>
  );
}
