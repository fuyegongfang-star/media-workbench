import type { ChatMessage } from '../../generation/provider.contract';

// ============ 增量点分析（低创作度治理）============
// 纯函数：拿到标题 + 上下文 → 让 LLM 做「标题差异拆解 → 高潜力低同质化切入点 → 增量信息整理」，
// 产出结构化增量简报，供正文生成注入。不依赖数据库/密钥，可单测。

export interface IncrementInput {
  title: string;
  titleBasis?: string | null;
  topicTitle?: string;
  topicAngle?: string | null;
  topicAudience?: string | null;
  strategySummary?: string;
  analysisSummary?: string;
}

export interface IncrementPoint {
  /** 切入点名称（一句话）。 */
  angle: string;
  /** 为什么高潜力（与对标/常识的差异）。 */
  why: string;
  /** 需要补什么信息才写得实（数据/案例/经历）。 */
  need: string;
  /** 预期信息增量（一句话）。 */
  gain: string;
}

export interface IncrementBrief {
  /** 标题拆解出的差异化方向（与常规写法的不同）。 */
  differences: string[];
  /** 高潜力、低同质化切入点（2-4 个）。 */
  points: IncrementPoint[];
  /** 已说烂、应回避的表述/角度。 */
  saturated: string[];
  /** 写前必须补齐的信息清单。 */
  infoChecklist: string[];
  /** 信息充分度自评（0-100，模型给）。 */
  readiness: number;
  /** 一句话结论：最该从哪个角度切入。 */
  recommendation: string;
  /** 模型原样输出（解析失败时保留，不丢内容）。 */
  rawText?: string;
}

const INCREMENT_SYSTEM =
  '你是一名资深内容策略分析师，专精「反同质化选题」。你的任务不是复述网上已有的观点，' +
  '而是找到别人没写透、但读者确实需要的切入角度。你必须诚实评估信息是否充分，' +
  '不足时明确列出需要补什么，绝不编造数据或案例。仅按用户要求输出 JSON。';

/** 默认用户模板（DB 无 PromptTemplate 时兜底）。占位符见变量清单。 */
export const DEFAULT_INCREMENT_USER_TEMPLATE = `请对下面这个待创作标题做「增量点分析」，仅输出 JSON（不要 markdown 代码块）：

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

评判标准（重要）：
- differences 要具体指出「别人会怎么写」与「这个标题可以怎么写」的差别，不要空泛；
- points 给 2-4 个，必须是「高需求 + 低供给」的交叉点，说明为什么网上同类内容少；
- need 只列「需要作者补充的真实信息」，不要替作者编造数据或经历；
- readiness 是你对当前信息是否足以写出有增量文章的诚实评分（0-100），信息不足就如实压低；
- 若提供了对标分析摘要，saturated 必须据此列出对标反复使用的钩子/论点/结构。

待创作标题：{{title}}
标题依据：{{titleBasis}}
选题：{{topicTitle}}
切入角度：{{topicAngle}}
目标受众：{{topicAudience}}
账号策略摘要：{{strategySummary}}
对标分析摘要：{{analysisSummary}}`;

function asArray(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim()) return [v];
  return [];
}

function asString(v: unknown): string {
  if (typeof v === 'string') return v;
  if (v === null || v === undefined) return '';
  return String(v);
}

/** 纯函数：把 LLM 返回的任意对象规范化为增量简报，字段缺失给默认值。 */
export function normalizeIncrementBrief(input: Record<string, unknown>): IncrementBrief {
  const points: IncrementPoint[] = asArray(input.points)
    .filter((p): p is Record<string, unknown> => !!p && typeof p === 'object' && !Array.isArray(p))
    .map((p) => ({
      angle: asString(p.angle),
      why: asString(p.why),
      need: asString(p.need),
      gain: asString(p.gain),
    }))
    .filter((p) => p.angle.trim());
  const rawReadiness = Number(input.readiness);
  const readiness = Number.isFinite(rawReadiness)
    ? Math.max(0, Math.min(100, Math.round(rawReadiness)))
    : 0;
  return {
    differences: asArray(input.differences).map(asString).filter(Boolean),
    points,
    saturated: asArray(input.saturated).map(asString).filter(Boolean),
    infoChecklist: asArray(input.infoChecklist).map(asString).filter(Boolean),
    readiness,
    recommendation: asString(input.recommendation),
  };
}

/** 纯函数：从 JSON（可含 ``` 围栏）解析增量简报，失败返回 { rawText } 不丢内容。 */
export function parseIncrementBrief(raw: string): IncrementBrief {
  if (!raw) return normalizeIncrementBrief({ rawText: '' });
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    try {
      const obj = JSON.parse(s.slice(start, end + 1));
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        return normalizeIncrementBrief(obj as Record<string, unknown>);
      }
    } catch {
      /* 落到兜底 */
    }
  }
  return { ...normalizeIncrementBrief({}), rawText: raw };
}

/** 纯函数：渲染增量分析消息（system + user）。模板缺省用内置兜底。 */
export function renderIncrementMessages(input: IncrementInput, template?: string): ChatMessage[] {
  const userTpl = template && template.trim() ? template : DEFAULT_INCREMENT_USER_TEMPLATE;
  const user = userTpl
    .replace(/\{\{\s*title\s*\}\}/g, input.title ?? '')
    .replace(/\{\{\s*titleBasis\s*\}\}/g, input.titleBasis ?? '（无）')
    .replace(/\{\{\s*topicTitle\s*\}\}/g, input.topicTitle ?? '（未指定）')
    .replace(/\{\{\s*topicAngle\s*\}\}/g, input.topicAngle ?? '（未指定）')
    .replace(/\{\{\s*topicAudience\s*\}\}/g, input.topicAudience ?? '（不限）')
    .replace(/\{\{\s*strategySummary\s*\}\}/g, input.strategySummary ?? '（暂无策略）')
    .replace(/\{\{\s*analysisSummary\s*\}\}/g, input.analysisSummary ?? '（暂无对标分析）');
  return [
    { role: 'system', content: INCREMENT_SYSTEM },
    { role: 'user', content: user },
  ];
}

/**
 * 纯函数：把「用户勾选的切入点 + 补充的信息」渲染成可直接注入正文 prompt 的增量简报文本。
 * 只注入勾选的点，避免把全部候选塞进正文 prompt 稀释焦点。
 */
export function renderIncrementBriefForDraft(brief: IncrementBrief, opts: {
  selectedAngles?: string[];
  supplements?: string;
} = {}): string {
  const selected = Array.isArray(opts.selectedAngles) && opts.selectedAngles.length
    ? brief.points.filter((p) => opts.selectedAngles!.includes(p.angle))
    : brief.points;
  const lines: string[] = [];
  lines.push('【创作目标：提供信息增量，避免低创作度】');
  if (brief.recommendation) lines.push(`核心策略：${brief.recommendation}`);
  if (selected.length) {
    lines.push('必须落实的切入点（每个都要写具体，不能只提一句）：');
    selected.forEach((p, i) => {
      lines.push(`${i + 1}. ${p.angle}`);
      if (p.why) lines.push(`   - 差异化依据：${p.why}`);
      if (p.gain) lines.push(`   - 要给读者的新信息：${p.gain}`);
      if (p.need) lines.push(`   - 需写实的信息：${p.need}`);
    });
  }
  if (brief.saturated.length) {
    lines.push('必须回避的已说烂角度/表述（出现即视为同质化）：');
    brief.saturated.forEach((s) => lines.push(`- ${s}`));
  }
  if (opts.supplements?.trim()) {
    lines.push('作者补充的一手信息（必须真实用进正文，不得改写其事实）：');
    lines.push(opts.supplements.trim());
  }
  if (brief.infoChecklist.length && !opts.supplements?.trim()) {
    lines.push('提示：以下信息若缺失，文章信息增量会不足——');
    brief.infoChecklist.forEach((c) => lines.push(`- ${c}`));
  }
  return lines.join('\n');
}
