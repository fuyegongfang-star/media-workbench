import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DOCX_BATCH_TYPE,
  FILE_FORMAT_SPECS,
  MAX_IMPORT_FILE_BYTES,
  acceptAttr,
  describeAcceptedFormats,
  fileExtension,
  formatFileSize,
  guessImportFormat,
  isBinaryImport,
  isEmptyImportRaw,
  readImportFile,
  readImportFiles,
  validateImportFile,
} from '../src/utils/import-file.ts';

const TEXT_FORMATS = ['csv', 'json', 'lines'];
const MATERIAL_FORMATS = ['csv', 'json', 'markdown', 'lines', 'form', 'excel', 'word'];

// 浏览器 IO 适配层：Node 22 有原生 File，但没有 FileReader。
// 这里用最小垫片把 File 的 arrayBuffer()/text() 接到与浏览器一致的回调接口，
// 从而能对「选文件 → 读 raw → 自动切格式 → 批量协议」这条链路做真实验证。
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class {
    readAsArrayBuffer(file) {
      file.arrayBuffer().then(
        (buf) => { this.result = buf; this.onload?.(); },
        (error) => { this.error = error; this.onerror?.(); },
      );
    }
    readAsText(file) {
      file.text().then(
        (text) => { this.result = text; this.onload?.(); },
        (error) => { this.error = error; this.onerror?.(); },
      );
    }
  };
}

function makeFile(name, data) {
  return new File([typeof data === 'string' ? Buffer.from(data, 'utf8') : data], name);
}

/** 只用于体积边界用例：声明大 size、不分配大内存。 */
function fakeFile(name, size) {
  return { name, size, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
}

test('fileExtension: 取小写扩展名，无扩展名返回空', () => {
  assert.equal(fileExtension('账号.CSV'), '.csv');
  assert.equal(fileExtension('a.b.md'), '.md');
  assert.equal(fileExtension('对标文章.DOCX'), '.docx');
  assert.equal(fileExtension('README'), '');
});

test('guessImportFormat: CSV/JSON/MD/TXT/Excel/Word 各自映射到服务端 format', () => {
  assert.equal(guessImportFormat('accounts.csv'), 'csv');
  assert.equal(guessImportFormat('list.JSON'), 'json');
  assert.equal(guessImportFormat('posts.md'), 'markdown');
  assert.equal(guessImportFormat('posts.markdown'), 'markdown');
  assert.equal(guessImportFormat('lines.txt'), 'lines');
  assert.equal(guessImportFormat('book.xlsx'), 'excel');
  assert.equal(guessImportFormat('book.xls'), 'excel');
  assert.equal(guessImportFormat('对标文章.docx'), 'word');
  assert.equal(guessImportFormat('legacy.doc'), null);
  assert.equal(guessImportFormat('unknown.pdf'), null);
});

test('isBinaryImport: Excel / Word 需要 base64', () => {
  assert.equal(isBinaryImport('a.xlsx'), true);
  assert.equal(isBinaryImport('a.xls'), true);
  assert.equal(isBinaryImport('a.docx'), true);
  assert.equal(isBinaryImport('a.csv'), false);
  assert.equal(isBinaryImport('a.md'), false);
  assert.equal(isBinaryImport('a.pdf'), false);
});

test('acceptAttr: 只包含调用方允许的格式，且不重复', () => {
  assert.equal(acceptAttr(TEXT_FORMATS), '.csv,.json,.txt');
  assert.equal(
    acceptAttr(MATERIAL_FORMATS),
    '.csv,.json,.md,.markdown,.txt,.xlsx,.xls,.docx',
  );
  assert.equal(acceptAttr(['excel']), '.xlsx,.xls');
  assert.equal(acceptAttr(['word']), '.docx');
});

test('describeAcceptedFormats: 生成中文可读说明，Markdown 不重复', () => {
  assert.equal(describeAcceptedFormats(TEXT_FORMATS), 'CSV / JSON / 每行文本');
  assert.equal(
    describeAcceptedFormats(MATERIAL_FORMATS),
    'CSV / JSON / Markdown / 每行文本 / Excel / Word',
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

test('validateImportFile: Excel / Word 标记为二进制', () => {
  const excel = validateImportFile('素材.xlsx', 4096, MATERIAL_FORMATS);
  assert.equal(excel.format, 'excel');
  assert.equal(excel.binary, true);
  const word = validateImportFile('对标文章.docx', 20480, MATERIAL_FORMATS);
  assert.deepEqual(word, { format: 'word', binary: true, label: 'Word' });
});

test('validateImportFile: 旧版 .doc 给出「另存为 .docx」的可操作提示', () => {
  const err = validateImportFile('老文章.doc', 4096, MATERIAL_FORMATS);
  assert.match(err, /旧版 \.doc/);
  assert.match(err, /另存为 \.docx/);
  assert.match(err, /可一次选多个/);
});

test('validateImportFile: 不支持的扩展名给出可操作提示', () => {
  const err = validateImportFile('素材.pdf', 100, TEXT_FORMATS);
  assert.match(err, /不支持的文件类型/);
  assert.match(err, /粘贴到下方文本框/);
});

test('validateImportFile: 当前导入不支持该格式时明确拒绝', () => {
  assert.match(validateImportFile('素材.xlsx', 100, TEXT_FORMATS), /当前导入不支持 Excel/);
  assert.match(validateImportFile('素材.docx', 100, TEXT_FORMATS), /当前导入不支持 Word/);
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

test('readImportFile: 单个 .docx 读成 base64 并切到 word 格式', async () => {
  const bytes = Buffer.from('PK\u0003\u0004fake-docx-bytes', 'utf8');
  const result = await readImportFile(makeFile('对标文章.docx', bytes), MATERIAL_FORMATS);
  assert.equal(result.format, 'word');
  assert.equal(result.binary, true);
  assert.equal(result.label, 'Word');
  assert.equal(result.size, bytes.length);
  assert.equal(Buffer.from(result.raw, 'base64').toString('utf8'), 'PK\u0003\u0004fake-docx-bytes');
});

test('readImportFile: 文本文件原样读入，不转成 base64', async () => {
  const result = await readImportFile(makeFile('名单.csv', 'title,body\n标题,正文\n'), MATERIAL_FORMATS);
  assert.equal(result.format, 'csv');
  assert.equal(result.raw, 'title,body\n标题,正文\n');
});

test('readImportFiles: 只选 1 个 Word 也保留文件名，供服务端兜底标题', async () => {
  const result = await readImportFiles(
    [makeFile('账号爆文合集.docx', Buffer.from('PK\u0003\u0004'))], MATERIAL_FORMATS,
  );
  assert.equal(result.format, 'word');
  assert.equal(result.name, '账号爆文合集.docx');
  const batch = JSON.parse(result.raw);
  assert.equal(batch.type, DOCX_BATCH_TYPE);
  assert.equal(batch.files[0].name, '账号爆文合集.docx');
});

test('readImportFiles: 一次选多个 .docx 打包成批量协议', async () => {
  const a = makeFile('A.docx', Buffer.from('docx-A'));
  const b = makeFile('B.docx', Buffer.from('docx-B'));
  const result = await readImportFiles([a, b], MATERIAL_FORMATS);
  assert.equal(result.format, 'word');
  assert.equal(result.name, '2 个 Word 文档');
  assert.equal(result.size, a.size + b.size);
  const batch = JSON.parse(result.raw);
  assert.equal(batch.type, DOCX_BATCH_TYPE);
  assert.deepEqual(batch.files.map((f) => f.name), ['A.docx', 'B.docx']);
  assert.equal(Buffer.from(batch.files[0].data, 'base64').toString('utf8'), 'docx-A');
  assert.equal(Buffer.from(batch.files[1].data, 'base64').toString('utf8'), 'docx-B');
});

test('readImportFiles: 批量不允许混选其它格式 / 其它格式多选', async () => {
  const docx = makeFile('A.docx', Buffer.from('docx-A'));
  const csv = makeFile('B.csv', 'title,body\nT,B');
  await assert.rejects(
    () => readImportFiles([docx, csv], MATERIAL_FORMATS),
    /批量导入只支持 Word/,
  );
  await assert.rejects(
    () => readImportFiles([csv, makeFile('C.csv', 'title,body\nT,B')], MATERIAL_FORMATS),
    /只有 Word\(.docx\) 支持一次选多个/,
  );
  await assert.rejects(
    () => readImportFile(makeFile('A.docx', Buffer.from('x')), TEXT_FORMATS),
    /当前导入不支持 Word/,
  );
});

test('readImportFiles: 多个 Word 合计超过 8MB 时拒绝，避免撑爆请求体', async () => {
  const big = MAX_IMPORT_FILE_BYTES * 0.6;
  await assert.rejects(
    () => readImportFiles([fakeFile('A.docx', big), fakeFile('B.docx', big)], MATERIAL_FORMATS),
    /合计超过 8 MB 上限/,
  );
});

test('readImportFiles: 空文件列表 / Word 空内容明确报错', async () => {
  await assert.rejects(() => readImportFiles([], MATERIAL_FORMATS), /请先选择文件/);
  await assert.rejects(
    () => readImportFile(makeFile('空.docx', Buffer.alloc(0)), MATERIAL_FORMATS),
    /文件为空/,
  );
});
