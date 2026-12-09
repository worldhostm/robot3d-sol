import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PrismaService, isUniqueViolation } from '../../prisma/prisma.service';
import { DomainError } from '../errors/domain.error';

export interface IdemScope {
  principalScope: string;
  route: string;
  key: string;
}
export interface StoredResponse {
  statusCode: number;
  body: unknown;
  resourceId?: string | null;
}

/** 7.4: 같은 키·같은 본문은 원결과(24시간), 다른 본문은 409, 실행 중은 409. */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  hashBody(body: unknown): string {
    return createHash('sha256').update(JSON.stringify(body ?? null)).digest('hex');
  }

  async begin(scope: IdemScope, requestHash: string, ttlHours = 24): Promise<{ replay?: StoredResponse }> {
    const expiresAt = new Date(Date.now() + ttlHours * 3_600_000);
    try {
      await this.prisma.idempotencyRequest.create({ data: { ...scope, requestHash, expiresAt, status: 'IN_PROGRESS' } });
      return {};
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
    const existing = await this.prisma.idempotencyRequest.findUnique({ where: { principalScope_route_key: scope } });
    if (!existing) return {};
    if (existing.requestHash !== requestHash) throw new DomainError('IDEMPOTENCY_CONFLICT', '같은 Idempotency-Key로 다른 요청이 이미 처리되었어요');
    if (existing.status === 'IN_PROGRESS') {
      if (Date.now() - existing.createdAt.getTime() > 15_000) {
        await this.prisma.idempotencyRequest.update({ where: { id: existing.id }, data: { createdAt: new Date() } });
        return {};
      }
      throw new DomainError('IDEMPOTENCY_IN_PROGRESS', '같은 요청이 처리 중이에요', { resourceId: existing.resourceId }, true);
    }
    return { replay: { statusCode: existing.statusCode ?? 200, body: existing.response, resourceId: existing.resourceId } };
  }

  async complete(scope: IdemScope, result: StoredResponse) {
    await this.prisma.idempotencyRequest.update({
      where: { principalScope_route_key: scope },
      data: { status: 'COMPLETED', statusCode: result.statusCode, response: (result.body ?? null) as any, resourceId: result.resourceId ?? null },
    });
  }

  async abort(scope: IdemScope) {
    await this.prisma.idempotencyRequest.deleteMany({ where: { ...scope, status: 'IN_PROGRESS' } });
  }

  /** 키가 없으면 멱등성 없이 실행(선택), 있으면 저장·재생 */
  async run<T>(scope: IdemScope, body: unknown, fn: () => Promise<T>, statusCode = 201, required = false): Promise<{ statusCode: number; body: T }> {
    if (!scope.key) {
      if (required) throw new DomainError('IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요해요');
      return { statusCode, body: await fn() };
    }
    if (scope.key.length > 128) throw new DomainError('VALIDATION', 'Idempotency-Key가 너무 길어요');
    const { replay } = await this.begin(scope, this.hashBody(body));
    if (replay) return { statusCode: replay.statusCode, body: replay.body as T };
    try {
      const result = await fn();
      await this.complete(scope, { statusCode, body: result, resourceId: (result as any)?.id ?? null });
      return { statusCode, body: result };
    } catch (e) {
      await this.abort(scope).catch(() => undefined);
      throw e;
    }
  }
}
