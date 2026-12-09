import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { MemberRequest } from './org-member.guard';

export const CurrentPrincipal = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<MemberRequest>().principal);
export const CurrentUserId = createParamDecorator((_: unknown, ctx: ExecutionContext): string => {
  const p = ctx.switchToHttp().getRequest<MemberRequest>().principal;
  if (!p || p.kind !== 'user') throw new Error('user principal required');
  return p.userId;
});
export const CurrentMember = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<MemberRequest>().member!);
