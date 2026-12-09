import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { SceneContext, type SceneApi } from './context';
import { ViewerStoreContext, type ViewerStore } from '../store';
import { ModelLoader } from './ModelLoader';
import { SceneSync } from './SceneSync';
import { Picker } from './Picker';
import { CameraRig } from './CameraRig';
import { Highlighter } from './Highlighter';
import { patchThreeForBvh } from './registry';
import type { ViewerAssets } from '../types';

/**
 * Canvas 루트 (계획서 4.2 SceneRoot).
 * frameloop="demand": 조작·애니메이션이 없을 때 GPU를 쉬게 한다(태블릿 발열·배터리).
 * 환경광은 네트워크 없이 Lightformer로 만든다(HDRI 프리셋 다운로드 금지 — 공장 내부망).
 */

export function SceneRoot({
  store,
  sceneApi,
  assets,
  viewOffsetY,
}: {
  store: ViewerStore;
  sceneApi: SceneApi;
  assets: ViewerAssets;
  viewOffsetY: number;
}) {
  patchThreeForBvh();
  return (
    <Canvas
      className="rl-canvas"
      frameloop="demand"
      dpr={[1, 2]}
      gl={{ antialias: true, powerPreference: 'high-performance', alpha: false, preserveDrawingBuffer: false }}
      camera={{ fov: 40, near: 0.01, far: 100, position: [2.5, 1.8, 2.5] }}
      onCreated={({ gl }) => {
        gl.setClearColor('#ffffff', 1);
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.0;
      }}
    >
      <ViewerStoreContext.Provider value={store}>
        <SceneContext.Provider value={sceneApi}>
          <ScreenshotBinder sceneApi={sceneApi} />
          <RootGroup sceneApi={sceneApi} />
          <Lights />
          <ModelLoader assets={assets} />
          <SceneSync />
          <Picker />
          <CameraRig viewOffsetY={viewOffsetY} />
          <Highlighter />
        </SceneContext.Provider>
      </ViewerStoreContext.Provider>
    </Canvas>
  );
}

function RootGroup({ sceneApi }: { sceneApi: SceneApi }) {
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    scene.add(sceneApi.rootGroup);
    return () => {
      scene.remove(sceneApi.rootGroup);
    };
  }, [scene, sceneApi.rootGroup]);
  return null;
}

function ScreenshotBinder({ sceneApi }: { sceneApi: SceneApi }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    sceneApi.screenshot = () => {
      gl.render(scene, camera);
      return gl.domElement.toDataURL('image/png');
    };
    sceneApi.projectNode = (nodeId) => {
      const box = sceneApi.registry.worldBox(nodeId);
      if (!box) return null;
      const v = box.getCenter(new THREE.Vector3()).project(camera);
      const rect = gl.domElement.getBoundingClientRect();
      return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
    };
    return () => {
      sceneApi.screenshot = () => null;
      sceneApi.projectNode = () => null;
    };
  }, [gl, scene, camera, sceneApi]);
  return null;
}

function Lights() {
  const forms = useMemo(
    () => [
      { position: [0, 5, 0] as [number, number, number], scale: [8, 8, 1] as [number, number, number], intensity: 2.2, rot: [-Math.PI / 2, 0, 0] as [number, number, number] },
      { position: [-5, 2, 3] as [number, number, number], scale: [4, 3, 1] as [number, number, number], intensity: 1.4, rot: [0, Math.PI / 3, 0] as [number, number, number] },
      { position: [5, 1.5, -3] as [number, number, number], scale: [4, 3, 1] as [number, number, number], intensity: 1.0, rot: [0, -Math.PI / 1.5, 0] as [number, number, number] },
    ],
    [],
  );
  return (
    <>
      <ambientLight intensity={0.25} />
      <directionalLight position={[3, 6, 4]} intensity={1.2} />
      <directionalLight position={[-4, 2, -3]} intensity={0.4} />
      <Environment resolution={256} frames={1} background={false}>
        <color attach="background" args={['#dfe3e8']} />
        {forms.map((f, i) => (
          <Lightformer key={i} form="rect" intensity={f.intensity} position={f.position} rotation={f.rot} scale={f.scale} />
        ))}
      </Environment>
    </>
  );
}
