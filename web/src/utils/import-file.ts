/**
 * 批量导入「文件 → 文本 / base64」的纯逻辑。
 *
 * 背景：后端导入端点接收的是 JSON 里的 raw 字符串，不做 multipart 上传。
 * 因此文件必须在浏览器里读成字符串：普通文本直接读，Excel / Word 读成 base64
 * 交给服务端解析（Excel 走 SheetJS，Word 走内置 zlib 解 OOXML）。
 * 此前界面只给 textarea、且二进制文件与 textarea 互斥，用户选了格式后
 * 手上的文件根本「添加」不进来。
 */

export type ImportFileFormat = 'csv' | 'json' | 'markdown' | 'lines' | 'form' | 'excel' | 'word';

export interface FileFormatSpec {
  ext: string;
  format: ImportFileFormat;
  binary: boolean;
  label: string;
}

/** 多文件批量协议标记，与服务端 word-import.util.ts 的 DOCX_BATCH_TYPE 一致。 */
export const DOCX_BATCH_TYPE = 'media-workbench/docx-batch';

const LEGACY_DOC_MESSAGE =
  '旧版 .doc 是二进制格式，暂不支持；请用 Word / WPS 打开后「另存为 .docx」再导入（可一次选多个）。';

/** 扩展名 → 服务端 format 的映射。顺序即 accept 属性顺序。 */
export const FILE_FORMAT_SPECS: readonly FileFormatSpec[] = [
  { ext: '.csv', format: 'csv', binary: false, label: 'CSV' },
  { ext: '.json', format: 'json', binary: false, label: 'JSON' },
  { ext: '.md', format: 'markdown', binary: false, label: 'Markdown' },
  { ext: '.markdown', format: 'markdown', binary: false, label: 'Markdown' },
  { ext: '.txt', format: 'lines', binary: false, label: '每行文本' },
  { ext: '.xlsx', format: 'excel', binary: true, label: 'Excel' },
  { ext: '.xls', format: 'excel', binary: true, label: 'Excel' },
  { ext: '.docx', format: 'word', binary: true, label: 'Word' },
];

/** 超出该体积直接拒绝，避免把大文件塞进 JSON 把请求体撑爆。多文件合计也按此限制。 */
export const MAX_IMPORT_FILE_BYTES = 8 * 1024 * 1024;

export function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return '';
  return fileName.slice(dot).toLowerCase();
}

export function findFileSpec(fileName: string): FileFormatSpec | null {
  const ext = fileExtension(fileName);
  if (!ext) return null;
  return FILE_FORMAT_SPECS.find((spec) => spec.ext === ext) ?? null;
}

/** 根据文件名推断应选的导入格式，无法识别返回 null。 */
export function guessImportFormat(fileName: string): ImportFileFormat | null {
  return findFileSpec(fileName)?.format ?? null;
}

/** 该文件是否需要按二进制读成 base64（Excel / Word）。 */
export function isBinaryImport(fileName: string): boolean {
  return findFileSpec(fileName)?.binary === true;
}

/** 生成 <input type="file"> 的 accept 属性，只包含调用方允许的格式。 */
export function acceptAttr(allowedFormats: readonly ImportFileFormat[]): string {
  const allowed = new Set(allowedFormats);
  return FILE_FORMAT_SPECS.filter((spec) => allowed.has(spec.format))
    .map((spec) => spec.ext)
    .join(',');
}

/** 生成给用户的、与实际能力一致的格式说明。 */
export function describeAcceptedFormats(allowedFormats: readonly ImportFileFormat[]): string {
  const allowed = new Set(allowedFormats);
  const labels = [...new Set(
    FILE_FORMAT_SPECS.filter((spec) => allowed.has(spec.format)).map((spec) => spec.label),
  )];
  return labels.join(' / ');
}

/**
 * 校验文件是否可用。返回 null 表示通过，否则返回可直接展示的中文错误。
 * 校验通过时也会给出推断出的 format（调用方应据此自动切换下拉）。
 */
export function validateImportFile(
  fileName: string,
  sizeBytes: number,
  allowedFormats: readonly ImportFileFormat[],
): { format: ImportFileFormat; binary: boolean; label: string } | string {
  const ext = fileExtension(fileName);
  if (ext === '.doc') return LEGACY_DOC_MESSAGE;
  const spec = findFileSpec(fileName);
  if (!spec) {
    return `不支持的文件类型「${ext || fileName}」；请选择 ${describeAcceptedFormats(allowedFormats)} 文件，或直接把内容粘贴到下方文本框。`;
  }
  if (!allowedFormats.includes(spec.format)) {
    return `当前导入不支持 ${spec.label} 文件；本处只接受 ${describeAcceptedFormats(allowedFormats)}。`;
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return '文件为空或无法读取，请重新选择。';
  }
  if (sizeBytes > MAX_IMPORT_FILE_BYTES) {
    return `文件超过 ${Math.round(MAX_IMPORT_FILE_BYTES / 1024 / 1024)} MB 上限，请拆分后再导入。`;
  }
  return { format: spec.format, binary: spec.binary, label: spec.label };
}

export function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  if (sizeBytes < 1024 * 1024) return `${(sizeBytes / 1024).toFixed(1)} KB`;
  return `${(sizeBytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 文件读成 raw 后的一致性检查：文本内容不应为空。 */
export function isEmptyImportRaw(raw: string, binary: boolean): boolean {
  if (binary) return raw.length === 0;
  return raw.trim().length === 0;
}

export interface ImportFileLoadResult {
  raw: string;
  format: ImportFileFormat;
  name: string;
  size: number;
  binary: boolean;
  label: string;
}

/**
 * 在浏览器里把单个文件读成服务端可接受的 raw 字符串：
 * 普通文本原样读入，Excel / Word 读成 base64 交给服务端解析。
 * 校验失败或内容为空时抛出可直接展示给用户的中文错误。
 */
export async function readImportFile(
  file: File,
  allowedFormats: readonly ImportFileFormat[],
): Promise<ImportFileLoadResult> {
  const verdict = validateImportFile(file.name, file.size, allowedFormats);
  if (typeof verdict === 'string') throw new Error(verdict);

  const raw = verdict.binary ? await readFileAsBase64(file) : await readFileAsText(file);
  if (isEmptyImportRaw(raw, verdict.binary)) {
    throw new Error('文件内容为空，请检查后重试，或直接把文本粘贴到下方文本框。');
  }
  return {
    raw,
    format: verdict.format,
    name: file.name,
    size: file.size,
    binary: verdict.binary,
    label: verdict.label,
  };
}

/**
 * 导入入口：单个非 Word 文件走 readImportFile；Word 一律打成带文件名的批量协议
 * （哪怕只选 1 个），这样纯图片 / 无标题的文档也能用文件名兜底素材标题。
 * 一次选多个文件只有 Word 允许，其余格式保持单选避免语义混乱。
 */
export async function readImportFiles(
  files: readonly File[],
  allowedFormats: readonly ImportFileFormat[],
): Promise<ImportFileLoadResult> {
  if (!files.length) throw new Error('请先选择文件');
  const firstSpec = findFileSpec(files[0].name);
  const wordBatch = firstSpec?.format === 'word' && allowedFormats.includes('word');
  if (!wordBatch && files.length > 1) {
    throw new Error('一次只能导入 1 个文件；只有 Word(.docx) 支持一次选多个。');
  }
  if (!wordBatch) return readImportFile(files[0], allowedFormats);

  const parts: { name: string; data: string }[] = [];
  let total = 0;
  for (const file of files) {
    const verdict = validateImportFile(file.name, file.size, allowedFormats);
    if (typeof verdict === 'string') throw new Error(`「${file.name}」：${verdict}`);
    if (verdict.format !== 'word') {
      throw new Error('批量导入只支持 Word(.docx) 文件，请勿与其它格式混选。');
    }
    total += file.size;
    if (total > MAX_IMPORT_FILE_BYTES) {
      throw new Error(`Word 文件合计超过 ${Math.round(MAX_IMPORT_FILE_BYTES / 1024 / 1024)} MB 上限，请分批导入。`);
    }
    const data = await readFileAsBase64(file);
    if (isEmptyImportRaw(data, true)) throw new Error(`「${file.name}」内容为空，请检查后重试。`);
    parts.push({ name: file.name, data });
  }
  return {
    raw: JSON.stringify({ type: DOCX_BATCH_TYPE, files: parts }),
    format: 'word',
    name: parts.length === 1 ? parts[0].name : `${parts.length} 个 Word 文档`,
    size: total,
    binary: true,
    label: 'Word',
  };
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error(reader.error?.message || '文件读取失败'));
    reader.readAsText(file, 'UTF-8');
  });
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const buf = new Uint8Array(reader.result as ArrayBuffer);
      let bin = '';
      const CHUNK = 0x8000; // 分块，避免大文件展开参数过多
      for (let i = 0; i < buf.length; i += CHUNK) {
        bin += String.fromCharCode(...Array.from(buf.subarray(i, i + CHUNK)));
      }
      resolve(btoa(bin));
    };
    reader.onerror = () => reject(new Error(reader.error?.message || '文件读取失败'));
    reader.readAsArrayBuffer(file);
  });
}
