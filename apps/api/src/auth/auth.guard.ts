import { CanActivate, ExecutionContext, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { TokenService } from './token.service';
import { ApiKeyService } from './api-key.service';
import type { Principal, PrincipalKind } from './principal';
import { forbidden } from '../common/errors/domain.error';

export const AUTH_KINDS = 'auth:kinds';
export const PLATFORM_ADMIN = 'auth:platformAdmin';
/** 허용 주체 종류. 비우면 모든 주체(로그인 필수). */
export const Auth = (...kinds: PrincipalKind[]) => SetMetadata(AUTH_KINDS, kinds);
/** 로그인 불필요(선택 인증: 토큰이 있으면 principal은 채운다) */
export const Public = () => SetMetadata(AUTH_KINDS, null);
/** 플랫폼 관리자 전용 (/admin/*) */
export const PlatformAdmin = () => SetMetadata(PLATFORM_ADMIN, true);

export type AuthedRequest = Request & { principal?: Principal; requestId?: string };

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService, private readonly apiKeys: ApiKeyService, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const kinds = this.reflector.getAllAndOverride<PrincipalKind[] | null | undefined>(AUTH_KINDS, [ctx.getHandler(), ctx.getClass()]);
    const adminOnly = this.reflector.getAllAndOverride<boolean | undefined>(PLATFORM_ADMIN, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const header = req.header('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
    let principal: Principal | null = null;
    if (token) principal = token.startsWith('rl_') ? await this.apiKeys.verify(token) : this.tokens.verify(token);
    if (principal) req.principal = principal;

    if (adminOnly) {
      if (!principal) throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: '로그인이 필요해요' });
      if (principal.kind !== 'user' || !principal.isPlatformAdmin) throw forbidden('플랫폼 관리자만 할 수 있어요');
      return true;
    }
    if (kinds === null || kinds === undefined) return true;
    if (!principal) throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: '로그인이 필요해요' });
    if (kinds.length > 0 && !kinds.includes(principal.kind)) throw new UnauthorizedException({ code: 'AUTH_REQUIRED', message: '이 작업에 맞는 인증이 아니에요' });
    return true;
  }
}
