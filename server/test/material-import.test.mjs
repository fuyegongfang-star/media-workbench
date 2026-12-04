// T2.2 素材导入纯函数单测（不依赖数据库）：用 Node 内置 node --test 运行。
// 运行：node --test server/test/material-import.test.mjs（需先 npm run build 产出 dist）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';

import util from '../dist/modules/analysis/material-import.util.js';
const {
  normalizeMaterialText,
  computeFingerprint,
  parseMaterials,
  classifyMaterialCandidates,
} = util;

test('normalizeMaterialText: 小写 + 去空白与标点（含中文标点）', () => {
  assert.equal(normalizeMaterialText('  Hello，World！ '), 'helloworld');
  assert.equal(normalizeMaterialText('AI  写作。/测试'), 'ai写作测试');
});

test('computeFingerprint: 确定且对标题/正文顺序敏感', () => {
  const a = computeFingerprint('标题A', '正文内容');
  const a2 = computeFingerprint('标题A', '正文内容');
  const b = computeFingerprint('正文内容', '标题A');
  assert.equal(a, a2);
  assert.notEqual(a, b);
  // 与文档公式一致：sha256(normalize(title)+'\n'+normalize(body))
  const expected = createHash('sha256').update(normalizeMaterialText('标题A') + '\n' + normalizeMaterialText('正文内容')).digest('hex');
  assert.equal(a, expected);
});

test('parseMaterials CSV: 带表头解析 + 缺 title 跳过', async () => {
  const raw = 'title,body,sourceUrl\n某爆款,开头钩子+观点,https://x.com/a\n,只有正文无标题,https://y.com';
  const { rows, skipped } = await parseMaterials(raw, 'csv');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, '某爆款');
  assert.equal(rows[0].body, '开头钩子+观点');
  assert.equal(rows[0].sourceUrl, 'https://x.com/a');
  assert.equal(skipped.length, 1);
});

test('parseMaterials CSV: 无表头按列序', async () => {
  const raw = '标题B,正文B,https://b.com';
  const { rows } = await parseMaterials(raw, 'csv');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, '标题B');
  assert.equal(rows[0].body, '正文B');
});

test('parseMaterials JSON: 数组 + 单对象(form) 均支持', async () => {
  const arr = JSON.stringify([{ title: 'A', body: 'a' }, { title: 'B', body: 'b' }]);
  const { rows: r1 } = await parseMaterials(arr, 'json');
  assert.equal(r1.length, 2);
  const single = JSON.stringify({ title: 'Solo', body: 's' });
  const { rows: r2 } = await parseMaterials(single, 'form');
  assert.equal(r2.length, 1);
  assert.equal(r2[0].title, 'Solo');
});

test('parseMaterials JSON: 非法 JSON 抛错', async () => {
  await assert.rejects(() => parseMaterials('{bad', 'json'), /JSON 解析失败/);
});

test('parseMaterials markdown: 按标题拆分 + 无标题整篇兜底', async () => {
  const md = '# 主标题\n忽略的前言\n## 第一款标题\n这是第一款的正文。\n## 第二款标题\n第二款正文。';
  const { rows } = await parseMaterials(md, 'markdown');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, '第一款标题');
  assert.match(rows[0].body, /这是第一款的正文/);
  assert.equal(rows[1].title, '第二款标题');
  const plain = await parseMaterials('就一段普通文字没有标题', 'markdown');
  assert.equal(plain.rows.length, 1);
});

test('parseMaterials lines: 标题 - 正文 / 标题：正文', async () => {
  const raw = '10万+标题写法 - 先抛冲突再给方法\n情绪文案：用第一人称更有代入感';
  const { rows } = await parseMaterials(raw, 'lines');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, '10万+标题写法');
  assert.equal(rows[0].body, '先抛冲突再给方法');
  assert.equal(rows[1].title, '情绪文案');
});

test('classifyMaterialCandidates: 库内命中 + 批次内重复 + 默认动作', () => {
  const libFp = computeFingerprint('库内素材', '内容L');
  const batchFp = computeFingerprint('批次素材', '内容B');
  const rows = [
    { title: '新素材', body: '新鲜内容' },
    { title: '库内素材', body: '内容L' }, // 命中库内
    { title: '批次素材', body: '内容B' }, // 批次内首现（new）
    { title: '批次素材', body: '内容B' }, // 批次内重复
  ];
  const existing = new Map([[libFp, 'ex-id-1']]);
  const c = classifyMaterialCandidates(rows, existing);
  assert.equal(c[0].status, 'new');
  assert.equal(c[0].action, 'create');
  assert.equal(c[1].status, 'duplicate');
  assert.equal(c[1].existingId, 'ex-id-1');
  assert.equal(c[1].reason, '与库内已有素材指纹相同');
  assert.equal(c[1].action, 'skip');
  assert.equal(c[2].status, 'new');
  assert.equal(c[2].action, 'create');
  assert.equal(c[3].status, 'duplicate');
  assert.equal(c[3].batchDuplicateOf, 2);
  assert.equal(c[3].reason, '批次内重复');
});

test('parseMaterials excel: 真实工作簿 base64 往返解析', async () => {
  const XLSX = await import('xlsx');
  const wsData = [
    { title: 'Excel标题1', body: 'Excel正文1', sourceUrl: 'https://e.com/1' },
    { title: 'Excel标题2', body: 'Excel正文2' },
  ];
  const ws = XLSX.utils.json_to_sheet(wsData);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  const base64 = XLSX.write(wb, { type: 'base64', bookType: 'xlsx' });
  const { rows } = await parseMaterials(base64, 'excel');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, 'Excel标题1');
  assert.equal(rows[0].body, 'Excel正文1');
  assert.equal(rows[0].sourceUrl, 'https://e.com/1');
  assert.equal(rows[1].title, 'Excel标题2');
});

// ---------- Word(.docx) 导入：用真实的 ZIP 结构构造最小 OOXML 文档 ----------
// 不依赖 python-docx / mammoth，保证 CI 与本机都能复现。

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** 生成合法 docx 的 base64：method 8=deflate（Word 默认）/ 0=store。 */
function buildDocx(documentXml, method = 8) {
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/document.xml': documentXml,
  };
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const raw = Buffer.from(content, 'utf8');
    const comp = method === 8 ? deflateRawSync(raw) : raw;
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, comp);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comp.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + comp.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(files).length, 8);
  eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]).toString('base64');
}

function docXml(paragraphs) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join('')}</w:body></w:document>`;
}
const p = (text, style = '') =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t>${text}</w:t></w:r></w:p>`;

test('parseMaterials word: 单个 .docx 解析为一篇素材，标题样式转 Markdown，XML 实体解码', async () => {
  const base64 = buildDocx(docXml([
    p('对标文章标题', 'Heading1'),
    p('第一段正文 &amp; 说明'),
    p('第二段正文&lt;补充&gt;'),
    p('小标题', 'Heading2'),
    p('小标题下的内容'),
  ]));
  const { rows } = await parseMaterials(base64, 'word');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, '对标文章标题');
  assert.match(rows[0].body, /# 对标文章标题/);
  assert.match(rows[0].body, /## 小标题/);
  assert.match(rows[0].body, /第一段正文 & 说明/);
  assert.match(rows[0].body, /第二段正文<补充>/);
});

test('parseMaterials word: store（未压缩）ZIP 也能解析', async () => {
  const base64 = buildDocx(docXml([p('未压缩文档标题', '1'), p('正文内容')]), 0);
  const { rows } = await parseMaterials(base64, 'word');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, '未压缩文档标题');
  assert.match(rows[0].body, /正文内容/);
});

test('parseMaterials word: 一次导入多个 .docx（批量协议），逐个生成素材', async () => {
  const a = buildDocx(docXml([p('第一篇标题', 'Heading1'), p('第一篇正文')]));
  const b = buildDocx(docXml([p('第二篇标题', 'Heading1'), p('第二篇正文')]));
  const raw = JSON.stringify({
    type: 'media-workbench/docx-batch',
    files: [{ name: '对标A.docx', data: a }, { name: '对标B.docx', data: b }],
  });
  const { rows, skipped } = await parseMaterials(raw, 'word');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map((r) => r.title), ['第一篇标题', '第二篇标题']);
  assert.equal(skipped.length, 0);
});

test('parseMaterials word: 批量里单个坏文件不影响其余，并给出跳过原因', async () => {
  const good = buildDocx(docXml([p('好文档', 'Heading1'), p('正文')]));
  const raw = JSON.stringify({
    type: 'media-workbench/docx-batch',
    files: [{ name: '好.docx', data: good }, { name: '坏.docx', data: Buffer.from('not-a-zip').toString('base64') }],
  });
  const { rows, skipped } = await parseMaterials(raw, 'word');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, '好文档');
  assert.equal(skipped.length, 1);
  assert.match(skipped[0], /坏\.docx/);
});

test('parseMaterials word: 旧版 .doc / 非 docx 内容给出可操作错误', async () => {
  const ole2 = Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    Buffer.alloc(64),
  ]).toString('base64');
  await assert.rejects(() => parseMaterials(ole2, 'word'), /旧版 \.doc.*另存为 \.docx/);
  await assert.rejects(
    () => parseMaterials(Buffer.from('随便一段文字').toString('base64'), 'word'),
    /不是有效的 \.docx/,
  );
  await assert.rejects(() => parseMaterials('%%%not-base64%%%', 'word'), /不是合法 base64/);
});

test('parseMaterials word: 空文档用文件名兜底标题，不产出空素材', async () => {
  const raw = JSON.stringify({
    type: 'media-workbench/docx-batch',
    files: [{ name: '账号爆文合集.docx', data: buildDocx(docXml(['<w:p/>'])) }],
  });
  const { rows } = await parseMaterials(raw, 'word');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, '账号爆文合集');
});
