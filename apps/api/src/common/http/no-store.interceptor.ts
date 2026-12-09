import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Response } from 'express';
import { Observable } from 'rxjs';

/** 6.9: 조직 범위 응답은 private, no-store. 공개 카탈로그는 컨트롤러가 PublicCache로 덮어쓴다. */
@Injectable()
export class NoStoreInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const res = ctx.switchToHttp().getResponse<Response>();
    if (!res.getHeader('Cache-Control')) res.setHeader('Cache-Control', 'private, no-store');
    return next.handle();
  }
}
