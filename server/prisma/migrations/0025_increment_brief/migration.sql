-- 增量点分析（低创作度治理）——第 1/2 步：仅新增枚举值。
-- 关键：PostgreSQL 中 ALTER TYPE ... ADD VALUE 与「在同一事务里使用该新值」
-- 不能放在同一个 migration 文件里（Prisma 对每个 migration 开一个事务），
-- 否则报 unsafe use of new value 导致整库迁移失败、api 容器起不来。
-- 新增值的 INSERT 已拆到 0026_increment_templates，等本文件事务提交后再执行。

ALTER TYPE "PromptTaskType" ADD VALUE IF NOT EXISTS 'increment_brief';
