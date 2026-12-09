import type { ExplodeSpec, PartSummary, Vec3 } from '@robolens/shared';
import { bolt, box, cylinder, torus, type Axis, type Geo } from './geometry.js';

/**
 * 샘플 6축 로봇팔 + 평행 그리퍼 정의 (mm, Y-up, 원점은 베이스 하단 중심).
 * 세그먼트 수는 detail 배율로 조절한다 (low=1, hi=2.5).
 */

export interface PartDef {
  kind: 'part';
  id: string;
  cadName: string;
  name: string;
  partNumber: string;
  center: Vec3;
  geo: (detail: number) => Geo;
  material: MaterialKey;
  explode?: ExplodeSpec;
  assemblyOrder?: number;
}

export interface FastenerDef {
  kind: 'fastener';
  id: string;
  cadName: string;
  name: string;
  partNumber: string;
  /** 인스턴스 위치들 */
  positions: Vec3[];
  geo: (detail: number) => Geo;
}

export interface AssemblyDef {
  kind: 'assembly';
  id: string;
  cadName: string;
  name: string;
  explode?: ExplodeSpec;
  assemblyOrder?: number;
  children: NodeDef[];
}

export type NodeDef = PartDef | FastenerDef | AssemblyDef;

export type MaterialKey = 'aluminum' | 'steel' | 'blackPlastic' | 'blueCover' | 'rubber' | 'cable';

export const MATERIALS: Record<MaterialKey, { color: [number, number, number, number]; metallic: number; roughness: number }> = {
  aluminum: { color: [0.78, 0.8, 0.83, 1], metallic: 0.9, roughness: 0.35 },
  steel: { color: [0.55, 0.57, 0.6, 1], metallic: 1, roughness: 0.3 },
  blackPlastic: { color: [0.12, 0.12, 0.13, 1], metallic: 0, roughness: 0.6 },
  blueCover: { color: [0.16, 0.32, 0.62, 1], metallic: 0.2, roughness: 0.45 },
  rubber: { color: [0.2, 0.2, 0.2, 1], metallic: 0, roughness: 0.9 },
  cable: { color: [0.9, 0.5, 0.1, 1], metallic: 0, roughness: 0.7 },
};

const seg = (base: number, detail: number) => Math.max(8, Math.round(base * detail));
const n = (dir: Vec3): Vec3 => {
  const l = Math.hypot(...dir);
  return [dir[0] / l, dir[1] / l, dir[2] / l];
};

const ring = (count: number, radius: number, y: number, axis: Axis = 'y', offset: Vec3 = [0, 0, 0]): Vec3[] =>
  Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2;
    const u = Math.cos(a) * radius;
    const v = Math.sin(a) * radius;
    if (axis === 'y') return [offset[0] + u, offset[1] + y, offset[2] + v];
    if (axis === 'x') return [offset[0] + y, offset[1] + u, offset[2] + v];
    return [offset[0] + u, offset[1] + v, offset[2] + y];
  });

const cyl = (r: number, h: number, axis: Axis, radial = 96, hs = 6) => (d: number) =>
  cylinder(r, h, axis, seg(radial, d), Math.max(1, Math.round(hs * d)));
const tor = (r: number, t: number, axis: Axis, radial = 128, tubular = 48) => (d: number) =>
  torus(r, t, axis, seg(radial, d), seg(tubular, d));
const bx = (x: number, y: number, z: number) => () => box(x, y, z);
const m8 = (axis: Axis) => (d: number) => bolt(4, 25, 6.5, 5, axis, seg(24, d));
const m6 = (axis: Axis) => (d: number) => bolt(3, 20, 5, 4, axis, seg(24, d));
const m4 = (axis: Axis) => (d: number) => bolt(2, 12, 3.5, 3, axis, seg(16, d));

export const ROBOT: AssemblyDef = {
  kind: 'assembly',
  id: 'robot',
  cadName: 'Robot_Arm',
  name: 'RL-6AX-20 6축 로봇팔',
  children: [
    {
      kind: 'assembly',
      id: 'j1',
      cadName: 'J1_Base',
      name: 'J1 베이스',
      explode: { dir: [0, -1, 0], distMm: 180 },
      assemblyOrder: 1,
      children: [
        { kind: 'part', id: 'base-plate', cadName: 'BP-180_Base_Plate', name: '베이스 플레이트', partNumber: 'BP-180', center: [0, 10, 0], geo: cyl(180, 20, 'y', 128, 2), material: 'steel', explode: { dir: [0, -1, 0], distMm: 60 }, assemblyOrder: 1 },
        { kind: 'part', id: 'base-housing', cadName: 'BH-140_Base_Housing', name: '베이스 하우징', partNumber: 'BH-140', center: [0, 80, 0], geo: cyl(140, 120, 'y'), material: 'aluminum', assemblyOrder: 2 },
        { kind: 'part', id: 'j1-reducer', cadName: 'RV-80E_J1_Reducer', name: 'J1 감속기', partNumber: 'RV-80E', center: [0, 150, 0], geo: tor(100, 18, 'y'), material: 'steel', explode: { dir: [0, 1, 0], distMm: 80 }, assemblyOrder: 3 },
        { kind: 'part', id: 'j1-motor', cadName: 'SM-750W_J1_Motor', name: 'J1 서보모터', partNumber: 'SM-750W', center: [0, 70, -170], geo: cyl(55, 110, 'z', 64, 4), material: 'blackPlastic', explode: { dir: [0, 0, -1], distMm: 120 }, assemblyOrder: 4 },
        { kind: 'fastener', id: 'j1-bolts', cadName: 'M8x25_Base_Bolts', name: 'M8×25 볼트 ×8', partNumber: 'M8x25', positions: ring(8, 160, 22), geo: m8('y') },
      ],
    },
    {
      kind: 'assembly',
      id: 'j2',
      cadName: 'J2_Shoulder',
      name: 'J2 숄더',
      explode: { dir: [-1, 0, 0], distMm: 260 },
      assemblyOrder: 2,
      children: [
        { kind: 'part', id: 'shoulder-housing', cadName: 'SH-110_Shoulder_Housing', name: '숄더 하우징', partNumber: 'SH-110', center: [0, 240, 0], geo: cyl(110, 200, 'x'), material: 'aluminum', assemblyOrder: 1 },
        { kind: 'part', id: 'j2-motor', cadName: 'SM-1500W_J2_Motor', name: 'J2 서보모터', partNumber: 'SM-1500W', center: [-170, 240, 0], geo: cyl(72, 140, 'x', 64, 4), material: 'blackPlastic', explode: { dir: [-1, 0, 0], distMm: 150 }, assemblyOrder: 2 },
        { kind: 'part', id: 'j2-reducer', cadName: 'RV-80E_J2_Reducer', name: 'J2 감속기', partNumber: 'RV-80E', center: [120, 240, 0], geo: tor(80, 16, 'x'), material: 'steel', explode: { dir: [1, 0, 0], distMm: 110 }, assemblyOrder: 3 },
        { kind: 'part', id: 'shoulder-cover', cadName: 'SC-2_Shoulder_Cover', name: '숄더 커버', partNumber: 'SC-2', center: [160, 240, 0], geo: bx(40, 230, 230), material: 'blueCover', explode: { dir: [1, 0, 0], distMm: 200 }, assemblyOrder: 4 },
        { kind: 'fastener', id: 'j2-bolts', cadName: 'M6x20_Shoulder_Bolts', name: 'M6×20 볼트 ×6', partNumber: 'M6x20', positions: ring(6, 95, 182, 'x', [0, 240, 0]), geo: m6('x') },
      ],
    },
    {
      kind: 'assembly',
      id: 'j3',
      cadName: 'J3_UpperArm',
      name: 'J3 상완',
      explode: { dir: n([0, 1, 1]), distMm: 320 },
      assemblyOrder: 3,
      children: [
        { kind: 'part', id: 'upper-arm-link', cadName: 'UA-600_Upper_Arm_Link', name: '상완 링크', partNumber: 'UA-600', center: [0, 640, 0], geo: bx(120, 600, 140), material: 'aluminum', assemblyOrder: 1 },
        { kind: 'part', id: 'upper-arm-cover', cadName: 'UAC-1_Upper_Arm_Cover', name: '상완 커버', partNumber: 'UAC-1', center: [0, 640, 90], geo: bx(124, 320, 40), material: 'blueCover', explode: { dir: [0, 0, 1], distMm: 140 }, assemblyOrder: 3 },
        { kind: 'part', id: 'cable-harness', cadName: 'CH-6A_Cable_Harness', name: '케이블 하네스', partNumber: 'CH-6A', center: [0, 640, -95], geo: cyl(14, 560, 'y', 32, 12), material: 'cable', explode: { dir: [0, 0, -1], distMm: 120 }, assemblyOrder: 2 },
      ],
    },
    {
      kind: 'assembly',
      id: 'j4',
      cadName: 'J4_Elbow',
      name: 'J4 엘보',
      explode: { dir: [0, 1, 0], distMm: 520 },
      assemblyOrder: 4,
      children: [
        { kind: 'part', id: 'elbow-housing', cadName: 'EH-100_Elbow_Housing', name: '엘보 하우징', partNumber: 'EH-100', center: [0, 960, 0], geo: cyl(100, 180, 'z'), material: 'aluminum', assemblyOrder: 1 },
        { kind: 'part', id: 'j4-motor', cadName: 'SM-750W_J4_Motor', name: 'J4 서보모터', partNumber: 'SM-750W', center: [0, 960, 150], geo: cyl(55, 120, 'z', 64, 4), material: 'blackPlastic', explode: { dir: [0, 0, 1], distMm: 140 }, assemblyOrder: 2 },
        { kind: 'part', id: 'j4-reducer', cadName: 'RV-40E_J4_Reducer', name: 'J4 감속기', partNumber: 'RV-40E', center: [0, 960, -110], geo: tor(70, 14, 'z'), material: 'steel', explode: { dir: [0, 0, -1], distMm: 120 }, assemblyOrder: 3 },
        { kind: 'fastener', id: 'j4-bolts', cadName: 'M6x20_Elbow_Bolts', name: 'M6×20 볼트 ×6', partNumber: 'M6x20', positions: ring(6, 85, 92, 'z', [0, 960, 0]), geo: m6('z') },
      ],
    },
    {
      kind: 'assembly',
      id: 'j5',
      cadName: 'J5_Forearm',
      name: 'J5 전완',
      explode: { dir: n([1, 1, 0]), distMm: 620 },
      assemblyOrder: 5,
      children: [
        { kind: 'part', id: 'forearm-link', cadName: 'FA-520_Forearm_Link', name: '전완 링크', partNumber: 'FA-520', center: [320, 960, 0], geo: bx(540, 100, 110), material: 'aluminum', assemblyOrder: 1 },
        { kind: 'part', id: 'forearm-cover', cadName: 'FAC-1_Forearm_Cover', name: '전완 커버', partNumber: 'FAC-1', center: [320, 1025, 0], geo: bx(320, 30, 114), material: 'blueCover', explode: { dir: [0, 1, 0], distMm: 120 }, assemblyOrder: 3 },
        { kind: 'part', id: 'j5-motor', cadName: 'SM-400W_J5_Motor', name: 'J5 서보모터', partNumber: 'SM-400W', center: [320, 960, 100], geo: cyl(45, 110, 'z', 64, 4), material: 'blackPlastic', explode: { dir: [0, 0, 1], distMm: 130 }, assemblyOrder: 2 },
      ],
    },
    {
      kind: 'assembly',
      id: 'j6',
      cadName: 'J6_Wrist',
      name: 'J6 손목',
      explode: { dir: n([1, 0.5, 0]), distMm: 900 },
      assemblyOrder: 6,
      children: [
        { kind: 'part', id: 'wrist-housing', cadName: 'WH-70_Wrist_Housing', name: '손목 하우징', partNumber: 'WH-70', center: [620, 920, 0], geo: cyl(70, 120, 'y'), material: 'aluminum', assemblyOrder: 1 },
        { kind: 'part', id: 'j6-reducer', cadName: 'RV-40E_J6_Reducer', name: 'J6 감속기', partNumber: 'RV-40E', center: [620, 845, 0], geo: tor(52, 12, 'y'), material: 'steel', explode: { dir: [0, -1, 0], distMm: 90 }, assemblyOrder: 2 },
        { kind: 'part', id: 'wrist-cover', cadName: 'WC-6_Wrist_Cover', name: '손목 커버', partNumber: 'WC-6', center: [620, 1000, 0], geo: cyl(72, 20, 'y', 96, 1), material: 'blueCover', explode: { dir: [0, 1, 0], distMm: 100 }, assemblyOrder: 3 },
        { kind: 'fastener', id: 'j6-bolts', cadName: 'M4x12_Wrist_Bolts', name: 'M4×12 볼트 ×4', partNumber: 'M4x12', positions: ring(4, 58, 832, 'y', [620, 0, 0]), geo: m4('y') },
        {
          kind: 'assembly',
          id: 'gripper',
          cadName: 'GP-86_Gripper_Assembly',
          name: 'GP-86 평행 그리퍼',
          explode: { dir: [0, -1, 0], distMm: 260 },
          assemblyOrder: 4,
          children: [
            { kind: 'part', id: 'gripper-body', cadName: 'GP-86-BD_Gripper_Body', name: '그리퍼 바디', partNumber: 'GP-86-BD', center: [620, 780, 0], geo: bx(86, 90, 60), material: 'aluminum', assemblyOrder: 1 },
            { kind: 'part', id: 'linear-actuator', cadName: 'LA-26_Linear_Actuator', name: '리니어 액추에이터', partNumber: 'LA-26', center: [620, 745, 0], geo: cyl(14, 130, 'x', 48, 4), material: 'steel', explode: { dir: [0, 0, 1], distMm: 90 }, assemblyOrder: 2 },
            { kind: 'part', id: 'guide-block', cadName: 'GB-110_Guide_Block', name: '가이드 블록', partNumber: 'GB-110', center: [620, 722, 0], geo: bx(110, 18, 50), material: 'steel', explode: { dir: [0, -1, 0], distMm: 50 }, assemblyOrder: 3 },
            { kind: 'part', id: 'jaw-left', cadName: 'GP-86-JL_Jaw_Left', name: 'Jaw Left', partNumber: 'GP-86-JL', center: [582, 680, 0], geo: bx(20, 70, 40), material: 'aluminum', explode: { dir: [-1, 0, 0], distMm: 70 }, assemblyOrder: 4 },
            { kind: 'part', id: 'jaw-right', cadName: 'GP-86-JR_Jaw_Right', name: 'Jaw Right', partNumber: 'GP-86-JR', center: [658, 680, 0], geo: bx(20, 70, 40), material: 'aluminum', explode: { dir: [1, 0, 0], distMm: 70 }, assemblyOrder: 5 },
            { kind: 'part', id: 'pad-left', cadName: 'FP-40_Finger_Pad_Left', name: '핑거 패드 L', partNumber: 'FP-40', center: [595, 672, 0], geo: bx(6, 40, 36), material: 'rubber', explode: { dir: [-1, 0, 0], distMm: 110 }, assemblyOrder: 6 },
            { kind: 'part', id: 'pad-right', cadName: 'FP-40_Finger_Pad_Right', name: '핑거 패드 R', partNumber: 'FP-40', center: [645, 672, 0], geo: bx(6, 40, 36), material: 'rubber', explode: { dir: [1, 0, 0], distMm: 110 }, assemblyOrder: 7 },
            { kind: 'fastener', id: 'gripper-bolts', cadName: 'M4x12_Gripper_Bolts', name: 'M4×12 볼트 ×4', partNumber: 'M4x12', positions: [[590, 826, 20], [650, 826, 20], [590, 826, -20], [650, 826, -20]], geo: m4('y') },
          ],
        },
      ],
    },
  ],
};

export interface PartCatalog extends PartSummary {
  ratedLife: { basis: 'CYCLES' | 'HOURS' | 'FLEX'; value: number } | null;
  ratedDays: number | null;
}

const spec = (label: string, value: string, unit: string) => ({ label, value, unit });

export const PARTS: Record<string, PartCatalog> = {
  'BP-180': { name: '베이스 플레이트', category: ['구조', '베이스'], summary: '로봇을 바닥·대차에 고정하는 원형 베이스 플레이트', maker: 'RL로보틱스', keySpecs: [spec('직경', '360', 'mm'), spec('두께', '20', 'mm'), spec('재질', 'S45C', '')], thumbUrl: null, docCount: 1, ratedLife: null, ratedDays: null },
  'BH-140': { name: '베이스 하우징', category: ['구조', '베이스'], summary: 'J1 감속기와 모터를 담는 베이스 하우징', maker: 'RL로보틱스', keySpecs: [spec('직경', '280', 'mm'), spec('높이', '120', 'mm')], thumbUrl: null, docCount: 1, ratedLife: null, ratedDays: null },
  'RV-80E': { name: 'RV 감속기 80E', category: ['구동', '감속기'], summary: '고강성 사이클로이드 감속기, 감속비 1:101', maker: '○○정밀', keySpecs: [spec('감속비', '101', ''), spec('정격 토크', '784', 'N·m'), spec('정격 수명', '20,000', 'h'), spec('무게', '13.9', 'kg')], thumbUrl: null, docCount: 3, ratedLife: { basis: 'HOURS', value: 20_000 }, ratedDays: null },
  'RV-40E': { name: 'RV 감속기 40E', category: ['구동', '감속기'], summary: '손목·엘보용 소형 사이클로이드 감속기, 감속비 1:81', maker: '○○정밀', keySpecs: [spec('감속비', '81', ''), spec('정격 토크', '412', 'N·m'), spec('정격 수명', '20,000', 'h'), spec('무게', '6.8', 'kg')], thumbUrl: null, docCount: 3, ratedLife: { basis: 'HOURS', value: 20_000 }, ratedDays: null },
  'SM-750W': { name: 'AC 서보모터 750W', category: ['구동', '서보모터'], summary: '20bit 절대치 엔코더 내장 750W AC 서보모터', maker: '△△전기', keySpecs: [spec('정격 출력', '750', 'W'), spec('정격 토크', '2.39', 'N·m'), spec('정격 속도', '3000', 'rpm'), spec('베어링 수명', '30,000', 'h')], thumbUrl: null, docCount: 2, ratedLife: { basis: 'HOURS', value: 30_000 }, ratedDays: null },
  'SM-1500W': { name: 'AC 서보모터 1.5kW', category: ['구동', '서보모터'], summary: 'J2 숄더 구동용 1.5kW AC 서보모터', maker: '△△전기', keySpecs: [spec('정격 출력', '1500', 'W'), spec('정격 토크', '7.16', 'N·m'), spec('정격 속도', '2000', 'rpm'), spec('베어링 수명', '30,000', 'h')], thumbUrl: null, docCount: 2, ratedLife: { basis: 'HOURS', value: 30_000 }, ratedDays: null },
  'SM-400W': { name: 'AC 서보모터 400W', category: ['구동', '서보모터'], summary: 'J5 전완 구동용 400W AC 서보모터', maker: '△△전기', keySpecs: [spec('정격 출력', '400', 'W'), spec('정격 토크', '1.27', 'N·m'), spec('베어링 수명', '30,000', 'h')], thumbUrl: null, docCount: 2, ratedLife: { basis: 'HOURS', value: 30_000 }, ratedDays: null },
  'SH-110': { name: '숄더 하우징', category: ['구조', '하우징'], summary: 'J2 축 하우징, 알루미늄 주조', maker: 'RL로보틱스', keySpecs: [spec('직경', '220', 'mm'), spec('길이', '200', 'mm')], thumbUrl: null, docCount: 1, ratedLife: null, ratedDays: null },
  'SC-2': { name: '숄더 커버', category: ['구조', '커버'], summary: 'J2 측면 수지 커버', maker: 'RL로보틱스', keySpecs: [spec('재질', 'PC+ABS', '')], thumbUrl: null, docCount: 0, ratedLife: null, ratedDays: null },
  'UA-600': { name: '상완 링크', category: ['구조', '링크'], summary: 'J3 상완 링크, 길이 600mm 알루미늄 주조', maker: 'RL로보틱스', keySpecs: [spec('길이', '600', 'mm'), spec('재질', 'AC4C', '')], thumbUrl: null, docCount: 1, ratedLife: null, ratedDays: null },
  'UAC-1': { name: '상완 커버', category: ['구조', '커버'], summary: '상완 케이블 보호 커버', maker: 'RL로보틱스', keySpecs: [], thumbUrl: null, docCount: 0, ratedLife: null, ratedDays: null },
  'CH-6A': { name: '케이블 하네스 6축', category: ['전장', '케이블·하네스'], summary: '동력·엔코더 통합 하네스, 굴곡 수명 500만 회', maker: '□□케이블', keySpecs: [spec('굴곡 수명', '5,000,000', '회'), spec('최소 굴곡 반경', '60', 'mm')], thumbUrl: null, docCount: 1, ratedLife: { basis: 'FLEX', value: 5_000_000 }, ratedDays: null },
  'EH-100': { name: '엘보 하우징', category: ['구조', '하우징'], summary: 'J4 축 하우징', maker: 'RL로보틱스', keySpecs: [spec('직경', '200', 'mm')], thumbUrl: null, docCount: 1, ratedLife: null, ratedDays: null },
  'FA-520': { name: '전완 링크', category: ['구조', '링크'], summary: 'J5 전완 링크, 길이 520mm', maker: 'RL로보틱스', keySpecs: [spec('길이', '520', 'mm')], thumbUrl: null, docCount: 1, ratedLife: null, ratedDays: null },
  'FAC-1': { name: '전완 커버', category: ['구조', '커버'], summary: '전완 상부 커버', maker: 'RL로보틱스', keySpecs: [], thumbUrl: null, docCount: 0, ratedLife: null, ratedDays: null },
  'WH-70': { name: '손목 하우징', category: ['구조', '하우징'], summary: 'J6 손목 하우징, 툴 플랜지 포함', maker: 'RL로보틱스', keySpecs: [spec('플랜지', 'ISO 9409-1-50-4-M6', '')], thumbUrl: null, docCount: 1, ratedLife: null, ratedDays: null },
  'WC-6': { name: '손목 커버', category: ['구조', '커버'], summary: '손목 상부 커버', maker: 'RL로보틱스', keySpecs: [], thumbUrl: null, docCount: 0, ratedLife: null, ratedDays: null },
  'GP-86-BD': { name: '그리퍼 바디', category: ['엔드이펙터', '그리퍼', '평행형'], summary: 'GP-86 평행 그리퍼 본체(공압 포트 포함)', maker: '○○정밀', keySpecs: [spec('폭', '86', 'mm'), spec('재질', 'AL6061', '')], thumbUrl: null, docCount: 2, ratedLife: null, ratedDays: null },
  'LA-26': { name: '리니어 액추에이터', category: ['엔드이펙터', '그리퍼', '구동부'], summary: '그리퍼 조를 평행 구동하는 공압 리니어 액추에이터, 스트로크 26mm', maker: '○○정밀', keySpecs: [spec('스트로크', '26', 'mm'), spec('파지력', '180', 'N'), spec('정격 수명', '10,000,000', '사이클'), spec('무게', '0.9', 'kg')], thumbUrl: null, docCount: 3, ratedLife: { basis: 'CYCLES', value: 10_000_000 }, ratedDays: null },
  'GB-110': { name: '가이드 블록', category: ['엔드이펙터', '그리퍼', '구동부'], summary: '조 직선 운동을 안내하는 리니어 가이드 블록', maker: '○○정밀', keySpecs: [spec('길이', '110', 'mm'), spec('정격 수명', '10,000,000', '사이클')], thumbUrl: null, docCount: 1, ratedLife: { basis: 'CYCLES', value: 10_000_000 }, ratedDays: null },
  'GP-86-JL': { name: 'Jaw Left', category: ['엔드이펙터', '그리퍼', '조'], summary: '좌측 조(jaw), 핑거 패드 장착용', maker: '○○정밀', keySpecs: [spec('길이', '70', 'mm'), spec('재질', 'AL6061 경질 아노다이징', '')], thumbUrl: null, docCount: 1, ratedLife: null, ratedDays: null },
  'GP-86-JR': { name: 'Jaw Right', category: ['엔드이펙터', '그리퍼', '조'], summary: '우측 조(jaw), 핑거 패드 장착용', maker: '○○정밀', keySpecs: [spec('길이', '70', 'mm'), spec('재질', 'AL6061 경질 아노다이징', '')], thumbUrl: null, docCount: 1, ratedLife: null, ratedDays: null },
  'FP-40': { name: '핑거 패드 40', category: ['엔드이펙터', '그리퍼', '소모품'], summary: '마찰 고무 패드, 6개월 또는 200만 사이클 교체', maker: '○○정밀', keySpecs: [spec('재질', 'NBR', ''), spec('교체 주기', '6개월 / 200만 사이클', '')], thumbUrl: null, docCount: 1, ratedLife: { basis: 'CYCLES', value: 2_000_000 }, ratedDays: 180 },
  'M8x25': { name: 'M8×25 육각 볼트', category: ['체결', '볼트'], summary: '', maker: '', keySpecs: [], thumbUrl: null, docCount: 0, ratedLife: null, ratedDays: null },
  'M6x20': { name: 'M6×20 육각 볼트', category: ['체결', '볼트'], summary: '', maker: '', keySpecs: [], thumbUrl: null, docCount: 0, ratedLife: null, ratedDays: null },
  'M4x12': { name: 'M4×12 육각 볼트', category: ['체결', '볼트'], summary: '', maker: '', keySpecs: [], thumbUrl: null, docCount: 0, ratedLife: null, ratedDays: null },
};
