import { describe, expect, it } from 'vitest';
import type { Manifest, UnitStatus } from '@robolens/shared';
import { createViewerStore } from '../src/store.js';

function manifest(): Manifest {
  const base = {
    selectable: true,
    isFastener: false,
    partNumber: null,
    explode: null,
    assemblyOrder: null,
    bbox: { min: [0, 0, 0] as [number, number, number], max: [1, 1, 1] as [number, number, number] },
    hiAsset: null,
  };
  return {
    schemaVersion: 1,
    robot: { slug: 'r', name: 'R', maker: 'M', versionId: 'v1', version: 1, thumbUrl: null },
    units: 'mm',
    nodes: [
      { ...base, id: 'root', parentId: null, name: 'root', depth: 0, selectable: false },
      { ...base, id: 'j6', parentId: 'root', name: 'J6', depth: 1, explode: { dir: [0, 1, 0], distMm: 10 }, hiAsset: 'hi/j6.glb' },
      { ...base, id: 'gripper', parentId: 'j6', name: 'Gripper', depth: 2 },
      { ...base, id: 'jawL', parentId: 'gripper', name: 'Jaw L', depth: 3, partNumber: 'GP-86-JL' },
      { ...base, id: 'bolt', parentId: 'gripper', name: 'Bolt', depth: 3, isFastener: true, partNumber: 'M4' },
      { ...base, id: 'base', parentId: 'root', name: 'Base', depth: 1, partNumber: 'BASE' },
    ],
    parts: {},
  };
}

const unit: UnitStatus = {
  robotUnitId: 'u1',
  serial: 'S',
  computedAt: '2026-12-09T00:00:00Z',
  byNodeId: {
    jawL: {
      partUnitId: 'p',
      serial: 'SN',
      status: 'REPLACE',
      remainingPct: 8,
      estimatedReplaceAt: null,
      latestUsage: null,
      installedAt: null,
      manufacturedAt: null,
    },
  },
};

describe('viewer store', () => {
  it('클릭 드릴다운과 브레드크럼', () => {
    const s = createViewerStore({ manifest: manifest() });
    s.getState().clickHits(['jawL']);
    expect(s.getState().selectedNodeId).toBe('j6');
    expect(s.getState().explodeScope).toBe('j6'); // 어셈블리 선택 시 부분 분해 scope
    s.getState().clickHits(['jawL']);
    expect(s.getState().selectedNodeId).toBe('gripper');
    s.getState().clickHits(['bolt', 'jawL']); // 체결 부품은 건너뜀
    expect(s.getState().selectedNodeId).toBe('jawL');
    expect(s.getState().breadcrumb.map((n) => n.id)).toEqual(['j6', 'gripper', 'jawL']);
    expect(s.getState().explodeScope).toBeNull(); // 말단은 scope 없음
    s.getState().clickHits([], { alt: true });
    expect(s.getState().selectedNodeId).toBe('gripper');
  });

  it('숨긴 노드는 클릭 대상에서 빠진다', () => {
    const s = createViewerStore({ manifest: manifest() });
    s.getState().toggleHidden('j6');
    s.getState().clickHits(['jawL', 'base']);
    expect(s.getState().selectedNodeId).toBe('base');
    expect(s.getState().toViewState().hiddenNodeIds).toEqual(['j6']);
    s.getState().showAll();
    expect(s.getState().hiddenNodeIds.size).toBe(0);
  });

  it('분해 모드·슬라이더·sceneVersion', () => {
    const s = createViewerStore({ manifest: manifest() });
    const v0 = s.getState().sceneVersion;
    s.getState().toggleExplode();
    expect(s.getState().mode).toBe('exploded');
    expect(s.getState().explode).toBe(1);
    expect(s.getState().sceneVersion).toBeGreaterThan(v0);
    s.getState().setExplode(0.4);
    expect(s.getState().mode).toBe('exploded');
    s.getState().setExplode(0);
    expect(s.getState().mode).toBe('assembled');
    s.getState().setMode('exploded');
    expect(s.getState().explode).toBe(1);
  });

  it('격리는 선택을 따라가고 선택 해제 시 꺼진다', () => {
    const s = createViewerStore({ manifest: manifest() });
    s.getState().selectNode('jawL');
    s.getState().toggleIsolate();
    expect(s.getState().isolatedNodeId).toBe('jawL');
    s.getState().selectNode('base');
    expect(s.getState().isolatedNodeId).toBe('base');
    s.getState().selectNode(null);
    expect(s.getState().isolatedNodeId).toBeNull();
  });

  it('H는 선택을 숨기고 선택을 비운다', () => {
    const s = createViewerStore({ manifest: manifest() });
    s.getState().selectNode('base');
    s.getState().hideSelected();
    expect(s.getState().selectedNodeId).toBeNull();
    expect(s.getState().hiddenNodeIds.has('base')).toBe(true);
  });

  it('URL 초기 상태 복원과 toViewState', () => {
    const s = createViewerStore({
      manifest: manifest(),
      unitStatus: unit,
      initialState: {
        selectedNodeId: 'gripper',
        mode: 'exploded',
        explode: 0.6,
        overlayOn: true,
        camera: { position: [1, 2, 3], target: [0, 0, 0] },
      },
    });
    const st = s.getState();
    expect(st.selectedNodeId).toBe('gripper');
    expect(st.breadcrumb.map((n) => n.id)).toEqual(['j6', 'gripper']);
    expect(st.explode).toBe(0.6);
    expect(st.overlayOn).toBe(true);
    expect(st.cameraRequest).toEqual({ kind: 'restore', camera: { position: [1, 2, 3], target: [0, 0, 0] } });
    expect(st.statusByNode.get('j6')).toBe('REPLACE'); // 롤업
    expect(st.toViewState()).toMatchObject({ selectedNodeId: 'gripper', mode: 'exploded', explode: 0.6, unitId: 'u1', overlayOn: true });
  });

  it('실물 상태가 없으면 오버레이를 켤 수 없다', () => {
    const s = createViewerStore({ manifest: manifest(), initialState: { overlayOn: true } });
    expect(s.getState().overlayOn).toBe(false);
    s.getState().setOverlay(true);
    expect(s.getState().overlayOn).toBe(false);
    s.getState().setUnitStatus(unit);
    s.getState().setOverlay(true);
    expect(s.getState().overlayOn).toBe(true);
  });
});
