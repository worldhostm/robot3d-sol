import { indexManifest, type Manifest, type ManifestNode } from '../src/manifest.js';

/**
 * 테스트용 소형 트리:
 * root
 *  ├ j6 (손목 어셈블리)
 *  │  ├ gripper (그리퍼 어셈블리)
 *  │  │  ├ jawL  (부품)
 *  │  │  ├ jawR  (부품)
 *  │  │  └ boltG (체결 부품)
 *  │  └ wristCover (부품)
 *  └ base (부품, 최상위)
 */
function node(partial: Partial<ManifestNode> & Pick<ManifestNode, 'id' | 'parentId' | 'depth'>): ManifestNode {
  return {
    name: partial.id,
    selectable: true,
    isFastener: false,
    partNumber: null,
    explode: null,
    assemblyOrder: null,
    bbox: { min: [0, 0, 0], max: [100, 100, 100] },
    hiAsset: null,
    ...partial,
  };
}

export function sampleManifest(): Manifest {
  return {
    schemaVersion: 1,
    robot: { slug: 'test-arm', name: '테스트 로봇', maker: '테스트', versionId: 'v1', version: 1, thumbUrl: null },
    units: 'mm',
    nodes: [
      node({ id: 'root', parentId: null, depth: 0, selectable: false }),
      node({
        id: 'j6',
        parentId: 'root',
        depth: 1,
        explode: { dir: [0, 1, 0], distMm: 100 },
        bbox: { min: [0, 500, 0], max: [200, 700, 200] },
      }),
      node({
        id: 'gripper',
        parentId: 'j6',
        depth: 2,
        explode: { dir: [0, 0, 1], distMm: 50 },
        bbox: { min: [50, 600, 50], max: [150, 700, 150] },
      }),
      node({
        id: 'jawL',
        parentId: 'gripper',
        depth: 3,
        partNumber: 'GP-86-JL',
        explode: { dir: [-1, 0, 0], distMm: 20 },
        bbox: { min: [50, 650, 50], max: [90, 700, 150] },
      }),
      node({
        id: 'jawR',
        parentId: 'gripper',
        depth: 3,
        partNumber: 'GP-86-JR',
        explode: { dir: [1, 0, 0], distMm: 20 },
        bbox: { min: [110, 650, 50], max: [150, 700, 150] },
      }),
      node({ id: 'boltG', parentId: 'gripper', depth: 3, isFastener: true, partNumber: 'M4x12' }),
      node({ id: 'wristCover', parentId: 'j6', depth: 2, partNumber: 'WC-6' }),
      node({ id: 'base', parentId: 'root', depth: 1, partNumber: 'BASE-1' }),
    ],
    parts: {
      'GP-86-JL': {
        name: 'Jaw Left',
        category: ['엔드이펙터', '그리퍼'],
        summary: '',
        maker: '',
        keySpecs: [],
        thumbUrl: null,
        docCount: 0,
      },
    },
  };
}

export function sampleIndex() {
  return indexManifest(sampleManifest());
}
