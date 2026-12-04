/**
 * Word(.docx) 素材导入解析：零新增依赖，使用 Node 内置 zlib 读取 ZIP 包。
 *
 * 设计取舍：
 * - .docx 本质是 ZIP 包，正文在 word/document.xml。为不引入 mammoth/jszip 等运行时依赖
 *   （生产镜像无需重新 npm ci），这里直接解析 ZIP 中央目录并用 inflateRawSync 解压。
 * - 一个 .docx 视为一篇对标文章 = 一条素材：标题取首个标题样式段落（或首个短段落 / 文件名），
 *   正文保留全文（标题转 Markdown # 前缀），避免把一篇文章误拆成十几条碎片。
 * - 支持一次导入多个 .docx：前端把 [{name,data(base64)}] 打成带 type 标记的 JSON 传进来。
 * - 旧版 .doc 是 OLE2 复合文档，不是 ZIP，无法用本方案解析；明确提示另存为 .docx，不静默失败。
 */
import { inflateRawSync } from 'node:zlib';

/** 与前端 import-file.ts 的 MAX_IMPORT_FILE_BYTES 保持一致（8 MB）。 */
const MAX_DOCX_BYTES = 8 * 1024 * 1024;
/** XML 解压后上限，防压缩炸弹（正文膨胀 8 倍足够）。 */
const MAX_XML_BYTES = MAX_DOCX_BYTES * 8;
/** 多文件批量协议标记；base64 不会以 '{' 开头，二者可无歧义区分。 */
export const DOCX_BATCH_TYPE = 'media-workbench/docx-batch';
const OLE2_MAGIC = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const LEGACY_DOC_HINT = '旧版 .doc 是二进制格式，暂不支持；请用 Word / WPS 打开后「另存为 .docx」再导入';

export interface WordRow {
  title: string;
  body: string;
  /** 原始文件名（去扩展名），供清洗阶段识别发文账号与发文时间。 */
  sourceName?: string;
}

export interface WordParseResult {
  rows: WordRow[];
  skipped: string[];
}

interface DocxFile {
  name: string;
  base64: string;
}

interface Paragraph {
  text: string;
  level: number; // 0 = 正文；1..6 = 标题级别
}

/** 解析导入 raw：单个 docx 的 base64，或多文件批量 JSON。 */
export function parseWordRaw(raw: string): WordParseResult {
  const text = (raw ?? '').trim();
  if (!text) throw new Error('Word 文件内容为空，请重新选择文件');
  const batch = parseBatch(text);
  // 手工粘贴纯 base64 时没有文件名，给一个中文兜底而非 'document'
  const docs: DocxFile[] = batch ?? [{ name: 'Word 文档.docx', base64: text }];
  if (docs.length === 0) throw new Error('批量导入里没有可解析的 Word 文件');

  const rows: WordRow[] = [];
  const skipped: string[] = [];
  for (const doc of docs) {
    try {
      rows.push(parseOneDocx(doc));
    } catch (e) {
      const reason = (e as Error).message;
      if (docs.length === 1) throw e; // 单文件直接给出具体原因
      skipped.push(`「${doc.name}」：${reason}`);
    }
  }
  if (!rows.length) throw new Error(skipped.join('；'));
  return { rows, skipped };
}

function parseBatch(text: string): DocxFile[] | null {
  if (!text.startsWith('{')) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  if (obj.type !== DOCX_BATCH_TYPE || !Array.isArray(obj.files)) return null;
  return obj.files
    .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object')
    .map((f) => ({
      name: typeof f.name === 'string' && f.name ? f.name : 'Word 文档.docx',
      base64: typeof f.data === 'string' ? f.data : '',
    }));
}

function parseOneDocx(doc: DocxFile): WordRow {
  const b64 = (doc.base64 ?? '').replace(/\s/g, '');
  if (!b64 || b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) {
    throw new Error('Word 内容不是合法 base64，请重新选择文件');
  }
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length) throw new Error('Word 文件为空');
  if (buf.length > MAX_DOCX_BYTES) {
    throw new Error(`Word 文件超过 ${MAX_DOCX_BYTES / 1024 / 1024} MB 上限，请拆分或压缩图片后重试`);
  }
  if (buf.length >= OLE2_MAGIC.length && buf.subarray(0, OLE2_MAGIC.length).equals(OLE2_MAGIC)) {
    throw new Error(LEGACY_DOC_HINT);
  }
  if (buf.length < 4 || buf.readUInt16LE(0) !== 0x4b50) {
    throw new Error(`不是有效的 .docx 文件（可能是旧版 .doc 或加密文档）；${LEGACY_DOC_HINT}`);
  }
  const xmlBuf = readZipEntry(buf, 'word/document.xml');
  if (!xmlBuf) {
    throw new Error('Word 文档缺少 word/document.xml，可能不是标准 .docx 或已加密');
  }
  const paras = extractParagraphs(xmlBuf.toString('utf8'));
  const body = toMarkdown(paras);
  const fileName = doc.name.replace(/\.docx$/i, '').trim();
  const heading = paras.find((p) => p.level > 0 && p.text)?.text ?? '';
  const first = paras.find((p) => p.text)?.text ?? '';
  let title = heading;
  if (!title) {
    // 首段过长通常是正文开头，改用文件名作标题更可读
    title = first.length > 0 && first.length <= 40 ? first : fileName || first.slice(0, 40);
  }
  title = title.trim().slice(0, 80);
  if (!title && !body) throw new Error('Word 文档里没有可提取的文字（可能只有图片）');
  return { title: title || fileName || '未命名素材', body: body || title, sourceName: fileName };
}

/** 读取 ZIP 中指定条目：走中央目录拿准确尺寸，兼容 data descriptor 与 deflate/store。 */
function readZipEntry(buf: Buffer, target: string): Buffer | null {
  const eocd = findEocd(buf);
  if (eocd < 0) throw new Error('不是有效的 .docx 文件（ZIP 结尾缺失或文件损坏）');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < total; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const uncompressedSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);

    if (name === target) {
      if (uncompressedSize > MAX_XML_BYTES) throw new Error('Word 文档内容过大，拒绝解析');
      if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== 0x04034b50) {
        throw new Error('Word 文档 ZIP 结构损坏');
      }
      const lNameLen = buf.readUInt16LE(localOffset + 26);
      const lExtraLen = buf.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + compressedSize);
      if (data.length !== compressedSize) throw new Error('Word 文档数据不完整');
      if (method === 0) return Buffer.from(data);
      if (method === 8) return inflateRawSync(data);
      throw new Error(`Word 文档使用了不支持的压缩方式（method=${method}）`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

function findEocd(buf: Buffer): number {
  const min = Math.max(0, buf.length - 22 - 0xffff);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  return -1;
}

/** 从 OOXML 提取段落文本与标题级别；忽略修订删除文本、域代码与图片。 */
function extractParagraphs(xml: string): Paragraph[] {
  const paras: Paragraph[] = [];
  const paraRe = /<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g;
  let m: RegExpExecArray | null;
  while ((m = paraRe.exec(xml))) {
    const inner = m[1];
    const pPr = /<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/.exec(inner)?.[0] ?? '';
    paras.push({ text: extractText(inner), level: headingLevel(pPr) });
  }
  return paras;
}

function headingLevel(pPr: string): number {
  const styleTag = /<w:pStyle\b[^>]*\/>/.exec(pPr)?.[0] ?? '';
  const style = attrValue(styleTag, 'w:val');
  const named = /(?:heading|标题|标题样式|h)\s*([1-6])/i.exec(style) ?? /^([1-6])$/.exec(style);
  if (named) return Number(named[1]);
  const outlineTag = /<w:outlineLvl\b[^>]*\/>/.exec(pPr)?.[0] ?? '';
  const outline = attrValue(outlineTag, 'w:val');
  if (/^\d+$/.test(outline)) return Math.min(6, Number(outline) + 1);
  return 0;
}

function attrValue(tag: string, name: string): string {
  const re = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
  const m = re.exec(tag);
  return m ? (m[1] ?? m[2] ?? '') : '';
}

function extractText(inner: string): string {
  // 去掉 pPr/rPr 等属性块，避免样式里的字符混入正文
  const body = inner.replace(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/g, '');
  const tokenRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:t\s*\/>|<w:tab\s*\/>|<w:br\b[^>]*\/>|<w:cr\s*\/>/g;
  let out = '';
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(body))) {
    if (m[1] !== undefined) out += decodeXml(m[1]);
    else if (m[0].startsWith('<w:tab')) out += '\t';
    else out += '\n';
  }
  // 清理 Word 常见的控制字符，保留中文与常见标点
  return out.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim();
}

function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g, (all, ent: string) => {
    if (ent.startsWith('#x')) return safeCodePoint(parseInt(ent.slice(2), 16));
    if (ent.startsWith('#')) return safeCodePoint(parseInt(ent.slice(1), 10));
    const map: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
    return map[ent] ?? all;
  });
}

function safeCodePoint(n: number): string {
  if (!Number.isFinite(n) || n < 0 || n > 0x10ffff) return '';
  try {
    return String.fromCodePoint(n);
  } catch {
    return '';
  }
}

function toMarkdown(paras: Paragraph[]): string {
  return paras
    .filter((p) => p.text)
    .map((p) => (p.level > 0 ? `${'#'.repeat(p.level)} ${p.text}` : p.text))
    .join('\n\n')
    .trim();
}
