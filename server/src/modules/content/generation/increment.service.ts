import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { LlmProviderService } from '../../generation/llm-provider.service';
import { resolvePromptTemplate } from '../../generation/prompt-template-resolver.service';
import {
  parseIncrementBrief,
  renderIncrementMessages,
  type IncrementBrief,
  type IncrementInput,
} from './increment.prompt';

/**
 * 增量点分析（低创作度治理）。
 *
 * 同步调用 LLM（交互式：用户点了就看结果，不走队列）：
 * 标题差异拆解 → 高潜力低同质化切入点 → 增量信息清单 → 信息充分度评分。
 * 结果存入 ContentProject.contextSnapshot.incrementBrief（现有 JSON 字段，零迁移），
 * 正文生成时读取并按用户勾选注入 prompt。
 */
@Injectable()
export class IncrementService {
  private readonly logger = new Logger(IncrementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmProviderService,
  ) {}

  /** 读取项目当前增量简报（供前端刷新/回填）。 */
  async get(projectId: string) {
    const project = await this.prisma.client.contentProject.findUnique({ where: { id: projectId } });
    if (!project) throw new NotFoundException(`内容项目不存在：${projectId}`);
    const snap = (project.contextSnapshot ?? {}) as Record<string, unknown>;
    return {
      brief: (snap['incrementBrief'] as IncrementBrief | undefined) ?? null,
      selectedAngles: (snap['incrementSelected'] as string[] | undefined) ?? [],
      supplements: typeof snap['incrementSupplements'] === 'string' ? snap['incrementSupplements'] : '',
    };
  }

  /**
   * 运行增量分析：组装项目快照 → 解析模板 → LLM → 规范化简报 → 写回快照。
   * 不要求先有正文；只需立项时的标题/选题/策略/对标摘要。
   */
  async analyze(projectId: string, opts: { model?: string; userId?: string } = {}) {
    const project = await this.prisma.client.contentProject.findUnique({ where: { id: projectId } });
    if (!project) throw new NotFoundException(`内容项目不存在：${projectId}`);
    const snap = (project.contextSnapshot ?? {}) as Record<string, unknown>;
    const topic = (snap['topic'] ?? {}) as Record<string, unknown>;
    const title = typeof snap['title'] === 'string' ? snap['title'] : '';
    if (!title.trim()) throw new BadRequestException('项目缺少标题，无法做增量点分析');

    const input: IncrementInput = {
      title,
      titleBasis: typeof snap['titleBasis'] === 'string' ? snap['titleBasis'] : null,
      topicTitle: typeof topic['title'] === 'string' ? topic['title'] : '',
      topicAngle: typeof topic['angle'] === 'string' ? topic['angle'] : null,
      topicAudience: typeof topic['audience'] === 'string' ? topic['audience'] : null,
      strategySummary: typeof snap['strategySummary'] === 'string' ? snap['strategySummary'] : '',
      analysisSummary: typeof snap['analysisSummary'] === 'string' ? snap['analysisSummary'] : '',
    };

    // 增量分析模板：新增 taskType=increment_brief（DB 无该模板时用内置兜底）。
    const pt = await resolvePromptTemplate(
      this.prisma,
      'increment_brief' as never,
      project.platform,
      project.ownedAccountId,
    ).catch(() => null); // 老库未跑新迁移时枚举不存在 → 静默降级到内置模板

    const resolved = await this.llm.resolve(opts.model);
    const messages = renderIncrementMessages(input, pt?.content);
    const result = await resolved.provider.chat(messages, {
      model: resolved.model,
      temperature: 0.6,
      maxTokens: 3000,
    });
    const brief = parseIncrementBrief(result.text);
    if (!brief.points.length && !brief.rawText) {
      throw new Error('增量分析未返回可解析结果（模型输出为空或格式异常）');
    }

    // 写回快照：保留所有既有键，只覆盖增量相关键。
    const nextSnap = {
      ...snap,
      incrementBrief: brief as unknown as Prisma.InputJsonValue,
      incrementSelected: brief.points.map((p) => p.angle) as unknown as Prisma.InputJsonValue,
      incrementSupplements: (typeof snap['incrementSupplements'] === 'string'
        ? snap['incrementSupplements']
        : '') as unknown as Prisma.InputJsonValue,
      incrementModel: resolved.model as unknown as Prisma.InputJsonValue,
      incrementAnalyzedAt: new Date().toISOString() as unknown as Prisma.InputJsonValue,
    };
    await this.prisma.client.contentProject.update({
      where: { id: projectId },
      data: { contextSnapshot: nextSnap as Prisma.InputJsonValue },
    });
    this.logger.log(`增量分析完成：project=${projectId} points=${brief.points.length} readiness=${brief.readiness}`);
    return {
      brief,
      selectedAngles: brief.points.map((p) => p.angle),
      supplements: typeof snap['incrementSupplements'] === 'string' ? snap['incrementSupplements'] : '',
      model: resolved.model,
    };
  }

  /** 保存用户对增量简报的勾选与一手信息补充（不重新调 LLM）。 */
  async saveSelection(
    projectId: string,
    input: { selectedAngles?: string[]; supplements?: string },
  ) {
    const project = await this.prisma.client.contentProject.findUnique({ where: { id: projectId } });
    if (!project) throw new NotFoundException(`内容项目不存在：${projectId}`);
    const snap = (project.contextSnapshot ?? {}) as Record<string, unknown>;
    if (!snap['incrementBrief']) throw new BadRequestException('尚无增量简报，请先运行增量分析');
    const nextSnap = {
      ...snap,
      incrementSelected: (input.selectedAngles ?? []) as unknown as Prisma.InputJsonValue,
      supplementsRaw: undefined,
      incrementSupplements: (input.supplements ?? '') as unknown as Prisma.InputJsonValue,
    };
    delete nextSnap.supplementsRaw;
    await this.prisma.client.contentProject.update({
      where: { id: projectId },
      data: { contextSnapshot: nextSnap as Prisma.InputJsonValue },
    });
    return this.get(projectId);
  }
}
