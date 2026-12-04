import test from 'node:test';
import assert from 'node:assert/strict';

import {
  FILE_FORMAT_SPECS,
  MAX_IMPORT_FILE_BYTES,
  acceptAttr,
  describeAcceptedFormats,
  fileExtension,
  formatFileSize,
  guessImportFormat,
  isBinaryImport,
  isEmptyImportRaw,
  validateImportFile,
} from '../src/utils/import-file.ts';

const TEXT_FORMATS = ['csv', 'json', 'lines'];
const MATERIAL_FORMATS = ['csv', 'json', 'markdown', 'lines', 'form', 'excel'];

test('fileExtension: 取小写扩展名，无扩展名返回空', () => {
  assert.equal(fileExtension('账号.CSV'), '.csv');
  assert.equal(fileExtension('a.b.md'), '.md');
  assert.equal(fileExtension('README'), '');
});

test('guessImportFormat: CSV/JSON/MD/TXT/Excel 各自映射到服务端 format', () => {
  assert.equal(guessImportFormat('accounts.csv'), 'csv');
  assert.equal(guessImportFormat('list.JSON'), 'json');
  assert.equal(guessImportFormat('posts.md'), 'markdown');
  assert.equal(guessImportFormat('posts.markdown'), 'markdown');
  assert.equal(guessImportFormat('lines.txt'), 'lines');
  assert.equal(guessImportFormat('book.xlsx'), 'excel');
  assert.equal(guessImportFormat('book.xls'), 'excel');
  assert.equal(guessImportFormat('unknown.pdf'), null);
});

test('isBinaryImport: 只有 Excel 需要 base64', () => {
  assert.equal(isBinaryImport('a.xlsx'), true);
  assert.equal(isBinaryImport('a.xls'), true);
  assert.equal(isBinaryImport('a.csv'), false);
  assert.equal(isBinaryImport('a.md'), false);
  assert.equal(isBinaryImport('a.pdf'), false);
});

test('acceptAttr: 只包含调用方允许的格式，且不重复', () => {
  assert.equal(acceptAttr(TEXT_FORMATS), '.csv,.json,.txt');
  assert.equal(acceptAttr(MATERIAL_FORMATS), '.csv,.json,.md,.markdown,.txt,.xlsx,.xls');
  assert.equal(acceptAttr(['excel']), '.xlsx,.xls');
});

test('describeAcceptedFormats: 生成中文可读说明，Markdown 不重复', () => {
  assert.equal(describeAcceptedFormats(TEXT_FORMATS), 'CSV / JSON / 每行文本');
  assert.equal(
    describeAcceptedFormats(MATERIAL_FORMATS),
    'CSV / JSON / Markdown / 每行文本 / Excel',
  );
});

test('validateImportFile: 合法文本文件返回推断出的 format', () => {
  const ok = validateImportFile('accounts.csv', 2048, TEXT_FORMATS);
  assert.deepEqual(ok, { format: 'csv', binary: false, label: 'CSV' });
});

test('validateImportFile: 选了 CSV 却拖入 JSON 时自动推断为 json，不报错', () => {
  const ok = validateImportFile('bulk.json', 512, MATERIAL_FORMATS);
  assert.equal(ok.format, 'json');
});

test('validateImportFile: Excel 标记为二进制', () => {
  const ok = validateImportFile('素材.xlsx', 4096, MATERIAL_FORMATS);
  assert.equal(ok.format, 'excel');
  assert.equal(ok.binary, true);
});

test('validateImportFile: 不支持的扩展名给出可操作提示', () => {
  const err = validateImportFile('素材.pdf', 100, TEXT_FORMATS);
  assert.match(err, /不支持的文件类型/);
  assert.match(err, /粘贴到下方文本框/);
});

test('validateImportFile: 当前导入不支持该格式时明确拒绝', () => {
  const err = validateImportFile('素材.xlsx', 100, TEXT_FORMATS);
  assert.match(err, /当前导入不支持 Excel/);
});

test('validateImportFile: 空文件与超限文件都拒绝', () => {
  assert.match(validateImportFile('a.csv', 0, TEXT_FORMATS), /文件为空/);
  const err = validateImportFile('a.csv', MAX_IMPORT_FILE_BYTES + 1, TEXT_FORMATS);
  assert.match(err, /超过 8 MB 上限/);
});

test('formatFileSize: B / KB / MB 三档', () => {
  assert.equal(formatFileSize(100), '100 B');
  assert.equal(formatFileSize(2048), '2.0 KB');
  assert.equal(formatFileSize(3 * 1024 * 1024), '3.0 MB');
});

test('isEmptyImportRaw: 文本按 trim 判空，base64 只看长度', () => {
  assert.equal(isEmptyImportRaw('   \n ', false), true);
  assert.equal(isEmptyImportRaw('name,url', false), false);
  assert.equal(isEmptyImportRaw('', true), true);
  assert.equal(isEmptyImportRaw('UEsDB', true), false);
});

test('FILE_FORMAT_SPECS: 除 form（仅手选+粘贴）外，每种 format 都有文件扩展名', () => {
  // form = 单条表单 JSON，是手动选下拉后粘贴的使用方式，没有专属文件类型；
  // 用户若选择 .json 文件会自动推断为 json 格式，两者服务端都能解析单条对象。
  for (const format of MATERIAL_FORMATS) {
    if (format === 'form') {
      assert.equal(FILE_FORMAT_SPECS.some((s) => s.format === 'form'), false);
      continue;
    }
    assert.ok(FILE_FORMAT_SPECS.some((s) => s.format === format), `缺少 ${format}`);
  }
});
