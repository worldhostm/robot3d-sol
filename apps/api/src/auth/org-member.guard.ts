import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { OrgRole } from '@robolens/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { forbidden, notFound } from '../common/errors/domain.error';
import type { AuthedRequest } from './auth.guard';
import { ROLE_RANK, type MemberContext } from './principal';

export const MIN_ROLE = 'org:minRole';
/** 조직 소속 필수 (:orgId 경로). 최소 역할 지정. 비소속은 404(존재 노출 방지, 6.9). */
export const OrgMember = (minRole: OrgRole = 'VIEWER') => SetMetadata(MIN_ROLE, minRole);

export type MemberRequest = AuthedRequest & { member?: MemberContext };

@Injectable()
export class OrgMemberGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly reflector: Reflector) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const minRole = this.reflector.getAllAndOverride<OrgRole | undefined>(MIN_ROLE, [ctx.getHandler(), ctx.getClass()]);
    if (!minRole) return true;
    const req = ctx.switchToHttp().getRequest<MemberRequest>();
    const p = req.principal;
    const orgId = (req.params as Record<string, string>)?.orgId;
    if (!orgId || !/^[0-9a-f-]{36}$/i.test(orgId)) throw notFound('조직');
    if (!p) throw forbidden('로그인이 필요해요');

    if (p.kind === 'apiKey') {
      if (p.orgId !== orgId) throw notFound('조직');
      if (ROLE_RANK[minRole] > ROLE_RANK.MAINTAINER) throw forbidden('API 키로는 할 수 없는 작업이에요');
      req.member = { orgId, userId: p.apiKeyId, role: 'MAINTAINER', viaPlatformAdmin: false };
      return true;
    }

    const m = await this.prisma.orgMember.findUnique({ where: { orgId_userId: { orgId, userId: p.userId } } });
    if (!m) {
      // 6.9: 플랫폼 관리자는 지원 목적 읽기만 허용하고 감사 기록
      if (p.isPlatformAdmin && req.method === 'GET') {
        const exists = await this.prisma.org.findUnique({ where: { id: orgId }, select: { id: true } });
        if (!exists) throw notFound('조직');
        await this.audit.log({ orgId, actorId: p.userId, action: 'platform_admin.read', targetType: 'org', targetId: orgId, requestId: req.requestId });
        req.member = { orgId, userId: p.userId, role: 'ORG_ADMIN', viaPlatformAdmin: true };
        return true;
      }
      throw notFound('조직');
    }
    if (ROLE_RANK[m.role] < ROLE_RANK[minRole]) throw forbidden(`${minRole} 이상 권한이 필요해요`);
    req.member = { orgId, userId: p.userId, role: m.role, viaPlatformAdmin: false };
    return true;
  }
}
