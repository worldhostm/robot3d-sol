import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type PartModel } from '@prisma/client';
import type { PartDocumentCreateInput, PartModelUpsertInput } from '@robolens/shared';
import { z } from 'zod';
import { partCompatSchema, partModelPatchSchema } from '@robolens/shared';
import { PrismaService, isUniqueViolation } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainError, notFound } from '../common/errors/domain.error';
import { ENV, type Env } from '../config/env';
import { STORAGE, type StoragePort } from '../files/storage.port';
import type { Principal } from '../auth/principal';

type PartPatch = z.infer<typeof partModelPatchSchema>;
type CompatInput = z.infer<typeof partCompatSchema>;

const PART_INCLUDE = { category: true, specNums: true, documents: { orderBy: { createdAt: 'asc' as const } }, compats: true } satisfies Prisma.PartModelInclude;
type PartWithRel = Prisma.PartModelGetPayload<{ include: typeof PART_INCLUDE }>;

@Injectable()
export class PartsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(STORAGE) private readonly storage: StoragePort,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // ---------- 관리자 ----------

  async create(actorId: string, input: PartModelUpsertInput) {
    try {
      const row = await this.prisma.withTx(async (tx) => {
        const created = await tx.partModel.create({ data: this.toData(input) as Prisma.PartModelUncheckedCreateInput });
        if (input.specNums.length) await tx.partSpecNum.createMany({ data: input.specNums.map((s) => ({ partModelId: created.id, key: s.key, value: s.value, unit: s.unit })) });
        await this.audit.log({ actorId, action: 'part.create', targetType: 'part_model', targetId: created.id, diff: { partNumber: input.partNumber } }, tx);
        return created;
      });
      return this.getById(row.id);
    } catch (e) {
      if (isUniqueViolation(e)) throw new DomainError('PART_NUMBER_TAKEN', '이미 등록된 품번이에요');
      throw e;
    }
  }

  async patch(actorId: string, id: string, input: PartPatch) {
    const before = await this.prisma.partModel.findUnique({ where: { id } });
    if (!before) throw notFound('부품');
    await this.prisma.withTx(async (tx) => {
      await tx.partModel.update({ where: { id }, data: this.toData(input) as Prisma.PartModelUncheckedUpdateInput });
      if (input.specNums) {
        await tx.partSpecNum.deleteMany({ where: { partModelId: id } });
        if (input.specNums.length) await tx.partSpecNum.createMany({ data: input.specNums.map((s) => ({ partModelId: id, key: s.key, value: s.value, unit: s.unit })) });
      }
      await this.audit.log({ actorId, action: 'part.update', targetType: 'part_model', targetId: id, diff: { fields: Object.keys(input) } }, tx);
    });
    return this.getById(id);
  }

  async remove(actorId: string, id: string) {
    const [nodes, units] = await Promise.all([this.prisma.assemblyNode.count({ where: { partModelId: id } }), this.prisma.partUnit.count({ where: { partModelId: id } })]);
    if (nodes || units) throw new DomainError('VALIDATION', '매핑되었거나 실물이 있는 부품은 삭제할 수 없어요', { nodes, units });
    const r = await this.prisma.partModel.deleteMany({ where: { id } });
    if (r.count === 0) throw notFound('부품');
    await this.audit.log({ actorId, action: 'part.delete', targetType: 'part_model', targetId: id });
  }

  async listAdmin(q: { cursor?: string; limit: number; search?: string; categoryId?: string }) {
    const where: Prisma.PartModelWhereInput = {
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.search ? { OR: [{ partNumber: { contains: q.search, mode: 'insensitive' } }, { name: { contains: q.search, mode: 'insensitive' } }] } : {}),
    };
    const rows = await this.prisma.partModel.findMany({
      where,
      include: { category: { select: { path: true } } },
      orderBy: { partNumber: 'asc' },
      take: q.limit + 1,
      ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > q.limit;
    if (hasMore) rows.pop();
    const next = hasMore ? rows[rows.length - 1]!.id : null;
    return { data: rows.map((p) => ({ id: p.id, partNumber: p.partNumber, name: p.name, maker: p.maker, category: p.category?.path ?? null, visibility: p.visibility, updatedAt: p.updatedAt })), meta: { nextCursor: next } };
  }

  async getById(id: string) {
    const p = await this.prisma.partModel.findUnique({ where: { id }, include: PART_INCLUDE });
    if (!p) throw notFound('부품');
    return this.toDetail(p);
  }

  // ---------- 문서 · 호환 ----------

  async addDocument(actorId: string, partId: string, input: PartDocumentCreateInput) {
    await this.assertExists(partId);
    const d = await this.prisma.partDocument.create({ data: { partModelId: partId, kind: input.kind, title: input.title, fileKey: input.fileKey, pageCount: input.pageCount ?? null } });
    await this.audit.log({ actorId, action: 'part.document.add', targetType: 'part_document', targetId: d.id });
    return { id: d.id, kind: d.kind, title: d.title, pageCount: d.pageCount, createdAt: d.createdAt };
  }

  async removeDocument(actorId: string, partId: string, docId: string) {
    const r = await this.prisma.partDocument.deleteMany({ where: { id: docId, partModelId: partId } });
    if (r.count === 0) throw notFound('문서');
    await this.audit.log({ actorId, action: 'part.document.remove', targetType: 'part_document', targetId: docId });
  }

  /** 문서 미리보기 서명 URL. 비공개 부품은 열람 권한 확인 */
  async documentUrl(docId: string, principal: Principal | undefined) {
    const d = await this.prisma.partDocument.findUnique({ where: { id: docId }, include: { partModel: true } });
    if (!d) throw notFound('문서');
    if (!(await this.canSee(d.partModel, principal))) throw notFound('문서');
    return { url: await this.storage.presignDownload(d.fileKey, this.env.SIGNED_URL_TTL_SEC), expiresInSec: this.env.SIGNED_URL_TTL_SEC };
  }

  async addCompat(actorId: string, partId: string, input: CompatInput) {
    await this.assertExists(partId);
    if (input.targetType === 'PART_MODEL' && input.targetId === partId) throw new DomainError('VALIDATION', '자기 자신과는 연결할 수 없어요');
    const target = input.targetType === 'PART_MODEL' ? await this.prisma.partModel.findUnique({ where: { id: input.targetId } }) : await this.prisma.robotModel.findUnique({ where: { id: input.targetId } });
    if (!target) throw notFound('대상');
    const row = await this.prisma.partCompat.upsert({
      where: { partModelId_targetType_targetId_relation: { partModelId: partId, targetType: input.targetType, targetId: input.targetId, relation: input.relation } },
      create: { partModelId: partId, ...input },
      update: {},
    });
    await this.audit.log({ actorId, action: 'part.compat.add', targetType: 'part_compat', targetId: row.id, diff: input });
    return row;
  }

  async removeCompat(actorId: string, partId: string, compatId: string) {
    const r = await this.prisma.partCompat.deleteMany({ where: { id: compatId, partModelId: partId } });
    if (r.count === 0) throw notFound('호환 정보');
    await this.audit.log({ actorId, action: 'part.compat.remove', targetType: 'part_compat', targetId: compatId });
  }

  // ---------- 공개 ----------

  async getByPartNumber(partNumber: string, principal: Principal | undefined) {
    const p = await this.prisma.partModel.findUnique({ where: { partNumber }, include: PART_INCLUDE });
    if (!p || !(await this.canSee(p, principal))) throw notFound('부품');
    const detail = this.toDetail(p);
    const [compatRobots, alternatives] = await Promise.all([
      this.prisma.robotModel.findMany({ where: { id: { in: p.compats.filter((c) => c.targetType === 'ROBOT_MODEL').map((c) => c.targetId) } }, select: { id: true, slug: true, name: true, maker: true } }),
      this.prisma.partModel.findMany({ where: { id: { in: p.compats.filter((c) => c.targetType === 'PART_MODEL').map((c) => c.targetId) }, visibility: 'PUBLIC' }, select: { id: true, partNumber: true, name: true } }),
    ]);
    return { ...detail, compatibleRobots: compatRobots, alternatives };
  }

  /** 이 부품이 들어간 로봇과 위치 (게시된 현재 버전 기준) → S-03 딥링크 */
  async robotsForPart(partNumber: string, principal: Principal | undefined) {
    const p = await this.prisma.partModel.findUnique({ where: { partNumber } });
    if (!p || !(await this.canSee(p, principal))) throw notFound('부품');
    const nodes = await this.prisma.assemblyNode.findMany({
      where: { partModelId: p.id, modelVersion: { currentOf: { isNot: null }, status: 'PUBLISHED' } },
      include: { modelVersion: { include: { robotModel: { select: { id: true, slug: true, name: true, maker: true, visibility: true } } } } },
    });
    const byRobot = new Map<string, { robot: { id: string; slug: string; name: string; maker: string }; nodes: { nodeId: string; name: string }[] }>();
    for (const n of nodes) {
      const r = n.modelVersion.robotModel;
      if (r.visibility !== 'PUBLIC' && !(principal?.kind === 'user' && principal.isPlatformAdmin)) continue;
      const e = byRobot.get(r.id) ?? { robot: { id: r.id, slug: r.slug, name: r.name, maker: r.maker }, nodes: [] };
      e.nodes.push({ nodeId: n.nodeId, name: n.name });
      byRobot.set(r.id, e);
    }
    return [...byRobot.values()];
  }

  // ---------- 내부 ----------

  private async canSee(p: PartModel, principal: Principal | undefined): Promise<boolean> {
    if (p.visibility === 'PUBLIC') return true;
    if (!principal) return false;
    if (principal.kind === 'user' && principal.isPlatformAdmin) return true;
    if (!p.ownerOrgId) return false;
    if (principal.kind === 'apiKey') return principal.orgId === p.ownerOrgId;
    const m = await this.prisma.orgMember.findUnique({ where: { orgId_userId: { orgId: p.ownerOrgId, userId: principal.userId } } });
    return !!m;
  }

  private async assertExists(id: string) {
    const n = await this.prisma.partModel.count({ where: { id } });
    if (!n) throw notFound('부품');
  }

  private toData(input: Partial<PartModelUpsertInput>): Record<string, unknown> {
    const d: Record<string, unknown> = {};
    for (const k of ['partNumber', 'name', 'maker', 'supplier', 'summary', 'material', 'surface', 'inspectInterval', 'visibility'] as const) {
      if (input[k] !== undefined) d[k] = input[k];
    }
    if (input.categoryId !== undefined) d.categoryId = input.categoryId;
    if (input.leadTimeDays !== undefined) d.leadTimeDays = input.leadTimeDays;
    if (input.keySpecs !== undefined) d.keySpecs = input.keySpecs;
    if (input.spec !== undefined) d.spec = input.spec;
    if (input.ratedLife !== undefined) {
      d.ratedLifeBasis = input.ratedLife?.basis ?? null;
      d.ratedLifeValue = input.ratedLife?.value ?? null;
    }
    if (input.ratedDays !== undefined) d.ratedDays = input.ratedDays;
    return d;
  }

  toDetail(p: PartWithRel) {
    return {
      id: p.id,
      partNumber: p.partNumber,
      name: p.name,
      category: p.category ? { id: p.category.id, path: p.category.path.split(' > ') } : null,
      maker: p.maker,
      supplier: p.supplier,
      leadTimeDays: p.leadTimeDays,
      summary: p.summary,
      keySpecs: p.keySpecs as { label: string; value: string; unit: string }[],
      spec: p.spec as Record<string, unknown>,
      specNums: p.specNums.map((s) => ({ key: s.key, value: Number(s.value), unit: s.unit })),
      material: p.material,
      surface: p.surface,
      ratedLife: p.ratedLifeBasis && p.ratedLifeValue ? { basis: p.ratedLifeBasis, value: Number(p.ratedLifeValue) } : null,
      ratedDays: p.ratedDays,
      inspectInterval: p.inspectInterval,
      thumbUrl: p.thumbKey ? this.storage.publicUrl(p.thumbKey) : null,
      visibility: p.visibility,
      ownerOrgId: p.ownerOrgId,
      documents: p.documents.map((d) => ({ id: d.id, kind: d.kind, title: d.title, pageCount: d.pageCount })),
      compats: p.compats.map((c) => ({ id: c.id, targetType: c.targetType, targetId: c.targetId, relation: c.relation })),
      updatedAt: p.updatedAt,
    };
  }
}
