-- CreateEnum
CREATE TYPE "OrgRole" AS ENUM ('VIEWER', 'MAINTAINER', 'ORG_ADMIN');

-- CreateEnum
CREATE TYPE "Visibility" AS ENUM ('PUBLIC', 'ORG');

-- CreateEnum
CREATE TYPE "LifeBasis" AS ENUM ('CYCLES', 'HOURS', 'FLEX', 'DAYS');

-- CreateEnum
CREATE TYPE "DocKind" AS ENUM ('DATASHEET', 'MANUAL', 'DRAWING', 'CERT');

-- CreateEnum
CREATE TYPE "CompatTarget" AS ENUM ('ROBOT_MODEL', 'PART_MODEL');

-- CreateEnum
CREATE TYPE "CompatRelation" AS ENUM ('COMPATIBLE', 'ALTERNATIVE');

-- CreateEnum
CREATE TYPE "ModelVersionStatus" AS ENUM ('UPLOADED', 'CONVERTING', 'OPTIMIZING', 'MAPPING', 'REVIEW', 'PUBLISHED', 'FAILED');

-- CreateEnum
CREATE TYPE "MappingSource" AS ENUM ('MANUAL', 'AUTO', 'MIGRATED');

-- CreateEnum
CREATE TYPE "LifeStatus" AS ENUM ('OK', 'WARN', 'REPLACE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "UsageSource" AS ENUM ('API', 'EXCEL', 'MANUAL');

-- CreateEnum
CREATE TYPE "MaintenanceType" AS ENUM ('INSPECT', 'REPLACE', 'FAILURE', 'ADJUST');

-- CreateEnum
CREATE TYPE "ImportKind" AS ENUM ('UNITS', 'USAGE');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('VALIDATING', 'HAS_ERRORS', 'READY', 'APPLIED');

-- CreateEnum
CREATE TYPE "JobType" AS ENUM ('CONVERT', 'OPTIMIZE', 'THUMBNAIL', 'PUBLISH', 'ROLLUP', 'RECOMPUTE');

-- CreateEnum
CREATE TYPE "JobStatus" AS ENUM ('PENDING', 'LEASED', 'DONE', 'FAILED', 'DEAD');

-- CreateEnum
CREATE TYPE "IdempotencyStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateTable
CREATE TABLE "org" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "plan" TEXT NOT NULL DEFAULT 'pilot',
    "status_thresholds" JSONB NOT NULL DEFAULT '{"warn":80,"replace":20}',
    "usage_retention_months" INTEGER NOT NULL DEFAULT 24,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "org_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_platform_admin" BOOLEAN NOT NULL DEFAULT false,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_member" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "OrgRole" NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "org_member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invite" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "OrgRole" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "invited_by" UUID NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "accepted_at" TIMESTAMP(3),
    "accepted_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_token" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "family_id" UUID NOT NULL,
    "device_label" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_token_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_key" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "key_hash" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "scopes" TEXT[],
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "api_key_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_category" (
    "id" UUID NOT NULL,
    "parent_id" UUID,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "depth" INTEGER NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "thumb_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "part_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_model" (
    "id" UUID NOT NULL,
    "part_number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category_id" UUID,
    "maker" TEXT NOT NULL DEFAULT '',
    "supplier" TEXT NOT NULL DEFAULT '',
    "lead_time_days" INTEGER,
    "summary" TEXT NOT NULL DEFAULT '',
    "key_specs" JSONB NOT NULL DEFAULT '[]',
    "spec" JSONB NOT NULL DEFAULT '{}',
    "material" TEXT NOT NULL DEFAULT '',
    "surface" TEXT NOT NULL DEFAULT '',
    "rated_life_basis" "LifeBasis",
    "rated_life_value" DECIMAL(18,2),
    "rated_days" INTEGER,
    "inspect_interval" TEXT NOT NULL DEFAULT '',
    "thumb_key" TEXT,
    "visibility" "Visibility" NOT NULL DEFAULT 'PUBLIC',
    "owner_org_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "part_model_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_spec_num" (
    "part_model_id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" DECIMAL(18,4) NOT NULL,
    "unit" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "part_spec_num_pkey" PRIMARY KEY ("part_model_id","key")
);

-- CreateTable
CREATE TABLE "part_document" (
    "id" UUID NOT NULL,
    "part_model_id" UUID NOT NULL,
    "kind" "DocKind" NOT NULL,
    "title" TEXT NOT NULL,
    "file_key" TEXT NOT NULL,
    "page_count" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "part_document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_compat" (
    "id" UUID NOT NULL,
    "part_model_id" UUID NOT NULL,
    "target_type" "CompatTarget" NOT NULL,
    "target_id" UUID NOT NULL,
    "relation" "CompatRelation" NOT NULL,

    CONSTRAINT "part_compat_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "robot_model" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "maker" TEXT NOT NULL DEFAULT '',
    "category_id" UUID,
    "summary" TEXT NOT NULL DEFAULT '',
    "spec" JSONB NOT NULL DEFAULT '{}',
    "spec_nums" JSONB NOT NULL DEFAULT '[]',
    "visibility" "Visibility" NOT NULL DEFAULT 'PUBLIC',
    "owner_org_id" UUID,
    "current_version_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "robot_model_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_version" (
    "id" UUID NOT NULL,
    "robot_model_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "ModelVersionStatus" NOT NULL DEFAULT 'UPLOADED',
    "source_key" TEXT,
    "source_format" TEXT,
    "low_glb_key" TEXT,
    "hi_prefix" TEXT,
    "thumb_key" TEXT,
    "poly_count_src" INTEGER,
    "poly_count_low" INTEGER,
    "size_src" BIGINT,
    "size_low" BIGINT,
    "manifest_etag" TEXT,
    "published_at" TIMESTAMP(3),
    "previous_version_id" UUID,
    "failure_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "model_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assembly_node" (
    "id" UUID NOT NULL,
    "model_version_id" UUID NOT NULL,
    "parent_id" UUID,
    "path" TEXT NOT NULL,
    "depth" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "cad_name" TEXT NOT NULL,
    "node_id" TEXT NOT NULL,
    "part_model_id" UUID,
    "is_fastener" BOOLEAN NOT NULL DEFAULT false,
    "selectable" BOOLEAN NOT NULL DEFAULT true,
    "explode_dir" DOUBLE PRECISION[],
    "explode_dist_mm" DOUBLE PRECISION,
    "assembly_order" INTEGER,
    "bbox" JSONB NOT NULL,
    "hi_asset" TEXT,
    "mapping_source" "MappingSource",
    "mapping_score" DOUBLE PRECISION,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "assembly_node_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dimension" (
    "id" UUID NOT NULL,
    "model_version_id" UUID NOT NULL,
    "assembly_node_id" UUID,
    "label" TEXT NOT NULL,
    "value_mm" DOUBLE PRECISION NOT NULL,
    "anchor_a" JSONB NOT NULL,
    "anchor_b" JSONB NOT NULL,
    "drawing_key" TEXT,

    CONSTRAINT "dimension_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "robot_unit" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "robot_model_id" UUID NOT NULL,
    "serial" TEXT NOT NULL,
    "public_code" TEXT NOT NULL,
    "line" TEXT NOT NULL DEFAULT '',
    "cell" TEXT NOT NULL DEFAULT '',
    "location" TEXT NOT NULL DEFAULT '',
    "installed_at" TIMESTAMP(3),
    "operating_hours" DECIMAL(14,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "robot_unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "part_unit" (
    "id" UUID NOT NULL,
    "robot_unit_id" UUID NOT NULL,
    "assembly_node_id" UUID NOT NULL,
    "part_model_id" UUID NOT NULL,
    "serial" TEXT NOT NULL,
    "lot" TEXT NOT NULL DEFAULT '',
    "manufactured_at" TIMESTAMP(3),
    "installed_at" TIMESTAMP(3) NOT NULL,
    "removed_at" TIMESTAMP(3),
    "warranty_until" TIMESTAMP(3),
    "latest_usage" DECIMAL(18,2),
    "latest_usage_at" TIMESTAMP(3),
    "usage_rate_30d" DECIMAL(18,4),
    "remaining_pct" DECIMAL(5,1),
    "status" "LifeStatus" NOT NULL DEFAULT 'UNKNOWN',
    "estimated_replace_at" TIMESTAMP(3),
    "computed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "part_unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usage_reading" (
    "part_unit_id" UUID NOT NULL,
    "at" TIMESTAMP(3) NOT NULL,
    "cumulative_value" DECIMAL(18,2) NOT NULL,
    "source" "UsageSource" NOT NULL,

    CONSTRAINT "usage_reading_pkey" PRIMARY KEY ("part_unit_id","at")
);

-- CreateTable
CREATE TABLE "usage_daily" (
    "part_unit_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "value_end" DECIMAL(18,2) NOT NULL,
    "delta" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "usage_daily_pkey" PRIMARY KEY ("part_unit_id","day")
);

-- CreateTable
CREATE TABLE "maintenance_log" (
    "id" UUID NOT NULL,
    "part_unit_id" UUID NOT NULL,
    "robot_unit_id" UUID NOT NULL,
    "type" "MaintenanceType" NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "performed_by" UUID NOT NULL,
    "performed_at" TIMESTAMP(3) NOT NULL,
    "replaced_by_part_unit_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachment" (
    "id" UUID NOT NULL,
    "owner_type" TEXT NOT NULL,
    "owner_id" UUID NOT NULL,
    "file_key" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batch" (
    "id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "kind" "ImportKind" NOT NULL,
    "file_key" TEXT NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'VALIDATING',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "error_rows" INTEGER NOT NULL DEFAULT 0,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "import_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_row" (
    "id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "row_no" INTEGER NOT NULL,
    "payload" JSONB NOT NULL,
    "errors" JSONB NOT NULL DEFAULT '[]',
    "applied" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "import_row_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "job" (
    "id" UUID NOT NULL,
    "type" "JobType" NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "status" "JobStatus" NOT NULL DEFAULT 'PENDING',
    "run_after" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leased_until" TIMESTAMP(3),
    "lease_owner" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL DEFAULT 3,
    "last_error" TEXT,
    "progress" INTEGER NOT NULL DEFAULT 0,
    "model_version_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "org_id" UUID,
    "actor_id" UUID,
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" TEXT,
    "diff" JSONB,
    "request_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_request" (
    "id" UUID NOT NULL,
    "principal_scope" TEXT NOT NULL,
    "route" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "status" "IdempotencyStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "status_code" INTEGER,
    "response" JSONB,
    "resource_id" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_request_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "org_slug_key" ON "org"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "user_email_key" ON "user"("email");

-- CreateIndex
CREATE INDEX "org_member_user_id_idx" ON "org_member"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "org_member_org_id_user_id_key" ON "org_member"("org_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "invite_token_hash_key" ON "invite"("token_hash");

-- CreateIndex
CREATE INDEX "invite_org_id_idx" ON "invite"("org_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_token_token_hash_key" ON "refresh_token"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_token_user_id_idx" ON "refresh_token"("user_id");

-- CreateIndex
CREATE INDEX "refresh_token_family_id_idx" ON "refresh_token"("family_id");

-- CreateIndex
CREATE UNIQUE INDEX "api_key_key_hash_key" ON "api_key"("key_hash");

-- CreateIndex
CREATE INDEX "api_key_org_id_idx" ON "api_key"("org_id");

-- CreateIndex
CREATE INDEX "part_category_path_idx" ON "part_category"("path");

-- CreateIndex
CREATE UNIQUE INDEX "part_category_parent_id_name_key" ON "part_category"("parent_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "part_model_part_number_key" ON "part_model"("part_number");

-- CreateIndex
CREATE INDEX "part_model_category_id_idx" ON "part_model"("category_id");

-- CreateIndex
CREATE INDEX "part_model_visibility_idx" ON "part_model"("visibility");

-- CreateIndex
CREATE INDEX "part_spec_num_key_value_idx" ON "part_spec_num"("key", "value");

-- CreateIndex
CREATE INDEX "part_document_part_model_id_idx" ON "part_document"("part_model_id");

-- CreateIndex
CREATE INDEX "part_compat_target_type_target_id_idx" ON "part_compat"("target_type", "target_id");

-- CreateIndex
CREATE UNIQUE INDEX "part_compat_part_model_id_target_type_target_id_relation_key" ON "part_compat"("part_model_id", "target_type", "target_id", "relation");

-- CreateIndex
CREATE UNIQUE INDEX "robot_model_slug_key" ON "robot_model"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "robot_model_current_version_id_key" ON "robot_model"("current_version_id");

-- CreateIndex
CREATE INDEX "robot_model_visibility_idx" ON "robot_model"("visibility");

-- CreateIndex
CREATE UNIQUE INDEX "model_version_robot_model_id_version_key" ON "model_version"("robot_model_id", "version");

-- CreateIndex
CREATE INDEX "assembly_node_model_version_id_path_idx" ON "assembly_node"("model_version_id", "path");

-- CreateIndex
CREATE INDEX "assembly_node_part_model_id_idx" ON "assembly_node"("part_model_id");

-- CreateIndex
CREATE UNIQUE INDEX "assembly_node_model_version_id_node_id_key" ON "assembly_node"("model_version_id", "node_id");

-- CreateIndex
CREATE INDEX "dimension_model_version_id_idx" ON "dimension"("model_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "robot_unit_public_code_key" ON "robot_unit"("public_code");

-- CreateIndex
CREATE INDEX "robot_unit_org_id_idx" ON "robot_unit"("org_id");

-- CreateIndex
CREATE UNIQUE INDEX "robot_unit_org_id_serial_key" ON "robot_unit"("org_id", "serial");

-- CreateIndex
CREATE INDEX "part_unit_robot_unit_id_assembly_node_id_idx" ON "part_unit"("robot_unit_id", "assembly_node_id");

-- CreateIndex
CREATE INDEX "part_unit_status_idx" ON "part_unit"("status");

-- CreateIndex
CREATE INDEX "maintenance_log_robot_unit_id_performed_at_idx" ON "maintenance_log"("robot_unit_id", "performed_at");

-- CreateIndex
CREATE INDEX "maintenance_log_part_unit_id_idx" ON "maintenance_log"("part_unit_id");

-- CreateIndex
CREATE INDEX "attachment_owner_type_owner_id_idx" ON "attachment"("owner_type", "owner_id");

-- CreateIndex
CREATE INDEX "import_batch_org_id_idx" ON "import_batch"("org_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_row_batch_id_row_no_key" ON "import_row"("batch_id", "row_no");

-- CreateIndex
CREATE INDEX "job_status_run_after_idx" ON "job"("status", "run_after");

-- CreateIndex
CREATE INDEX "job_model_version_id_idx" ON "job"("model_version_id");

-- CreateIndex
CREATE INDEX "audit_log_org_id_created_at_idx" ON "audit_log"("org_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_log_target_type_target_id_idx" ON "audit_log"("target_type", "target_id");

-- CreateIndex
CREATE INDEX "idempotency_request_expires_at_idx" ON "idempotency_request"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_request_principal_scope_route_key_key" ON "idempotency_request"("principal_scope", "route", "key");

-- AddForeignKey
ALTER TABLE "org_member" ADD CONSTRAINT "org_member_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_member" ADD CONSTRAINT "org_member_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invite" ADD CONSTRAINT "invite_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invite" ADD CONSTRAINT "invite_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_token" ADD CONSTRAINT "refresh_token_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_key" ADD CONSTRAINT "api_key_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_category" ADD CONSTRAINT "part_category_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "part_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_model" ADD CONSTRAINT "part_model_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "part_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_model" ADD CONSTRAINT "part_model_owner_org_id_fkey" FOREIGN KEY ("owner_org_id") REFERENCES "org"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_spec_num" ADD CONSTRAINT "part_spec_num_part_model_id_fkey" FOREIGN KEY ("part_model_id") REFERENCES "part_model"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_document" ADD CONSTRAINT "part_document_part_model_id_fkey" FOREIGN KEY ("part_model_id") REFERENCES "part_model"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_compat" ADD CONSTRAINT "part_compat_part_model_id_fkey" FOREIGN KEY ("part_model_id") REFERENCES "part_model"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "robot_model" ADD CONSTRAINT "robot_model_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "part_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "robot_model" ADD CONSTRAINT "robot_model_owner_org_id_fkey" FOREIGN KEY ("owner_org_id") REFERENCES "org"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "robot_model" ADD CONSTRAINT "robot_model_current_version_id_fkey" FOREIGN KEY ("current_version_id") REFERENCES "model_version"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "model_version" ADD CONSTRAINT "model_version_robot_model_id_fkey" FOREIGN KEY ("robot_model_id") REFERENCES "robot_model"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_node" ADD CONSTRAINT "assembly_node_model_version_id_fkey" FOREIGN KEY ("model_version_id") REFERENCES "model_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_node" ADD CONSTRAINT "assembly_node_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "assembly_node"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assembly_node" ADD CONSTRAINT "assembly_node_part_model_id_fkey" FOREIGN KEY ("part_model_id") REFERENCES "part_model"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dimension" ADD CONSTRAINT "dimension_model_version_id_fkey" FOREIGN KEY ("model_version_id") REFERENCES "model_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dimension" ADD CONSTRAINT "dimension_assembly_node_id_fkey" FOREIGN KEY ("assembly_node_id") REFERENCES "assembly_node"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "robot_unit" ADD CONSTRAINT "robot_unit_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "robot_unit" ADD CONSTRAINT "robot_unit_robot_model_id_fkey" FOREIGN KEY ("robot_model_id") REFERENCES "robot_model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_unit" ADD CONSTRAINT "part_unit_robot_unit_id_fkey" FOREIGN KEY ("robot_unit_id") REFERENCES "robot_unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_unit" ADD CONSTRAINT "part_unit_assembly_node_id_fkey" FOREIGN KEY ("assembly_node_id") REFERENCES "assembly_node"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "part_unit" ADD CONSTRAINT "part_unit_part_model_id_fkey" FOREIGN KEY ("part_model_id") REFERENCES "part_model"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_reading" ADD CONSTRAINT "usage_reading_part_unit_id_fkey" FOREIGN KEY ("part_unit_id") REFERENCES "part_unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usage_daily" ADD CONSTRAINT "usage_daily_part_unit_id_fkey" FOREIGN KEY ("part_unit_id") REFERENCES "part_unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_log" ADD CONSTRAINT "maintenance_log_part_unit_id_fkey" FOREIGN KEY ("part_unit_id") REFERENCES "part_unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_log" ADD CONSTRAINT "maintenance_log_robot_unit_id_fkey" FOREIGN KEY ("robot_unit_id") REFERENCES "robot_unit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_log" ADD CONSTRAINT "maintenance_log_performed_by_fkey" FOREIGN KEY ("performed_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_log" ADD CONSTRAINT "maintenance_log_replaced_by_part_unit_id_fkey" FOREIGN KEY ("replaced_by_part_unit_id") REFERENCES "part_unit"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "org"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_row" ADD CONSTRAINT "import_row_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "import_batch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "job" ADD CONSTRAINT "job_model_version_id_fkey" FOREIGN KEY ("model_version_id") REFERENCES "model_version"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "org"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 같은 장착 위치(robot_unit × assembly_node)의 현재 부품은 하나 (6.3 POSITION_OCCUPIED). Prisma 는 부분 유니크 인덱스를 표현하지 못해 SQL 로 추가.
CREATE UNIQUE INDEX "part_unit_current_position_key" ON "part_unit"("robot_unit_id", "assembly_node_id") WHERE "removed_at" IS NULL;
