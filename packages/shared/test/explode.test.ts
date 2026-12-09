import { describe, expect, it } from 'vitest';
import {
  canScopeExplode,
  computeDisplacements,
  defaultExplode,
  easeInOutCubic,
  guideLines,
} from '../src/explode.js';
import { sampleIndex } from './helpers.js';

describe('분해 변환', () => {
  const idx = sampleIndex();

  it('t=0이면 아무 노드도 움직이지 않는다', () => {
    expect(computeDisplacements(idx, { t: 0, scopeNodeId: null }).size).toBe(0);
  });

  it('t=1에서 자손은 조상의 변위를 누적한다', () => {
    const d = computeDisplacements(idx, { t: 1, scopeNodeId: null });
    expect(d.get('j6')).toEqual([0, 100, 0]);
    expect(d.get('gripper')).toEqual([0, 100, 50]);
    expect(d.get('jawL')).toEqual([-20, 100, 50]);
    expect(d.get('jawR')).toEqual([20, 100, 50]);
    // 자기 스펙이 없어도 부모를 따라 움직인다
    expect(d.get('wristCover')).toEqual([0, 100, 0]);
    expect(d.get('boltG')).toEqual([0, 100, 50]);
    // 스펙 없는 최상위는 움직이지 않는다
    expect(d.has('base')).toBe(false);
    expect(d.has('root')).toBe(false);
  });

  it('중간 t는 easing을 거친다', () => {
    const d = computeDisplacements(idx, { t: 0.5, scopeNodeId: null });
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(d.get('j6')![1]).toBeCloseTo(50);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
  });

  it('부분 분해: scope의 자손만 움직이고 scope 자신·나머지는 조립 상태', () => {
    const d = computeDisplacements(idx, { t: 1, scopeNodeId: 'gripper' });
    expect(d.has('j6')).toBe(false);
    expect(d.has('gripper')).toBe(false);
    expect(d.get('jawL')).toEqual([-20, 0, 0]);
    expect(d.get('jawR')).toEqual([20, 0, 0]);
    expect(d.has('wristCover')).toBe(false);
    expect(canScopeExplode(idx, 'gripper')).toBe(true);
    expect(canScopeExplode(idx, 'jawL')).toBe(false);
  });

  it('가이드 선은 자기 스펙이 있는 노드만, 조립 중심 → 현재 중심', () => {
    const d = computeDisplacements(idx, { t: 1, scopeNodeId: null });
    const lines = guideLines(idx, d);
    const ids = lines.map((l) => l.nodeId).sort();
    expect(ids).toEqual(['gripper', 'j6', 'jawL', 'jawR']);
    const jawL = lines.find((l) => l.nodeId === 'jawL')!;
    expect(jawL.from).toEqual([70, 675, 100]);
    expect(jawL.to).toEqual([50, 775, 150]);
  });

  it('기본 분해 방향은 부모 중심 → 노드 중심, 거리는 부모 최대 변의 0.6배', () => {
    const parent = idx.byId.get('gripper')!;
    const spec = defaultExplode(parent, idx.byId.get('jawL')!);
    expect(spec.dir[0]).toBeLessThan(0);
    expect(Math.hypot(...spec.dir)).toBeCloseTo(1);
    expect(spec.distMm).toBe(60);
    // 중심이 겹치면 +Y
    expect(defaultExplode(parent, { ...parent }).dir).toEqual([0, 1, 0]);
  });
});
