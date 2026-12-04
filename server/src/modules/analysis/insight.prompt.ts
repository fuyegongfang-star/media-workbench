/**
 * 对标一键分析：结构化产出（账号画像 / 爆款标题公式 / 反推生文提示词）。
 * 纯函数模块，无 DB / 无 LLM 依赖，可单测。
 *
 * 设计要点：
 * - 一次 LLM 调用产出三类结果，不再让用户分「拆解 → 账号汇总 → 策略版本」多步流转。
 * - 无模型 / 模型失败时用 buildRulesInsight 做确定性兜底，链路照样走通，绝不静默失败。
 * - 反推提示词的 userTemplate 只允许白名单占位符，保证能直接喂给文章生成的渲染器。
 */
import type { ChatMessage } from '../generation/provider.contract';

export interface InsightMaterialInput {
  title: string;
  publishedBy: string | null;
  publishedAt: string | null;
  body: string;
}

export interface InsightProfile {
  niche: string;
  nicheTags: string[];
  audience: { who: string; painPoints: string[]; scenarios: string[] };
  positioning: string;
  contentPillars: string[];
  tone: string;
  structure: string;
  postingRhythm: string;
  evidence: string[];
}

export interface TitleFormula {
  formula: string;
  why: string;
  examples: string[];
}

export interface ReversePrompt {
  systemRole: string;
  userTemplate: string;
  variables: string[];
  usageTips: string;
}

export interface InsightCore {
  profile: InsightProfile;
  titleFormulas: TitleFormula[];
  reversePrompt: ReversePrompt;
}

export const ALLOWED_PROMPT_VARS = [
  'title', 'titleBasis', 'topicTitle', 'topicAudience', 'topicAngle',
  'topicTags', 'strategySummary', 'analysisSummary', 'incrementBrief',
] as const;

const INSIGHT_SYSTEM_ROLE =
  '你是一名资深新媒体内容策略分析师。你会从同一账号的多篇对标文章里，反推出这个账号的赛道与受众画像、' +
  '可复用的爆款标题公式，以及一套能直接拿来生成同风格新文章的提示词。只依据给定素材归纳，不要编造数据。严格按要求输出 JSON。';

const INSIGHT_USER_TEMPLATE = `请分析对标账号「{{accountName}}」的以下 {{count}} 篇真实文章，仅输出 JSON（不要 markdown 代码块）：
{
  "profile": {
    "niche": "赛道（一句话，如：职场效率与个人成长）",
    "nicheTags": ["赛道关键词1", "赛道关键词2"],
    "audience": { "who": "目标人群画像（一句话）", "painPoints": ["核心痛点1", "核心痛点2"], "scenarios": ["典型场景1"] },
    "positioning": "账号定位与差异化（一句话）",
    "contentPillars": ["常写栏目/主题1", "常写栏目/主题2"],
    "tone": "风格调性（一句话）",
    "structure": "常见文章结构（一句话）",
    "postingRhythm": "发文节奏（依据素材日期判断；无日期写「样本不足」）",
    "evidence": ["归纳依据1：引用具体标题或内容特征"]
  },
  "titleFormulas": [
    { "formula": "可复用标题公式（如：数字 + 反常识判断 + 具体收益）", "why": "为什么这类标题在此账号有效", "examples": ["素材里的真实标题1"] }
  ],
  "reversePrompt": {
    "systemRole": "一段可直接用作生文 system 的角色设定，包含该账号的视角、语气与合规底线",
    "userTemplate": "一段可直接用作生文 user 的提示词模板，必须只用这些占位符：{{title}} {{topicTitle}} {{topicAudience}} {{topicAngle}} {{analysisSummary}} {{strategySummary}} {{incrementBrief}}；要求模型写出有信息增量的原创内容，严禁照搬对标文章的钩子与结构",
    "variables": ["title", "topicTitle", "analysisSummary"],
    "usageTips": "使用建议（一句话）"
  }
}
要求：titleFormulas 给 3 条左右，examples 必须来自下面给出的真实标题；profile 的每个结论都要能在素材里找到依据。

以下是 {{count}} 篇素材（发文账号 / 发文时间 / 标题 / 正文节选）：
{{materials}}`;

/** 每篇正文送入模型的上限，避免超出上下文；规则兜底仍用完整统计。 */
const MAX_BODY_CHARS = 1400;

export function renderInsightMessages(
  materials: InsightMaterialInput[],
  accountName: string,
): ChatMessage[] {
  const list = materials
    .map((m, i) => {
      const by = m.publishedBy || '（未标注）';
      const at = m.publishedAt ? m.publishedAt.slice(0, 10) : '（未标注）';
      const body = (m.body ?? '').slice(0, MAX_BODY_CHARS);
      return `--- 第 ${i + 1} 篇 ---\n发文账号：${by}\n发文时间：${at}\n标题：${m.title}\n正文节选：${body}`;
    })
    .join('\n\n');
  const user = INSIGHT_USER_TEMPLATE
    .replace(/\{\{\s*accountName\s*\}\}/g, accountName || '未命名对标账号')
    .replace(/\{\{\s*count\s*\}\}/g, String(materials.length))
    .replace(/\{\{\s*materials\s*\}\}/g, list || '（无素材）');
  return [
    { role: 'system', content: INSIGHT_SYSTEM_ROLE },
    { role: 'user', content: user },
  ];
}

function asObject(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function asString(v: unknown, fallback = ''): string {
  if (typeof v === 'string' && v.trim()) return v.trim();
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}
function asStrings(v: unknown): string[] {
  if (!Array.isArray(v)) return typeof v === 'string' && v.trim() ? [v.trim()] : [];
  return v.map((x) => asString(x)).filter(Boolean).slice(0, 20);
}

/** 剔除模板里不在白名单的占位符，避免模型看到 {{unknown}} 后照抄。 */
export function sanitizeUserTemplate(raw: string): string {
  let s = (raw ?? '').trim();
  s = s.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (all, name: string) =>
    (ALLOWED_PROMPT_VARS as readonly string[]).includes(name) ? all : '',
  );
  if (!s) s = DEFAULT_REVERSE_USER_TEMPLATE;
  if (!/\{\{\s*title\s*\}\}/.test(s)) s += `\n\n本次标题：{{title}}`;
  return s;
}

export const DEFAULT_REVERSE_USER_TEMPLATE = `请围绕以下选题写一篇原创长文（Markdown）：

标题：{{title}}
标题依据：{{titleBasis}}
选题：{{topicTitle}}
受众：{{topicAudience}}
切入角度：{{topicAngle}}
标签：{{topicTags}}

# 账号策略参考（只借鉴调性，不要照搬结构）
{{strategySummary}}

# 对标账号已写过的角度（用来避开，严禁复述）
{{analysisSummary}}

# 本次必须提供的信息增量
{{incrementBrief}}

要求：开篇给出你自己的判断或具体场景；结构服务于论点；只使用给定事实，不确定的数据写明「待补充」；直接输出 Markdown 正文。`;

/** 把 LLM 返回的任意对象规范化成 InsightCore，缺字段补安全默认值。 */
export function normalizeInsightCore(input: Record<string, unknown>, accountName: string): InsightCore {
  const p = asObject(input.profile);
  const a = asObject(p.audience);
  const rp = asObject(input.reversePrompt);
  const formulas = Array.isArray(input.titleFormulas)
    ? input.titleFormulas
        .map((f) => asObject(f))
        .filter((f) => asString(f.formula))
        .map((f) => ({
          formula: asString(f.formula),
          why: asString(f.why, '从样本标题中归纳出的高频句式'),
          examples: asStrings(f.examples).slice(0, 4),
        }))
        .slice(0, 8)
    : [];
  const variables = asStrings(rp.variables).filter((v) =>
    (ALLOWED_PROMPT_VARS as readonly string[]).includes(v),
  );
  return {
    profile: {
      niche: asString(p.niche, '未识别赛道（模型未给出）'),
      nicheTags: asStrings(p.nicheTags),
      audience: {
        who: asString(a.who, '未识别目标人群'),
        painPoints: asStrings(a.painPoints),
        scenarios: asStrings(a.scenarios),
      },
      positioning: asString(p.positioning, '未识别账号定位'),
      contentPillars: asStrings(p.contentPillars),
      tone: asString(p.tone, '平实陈述'),
      structure: asString(p.structure, '未归纳出固定结构'),
      postingRhythm: asString(p.postingRhythm, '样本不足'),
      evidence: asStrings(p.evidence),
    },
    titleFormulas: formulas.length ? formulas : buildRulesInsight([], accountName).titleFormulas,
    reversePrompt: {
      systemRole: asString(rp.systemRole, `你是一名资深内容创作者，请写出有信息增量的原创长文，参考「${accountName}」的选题视角但不照搬其表达。`),
      userTemplate: sanitizeUserTemplate(asString(rp.userTemplate)),
      variables: variables.length ? variables : [...ALLOWED_PROMPT_VARS],
      usageTips: asString(rp.usageTips, '在写作工作台选中本提示词后，点「AI 生成初稿」即按此模板创作。'),
    },
  };
}

/** 从 LLM 文本稳健解析 JSON；失败返回 null 交由调用方降级。 */
export function parseInsightJson(raw: string, accountName: string): InsightCore | null {
  if (!raw) return null;
  let s = raw.trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    const obj = JSON.parse(s.slice(start, end + 1));
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    return normalizeInsightCore(obj as Record<string, unknown>, accountName);
  } catch {
    return null;
  }
}

// ============ 规则兜底：无 LLM Key / 模型失败时仍给出可归档的真实结论 ============

const STOP_WORDS = new Set([
  '如何', '为什么', '怎么', '什么', '一个', '这个', '那个', '我们', '你们', '他们',
  '可以', '应该', '就是', '不是', '没有', '真的', '其实', '这些', '那些', '还是',
  '自己', '一下', '关于', '对于', '通过', '因为', '所以', '但是', '如果', '已经',
]);

export function titlePatterns(title: string): string[] {
  const out: string[] = [];
  if (/\d/.test(title)) out.push('数字量化');
  if (/[?？]/.test(title)) out.push('提问式');
  if (/[：:]/.test(title)) out.push('冒号分段');
  if (/[！!]/.test(title)) out.push('强情绪');
  if (/(为什么|凭什么|真相|其实|别再|千万别|原来|不是|误区|错了|反转)/.test(title)) out.push('反常识纠偏');
  if (/(清单|指南|方法|步骤|技巧|法则|原则|全解析|一文)/.test(title)) out.push('清单干货');
  if (/(最|第一|唯一|彻底|完全|绝对)/.test(title)) out.push('极限断言');
  if (title.length > 24) out.push('长信息量标题');
  return out;
}

function topBigrams(titles: string[], limit: number): string[] {
  const freq = new Map<string, number>();
  for (const t of titles) {
    const han = (t ?? '').replace(/[^\u4e00-\u9fa5]/g, '');
    for (let i = 0; i + 2 <= han.length; i++) {
      const g = han.slice(i, i + 2);
      if (STOP_WORDS.has(g)) continue;
      freq.set(g, (freq.get(g) ?? 0) + 1);
    }
  }
  return [...freq.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([g]) => g);
}

function postingRhythmOf(materials: InsightMaterialInput[]): string {
  const days = materials
    .map((m) => (m.publishedAt ? Date.parse(m.publishedAt) : NaN))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b)
    .map((n) => Math.floor(n / 86400000));
  if (days.length < 2) return '样本中缺少可识别的发文时间，暂无法判断节奏';
  const gaps: number[] = [];
  for (let i = 1; i < days.length; i++) {
    const g = days[i] - days[i - 1];
    if (g > 0) gaps.push(g);
  }
  if (!gaps.length) return '有日期的样本集中在同一天，暂无法判断节奏';
  gaps.sort((a, b) => a - b);
  const mid = gaps[Math.floor(gaps.length / 2)];
  return `约每 ${mid} 天一篇（基于 ${days.length} 篇带日期的样本）`;
}

/** 确定性规则兜底：不编造受众，只做可从样本验证的统计归纳。 */
export function buildRulesInsight(materials: InsightMaterialInput[], accountName: string): InsightCore {
  const titles = materials.map((m) => m.title).filter(Boolean);
  const tags = topBigrams(titles, 6);
  const patternCount = new Map<string, string[]>();
  for (const t of titles) {
    for (const p of titlePatterns(t)) {
      const arr = patternCount.get(p) ?? [];
      if (arr.length < 3) arr.push(t);
      patternCount.set(p, arr);
    }
  }
  const ranked = [...patternCount.entries()].sort((a, b) => b[1].length - a[1].length);
  const formulas: TitleFormula[] = ranked.slice(0, 3).map(([p, examples]) => ({
    formula: `${p} + 主题关键词 + 具体收益/场景`,
    why: `${examples.length} 篇样本标题命中「${p}」特征，是该账号反复使用的句式`,
    examples,
  }));
  if (!formulas.length) {
    formulas.push({
      formula: '主题关键词 + 陈述式结论',
      why: '样本标题未命中常见爆款特征，先按最朴素的陈述式归纳',
      examples: titles.slice(0, 3),
    });
  }
  const tone = ranked[0]?.[0] === '强情绪' ? '情绪化、直给' : ranked[0]?.[0] === '提问式' ? '提问式、互动感强' : '平实陈述';
  const painPoints = titles.filter((t) => /(焦虑|困|难|坑|错|亏|累|迷茫|瓶颈|踩过)/.test(t)).slice(0, 5);
  return {
    profile: {
      niche: tags.length ? `${tags.slice(0, 3).join(' / ')} 相关赛道（规则提取，建议配置模型后重算）` : '样本不足，未能识别赛道',
      nicheTags: tags,
      audience: {
        who: '规则兜底未识别人群画像；配置模型后自动重算',
        painPoints,
        scenarios: [],
      },
      positioning: `以「${tags.slice(0, 3).join('、') || '未识别主题'}」为主要选题方向`,
      contentPillars: tags.slice(0, 5),
      tone,
      structure: '规则兜底不归纳文章结构；配置模型后自动重算',
      postingRhythm: postingRhythmOf(materials),
      evidence: [`基于「${accountName}」的 ${titles.length} 篇素材标题与发文时间做词频/句式统计`],
    },
    titleFormulas: formulas,
    reversePrompt: {
      systemRole: `你是一名资深内容创作者。请模仿「${accountName}」的选题视角（${tags.slice(0, 3).join('、') || '通用'}），但必须给出自己的判断与新增信息，严禁照搬对标文章的钩子、论点与结构；不编造数据，不确定的事实写明「待补充」。`,
      userTemplate: DEFAULT_REVERSE_USER_TEMPLATE,
      variables: [...ALLOWED_PROMPT_VARS],
      usageTips: '这是未配置模型时的规则兜底模板；在「系统设置 → AI 供应商」配置模型后，重新一键分析可得到更贴合账号的表述。',
    },
  };
}
