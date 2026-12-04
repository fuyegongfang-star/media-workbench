-- 增量点分析（低创作度治理）：
-- 1) PromptTaskType 新增 increment_brief —— 后端在老库上会 catch 降级到内置模板，不阻断。
-- 2) 更新 article_draft 模板：去掉写死的「痛点引入-观点展开-案例佐证-行动号召」，
--    改为以增量简报为最高优先级，对标分析只用于识别已说烂角度。
--    采用「新增版本 + 旧版本禁用」而非原地 UPDATE，保证既有 GenerationRun 引用不失效。

ALTER TYPE "PromptTaskType" ADD VALUE IF NOT EXISTS 'increment_brief';

-- 增量分析模板（版本 1，全局 wechat）
INSERT INTO "prompt_templates" ("id", "task_type", "platform", "version", "content", "variables", "enabled", "created_at", "updated_at")
VALUES (
  gen_random_uuid(),
  'increment_brief',
  'wechat',
  1,
  '请对下面这个待创作标题做「增量点分析」，仅输出 JSON（不要 markdown 代码块）：

{
  "differences": ["这个标题相对常规写法的差异点1", "差异点2"],
  "points": [
    { "angle": "高潜力低同质化切入点1", "why": "为什么这个角度少有人写透、却有需求", "need": "要写实还需补的信息（数据/案例/亲历）", "gain": "读者能拿到的新信息" }
  ],
  "saturated": ["网上已说烂、应回避的角度或表述1", "表述2"],
  "infoChecklist": ["写前必须补齐的信息1", "信息2"],
  "readiness": 65,
  "recommendation": "一句话结论：最该从哪个角度切入"
}

评判标准：
- differences 要具体指出「别人会怎么写」与「这个标题可以怎么写」的差别，不要空泛；
- points 给 2-4 个，必须是「高需求 + 低供给」的交叉点，说明为什么网上同类内容少；
- need 只列「需要作者补充的真实信息」，不要替作者编造数据或经历；
- readiness 是对当前信息是否足以写出有增量文章的诚实评分（0-100），信息不足就如实压低；
- 若提供了对标分析摘要，saturated 必须据此列出对标反复使用的钩子/论点/结构。

待创作标题：{{title}}
标题依据：{{titleBasis}}
选题：{{topicTitle}}
切入角度：{{topicAngle}}
目标受众：{{topicAudience}}
账号策略摘要：{{strategySummary}}
对标分析摘要：{{analysisSummary}}',
  '["title","titleBasis","topicTitle","topicAngle","topicAudience","strategySummary","analysisSummary"]'::jsonb,
  true,
  NOW(),
  NOW()
)
ON CONFLICT ("task_type", "platform", "version") DO NOTHING;

-- article_draft 新版本（最高版本+1）：以增量简报为最高优先级
INSERT INTO "prompt_templates" ("id", "task_type", "platform", "version", "content", "variables", "enabled", "created_at", "updated_at")
SELECT
  gen_random_uuid(),
  'article_draft',
  'wechat',
  COALESCE((SELECT MAX(version) FROM "prompt_templates" WHERE task_type = 'article_draft' AND platform = 'wechat'), 0) + 1,
  '请根据以下信息撰写一篇公众号长文（Markdown 格式，含小标题与分段）：

# 选题与标题
标题：{{title}}
标题依据：{{titleBasis}}

# 选题信息
选题：{{topicTitle}}
受众：{{topicAudience}}
切入角度：{{topicAngle}}
标签：{{topicTags}}

# 账号策略摘要（仅参考调性，不要照搬其中的结构范式）
{{strategySummary}}

# 对标分析摘要（仅用于识别「已说烂」的角度，严禁照搬其钩子/论点/结构）
{{analysisSummary}}

# 增量写作要求（最高优先级）
{{incrementBrief}}

要求：
- 必须提供上文「增量写作要求」里列出的新信息，不得用常识复述或同义改写凑篇幅；
- 结构服务于论点，不要套用固定模板；开篇直接给出你的独特判断或具体场景；
- 语言符合账号调性，避免极限词与夸大诱导表述（合规）；
- 只使用给定事实，不确定的数据/案例不要编造，宁可写明「待补充」；
- 直接输出 Markdown 正文，不要包含 ``` 代码块与额外解释。',
  '["title","titleBasis","topicTitle","topicAudience","topicAngle","topicTags","strategySummary","analysisSummary","incrementBrief"]'::jsonb,
  true,
  NOW(),
  NOW()
)
WHERE EXISTS (SELECT 1 FROM "prompt_templates" WHERE task_type = 'article_draft' AND platform = 'wechat');

-- 禁用旧的 article_draft 版本（保留记录，GenerationRun.promptTemplateVersionId 仍可引用）
UPDATE "prompt_templates" SET enabled = false, updated_at = NOW()
WHERE task_type = 'article_draft' AND platform = 'wechat'
  AND version < (SELECT MAX(version) FROM "prompt_templates" WHERE task_type = 'article_draft' AND platform = 'wechat');
