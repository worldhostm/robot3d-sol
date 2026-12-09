import { describe, expect, it } from 'vitest';
import { UnitStatus, mostUrgentNodeId, rollupStatuses, summarizeUnit } from '../src/unit-status.js';
import { sampleIndex } from './helpers.js';

const unit: UnitStatus = {
  robotUnitId: 'u1',
  serial: 'RB-001',
  computedAt: '2026-12-09T00:00:00Z',
  byNodeId: {
    jawL: {
      partUnitId: 'p1',
      serial: 'SN-1',
      status: 'REPLACE',
      remainingPct: 8,
      estimatedReplaceAt: null,
      latestUsage: null,
      installedAt: null,
      manufacturedAt: null,
    },
    jawR: {
      partUnitId: 'p2',
      serial: 'SN-2',
      status: 'WARN',
      remainingPct: 40,
      estimatedReplaceAt: null,
      latestUsage: null,
      installedAt: null,
      manufacturedAt: null,
    },
    wristCover: {
      partUnitId: 'p3',
      serial: 'SN-3',
      status: 'OK',
      remainingPct: 95,
      estimatedReplaceAt: null,
      latestUsage: null,
      installedAt: null,
      manufacturedAt: null,
    },
    base: {
      partUnitId: 'p4',
      serial: 'SN-4',
      status: 'UNKNOWN',
      remainingPct: null,
      estimatedReplaceAt: null,
      latestUsage: null,
      installedAt: null,
      manufacturedAt: null,
    },
  },
};

describe('실물 상태 요약', () => {
  it('스키마 통과', () => {
    expect(UnitStatus.safeParse(unit).success).toBe(true);
  });

  it('어셈블리는 자손 중 가장 나쁜 상태로 요약된다', () => {
    const roll = rollupStatuses(sampleIndex(), unit);
    expect(roll.get('jawL')).toBe('REPLACE');
    expect(roll.get('gripper')).toBe('REPLACE');
    expect(roll.get('j6')).toBe('REPLACE');
    expect(roll.get('root')).toBe('REPLACE');
    expect(roll.get('base')).toBe('UNKNOWN');
    // 상태가 없는 말단(boltG)은 키가 없다
    expect(roll.has('boltG')).toBe(false);
  });

  it('가장 급한 노드: REPLACE 중 잔여% 최저', () => {
    expect(mostUrgentNodeId(unit)).toBe('jawL');
    const noReplace = { ...unit, byNodeId: { jawR: unit.byNodeId.jawR!, wristCover: unit.byNodeId.wristCover! } };
    expect(mostUrgentNodeId(noReplace)).toBe('jawR');
    expect(mostUrgentNodeId({ ...unit, byNodeId: { wristCover: unit.byNodeId.wristCover! } })).toBeNull();
  });

  it('요약 개수', () => {
    expect(summarizeUnit(unit)).toEqual({ replaceCount: 1, warnCount: 1, okCount: 1, unknownCount: 1 });
  });
});
