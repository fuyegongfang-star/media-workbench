-- 0027 对标一键闭环：素材清洗四字段 + 一次分析结果 + 分类归档资产
-- 只做 ADD COLUMN / CREATE TABLE / CREATE INDEX / ADD CONSTRAINT，
-- 不含 ALTER TYPE ... ADD VALUE，规避 PostgreSQL「同事务内使用新枚举值」的 P3009 故障。

ALTER TABLE "source_materials"
  ADD COLUMN IF NOT EXISTS "published_by" TEXT,
  ADD COLUMN IF NOT EXISTS "published_at" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "analysis_insights" (
  "id" TEXT NOT NULL,
  "reference_account_id" TEXT NOT NULL,
  "owned_account_id" TEXT,
  "source_account_name" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "material_count" INTEGER NOT NULL DEFAULT 0,
  "model" TEXT,
  "engine" TEXT NOT NULL DEFAULT 'llm',
  "result" JSONB NOT NULL,
  "error" TEXT,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "archived_at" TIMESTAMP(3),
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "analysis_insights_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "analysis_assets" (
  "id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "content" JSONB NOT NULL,
  "plain_text" TEXT,
  "insight_id" TEXT NOT NULL,
  "owned_account_id" TEXT,
  "source_account_name" TEXT,
  "tags" TEXT[] DEFAULT ARRAY[]::TEXT[] NOT NULL,
  "is_default" BOOLEAN NOT NULL DEFAULT false,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "deleted_at" TIMESTAMP(3),
  CONSTRAINT "analysis_assets_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "analysis_insights_reference_account_id_status_idx" ON "analysis_insights"("reference_account_id", "status");
CREATE INDEX IF NOT EXISTS "analysis_insights_created_at_idx" ON "analysis_insights"("created_at");
CREATE INDEX IF NOT EXISTS "analysis_assets_kind_is_default_idx" ON "analysis_assets"("kind", "is_default");
CREATE INDEX IF NOT EXISTS "analysis_assets_owned_account_id_kind_idx" ON "analysis_assets"("owned_account_id", "kind");
CREATE INDEX IF NOT EXISTS "analysis_assets_insight_id_idx" ON "analysis_assets"("insight_id");

DO $$
BEGIN
  ALTER TABLE "analysis_assets"
    ADD CONSTRAINT "analysis_assets_insight_id_fkey"
    FOREIGN KEY ("insight_id") REFERENCES "analysis_insights"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
