/**
 * 잔여 수명 계산 (계획서 6.4, 기획서 "내구도 계산 규칙").
 * 순수 함수. API의 재계산 잡과 0단계 픽스처 생성기가 같은 함수를 쓴다.
 */

export type LifeBasis = 'CYCLES' | 'HOURS' | 'FLEX' | 'DAYS';
export type LifeStatus = 'OK' | 'WARN' | 'REPLACE' | 'UNKNOWN';

export interface StatusThresholds {
  /** 이 값 이상이면 OK (기본 80) */
  warn: number;
  /** 이 값 미만이면 REPLACE (기본 20) */
  replace: number;
}
export const DEFAULT_THRESHOLDS: StatusThresholds = { warn: 80, replace: 20 };

export interface RemainingLifeInput {
  /** 사용량 기준 정격 수명 */
  ratedLife?: { basis: Exclude<LifeBasis, 'DAYS'>; value: number } | null;
  /** 기간 기준 정격 수명 (설치일부터 일수) */
  ratedDays?: number | null;
  latestUsage?: { value: number; at: Date } | null;
  installedAt?: Date | null;
  /** 하루당 사용량 (30일 평균) */
  usageRate30d?: number | null;
  thresholds?: StatusThresholds;
  now: Date;
}

export type RemainingLifeResult =
  | {
      kind: 'measured';
      remainingPct: number;
      status: Exclude<LifeStatus, 'UNKNOWN'>;
      basisUsed: 'USAGE' | 'DAYS';
      estimatedReplaceAt: Date | null;
      /** 마지막 사용량 수신이 30일보다 오래됨 */
      stale: boolean;
    }
  | { kind: 'no-usage'; status: 'UNKNOWN'; daysSinceInstall: number | null }
  | { kind: 'no-rated-life'; status: 'UNKNOWN' };

const DAY_MS = 86_400_000;

export function daysBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / DAY_MS);
}

export function statusFor(pct: number, th: StatusThresholds = DEFAULT_THRESHOLDS): Exclude<LifeStatus, 'UNKNOWN'> {
  if (pct >= th.warn) return 'OK';
  if (pct < th.replace) return 'REPLACE';
  return 'WARN';
}

function clampPct(x: number): number {
  return Math.max(0, Math.min(100, Math.round(x * 10) / 10));
}

export function computeRemainingLife(input: RemainingLifeInput): RemainingLifeResult {
  const th = input.thresholds ?? DEFAULT_THRESHOLDS;
  const hasUsageBasis = !!input.ratedLife && input.ratedLife.value > 0;
  const hasDaysBasis = typeof input.ratedDays === 'number' && input.ratedDays > 0 && !!input.installedAt;

  if (!hasUsageBasis && !hasDaysBasis) return { kind: 'no-rated-life', status: 'UNKNOWN' };

  let pctUsage: number | null = null;
  if (hasUsageBasis && input.latestUsage) {
    pctUsage = clampPct((1 - input.latestUsage.value / input.ratedLife!.value) * 100);
  }
  let pctDays: number | null = null;
  if (hasDaysBasis) {
    const elapsed = daysBetween(input.installedAt!, input.now);
    pctDays = clampPct((1 - elapsed / input.ratedDays!) * 100);
  }

  // 사용량 기준인데 누적값이 없고 기간 기준도 없으면 추정하지 않는다
  if (pctUsage === null && pctDays === null) {
    return {
      kind: 'no-usage',
      status: 'UNKNOWN',
      daysSinceInstall: input.installedAt ? daysBetween(input.installedAt, input.now) : null,
    };
  }

  // 둘 다 있으면 낮은 값
  let basisUsed: 'USAGE' | 'DAYS';
  let pct: number;
  if (pctUsage !== null && pctDays !== null) {
    if (pctDays < pctUsage) {
      basisUsed = 'DAYS';
      pct = pctDays;
    } else {
      basisUsed = 'USAGE';
      pct = pctUsage;
    }
  } else if (pctUsage !== null) {
    basisUsed = 'USAGE';
    pct = pctUsage;
  } else {
    basisUsed = 'DAYS';
    pct = pctDays!;
  }

  let estimatedReplaceAt: Date | null = null;
  if (basisUsed === 'USAGE') {
    const rate = input.usageRate30d ?? 0;
    if (rate > 0 && input.latestUsage) {
      const remaining = Math.max(0, input.ratedLife!.value - input.latestUsage.value);
      estimatedReplaceAt = new Date(input.now.getTime() + (remaining / rate) * DAY_MS);
    }
  } else {
    estimatedReplaceAt = new Date(input.installedAt!.getTime() + input.ratedDays! * DAY_MS);
  }

  const stale = !!input.latestUsage && daysBetween(input.latestUsage.at, input.now) > 30;

  return { kind: 'measured', remainingPct: pct, status: statusFor(pct, th), basisUsed, estimatedReplaceAt, stale };
}

/** 어셈블리 상태 요약: 자손 중 가장 나쁜 상태 (REPLACE > WARN > OK > UNKNOWN) */
const SEVERITY: Record<LifeStatus, number> = { UNKNOWN: 0, OK: 1, WARN: 2, REPLACE: 3 };
export function worstStatus(statuses: Iterable<LifeStatus>): LifeStatus {
  let worst: LifeStatus = 'UNKNOWN';
  for (const s of statuses) if (SEVERITY[s] > SEVERITY[worst]) worst = s;
  return worst;
}
