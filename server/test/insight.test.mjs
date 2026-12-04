// 对标一键分析纯函数单测（不依赖 DB / LLM）：需先 npm --prefix server run build 产出 dist。
import { test } from 'node:test';
import assert from 'node:assert/strict';

import cleanUtil from '../dist/modules/analysis/insight-clean.util.js';
import insight from '../dist/modules/analysis/insight.prompt.js';
import materialUtil from '../dist/modules/analysis/material-import.util.js';

const {
  cleanMaterialRow,
  toIsoDate,
  cleaningSummary,
} = cleanUtil;
const {
  renderInsightMessages,
  parseInsightJson,
  normalizeInsightCore,
  sanitizeUserTemplate,
  buildRulesInsight,
  titlePatterns,
  ALLOWED_PROMPT_VARS,
} = insight;
const { parseMaterials } = materialUtil;

test('cleanMaterialRow: 收敛四字段并清除页眉页脚/推广噪声', () => {
  const r = cleanMaterialRow({
    title: '## 为什么你的时间总不够用',
    body: [
      '来源：职场进化论',
      '2026年11月18日',
      '很多人以为时间管理就是列清单。',
      '',
      '',
      '真正的问题在于决策消耗。',
      '———',
      '点击关注，查看更多干货',
      '第 1 页 / 共 3 页',
      'https://example.com/qr',
    ].join('\n'),
  });
  assert.equal(r.title, '为什么你的时间总不够用', '去掉 markdown # 前缀');
  assert.equal(r.publishedBy, '职场进化论', '从「来源：」识别发文账号');
  assert.equal(r.publishedAt, '2026-11-18T00:00:00.000Z', '识别中文日期');
  assert.ok(r.body.includes('真正的问题在于决策消耗'));
  assert.ok(!r.body.includes('点击关注'), '推广行被清除');
  assert.ok(!r.body.includes('第 1 页'), '页码被清除');
  assert.ok(!r.body.includes('https://example.com/qr'), '纯链接行被清除');
  assert.ok(r.removedNoiseLines >= 3);
  assert.ok(cleaningSummary(r).includes('发文时间'));
});

test('cleanMaterialRow: 文件名兜底日期、账号名兜底、无日期不瞎编', () => {
  const r = cleanMaterialRow({
    title: '标题',
    body: '正文没有任何署名和日期。',
    sourceName: '对标账号A-2026-03-07',
    accountName: '对标账号A',
  });
  assert.equal(r.publishedAt, '2026-03-07T00:00:00.000Z');
  assert.equal(r.publishedBy, '对标账号A');
  const none = cleanMaterialRow({ title: '标题', body: '无日期无署名' });
  assert.equal(none.publishedAt, null);
  assert.equal(none.publishedBy, null);
});

test('cleanMaterialRow: 公众号导出「原创账号名+日期」连写也能识别', () => {
  const r = cleanMaterialRow({
    title: '一辈子和射手座吵吵闹闹相伴',
    body: '一辈子和射手座吵吵闹闹相伴 原创晚晚晴星座2026-05-25 06:20:00广东\n两人性格都直爽随性。',
  });
  assert.equal(r.publishedBy, '晚晚晴星座');
  assert.equal(r.publishedAt, '2026-05-25T00:00:00.000Z');
});

test('cleanMaterialRow: 「原创深度好文」无日期时不误判为账号', () => {
  const r = cleanMaterialRow({ title: '标题', body: '原创深度好文\n正文内容。' });
  assert.equal(r.publishedBy, null);
  assert.equal(r.publishedAt, null);
});

test('cleanMaterialRow: 导入显式列优先于正文识别', () => {
  const r = cleanMaterialRow({
    title: '标题',
    body: '作者：正文里的人\n2020-01-01',
    publishedBy: '表格指定账号',
    publishedAt: '2025-05-06',
  });
  assert.equal(r.publishedBy, '表格指定账号');
  assert.equal(r.publishedAt, '2025-05-06T00:00:00.000Z');
});

test('cleanMaterialRow: 幂等，二次清洗结果不变', () => {
  const first = cleanMaterialRow({ title: '# 标题', body: '甲\n\n\n乙\n点击关注' });
  const second = cleanMaterialRow({
    title: first.title, body: first.body,
    publishedBy: first.publishedBy, publishedAt: first.publishedAt,
  });
  assert.equal(second.title, first.title);
  assert.equal(second.body, first.body);
  assert.equal(second.publishedAt, first.publishedAt);
});

test('toIsoDate: 越界日期一律判无效', () => {
  assert.equal(toIsoDate('2026', '13', '01'), null);
  assert.equal(toIsoDate('2026', '02', '31'), null);
  assert.equal(toIsoDate('1999', '01', '01'), null);
  assert.equal(toIsoDate('2026', '2', '3'), '2026-02-03T00:00:00.000Z');
});

test('parseMaterials: CSV 导入后每行都带清洗后的四字段', async () => {
  const csv = [
    'title,body,发文账号,发文时间',
    '如何做复盘,复盘不是写日记,复盘研究所,2026-10-01',
    '3个提效习惯,别再堆时间了,复盘研究所,2026-10-08',
  ].join('\n');
  const { rows } = await parseMaterials(csv, 'csv');
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.ok(r.title && r.body, '标题与正文');
    assert.equal(r.publishedBy, '复盘研究所', '发文账号');
    assert.ok(r.publishedAt?.startsWith('2026-10-'), '发文时间');
  }
});

test('titlePatterns: 从真实标题归纳爆款特征', () => {
  const p = titlePatterns('3个方法，为什么你越努力越焦虑？');
  assert.ok(p.includes('数字量化'));
  assert.ok(p.includes('提问式'));
  assert.ok(p.includes('反常识纠偏'));
});

test('renderInsightMessages: 账号名/篇数/素材四字段全部入模', () => {
  const msgs = renderInsightMessages(
    [{ title: '标题A', publishedBy: '账号A', publishedAt: '2026-01-02T00:00:00.000Z', body: '正文A' }],
    '对标账号A',
  );
  assert.equal(msgs.length, 2);
  assert.ok(msgs[1].content.includes('对标账号A'));
  assert.ok(msgs[1].content.includes('发文账号：账号A'));
  assert.ok(msgs[1].content.includes('发文时间：2026-01-02'));
  assert.ok(!msgs[1].content.includes('{{count}}'));
  assert.ok(!msgs[1].content.includes('{{materials}}'));
});

test('parseInsightJson: 围栏 JSON 稳健解析 + 残缺字段补默认值', () => {
  const raw = '好的，结果如下：\n```json\n{"profile":{"niche":"职场效率"},"titleFormulas":[],"reversePrompt":{"userTemplate":"写 {{title}} 和 {{unknownVar}}"}}\n```';
  const core = parseInsightJson(raw, '账号A');
  assert.ok(core);
  assert.equal(core.profile.niche, '职场效率');
  assert.equal(core.profile.audience.who, '未识别目标人群');
  assert.ok(core.titleFormulas.length >= 1, '空公式列表回落规则兜底');
  assert.ok(core.reversePrompt.userTemplate.includes('{{title}}'));
  assert.ok(!core.reversePrompt.userTemplate.includes('{{unknownVar}}'), '未知占位符被剔除');
  assert.equal(parseInsightJson('模型没给 JSON', '账号A'), null);
});

test('sanitizeUserTemplate: 只保留白名单变量并保证 {{title}}', () => {
  const s = sanitizeUserTemplate('用 {{title}} 和 {{nope}} 写 {{topicTitle}}');
  assert.ok(s.includes('{{title}}'));
  assert.ok(s.includes('{{topicTitle}}'));
  assert.ok(!s.includes('{{nope}}'));
  assert.equal(sanitizeUserTemplate('  ').includes('{{title}}'), true);
  for (const v of ALLOWED_PROMPT_VARS) assert.ok(typeof v === 'string');
});

test('buildRulesInsight: 无模型时给出可归档的真实统计，不编造受众', () => {
  const materials = [
    { title: '3个方法，为什么你越努力越焦虑？', publishedBy: 'A', publishedAt: '2026-01-01T00:00:00.000Z', body: '' },
    { title: '5个习惯，别再堆时间了！', publishedBy: 'A', publishedAt: '2026-01-08T00:00:00.000Z', body: '' },
    { title: '7个技巧：复盘到底怎么做', publishedBy: 'A', publishedAt: '2026-01-15T00:00:00.000Z', body: '' },
  ];
  const core = buildRulesInsight(materials, '账号A');
  assert.ok(core.titleFormulas.length >= 1);
  assert.ok(core.titleFormulas[0].examples.length >= 1);
  assert.ok(core.profile.postingRhythm.includes('7 天'), '从日期算出节奏');
  assert.ok(core.profile.audience.who.includes('规则兜底'));
  assert.ok(core.reversePrompt.userTemplate.includes('{{title}}'));
  assert.ok(core.profile.evidence[0].includes('3 篇'));
});

test('normalizeInsightCore: 任意对象规范化为稳定结构', () => {
  const core = normalizeInsightCore({ profile: { nicheTags: '职场' }, titleFormulas: [{ formula: '数字+收益' }] }, '账号A');
  assert.deepEqual(core.profile.nicheTags, ['职场']);
  assert.equal(core.titleFormulas[0].formula, '数字+收益');
  assert.ok(core.reversePrompt.variables.length > 0);
});
