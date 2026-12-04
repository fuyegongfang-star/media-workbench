/**
 * 对标一键分析服务（用户心智：导入 → 一键分析 → 直观结果 → 确认归档 → 写作台调用）。
 *
 * 刻意不复用旧的 ANALYSIS_SINGLE / ANALYSIS_ACCOUNT_SUMMARY 异步任务链：
 * 那套是面向工程任务的手动多步流转，用户要的是一次点击就出结果。
 * 本服务同步编排一次 LLM 调用，并把结果先落库再返回（前端超时也能从「最近分析」找回）。
 * 无模型 / 模型失败时降级为确定性规则提取，链路照样走通，并在结果里如实标注 engine=rules。
 */
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { LlmProviderService } from '../generation/llm-provider.service';
import {
  buildRulesInsight,
  parseInsightJson,
  renderInsightMessages,
  type InsightCore,
  type InsightMaterialInput,
} from './insight.prompt';
import type {
  AnalyzeInsightDto,
  ApplyInsightAssetsDto,
  ArchiveInsightDto,
} from './dto/insight.dto';

export interface CleanedMaterialView {
  id: string;
  publishedBy: string | null;
  publishedAt: string | null;
  title: string;
  excerpt: string;
  bodyLength: number;
}

export interface InsightResult extends InsightCore {
  accountName: string;
  materialCount: number;
  engine: 'llm' | 'rules';
  model: string | null;
  note: string;
  materials: CleanedMaterialView[];
}

export interface InsightRunView {
  insightId: string;
  referenceAccountId: string;
  sourceAccountName: string;
  status: string;
  engine: string;
  model: string | null;
  materialCount: number;
  createdAt: string;
  archivedAt: string | null;
}

const MAX_MATERIALS = 30;

@Injectable()
export class InsightService {
  private readonly logger = new Logger(InsightService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly llm: LlmProviderService,
  ) {}

  /** 一键分析：读该对标账号名下素材 → 一次 LLM → 三类结果 + 清洗后素材四字段 → 落库返回。 */
  async analyze(dto: AnalyzeInsightDto, userId?: string): Promise<InsightResult & { insightId: string }> {
    if (!this.prisma.isConnected) {
      throw new BadRequestException('数据库未连接（待 PG 环境），无法读取对标素材');
    }
    const account = await this.prisma.client.referenceAccount.findFirst({
      where: { id: dto.referenceAccountId },
      select: { id: true, name: true },
    });
    if (!account) throw new NotFoundException(`对标账号不存在：${dto.referenceAccountId}`);

    const rows = await this.prisma.client.sourceMaterial.findMany({
      where: { referenceAccountId: account.id, deletedAt: null },
      orderBy: [{ publishedAt: 'desc' }, { importedAt: 'desc' }],
      take: MAX_MATERIALS,
      select: {
        id: true, title: true, body: true, publishedBy: true, publishedAt: true,
      },
    });
    if (!rows.length) {
      throw new BadRequestException('这个对标账号还没有素材。请先在上方导入文章，再来一键分析。');
    }

    const inputs: InsightMaterialInput[] = rows.map((m) => ({
      title: m.title,
      body: m.body ?? '',
      publishedBy: m.publishedBy ?? null,
      publishedAt: m.publishedAt ? m.publishedAt.toISOString() : null,
    }));

    let core: InsightCore;
    let engine: 'llm' | 'rules' = 'llm';
    let model: string | null = null;
    let note = '';
    try {
      const resolved = await this.llm.resolve(dto.model || undefined);
      model = resolved.model;
      const res = await resolved.provider.chat(renderInsightMessages(inputs, account.name), {
        model: resolved.model,
        temperature: 0.4,
        maxTokens: 3000,
      });
      const parsed = parseInsightJson(res.text, account.name);
      if (!parsed) throw new Error('模型未返回可解析的 JSON');
      core = parsed;
    } catch (e) {
      const reason = (e as Error).message.split('\n')[0];
      engine = 'rules';
      note = `未取得模型结果（${reason}）。以下为基于 ${rows.length} 篇素材的确定性规则提取；在「系统设置 → AI 供应商」配置模型后，重新一键分析可得到更完整的画像与反推提示词。`;
      core = buildRulesInsight(inputs, account.name);
      this.logger.warn(`一键分析降级为规则兜底：${reason}`);
    }

    const result: InsightResult = {
      ...core,
      accountName: account.name,
      materialCount: rows.length,
      engine,
      model,
      note,
      materials: rows.map((m) => ({
        id: m.id,
        publishedBy: m.publishedBy ?? null,
        publishedAt: m.publishedAt ? m.publishedAt.toISOString() : null,
        title: m.title,
        excerpt: (m.body ?? '').replace(/\s+/g, ' ').slice(0, 80),
        bodyLength: (m.body ?? '').length,
      })),
    };

    const saved = await this.prisma.client.analysisInsight.create({
      data: {
        referenceAccountId: account.id,
        ownedAccountId: dto.ownedAccountId ?? null,
        sourceAccountName: account.name,
        status: 'draft',
        materialCount: rows.length,
        model,
        engine,
        result: result as unknown as Prisma.InputJsonValue,
        createdById: userId ?? null,
      },
    });
    return { insightId: saved.id, ...result };
  }

  /** 最近分析记录：结果已落库，断网/超时后重进页面不必重跑。 */
  async listRuns(referenceAccountId?: string): Promise<InsightRunView[]> {
    const rows = await this.prisma.client.analysisInsight.findMany({
      where: {
        deletedAt: null,
        ...(referenceAccountId ? { referenceAccountId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true, referenceAccountId: true, sourceAccountName: true, status: true,
        engine: true, model: true, materialCount: true, createdAt: true, archivedAt: true,
      },
    });
    return rows.map((r) => ({
      insightId: r.id,
      referenceAccountId: r.referenceAccountId,
      sourceAccountName: r.sourceAccountName,
      status: r.status,
      engine: r.engine,
      model: r.model,
      materialCount: r.materialCount,
      createdAt: r.createdAt.toISOString(),
      archivedAt: r.archivedAt ? r.archivedAt.toISOString() : null,
    }));
  }

  async getRun(id: string): Promise<InsightResult & { insightId: string; status: string }> {
    const row = await this.prisma.client.analysisInsight.findFirst({ where: { id } });
    if (!row) throw new NotFoundException(`分析记录不存在：${id}`);
    const result = row.result as unknown as InsightResult;
    // 清洗四字段以库里的当前素材为准：老素材回填 / 用户补填发文账号后，
    // 从「最近分析」点开旧记录也能看到真实数据，而不是分析当刻的空值定格。
    const rows = await this.prisma.client.sourceMaterial.findMany({
      where: { referenceAccountId: row.referenceAccountId, deletedAt: null },
      orderBy: [{ publishedAt: 'desc' }, { importedAt: 'desc' }],
      take: MAX_MATERIALS,
      select: {
        id: true, title: true, body: true, publishedBy: true, publishedAt: true,
      },
    });
    return {
      ...result,
      insightId: row.id,
      status: row.status,
      materialCount: rows.length,
      materials: rows.map((m) => ({
        id: m.id,
        publishedBy: m.publishedBy ?? null,
        publishedAt: m.publishedAt ? m.publishedAt.toISOString() : null,
        title: m.title,
        excerpt: (m.body ?? '').replace(/\s+/g, ' ').slice(0, 80),
        bodyLength: (m.body ?? '').length,
      })),
    };
  }

  /** 确认归档：三类各归各入库；重复确认先软删旧资产，避免堆积重复项。 */
  async archive(dto: ArchiveInsightDto, userId?: string) {
    const insight = await this.prisma.client.analysisInsight.findFirst({
      where: { id: dto.insightId },
    });
    if (!insight) throw new NotFoundException(`分析记录不存在：${dto.insightId}`);
    const result = insight.result as unknown as InsightResult;
    const ownedAccountId = dto.ownedAccountId ?? insight.ownedAccountId ?? null;

    await this.prisma.client.analysisAsset.updateMany({
      where: { insightId: insight.id, deletedAt: null },
      data: { deletedAt: new Date() },
    });

    const specs: { kind: string; title: string; content: unknown; plainText: string }[] = [];
    if (dto.profile !== false && result.profile) {
      specs.push({
        kind: 'account_profile',
        title: `${result.accountName} · 赛道与受众画像`,
        content: result.profile,
        plainText: [
          `赛道：${result.profile.niche}`,
          `受众：${result.profile.audience.who}`,
          `调性：${result.profile.tone}`,
          `栏目：${(result.profile.contentPillars ?? []).join('、')}`,
          `节奏：${result.profile.postingRhythm}`,
        ].join('\n'),
      });
    }
    const indexes = dto.titleFormulaIndexes ?? (result.titleFormulas ?? []).map((_, i) => i);
    for (const i of indexes) {
      const f = result.titleFormulas?.[i];
      if (!f) continue;
      specs.push({
        kind: 'title_formula',
        title: f.formula,
        content: f,
        plainText: [
          `公式：${f.formula}`,
          `依据：${f.why}`,
          `样例：${(f.examples ?? []).join(' / ')}`,
        ].join('\n'),
      });
    }
    if (dto.reversePrompt !== false && result.reversePrompt) {
      specs.push({
        kind: 'reverse_prompt',
        title: `${result.accountName} · 反推生文提示词`,
        content: result.reversePrompt,
        plainText: [
          `system：${result.reversePrompt.systemRole}`,
          `user 模板：${result.reversePrompt.userTemplate}`,
          `建议：${result.reversePrompt.usageTips}`,
        ].join('\n'),
      });
    }

    const assets: { id: string; kind: string; title: string }[] = [];
    for (const s of specs) {
      const row = await this.prisma.client.analysisAsset.create({
        data: {
          kind: s.kind,
          title: s.title.slice(0, 200),
          content: s.content as Prisma.InputJsonValue,
          plainText: s.plainText,
          insight: { connect: { id: insight.id } },
          ownedAccountId,
          sourceAccountName: result.accountName,
          tags: [result.profile?.niche ?? ''].filter(Boolean),
          createdById: userId ?? null,
        },
      });
      assets.push({ id: row.id, kind: row.kind, title: row.title });
    }

    await this.prisma.client.analysisInsight.update({
      where: { id: insight.id },
      data: { status: 'archived', archivedAt: new Date(), ownedAccountId },
    });
    return { insightId: insight.id, archived: assets.length, assets };
  }

  async listAssets(kind?: string, ownedAccountId?: string) {
    const rows = await this.prisma.client.analysisAsset.findMany({
      where: {
        deletedAt: null,
        ...(kind ? { kind } : {}),
        ...(ownedAccountId
          ? { OR: [{ ownedAccountId }, { ownedAccountId: null }] }
          : {}),
      },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
      take: 100,
      select: {
        id: true, kind: true, title: true, plainText: true, isDefault: true,
        ownedAccountId: true, sourceAccountName: true, createdAt: true,
      },
    });
    return rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      title: r.title,
      preview: (r.plainText ?? '').slice(0, 160),
      isDefault: r.isDefault,
      ownedAccountId: r.ownedAccountId,
      sourceAccountName: r.sourceAccountName,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async getAsset(id: string) {
    const row = await this.prisma.client.analysisAsset.findFirst({ where: { id } });
    if (!row) throw new NotFoundException(`归档资产不存在：${id}`);
    return {
      id: row.id, kind: row.kind, title: row.title, content: row.content,
      preview: (row.plainText ?? '').slice(0, 400), isDefault: row.isDefault,
      ownedAccountId: row.ownedAccountId, sourceAccountName: row.sourceAccountName,
    };
  }

  async setDefault(id: string, ownedAccountId?: string) {
    const asset = await this.prisma.client.analysisAsset.findFirst({ where: { id } });
    if (!asset) throw new NotFoundException(`归档资产不存在：${id}`);
    const scoped = ownedAccountId ?? asset.ownedAccountId ?? null;
    await this.prisma.client.analysisAsset.updateMany({
      where: { kind: asset.kind, ownedAccountId: scoped, deletedAt: null },
      data: { isDefault: false },
    });
    await this.prisma.client.analysisAsset.update({
      where: { id },
      data: { isDefault: true, ownedAccountId: scoped },
    });
    return { id, kind: asset.kind, isDefault: true, ownedAccountId: scoped };
  }

  /** 写作台下拉回显：项目当前已调用的归档资产 id。 */
  async getApplied(projectId: string) {
    const project = await this.prisma.client.contentProject.findFirst({
      where: { id: projectId },
      select: { contextSnapshot: true },
    });
    const snap = (project?.contextSnapshot ?? {}) as Record<string, unknown>;
    const a = snap['insightAssets'] as Record<string, unknown> | null | undefined;
    const idOf = (k: string) => (typeof a?.[k] === 'string' ? (a[k] as string) : null);
    return {
      accountProfileId: idOf('accountProfileId'),
      titleFormulaId: idOf('titleFormulaId'),
      reversePromptId: idOf('reversePromptId'),
    };
  }

  /** 写作台选择后写入项目快照；article-generate 会读取并实际覆盖生成提示词。 */
  async applyToProject(dto: ApplyInsightAssetsDto) {
    const project = await this.prisma.client.contentProject.findFirst({
      where: { id: dto.projectId },
      select: { id: true, contextSnapshot: true, ownedAccountId: true },
    });
    if (!project) throw new NotFoundException(`内容项目不存在：${dto.projectId}`);

    const ids = [dto.accountProfileId, dto.titleFormulaId, dto.reversePromptId].filter(
      (v): v is string => !!v,
    );
    const assets = ids.length
      ? await this.prisma.client.analysisAsset.findMany({
          where: { id: { in: ids }, deletedAt: null },
        })
      : [];
    const pick = (kind: string) => assets.find((a) => a.kind === kind);
    const profile = pick('account_profile');
    const formula = pick('title_formula');
    const prompt = pick('reverse_prompt');

    const snap = (project.contextSnapshot ?? {}) as Record<string, unknown>;
    const insightAssets = ids.length
      ? {
          accountProfileId: profile?.id ?? null,
          titleFormulaId: formula?.id ?? null,
          reversePromptId: prompt?.id ?? null,
          accountProfile: profile?.content ?? null,
          titleFormula: formula?.content ?? null,
          reversePrompt: prompt?.content ?? null,
          ownedAccountId: project.ownedAccountId,
          appliedAt: new Date().toISOString(),
        }
      : null;
    const merged = { ...snap, insightAssets };
    await this.prisma.client.contentProject.update({
      where: { id: project.id },
      data: { contextSnapshot: merged as Prisma.InputJsonValue },
    });
    return {
      projectId: project.id,
      applied: {
        accountProfile: profile?.title ?? null,
        titleFormula: formula?.title ?? null,
        reversePrompt: prompt?.title ?? null,
      },
    };
  }
}
