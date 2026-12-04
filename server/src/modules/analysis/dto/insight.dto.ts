// 对标一键分析 DTO（全局 ValidationPipe 白名单，Controller 里必须值导入）
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';

export class AnalyzeInsightDto {
  @IsString()
  @MaxLength(36)
  referenceAccountId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(36)
  ownedAccountId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;
}

export class ArchiveInsightDto {
  @IsString()
  @MaxLength(36)
  insightId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(36)
  ownedAccountId?: string;

  @IsOptional()
  @IsBoolean()
  profile?: boolean;

  @IsOptional()
  @IsBoolean()
  reversePrompt?: boolean;

  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  titleFormulaIndexes?: number[];
}

export class SetDefaultAssetDto {
  @IsOptional()
  @IsString()
  @MaxLength(36)
  ownedAccountId?: string;
}

export class ApplyInsightAssetsDto {
  @IsString()
  @MaxLength(36)
  projectId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(36)
  accountProfileId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(36)
  titleFormulaId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(36)
  reversePromptId?: string;
}
