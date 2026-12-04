import test from 'node:test';
import assert from 'node:assert/strict';

import inc from '../dist/modules/content/generation/increment.prompt.js';
const {
  normalizeIncrementBrief,
  parseIncrementBrief,
  renderIncrementMessages,
  renderIncrementBriefForDraft,
} = inc;

import art from '../dist/modules/content/generation/article.prompt.js';
const { renderArticleDraftMessages } = art;

const SAMPLE = {
  title: '为什么越来越多人开始拒绝“情绪稳定”',
  titleBasis: '切入当下职场热议',
  topicTitle: '情绪稳定的代价',
  topicAngle: '反常识',
  topicAudience: '职场人',
  strategySummary: '定位：职场观察；调性：犀利直给',
  analysisSummary: '{"hooks":["情绪稳定是成年人最重要的能力"],"structure":"痛点引入-观点展开-案例佐证-行动号召"}',
};

test('normalizeIncrementBrief: 规范化字段，readiness 限幅', () => {
  const b = normalizeIncrementBrief({
    differences: ['别人写“要情绪稳定”，本文写“稳定的代价”'],
    points: [{ angle: '稳定的隐性成本', why: '少有人写', need: '亲历案例', gain: '新视角' }, { why: '缺 angle' }],
    saturated: ['情绪稳定最重要'],
    infoChecklist: ['一个真实案例'],
    readiness: 180,
    recommendation: '从代价切入',
  });
  assert.equal(b.points.length, 1);
  assert.equal(b.readiness, 100);
  assert.equal(b.recommendation, '从代价切入');
});

test('parseIncrementBrief: 支持 ```json 围栏', () => {
  const raw = '```json\n{"differences":["d1"],"points":[{"angle":"a1"}],"readiness":40}\n```';
  const b = parseIncrementBrief(raw);
  assert.deepEqual(b.differences, ['d1']);
  assert.equal(b.points[0].angle, 'a1');
  assert.equal(b.readiness, 40);
});

test('parseIncrementBrief: 非 JSON 时保留 rawText 不丢内容', () => {
  const b = parseIncrementBrief('模型返回了一段解释文字');
  assert.equal(b.rawText, '模型返回了一段解释文字');
  assert.equal(b.points.length, 0);
});

test('renderIncrementMessages: 所有占位符都被替换', () => {
  const msgs = renderIncrementMessages(SAMPLE);
  const text = msgs.map((m) => m.content).join('\n');
  assert.ok(text.includes(SAMPLE.title));
  assert.ok(text.includes(SAMPLE.analysisSummary));
  assert.ok(!text.includes('{{'));
});

test('renderIncrementBriefForDraft: 只注入勾选的切入点', () => {
  const brief = normalizeIncrementBrief({
    points: [
      { angle: 'A', why: 'whyA', need: 'needA', gain: 'gainA' },
      { angle: 'B', why: 'whyB', need: 'needB', gain: 'gainB' },
    ],
    saturated: ['套话1'],
    infoChecklist: ['补数据'],
    recommendation: '选A',
  });
  const text = renderIncrementBriefForDraft(brief, { selectedAngles: ['A'] });
  assert.ok(text.includes('A'));
  assert.ok(!text.includes('whyB'));
  assert.ok(text.includes('必须回避'));
  assert.ok(text.includes('套话1'));
});

test('renderIncrementBriefForDraft: 一手补充信息最高优先级注入', () => {
  const brief = normalizeIncrementBrief({ points: [{ angle: 'A' }] });
  const text = renderIncrementBriefForDraft(brief, { supplements: '我自己的亲历数据：留存率提升了20%' });
  assert.ok(text.includes('作者补充的一手信息'));
  assert.ok(text.includes('留存率提升了20%'));
});

test('renderArticleDraftMessages: 增量简报注入正文 prompt', () => {
  const ctx = {
    title: SAMPLE.title,
    titleBasis: SAMPLE.titleBasis,
    topicTitle: SAMPLE.topicTitle,
    topicAudience: SAMPLE.topicAudience,
    topicAngle: SAMPLE.topicAngle,
    topicTags: '职场',
    strategySummary: SAMPLE.strategySummary,
    analysisSummary: SAMPLE.analysisSummary,
    incrementBrief: '必须落实：从“稳定的代价”切入，回避“情绪稳定最重要”',
    currentContent: '',
    action: '',
  };
  const msgs = renderArticleDraftMessages(ctx);
  const text = msgs.map((m) => m.content).join('\n');
  assert.ok(text.includes('必须落实：从“稳定的代价”切入'));
  assert.ok(!text.includes('{{incrementBrief}}'));
  assert.ok(text.includes('结构服务于论点，不要套用固定模板'));
  const req = text.slice(text.indexOf('要求：'));
  assert.ok(!req.includes('痛点引入-观点展开-案例佐证-行动号召'));
});

test('renderArticleDraftMessages: 无增量简报时给温和兜底', () => {
  const ctx = {
    title: 't', titleBasis: '', topicTitle: '', topicAudience: '', topicAngle: '', topicTags: '',
    strategySummary: '', analysisSummary: '', incrementBrief: '', currentContent: '', action: '',
  };
  const text = renderArticleDraftMessages(ctx).map((m) => m.content).join('\n');
  assert.ok(text.includes('尚未做增量点分析'));
});
