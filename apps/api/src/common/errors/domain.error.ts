import { ERROR_CODES, type ErrorCode } from '@robolens/shared';

export class DomainError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly details?: Record<string, unknown>,
    readonly retryable = false,
  ) {
    super(message ?? code);
    this.status = ERROR_CODES[code];
  }
}

/** 6.9: 타 조직 자원은 403이 아니라 404 (존재 노출 방지) */
export const notFound = (what: string) => new DomainError('NOT_FOUND', `${what}을(를) 찾을 수 없어요`);
export const forbidden = (msg = '권한이 없어요') => new DomainError('FORBIDDEN', msg);
export const validation = (msg: string, details?: Record<string, unknown>) => new DomainError('VALIDATION', msg, details);
