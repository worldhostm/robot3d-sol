import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { OrgRole } from '@prisma/client';
import { ROLE_RANK, type ApiKeyScope, type InviteCreateInput, type OrgCreateInput, type OrgSettingsInput } from '@robolens/shared';
import { ENV, type Env } from '../config/env';
import { PrismaService, isUniqueViolation } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainError, notFound } from '../common/errors/domain.error';
import { ApiKeyService } from '../auth/api-key.service';
import type { MemberContext } from '../auth/principal';
import { MAIL, type MailPort } from './mail.port';

const INVITE_DAYS = 7;

@Injectable()
export class OrgsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly apiKeys: ApiKeyService,
    @Inject(MAIL) private readonly mail: MailPort,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** 첫 사용자가 ORG_ADMIN */
  async create(userId: string, input: OrgCreateInput) {
    try {
      return await this.prisma.withTx(async (tx) => {
        const org = await tx.org.create({ data: { name: input.name, slug: input.slug } });
        await tx.orgMember.create({ data: { orgId: org.id, userId, role: 'ORG_ADMIN' } });
        await this.audit.log({ orgId: org.id, actorId: userId, action: 'org.create', targetType: 'org', targetId: org.id }, tx);
        return this.publicOrg(org);
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new DomainError('SLUG_TAKEN', '이미 사용 중인 slug예요');
      throw e;
    }
  }

  async myOrgs(userId: string) {
    const rows = await this.prisma.orgMember.findMany({ where: { userId }, include: { org: true }, orderBy: { createdAt: 'asc' } });
    return rows.map((m) => ({ role: m.role, org: this.publicOrg(m.org) }));
  }

  async get(orgId: string) {
    const org = await this.prisma.org.findUnique({ where: { id: orgId }, include: { _count: { select: { members: true, robotUnits: true } } } });
    if (!org) throw notFound('조직');
    return { ...this.publicOrg(org), memberCount: org._count.members, robotUnitCount: org._count.robotUnits };
  }

  async updateSettings(m: MemberContext, input: OrgSettingsInput) {
    const before = await this.prisma.org.findUnique({ where: { id: m.orgId } });
    if (!before) throw notFound('조직');
    const org = await this.prisma.org.update({
      where: { id: m.orgId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.statusThresholds !== undefined ? { statusThresholds: input.statusThresholds } : {}),
        ...(input.usageRetentionMonths !== undefined ? { usageRetentionMonths: input.usageRetentionMonths } : {}),
      },
    });
    await this.audit.log({ orgId: m.orgId, actorId: m.userId, action: 'org.settings.update', targetType: 'org', targetId: m.orgId, diff: { before: { name: before.name, statusThresholds: before.statusThresholds, usageRetentionMonths: before.usageRetentionMonths }, after: input } });
    return this.publicOrg(org);
  }

  // ---- 초대 ----
  private hashToken(raw: string) {
    return createHash('sha256').update(raw).digest('hex');
  }

  async createInvite(m: MemberContext, input: InviteCreateInput) {
    const existing = await this.prisma.orgMember.findFirst({ where: { orgId: m.orgId, user: { email: input.email } } });
    if (existing) throw new DomainError('VALIDATION', '이미 이 조직의 구성원이에요');
    const raw = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
    const invite = await this.prisma.invite.create({
      data: { orgId: m.orgId, email: input.email, role: input.role, tokenHash: this.hashToken(raw), invitedBy: m.userId, expiresAt },
      include: { org: { select: { name: true } } },
    });
    const inviteUrl = `${this.env.WEB_BASE_URL}/invite/${raw}`;
    await this.mail.send({
      to: input.email,
      subject: `[RoboLens] ${invite.org.name} 초대`,
      text: `${invite.org.name}에 ${input.role} 역할로 초대되었습니다.\n${INVITE_DAYS}일 안에 아래 링크를 열어 수락해 주세요.\n${inviteUrl}`,
    });
    await this.audit.log({ orgId: m.orgId, actorId: m.userId, action: 'invite.create', targetType: 'invite', targetId: invite.id, diff: { email: input.email, role: input.role } });
    return { id: invite.id, email: invite.email, role: invite.role, expiresAt: invite.expiresAt, inviteUrl };
  }

  async listInvites(orgId: string) {
    const rows = await this.prisma.invite.findMany({ where: { orgId, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
    return rows.map((i) => ({ id: i.id, email: i.email, role: i.role, expiresAt: i.expiresAt, createdAt: i.createdAt }));
  }

  async revokeInvite(m: MemberContext, inviteId: string) {
    const r = await this.prisma.invite.deleteMany({ where: { id: inviteId, orgId: m.orgId, acceptedAt: null } });
    if (r.count === 0) throw notFound('초대');
    await this.audit.log({ orgId: m.orgId, actorId: m.userId, action: 'invite.revoke', targetType: 'invite', targetId: inviteId });
  }

  /** 단일 사용·7일. 이미 구성원이면 더 높은 역할로만 올린다 */
  async acceptInvite(userId: string, rawToken: string) {
    const invite = await this.prisma.invite.findUnique({ where: { tokenHash: this.hashToken(rawToken) }, include: { org: true } });
    if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) throw new DomainError('INVITE_INVALID', '초대 링크가 만료되었거나 이미 사용되었어요');
    const member = await this.prisma.withTx(async (tx) => {
      const current = await tx.orgMember.findUnique({ where: { orgId_userId: { orgId: invite.orgId, userId } } });
      const role: OrgRole = current && ROLE_RANK[current.role] > ROLE_RANK[invite.role] ? current.role : invite.role;
      const mem = await tx.orgMember.upsert({
        where: { orgId_userId: { orgId: invite.orgId, userId } },
        create: { orgId: invite.orgId, userId, role },
        update: { role },
      });
      await tx.invite.update({ where: { id: invite.id }, data: { acceptedAt: new Date(), acceptedBy: userId } });
      await this.audit.log({ orgId: invite.orgId, actorId: userId, action: 'invite.accept', targetType: 'invite', targetId: invite.id, diff: { role } }, tx);
      return mem;
    });
    return { role: member.role, org: this.publicOrg(invite.org) };
  }

  // ---- 구성원 ----
  async listMembers(orgId: string) {
    const rows = await this.prisma.orgMember.findMany({ where: { orgId }, include: { user: { select: { id: true, email: true, name: true } } }, orderBy: { createdAt: 'asc' } });
    return rows.map((m) => ({ userId: m.userId, role: m.role, email: m.user.email, name: m.user.name, joinedAt: m.createdAt }));
  }

  async setRole(m: MemberContext, targetUserId: string, role: OrgRole) {
    return this.prisma.withTx(async (tx) => {
      const target = await tx.orgMember.findUnique({ where: { orgId_userId: { orgId: m.orgId, userId: targetUserId } } });
      if (!target) throw notFound('구성원');
      if (target.role === 'ORG_ADMIN' && role !== 'ORG_ADMIN') await this.assertNotLastAdmin(tx, m.orgId, targetUserId);
      const updated = await tx.orgMember.update({ where: { id: target.id }, data: { role } });
      await this.audit.log({ orgId: m.orgId, actorId: m.userId, action: 'member.role', targetType: 'user', targetId: targetUserId, diff: { from: target.role, to: role } }, tx);
      return { userId: updated.userId, role: updated.role };
    });
  }

  async removeMember(m: MemberContext, targetUserId: string) {
    await this.prisma.withTx(async (tx) => {
      const target = await tx.orgMember.findUnique({ where: { orgId_userId: { orgId: m.orgId, userId: targetUserId } } });
      if (!target) throw notFound('구성원');
      if (target.role === 'ORG_ADMIN') await this.assertNotLastAdmin(tx, m.orgId, targetUserId);
      await tx.orgMember.delete({ where: { id: target.id } });
      await this.audit.log({ orgId: m.orgId, actorId: m.userId, action: 'member.remove', targetType: 'user', targetId: targetUserId }, tx);
    });
  }

  private async assertNotLastAdmin(tx: { orgMember: { count: (a: any) => Promise<number> } }, orgId: string, exceptUserId: string) {
    const others = await tx.orgMember.count({ where: { orgId, role: 'ORG_ADMIN', userId: { not: exceptUserId } } });
    if (others === 0) throw new DomainError('LAST_ORG_ADMIN', '마지막 조직 관리자는 내리거나 제거할 수 없어요');
  }

  // ---- API 키 ----
  async createApiKey(m: MemberContext, label: string, scopes: ApiKeyScope[]) {
    const k = this.apiKeys.generate();
    const row = await this.prisma.apiKey.create({ data: { orgId: m.orgId, keyHash: k.hash, prefix: k.prefix, label, scopes } });
    await this.audit.log({ orgId: m.orgId, actorId: m.userId, action: 'apikey.create', targetType: 'api_key', targetId: row.id, diff: { label, scopes } });
    // 원문 키는 이 응답에서만 한 번 보여준다
    return { id: row.id, label: row.label, prefix: row.prefix, scopes: row.scopes, createdAt: row.createdAt, key: k.raw };
  }

  async listApiKeys(orgId: string) {
    const rows = await this.prisma.apiKey.findMany({ where: { orgId, revokedAt: null }, orderBy: { createdAt: 'desc' } });
    return rows.map((r) => ({ id: r.id, label: r.label, prefix: r.prefix, scopes: r.scopes, lastUsedAt: r.lastUsedAt, createdAt: r.createdAt }));
  }

  async revokeApiKey(m: MemberContext, id: string) {
    const r = await this.prisma.apiKey.updateMany({ where: { id, orgId: m.orgId, revokedAt: null }, data: { revokedAt: new Date() } });
    if (r.count === 0) throw notFound('API 키');
    await this.audit.log({ orgId: m.orgId, actorId: m.userId, action: 'apikey.revoke', targetType: 'api_key', targetId: id });
  }

  private publicOrg(o: { id: string; name: string; slug: string; plan: string; statusThresholds: unknown; usageRetentionMonths: number; createdAt: Date }) {
    return { id: o.id, name: o.name, slug: o.slug, plan: o.plan, statusThresholds: o.statusThresholds as { warn: number; replace: number }, usageRetentionMonths: o.usageRetentionMonths, createdAt: o.createdAt };
  }
}
