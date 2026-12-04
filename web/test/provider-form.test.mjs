import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProviderBody,
  emptyProviderForm,
  fillProviderForm,
  validateProviderForm,
} from '../src/utils/provider-form.ts';

const saved = {
  id: 'p-1',
  provider: 'gemini',
  label: 'Gemini3.8flash',
  model: 'gemini-3.8-flash-high',
  baseUrl: 'https://cpa.muxai.cc/v1',
  monthlyBudget: 0,
  apiKeyMasked: 'sk****b3u4',
  apiKeyConfigured: true,
};

test('编辑回填：完整带入接入信息，但密钥一律留空（不回显明文）', () => {
  const form = fillProviderForm(saved);
  assert.equal(form.provider, 'gemini');
  assert.equal(form.label, 'Gemini3.8flash');
  assert.equal(form.model, 'gemini-3.8-flash-high');
  assert.equal(form.baseUrl, 'https://cpa.muxai.cc/v1');
  assert.equal(form.monthlyBudget, 0);
  assert.equal(form.apiKey, '', '密钥必须留空，避免明文回显');
});

test('编辑回填：baseUrl 缺省与月预算 null 的兜底', () => {
  const form = fillProviderForm({ ...saved, baseUrl: null, monthlyBudget: null });
  assert.equal(form.baseUrl, '');
  assert.equal(form.monthlyBudget, 0);
});

test('提交体（编辑、密钥留空）：不携带 apiKey 字段 → 后端保持原密钥', () => {
  const form = fillProviderForm(saved);
  const body = buildProviderBody(form, false);
  assert.equal('apiKey' in body, false, '留空时不能传 apiKey，否则会被当作清空密钥');
  assert.equal(body.provider, 'gemini');
  assert.equal(body.model, 'gemini-3.8-flash-high');
  assert.equal(body.baseUrl, 'https://cpa.muxai.cc/v1');
});

test('提交体（编辑、填了新密钥）：携带 apiKey → 后端加密替换', () => {
  const form = fillProviderForm(saved);
  form.apiKey = 'sk-new-secret';
  const body = buildProviderBody(form, true);
  assert.equal(body.apiKey, 'sk-new-secret');
});

test('提交体：空白 trim 与空 baseUrl 的处理', () => {
  const form = { provider: '  deepseek  ', label: '  DS  ', model: '  ds-chat  ', baseUrl: '   ', apiKey: '', monthlyBudget: 0 };
  const body = buildProviderBody(form, false);
  assert.equal(body.provider, 'deepseek');
  assert.equal(body.label, 'DS');
  assert.equal(body.model, 'ds-chat');
  assert.equal(body.baseUrl, undefined, '空 baseUrl 不传，让后端用默认值');
});

test('必填校验：三项缺一即报错', () => {
  assert.equal(validateProviderForm(emptyProviderForm()), '请填写供应商标识、显示名称与模型');
  const form = fillProviderForm(saved);
  form.model = '   ';
  assert.equal(validateProviderForm(form), '请填写供应商标识、显示名称与模型');
  assert.equal(validateProviderForm(fillProviderForm(saved)), null, '完整表单应通过校验');
});
