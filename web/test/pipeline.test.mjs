import test from 'node:test';
import assert from 'node:assert/strict';

import { buildPipelineSteps, pipelineProgress } from '../src/utils/pipeline.ts';

const zero = { referenceAccounts: 0, analysisRuns: 0, topics: 0, projects: 0 };

test('buildPipelineSteps: 全空时 4 步齐全，第一步为当前', () => {
  const steps = buildPipelineSteps(zero);
  assert.equal(steps.length, 4);
  assert.deepEqual(steps.map((s) => s.key), ['reference', 'decompose', 'topic', 'create']);
  assert.equal(steps[0].isCurrent, true);
  assert.equal(steps.filter((s) => s.isCurrent).length, 1);
  assert.ok(steps.every((s) => !s.done));
});

test('buildPipelineSteps: 当前步骤 = 第一个未产出数据的步骤', () => {
  const steps = buildPipelineSteps({ referenceAccounts: 2, analysisRuns: 3, topics: 0, projects: 0 });
  assert.equal(steps[0].done, true);
  assert.equal(steps[1].done, true);
  assert.equal(steps[2].isCurrent, true);
  assert.equal(steps[3].isCurrent, false);
  assert.equal(steps[2].countUnit, '条选题');
});

test('buildPipelineSteps: 全部有数据则都完成、无当前步', () => {
  const steps = buildPipelineSteps({ referenceAccounts: 1, analysisRuns: 1, topics: 1, projects: 1 });
  assert.ok(steps.every((s) => s.done));
  assert.equal(steps.filter((s) => s.isCurrent).length, 0);
});

test('buildPipelineSteps: 负数/NaN/字符串安全降级为 0', () => {
  const steps = buildPipelineSteps({
    referenceAccounts: -1, analysisRuns: NaN, topics: '5', projects: undefined,
  });
  assert.ok(steps.every((s) => s.count === 0 && !s.done));
  assert.equal(steps[0].isCurrent, true);
});

test('pipelineProgress: 按完成步数给 0/25/50/75/100', () => {
  assert.equal(pipelineProgress([]), 0);
  assert.equal(pipelineProgress(buildPipelineSteps(zero)), 0);
  assert.equal(pipelineProgress(buildPipelineSteps({ referenceAccounts: 1, analysisRuns: 0, topics: 0, projects: 0 })), 25);
  assert.equal(pipelineProgress(buildPipelineSteps({ referenceAccounts: 1, analysisRuns: 1, topics: 1, projects: 1 })), 100);
});

test('buildPipelineSteps: 每步都有跳转路径和行动文案', () => {
  const steps = buildPipelineSteps(zero);
  assert.ok(steps.every((s) => s.to.startsWith('/') && s.cta.length > 0 && s.subtitle.length > 0));
});
