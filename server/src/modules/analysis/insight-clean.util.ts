/**
 * 对标素材清洗（纯函数，无 DB / 无 LLM 依赖，可单测）。
 * 目标：把导入的杂乱文本收敛成用户要的四个结构化字段 ——
 *   发文账号 publishedBy / 发文时间 publishedAt / 文章标题 title / 文章正文 body。
 * 原则：能从原文/文件名识别才填，识别不到留空，绝不瞎编日期或账号。
 */
export interface CleanMaterialInput {
  title: string;
  body: string;
  /** 文件名（Word 导入时用于识别账号与日期）。 */
  sourceName?: string;
  /** 对标账号名，正文未标注发文账号时作为兜底。 */
  accountName?: string;
  /** 导入文件里已显式给出的列，优先级最高。 */
  publishedBy?: string;
  publishedAt?: string;
}

export interface CleanMaterialResult {
  title: string;
  body: string;
  publishedBy: string | null;
  /** ISO 8601（UTC 00:00），识别不到为 null。 */
  publishedAt: string | null;
  removedNoiseLines: number;
  notes: string[];
}

const ACCOUNT_PATTERNS: RegExp[] = [
  /(?:发文账号|公众号|账号名称|来源账号|作者账号)\s*[:：]\s*([^\n，,；;|]{2,30})/,
  /(?:来源|作者|原创|撰文|文)\s*[:：/]\s*([^\n，,；;|]{2,30})/,
  // 公众号导出的常见格式：「原创晚晚晴星座2026-05-25 06:20」——账号名紧贴「原创」且后面紧跟日期。
  // 只在后面确实跟日期时才捕获，避免把「原创深度好文」之类标题词误判成账号名。
  /原创([\u4e00-\u9fa5]{2,12})(?=\s*20\d{2}[-年./])/,
];
const DATE_RE = /(20\d{2})\s*[年\-./]\s*(\d{1,2})\s*[月\-./]\s*(\d{1,2})\s*日?/;

function isNoiseLine(line: string): boolean {
  const s = line.trim();
  if (!s) return false;
  if (/^[-=—_*·•~＿\s]{3,}$/.test(s)) return true;
  if (/^第\s*\d+\s*页(?:\s*[／/共]\s*共?\s*\d+\s*页)?$/.test(s)) return true;
  if (/^(?:点击|长按|扫码|识别|关注|星标|设为|转发|点赞|在看|分享|收藏|阅读原文|往期|推荐阅读|延伸阅读|相关阅读|广告|免责声明|版权声明)/.test(s)) return true;
  if (/^(?:责任编辑|编辑|排版|校对|审核)\s*[:：]/.test(s)) return true;
  if (/^https?:\/\/\S+$/.test(s) && s.length < 120) return true;
  return false;
}

/** 把识别到的日期转成 ISO；月份/日期越界一律判为无效，不猜。 */
export function toIsoDate(y: string, m: string, d: string): string | null {
  const yy = Number(y);
  const mm = Number(m);
  const dd = Number(d);
  if (!Number.isInteger(yy) || yy < 2000 || yy > 2099) return null;
  if (!Number.isInteger(mm) || mm < 1 || mm > 12) return null;
  if (!Number.isInteger(dd) || dd < 1 || dd > 31) return null;
  const dt = new Date(Date.UTC(yy, mm - 1, dd));
  if (dt.getUTCFullYear() !== yy || dt.getUTCMonth() !== mm - 1 || dt.getUTCDate() !== dd) return null;
  return dt.toISOString();
}

function extractDate(text: string): string | null {
  if (!text) return null;
  const m = DATE_RE.exec(text);
  if (!m) return null;
  return toIsoDate(m[1], m[2], m[3]);
}

function tidyAccount(v: string | undefined): string | null {
  const s = (v ?? '').trim().replace(/^[《「『【"']+|[》」』】"']+$/g, '').trim();
  if (!s) return null;
  return s.slice(0, 40);
}

function extractAccount(text: string): string | null {
  for (const re of ACCOUNT_PATTERNS) {
    const m = re.exec(text);
    const v = tidyAccount(m?.[1]);
    if (v) return v;
  }
  return null;
}

/** 清洗单条素材；幂等（对已清洗结果再跑一次结果不变）。 */
export function cleanMaterialRow(input: CleanMaterialInput): CleanMaterialResult {
  const notes: string[] = [];
  const title = (input.title ?? '')
    .replace(/\uFEFF/g, '')
    .replace(/^#{1,6}\s*/, '')
    .trim()
    .slice(0, 120);

  const rawBody = (input.body ?? '').replace(/\uFEFF/g, '').replace(/\r\n?/g, '\n');
  const kept: string[] = [];
  let removedNoiseLines = 0;
  for (const raw of rawBody.split('\n')) {
    const line = raw.replace(/[ \t]+$/g, '').replace(/\t/g, ' ');
    if (isNoiseLine(line)) {
      removedNoiseLines++;
      continue;
    }
    kept.push(line);
  }
  const body = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (removedNoiseLines > 0) notes.push(`已清除 ${removedNoiseLines} 行页眉页脚/推广噪声`);

  const scanHead = rawBody.slice(0, 800);
  const explicitBy = tidyAccount(input.publishedBy);
  const detectedBy = extractAccount(scanHead) ?? extractAccount(input.sourceName ?? '');
  const publishedBy = explicitBy ?? detectedBy ?? tidyAccount(input.accountName);
  if (explicitBy) notes.push('发文账号：来自导入列');
  else if (detectedBy) notes.push(`发文账号：从原文/文件名识别为「${detectedBy}」`);
  else if (publishedBy) notes.push(`发文账号：原文未标注，暂用对标账号名「${publishedBy}」`);
  else notes.push('发文账号：原文未标注，留空（可在预览里补填）');

  const explicitAt = input.publishedAt?.trim() ? extractDate(input.publishedAt) : null;
  const publishedAt =
    explicitAt ?? extractDate(scanHead) ?? extractDate(input.sourceName ?? '') ?? null;
  if (publishedAt) notes.push(`发文时间：识别为 ${publishedAt.slice(0, 10)}`);
  else notes.push('发文时间：原文/文件名未标注，留空（不猜）');

  return { title, body, publishedBy, publishedAt, removedNoiseLines, notes };
}

/** 给前端预览用：把清洗结论拼成一句话。 */
export function cleaningSummary(r: CleanMaterialResult): string {
  return r.notes.join('；');
}
