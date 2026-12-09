import { Injectable } from '@nestjs/common';
import type { PartCategory } from '@prisma/client';
import type { CategoryUpsertInput } from '@robolens/shared';
import { PrismaService, isUniqueViolation } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { DomainError, notFound } from '../common/errors/domain.error';

export const CATEGORY_SEP = ' > ';

export interface CategoryNode {
  id: string;
  name: string;
  path: string;
  depth: number;
  sortOrder: number;
  thumbUrl: string | null;
  children: CategoryNode[];
}

/** 부품 분류 트리 (경로 문자열 "엔드이펙터 > 그리퍼 > 평행형"). 이름 변경 시 자손 경로를 함께 갱신한다. */
@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async tree(): Promise<CategoryNode[]> {
    const rows = await this.prisma.partCategory.findMany({ orderBy: [{ depth: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }] });
    const byId = new Map<string, CategoryNode>();
    const roots: CategoryNode[] = [];
    for (const r of rows) byId.set(r.id, { id: r.id, name: r.name, path: r.path, depth: r.depth, sortOrder: r.sortOrder, thumbUrl: null, children: [] });
    for (const r of rows) {
      const node = byId.get(r.id)!;
      if (r.parentId && byId.has(r.parentId)) byId.get(r.parentId)!.children.push(node);
      else roots.push(node);
    }
    return roots;
  }

  async list(): Promise<PartCategory[]> {
    return this.prisma.partCategory.findMany({ orderBy: [{ path: 'asc' }] });
  }

  async create(actorId: string, input: CategoryUpsertInput) {
    const parent = input.parentId ? await this.prisma.partCategory.findUnique({ where: { id: input.parentId } }) : null;
    if (input.parentId && !parent) throw notFound('상위 분류');
    const path = parent ? `${parent.path}${CATEGORY_SEP}${input.name}` : input.name;
    try {
      const row = await this.prisma.partCategory.create({ data: { name: input.name, parentId: parent?.id ?? null, path, depth: parent ? parent.depth + 1 : 0, sortOrder: input.sortOrder ?? 0 } });
      await this.audit.log({ actorId, action: 'category.create', targetType: 'part_category', targetId: row.id, diff: { path } });
      return row;
    } catch (e) {
      if (isUniqueViolation(e)) throw new DomainError('VALIDATION', '같은 상위 분류에 같은 이름이 이미 있어요');
      throw e;
    }
  }

  async update(actorId: string, id: string, input: Partial<CategoryUpsertInput>) {
    const row = await this.prisma.partCategory.findUnique({ where: { id } });
    if (!row) throw notFound('분류');
    if (input.parentId !== undefined && input.parentId !== row.parentId) throw new DomainError('VALIDATION', '분류 이동은 지원하지 않아요. 새로 만들고 부품을 옮겨 주세요');
    const name = input.name ?? row.name;
    return this.prisma.withTx(async (tx) => {
      const parent = row.parentId ? await tx.partCategory.findUnique({ where: { id: row.parentId } }) : null;
      const newPath = parent ? `${parent.path}${CATEGORY_SEP}${name}` : name;
      const updated = await tx.partCategory.update({ where: { id }, data: { name, path: newPath, sortOrder: input.sortOrder ?? row.sortOrder } });
      if (newPath !== row.path) {
        const descendants = await tx.partCategory.findMany({ where: { path: { startsWith: `${row.path}${CATEGORY_SEP}` } } });
        for (const d of descendants) {
          await tx.partCategory.update({ where: { id: d.id }, data: { path: newPath + d.path.slice(row.path.length) } });
        }
      }
      await this.audit.log({ actorId, action: 'category.update', targetType: 'part_category', targetId: id, diff: { from: row.path, to: newPath } }, tx);
      return updated;
    });
  }

  async remove(actorId: string, id: string) {
    const [children, parts, robots] = await Promise.all([
      this.prisma.partCategory.count({ where: { parentId: id } }),
      this.prisma.partModel.count({ where: { categoryId: id } }),
      this.prisma.robotModel.count({ where: { categoryId: id } }),
    ]);
    if (children || parts || robots) throw new DomainError('VALIDATION', '하위 분류나 소속 부품·로봇이 있어 삭제할 수 없어요', { children, parts, robots });
    const r = await this.prisma.partCategory.deleteMany({ where: { id } });
    if (r.count === 0) throw notFound('분류');
    await this.audit.log({ actorId, action: 'category.delete', targetType: 'part_category', targetId: id });
  }

  /** 시드·엑셀용: 경로 배열로 찾거나 만든다 */
  async ensurePath(names: string[]): Promise<PartCategory | null> {
    let parent = null as PartCategory | null;
    for (const name of names) {
      const cur: PartCategory | null = parent;
      const parentId: string | null = cur ? cur.id : null;
      const found: PartCategory | null = await this.prisma.partCategory.findFirst({ where: { parentId, name } });
      parent = found ?? (await this.prisma.partCategory.create({ data: { name, parentId, path: cur ? `${cur.path}${CATEGORY_SEP}${name}` : name, depth: cur ? cur.depth + 1 : 0 } }));
    }
    return parent;
  }
}
