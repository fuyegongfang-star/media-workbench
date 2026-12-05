<template>
  <div class="an">
    <!-- 创作流水线落地面：/analysis 是首页第 1、2 步的承接页，先告诉用户从哪开始、往哪走 -->
    <section class="an-guide">
      <div class="an-guide-head">
        <div>
          <span class="an-guide-tag">创作流水线 · 第 1 / 2 步</span>
          <h1 class="an-guide-title">对标账号 → 文章素材 → 赛道拆解</h1>
          <p class="an-guide-desc">
            按顺序做完下面 ① ② ③，就能一路走到「生成选题 → 正文创作」。
            内容既可以<strong>直接粘贴</strong>，也可以<strong>选择或拖入文件</strong>（CSV / JSON / Markdown / TXT / Excel / Word）。
            下载下来的对标文章是 Word 也没关系：直接选或拖入 .docx，还能一次选多篇。
            服务端先给去重预览，确认后再入库，不会直接写脏数据。
          </p>
        </div>
        <router-link class="btn primary" to="/content?tab=topics">下一步：生成选题 →</router-link>
      </div>
      <div class="an-guide-steps">
        <button type="button" class="an-guide-step" @click="jumpTo('import-accounts')"><b>①</b> 建 / 批量导入对标账号</button>
        <button type="button" class="an-guide-step" @click="jumpTo('import-materials')"><b>②</b> 导入对标文章素材</button>
        <button type="button" class="an-guide-step" @click="jumpTo('decompose')"><b>③</b> 单篇拆解赛道</button>
        <button type="button" class="an-guide-step" @click="jumpTo('summary')"><b>④</b> 账号级汇总（可选）</button>
        <router-link class="an-guide-step" to="/library">素材库：查看已导入内容 ↗</router-link>
      </div>
    </section>

    <!-- 对标账号列表 -->
    <section class="card">
      <div class="row" style="justify-content: space-between">
        <h2 class="card-title" style="margin: 0">对标账号（ReferenceAccount）</h2>
        <button class="btn" :disabled="loading" @click="loadList">刷新</button>
      </div>
      <p v-if="listError" class="message err">{{ listError }}</p>
      <table v-if="accounts.length" class="tbl">
        <thead>
          <tr><th>名称</th><th>平台</th><th>主页</th><th>域名</th><th>备注</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="a in accounts" :key="a.id">
            <td>{{ a.name }}</td>
            <td><span class="pill">{{ a.platform }}</span></td>
            <td class="mono sm">{{ a.homepageUrl || '—' }}</td>
            <td class="sm">{{ a.domain || '—' }}</td>
            <td class="sm">{{ a.note || '—' }}</td>
            <td><button class="btn ghost sm" @click="removeAccount(a)">删除</button></td>
          </tr>
        </tbody>
      </table>
      <p v-else-if="!listError" class="hint">
        还没有对标账号。
        <button type="button" class="link-btn" @click="jumpTo('new-account')">去新建</button>
        或
        <button type="button" class="link-btn" @click="jumpTo('import-accounts')">批量导入</button>。
      </p>
    </section>

    <!-- 新建对标账号 -->
    <section id="new-account" class="card">
      <h2 class="card-title">新建对标账号</h2>
      <div class="form-grid">
        <div class="field"><label>名称 *</label><input v-model="form.name" class="input wide" maxlength="200" placeholder="如：某头部公众号" /></div>
        <div class="field"><label>平台</label>
          <select v-model="form.platform" class="input"><option value="wechat">wechat</option></select>
        </div>
        <div class="field"><label>主页 URL</label><input v-model="form.homepageUrl" class="input wide mono" placeholder="https://..." /></div>
        <div class="field"><label>域名（留空自动派生）</label><input v-model="form.domain" class="input wide mono" placeholder="example.com" /></div>
        <div class="field" style="grid-column: 1 / -1"><label>备注</label><input v-model="form.note" class="input wide" maxlength="500" /></div>
      </div>
      <button class="btn primary" :disabled="creating" @click="createAccount">{{ creating ? '创建中…' : '创建' }}</button>
    </section>

    <!-- 批量导入 -->
    <section id="import-accounts" class="card">
      <h2 class="card-title">批量导入对标账号</h2>
      <p class="hint">
        两种方式任选：<strong>选择 / 拖入文件</strong>（.csv / .json / .txt），或把内容<strong>粘贴到下方文本框</strong>。
        选文件会自动识别格式。服务端解析 CSV / JSON 数组 / 每行「名称 - URL」后先给去重预览，
        确认勾选才入库。
      </p>
      <div class="row">
        <label class="lbl">内容格式</label>
        <select v-model="importFormat" class="input">
          <option value="csv">CSV</option>
          <option value="json">JSON</option>
          <option value="lines">每行文本</option>
        </select>
        <button class="btn primary" :disabled="previewing" @click="previewImport">
          {{ previewing ? '解析中…' : '解析并预览' }}
        </button>
        <span class="hint">粘贴或选好文件后点这里</span>
      </div>
      <ImportFilePicker
        :allowed-formats="REFERENCE_FILE_FORMATS"
        hint="支持 .csv / .json / .txt 文件，也可以拖到这里"
        @loaded="onReferenceFile"
        @cleared="clearReferenceFile"
      />
      <textarea v-model="importRaw" class="input mono area" rows="8"
        placeholder='CSV 示例：
name,platform,homepageUrl
某账号,wechat,https://mp.weixin.qq.com/xxx'></textarea>
      <p class="hint">载入文件后内容会自动填进这里，仍可手动改写；也可以完全不碰文件、直接粘贴。</p>

      <p v-if="previewError" class="message err">{{ previewError }}</p>
      <div v-if="preview" class="import-preview">
        <div class="row" style="justify-content: space-between">
          <span class="hint">解析 {{ preview.parsed }} 行 · 跳过 {{ preview.skipped.length }} 行 · 去重命中 {{ duplicateCount }} 项 · {{ preview.dbChecked ? '已比对库内数据' : '未比对库内数据（无 DB）' }}</span>
          <button class="btn primary" :disabled="committing" @click="commit">{{ committing ? '导入中…' : `导入选中（${selectedNewCount}）` }}</button>
        </div>
        <table class="tbl">
          <thead><tr><th>导入</th><th>名称</th><th>平台</th><th>主页</th><th>状态</th></tr></thead>
          <tbody>
            <tr v-for="c in preview.candidates" :key="c.index">
              <td><input type="checkbox" v-model="selected[c.index]" :disabled="c.status === 'duplicate'" /></td>
              <td>{{ c.name }}</td>
              <td><span class="pill">{{ c.platform || 'wechat' }}</span></td>
              <td class="mono sm">{{ c.homepageUrl || '—' }}</td>
              <td>
                <span v-if="c.status === 'new'" class="pill ok">可导入</span>
                <span v-else class="pill warn">重复{{ c.reason ? '· ' + c.reason : '' }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="preview.skipped.length" class="hint">跳过行：{{ preview.skipped.join('；') }}</p>
      </div>
      <div v-if="refImportDone" class="next-step">
        <span>对标账号已入库。下一步：把这些账号的文章素材导进来。</span>
        <button type="button" class="btn primary sm" @click="jumpTo('import-materials')">去导入文章素材 ↓</button>
        <router-link class="btn ghost sm" to="/library">去素材库查看</router-link>
      </div>
    </section>

    <!-- 素材批量导入 -->
    <section id="import-materials" class="card">
      <h2 class="card-title">素材批量导入（对标账号素材收集）</h2>
      <p class="hint">
        支持 CSV / JSON / Markdown（按标题拆分）/ 每行「标题 - 正文」/ 单条表单 JSON / Excel(.xlsx) / <strong>Word(.docx)</strong>。
        <strong>每种格式都能选文件或拖入</strong>，文本内容也可以直接粘贴到下方。
        Word 一篇文档解析为一篇素材（标题取文内标题或文件名，正文保留全文），<strong>支持一次选 / 拖入多个 .docx</strong>；旧版 .doc 请先另存为 .docx。
        预览按指纹（标题 + 正文）去重；重复项可选「跳过 / 标记重复并指向原记录 / 保留副本」。
      </p>
      <div class="row">
        <label class="lbl">对标账号</label>
        <select v-model="matRefId" class="input">
          <option value="">— 请选择对标账号 —</option>
          <option v-for="a in accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
        </select>
        <button v-if="!accounts.length" type="button" class="btn ghost sm" @click="jumpTo('new-account')">去新建账号</button>
        <label class="lbl">格式</label>
        <select v-model="matFormat" class="input">
          <option value="csv">CSV</option>
          <option value="json">JSON</option>
          <option value="markdown">Markdown</option>
          <option value="lines">每行文本</option>
          <option value="form">单条表单(JSON)</option>
          <option value="excel">Excel</option>
          <option value="word">Word (.docx)</option>
        </select>
        <button class="btn primary" :disabled="matPreviewing" @click="previewMaterials">
          {{ matPreviewing ? '解析中…' : '解析并预览' }}
        </button>
      </div>

      <ImportFilePicker
        :allowed-formats="MATERIAL_FILE_FORMATS"
        hint="支持 .csv / .json / .md / .markdown / .txt / .xlsx / .xls / .docx（Word 可多选），也可以拖到这里"
        @loaded="onMaterialFile"
        @cleared="clearMaterialFile"
      />
      <p v-if="matFormat === 'excel'" class="mat-excel-tip">
        Excel 只读取<strong>首个工作表</strong>，首行需为表头
        <code>title,body,sourceUrl,author,collectedAt,licenseNote</code>（title 必填）。选好 .xlsx 后直接点「解析并预览」。
      </p>
      <p v-if="matFormat === 'word'" class="mat-excel-tip">
        Word 只读取<strong>正文文字</strong>（图片、表格格式不保留）：每个 .docx 生成 1 条素材，文内标题样式会转成 Markdown 的 <code>#</code> 保留在正文里。
        可一次选多个文件，合计不超过 8 MB；选好后直接点「解析并预览」。
      </p>
      <div v-if="matBinaryFormat" class="mat-excel-tip">
        <template v-if="matFileNames.length">
          <strong>✓ 已载入 {{ matFileNames.length }} 个文件</strong>
          <ul style="margin: 8px 0; padding-left: 20px; line-height: 1.8">
            <li v-for="(n, i) in matFileNames" :key="i">{{ n }}</li>
          </ul>
          <span class="hint">直接点「解析并预览」即可，不需要手动编辑文件内容。</span>
        </template>
        <span v-else class="hint">还没选文件。请点上方的「选择文件」或把文件拖进虚线框；若只想粘贴文字，请把格式切到 CSV / JSON / Markdown。</span>
      </div>
      <textarea
        v-else
        v-model="matRaw"
        class="input mono area"
        rows="8"
        :placeholder="matPlaceholder"
      ></textarea>
      <p v-if="!matBinaryFormat" class="hint">选文本文件后内容自动填到这里，仍可手动改写；也可以完全不碰文件、直接粘贴文本。</p>

      <p v-if="matPreviewError" class="message err">{{ matPreviewError }}</p>
      <div v-if="matPreview" class="import-preview">
        <div class="row" style="justify-content: space-between">
          <span class="hint">解析 {{ matPreview.parsed }} 行 · 跳过 {{ matPreview.skipped.length }} 行 · 重复命中 {{ matDupCount }} 项 · {{ matPreview.dbChecked ? '已比对库内数据' : '未比对库内数据（无 DB 降级）' }}</span>
          <button class="btn ghost sm" @click="resetMatActions">重置为默认动作</button>
          <button class="btn primary" :disabled="matCommitting" @click="commitMaterials">{{ matCommitting ? '导入中…' : '提交导入' }}</button>
        </div>
        <table class="tbl">
          <thead>
            <tr><th>动作</th><th>标题</th><th>正文</th><th>来源链接</th><th>状态</th></tr>
          </thead>
          <tbody>
            <tr v-for="c in matPreview.candidates" :key="c.index">
              <td>
                <select v-model="c.action" class="input sm">
                  <option value="create">导入</option>
                  <option value="skip">跳过</option>
                  <option value="merge">标记重复(指向原)</option>
                  <option value="copy">保留副本</option>
                </select>
              </td>
              <td>{{ c.title }}</td>
              <td class="mono sm">{{ c.body ? c.body.slice(0, 40) + (c.body.length > 40 ? '…' : '') : '—' }}</td>
              <td class="mono sm">{{ c.sourceUrl || '—' }}</td>
              <td>
                <span v-if="c.status === 'new'" class="pill ok">可导入</span>
                <span v-else class="pill warn">重复{{ c.reason ? '· ' + c.reason : '' }}</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="matPreview.skipped.length" class="hint">跳过行：{{ matPreview.skipped.join('；') }}</p>
      </div>
      <div v-if="matImportDone" class="next-step">
        <span>素材已入库。下一步：选一条素材做单篇拆解，拆出赛道结构。</span>
        <button type="button" class="btn primary sm" @click="jumpTo('decompose')">去拆解赛道 ↓</button>
        <router-link class="btn ghost sm" to="/library">去素材库查看</router-link>
      </div>
    </section>

    <!-- 单篇拆解 -->
    <section id="decompose" class="card">
      <div class="row" style="justify-content: space-between">
        <h2 class="card-title" style="margin: 0">单篇拆解（ANALYSIS_SINGLE）</h2>
        <button class="btn" :disabled="runsLoading" @click="loadRuns">刷新任务</button>
      </div>
      <p class="hint">从下拉里选一条已导入的对标素材，交给 LLM 做结构化拆解（主题 / 痛点 / 钩子 / 结构 / 可延伸选题 / 调性 / 摘要）。拆解结果可直接「据此生成选题」，不用再手抄 ID。需先在系统设置配置启用的 LLM 供应商。</p>
      <div class="row">
        <label class="lbl">选择素材</label>
        <select v-model="decompId" class="input wide">
          <option value="">— 从素材库选择 —</option>
          <option v-for="m in decomposeMaterials" :key="m.id" :value="m.id">
            {{ m.title }}（{{ m.referenceAccountName || '未标注账号' }}）
          </option>
        </select>
        <button type="button" class="btn ghost sm" :disabled="materialsLoading" @click="loadDecomposeMaterials">
          {{ materialsLoading ? '加载中…' : '刷新素材' }}
        </button>
        <button class="btn primary" :disabled="decomping || !decompId" @click="doDecompose">
          {{ decomping ? '提交中…' : '触发拆解' }}
        </button>
      </div>
      <p v-if="materialsError" class="message err">{{ materialsError }}</p>
      <p v-if="!decomposeMaterials.length && !materialsLoading" class="hint">
        素材列表为空？先
        <button type="button" class="link-btn" @click="jumpTo('import-materials')">导入对标文章素材</button>
        ，或
        <router-link to="/library">去素材库看看</router-link>。
      </p>
      <details class="advanced">
        <summary>高级：手动填写素材 ID</summary>
        <input v-model="decompId" class="input wide mono" placeholder="source_material 的完整 ID" />
        <p class="hint">素材库列表里的「复制 ID」可取得完整 ID。</p>
      </details>
      <p v-if="decompResult" class="hint">
        已创建任务 <span class="mono">{{ decompResult.taskId }}</span>
        <template v-if="decompResult.dispatched">，已进入队列待 Worker 消费</template>
        <template v-else>；任务队列未就绪，任务保留在排队状态，恢复后自动处理</template>
      </p>

      <p v-if="runsError" class="message err">{{ runsError }}</p>
      <table v-if="runs.length" class="tbl">
        <thead>
          <tr><th>任务 ID</th><th>模型</th><th>状态</th><th>创建时间</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="r in runs" :key="r.id">
            <td class="mono sm">{{ r.id.slice(0, 8) }}</td>
            <td class="sm">{{ r.model || '—' }}</td>
            <td><span class="pill" :class="r.status === 'success' ? 'ok' : ''">{{ r.status }}</span></td>
            <td class="sm">{{ new Date(r.createdAt).toLocaleString() }}</td>
            <td><button class="btn ghost sm" @click="openRun(r)">查看结果</button></td>
          </tr>
        </tbody>
      </table>
      <p v-else-if="!runsError" class="hint">暂无拆解任务。</p>

      <div v-if="activeRun" class="import-preview">
        <div class="row" style="justify-content: space-between">
          <span class="hint">任务 {{ activeRun.id.slice(0, 8) }} · 共 {{ activeRun.analyses?.length ?? 0 }} 条结果</span>
          <button class="btn ghost sm" @click="activeRun = null">关闭</button>
        </div>
        <div v-for="a in activeRun.analyses" :key="a.id" class="analysis-block">
          <div class="row" style="justify-content: space-between">
            <span class="hint mono" :title="a.id">拆解结果 {{ a.id.slice(0, 8) }} · {{ a.kind }}</span>
            <span class="row" style="gap: 6px">
              <button type="button" class="btn ghost sm" @click="copyId(a.id)">复制完整 ID</button>
              <button class="btn sm" :disabled="generatingFrom === a.id" @click="genTopicsFrom(a)">
                {{ generatingFrom === a.id ? '提交中…' : '据此生成选题 →' }}
              </button>
            </span>
          </div>
          <pre class="code">{{ pretty(a.structured) }}</pre>
        </div>
        <p v-if="topicGenMsg" class="message ok">
          {{ topicGenMsg }}
          <router-link to="/content?tab=topics">去内容项目查看选题 →</router-link>
        </p>
      </div>
    </section>

    <!-- 账号级汇总 -->
    <section id="summary" class="card">
      <div class="row" style="justify-content: space-between">
        <h2 class="card-title" style="margin: 0">账号级汇总（ANALYSIS_ACCOUNT_SUMMARY，可选）</h2>
        <button class="btn" :disabled="accountRunsLoading" @click="loadAccountRuns">刷新任务</button>
      </div>
      <p class="hint">把若干「单篇拆解」结果聚合成一份账号内容策略草稿，产出会落到下方「策略版本」。这一步是可选的：只想要选题和正文，直接用上方拆解结果的「据此生成选题」即可。</p>
      <div class="row">
        <label class="lbl">归属自有账号</label>
        <select v-model="ownedAccountId" class="input wide">
          <option value="">— 请选择自有账号 —</option>
          <option v-for="a in ownedAccounts" :key="a.id" :value="a.id">{{ a.name }}（{{ a.platform }}）</option>
        </select>
        <button type="button" class="btn ghost sm" :disabled="ownedLoading" @click="loadOwned">{{ ownedLoading ? '加载中…' : '刷新' }}</button>
        <router-link v-if="!ownedAccounts.length" class="btn ghost sm" to="/account">去新建自有账号</router-link>
      </div>
      <p v-if="ownedError" class="message err">{{ ownedError }}</p>
      <div class="field" style="margin-top: 12px">
        <label>选择拆解结果（可多选，来自上方单篇拆解任务）</label>
        <div v-if="availableAnalyses.length" class="analysis-picks">
          <label v-for="a in availableAnalyses" :key="a.id" class="pick">
            <input v-model="pickedAnalysisIds" type="checkbox" :value="a.id" />
            <span class="mono">{{ a.id.slice(0, 8) }}</span>
            <span>{{ a.kind }}</span>
            <span class="sm">{{ new Date(a.createdAt).toLocaleString() }}</span>
          </label>
        </div>
        <p v-else class="hint">还没有拆解结果。先到上方「单篇拆解」选素材跑一次，再回来勾选。</p>
        <button type="button" class="btn ghost sm" :disabled="runsLoading" @click="loadRuns">刷新拆解结果</button>
      </div>
      <details class="advanced">
        <summary>高级：额外手动补充拆解结果 ID（每行一个）</summary>
        <textarea v-model="sumAnalysisIds" class="input mono area" rows="3" placeholder="每行一个完整 ID"></textarea>
      </details>
      <button class="btn primary" :disabled="summing || !ownedAccountId || !pickedAnalysisIds.length" @click="doSummarize">
        {{ summing ? '提交中…' : `触发账号级汇总（已选 ${pickedAnalysisIds.length} 条）` }}
      </button>
      <p v-if="sumResult" class="hint">
        已创建任务 <span class="mono">{{ sumResult.taskId }}</span>
        <template v-if="sumResult.dispatched">，已进入队列待 Worker 消费</template>
        <template v-else>；任务队列未就绪，任务保留在排队状态，恢复后自动处理</template>
        。产出会落到下方「策略版本」。
      </p>

      <p v-if="accountRunsError" class="message err">{{ accountRunsError }}</p>
      <table v-if="accountRuns.length" class="tbl">
        <thead>
          <tr><th>任务 ID</th><th>模型</th><th>状态</th><th>创建时间</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="r in accountRuns" :key="r.id">
            <td class="mono sm">{{ r.id.slice(0, 8) }}</td>
            <td class="sm">{{ r.model || '—' }}</td>
            <td><span class="pill" :class="r.status === 'success' ? 'ok' : ''">{{ r.status }}</span></td>
            <td class="sm">{{ new Date(r.createdAt).toLocaleString() }}</td>
            <td><button type="button" class="btn ghost sm" @click="jumpTo('strategies')">查看产出 →</button></td>
          </tr>
        </tbody>
      </table>
      <p v-else-if="!accountRunsError" class="hint">暂无账号级汇总任务。</p>
    </section>

    <!-- 策略版本 -->
    <section id="strategies" class="card">
      <h2 class="card-title">策略版本（查看 / 编辑 / 绑定为账号默认）</h2>
      <p class="hint">账号级汇总产出的草稿、以及手动创建的版本都在此管理。与上方「账号级汇总」共用同一个自有账号，选一次即可。「绑定为账号默认」会让后续内容项目继承这份策略。</p>
      <div class="row">
        <label class="lbl">自有账号</label>
        <select v-model="ownedAccountId" class="input wide">
          <option value="">— 请选择自有账号 —</option>
          <option v-for="a in ownedAccounts" :key="a.id" :value="a.id">{{ a.name }}（{{ a.platform }}）</option>
        </select>
        <button class="btn" :disabled="stratLoading || !ownedAccountId" @click="loadStrategies">{{ stratLoading ? '加载中…' : '加载版本' }}</button>
        <router-link v-if="!ownedAccounts.length" class="btn ghost sm" to="/account">去新建自有账号</router-link>
      </div>
      <p v-if="stratError" class="message err">{{ stratError }}</p>
      <table v-if="stratList.length" class="tbl">
        <thead>
          <tr><th>版本</th><th>状态</th><th>账号默认</th><th>来源拆解数</th><th>更新时间</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="s in stratList" :key="s.id">
            <td class="mono sm">v{{ s.version }}</td>
            <td><span class="pill" :class="s.status === 'active' ? 'ok' : ''">{{ s.status }}</span></td>
            <td><span v-if="s.isDefault" class="pill ok">已绑定·默认</span><span v-else class="pill">—</span></td>
            <td class="sm">{{ (s.sourceAnalysisIds || []).length }}</td>
            <td class="sm">{{ new Date(s.updatedAt).toLocaleString() }}</td>
            <td class="row" style="gap: 6px">
              <button class="btn ghost sm" @click="openStrategy(s)">编辑</button>
              <button class="btn ghost sm" :disabled="s.isDefault || bindingStrat" @click="bindAsDefault(s)">绑定为账号默认</button>
              <button v-if="s.isDefault" class="btn ghost sm" :disabled="bindingStrat" @click="unbind(s)">解除绑定</button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else-if="!stratError" class="hint">
        该账号暂无策略版本。可先用
        <button type="button" class="link-btn" @click="jumpTo('summary')">上方「账号级汇总」</button>
        生成一份草稿（也可以跳过，不影响选题与正文创作）。
      </p>

      <div v-if="activeStrategy" class="import-preview">
        <div class="row" style="justify-content: space-between">
          <span class="hint">编辑 策略 v{{ activeStrategy.version }}（{{ activeStrategy.id.slice(0, 8) }}）· 状态 {{ activeStrategy.status }}</span>
          <button class="btn ghost sm" @click="activeStrategy = null">关闭</button>
        </div>
        <div class="field"><label>定位 position（JSON 对象）</label><textarea v-model="stratEdits.position" class="input mono area" rows="3"></textarea></div>
        <div class="field"><label>受众 audience（JSON 对象）</label><textarea v-model="stratEdits.audience" class="input mono area" rows="3"></textarea></div>
        <div class="field"><label>栏目支柱 pillars（JSON 数组）</label><textarea v-model="stratEdits.pillars" class="input mono area" rows="2"></textarea></div>
        <div class="field"><label>标题偏好 titlePref（JSON 对象）</label><textarea v-model="stratEdits.titlePref" class="input mono area" rows="2"></textarea></div>
        <div class="field"><label>结构范式 structure（文本或 JSON）</label><textarea v-model="stratEdits.structure" class="input mono area" rows="2"></textarea></div>
        <div class="field"><label>调性 tone（JSON 对象）</label><textarea v-model="stratEdits.tone" class="input mono area" rows="2"></textarea></div>
        <div class="field"><label>边界 boundaries（JSON 数组）</label><textarea v-model="stratEdits.boundaries" class="input mono area" rows="2"></textarea></div>
        <div class="row">
          <button class="btn primary" :disabled="savingStrat" @click="saveStrategy">{{ savingStrat ? '保存中…' : '保存修改' }}</button>
          <span class="hint">保存为 PATCH，仅传已改动字段；JSON 写错会直接提示，不会静默存成空值。</span>
        </div>
      </div>
    </section>

    <p v-if="message" class="message" :class="messageType">{{ message }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import ImportFilePicker from '../components/ImportFilePicker.vue';
import { DOCX_BATCH_TYPE, type ImportFileFormat } from '../utils/import-file';
import {
  fetchReferenceAccounts,
  createReferenceAccount,
  deleteReferenceAccount,
  previewReferenceImport,
  commitReferenceImport,
  previewMaterialImport,
  commitMaterialImport,
  decomposeMaterial,
  listAnalysisRuns,
  generateTopics,
  summarizeAccount,
  listAccountRuns,
  searchMaterials,
  listOwnedAccounts,
  listStrategies,
  getStrategy,
  updateStrategy,
  bindStrategy,
  type ReferenceAccount,
  type ImportPreviewResult,
  type ReferenceImportFormat,
  type MaterialImportFormat,
  type MaterialImportPreviewResult,
  type AnalysisRunItem,
  type AnalysisItem,
  type StrategyItem,
  type MaterialListItem,
  type OwnedAccountItem,
} from '../api/http';

/** 两处导入各自允许的文件格式，与后端 DTO 的 format 枚举保持一致。 */
const REFERENCE_FILE_FORMATS: readonly ImportFileFormat[] = ['csv', 'json', 'lines'];
const FORMAT_LABELS: Record<string, string> = {
  csv: 'CSV', json: 'JSON', markdown: 'Markdown', lines: '每行文本',
  form: '单条表单', excel: 'Excel', word: 'Word',
};
const MATERIAL_FILE_FORMATS: readonly ImportFileFormat[] = [
  'csv', 'json', 'markdown', 'lines', 'form', 'excel', 'word',
];

const accounts = ref<ReferenceAccount[]>([]);
const listError = ref('');
const loading = ref(false);

const form = reactive({ name: '', platform: 'wechat', homepageUrl: '', domain: '', note: '' });
const creating = ref(false);

const importFormat = ref<ReferenceImportFormat>('csv');
const importRaw = ref('');
const previewing = ref(false);
const preview = ref<ImportPreviewResult | null>(null);
const previewError = ref('');
const selected = reactive<Record<number, boolean>>({});
const committing = ref(false);

// ---- 素材批量导入（T2.2）----
const matRefId = ref('');
const matFormat = ref<MaterialImportFormat>('csv');
const matRaw = ref('');
const matPreviewing = ref(false);
const matPreview = ref<MaterialImportPreviewResult | null>(null);
const matPreviewError = ref('');
const matCommitting = ref(false);

const matPlaceholder = computed(() => {
  switch (matFormat.value) {
    case 'csv':
      return 'title,body,sourceUrl\n某爆款标题,开头钩子+观点,https://...\n';
    case 'json':
      return '[{ "title": "标题", "body": "正文", "sourceUrl": "https://..." }]';
    case 'markdown':
      return '# 文档标题（可忽略）\n## 素材一标题\n素材一正文\n## 素材二标题\n素材二正文';
    case 'lines':
      return '标题一 - 正文一\n标题二：正文二';
    case 'form':
      return '{ "title": "单条标题", "body": "单条正文" }';
    case 'excel':
      return '请选择 .xlsx/.xls 文件（首个工作表，首行为表头：title,body,sourceUrl,...）';
    case 'word':
      return '请选择或拖入 .docx 文件（可一次选多个）；旧版 .doc 请先另存为 .docx';
    default:
      return '';
  }
});

const message = ref('');
const messageType = ref<'ok' | 'err'>('ok');

function flash(msg: string, type: 'ok' | 'err' = 'ok') {
  message.value = msg;
  messageType.value = type;
}

// ---- 页内导航与通用小工具 ----
function jumpTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** 结果列表此前只显示 8 位截断 ID，用户没法填必填项；这里给完整 ID 的复制入口。 */
async function copyId(id: string) {
  try {
    await navigator.clipboard.writeText(id);
    flash('已复制完整 ID');
  } catch {
    flash(`完整 ID：${id}（浏览器不允许自动复制，请手动选中）`);
  }
}

// ---- 文件载入：两处批量导入共用 ----
interface LoadedImportFile {
  raw: string;
  format: ImportFileFormat;
  name: string;
  size: number;
}

const refImportDone = ref(false);
const matImportDone = ref(false);
const refLoadedName = ref('');
const matLoadedName = ref('');
/** 记录实际载入的二进制格式，替代靠文件名后缀猜测（批量 Word 的 name 没有扩展名）。 */
const matLoadedFormat = ref<ImportFileFormat | ''>('');

function onReferenceFile(file: LoadedImportFile) {
  importRaw.value = file.raw;
  importFormat.value = file.format as ReferenceImportFormat;
  refLoadedName.value = file.name;
  refImportDone.value = false;
  preview.value = null;
  previewError.value = '';
  flash(`已载入 ${file.name}，格式自动切为 ${file.format.toUpperCase()}；点「解析并预览」继续`);
}

function clearReferenceFile() {
  if (!refLoadedName.value) return;
  importRaw.value = '';
  refLoadedName.value = '';
  preview.value = null;
  flash('已清除文件，可以粘贴文本或重新选择');
}

function onMaterialFile(file: LoadedImportFile) {
  matRaw.value = file.raw;
  matFormat.value = file.format as MaterialImportFormat;
  matLoadedName.value = file.name;
  matLoadedFormat.value = file.format;
  matImportDone.value = false;
  matPreview.value = null;
  matPreviewError.value = '';
  flash(`已载入 ${file.name}，格式自动切为 ${file.format.toUpperCase()}；点「解析并预览」继续`);
}

function clearMaterialFile() {
  if (!matLoadedName.value) return;
  matRaw.value = '';
  matLoadedName.value = '';
  matLoadedFormat.value = '';
  matPreview.value = null;
  flash('已清除文件，可以粘贴文本或重新选择');
}


async function loadList() {
  loading.value = true;
  listError.value = '';
  try {
    accounts.value = await fetchReferenceAccounts();
  } catch (e) {
    listError.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}

async function createAccount() {
  if (!form.name.trim()) {
    flash('请填写名称', 'err');
    return;
  }
  creating.value = true;
  try {
    await createReferenceAccount({
      name: form.name.trim(),
      platform: form.platform,
      homepageUrl: form.homepageUrl.trim() || undefined,
      domain: form.domain.trim() || undefined,
      note: form.note.trim() || undefined,
    });
    form.name = '';
    form.homepageUrl = '';
    form.domain = '';
    form.note = '';
    flash('对标账号已创建');
    await loadList();
  } catch (e) {
    flash((e as Error).message, 'err');
  } finally {
    creating.value = false;
  }
}

async function removeAccount(a: ReferenceAccount) {
  if (!confirm(`确认删除对标账号「${a.name}」？（软删）`)) return;
  try {
    await deleteReferenceAccount(a.id);
    flash('已删除');
    await loadList();
  } catch (e) {
    flash((e as Error).message, 'err');
  }
}

async function previewImport() {
  if (!importRaw.value.trim()) {
    previewError.value = '请先选择 / 拖入文件，或把内容粘贴到下方文本框，再点「解析并预览」。';
    return;
  }
  previewing.value = true;
  previewError.value = '';
  preview.value = null;
  try {
    const r = await previewReferenceImport({ format: importFormat.value, raw: importRaw.value });
    preview.value = r;
    // 默认勾选所有可导入（new）项
    for (const c of r.candidates) selected[c.index] = c.status === 'new';
    if (!r.candidates.length) {
      previewError.value = '没有解析出可导入的账号，请检查内容格式（或换一种格式再试）。';
    }
  } catch (e) {
    previewError.value = (e as Error).message;
  } finally {
    previewing.value = false;
  }
}

const duplicateCount = computed(
  () => (preview.value?.candidates ?? []).filter((c) => c.status === 'duplicate').length,
);
const selectedNewCount = computed(() => {
  if (!preview.value) return 0;
  return preview.value.candidates.filter((c) => c.status === 'new' && selected[c.index]).length;
});

async function commit() {
  if (!preview.value) return;
  const rows = preview.value.candidates
    .filter((c) => selected[c.index])
    .map((c) => ({
      name: c.name,
      platform: c.platform,
      homepageUrl: c.homepageUrl,
      domain: c.domain,
      note: c.note,
      action: 'create' as const,
    }));
  if (rows.length === 0) {
    flash('没有勾选任何可导入项', 'err');
    return;
  }
  committing.value = true;
  try {
    const r = await commitReferenceImport(rows);
    flash(`导入完成：新建 ${r.created}，跳过 ${r.skipped}。下一步：导入这些账号的文章素材。`);
    preview.value = null;
    importRaw.value = '';
    refLoadedName.value = '';
    refImportDone.value = true;
    Object.keys(selected).forEach((k) => delete selected[Number(k)]);
    await loadList();
  } catch (e) {
    flash((e as Error).message, 'err');
  } finally {
    committing.value = false;
  }
}

/** Word / Excel 是二进制，不把 base64 / 批量协议显示在文本框里，只显示文件名摘要。 */
const matBinaryFormat = computed(
  () => matFormat.value === 'word' || matFormat.value === 'excel',
);
const matFileNames = computed<string[]>(() => {
  try {
    const o = JSON.parse(matRaw.value) as { type?: string; files?: { name?: string }[] };
    if (o?.type === DOCX_BATCH_TYPE && Array.isArray(o.files)) {
      return o.files.map((f) => f.name || '未命名 .docx');
    }
  } catch {
    /* Excel 是纯 base64，用展示名兜底 */
  }
  return matLoadedName.value ? [matLoadedName.value] : [];
});

const matDupCount = computed(
  () => (matPreview.value?.candidates ?? []).filter((c) => c.status === 'duplicate').length,
);

async function previewMaterials() {
  if (!matRefId.value) {
    matPreviewError.value = '请先选择对标账号；列表为空时点上方「去新建账号」先建一个。';
    return;
  }
  if (!matRaw.value.trim()) {
    matPreviewError.value = '请先选择 / 拖入文件，或把内容粘贴到下方文本框，再点「解析并预览」。';
    return;
  }
  // 二进制文件（Excel / Word）必须与下拉格式一致，不把 base64 当成 CSV 送出去
  const loadedBinary = matLoadedFormat.value === 'excel' || matLoadedFormat.value === 'word';
  const loadedLabel = matLoadedFormat.value === 'word' ? 'Word' : 'Excel';
  if (loadedBinary && matFormat.value !== matLoadedFormat.value) {
    matPreviewError.value = `已载入 ${loadedLabel} 文件，但当前格式是「${FORMAT_LABELS[matFormat.value]}」。请把格式切回 ${loadedLabel}，或点「清除」后改粘贴其它格式的文本。`;
    return;
  }
  if ((matFormat.value === 'word' || matFormat.value === 'excel') && !loadedBinary) {
    const ext = matFormat.value === 'word' ? '.docx（可多选）' : '.xlsx';
    matPreviewError.value = `${FORMAT_LABELS[matFormat.value]} 格式需要先选择 / 拖入 ${ext} 文件；若要粘贴文本，请把格式切到 CSV / JSON / Markdown / 每行文本。`;
    return;
  }
  matPreviewing.value = true;
  matPreviewError.value = '';
  matPreview.value = null;
  try {
    const r = await previewMaterialImport({
      referenceAccountId: matRefId.value,
      format: matFormat.value,
      raw: matRaw.value,
    }, matFormat.value === 'word' ? 30000 : 8000);
    matPreview.value = r;
    if (!r.candidates.length) {
      matPreviewError.value = matFormat.value === 'word'
        ? '没有从 Word 文档里提取到可导入的文字（可能只有图片，或是旧版 .doc / 加密文档）。请另存为 .docx 后重试。'
        : '没有解析出可导入的素材，请检查格式与表头（Excel 首行需含 title）。';
    }
  } catch (e) {
    matPreviewError.value = (e as Error).message;
  } finally {
    matPreviewing.value = false;
  }
}

/** 将预览候选动作重置为默认值（new→导入 / duplicate→跳过）。 */
function resetMatActions() {
  if (!matPreview.value) return;
  for (const c of matPreview.value.candidates) {
    c.action = c.status === 'new' ? 'create' : 'skip';
  }
}

async function commitMaterials() {
  if (!matPreview.value || !matRefId.value) return;
  const rows = matPreview.value.candidates.map((c) => ({
    action: c.action,
    title: c.title,
    body: c.body,
    sourceUrl: c.sourceUrl,
    author: c.author,
    collectedAt: c.collectedAt,
    licenseNote: c.licenseNote,
    existingId: c.existingId,
  }));
  matCommitting.value = true;
  try {
    const r = await commitMaterialImport(matRefId.value, rows);
    flash(`导入完成：新建 ${r.created}，跳过 ${r.skipped}。下一步：选一条素材做单篇拆解。`);
    matPreview.value = null;
    matRaw.value = '';
    matLoadedName.value = '';
    matLoadedFormat.value = '';
    matImportDone.value = true;
    void loadDecomposeMaterials();
  } catch (e) {
    flash((e as Error).message, 'err');
  } finally {
    matCommitting.value = false;
  }
}

// ---- 单篇拆解（T2.3）----
const decompId = ref('');
const decomping = ref(false);
const decompResult = ref<{ taskId: string; dispatched: boolean } | null>(null);
const runs = ref<AnalysisRunItem[]>([]);
const runsLoading = ref(false);
const runsError = ref('');
const activeRun = ref<AnalysisRunItem | null>(null);
const generatingFrom = ref('');
const topicGenMsg = ref('');

/** 拆解目标改成从素材库下拉选，不再要求用户手抄界面上根本看不到的完整素材 ID。 */
const decomposeMaterials = ref<MaterialListItem[]>([]);
const materialsLoading = ref(false);
const materialsError = ref('');

async function loadDecomposeMaterials() {
  materialsLoading.value = true;
  materialsError.value = '';
  try {
    const r = await searchMaterials({ sort: 'newest', pageSize: 100 });
    decomposeMaterials.value = r.items;
  } catch (e) {
    materialsError.value = `素材列表加载失败：${(e as Error).message}`;
  } finally {
    materialsLoading.value = false;
  }
}

/** 汇总与策略版本共用一个自有账号：选一次，两处都生效。 */
const ownedAccountId = ref('');
const ownedAccounts = ref<OwnedAccountItem[]>([]);
const ownedLoading = ref(false);
const ownedError = ref('');
const pickedAnalysisIds = ref<string[]>([]);

async function loadOwned() {
  ownedLoading.value = true;
  ownedError.value = '';
  try {
    const list = await listOwnedAccounts();
    ownedAccounts.value = list;
    // 与「账号与策略」页一致：自动选中第一个，避免用户面对空下拉不知从哪开始
    if (!ownedAccountId.value && list.length) ownedAccountId.value = list[0].id;
    // 顺手把策略版本也加载出来，省掉一次「点按钮才有数据」的空白页
    if (ownedAccountId.value) void loadStrategies();
  } catch (e) {
    ownedError.value = `自有账号加载失败：${(e as Error).message}`;
  } finally {
    ownedLoading.value = false;
  }
}

/** 把已跑完的拆解任务结果摊平，供账号级汇总勾选，不用再抄 8 位截断 ID。 */
const availableAnalyses = computed(() =>
  runs.value.flatMap((run) =>
    (run.analyses ?? []).map((a) => ({
      id: a.id,
      kind: a.kind,
      createdAt: a.createdAt,
      runId: run.id,
    })),
  ),
);

/** 从一条拆解结果直接生成选题：后端支持 analysisId 注入，无需手抄 ID。 */
async function genTopicsFrom(a: AnalysisItem) {
  generatingFrom.value = a.id;
  topicGenMsg.value = '';
  try {
    const r = await generateTopics({ analysisId: a.id, count: 5 });
    topicGenMsg.value = `已提交选题生成任务 ${r.taskId.slice(0, 8)}，可在「内容项目 → 选题管理」查看产出。`;
    flash('已提交选题生成任务');
  } catch (e) {
    flash((e as Error).message, 'err');
  } finally {
    generatingFrom.value = '';
  }
}

async function doDecompose() {
  if (!decompId.value.trim()) {
    flash('请填写素材 ID', 'err');
    return;
  }
  decomping.value = true;
  decompResult.value = null;
  try {
    const r = await decomposeMaterial(decompId.value.trim());
    decompResult.value = r;
    flash(`已创建拆解任务 ${r.taskId.slice(0, 8)}`);
    await loadRuns();
  } catch (e) {
    flash((e as Error).message, 'err');
  } finally {
    decomping.value = false;
  }
}

async function loadRuns() {
  runsLoading.value = true;
  runsError.value = '';
  try {
    runs.value = await listAnalysisRuns();
  } catch (e) {
    runsError.value = (e as Error).message;
  } finally {
    runsLoading.value = false;
  }
}

function openRun(r: AnalysisRunItem) {
  activeRun.value = r;
}

function pretty(obj: unknown): string {
  try {
    return JSON.stringify(obj, null, 2);
  } catch {
    return String(obj);
  }
}

// ---- 账号级汇总（T2.4）----
const sumAnalysisIds = ref(''); // 高级：额外手动补充的拆解结果 ID
const summing = ref(false);
const sumResult = ref<{ taskId: string; dispatched: boolean } | null>(null);
const accountRuns = ref<AnalysisRunItem[]>([]);
const accountRunsLoading = ref(false);
const accountRunsError = ref('');

function parseIdLines(raw: string): string[] {
  return raw
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
}

async function doSummarize() {
  const ownedId = ownedAccountId.value.trim();
  const ids = [...new Set([...pickedAnalysisIds.value, ...parseIdLines(sumAnalysisIds.value)])];
  if (!ownedId) {
    flash('请先选择自有账号（列表为空时点「去新建自有账号」）', 'err');
    return;
  }
  if (ids.length === 0) {
    flash('请至少勾选一条拆解结果；可在上方「单篇拆解」跑出结果后点「刷新拆解结果」', 'err');
    return;
  }
  summing.value = true;
  sumResult.value = null;
  try {
    const r = await summarizeAccount(ownedId, ids);
    sumResult.value = r;
    flash(`已创建汇总任务 ${r.taskId.slice(0, 8)}，产出会落到下方「策略版本」`);
    await loadAccountRuns();
  } catch (e) {
    flash((e as Error).message, 'err');
  } finally {
    summing.value = false;
  }
}

async function loadAccountRuns() {
  accountRunsLoading.value = true;
  accountRunsError.value = '';
  try {
    accountRuns.value = await listAccountRuns();
  } catch (e) {
    accountRunsError.value = (e as Error).message;
  } finally {
    accountRunsLoading.value = false;
  }
}

// ---- 策略版本（T1.7 后端 + T2.4 前端）----
const stratLoading = ref(false);
const bindingStrat = ref(false);
const stratList = ref<StrategyItem[]>([]);
const stratError = ref('');
const activeStrategy = ref<StrategyItem | null>(null);
const savingStrat = ref(false);
const stratEdits = reactive({
  position: '',
  audience: '',
  pillars: '',
  titlePref: '',
  structure: '',
  tone: '',
  boundaries: '',
});

function loadStratEdits(s: StrategyItem) {
  stratEdits.position = pretty(s.position);
  stratEdits.audience = pretty(s.audience);
  stratEdits.pillars = pretty(s.pillars);
  stratEdits.titlePref = pretty(s.titlePref);
  stratEdits.structure = typeof s.structure === 'string' ? s.structure : pretty(s.structure);
  stratEdits.tone = pretty(s.tone);
  stratEdits.boundaries = pretty(s.boundaries);
}

async function loadStrategies() {
  const ownedId = ownedAccountId.value.trim();
  if (!ownedId) {
    stratError.value = '请先选择自有账号';
    return;
  }
  stratLoading.value = true;
  stratError.value = '';
  try {
    stratList.value = await listStrategies(ownedId);
    activeStrategy.value = null;
  } catch (e) {
    stratError.value = (e as Error).message;
  } finally {
    stratLoading.value = false;
  }
}

async function openStrategy(s: StrategyItem) {
  try {
    const full = await getStrategy(s.id);
    activeStrategy.value = full;
    loadStratEdits(full);
  } catch (e) {
    flash((e as Error).message, 'err');
  }
}

async function saveStrategy() {
  if (!activeStrategy.value) return;
  const id = activeStrategy.value.id;
  // 严格解析：此前非法 JSON 会静默降级成 {} / []，用户改了不生效且毫无提示。
  const parseObj = (label: string, str: string): Record<string, unknown> => {
    const t = str.trim();
    if (!t) return {};
    let v: unknown;
    try {
      v = JSON.parse(t);
    } catch {
      throw new Error(`${label} 不是合法 JSON，请检查引号与逗号`);
    }
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      throw new Error(`${label} 需要填 JSON 对象（{ ... }）`);
    }
    return v as Record<string, unknown>;
  };
  const parseArr = (label: string, str: string): unknown[] => {
    const t = str.trim();
    if (!t) return [];
    let v: unknown;
    try {
      v = JSON.parse(t);
    } catch {
      throw new Error(`${label} 不是合法 JSON，请填数组（[ ... ]）`);
    }
    if (!Array.isArray(v)) throw new Error(`${label} 需要填 JSON 数组（[ ... ]）`);
    return v;
  };
  const parseStructure = (str: string): unknown => {
    const t = str.trim();
    if (!t) return '';
    try {
      return JSON.parse(t);
    } catch {
      return t; // 结构范式允许纯文本
    }
  };
  let dto: {
    position: Record<string, unknown>;
    audience: Record<string, unknown>;
    pillars: unknown[];
    titlePref: Record<string, unknown>;
    structure: unknown;
    tone: Record<string, unknown>;
    boundaries: unknown[];
  };
  try {
    dto = {
      position: parseObj('定位 position', stratEdits.position),
      audience: parseObj('受众 audience', stratEdits.audience),
      pillars: parseArr('栏目支柱 pillars', stratEdits.pillars),
      titlePref: parseObj('标题偏好 titlePref', stratEdits.titlePref),
      structure: parseStructure(stratEdits.structure),
      tone: parseObj('调性 tone', stratEdits.tone),
      boundaries: parseArr('边界 boundaries', stratEdits.boundaries),
    };
  } catch (e) {
    flash((e as Error).message, 'err');
    return;
  }
  savingStrat.value = true;
  try {
    const updated = await updateStrategy(id, dto);
    flash(`策略 v${updated.version} 已保存`);
    await loadStrategies();
    activeStrategy.value = null;
  } catch (e) {
    flash((e as Error).message, 'err');
  } finally {
    savingStrat.value = false;
  }
}

async function bindAsDefault(s: StrategyItem) {
  const ownedId = ownedAccountId.value.trim();
  if (!ownedId) {
    flash('请先选择自有账号', 'err');
    return;
  }
  bindingStrat.value = true;
  try {
    await bindStrategy(ownedId, s.id);
    flash(`已将策略 v${s.version} 绑定为账号默认`);
    await loadStrategies();
  } catch (e) {
    flash((e as Error).message, 'err');
  } finally {
    bindingStrat.value = false;
  }
}

async function unbind(s: StrategyItem) {
  const ownedId = ownedAccountId.value.trim();
  if (!ownedId) {
    flash('请先选择自有账号', 'err');
    return;
  }
  bindingStrat.value = true;
  try {
    await bindStrategy(ownedId, null);
    flash(`已解除账号默认策略绑定`);
    await loadStrategies();
  } catch (e) {
    flash((e as Error).message, 'err');
  } finally {
    bindingStrat.value = false;
  }
}

const route = useRoute();

onMounted(() => {
  // 页面一进来就把所有下拉选项填好，不再让用户面对空下拉 / 要手抄的 ID
  void loadList();
  void loadOwned();
  void loadDecomposeMaterials();
  void loadRuns();
  void loadAccountRuns();
  // 首页流水线带 ?focus=xxx 跳进来时，直接滚到对应区块，不让用户自己找
  const focus = String(route.query.focus ?? '');
  const anchors = new Set([
    'new-account', 'import-accounts', 'import-materials',
    'decompose', 'summary', 'strategies',
  ]);
  if (anchors.has(focus)) void nextTick(() => jumpTo(focus));
});
</script>

<style scoped>
.an {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.an-guide {
  background: linear-gradient(135deg, rgba(79, 140, 255, 0.14), rgba(79, 140, 255, 0.04));
  border: 1px solid rgba(79, 140, 255, 0.35);
  border-radius: 10px;
  padding: 18px 20px;
}
.an-guide-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
}
.an-guide-tag {
  display: inline-block;
  font-size: 11px;
  letter-spacing: 0.08em;
  color: #7fb0ff;
  background: rgba(79, 140, 255, 0.16);
  padding: 3px 10px;
  border-radius: 999px;
  margin-bottom: 8px;
}
.an-guide-title {
  margin: 0 0 6px;
  font-size: 19px;
  color: var(--text, #e6e8ef);
}
.an-guide-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--side-text, #9aa3b2);
  max-width: 720px;
}
.an-guide-desc strong {
  color: #9fc1ff;
  font-weight: 600;
}
.an-guide-steps {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 14px;
}
.an-guide-step {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: rgba(21, 22, 31, 0.6);
  border: 1px solid var(--border, #2a2c3a);
  color: var(--text, #e6e8ef);
  border-radius: 6px;
  padding: 6px 12px;
  font-size: 12px;
  cursor: pointer;
  text-decoration: none;
}
.an-guide-step:hover {
  border-color: var(--brand, #4f8cff);
}
.an-guide-step b {
  color: #7fb0ff;
}
.next-step {
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 8px;
  background: rgba(79, 140, 255, 0.12);
  border: 1px solid rgba(79, 140, 255, 0.3);
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 13px;
  color: #9fc1ff;
}
.next-step .btn {
  text-decoration: none;
}
.link-btn {
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  color: #7fb0ff;
  text-decoration: underline;
  font-size: inherit;
}
a {
  color: #7fb0ff;
}
.advanced {
  margin: 10px 0;
  font-size: 12px;
  color: var(--side-text, #9aa3b2);
}
.advanced summary {
  cursor: pointer;
}
.advanced .input {
  margin-top: 8px;
}
.analysis-picks {
  border: 1px solid var(--border, #2a2c3a);
  border-radius: 8px;
  max-height: 200px;
  overflow: auto;
  margin: 8px 0;
  padding: 6px;
}
.analysis-picks .pick {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 8px;
  border-radius: 5px;
  font-size: 12px;
  cursor: pointer;
}
.analysis-picks .pick:hover {
  background: rgba(79, 140, 255, 0.08);
}
.mat-excel-tip {
  margin: 10px 0 0;
  padding: 8px 10px;
  font-size: 12px;
  line-height: 1.6;
  background: rgba(255, 170, 70, 0.08);
  border: 1px solid rgba(255, 170, 70, 0.25);
  border-radius: 6px;
  color: #ffba6b;
}
.mat-excel-tip code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
}
section[id] {
  scroll-margin-top: 16px;
}
.card {
  background: var(--panel, #1e2030);
  border: 1px solid var(--border, #2a2c3a);
  border-radius: 10px;
  padding: 16px 18px;
}
.card-title {
  font-size: 15px;
  font-weight: 600;
  margin: 0 0 12px;
  color: var(--text, #e6e8ef);
}
.row {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.input {
  background: var(--input, #15161f);
  border: 1px solid var(--border, #2a2c3a);
  color: var(--text, #e6e8ef);
  border-radius: 6px;
  padding: 8px 10px;
  font-size: 13px;
  outline: none;
}
.input:focus {
  border-color: var(--brand, #4f8cff);
}
.input.wide {
  flex: 1;
  min-width: 260px;
}
.input.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.input.area {
  width: 100%;
  margin-top: 10px;
  resize: vertical;
}
.input.sm {
  padding: 4px 6px;
  font-size: 12px;
  min-width: 120px;
}
.lbl {
  font-size: 12px;
  color: var(--side-text, #9aa3b2);
}
.file-in {
  margin-top: 10px;
  color: var(--text, #e6e8ef);
  font-size: 13px;
}
select.input {
  min-width: 120px;
}
.field {
  margin-bottom: 14px;
}
.field label {
  display: block;
  font-size: 12px;
  color: var(--side-text, #9aa3b2);
  margin-bottom: 6px;
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}
.hint {
  font-size: 12px;
  color: var(--side-text, #9aa3b2);
  margin: 6px 0 0;
}
.btn {
  background: var(--panel, #1e2030);
  border: 1px solid var(--border, #2a2c3a);
  color: var(--text, #e6e8ef);
  border-radius: 6px;
  padding: 8px 14px;
  cursor: pointer;
  font-size: 13px;
}
.btn:hover {
  border-color: var(--brand, #4f8cff);
}
.btn.primary {
  background: var(--brand, #4f8cff);
  color: var(--brand-ink, #fff);
  border-color: transparent;
}
.btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.btn.ghost {
  background: transparent;
}
.btn.sm {
  padding: 4px 8px;
  font-size: 12px;
}
.tbl {
  width: 100%;
  border-collapse: collapse;
  margin-top: 12px;
  font-size: 13px;
}
.tbl th,
.tbl td {
  text-align: left;
  padding: 8px 10px;
  border-bottom: 1px solid var(--border, #2a2c3a);
  color: var(--text, #e6e8ef);
}
.tbl th {
  color: var(--side-text, #9aa3b2);
  font-weight: 600;
}
.sm {
  font-size: 12px;
  color: var(--side-text, #9aa3b2);
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.pill {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  background: var(--border, #2a2c3a);
  color: var(--side-text, #9aa3b2);
}
.pill.ok {
  background: rgba(79, 140, 255, 0.16);
  color: #7fb0ff;
}
.pill.warn {
  background: rgba(255, 170, 70, 0.16);
  color: #ffba6b;
}
.import-preview {
  margin-top: 14px;
  border-top: 1px dashed var(--border, #2a2c3a);
  padding-top: 12px;
}
.analysis-block {
  margin: 12px 0;
  padding: 10px 12px;
  border: 1px solid var(--border, #2a2c3a);
  border-radius: 8px;
  background: rgba(127, 127, 127, 0.05);
}
.analysis-block .code {
  margin: 8px 0 0;
  max-height: 260px;
  overflow: auto;
}
.message {
  font-size: 13px;
  padding: 10px 12px;
  border-radius: 8px;
}
.message.ok {
  background: rgba(79, 140, 255, 0.12);
  color: #9fc1ff;
}
.message.err {
  background: rgba(255, 90, 90, 0.12);
  color: #ff9b9b;
}
</style>
