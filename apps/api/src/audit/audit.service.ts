import { Injectable, Logger } from '@nestjs/common';
import { PrismaService, type Tx } from '../prisma/prisma.service';

export interface AuditEntry {
  orgId?: string | null;
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  diff?: Record<string, unknown> | null;
  requestId?: string | null;
}

/** 5.2 audit_log: 매핑 변경·교체·역할 변경·플랫폼 관리자 열람 기록. 실패해도 본 요청을 막지 않는다. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntry, tx?: Tx) {
    const client = tx ?? this.prisma;
    try {
      await client.auditLog.create({
        data: {
          orgId: entry.orgId ?? null,
          actorId: entry.actorId ?? null,
          action: entry.action,
          targetType: entry.targetType,
          targetId: entry.targetId ?? null,
          diff: (entry.diff ?? undefined) as any,
          requestId: entry.requestId ?? null,
        },
      });
    } catch (e) {
      this.logger.warn(`audit failed: ${entry.action} ${(e as Error).message}`);
    }
  }
}
