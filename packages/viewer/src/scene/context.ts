import { createContext, useContext } from 'react';
import type * as THREE from 'three';
import type { NodeRegistry } from './registry';

/** Canvas 안팎이 공유하는 씬 API (레지스트리, 로드된 루트, 스크린샷). */
export interface SceneApi {
  registry: NodeRegistry;
  /** 로드된 GLB가 붙는 그룹 */
  rootGroup: THREE.Group;
  /** 현재 프레임을 PNG data URL로. 캔버스가 아직 없으면 null */
  screenshot: () => string | null;
  /** 모델 전체 월드 bbox (저해상도 로드 후) */
  modelBox: THREE.Box3 | null;
  /** 노드 bbox 중심의 화면(client) 좌표. 테스트·디버그용 */
  projectNode: (nodeId: string) => { x: number; y: number } | null;
}

export const SceneContext = createContext<SceneApi | null>(null);

export function useSceneApi(): SceneApi {
  const api = useContext(SceneContext);
  if (!api) throw new Error('SceneContext missing');
  return api;
}
