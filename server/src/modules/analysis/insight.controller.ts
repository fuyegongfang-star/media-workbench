// 对标一键分析控制器：一次分析出结果 → 确认归档 → 写作工作台下拉调用。
// 注意：DTO 必须值导入（非 import type），否则 design:paramtypes 丢失、ValidationPipe 白名单为空导致整表 400。
import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthTokenPayload } from '../auth/jwt.constants';
import { InsightService } from './insight.service';
import {
  AnalyzeInsightDto,
  ApplyInsightAssetsDto,
  ArchiveInsightDto,
  SetDefaultAssetDto,
} from './dto/insight.dto';

@Controller('analysis/insight')
@UseGuards(AccessTokenGuard)
export class InsightController {
  constructor(private readonly svc: InsightService) {}

  /** 一键分析：同步跑完并先落库再返回，用户不需要等任务 / 手动刷新。 */
  @Post('analyze')
  analyze(@Body() dto: AnalyzeInsightDto, @CurrentUser() user: AuthTokenPayload) {
    return this.svc.analyze(dto, user?.sub);
  }

  /** 最近分析记录（结果已落库；前端超时/断网后重进页面可从这里找回）。 */
  @Get('runs')
  listRuns(@Query('referenceAccountId') referenceAccountId?: string) {
    return this.svc.listRuns(referenceAccountId);
  }

  @Get('runs/:id')
  getRun(@Param('id') id: string) {
    return this.svc.getRun(id);
  }

  /** 确认归档：把三类结果各归各入库（可重复确认，旧资产先软删，不产生重复）。 */
  @Post('archive')
  archive(@Body() dto: ArchiveInsightDto, @CurrentUser() user: AuthTokenPayload) {
    return this.svc.archive(dto, user?.sub);
  }

  /** 归档资产列表，供写作工作台下拉选用。 */
  @Get('assets')
  listAssets(
    @Query('kind') kind?: string,
    @Query('ownedAccountId') ownedAccountId?: string,
  ) {
    return this.svc.listAssets(kind, ownedAccountId);
  }

  @Get('assets/:id')
  getAsset(@Param('id') id: string) {
    return this.svc.getAsset(id);
  }

  /** 设为账号默认（同 kind 互斥）；新建内容项目时自动带入。 */
  @Post('assets/:id/default')
  setDefault(
    @Param('id') id: string,
    @Body() dto: SetDefaultAssetDto,
  ) {
    return this.svc.setDefault(id, dto.ownedAccountId);
  }

  /** 读取内容项目当前已调用的归档资产（写作台下拉回显）。 */
  @Get('apply/:projectId')
  getApplied(@Param('projectId') projectId: string) {
    return this.svc.getApplied(projectId);
  }

  /** 把选中的归档资产写入内容项目快照，AI 生成初稿时实际使用。 */
  @Post('apply')
  apply(@Body() dto: ApplyInsightAssetsDto) {
    return this.svc.applyToProject(dto);
  }
}
