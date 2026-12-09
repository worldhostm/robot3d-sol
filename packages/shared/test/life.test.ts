import { describe, expect, it } from 'vitest';
import { computeRemainingLife, statusFor, worstStatus } from '../src/life.js';

const now = new Date('2026-12-09T00:00:00Z');
const d = (s: string) => new Date(s + 'T00:00:00Z');

describe('computeRemainingLife', () => {
  it('사용량 기준: 1000만 사이클 중 612만 사용 → 38.8%, WARN', () => {
    const r = computeRemainingLife({
      ratedLife: { basis: 'CYCLES', value: 10_000_000 },
      latestUsage: { value: 6_120_000, at: d('2026-12-08') },
      usageRate30d: 10_000,
      now,
    });
    expect(r.kind).toBe('measured');
    if (r.kind !== 'measured') return;
    expect(r.remainingPct).toBe(38.8);
    expect(r.status).toBe('WARN');
    expect(r.basisUsed).toBe('USAGE');
    expect(r.stale).toBe(false);
    // 남은 388만 / 1만/일 = 388일
    expect(r.estimatedReplaceAt?.toISOString().slice(0, 10)).toBe('2028-01-01');
  });

  it('속도가 0이거나 없으면 예상 교체일은 null', () => {
    const r = computeRemainingLife({
      ratedLife: { basis: 'CYCLES', value: 100 },
      latestUsage: { value: 10, at: now },
      usageRate30d: 0,
      now,
    });
    expect(r.kind === 'measured' && r.estimatedReplaceAt).toBeNull();
  });

  it('사용량 기준인데 누적값이 없으면 추정하지 않는다 (no-usage, 설치 후 n일)', () => {
    const r = computeRemainingLife({
      ratedLife: { basis: 'HOURS', value: 20_000 },
      installedAt: d('2026-11-09'),
      now,
    });
    expect(r).toEqual({ kind: 'no-usage', status: 'UNKNOWN', daysSinceInstall: 30 });
  });

  it('정격 수명이 전혀 없으면 no-rated-life', () => {
    expect(computeRemainingLife({ now }).kind).toBe('no-rated-life');
    expect(computeRemainingLife({ ratedLife: { basis: 'CYCLES', value: 0 }, now }).kind).toBe('no-rated-life');
  });

  it('기간 기준만 있는 부품(실·배터리)은 사용량 없이 계산한다', () => {
    const r = computeRemainingLife({ ratedDays: 365, installedAt: d('2026-06-12'), now });
    expect(r.kind).toBe('measured');
    if (r.kind !== 'measured') return;
    expect(r.basisUsed).toBe('DAYS');
    expect(r.remainingPct).toBe(50.7); // 180일 경과
    expect(r.estimatedReplaceAt?.toISOString().slice(0, 10)).toBe('2027-06-12');
  });

  it('두 기준이 있으면 낮은 값을 쓴다', () => {
    const base = {
      ratedLife: { basis: 'CYCLES' as const, value: 2_000_000 },
      latestUsage: { value: 200_000, at: now }, // 90%
      ratedDays: 180,
      now,
    };
    const byDays = computeRemainingLife({ ...base, installedAt: d('2026-08-01') }); // 130일 경과 → 27.8%
    expect(byDays.kind === 'measured' && byDays.basisUsed).toBe('DAYS');
    expect(byDays.kind === 'measured' && byDays.remainingPct).toBe(27.8);
    const byUsage = computeRemainingLife({ ...base, installedAt: d('2026-12-01') }); // 8일 → 95.6%
    expect(byUsage.kind === 'measured' && byUsage.basisUsed).toBe('USAGE');
  });

  it('임계값 경계: 80 이상 OK, 20 미만 REPLACE, 조직별 변경 반영', () => {
    expect(statusFor(80)).toBe('OK');
    expect(statusFor(79.9)).toBe('WARN');
    expect(statusFor(20)).toBe('WARN');
    expect(statusFor(19.9)).toBe('REPLACE');
    expect(statusFor(50, { warn: 60, replace: 40 })).toBe('WARN');
    expect(statusFor(39, { warn: 60, replace: 40 })).toBe('REPLACE');
  });

  it('사용량이 정격을 넘으면 0%로 고정, 30일 넘은 수신은 stale', () => {
    const r = computeRemainingLife({
      ratedLife: { basis: 'CYCLES', value: 100 },
      latestUsage: { value: 150, at: d('2026-10-01') },
      now,
    });
    expect(r.kind === 'measured' && r.remainingPct).toBe(0);
    expect(r.kind === 'measured' && r.status).toBe('REPLACE');
    expect(r.kind === 'measured' && r.stale).toBe(true);
  });

  it('worstStatus 우선순위', () => {
    expect(worstStatus(['OK', 'WARN'])).toBe('WARN');
    expect(worstStatus(['UNKNOWN', 'OK'])).toBe('OK');
    expect(worstStatus(['WARN', 'REPLACE', 'OK'])).toBe('REPLACE');
    expect(worstStatus([])).toBe('UNKNOWN');
  });
});
