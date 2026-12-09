import { describe, expect, it } from 'vitest';
import {
  Manifest,
  ancestorsOf,
  descendantIds,
  indexManifest,
  isAncestor,
  topLevelAncestor,
} from '../src/manifest.js';
import { resolveSelection, selectDirect, selectParent } from '../src/selection.js';
import { sampleIndex, sampleManifest } from './helpers.js';

describe('Manifest 스키마·인덱스', () => {
  it('샘플 매니페스트가 스키마를 통과한다', () => {
    expect(Manifest.safeParse(sampleManifest()).success).toBe(true);
  });

  it('루트·최상위·자손·조상을 구한다', () => {
    const idx = sampleIndex();
    expect(idx.rootId).toBe('root');
    expect(idx.topLevelIds).toEqual(['j6', 'base']);
    expect(ancestorsOf(idx, 'jawL').map((n) => n.id)).toEqual(['root', 'j6', 'gripper', 'jawL']);
    expect(descendantIds(idx, 'gripper').sort()).toEqual(['boltG', 'jawL', 'jawR']);
    expect(isAncestor(idx, 'j6', 'jawL')).toBe(true);
    expect(isAncestor(idx, 'base', 'jawL')).toBe(false);
    expect(topLevelAncestor(idx, 'jawL')?.id).toBe('j6');
    expect(topLevelAncestor(idx, 'root')).toBeNull();
  });

  it('중복 id·고아 노드·루트 없음은 거절한다', () => {
    const m = sampleManifest();
    expect(() => indexManifest({ ...m, nodes: [...m.nodes, m.nodes[1]!] })).toThrow(/duplicate/);
    expect(() =>
      indexManifest({ ...m, nodes: [...m.nodes, { ...m.nodes[1]!, id: 'x', parentId: 'nope' }] }),
    ).toThrow(/unknown parent/);
    const a = { ...m.nodes[1]!, id: 'a', parentId: 'b' };
    const b = { ...m.nodes[1]!, id: 'b', parentId: 'a' };
    expect(() => indexManifest({ ...m, nodes: [a, b] })).toThrow(/no root/);
  });
});

describe('resolveSelection 드릴다운', () => {
  const idx = sampleIndex();
  const opts = { includeFasteners: false };

  it('첫 클릭은 최상위 어셈블리를 선택한다', () => {
    const r = resolveSelection(idx, ['jawL'], null, opts);
    expect(r?.nodeId).toBe('j6');
    expect(r?.breadcrumb.map((n) => n.id)).toEqual(['j6']);
  });

  it('선택된 어셈블리 안을 다시 클릭하면 한 단계 내려간다', () => {
    expect(resolveSelection(idx, ['jawL'], 'j6', opts)?.nodeId).toBe('gripper');
    const leaf = resolveSelection(idx, ['jawL'], 'gripper', opts);
    expect(leaf?.nodeId).toBe('jawL');
    expect(leaf?.breadcrumb.map((n) => n.id)).toEqual(['j6', 'gripper', 'jawL']);
  });

  it('말단까지 내려오면 유지한다', () => {
    expect(resolveSelection(idx, ['jawL'], 'jawL', opts)?.nodeId).toBe('jawL');
  });

  it('선택 경로 밖을 클릭하면 다시 최상위부터 시작한다', () => {
    expect(resolveSelection(idx, ['base'], 'gripper', opts)?.nodeId).toBe('base');
    expect(resolveSelection(idx, ['jawL'], 'base', opts)?.nodeId).toBe('j6');
  });

  it('체결 부품은 기본으로 건너뛰고, 포함 옵션이면 선택된다', () => {
    // 가장 가까운 교차가 볼트, 그 뒤가 jawL
    expect(resolveSelection(idx, ['boltG', 'jawL'], 'gripper', opts)?.nodeId).toBe('jawL');
    expect(resolveSelection(idx, ['boltG'], 'gripper', opts)).toBeNull();
    expect(resolveSelection(idx, ['boltG'], 'gripper', { includeFasteners: true })?.nodeId).toBe('boltG');
  });

  it('선택 불가 노드(root)만 맞으면 변화 없음', () => {
    expect(resolveSelection(idx, ['root'], null, opts)).toBeNull();
    expect(resolveSelection(idx, [], null, opts)).toBeNull();
  });

  it('트리 직접 선택·상위 선택', () => {
    expect(selectDirect(idx, 'jawR')?.breadcrumb.map((n) => n.id)).toEqual(['j6', 'gripper', 'jawR']);
    expect(selectDirect(idx, 'root')).toBeNull();
    expect(selectDirect(idx, 'nope')).toBeNull();
    expect(selectParent(idx, 'jawL')?.nodeId).toBe('gripper');
    expect(selectParent(idx, 'j6')?.nodeId).toBe('j6');
  });
});
