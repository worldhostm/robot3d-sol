import { z } from 'zod';
import { API_KEY_SCOPES, COMPAT_RELATIONS, COMPAT_TARGETS, DOC_KINDS, LIFE_BASES, ORG_ROLES, SPEC_NUM_KEYS, VISIBILITIES } from './enums.js';

/** 계획서 7장 요청 본문 zod 스키마. API(nestjs-zod)와 웹 폼(react-hook-form)이 공유한다. */

export const uuidSchema = z.uuid();
export const emailSchema = z.string().trim().toLowerCase().email().max(254);
export const passwordSchema = z.string().min(10, '비밀번호는 10자 이상').max(128);
export const slugSchema = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,62}[a-z0-9])?$/, '영문 소문자·숫자·하이픈 3~64자');
/** 품번: 영문·숫자·하이픈·점·슬래시 */
export const partNumberSchema = z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/, '품번 형식이 올바르지 않아요');

// ---- Auth ----
export const signupSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  name: z.string().trim().min(1).max(40),
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export type LoginInput = z.infer<typeof loginSchema>;

export const updateMeSchema = z.object({ name: z.string().trim().min(1).max(40).optional() });

// ---- Org ----
export const orgCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: slugSchema,
});
export type OrgCreateInput = z.infer<typeof orgCreateSchema>;

export const statusThresholdsSchema = z
  .object({ warn: z.number().min(1).max(100), replace: z.number().min(0).max(99) })
  .refine((t) => t.replace < t.warn, { message: '교체 임계값은 주의 임계값보다 작아야 해요' });

export const orgSettingsSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  statusThresholds: statusThresholdsSchema.optional(),
  /** 사용량 원시값 보존 개월 (기본 24) */
  usageRetentionMonths: z.number().int().min(1).max(120).optional(),
});
export type OrgSettingsInput = z.infer<typeof orgSettingsSchema>;

export const inviteCreateSchema = z.object({ email: emailSchema, role: z.enum(ORG_ROLES) });
export type InviteCreateInput = z.infer<typeof inviteCreateSchema>;

export const memberRoleSchema = z.object({ role: z.enum(ORG_ROLES) });

export const apiKeyCreateSchema = z.object({
  label: z.string().trim().min(1).max(60),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1).default(['usage:write']),
});

// ---- Catalog ----
export const categoryUpsertSchema = z.object({
  name: z.string().trim().min(1).max(60),
  parentId: uuidSchema.nullable().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});
export type CategoryUpsertInput = z.infer<typeof categoryUpsertSchema>;

export const keySpecSchema = z.object({ label: z.string().trim().min(1).max(40), value: z.string().trim().min(1).max(60), unit: z.string().trim().max(16) });

export const specNumSchema = z.object({
  key: z.enum(SPEC_NUM_KEYS),
  value: z.number().finite(),
  unit: z.string().trim().max(16),
});

export const ratedLifeSchema = z.object({ basis: z.enum(LIFE_BASES.filter((b) => b !== 'DAYS') as ['CYCLES', 'HOURS', 'FLEX']), value: z.number().positive() });

export const partModelUpsertSchema = z.object({
  partNumber: partNumberSchema,
  name: z.string().trim().min(1).max(120),
  categoryId: uuidSchema.nullable().optional(),
  maker: z.string().trim().max(80).default(''),
  supplier: z.string().trim().max(80).default(''),
  leadTimeDays: z.number().int().min(0).max(3650).nullable().optional(),
  summary: z.string().trim().max(300).default(''),
  /** 표시용 핵심 사양 (패널 개요 탭, 최대 6개) */
  keySpecs: z.array(keySpecSchema).max(6).default([]),
  /** 자유 사양 JSON (전체 사양표) */
  spec: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  /** 숫자 사양 (범위 필터) */
  specNums: z.array(specNumSchema).max(30).default([]),
  material: z.string().trim().max(80).default(''),
  surface: z.string().trim().max(80).default(''),
  ratedLife: ratedLifeSchema.nullable().optional(),
  ratedDays: z.number().int().positive().nullable().optional(),
  inspectInterval: z.string().trim().max(80).default(''),
  visibility: z.enum(VISIBILITIES).default('PUBLIC'),
});
export type PartModelUpsertInput = z.infer<typeof partModelUpsertSchema>;
export const partModelPatchSchema = partModelUpsertSchema.partial().omit({ partNumber: true });

export const partDocumentCreateSchema = z.object({
  kind: z.enum(DOC_KINDS),
  title: z.string().trim().min(1).max(120),
  fileKey: z.string().min(1).max(512),
  pageCount: z.number().int().min(0).nullable().optional(),
});
export type PartDocumentCreateInput = z.infer<typeof partDocumentCreateSchema>;

export const partCompatSchema = z.object({
  targetType: z.enum(COMPAT_TARGETS),
  targetId: uuidSchema,
  relation: z.enum(COMPAT_RELATIONS),
});

export const robotModelUpsertSchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(1).max(120),
  maker: z.string().trim().max(80).default(''),
  categoryId: uuidSchema.nullable().optional(),
  summary: z.string().trim().max(300).default(''),
  spec: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  specNums: z.array(specNumSchema).max(30).default([]),
  visibility: z.enum(VISIBILITIES).default('PUBLIC'),
});
export type RobotModelUpsertInput = z.infer<typeof robotModelUpsertSchema>;

// ---- Files ----
export const FILE_KINDS = ['PART_DOCUMENT', 'PART_THUMB', 'MODEL_SOURCE', 'MAINTENANCE_PHOTO', 'IMPORT_FILE'] as const;
export type FileKind = (typeof FILE_KINDS)[number];
export const presignSchema = z.object({
  kind: z.enum(FILE_KINDS),
  fileName: z.string().trim().min(1).max(200),
  contentType: z.string().trim().min(1).max(100),
  sizeBytes: z.number().int().positive(),
});
export type PresignInput = z.infer<typeof presignSchema>;

// ---- 공통 ----
export const cursorQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
