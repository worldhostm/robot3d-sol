/** 계획서 5.2 enum. Prisma enum과 이름·값을 맞춘다. */

export const ORG_ROLES = ['VIEWER', 'MAINTAINER', 'ORG_ADMIN'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];
export const ROLE_RANK: Record<OrgRole, number> = { VIEWER: 1, MAINTAINER: 2, ORG_ADMIN: 3 };

export const VISIBILITIES = ['PUBLIC', 'ORG'] as const;
export type Visibility = (typeof VISIBILITIES)[number];

export const LIFE_BASES = ['CYCLES', 'HOURS', 'FLEX', 'DAYS'] as const;

export const DOC_KINDS = ['DATASHEET', 'MANUAL', 'DRAWING', 'CERT'] as const;
export type DocKind = (typeof DOC_KINDS)[number];

export const COMPAT_RELATIONS = ['COMPATIBLE', 'ALTERNATIVE'] as const;
export type CompatRelation = (typeof COMPAT_RELATIONS)[number];
export const COMPAT_TARGETS = ['ROBOT_MODEL', 'PART_MODEL'] as const;
export type CompatTarget = (typeof COMPAT_TARGETS)[number];

export const MODEL_VERSION_STATUSES = ['UPLOADED', 'CONVERTING', 'OPTIMIZING', 'MAPPING', 'REVIEW', 'PUBLISHED', 'FAILED'] as const;
export type ModelVersionStatus = (typeof MODEL_VERSION_STATUSES)[number];

export const MAPPING_SOURCES = ['MANUAL', 'AUTO', 'MIGRATED'] as const;
export type MappingSource = (typeof MAPPING_SOURCES)[number];

export const USAGE_SOURCES = ['API', 'EXCEL', 'MANUAL'] as const;
export const MAINTENANCE_TYPES = ['INSPECT', 'REPLACE', 'FAILURE', 'ADJUST'] as const;
export type MaintenanceType = (typeof MAINTENANCE_TYPES)[number];

export const JOB_TYPES = ['CONVERT', 'OPTIMIZE', 'THUMBNAIL', 'PUBLISH', 'ROLLUP', 'RECOMPUTE'] as const;
export const JOB_STATUSES = ['PENDING', 'LEASED', 'DONE', 'FAILED', 'DEAD'] as const;

export const IMPORT_KINDS = ['UNITS', 'USAGE'] as const;

export const API_KEY_SCOPES = ['usage:write'] as const;
export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

/** 숫자 사양 키 (S-02 범위 필터, part_spec_num.key) */
export const SPEC_NUM_KEYS = ['payload_kg', 'reach_mm', 'dof', 'stroke_mm', 'grip_n', 'weight_kg', 'torque_nm', 'power_w', 'speed_rpm', 'ratio'] as const;
export type SpecNumKey = (typeof SPEC_NUM_KEYS)[number];
