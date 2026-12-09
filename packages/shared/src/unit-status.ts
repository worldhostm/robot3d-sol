import { z } from 'zod';
import { worstStatus, type LifeStatus } from './life.js';
import { descendantIds, type ManifestIndex } from './manifest.js';

/**
 * 실물 상태 요약 (계획서 6.3 입력, API `GET /robot-units/:id/status` 응답 본문).
 * 뷰어의 상태 오버레이·트리 상태 점·패널 헤더 배지가 모두 이 구조를 읽는다.
 */

export const LifeStatusSchema = z.enum(['OK', 'WARN', 'REPLACE', 'UNKNOWN']);

export const NodeUnitStatus = z.object({
  partUnitId: z.string(),
  serial: z.string(),
  status: LifeStatusSchema,
  /** UNKNOWN이면 null */
  remainingPct: z.number().min(0).max(100).nullable(),
  /** ISO 8601, 없으면 null */
  estimatedReplaceAt: z.string().nullable(),
  latestUsage: z.object({ value: z.number(), at: z.string() }).nullable(),
  installedAt: z.string().nullable(),
  manufacturedAt: z.string().nullable(),
});
export type NodeUnitStatus = z.infer<typeof NodeUnitStatus>;

export const UnitStatus = z.object({
  robotUnitId: z.string(),
  serial: z.string(),
  computedAt: z.string(),
  /** nodeId → 상태. 실물이 없는 장착 위치는 키가 없다 */
  byNodeId: z.record(z.string(), NodeUnitStatus),
});
export type UnitStatus = z.infer<typeof UnitStatus>;

/**
 * 어셈블리 노드까지 포함한 표시용 상태 맵.
 * 말단은 자기 상태, 어셈블리는 자손 중 가장 나쁜 상태(트리 접힘 상태에서도 보이게).
 */
export function rollupStatuses(index: ManifestIndex, unit: UnitStatus): Map<string, LifeStatus> {
  const out = new Map<string, LifeStatus>();
  for (const node of index.manifest.nodes) {
    const own = unit.byNodeId[node.id]?.status;
    const kids = descendantIds(index, node.id);
    if (kids.length === 0) {
      if (own) out.set(node.id, own);
      continue;
    }
    const statuses: LifeStatus[] = [];
    if (own) statuses.push(own);
    for (const k of kids) {
      const s = unit.byNodeId[k]?.status;
      if (s) statuses.push(s);
    }
    if (statuses.length) out.set(node.id, worstStatus(statuses));
  }
  return out;
}

/** S-08 진입 시 자동 선택할 노드: REPLACE 중 잔여%가 가장 낮은 것, 없으면 WARN 중 가장 낮은 것, 없으면 null */
export function mostUrgentNodeId(unit: UnitStatus): string | null {
  let best: { id: string; pct: number; sev: number } | null = null;
  for (const [id, s] of Object.entries(unit.byNodeId)) {
    const sev = s.status === 'REPLACE' ? 2 : s.status === 'WARN' ? 1 : 0;
    if (sev === 0) continue;
    const pct = s.remainingPct ?? 100;
    if (!best || sev > best.sev || (sev === best.sev && pct < best.pct)) best = { id, pct, sev };
  }
  return best?.id ?? null;
}

export interface UnitSummary {
  replaceCount: number;
  warnCount: number;
  okCount: number;
  unknownCount: number;
}

export function summarizeUnit(unit: UnitStatus): UnitSummary {
  const s: UnitSummary = { replaceCount: 0, warnCount: 0, okCount: 0, unknownCount: 0 };
  for (const v of Object.values(unit.byNodeId)) {
    if (v.status === 'REPLACE') s.replaceCount++;
    else if (v.status === 'WARN') s.warnCount++;
    else if (v.status === 'OK') s.okCount++;
    else s.unknownCount++;
  }
  return s;
}
