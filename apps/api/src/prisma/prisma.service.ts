import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

export type Tx = Prisma.TransactionClient;

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    super({ log: process.env.PRISMA_LOG === 'query' ? ['query', 'warn', 'error'] : ['warn', 'error'] });
  }
  async onModuleInit() {
    await this.$connect();
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }

  /** READ COMMITTED 명시. deadlock(40P01)·serialization(40001)은 제한 횟수 재시도. */
  async withTx<T>(fn: (tx: Tx) => Promise<T>, opts?: { retries?: number; timeoutMs?: number }): Promise<T> {
    const retries = opts?.retries ?? 3;
    let attempt = 0;
    for (;;) {
      try {
        return await this.$transaction(fn, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: opts?.timeoutMs ?? 15_000, maxWait: 5_000 });
      } catch (e) {
        if (isRetryablePgError(e) && attempt < retries) {
          attempt += 1;
          await new Promise((r) => setTimeout(r, 20 * attempt + Math.random() * 30));
          continue;
        }
        throw e;
      }
    }
  }
}

export function isRetryablePgError(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    const code = (e.meta as any)?.code ?? (e as any).code;
    return code === '40P01' || code === '40001' || code === 'P2034';
  }
  return false;
}

export function isUniqueViolation(e: unknown): boolean {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002';
}
