/**
 * 创作流水线步骤的纯逻辑：把业务计数渲染成有序、带状态的 4 步引导。
 *
 * 设计意图：用户从对标文章到成稿的链路在后端是通的（ReferenceAccount →
 * SourceMaterial → Analysis → Topic → ContentProject），但前端散在 4 个页面，
 * 用户「无从下手」。这里把散点收敛成一条有序步骤，每步有明确的数量状态和跳转。
 */
export interface PipelineCounts {
  referenceAccounts: number;
  analysisRuns: number;
  topics: number;
  projects: number;
}

export interface PipelineStep {
  key: string;
  index: number;
  title: string;
  subtitle: string;
  to: string;
  count: number;
  countUnit: string;
  done: boolean;
  isCurrent: boolean;
  cta: string;
}

const STEP_DEFS = [
  {
    key: 'reference',
    title: '导入对标文章',
    subtitle: '建对标账号 → 选文件或粘贴文本导入文章',
    to: '/analysis?focus=import-materials',
    countKey: 'referenceAccounts' as const,
    countUnit: '个对标账号',
    cta: '去导入',
  },
  {
    key: 'decompose',
    title: '一键分析对标',
    subtitle: '赛道 / 受众 / 标题公式 / 生文提示词一次出结果',
    to: '/analysis?focus=analyze',
    countKey: 'analysisRuns' as const,
    countUnit: '次分析',
    cta: '去分析',
  },
  {
    key: 'topic',
    title: '生成选题',
    subtitle: '从拆解结果一键出新选题与标题',
    to: '/content?tab=topics',
    countKey: 'topics' as const,
    countUnit: '条选题',
    cta: '去生成',
  },
  {
    key: 'create',
    title: '正文创作',
    subtitle: '找增量 → 初稿 → 润色 → 检测 → 排版',
    to: '/drafts',
    countKey: 'projects' as const,
    countUnit: '个项目',
    cta: '去创作',
  },
];

function safeCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/**
 * 构建 4 步流水线。当前步骤 = 第一个还没产出数据的步骤；
 * 全部有数据则没有 current（都标完成），让用户自由回到任一步。
 */
export function buildPipelineSteps(counts: PipelineCounts): PipelineStep[] {
  const values: Record<string, number> = {
    referenceAccounts: safeCount(counts.referenceAccounts),
    analysisRuns: safeCount(counts.analysisRuns),
    topics: safeCount(counts.topics),
    projects: safeCount(counts.projects),
  };
  const firstUndone = STEP_DEFS.findIndex((step) => values[step.countKey] === 0);

  return STEP_DEFS.map((step, index) => ({
    key: step.key,
    index: index + 1,
    title: step.title,
    subtitle: step.subtitle,
    to: step.to,
    count: values[step.countKey],
    countUnit: step.countUnit,
    done: values[step.countKey] > 0,
    isCurrent: index === firstUndone,
    cta: step.cta,
  }));
}

/** 流水线整体进度百分比（0/25/50/75/100），用于顶部进度条。 */
export function pipelineProgress(steps: PipelineStep[]): number {
  if (!steps.length) return 0;
  return Math.round((steps.filter((step) => step.done).length / steps.length) * 100);
}
