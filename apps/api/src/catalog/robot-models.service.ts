import { Inject, Injectable } from '@nestjs/common';
import type { Prisma, RobotModel } from '@prisma/client';
import type { RobotModelUpsertInput } from '@robolens/shared';
import { PrismaService, isUniqueViolation } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainError, notFound } from '../common/errors/domain.error';
import { STORAGE, type StoragePort } from '../files/storage.port';
import type { Principal } from '../auth/principal';

/** 로봇 모델 개요 CRUD. 버전·GLB·매니페스트는 S2(워커)·S3(매핑)에서 붙는다. */
@Injectable()
export class RobotModelsService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, @Inject(STORAGE) private readonly storage: StoragePort) {}

  async create(actorId: string, input: RobotModelUpsertInput) {
    try {
      const row = await this.prisma.robotModel.create({ data: this.toData(input) as Prisma.RobotModelUncheckedCreateInput });
      await this.audit.log({ actorId, action: 'robot_model.create', targetType: 'robot_model', targetId: row.id, diff: { slug: input.slug } });
      return this.toDetail(row);
    } catch (e) {
      if (isUniqueViolation(e)) throw new DomainError('SLUG_TAKEN', '이미 사용 중인 slug예요');
      throw e;
    }
  }

  async patch(actorId: string, id: string, input: Partial<RobotModelUpsertInput>) {
    const before = await this.prisma.robotModel.findUnique({ where: { id } });
    if (!before) throw notFound('로봇 모델');
    try {
      const row = await this.prisma.robotModel.update({ where: { id }, data: this.toData(input) });
      await this.audit.log({ actorId, action: 'robot_model.update', targetType: 'robot_model', targetId: id, diff: { fields: Object.keys(input) } });
      return this.toDetail(row);
    } catch (e) {
      if (isUniqueViolation(e)) throw new DomainError('SLUG_TAKEN', '이미 사용 중인 slug예요');
      throw e;
    }
  }

  async listAdmin() {
    const rows = await this.prisma.robotModel.findMany({ include: { currentVersion: { select: { version: true, status: true } }, _count: { select: { versions: true } } }, orderBy: { updatedAt: 'desc' } });
    return rows.map((r) => ({ ...this.toDetail(r), currentVersion: r.currentVersion, versionCount: r._count.versions }));
  }

  async listPublic(limit: number) {
    const rows = await this.prisma.robotModel.findMany({ where: { visibility: 'PUBLIC' }, include: { currentVersion: { select: { version: true, thumbKey: true, status: true } }, category: { select: { path: true } } }, orderBy: { createdAt: 'desc' }, take: limit });
    return rows.map((r) => ({ id: r.id, slug: r.slug, name: r.name, maker: r.maker, category: r.category?.path ?? null, summary: r.summary, thumbUrl: r.currentVersion?.thumbKey ? this.storage.publicUrl(r.currentVersion.thumbKey) : null, published: r.currentVersion?.status === 'PUBLISHED' }));
  }

  async getBySlug(slug: string, principal: Principal | undefined) {
    const r = await this.prisma.robotModel.findUnique({ where: { slug }, include: { category: true, currentVersion: true } });
    if (!r) throw notFound('로봇 모델');
    if (r.visibility !== 'PUBLIC') {
      const ok = principal?.kind === 'user' && (principal.isPlatformAdmin || (r.ownerOrgId && (await this.prisma.orgMember.count({ where: { orgId: r.ownerOrgId, userId: principal.userId } })) > 0));
      if (!ok) throw notFound('로봇 모델');
    }
    return {
      ...this.toDetail(r),
      category: r.category ? r.category.path.split(' > ') : null,
      currentVersion: r.currentVersion ? { id: r.currentVersion.id, version: r.currentVersion.version, status: r.currentVersion.status, publishedAt: r.currentVersion.publishedAt, thumbUrl: r.currentVersion.thumbKey ? this.storage.publicUrl(r.currentVersion.thumbKey) : null } : null,
    };
  }

  private toData(input: Partial<RobotModelUpsertInput>) {
    const d: Record<string, unknown> = {};
    for (const k of ['slug', 'name', 'maker', 'summary', 'visibility', 'spec', 'specNums'] as const) if (input[k] !== undefined) d[k] = input[k];
    if (input.categoryId !== undefined) d.categoryId = input.categoryId;
    return d as Prisma.RobotModelUncheckedUpdateInput;
  }

  private toDetail(r: RobotModel) {
    return { id: r.id, slug: r.slug, name: r.name, maker: r.maker, summary: r.summary, spec: r.spec as Record<string, unknown>, specNums: r.specNums as { key: string; value: number; unit: string }[], visibility: r.visibility, ownerOrgId: r.ownerOrgId, currentVersionId: r.currentVersionId, updatedAt: r.updatedAt };
  }
}
