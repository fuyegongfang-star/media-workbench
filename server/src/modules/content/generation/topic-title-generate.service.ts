import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, TaskType } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { TasksService } from '../../tasks/tasks.service';
import { TaskHandlerRegistry } from '../../tasks/worker/task-handler.registry';
import { LlmProviderService } from '../../generation/llm-provider.service';
import { resolvePromptTemplate } from '../../generation/prompt-template-resolver.service';
import {
  clampCount,
  parseTitleCandidates,
  parseTopics,
  renderTitleGenMessages,
  renderTopicGenMessages,
  summarizeStrategy,
  type TitleDraft,
  type TopicDraft,
} from './topic-title.prompt';

interface TopicGenPayload {
  strategyId?: string | null;
  analysisId?: string | null;
  count?: number;
  model?: string;
  createdById?: string | null;
}

interface TitleGenPayload {
  topicId: string;
  count?: number;
  model?: string;
  createdById?: string | null;
}

/**
 * 选题/标题生成服务（T3.1）。
 * - generateTopics：建 TOPIC_GEN 任务并入队（Redis 不可用则 dispatched=false，待环境）。
 * - generateTitles：建 TITLE_GEN 任务并入队。
 * - runTopicGen：Worker 处理器——取策略/分析上下文 → 调 LlmProvider → 写 Topic[]（sourceType=ai_gen）。
 * - runTitleGen：Worker 处理器——取选题与策略上下文 → 调 LlmProvider → 写 TitleCandidate[]。
 * 处理器在 onModuleInit 注册到 TaskHandlerRegistry（深入设计 §4.3）。
 * 全部走 Prisma 参数绑定；密钥仅经 LlmProviderService 内存解密，绝不写日志。
 */
@Injectable()
export class TopicTitleGenerateService implements OnModuleInit {
  private readonly logger = new Logger(TopicTitleGenerateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tasks: TasksService,
    private readonly handlers: TaskHandlerRegistry,
    private readonly llm: LlmProviderService,
  ) {}

  onModuleInit(): void {
    this.handlers.register(TaskType.TOPIC_GEN, (p) => this.runTopicGen(p as TopicGenPayload));
    this.handlers.register(TaskType.TITLE_GEN, (p) => this.runTitleGen(p as TitleGenPayload));
    this.logger.log('已注册任务处理器：TOPIC_GEN（选题生成）、TITLE_GEN（标题生成）');
  }

  async generateTopics(
    input: { strategyId?: string; analysisId?: string; count?: number },
    userId?: string,
  ): Promise<{ taskId: string; dispatched: boolean }> {
    const count = clampCount(input.count, 5);
    const { task, dispatched } = await this.tasks.create(
      {
        taskType: TaskType.TOPIC_GEN,
        objectType: input.strategyId ? 'account_strategy' : input.analysisId ? 'analysis' : 'topic_gen',
        objectId: input.strategyId ?? input.analysisId ?? 'topic_gen',
        payload: {
          strategyId: input.strategyId ?? null,
          analysisId: input.analysisId ?? null,
          count,
          createdById: userId ?? null,
        } as Record<string, unknown>,
      },
      userId,
    );
    return { taskId: task.id, dispatched };
  }

  async generateTitles(
    input: { topicId: string; count?: number },
    userId?: string,
  ): Promise<{ taskId: string; dispatched: boolean }> {
    const count = clampCount(input.count, 8);
    const { task, dispatched } = await this.tasks.create(
      {
        taskType: TaskType.TITLE_GEN,
        objectType: 'topic',
        objectId: input.topicId,
        payload: {
          topicId: input.topicId,
          count,
          createdById: userId ?? null,
        } as Record<string, unknown>,
      },
      userId,
    );
    return { taskId: task.id, dispatched };
  }

  // ---------- 同步生成：点了就出结果，不再只回一个任务 ID ----------

  /**
   * 选题同步生成：一次 LLM 调用 → 直接写库 → 返回本次生成的完整选题。
   * 前端拿到后立刻渲染「本次生成」卡片并刷新列表，用户不需要再刷新或找任务。
   */
  async generateTopicsSync(
    input: { strategyId?: string; analysisId?: string; count?: number; model?: string },
    userId?: string,
  ): Promise<{ items: unknown[]; model: string | null }> {
    void userId;
    const built = await this.buildTopicDrafts({
      strategyId: input.strategyId ?? null,
      analysisId: input.analysisId ?? null,
      count: input.count,
      model: input.model,
    });
    if (!built.drafts.length) {
      throw new BadRequestException('模型这次没有返回可用的选题，请重试，或换一个模型 / 减少数量。');
    }
    return {
      items: await this.writeTopics(built.drafts, built.strategyId, built.analysisId),
      model: built.model,
    };
  }

  /** 标题同步生成：一次 LLM 调用 → 直接写库 → 返回本次生成的标题候选。 */
  async generateTitlesSync(
    topicId: string,
    count?: number,
    model?: string,
  ): Promise<{ items: unknown[]; model: string | null }> {
    const built = await this.buildTitleDrafts({ topicId, count, model });
    if (!built.drafts.length) {
      throw new BadRequestException('模型这次没有返回可用的标题，请重试，或换一个模型 / 减少数量。');
    }
    return { items: await this.writeTitles(built.drafts, topicId), model: built.model };
  }

  // ---------- 生成 + 写库（同步端点与 Worker 处理器共用同一套逻辑）----------

  private async buildTopicDrafts(payload: TopicGenPayload): Promise<{
    drafts: TopicDraft[];
    strategyId: string | null;
    analysisId: string | null;
    model: string | null;
  }> {
    const strategyId = payload?.strategyId ?? null;
    const analysisId = payload?.analysisId ?? null;
    const count = clampCount(payload?.count, 5);
    const [strategySummary, analysisSummary] = await Promise.all([
      this.buildStrategySummary(strategyId),
      this.buildAnalysisSummary(analysisId),
    ]);
    const accountId = await this.resolveAccountId(strategyId);
    const pt = await resolvePromptTemplate(this.prisma, 'topic_gen', 'wechat', accountId);
    const resolved = await this.llm.resolve(payload?.model);
    const messages = renderTopicGenMessages(
      { strategySummary, analysisSummary, count },
      pt?.content,
    );
    const result = await resolved.provider.chat(messages, {
      model: resolved.model,
      temperature: 0.7,
      maxTokens: 2500,
    });
    const { topics } = parseTopics(result.text);
    return { drafts: topics, strategyId, analysisId, model: resolved.model ?? null };
  }

  private async writeTopics(
    drafts: TopicDraft[],
    strategyId: string | null,
    analysisId: string | null,
  ) {
    const rows = [];
    for (const t of drafts) {
      rows.push(
        await this.prisma.client.topic.create({
          data: {
            strategyId,
            analysisId,
            title: t.title,
            audience: t.audience ?? null,
            angle: t.angle ?? null,
            status: 'draft',
            tags: (t.tags ?? []) as Prisma.InputJsonValue,
            sourceType: 'ai_gen',
          },
        }),
      );
    }
    this.logger.log(`选题生成完成：产出 ${rows.length} 个选题`);
    return rows;
  }

  private async buildTitleDrafts(
    payload: TitleGenPayload,
  ): Promise<{ drafts: TitleDraft[]; model: string | null }> {
    const topicId = payload?.topicId;
    if (!topicId) throw new Error('TITLE_GEN 缺少 topicId');
    const count = clampCount(payload?.count, 8);
    const topic = await this.prisma.client.topic.findUnique({ where: { id: topicId } });
    if (!topic) throw new NotFoundException(`选题不存在：${topicId}`);

    const strategySummary = await this.buildStrategySummary(topic.strategyId);
    const accountId = await this.resolveAccountId(topic.strategyId);
    const pt = await resolvePromptTemplate(this.prisma, 'title_gen', 'wechat', accountId);
    const resolved = await this.llm.resolve(payload?.model);
    const messages = renderTitleGenMessages(
      {
        topicTitle: topic.title,
        topicAngle: topic.angle ?? undefined,
        strategySummary,
        count,
      },
      pt?.content,
    );
    const result = await resolved.provider.chat(messages, {
      model: resolved.model,
      temperature: 0.8,
      maxTokens: 2500,
    });
    const { titles } = parseTitleCandidates(result.text);
    return { drafts: titles, model: resolved.model ?? null };
  }

  private async writeTitles(drafts: TitleDraft[], topicId: string) {
    const rows = [];
    for (const t of drafts) {
      rows.push(
        await this.prisma.client.titleCandidate.create({
          data: {
            topicId,
            text: t.text,
            basis: t.basis ?? null,
            score: t.score ?? null,
            tags: (t.tags ?? []) as Prisma.InputJsonValue,
            selected: false,
            status: 'draft',
          },
        }),
      );
    }
    this.logger.log(`标题生成完成：topic=${topicId} 产出 ${rows.length} 个标题`);
    return rows;
  }

  // ---------- Worker 处理器（旧异步链路保留，供后台任务与兼容调用）----------

  async runTopicGen(payload: TopicGenPayload): Promise<void> {
    const built = await this.buildTopicDrafts(payload);
    if (!built.drafts.length) {
      this.logger.warn('TOPIC_GEN 未解析到有效选题，已跳过写入（原文见任务日志）');
      return;
    }
    await this.writeTopics(built.drafts, built.strategyId, built.analysisId);
  }

  async runTitleGen(payload: TitleGenPayload): Promise<void> {
    const built = await this.buildTitleDrafts(payload);
    if (!built.drafts.length) {
      this.logger.warn('TITLE_GEN 未解析到有效标题，已跳过写入（原文见任务日志）');
      return;
    }
    await this.writeTitles(built.drafts, payload.topicId);
  }

  // ---------- 上下文构造 ----------

  private async buildStrategySummary(strategyId?: string | null): Promise<string> {
    if (!strategyId) return '';
    const s = await this.prisma.client.accountStrategy.findUnique({ where: { id: strategyId } });
    return s ? summarizeStrategy(s) : '';
  }

  /** 由策略 ID 反查归属账号（Topic / TitleCandidate 无 ownedAccountId，走策略间接关联）。 */
  private async resolveAccountId(strategyId?: string | null): Promise<string | null> {
    if (!strategyId) return null;
    const s = await this.prisma.client.accountStrategy.findUnique({
      where: { id: strategyId },
      select: { ownedAccountId: true },
    });
    return s?.ownedAccountId ?? null;
  }

  private async buildAnalysisSummary(analysisId?: string | null): Promise<string> {
    if (!analysisId) return '';
    const a = await this.prisma.client.analysis.findUnique({ where: { id: analysisId } });
    if (!a) return '';
    return typeof a.structured === 'object' && a.structured !== null
      ? JSON.stringify(a.structured)
      : '';
  }
}
