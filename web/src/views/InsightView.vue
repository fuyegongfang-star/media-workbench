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

      <div class="ins-row ins-block">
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
        class="ins-block"
        :allowed-formats="MATERIAL_FILE_FORMATS"
        hint="支持 .docx（可多选）/ .csv / .json / .md / .txt / .xlsx；也可以拖进来"
        @loaded="onMaterialFile"
        @cleared="clearMaterialFile"
      />

      <div class="ins-row ins-block">
        <label class="ins-field">
          <span>导入格式</span>
          <select v-model="matFormat">
            <option v-for="f in formatOptions" :key="f.value" :value="f.value">{{ f.label }}</option>
          </select>
        </label>
        <button class="ins-btn primary" type="button" :disabled="!canPreview || previewing" @click="previewImport">
          {{ previewing ? '解析中…' : '解析并预览' }}
        </button>
      </div>
      <p class="ins-format-hint">{{ formatHint }}</p>

      <label class="ins-block-label" for="ins-raw">或直接粘贴文章内容</label>
      <textarea
        id="ins-raw"
        v-model="matRaw"
        class="ins-textarea"
        rows="5"
        placeholder="把文章标题和正文粘贴到这里；选了文件后这里会自动填入，请勿手动改动 Word / Excel 的编码内容。"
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
/* 配色一律取自 web/src/styles.css 的全局浅色设计系统。
   历史坑：本页曾按暗色主题硬编码背景（--surface 未定义 → 回落 #161824），
   却引用 var(--side-text) / var(--text) 这类浅色主题变量（#5b6675 / #1f2733），
   深底 + 深字导致说明文字几乎不可见。此处禁止再写深色 fallback。 */
.insight {
  max-width: 1240px;
  margin: 0 auto;
  padding: 28px 24px 72px;
  color: var(--text);
}

/* 页头 */
.ins-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 22px; }
.ins-head h1 { margin: 0 0 8px; font-size: 26px; font-weight: 700; color: var(--text); line-height: 1.3; }
.ins-head p { margin: 0; font-size: 14px; line-height: 1.7; color: var(--muted); }
.ins-tag {
  flex: none; font-size: 12px; font-weight: 600; padding: 5px 12px; border-radius: 999px;
  color: var(--ok); background: var(--ok-soft); border: 1px solid #b9e2ce;
}

/* 步骤条 */
.ins-steps { display: flex; gap: 10px; margin-bottom: 24px; }
.ins-step {
  flex: 1 1 0; min-width: 0;
  display: flex; align-items: center; justify-content: center; gap: 9px;
  padding: 12px 10px; border-radius: 9px;
  border: 1px solid var(--border); background: var(--panel);
  font-size: 13px; color: var(--muted); white-space: nowrap;
}
.ins-step-no {
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; flex: 0 0 22px; border-radius: 50%;
  background: var(--panel-soft); border: 1px solid var(--border-strong);
  color: var(--muted); font-size: 12px; font-weight: 600;
}
.ins-step.active { border-color: var(--brand); background: var(--brand-soft); color: var(--brand); font-weight: 600; }
.ins-step.active .ins-step-no { background: var(--brand); border-color: var(--brand); color: #fff; }
.ins-step.done { border-color: #b9e2ce; background: var(--ok-soft); color: var(--ok); }
.ins-step.done .ins-step-no { background: var(--ok); border-color: var(--ok); color: #fff; }

/* 卡片 */
.ins-card {
  background: var(--panel); border: 1px solid var(--border); border-radius: 12px;
  box-shadow: var(--shadow); padding: 24px 26px; margin-bottom: 20px;
}
.ins-card-head {
  display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
  padding-bottom: 14px; margin-bottom: 18px; border-bottom: 1px solid var(--border);
}
.ins-card-head h2 { margin: 0; font-size: 17px; font-weight: 700; color: var(--text); display: flex; align-items: center; gap: 10px; }
.ins-no {
  display: inline-flex; align-items: center; justify-content: center;
  width: 26px; height: 26px; flex: 0 0 26px; border-radius: 7px;
  background: var(--brand-soft); color: var(--brand); font-size: 13px; font-weight: 700;
}
.ins-sub { font-size: 13px; color: var(--muted); }
.ins-hint { margin: 0 0 16px; font-size: 13px; line-height: 1.85; color: var(--muted); }
.ins-hint strong { color: var(--text); font-weight: 600; }
.ins-block { margin-bottom: 18px; }
.ins-block-label { display: block; font-size: 13px; font-weight: 600; color: var(--text); margin: 4px 0 8px; }

/* 表单 */
.ins-row { display: flex; align-items: flex-end; gap: 12px; flex-wrap: wrap; }
.ins-field { display: flex; flex-direction: column; gap: 7px; font-size: 13px; font-weight: 500; color: var(--text); min-width: 260px; }
.ins-field em {
  font-style: normal; font-size: 11px; font-weight: 600; color: var(--danger);
  background: var(--danger-soft); border-radius: 4px; padding: 1px 6px; margin-left: 3px;
}
.ins-field select, .ins-cell-select {
  background: var(--input); color: var(--text);
  border: 1px solid var(--border-strong); border-radius: var(--radius-sm);
  padding: 9px 12px; font-size: 13px; font-weight: 400; min-width: 240px;
}
.ins-field select:focus, .ins-cell-select:focus, .ins-cell-input:focus, .ins-textarea:focus {
  border-color: var(--brand); box-shadow: 0 0 0 3px rgba(47, 111, 237, 0.12); outline: none;
}
.ins-btn {
  background: var(--panel); border: 1px solid var(--border-strong); color: var(--text);
  border-radius: var(--radius-sm); padding: 9px 16px; font-size: 13px; font-weight: 500;
  cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; line-height: 1.4;
}
.ins-btn:hover:not(:disabled) { border-color: var(--brand); color: var(--brand); background: var(--brand-soft); }
.ins-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.ins-btn.primary { background: var(--brand); border-color: var(--brand); color: #fff; }
.ins-btn.primary:hover:not(:disabled) { background: #255fd4; border-color: #255fd4; color: #fff; }
.ins-btn.big { padding: 11px 24px; font-size: 14px; }
.ins-inline { font-size: 13px; color: var(--muted); }
.ins-inline a, .ins-legacy a { color: var(--brand); text-decoration: none; }
.ins-inline a:hover, .ins-ok a:hover, .ins-legacy a:hover { text-decoration: underline; }
.ins-format-hint { margin: -8px 0 18px; font-size: 13px; line-height: 1.7; color: var(--muted); }
.ins-textarea {
  width: 100%; box-sizing: border-box; background: var(--input); color: var(--text);
  border: 1px solid var(--border-strong); border-radius: 8px;
  padding: 12px; font-size: 13px; line-height: 1.7; font-family: inherit; resize: vertical;
}
.ins-textarea::placeholder { color: #8b96a5; }

/* 反馈条 */
.ins-err, .ins-warn, .ins-ok, .ins-progress {
  margin: 14px 0 0; padding: 11px 14px; border-radius: 8px; font-size: 13px; line-height: 1.75;
}
.ins-err { background: var(--danger-soft); border: 1px solid #eec4bf; color: var(--danger); }
.ins-warn { background: var(--warn-soft); border: 1px solid #f0d3a6; color: var(--warn); }
.ins-warn-inline { color: var(--warn); font-size: 13px; }
.ins-ok { background: var(--ok-soft); border: 1px solid #b9e2ce; color: var(--ok); }
.ins-ok a { color: var(--ok); font-weight: 600; text-decoration: underline; }
.ins-progress { background: var(--brand-soft); border: 1px solid #cfe0ff; color: var(--brand); }

/* 清洗预览表格 */
.ins-preview { margin-top: 22px; border-top: 1px solid var(--border); padding-top: 18px; }
.ins-preview-head { display: flex; gap: 14px; align-items: baseline; flex-wrap: wrap; font-size: 14px; font-weight: 600; color: var(--text); }
.ins-preview-head span { color: var(--muted); font-size: 13px; font-weight: 400; }
.ins-table-wrap { overflow-x: auto; margin: 14px 0 16px; border: 1px solid var(--border); border-radius: 8px; }
.ins-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 760px; }
.ins-table th, .ins-table td { border-bottom: 1px solid var(--border); padding: 11px 12px; text-align: left; vertical-align: top; }
.ins-table th { background: var(--panel-soft); color: var(--muted); font-weight: 600; font-size: 12px; white-space: nowrap; }
.ins-table td { color: var(--text); }
.ins-table tbody tr:last-child td { border-bottom: 0; }
.ins-table tbody tr:hover { background: var(--bg-soft); }
.ins-table .ins-strong { font-weight: 600; max-width: 260px; }
.ins-table .ins-excerpt { color: var(--muted); max-width: 320px; }
.ins-cell-input {
  width: 140px; background: var(--input); color: var(--text);
  border: 1px solid var(--border-strong); border-radius: 5px; padding: 6px 8px; font-size: 13px;
}
.ins-cell-input::placeholder { color: #8b96a5; }
.ins-cell-select { min-width: 104px; padding: 6px 8px; font-size: 13px; }

/* 分析结果 */
.ins-badges { display: flex; gap: 8px; flex-wrap: wrap; margin: 0 0 18px; }
.ins-badge {
  font-size: 12px; padding: 4px 11px; border-radius: 999px;
  border: 1px solid var(--border); background: var(--panel-soft); color: var(--muted);
}
.ins-badge.good { border-color: #b9e2ce; color: var(--ok); background: var(--ok-soft); }
.ins-badge.warn { border-color: #f0d3a6; color: var(--warn); background: var(--warn-soft); }
.ins-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; }
.ins-result-card {
  border: 1px solid var(--border); border-radius: 10px;
  background: var(--panel-soft); padding: 18px 20px; min-width: 0;
}
.ins-result-card h3 { margin: 0 0 14px; font-size: 15px; font-weight: 700; color: var(--text); }
.ins-result-card h3 small { font-size: 12px; font-weight: 400; color: var(--muted); margin-left: 8px; }
.ins-niche { font-size: 17px; font-weight: 600; color: var(--brand); margin-bottom: 10px; line-height: 1.5; }
.ins-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 14px; }
.ins-chip {
  font-size: 12px; padding: 3px 10px; border-radius: 999px;
  background: var(--brand-soft); border: 1px solid #cfe0ff; color: var(--brand);
}
.ins-dl { display: grid; grid-template-columns: 92px 1fr; gap: 8px 14px; margin: 0; font-size: 13px; line-height: 1.7; }
.ins-dl dt { color: var(--muted); }
.ins-dl dd { margin: 0; color: var(--text); }
.ins-details { margin-top: 14px; font-size: 13px; color: var(--muted); }
.ins-details summary { cursor: pointer; color: var(--brand); }
.ins-details ul { margin: 8px 0 0; padding-left: 20px; line-height: 1.8; }
.ins-formula { display: flex; gap: 10px; align-items: flex-start; padding: 12px 0; border-bottom: 1px solid var(--border); font-size: 13px; cursor: pointer; }
.ins-formula:last-of-type { border-bottom: 0; }
.ins-formula input { margin-top: 3px; }
.ins-formula span { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.ins-formula strong { font-size: 14px; color: var(--text); }
.ins-formula em { font-style: normal; color: var(--muted); line-height: 1.7; }
.ins-examples { color: var(--brand); line-height: 1.7; }
.ins-kv { margin-bottom: 14px; font-size: 13px; }
.ins-kv > span { display: block; color: var(--muted); font-weight: 600; margin-bottom: 6px; }
.ins-kv p { margin: 0; line-height: 1.8; color: var(--text); }
.ins-pre {
  margin: 0; padding: 12px; background: var(--input); border: 1px solid var(--border-strong);
  border-radius: 6px; color: var(--text); font-size: 12px; line-height: 1.75;
  white-space: pre-wrap; word-break: break-word; max-height: 240px; overflow: auto;
}
.ins-mini .ins-table { min-width: 520px; }

/* 归档确认 */
.ins-archive {
  display: flex; align-items: center; gap: 16px; flex-wrap: wrap;
  margin-top: 20px; padding: 16px 18px;
  background: var(--panel-soft); border: 1px solid var(--border); border-radius: 10px;
}
.ins-check { font-size: 13px; color: var(--text); display: flex; align-items: center; gap: 8px; cursor: pointer; }

/* 最近分析 */
.ins-empty {
  padding: 26px; text-align: center; font-size: 13px; color: var(--muted);
  border: 1px dashed var(--border-strong); border-radius: 8px; background: var(--bg-soft);
}
.ins-runs { list-style: none; margin: 0; padding: 0; }
.ins-runs li { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 13px 2px; border-bottom: 1px solid var(--border); }
.ins-runs li:last-child { border-bottom: 0; }
.ins-run-btn { background: none; border: 0; padding: 0; text-align: left; cursor: pointer; color: var(--text); display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
.ins-run-btn span { font-size: 12px; color: var(--muted); }
.ins-run-btn:hover strong { color: var(--brand); }

/* 旧版入口 */
.ins-legacy { border: 1px solid var(--border); border-radius: 10px; padding: 16px 20px; font-size: 13px; color: var(--muted); background: var(--panel); }
.ins-legacy summary { cursor: pointer; color: var(--text); font-size: 14px; font-weight: 600; }
.ins-legacy p { line-height: 1.85; margin: 12px 0; }

@media (max-width: 900px) {
  .insight { padding: 20px 16px 56px; }
  .ins-card { padding: 18px; }
  .ins-steps { flex-wrap: wrap; }
  .ins-step { flex: 1 1 44%; }
  .ins-grid { grid-template-columns: 1fr; }
}
</style>
