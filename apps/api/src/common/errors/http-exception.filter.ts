import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodValidationException } from 'nestjs-zod';
import { DomainError } from './domain.error';
import { isRetryablePgError } from '../../prisma/prisma.service';

/** 7.1 오류 응답: { error: { code, message, details? }, requestId } */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request & { requestId?: string }>();
    const requestId = req.requestId;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: Record<string, unknown> = { code: 'INTERNAL', message: '일시적인 오류가 발생했어요', retryable: true };

    if (exception instanceof DomainError) {
      status = exception.status;
      body = { code: exception.code, message: exception.message, retryable: exception.retryable, details: exception.details };
    } else if (exception instanceof ZodValidationException) {
      status = 400;
      const z = exception.getZodError() as { issues?: { path: (string | number)[]; message: string }[] };
      body = { code: 'VALIDATION', message: '입력값을 확인해 주세요', details: { issues: z.issues?.map((i) => ({ path: i.path.join('.'), message: i.message })) } };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const r = exception.getResponse();
      body = typeof r === 'string' ? { code: codeFor(status), message: r } : { code: codeFor(status), ...(r as object) };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2023') {
      status = 400;
      body = { code: 'VALIDATION', message: '잘못된 식별자예요' };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError && exception.code === 'P2025') {
      status = 404;
      body = { code: 'NOT_FOUND', message: '대상을 찾을 수 없어요' };
    } else if (isRetryablePgError(exception)) {
      status = 503;
      body = { code: 'RETRYABLE', message: '잠시 후 다시 시도해 주세요', retryable: true };
    } else {
      this.logger.error(`unhandled ${requestId ?? ''}`, exception instanceof Error ? exception.stack : String(exception));
    }

    res.status(status).setHeader('Cache-Control', 'private, no-store').json({ error: body, requestId });
  }
}

function codeFor(status: number): string {
  switch (status) {
    case 400: return 'VALIDATION';
    case 401: return 'AUTH_REQUIRED';
    case 403: return 'FORBIDDEN';
    case 404: return 'NOT_FOUND';
    case 429: return 'RATE_LIMITED';
    default: return 'HTTP_' + status;
  }
}
