<template>
  <div class="insight">
    <header class="ins-head">
      <div>
        <h1>对标分析</h1>
        <p>导入对标文章 → 自动清洗成四个字段 → 一键分析此账号 → 确认归档 → 写作工作台直接调用</p>
      </div>
      <span class="ins-tag">新版流程</span>
    </header>

    <div class="ins-steps">
      <div
        v-for="s in stepList"
        :key="s.no"
        class="ins-step"
        :class="{ done: step > s.no, active: step === s.no }"
      >
        <span class="ins-step-no">{{ s.no }}</span>
        <span>{{ s.label }}</span>
      </div>
    </div>

    <!-- ① 导入 + 清洗 -->
    <section class="ins-card">
      <div class="ins-card-head">
        <h2><span class="ins-no">1</span> 导入对标文章</h2>
        <span class="ins-sub">Word / CSV / JSON / Markdown / TXT / Excel，可一次选多篇 Word</span>
      </div>
      <p class="ins-hint">
        导入时会自动清洗：去掉页眉页脚与推广噪声，并保留
        <strong>发文账号、发文时间、文章标题、文章正文</strong> 四个字段。
        识别不到发文时间会留空，不会瞎编；发文账号未标注时暂用对标账号名，可在预览里改。
      </p>

      <div class="ins-row">
        <label class="ins-field">
          <span>对标账号 <em>必选</em></span>
          <select v-model="refId" @change="onRefChange">
            <option value="">请选择对标账号</option>
            <option v-for="a in refAccounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </label>
        <button class="ins-btn" type="button" @click="loadRefs">刷新账号</button>
        <span class="ins-inline">
          还没建账号？
          <router-link to="/analysis/legacy">去旧版页面新建</router-link>
        </span>
      </div>

      <ImportFilePicker
        :allowed-formats="MATERIAL_FILE_FORMATS"
        hint="支持 .docx（可多选）/ .csv / .json / .md / .txt / .xlsx；也可以拖进来"
        @loaded="onMaterialFile"
        @cleared="clearMaterialFile"
      />

      <div class="ins-row ins-row-top">
        <label class="ins-field">
          <span>导入格式</span>
          <select v-model="matFormat">
            <option v-for="f in formatOptions" :key="f.value" :value="f.value">{{ f.label }}</option>
          </select>
        </label>
        <button class="ins-btn primary" type="button" :disabled="!canPreview || previewing" @click="previewImport">
          {{ previewing ? '解析中…' : '解析并预览' }}
        </button>
        <span class="ins-inline">{{ formatHint }}</span>
      </div>

      <textarea
        v-model="matRaw"
        class="ins-textarea"
        rows="5"
        placeholder="也可以直接把文章内容粘贴到这里；选了文件后这里会自动填入，请勿手动改动 Word/Excel 的编码内容。"
      />
      <p v-if="matPreviewError" class="ins-err">{{ matPreviewError }}</p>

      <div v-if="matPreview" class="ins-preview">
        <div class="ins-preview-head">
          <strong>清洗预览</strong>
          <span>共 {{ matPreview.parsed }} 条 · 新增 {{ newCount }} 条 · 重复 {{ matPreview.parsed - newCount }} 条</span>
          <span v-if="!matPreview.dbChecked" class="ins-warn-inline">库内查重暂不可用，仍可导入</span>
        </div>
        <p class="ins-hint">下面就是入库后的四个字段；正文只显示开头，点「提交导入」即完成清洗与归档。</p>
        <div class="ins-table-wrap">
          <table class="ins-table">
            <thead>
              <tr>
                <th>发文账号</th>
                <th>发文时间</th>
                <th>文章标题</th>
                <th>文章正文（开头）</th>
                <th>动作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in matPreview.candidates" :key="c.index">
                <td>
                  <input
                    class="ins-cell-input"
                    :value="c.publishedBy || ''"
                    placeholder="未标注"
                    @input="setPublishedBy(c, $event)"
                  />
                </td>
                <td>{{ shortDate(c.publishedAt) }}</td>
                <td class="ins-strong">{{ c.title }}</td>
                <td class="ins-excerpt">{{ c.body?.replace(/\s+/g, ' ').slice(0, 60) || '（空）' }}</td>
                <td>
                  <select v-model="c.action" class="ins-cell-select">
                    <option value="create">导入</option>
                    <option value="skip">跳过</option>
                    <option value="merge">标记重复</option>
                    <option value="copy">保留副本</option>
                  </select>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="matPreview.skipped.length" class="ins-hint">已跳过脏行：{{ matPreview.skipped.join('；') }}</p>
        <button class="ins-btn primary" type="button" :disabled="importing" @click="commitImport">
          {{ importing ? '提交中…' : `提交导入（${newCount} 条）` }}
        </button>
      </div>
      <p v-if="importDone" class="ins-ok">
        ✓ 已入库 {{ importedCount }} 篇。下一步直接点下面的「一键分析此账号」。
      </p>
    </section>

    <!-- ② 一键分析 -->
    <section class="ins-card">
      <div class="ins-card-head">
        <h2><span class="ins-no">2</span> 一键分析此账号</h2>
        <span class="ins-sub">不用建任务、不用刷新、不用手动流转</span>
      </div>
      <p class="ins-hint">
        会把这个对标账号名下最近 30 篇文章合起来分析，一次产出：账号赛道与受众画像、爆款标题公式、可直接用于生文的反推提示词。
      </p>
      <div class="ins-row">
        <label class="ins-field">
          <span>归档归属（自有账号，可选）</span>
          <select v-model="ownedId">
            <option value="">暂不指定</option>
            <option v-for="a in ownedAccounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </label>
        <button class="ins-btn primary big" type="button" :disabled="!refId || analyzing" @click="runAnalyze">
          {{ analyzing ? '正在分析…' : '一键分析此账号' }}
        </button>
      </div>
      <p v-if="analyzing" class="ins-progress">
        正在读取素材并归纳赛道、受众、标题公式与生文提示词……通常 10–60 秒，页面会自动出结果，<strong>不用刷新</strong>。
      </p>
      <p v-if="analyzeError" class="ins-err">{{ analyzeError }}</p>
    </section>

    <!-- ③ 结果 + 确认归档 -->
    <section v-if="result" class="ins-card ins-result">
      <div class="ins-card-head">
        <h2><span class="ins-no">3</span> 分析结果（看明白、确认无误再归档）</h2>
        <span class="ins-sub">{{ result.accountName }} · {{ result.materialCount }} 篇素材</span>
      </div>
      <div class="ins-badges">
        <span class="ins-badge" :class="result.engine === 'llm' ? 'good' : 'warn'">
          {{ result.engine === 'llm' ? '模型分析' : '规则兜底' }}
        </span>
        <span v-if="result.model" class="ins-badge">{{ result.model }}</span>
        <span class="ins-badge">{{ result.titleFormulas.length }} 条标题公式</span>
        <span v-if="result.status === 'archived'" class="ins-badge good">已归档</span>
      </div>
      <p v-if="result.note" class="ins-warn">{{ result.note }}</p>

      <div class="ins-grid">
        <!-- 账号画像 -->
        <article class="ins-result-card">
          <h3>账号画像 <small>赛道 / 受众 / 风格</small></h3>
          <div class="ins-niche">{{ result.profile.niche || '未识别' }}</div>
          <div v-if="result.profile.nicheTags?.length" class="ins-chips">
            <span v-for="t in result.profile.nicheTags" :key="t" class="ins-chip">{{ t }}</span>
          </div>
          <dl class="ins-dl">
            <dt>目标人群</dt><dd>{{ result.profile.audience?.who || '—' }}</dd>
            <dt>核心痛点</dt><dd>{{ joinList(result.profile.audience?.painPoints) }}</dd>
            <dt>典型场景</dt><dd>{{ joinList(result.profile.audience?.scenarios) }}</dd>
            <dt>账号定位</dt><dd>{{ result.profile.positioning || '—' }}</dd>
            <dt>常写栏目</dt><dd>{{ joinList(result.profile.contentPillars) }}</dd>
            <dt>风格调性</dt><dd>{{ result.profile.tone || '—' }}</dd>
            <dt>常见结构</dt><dd>{{ result.profile.structure || '—' }}</dd>
            <dt>发文节奏</dt><dd>{{ result.profile.postingRhythm || '—' }}</dd>
          </dl>
          <details v-if="result.profile.evidence?.length" class="ins-details">
            <summary>归纳依据（{{ result.profile.evidence.length }} 条）</summary>
            <ul><li v-for="(e, i) in result.profile.evidence" :key="i">{{ e }}</li></ul>
          </details>
        </article>

        <!-- 标题公式 -->
        <article class="ins-result-card">
          <h3>爆款标题公式 <small>勾选要归档的</small></h3>
          <label v-for="(f, i) in result.titleFormulas" :key="i" class="ins-formula">
            <input type="checkbox" :value="i" v-model="selectedFormulaIdx" />
            <span>
              <strong>{{ f.formula }}</strong>
              <em>{{ f.why }}</em>
              <span v-if="f.examples?.length" class="ins-examples">样例：{{ f.examples.join(' / ') }}</span>
            </span>
          </label>
          <p v-if="!result.titleFormulas.length" class="ins-hint">本次没有归纳出标题公式。</p>
        </article>

        <!-- 反推提示词 -->
        <article class="ins-result-card">
          <h3>反推生文提示词 <small>写作台可直接调用</small></h3>
          <div class="ins-kv"><span>system 角色</span><p>{{ result.reversePrompt.systemRole }}</p></div>
          <div class="ins-kv">
            <span>user 模板</span>
            <pre class="ins-pre">{{ result.reversePrompt.userTemplate }}</pre>
          </div>
          <p class="ins-hint">{{ result.reversePrompt.usageTips }}</p>
          <button class="ins-btn" type="button" @click="copyText(result.reversePrompt.userTemplate)">复制模板</button>
        </article>

        <!-- 清洗后的素材 -->
        <article class="ins-result-card">
          <h3>清洗后的素材 <small>四字段已入库</small></h3>
          <div class="ins-table-wrap ins-mini">
            <table class="ins-table">
              <thead><tr><th>发文账号</th><th>发文时间</th><th>标题</th><th>正文</th></tr></thead>
              <tbody>
                <tr v-for="m in result.materials" :key="m.id">
                  <td>{{ m.publishedBy || '—' }}</td>
                  <td>{{ shortDate(m.publishedAt) }}</td>
                  <td class="ins-strong">{{ m.title }}</td>
                  <td class="ins-excerpt">{{ m.excerpt }}（{{ m.bodyLength }} 字）</td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>
      </div>

      <div class="ins-archive">
        <label class="ins-check"><input type="checkbox" v-model="archiveProfile" /> 归档账号画像（归账号维度）</label>
        <label class="ins-check"><input type="checkbox" v-model="archivePrompt" /> 归档反推提示词（归提示词）</label>
        <span class="ins-inline">标题公式按上方勾选归档（已选 {{ selectedFormulaIdx.length }} 条）</span>
        <button class="ins-btn primary" type="button" :disabled="archiving" @click="doArchive">
          {{ archiving ? '归档中…' : '确认归档（各归各入库）' }}
        </button>
      </div>
      <p v-if="archiveError" class="ins-err">{{ archiveError }}</p>
      <p v-if="archivedCount !== null" class="ins-ok">
        ✓ 已归档 {{ archivedCount }} 项，账号画像 / 标题公式 / 生文提示词各归各入库。
        <router-link to="/content">去写作工作台</router-link> 新建内容项目时即可下拉选择调用；
        在下拉里还能「设为账号默认」，之后建项目自动带上。
      </p>
    </section>

    <!-- 最近分析 -->
    <section class="ins-card">
      <div class="ins-card-head">
        <h2>最近分析</h2>
        <button class="ins-btn" type="button" @click="loadRuns">刷新</button>
      </div>
      <p class="ins-hint">每次一键分析都会先落库。即使页面超时或断网，回来点开这条就能看到结果，不用重跑。</p>
      <div v-if="!runs.length" class="ins-empty">还没有分析记录。先导入文章，再点「一键分析此账号」。</div>
      <ul v-else class="ins-runs">
        <li v-for="r in runs" :key="r.insightId">
          <button class="ins-run-btn" type="button" @click="openRun(r.insightId)">
            <strong>{{ r.sourceAccountName }}</strong>
            <span>{{ r.materialCount }} 篇 · {{ r.engine === 'llm' ? '模型分析' : '规则兜底' }} · {{ r.createdAt.slice(0, 16).replace('T', ' ') }}</span>
          </button>
          <span class="ins-badge" :class="r.status === 'archived' ? 'good' : ''">
            {{ r.status === 'archived' ? '已归档' : '待确认' }}
          </span>
        </li>
      </ul>
    </section>

    <details class="ins-legacy">
      <summary>历史与高级（旧版手动流程）</summary>
      <p>
        旧版的「单篇拆解任务 / 账号级汇总 / 策略版本 / 手写 JSON」是面向工程调试的多步流程，已从主界面移除，但数据与入口都保留，没有删除。
        需要查历史拆解结果或手动维护策略版本时再打开。
      </p>
      <router-link class="ins-btn" to="/analysis/legacy">打开旧版对标分析</router-link>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import ImportFilePicker from '../components/ImportFilePicker.vue';
import type { ImportFileFormat } from '../utils/import-file';
import {
  analyzeInsight,
  archiveInsight,
  commitMaterialImport,
  fetchReferenceAccounts,
  getInsightRun,
  listInsightRuns,
  listOwnedAccounts,
  previewMaterialImport,
  type InsightResult,
  type InsightRunItem,
  type MaterialImportCandidate,
  type MaterialImportCommitRow,
  type MaterialImportFormat,
  type MaterialImportPreviewResult,
  type OwnedAccountItem,
  type ReferenceAccount,
} from '../api/http';

const MATERIAL_FILE_FORMATS: readonly ImportFileFormat[] = [
  'csv', 'json', 'markdown', 'lines', 'form', 'excel', 'word',
];
const formatOptions: { value: MaterialImportFormat; label: string }[] = [
  { value: 'word', label: 'Word（.docx，可多选）' },
  { value: 'csv', label: 'CSV' },
  { value: 'json', label: 'JSON' },
  { value: 'markdown', label: 'Markdown（按标题拆分）' },
  { value: 'lines', label: '每行「标题 - 正文」' },
  { value: 'form', label: '单条表单 JSON' },
  { value: 'excel', label: 'Excel（.xlsx）' },
];

const stepList = [
  { no: 1, label: '导入并清洗' },
  { no: 2, label: '一键分析' },
  { no: 3, label: '确认结果' },
  { no: 4, label: '归档 · 写作台调用' },
];

const refAccounts = ref<ReferenceAccount[]>([]);
const ownedAccounts = ref<OwnedAccountItem[]>([]);
const refId = ref('');
const ownedId = ref('');
const runs = ref<InsightRunItem[]>([]);

const matFormat = ref<MaterialImportFormat>('word');
const matRaw = ref('');
const matLoadedName = ref('');
const matPreview = ref<MaterialImportPreviewResult | null>(null);
const matPreviewError = ref('');
const previewing = ref(false);
const importing = ref(false);
const importDone = ref(false);
const importedCount = ref(0);

const analyzing = ref(false);
const analyzeError = ref('');
const result = ref<InsightResult | null>(null);
const archiving = ref(false);
const archiveError = ref('');
const archivedCount = ref<number | null>(null);
const archiveProfile = ref(true);
const archivePrompt = ref(true);
const selectedFormulaIdx = ref<number[]>([]);

const step = computed(() => {
  if (archivedCount.value !== null) return 4;
  if (result.value) return 3;
  if (importDone.value) return 2;
  return 1;
});
const canPreview = computed(() => !!refId.value && !!matRaw.value.trim());
const newCount = computed(
  () => matPreview.value?.candidates.filter((c) => c.action !== 'skip').length ?? 0,
);
const formatHint = computed(() => {
  switch (matFormat.value) {
    case 'word': return '一次可选多篇 .docx；旧版 .doc 请先用 Word/WPS 另存为 .docx。';
    case 'excel': return '只读首个工作表，首行需含 title 表头。';
    case 'csv': return '首行表头可含 title,body,发文账号,发文时间。';
    case 'json': return '数组或单对象，字段同 CSV。';
    case 'markdown': return '按 # / ## 标题拆成多篇。';
    case 'lines': return '每行一条：标题 - 正文。';
    default: return '单条表单 JSON。';
  }
});

function shortDate(iso?: string | null): string {
  return iso ? iso.slice(0, 10) : '—';
}
function joinList(v?: string[]): string {
  return Array.isArray(v) && v.length ? v.join('、') : '—';
}
async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    /* 非安全上下文下剪贴板不可用，用户仍可手动选中复制 */
  }
}
function setPublishedBy(c: MaterialImportCandidate, e: Event) {
  c.publishedBy = (e.target as HTMLInputElement).value;
}

async function loadRefs() {
  try {
    refAccounts.value = await fetchReferenceAccounts();
  } catch {
    refAccounts.value = [];
  }
}
async function loadOwned() {
  try {
    ownedAccounts.value = await listOwnedAccounts();
  } catch {
    ownedAccounts.value = [];
  }
}
async function loadRuns() {
  try {
    runs.value = await listInsightRuns(refId.value || undefined);
  } catch {
    runs.value = [];
  }
}
function onRefChange() {
  matPreview.value = null;
  importDone.value = false;
  result.value = null;
  archivedCount.value = null;
  void loadRuns();
}

function onMaterialFile(f: { raw: string; format: ImportFileFormat; name: string }) {
  matRaw.value = f.raw;
  matFormat.value = f.format as MaterialImportFormat;
  matLoadedName.value = f.name;
  matPreview.value = null;
  matPreviewError.value = '';
  importDone.value = false;
}
function clearMaterialFile() {
  if (!matLoadedName.value) return;
  matRaw.value = '';
  matLoadedName.value = '';
  matPreview.value = null;
  matPreviewError.value = '';
}

async function previewImport() {
  matPreviewError.value = '';
  matPreview.value = null;
  if (!refId.value) {
    matPreviewError.value = '请先选择一个对标账号，导入的文章要归到它名下。';
    return;
  }
  const isWord = /\.docx$/i.test(matLoadedName.value);
  const isExcel = /\.xlsx?$/i.test(matLoadedName.value);
  if (isWord && matFormat.value !== 'word') {
    matPreviewError.value = `已载入 Word 文件，但格式是「${matFormat.value}」。请切回 Word，或点「清除」后粘贴其它格式文本。`;
    return;
  }
  if (matFormat.value === 'word' && !isWord) {
    matPreviewError.value = 'Word 格式需要先选择 / 拖入 .docx 文件；若要粘贴文本，请把格式切到 CSV / JSON / Markdown。';
    return;
  }
  if (matFormat.value === 'excel' && !isExcel) {
    matPreviewError.value = 'Excel 格式需要先选择 .xlsx 文件；若要粘贴文本，请切到 CSV / JSON。';
    return;
  }
  previewing.value = true;
  try {
    const r = await previewMaterialImport(
      { referenceAccountId: refId.value, format: matFormat.value, raw: matRaw.value },
      matFormat.value === 'word' ? 30000 : 8000,
    );
    matPreview.value = r;
    if (!r.candidates.length) {
      matPreviewError.value = '没有解析出可导入的文章，请检查文件内容与格式。';
    }
  } catch (e) {
    matPreviewError.value = `解析失败：${(e as Error).message}`;
  } finally {
    previewing.value = false;
  }
}

async function commitImport() {
  if (!matPreview.value || !refId.value) return;
  const rows: MaterialImportCommitRow[] = matPreview.value.candidates
    .filter((c) => c.action !== 'skip')
    .map((c) => ({
      action: c.action,
      title: c.title,
      body: c.body,
      sourceUrl: c.sourceUrl || undefined,
      author: c.author || undefined,
      collectedAt: c.collectedAt || undefined,
      licenseNote: c.licenseNote || undefined,
      publishedBy: c.publishedBy || undefined,
      publishedAt: c.publishedAt || undefined,
      existingId: c.existingId || undefined,
    }));
  if (!rows.length) {
    matPreviewError.value = '所有行都被设为「跳过」，没有可导入的内容。';
    return;
  }
  importing.value = true;
  matPreviewError.value = '';
  try {
    const r = await commitMaterialImport(refId.value, rows, 30000);
    importedCount.value = r.created;
    importDone.value = true;
    matPreview.value = null;
    matRaw.value = '';
    matLoadedName.value = '';
    result.value = null;
    archivedCount.value = null;
    if (!r.created) matPreviewError.value = '没有成功入库：请确认对标账号存在、数据库已连接。';
  } catch (e) {
    matPreviewError.value = `提交失败：${(e as Error).message}`;
  } finally {
    importing.value = false;
  }
}

async function runAnalyze() {
  if (!refId.value) return;
  analyzing.value = true;
  analyzeError.value = '';
  archivedCount.value = null;
  try {
    const r = await analyzeInsight({
      referenceAccountId: refId.value,
      ...(ownedId.value ? { ownedAccountId: ownedId.value } : {}),
    });
    applyResult(r);
    await loadRuns();
  } catch (e) {
    analyzeError.value = `分析失败：${(e as Error).message}`;
  } finally {
    analyzing.value = false;
  }
}

function applyResult(r: InsightResult) {
  result.value = r;
  archiveProfile.value = true;
  archivePrompt.value = true;
  selectedFormulaIdx.value = r.titleFormulas.map((_, i) => i);
  archiveError.value = '';
}

async function openRun(id: string) {
  analyzeError.value = '';
  try {
    applyResult(await getInsightRun(id));
  } catch (e) {
    analyzeError.value = `读取分析记录失败：${(e as Error).message}`;
  }
}

async function doArchive() {
  if (!result.value) return;
  if (!archiveProfile.value && !archivePrompt.value && !selectedFormulaIdx.value.length) {
    archiveError.value = '至少勾选一项再归档（账号画像 / 标题公式 / 反推提示词）。';
    return;
  }
  archiving.value = true;
  archiveError.value = '';
  try {
    const r = await archiveInsight({
      insightId: result.value.insightId,
      ...(ownedId.value ? { ownedAccountId: ownedId.value } : {}),
      profile: archiveProfile.value,
      reversePrompt: archivePrompt.value,
      titleFormulaIndexes: selectedFormulaIdx.value,
    });
    archivedCount.value = r.archived;
    await loadRuns();
  } catch (e) {
    archiveError.value = `归档失败：${(e as Error).message}`;
  } finally {
    archiving.value = false;
  }
}

onMounted(() => {
  void loadRefs();
  void loadOwned();
  void loadRuns();
});
</script>

<style scoped>
.insight { max-width: 1180px; margin: 0 auto; padding: 22px 20px 60px; color: var(--text, #e6e8ef); }
.ins-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.ins-head h1 { margin: 0 0 6px; font-size: 24px; font-weight: 600; }
.ins-head p { margin: 0; font-size: 13px; color: var(--side-text, #9aa3b2); }
.ins-tag { flex: none; font-size: 12px; padding: 4px 10px; border-radius: 999px; border: 1px solid #2f6b52; color: #7fe0b0; }
.ins-steps { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 18px; }
.ins-step { display: flex; align-items: center; gap: 8px; padding: 7px 14px; border-radius: 8px; border: 1px solid var(--border, #2a2c3a); font-size: 12px; color: var(--side-text, #9aa3b2); }
.ins-step-no { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: #2a2c3a; font-size: 11px; }
.ins-step.active { border-color: var(--brand, #4f8cff); color: #cfe0ff; background: rgba(79, 140, 255, 0.1); }
.ins-step.active .ins-step-no { background: var(--brand, #4f8cff); color: #fff; }
.ins-step.done { border-color: #2f6b52; color: #7fe0b0; }
.ins-step.done .ins-step-no { background: #2f6b52; color: #fff; }
.ins-card { border: 1px solid var(--border, #2a2c3a); border-radius: 12px; background: var(--surface, #161824); padding: 18px; margin-bottom: 16px; }
.ins-card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 10px; }
.ins-card-head h2 { margin: 0; font-size: 16px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
.ins-no { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 6px; background: rgba(79, 140, 255, 0.18); color: #9fc1ff; font-size: 12px; }
.ins-sub { font-size: 12px; color: var(--side-text, #9aa3b2); }
.ins-hint { margin: 6px 0 12px; font-size: 12px; line-height: 1.7; color: var(--side-text, #9aa3b2); }
.ins-hint strong { color: #cfe0ff; font-weight: 600; }
.ins-row { display: flex; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
.ins-row-top { margin-top: 12px; }
.ins-field { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--side-text, #9aa3b2); min-width: 240px; }
.ins-field em { color: #ff9b9b; font-style: normal; }
.ins-field select, .ins-cell-select {
  background: #10121d; color: var(--text, #e6e8ef); border: 1px solid var(--border, #2a2c3a);
  border-radius: 6px; padding: 7px 10px; font-size: 13px; min-width: 220px;
}
.ins-btn { background: #1d2030; border: 1px solid var(--border, #2a2c3a); color: var(--text, #e6e8ef); border-radius: 6px; padding: 8px 14px; font-size: 13px; cursor: pointer; text-decoration: none; display: inline-block; }
.ins-btn:hover:not(:disabled) { border-color: var(--brand, #4f8cff); }
.ins-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.ins-btn.primary { background: var(--brand, #4f8cff); border-color: var(--brand, #4f8cff); color: #fff; }
.ins-btn.big { padding: 10px 22px; font-size: 14px; }
.ins-inline { font-size: 12px; color: var(--side-text, #9aa3b2); }
.ins-inline a, .ins-ok a, .ins-legacy a { color: #9fc1ff; text-decoration: none; }
.ins-inline a:hover, .ins-ok a:hover { text-decoration: underline; }
.ins-textarea { width: 100%; margin-top: 12px; box-sizing: border-box; background: #10121d; color: var(--text, #e6e8ef); border: 1px solid var(--border, #2a2c3a); border-radius: 8px; padding: 10px; font-size: 12px; font-family: inherit; resize: vertical; }
.ins-err { margin: 10px 0 0; padding: 8px 10px; border-radius: 6px; background: rgba(255, 90, 90, 0.1); color: #ff9b9b; font-size: 12px; }
.ins-warn { margin: 10px 0; padding: 8px 10px; border-radius: 6px; background: rgba(240, 180, 60, 0.1); color: #f5c775; font-size: 12px; line-height: 1.6; }
.ins-warn-inline { color: #f5c775; font-size: 12px; }
.ins-ok { margin: 12px 0 0; padding: 9px 12px; border-radius: 6px; background: rgba(60, 200, 130, 0.1); color: #7fe0b0; font-size: 12px; line-height: 1.7; }
.ins-progress { margin: 12px 0 0; padding: 10px 12px; border-radius: 6px; background: rgba(79, 140, 255, 0.1); color: #cfe0ff; font-size: 12px; line-height: 1.7; }
.ins-preview { margin-top: 14px; border-top: 1px solid var(--border, #2a2c3a); padding-top: 12px; }
.ins-preview-head { display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; font-size: 13px; }
.ins-preview-head span { color: var(--side-text, #9aa3b2); font-size: 12px; }
.ins-table-wrap { overflow-x: auto; margin-bottom: 10px; }
.ins-table { width: 100%; border-collapse: collapse; font-size: 12px; min-width: 720px; }
.ins-table th, .ins-table td { border-bottom: 1px solid var(--border, #2a2c3a); padding: 8px; text-align: left; vertical-align: top; }
.ins-table th { color: var(--side-text, #9aa3b2); font-weight: 500; white-space: nowrap; }
.ins-table td { color: var(--text, #e6e8ef); }
.ins-table .ins-strong { font-weight: 500; max-width: 240px; }
.ins-table .ins-excerpt { color: var(--side-text, #9aa3b2); max-width: 300px; }
.ins-cell-input { width: 120px; background: #10121d; color: var(--text, #e6e8ef); border: 1px solid var(--border, #2a2c3a); border-radius: 5px; padding: 5px 7px; font-size: 12px; }
.ins-cell-select { min-width: 96px; padding: 5px 7px; font-size: 12px; }
.ins-badges { display: flex; gap: 8px; flex-wrap: wrap; margin: 4px 0 12px; }
.ins-badge { font-size: 11px; padding: 3px 9px; border-radius: 999px; border: 1px solid var(--border, #2a2c3a); color: var(--side-text, #9aa3b2); }
.ins-badge.good { border-color: #2f6b52; color: #7fe0b0; }
.ins-badge.warn { border-color: #7a5a20; color: #f5c775; }
.ins-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.ins-result-card { border: 1px solid var(--border, #2a2c3a); border-radius: 10px; background: #10121d; padding: 14px; min-width: 0; }
.ins-result-card h3 { margin: 0 0 10px; font-size: 14px; font-weight: 600; }
.ins-result-card h3 small { font-size: 11px; font-weight: 400; color: var(--side-text, #9aa3b2); margin-left: 6px; }
.ins-niche { font-size: 16px; color: #cfe0ff; margin-bottom: 8px; line-height: 1.5; }
.ins-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
.ins-chip { font-size: 11px; padding: 2px 8px; border-radius: 999px; background: rgba(79, 140, 255, 0.14); color: #9fc1ff; }
.ins-dl { display: grid; grid-template-columns: 84px 1fr; gap: 6px 10px; margin: 0; font-size: 12px; line-height: 1.6; }
.ins-dl dt { color: var(--side-text, #9aa3b2); }
.ins-dl dd { margin: 0; color: var(--text, #e6e8ef); }
.ins-details { margin-top: 10px; font-size: 12px; color: var(--side-text, #9aa3b2); }
.ins-details summary { cursor: pointer; }
.ins-details ul { margin: 6px 0 0; padding-left: 18px; line-height: 1.7; }
.ins-formula { display: flex; gap: 8px; align-items: flex-start; padding: 10px 0; border-bottom: 1px solid var(--border, #2a2c3a); font-size: 12px; cursor: pointer; }
.ins-formula:last-of-type { border-bottom: 0; }
.ins-formula input { margin-top: 3px; }
.ins-formula span { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ins-formula strong { font-size: 13px; color: #cfe0ff; }
.ins-formula em { font-style: normal; color: var(--side-text, #9aa3b2); line-height: 1.6; }
.ins-examples { color: #7fb0ff; line-height: 1.6; }
.ins-kv { margin-bottom: 10px; font-size: 12px; }
.ins-kv > span { display: block; color: var(--side-text, #9aa3b2); margin-bottom: 4px; }
.ins-kv p { margin: 0; line-height: 1.7; }
.ins-pre { margin: 0; padding: 10px; background: #0a0c14; border: 1px solid var(--border, #2a2c3a); border-radius: 6px; color: #cfe0ff; font-size: 11px; line-height: 1.6; white-space: pre-wrap; word-break: break-word; max-height: 220px; overflow: auto; }
.ins-mini .ins-table { min-width: 480px; }
.ins-archive { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border, #2a2c3a); }
.ins-check { font-size: 12px; display: flex; align-items: center; gap: 6px; cursor: pointer; }
.ins-empty { padding: 16px; text-align: center; font-size: 12px; color: var(--side-text, #9aa3b2); border: 1px dashed var(--border, #2a2c3a); border-radius: 8px; }
.ins-runs { list-style: none; margin: 0; padding: 0; }
.ins-runs li { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--border, #2a2c3a); }
.ins-run-btn { background: none; border: 0; padding: 0; text-align: left; cursor: pointer; color: var(--text, #e6e8ef); display: flex; flex-direction: column; gap: 3px; font-size: 13px; }
.ins-run-btn span { font-size: 11px; color: var(--side-text, #9aa3b2); }
.ins-run-btn:hover strong { color: #9fc1ff; }
.ins-legacy { border: 1px solid var(--border, #2a2c3a); border-radius: 10px; padding: 12px 16px; font-size: 12px; color: var(--side-text, #9aa3b2); }
.ins-legacy summary { cursor: pointer; color: var(--text, #e6e8ef); font-size: 13px; }
.ins-legacy p { line-height: 1.8; margin: 10px 0; }
@media (max-width: 900px) { .ins-grid { grid-template-columns: 1fr; } }
</style>
