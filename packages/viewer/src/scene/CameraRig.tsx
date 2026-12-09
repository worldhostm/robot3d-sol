import { useEffect, useRef, type ComponentRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { useSceneApi } from './context.js';
import { useViewerStoreApi, type CameraRequest } from '../store.js';

/**
 * 카메라 (계획서 4.2 SceneRoot/CameraRig).
 * - OrbitControls(damping), 궤도 회전·이동·휠 확대
 * - cameraRequest: fit(선택 부품에 0.4초 맞추기) · reset(전체 ISO) · preset(정면/측면/윗면) · restore(URL)
 * - 변경 시 300ms 디바운스로 스토어 camera(mm) 갱신 → URL
 * - viewOffsetY: 모바일 하단 시트가 접혀 있을 때 모델 중심을 위로 보정
 */

const ANIM_MS = 400;
const ISO_DIR = new THREE.Vector3(1, 0.7, 1).normalize();
const PRESET_DIRS = {
  front: new THREE.Vector3(0, 0.08, 1).normalize(),
  side: new THREE.Vector3(1, 0.08, 0).normalize(),
  top: new THREE.Vector3(0.001, 1, 0.001).normalize(),
  iso: ISO_DIR,
};

export function CameraRig({ viewOffsetY = 0 }: { viewOffsetY?: number }) {
  const api = useSceneApi();
  const store = useViewerStoreApi();
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const anim = useRef<{ fromPos: THREE.Vector3; toPos: THREE.Vector3; fromTarget: THREE.Vector3; toTarget: THREE.Vector3; startedAt: number } | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 모바일 하단 시트 보정
  useEffect(() => {
    if (viewOffsetY > 0) {
      camera.setViewOffset(size.width, size.height, 0, -size.height * viewOffsetY * 0.5, size.width, size.height);
    } else {
      camera.clearViewOffset();
    }
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, viewOffsetY, invalidate]);

  const distanceFor = (box: THREE.Box3) => {
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const aspect = Math.max(0.5, camera.aspect);
    const vertical = sphere.radius / Math.sin(fov / 2);
    const horizontal = sphere.radius / Math.sin(Math.atan(Math.tan(fov / 2) * aspect));
    return Math.max(vertical, horizontal) * 1.15;
  };

  const startAnim = (toPos: THREE.Vector3, toTarget: THREE.Vector3, immediate = false) => {
    const ctl = controls.current;
    if (!ctl) return;
    if (immediate) {
      camera.position.copy(toPos);
      ctl.target.copy(toTarget);
      ctl.update();
      invalidate();
      return;
    }
    anim.current = {
      fromPos: camera.position.clone(),
      toPos,
      fromTarget: ctl.target.clone(),
      toTarget,
      startedAt: performance.now(),
    };
    invalidate();
  };

  const handle = (req: CameraRequest) => {
    const ctl = controls.current;
    if (!ctl) return false;
    if (req.kind === 'restore') {
      startAnim(
        new THREE.Vector3(...req.camera.position).multiplyScalar(0.001),
        new THREE.Vector3(...req.camera.target).multiplyScalar(0.001),
        true,
      );
      return true;
    }
    const box =
      req.kind === 'fit' && req.nodeId ? api.registry.worldBox(req.nodeId) ?? api.modelBox : api.modelBox;
    if (!box) return false; // 모델이 아직 없으면 보류
    const center = box.getCenter(new THREE.Vector3());
    const dist = distanceFor(box);
    let dir: THREE.Vector3;
    if (req.kind === 'reset') dir = ISO_DIR.clone();
    else if (req.kind === 'preset') dir = PRESET_DIRS[req.view].clone();
    else dir = camera.position.clone().sub(ctl.target).normalize();
    if (dir.lengthSq() < 1e-6) dir = ISO_DIR.clone();
    startAnim(center.clone().addScaledVector(dir, dist), center, req.kind === 'reset' && !api.registry.nodes.size);
    return true;
  };

  useEffect(() => {
    const unsub = store.subscribe((s) => {
      if (s.cameraRequest) {
        if (handle(s.cameraRequest)) s.requestCamera(null);
      }
    });
    const first = store.getState().cameraRequest;
    if (first && handle(first)) store.getState().requestCamera(null);
    return unsub;
  }, [store]);

  useFrame(() => {
    const a = anim.current;
    const ctl = controls.current;
    if (!a || !ctl) {
      // 모델 로드 전 보류된 요청 재시도
      const req = store.getState().cameraRequest;
      if (req && handle(req)) store.getState().requestCamera(null);
      return;
    }
    const k = Math.min(1, (performance.now() - a.startedAt) / ANIM_MS);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    camera.position.lerpVectors(a.fromPos, a.toPos, e);
    ctl.target.lerpVectors(a.fromTarget, a.toTarget, e);
    ctl.update();
    if (k >= 1) anim.current = null;
    else invalidate();
  });

  const onChange = () => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      const ctl = controls.current;
      if (!ctl) return;
      const p = camera.position;
      const t = ctl.target;
      store.getState().setCamera({
        position: [p.x * 1000, p.y * 1000, p.z * 1000],
        target: [t.x * 1000, t.y * 1000, t.z * 1000],
      });
    }, 300);
  };

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.12}
      rotateSpeed={0.8}
      zoomToCursor
      minDistance={0.05}
      maxDistance={50}
      mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      onChange={onChange}
    />
  );
}
