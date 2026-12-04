/**
 * AI 模型供应商表单的纯逻辑：编辑回填、提交体构造。
 * 不依赖 Vue / DOM，便于用 Node test 直接回归（node --experimental-strip-types）。
 *
 * 背景：后端 PUT /system/providers/:id 是局部更新，且密钥遵循三态：
 *   - 字段不传（undefined）→ 保持原密钥
 *   - 传空串 → 清空密钥
 *   - 传非空 → 加密替换
 * 因此编辑回填时 apiKey 必须留空，提交时空串也不能误当「保持」传给后端。
 */

export interface ProviderFormState {
  provider: string;
  label: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  monthlyBudget: number;
}

export interface ProviderViewLike {
  id: string;
  provider: string;
  label: string;
  model: string;
  baseUrl?: string | null;
  monthlyBudget?: number | null;
  // 密钥永不回显明文：回填时一律置空
  apiKeyMasked?: string;
  apiKeyConfigured?: boolean;
}

export interface ProviderWriteBody {
  provider: string;
  label: string;
  model: string;
  baseUrl?: string;
  apiKey?: string;
  monthlyBudget: number;
}

export function emptyProviderForm(): ProviderFormState {
  return { provider: '', label: '', model: '', baseUrl: '', apiKey: '', monthlyBudget: 0 };
}

/** 编辑回填：把已保存配置铺到表单，apiKey 留空表示保持原密钥。 */
export function fillProviderForm(p: ProviderViewLike): ProviderFormState {
  return {
    provider: p.provider,
    label: p.label,
    model: p.model,
    baseUrl: p.baseUrl || '',
    apiKey: '',
    monthlyBudget: p.monthlyBudget ?? 0,
  };
}

/**
 * 由表单构造提交体。
 * @param apiKeyProvided 是否真的输入了新密钥。编辑时 apiKey 留空 = 不传该字段 = 保持原密钥。
 */
export function buildProviderBody(form: ProviderFormState, apiKeyProvided: boolean): ProviderWriteBody {
  const body: ProviderWriteBody = {
    provider: form.provider.trim(),
    label: form.label.trim(),
    model: form.model.trim(),
    baseUrl: form.baseUrl.trim() || undefined,
    monthlyBudget: form.monthlyBudget || 0,
  };
  if (apiKeyProvided) body.apiKey = form.apiKey;
  return body;
}

/** 表单必填校验：供应商标识、显示名称、模型三者缺一不可。 */
export function validateProviderForm(form: ProviderFormState): string | null {
  if (!form.provider.trim() || !form.label.trim() || !form.model.trim()) {
    return '请填写供应商标识、显示名称与模型';
  }
  return null;
}
