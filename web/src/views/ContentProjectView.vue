<template>
  <div class="ct">
    <!-- 顶栏 -->
    <div class="topbar">
      <button class="btn ghost" @click="goBack">← 返回草稿箱</button>
      <div class="title-wrap">
        <h2 class="card-title" style="margin: 0">
          {{ ctx?.title?.text || detail?.selectedTitle?.text || '内容项目' }}
        </h2>
        <span v-if="loading" class="badge">加载中…</span>
        <span v-else-if="detail" class="badge badge-ok">已加载</span>
      </div>
    </div>

    <!-- 创作流水线：找增量 → 生成 → 润色 → 检测 → 排版 → 发布 -->
    <div class="pipeline">
      <span class="pipeline-label">创作流水线</span>
      <button class="pipe-step" :class="{ 'pipe-done': !!increment?.brief }" @click="scrollToStep('step-increment')"><i>1</i>找增量</button>
      <span class="pipe-arrow">›</span>
      <button class="pipe-step" @click="scrollToStep('step-gen')"><i>2</i>生成初稿</button>
      <span class="pipe-arrow">›</span>
      <button class="pipe-step" @click="scrollToStep('step-polish')"><i>3</i>润色去味</button>
      <span class="pipe-arrow">›</span>
      <button class="pipe-step" @click="scrollToStep('step-detect')"><i>4</i>AI 检测</button>
      <span class="pipe-arrow">›</span>
      <button class="pipe-step" @click="goFormat"><i>5</i>一键排版</button>
      <span class="pipe-arrow">›</span>
      <button class="pipe-step" @click="scrollToStep('step-review')"><i>6</i>送审发布</button>
    </div>

    <p v-if="error" class="message err">{{ error }}</p>
    <p v-if="genMsg" class="message">{{ genMsg }}</p>

    <div class="layout">
      <!-- 主区：增量分析 → 编辑器 + 版本历史 -->
      <div class="main">
        <!-- 增量点分析：先拆解标题找差异，再整理增量信息，信息备足才生成初稿 -->
        <section class="card inc-card" id="step-increment">
          <div class="editor-head">
            <h3 class="sub-title" style="margin: 0">① 找增量点 <span class="inc-badge">防低创作度</span></h3>
            <button class="btn small primary" :disabled="incBusy || !detail" @click="runIncrement">
              {{ incBusy ? '分析中…' : (increment?.brief ? '重新分析' : '分析这个标题') }}
            </button>
          </div>
          <p class="hint">
            先拆解标题与常规写法的差异，找出「高需求、低供给」的切入点，把一手信息补齐后再生成初稿。
            这一步不写正文，只帮你想清楚「凭什么比网上已有的内容多说一点什么」。
          </p>
          <p v-if="incMsg" class="message" :class="incMsgType === 'err' ? 'err' : ''">{{ incMsg }}</p>

          <div v-if="increment?.brief && !increment.brief.rawText" class="inc-body">
            <!-- 充分度 -->
            <div class="inc-readiness" :class="readinessClass">
              <span>信息充分度</span>
              <div class="inc-bar"><i :style="{ width: (increment.brief.readiness || 0) + '%' }"></i></div>
              <b>{{ increment.brief.readiness || 0 }}/100</b>
              <span v-if="(increment.brief.readiness || 0) < 60" class="inc-warn">信息偏少，建议先补一手材料</span>
              <span v-else class="inc-ok">可以开写</span>
            </div>

            <div v-if="increment.brief.recommendation" class="inc-rec">
              <b>建议切入：</b>{{ increment.brief.recommendation }}
            </div>

            <div v-if="increment.brief.differences.length" class="inc-block">
              <h4>这个标题的差异点</h4>
              <ul><li v-for="(d, i) in increment.brief.differences" :key="i">{{ d }}</li></ul>
            </div>

            <div v-if="increment.brief.points.length" class="inc-block">
              <h4>高潜力低同质化切入点 <span class="inc-tip">勾选要写进正文的</span></h4>
              <label v-for="(p, i) in increment.brief.points" :key="i" class="inc-point">
                <input type="checkbox" :checked="incSelected.includes(p.angle)" @change="toggleAngle(p.angle)" />
                <div>
                  <b>{{ p.angle }}</b>
                  <p v-if="p.why"><span class="inc-k">为什么少有人写透：</span>{{ p.why }}</p>
                  <p v-if="p.gain"><span class="inc-k">读者能得到：</span>{{ p.gain }}</p>
                  <p v-if="p.need"><span class="inc-k">需写实的信息：</span>{{ p.need }}</p>
                </div>
              </label>
            </div>

            <div v-if="increment.brief.saturated.length" class="inc-block inc-avoid">
              <h4>已说烂，须回避</h4>
              <ul><li v-for="(s, i) in increment.brief.saturated" :key="i">{{ s }}</li></ul>
            </div>

            <div v-if="increment.brief.infoChecklist.length" class="inc-block">
              <h4>写前信息清单</h4>
              <ul><li v-for="(c, i) in increment.brief.infoChecklist" :key="i">{{ c }}</li></ul>
            </div>

            <div class="inc-supp">
              <label>我补充的一手信息 <span class="inc-tip">真实经历 / 数据 / 案例，AI 不会替你编造</span></label>
              <textarea v-model="incSupplements" rows="4" placeholder="例如：我自己的实测数据、客户反馈、失败经验…这些会原样注入创作提示词"></textarea>
            </div>
            <div class="inc-footer">
              <button class="btn primary small" :disabled="incSaving" @click="saveIncrement">
                {{ incSaving ? '保存中…' : '保存选择与补充' }}
              </button>
              <span class="hint" style="margin:0">保存后，生成初稿会自动带上勾选的切入点和这些信息</span>
            </div>
          </div>

          <div v-else-if="increment?.brief?.rawText" class="inc-raw">
            <p class="hint">模型返回了非结构化结果，已原样保留：</p>
            <pre>{{ increment.brief.rawText }}</pre>
          </div>
          <p v-else class="hint inc-empty">尚未分析。点右上角「分析这个标题」开始。</p>
        </section>

        <!-- 编辑器 -->
        <section class="card" id="step-gen">
          <div class="editor-head">
            <h3 class="sub-title" style="margin: 0">正文编辑器（Markdown）</h3>
            <div class="editor-head-right">
              <span class="save-state" :class="saveStateClass">{{ saveStateText }}</span>
              <div class="seg">
                <button class="seg-btn" :class="{ on: mode === 'edit' }" @click="mode = 'edit'">编辑</button>
                <button class="seg-btn" :class="{ on: mode === 'preview' }" @click="mode = 'preview'">预览</button>
              </div>
            </div>
          </div>
          <!-- AI 一键创作主入口（首屏可见） -->
          <div class="ai-hero">
            <div class="ai-hero-head">
              <span class="ai-hero-title">✨ AI 一键创作</span>
              <span class="ai-hero-sub">
                {{ increment?.brief
                  ? '已接入上方增量简报：会按勾选的切入点写，并回避已说烂角度'
                  : '基于本项目的标题、选题、账号策略与分析摘要自动成文（建议先做增量分析）' }}
              </span>
            </div>
            <div class="ai-hero-actions">
              <button class="btn primary ai-gen-main" :disabled="busy || genBusy" @click="gen('draft')">
                {{ genBusy && genStage === 'draft' ? '生成中…' : '🚀 生成初稿' }}
              </button>
              <button class="btn" :disabled="busy || genBusy" @click="gen('continue')">续写</button>
              <button class="btn" :disabled="busy || genBusy" @click="gen('rewrite')">改写</button>
              <button class="btn" :disabled="busy || genBusy" @click="gen('compress')">压缩</button>
              <button class="btn" :disabled="busy || genBusy" @click="gen('expand')">扩写</button>
            </div>
            <!-- 环境自检：未配置 LLM 供应商时给出可操作提示 -->
            <p v-if="aiEnv && !aiEnv.llmConfigured" class="ai-env warn">
              ⚠ 未检测到启用的 AI 模型。请先在「系统设置 → AI 与模型」配置并启用供应商，再点生成。
            </p>
            <p v-else-if="aiEnv && !aiEnv.queueReady" class="ai-env warn">
              ⚠ 任务队列未就绪：生成任务会先排队，队列恢复后自动执行；若长时间无结果请检查 Redis。
            </p>
            <p v-else-if="aiEnv" class="ai-env ok">✓ AI 环境就绪：已配置模型（{{ aiEnv.model }}），可直接生成。</p>
            <p v-if="genMsg" class="message" :class="genMsgType === 'err' ? 'err' : ''">{{ genMsg }}</p>
            <div v-if="lastStagingVersion" class="ai-adopt-bar">
              <span>AI 已生成待采纳版本 v{{ lastStagingVersion.versionNo }}</span>
              <button class="btn primary small" :disabled="busy" @click="adopt(lastStagingVersion!)">立即采纳并写入编辑器</button>
              <button class="btn small ghost" :disabled="busy" @click="lastStagingVersion = null">稍后处理</button>
            </div>
          </div>

          <p class="hint">
            键入后 2 秒自动保存为缓冲（<span class="mono">workingContent</span>，不入版本）；点「保存版本」才落一条可追溯版本。
            AI 生成的初稿会作为<b>待采纳版本</b>出现在下方版本历史，点「采纳」后才写入编辑器。
          </p>

          <!-- Markdown 排版工具栏：按钮直接插入/包裹选中文本，快捷键 Ctrl+B / I / K -->
          <div v-show="mode === 'edit'" class="editor-shell">
            <div class="md-toolbar">
              <div class="md-tool-group">
                <button type="button" class="md-tool" title="一级标题" @click="mdCommand('h1')">H1</button>
                <button type="button" class="md-tool" title="二级标题" @click="mdCommand('h2')">H2</button>
                <button type="button" class="md-tool" title="三级标题" @click="mdCommand('h3')">H3</button>
              </div>
              <span class="md-sep"></span>
              <div class="md-tool-group">
                <button type="button" class="md-tool md-bold" title="加粗（Ctrl+B）" @click="mdCommand('bold')">B</button>
                <button type="button" class="md-tool md-italic" title="斜体（Ctrl+I）" @click="mdCommand('italic')">I</button>
                <button type="button" class="md-tool md-strike" title="删除线" @click="mdCommand('strike')">S</button>
                <button type="button" class="md-tool" title="引用块" @click="mdCommand('quote')">❝</button>
                <button type="button" class="md-tool" title="代码块" @click="mdCommand('code')">&lt;/&gt;</button>
                <button type="button" class="md-tool" title="行内代码" @click="mdCommand('inlineCode')">`</button>
                <button type="button" class="md-tool" title="链接（Ctrl+K）" @click="mdCommand('link')">🔗</button>
                <button type="button" class="md-tool" title="图片" @click="mdCommand('image')">🖼</button>
              </div>
              <span class="md-sep"></span>
              <div class="md-tool-group">
                <button type="button" class="md-tool" title="无序列表" @click="mdCommand('ul')">• 列表</button>
                <button type="button" class="md-tool" title="有序列表" @click="mdCommand('ol')">1. 列表</button>
                <button type="button" class="md-tool" title="插入表格" @click="mdCommand('table')">表格</button>
                <button type="button" class="md-tool" title="分割线" @click="mdCommand('hr')">—</button>
              </div>
              <span class="md-spacer"></span>
              <div class="md-tool-group">
                <button
                  type="button"
                  class="md-tool md-accent"
                  :class="{ on: showTemplates }"
                  title="一键套用预设排版模板"
                  @click="showTemplates = !showTemplates"
                >
                  📐 排版模板
                </button>
                <button type="button" class="md-tool" title="复制当前编辑器的 Markdown 源码" @click="copyEditor('markdown')">📋 MD</button>
                <button type="button" class="md-tool" title="复制带样式的富文本，可直接粘进公众号/邮箱" @click="copyEditor('rich')">📄 富文本</button>
                <button type="button" class="md-tool" title="复制去掉 Markdown 记号的纯文本" @click="copyEditor('plain')">Aa</button>
              </div>
            </div>

            <!-- 关联预设排版模板库：内置模板 + 自定义模板（可限定到当前账号） -->
            <div v-if="showTemplates" class="tpl-panel">
              <div class="tpl-head">
                <div>
                  <strong>预设排版模板库</strong>
                  <span class="hint">自动代入当前项目的标题 / 选题 / 账号 / 日期；「套用并保留正文」不会静默覆盖已有内容</span>
                </div>
                <div class="seg">
                  <button class="seg-btn" :class="{ on: tplScope === 'all' }" @click="tplScope = 'all'">全部</button>
                  <button class="seg-btn" :class="{ on: tplScope === 'account' }" @click="tplScope = 'account'">本项目账号</button>
                </div>
              </div>
              <div class="tpl-grid">
                <div v-for="t in visibleTemplates" :key="t.id" class="tpl-card">
                  <div class="tpl-card-head">
                    <span class="tpl-name">{{ t.name }}</span>
                    <span class="tpl-tag">{{ t.builtin ? '内置' : t.scope === 'global' ? '自定义·全局' : '自定义·' + t.scope }}</span>
                  </div>
                  <p class="tpl-desc">{{ t.desc }}</p>
                  <pre class="tpl-sample">{{ templateSample(t) }}</pre>
                  <div class="tpl-actions">
                    <button class="btn small primary" @click="applyTemplate(t, 'wrap')">套用并保留正文</button>
                    <button class="btn small" @click="applyTemplate(t, 'insert')">仅插入骨架</button>
                    <button v-if="!t.builtin" class="btn small ghost" @click="deleteTemplate(t)">删除</button>
                  </div>
                </div>
              </div>
              <div class="tpl-foot">
                <input v-model="newTplName" class="note-input" type="text" maxlength="40" placeholder="新模板名称（将当前编辑器内容存为模板）" />
                <select v-model="newTplScope" class="tpl-select">
                  <option value="global">全局可用</option>
                  <option v-if="currentAccountName" :value="currentAccountName">仅 {{ currentAccountName }}</option>
                </select>
                <button class="btn small" @click="saveCurrentAsTemplate">存为模板</button>
              </div>
            </div>

            <p v-if="editorMsg" class="message" :class="editorMsgType === 'err' ? 'err' : ''">{{ editorMsg }}</p>

            <textarea
              ref="editorRef"
              class="editor"
              :value="editorContent"
              @input="onInput"
              @keydown="onEditorKeydown"
              placeholder="在此撰写正文（支持 Markdown；上方工具栏可一键排版）…"
              spellcheck="false"
            ></textarea>
          </div>
          <div v-show="mode === 'preview'" class="preview markdown" v-html="previewHtml"></div>

          <div class="editor-foot">
            <input
              v-model="versionNote"
              class="note-input"
              type="text"
              maxlength="80"
              placeholder="版本备注（可选，如：人工润色第2段）"
            />
            <button class="btn primary" :disabled="busy" @click="saveVersion">保存版本</button>
            <span v-if="detail?.currentVersionId" class="badge">当前版本已绑定</span>
            <span v-else class="badge">尚未保存版本</span>
          </div>
        </section>

        <!-- 版本历史 -->
        <section class="card">
          <h3 class="sub-title">版本历史 <span class="fold-hint">AI 生成/润色的结果在这里采纳</span></h3>
          <p v-if="versions.length === 0" class="hint">暂无版本。编辑后点「保存版本」即可生成第一条版本。</p>
          <ul v-else class="ver-list">
            <li
              v-for="v in versions"
              :key="v.id"
              class="ver-item"
              :class="{ current: v.id === detail?.currentVersionId, staging: isStaging(v) }"
            >
              <div class="ver-main">
                <span class="ver-no">v{{ v.versionNo }}</span>
                <span class="ver-src">{{ versionSourceLabel(v.source) }}</span>
                <span v-if="v.id === detail?.currentVersionId" class="ver-badge">当前</span>
                <span v-else-if="isStaging(v)" class="ver-badge ver-staging">待采纳</span>
              </div>
              <div class="ver-meta">
                <span v-if="v.note" class="ver-note">「{{ v.note }}」</span>
                <span class="ver-by">{{ v.createdBy?.username || '未知' }}</span>
                <span class="ver-time">{{ formatTime(v.createdAt) }}</span>
              </div>
              <div class="ver-actions">
                <button
                  v-if="v.id !== detail?.currentVersionId"
                  class="btn small"
                  :class="{ primary: isStaging(v) }"
                  :disabled="busy"
                  @click="isStaging(v) ? adopt(v) : restore(v)"
                >
                  {{ isStaging(v) ? '采纳' : '恢复此版本' }}
                </button>
                <button
                  v-if="isStaging(v) && v.id !== detail?.currentVersionId"
                  class="btn small"
                  :disabled="busy"
                  @click="discard(v)"
                >
                  放弃
                </button>
              </div>
            </li>
          </ul>
        </section>

        <details class="card fold-card">
          <summary class="fold-summary">
            <span class="fold-caret">▸</span> 生成运行记录
            <span class="fold-count">{{ genRuns.length }}</span>
            <span class="fold-hint">调试用 · 查看每次生成的模型/耗时/状态</span>
          </summary>
          <p v-if="genRuns.length === 0" class="hint">暂无生成记录。</p>
          <ul v-else class="run-list">
            <li v-for="r in genRuns" :key="r.id" class="run-item">
              <div class="run-main">
                <span class="run-stage">{{ stageLabel(r.stage) }}</span>
                <span class="run-status" :class="runStatusClass(r.status)">{{ r.status }}</span>
                <span v-if="r.outputVersion" class="run-out">→ v{{ r.outputVersion.versionNo }}</span>
              </div>
              <div class="run-meta">
                <span class="run-model">{{ r.model }}</span>
                <span v-if="r.durationMs != null" class="run-time">{{ (r.durationMs / 1000).toFixed(1) }}s</span>
                <span class="run-at">{{ formatTime(r.createdAt) }}</span>
              </div>
              <div v-if="r.error" class="run-err">⚠ {{ r.error }}</div>
            </li>
          </ul>
        </details>

        <!-- 润色与检测：去 AI 味 + 朱雀/LLM 检测，同一步完成 -->
        <section class="card" id="step-polish">
          <h3 class="sub-title">润色与检测 <span class="step-no">第 2-3 步</span></h3>
          <p class="hint">
            先用「AI 润色」去掉生硬表达（原稿不改动，生成一条待采纳版本），再用「AI 检测」看 AI 痕迹。
            润色结果在下方「版本历史」采纳后即可生效。
          </p>
          <!-- AI 润色（原稿不变，写 polish 待采纳版本） -->
          <div id="step-detect" class="polish-block">
            <div class="polish-row">
              <input
                v-model="polishTone"
                class="tone-input"
                type="text"
                maxlength="50"
                placeholder="润色风格（可选，如：更口语化 / 更犀利）"
              />
              <button class="btn primary" :disabled="busy" @click="doPolish">✨ AI 润色去味</button>
            </div>
            <p v-if="polishMsg" class="hint">{{ polishMsg }}</p>
          </div>
          <div class="detect-actions">
            <button
              class="btn"
              :disabled="busy || !detail?.currentVersionId"
              :title="detail?.currentVersionId ? '' : '请先保存至少一个版本'"
              @click="doDetect"
            >
              🛡 AI 检测（查 AI 痕迹）
            </button>
            <span v-if="!detail?.currentVersionId" class="badge">尚无版本可检测</span>
          </div>
          <p v-if="detectMsg" class="message">{{ detectMsg }}</p>
          <p v-if="textReviews.length === 0" class="hint">
            暂无检测记录。点击「检测当前版本」发起朱雀/LLM 检测。
          </p>
          <ul v-else class="review-run-list">
            <li
              v-for="r in textReviews"
              :key="r.id"
              class="review-run-item"
              :class="{ 'st-failed': r.status === 'failed', 'st-stale': r.stale }"
            >
              <div class="rr-main">
                <span class="rr-service">{{ serviceLabel(r.service) }}</span>
                <span class="rr-status" :class="runStatusClass(r.status)">{{ r.status }}</span>
                <span v-if="r.stale" class="rr-badge rr-stale">旧版本结果</span>
                <span v-if="r.userDecision" class="rr-badge">已{{ decisionLabel(r.userDecision) }}</span>
              </div>
              <div class="rr-summary">{{ r.summary || '（无摘要）' }}</div>
              <div class="rr-meta">
                <span v-if="r.serviceVersion" class="rr-ver">引擎 {{ r.serviceVersion }}</span>
                <span v-if="r.detectedAt" class="rr-at">{{ formatTime(r.detectedAt) }}</span>
              </div>
              <div v-if="r.status === 'failed'" class="rr-err">⚠ 服务不可用，已跳过（创作链路不受影响）</div>
              <div v-else-if="!r.userDecision" class="rr-actions">
                <button class="btn small" :disabled="busy" @click="decideReview(r, 'accepted')">标记采纳</button>
                <button class="btn small" :disabled="busy" @click="decideReview(r, 'flagged')">标红存疑</button>
                <button class="btn small" :disabled="busy" @click="decideReview(r, 'ignored')">忽略</button>
              </div>
            </li>
          </ul>
        </section>

        <details class="card fold-card" id="step-review">
          <summary class="fold-summary">
            <span class="fold-caret">▸</span> 送审与发布准备
            <span class="fold-hint">第 5 步 · 展开后勾选检查项、送审、通过</span>
          </summary>
          <p class="hint">依次勾选下方检查项 → 点「标记待审核」→ 审核通过后即可在下方发布。命中风险词时会提醒你确认。</p>
          <div v-if="reviewMsg" class="message">{{ reviewMsg }}</div>

          <!-- 审核清单 -->
          <div class="chk-list">
            <label v-for="it in (review?.checklist ?? [])" :key="it.id" class="chk-item">
              <input type="checkbox" :checked="it.checked" @change="toggleChecklist(it)" />
              <span class="chk-label">{{ it.label }}</span>
              <input
                v-if="it.checked"
                v-model="it.note"
                class="chk-note"
                type="text"
                maxlength="500"
                placeholder="备注（可选）"
              />
            </label>
          </div>
          <button class="btn small" :disabled="busy" @click="saveChecklist">保存清单</button>

          <!-- 退回意见展示 -->
          <p v-if="detail?.status === 'NEEDS_REVISION' && review?.comment" class="review-comment">
            上次退回意见：{{ review.comment }}
          </p>

          <!-- 状态相关操作 -->
          <div class="review-actions">
            <button
              v-if="detail?.status === 'CREATING' || detail?.status === 'NEEDS_REVISION'"
              class="btn primary"
              :disabled="busy || !detail?.currentVersionId"
              :title="detail?.currentVersionId ? '' : '请先保存至少一个版本'"
              @click="doSubmit"
            >
              标记待审核
            </button>

            <!-- 合规硬卡点：存在阻断级风险词且未覆盖时，提供「覆盖提交」入口 -->
            <button
              v-if="(detail?.status === 'CREATING' || detail?.status === 'NEEDS_REVISION') && hasBlockingRisk"
              class="btn danger"
              :disabled="busy"
              title="已确认风险并强制送审（保留合规预审记录备查）"
              @click="doSubmitOverride"
            >
              覆盖提交（已知风险）
            </button>

            <div v-if="detail?.status === 'PENDING_REVIEW'" class="review-pending-actions">
              <button
                class="btn primary"
                :disabled="busy || !reviewAllChecked"
                :title="reviewAllChecked ? '' : '请先勾选全部审核清单项'"
                @click="doApprove"
              >
                通过
              </button>
              <textarea
                v-model="reviewComment"
                class="review-textarea"
                maxlength="500"
                placeholder="退回修改意见（必填）"
              ></textarea>
              <button class="btn" :disabled="busy || !reviewComment.trim()" @click="doSendBack">退回修改</button>
            </div>

            <p v-if="detail?.status === 'APPROVED' || detail?.status === 'PUBLISHED' || detail?.status === 'ARCHIVED'" class="review-ok">
              ✓ 已审核通过；现在可以录入发布信息并回写。
            </p>
          </div>
        </details>

        <!-- 公众号发布执行：草稿箱同步 / 发布 / 群发（可定时） -->
        <section class="card" id="step-publish">
          <h3 class="sub-title">发布到公众号 <span class="step-no">最后一步</span></h3>
          <p class="hint">
            ① 同步到草稿箱 → ② 正式发布（拿到文章链接）→ ③ 群发（可定时，非必需）。
            公众号密钥在「系统设置 → AI 与密钥」配置。
          </p>
          <div class="publish-actions">
            <button class="btn primary" :disabled="wechatBusy" @click="doSyncDraft">① 同步草稿箱</button>
            <button class="btn primary" :disabled="wechatBusy" @click="doSubmitPublish">② 正式发布</button>
            <span class="schedule-wrap">
              <input v-model="massSchedule" class="note-input" type="datetime-local" title="定时群发时间" />
              <button class="btn" :disabled="wechatBusy" @click="doMassPublish">③ 群发</button>
            </span>
          </div>

          <div v-if="publishState" class="publish-state">
            <span class="badge" :class="publishStatusClass">{{ publishState.publishStatus || '未发布' }}</span>
            <span v-if="publishState.externalMediaId" class="kv">media_id: <code>{{ publishState.externalMediaId }}</code></span>
            <span v-if="publishState.externalUrl" class="kv">
              链接: <a :href="publishState.externalUrl" target="_blank" rel="noopener">{{ publishState.externalUrl }}</a>
            </span>
            <span v-if="publishState.scheduledAt" class="kv">定时: {{ formatTime(publishState.scheduledAt) }}</span>
            <span v-if="publishState.publishError" class="kv err">错误: {{ publishState.publishError }}</span>
          </div>
          <p v-if="wechatMsg" class="message">{{ wechatMsg }}</p>
        </section>
      </div>

      <!-- 侧栏：创作依据速览（精简；详细上下文默认折叠） -->
      <aside class="sidebar">
        <section class="card ctx">
          <div class="ctx-head">
            <h3 class="sub-title" style="margin: 0">创作依据</h3>
            <button class="btn small ghost" :disabled="ctxBusy" title="重新从标题/选题/策略/分析刷新" @click="refreshCtx">
              {{ ctxBusy ? '刷新中…' : '刷新' }}
            </button>
          </div>
          <p class="hint ctx-note">AI 生成时会参考这些信息，来自建项目时的选题与账号策略。</p>

          <div class="ctx-item">
            <div class="ctx-k">账号</div>
            <div class="ctx-v">{{ ctx?.account?.name || '—' }}</div>
          </div>
          <div class="ctx-item">
            <div class="ctx-k">标题</div>
            <div class="ctx-v">{{ ctx?.title?.text || '—' }}</div>
          </div>

          <details class="ctx-more">
            <summary>展开选题 / 策略 / 分析摘要</summary>
            <div class="ctx-item">
              <div class="ctx-k">选题</div>
              <div class="ctx-v">{{ ctx?.topic?.title || '—' }}</div>
              <div v-if="ctx?.topic?.audience" class="ctx-sub">受众：{{ ctx.topic.audience }}</div>
              <div v-if="ctx?.topic?.angle" class="ctx-sub">角度：{{ ctx.topic.angle }}</div>
            </div>
            <div class="ctx-item">
              <div class="ctx-k">策略</div>
              <div v-if="ctx?.strategy" class="ctx-v">v{{ ctx.strategy.version }}</div>
              <div v-else class="ctx-v">—</div>
              <div v-if="ctx?.strategy?.summary" class="ctx-summary">{{ ctx.strategy.summary }}</div>
            </div>
            <div class="ctx-item">
              <div class="ctx-k">分析摘要</div>
              <pre v-if="ctx?.analysisSummary" class="ctx-pre">{{ ctx.analysisSummary }}</pre>
              <div v-else class="ctx-v">—</div>
            </div>
          </details>
        </section>

        <!-- 对标归档资产：从「对标分析」一键归档来的画像 / 标题公式 / 反推提示词，选择即生效 -->
        <section class="card ins-assets">
          <h3 class="sub-title" style="margin: 0 0 6px">对标归档资产</h3>
          <p class="hint">
            这里选中的账号画像、标题公式、反推提示词会<strong>直接用于本次 AI 生成初稿</strong>；
            改动下拉即自动保存，无需再点提交。设为默认后，新建内容项目会自动带上。
          </p>
          <p v-if="insightMsg" class="message" :class="{ err: insightMsgType === 'err' }">{{ insightMsg }}</p>
          <div v-for="cfg in assetFields" :key="cfg.kind" class="ins-asset-row">
            <label class="ins-asset-k">{{ cfg.label }}</label>
            <select
              v-model="assetSelection[cfg.kind]"
              class="ins-asset-select"
              :disabled="insightBusy"
              @change="saveInsightAssets"
            >
              <option value="">不调用</option>
              <optgroup v-for="g in assetGroups(cfg.kind)" :key="g.name" :label="g.label">
                <option v-for="a in g.items" :key="a.id" :value="a.id">
                  {{ a.title }}{{ a.isDefault ? ' ★账号默认' : '' }}
                </option>
              </optgroup>
            </select>
            <button
              v-if="assetSelection[cfg.kind]"
              class="btn small ghost"
              type="button"
              :disabled="insightBusy"
              @click="setAssetDefault(cfg.kind)"
            >设为默认</button>
            <p v-if="assetPreview(cfg.kind)" class="ins-asset-preview">{{ assetPreview(cfg.kind) }}</p>
          </div>
          <p v-if="!hasAnyAsset" class="hint ins-empty">
            还没有归档资产。先去 <router-link to="/analysis">对标分析</router-link> 导入文章、一键分析并「确认归档」。
          </p>
          <router-link to="/analysis" class="btn small ghost">去对标分析</router-link>
        </section>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  applyMdCommand,
  BUILTIN_TEMPLATES,
  composeTemplate,
  insertBlock,
  markdownToPlain,
  normalizeCustomTemplates,
  renderMarkdown,
  richHtmlForClipboard,
  resolveTemplate,
  type FormatTemplate,
  type MdCommand,
} from '../utils/markdown-editor';
import {
  adoptContentVersion,
  approveReview,
  decideTextReview,
  detectVersion,
  discardContentVersion,
  getContentProject,
  getContentProjectContext,
  getContentProjectReview,
  getTask,
  refreshContentProjectContext,
  listContentVersions,
  listGenerationRuns,
  listTextReviews,
  polishProject,
  restoreContentVersion,
  saveContentVersion,
  sendBackForRevision,
  submitForReview,
  triggerProjectGeneration,
  updateContentProject,
  updateReviewChecklist,
  checkCompliance,
  exportContentProject,
  recordPublication,
  syncWeChatDraft,
  submitWeChatPublish,
  massWeChatPublish,
  getWeChatPublishState,
  fetchProviders,
  type WeChatPublishState,
  type ComplianceCheckResult,
  type ContentProjectDetail,
  type ContentReview,
  type ContentVersionItem,
  type GenerationRunItem,
  type ProjectContext,
  type ProjectStage,
  type ReviewChecklistItem,
  type TextReviewDecision,
  type TextReviewRunItem,
  REVIEW_STATUS_LABELS,
  getIncrement,
  analyzeIncrement,
  saveIncrementSelection,
  type IncrementState,
  getAppliedInsightAssets,
  applyInsightAssets,
  listInsightAssets,
  setDefaultInsightAsset,
  type InsightAssetItem,
} from '../api/http';

const route = useRoute();
const router = useRouter();
const projectId = (route.params.id as string) || '';

const detail = ref<ContentProjectDetail | null>(null);
const ctx = ref<ProjectContext | null>(null);
const editorContent = ref('');
const versions = ref<ContentVersionItem[]>([]);
const error = ref('');
const genMsg = ref('');
const loading = ref(false);
const busy = ref(false);
const lastTask = ref<{ taskId: string; dispatched: boolean; stage: string } | null>(null);
const genRuns = ref<GenerationRunItem[]>([]);
// 生成反馈闭环：轮询 GenerationRun 直到出结果，自动提示采纳
const genBusy = ref(false);
const genStage = ref<ProjectStage>('draft');
const genMsgType = ref<'ok' | 'err' | ''>('');
const aiEnv = ref<{ llmConfigured: boolean; queueReady: boolean; model: string } | null>(null);
const lastStagingVersion = ref<ContentVersionItem | null>(null);
// 增量点分析：标题差异 → 低同质化切入点 → 一手信息补充
const increment = ref<IncrementState | null>(null);
const incSelected = ref<string[]>([]);
const incSupplements = ref('');
const incBusy = ref(false);
const incSaving = ref(false);
const incMsg = ref('');
const incMsgType = ref<'ok' | 'err' | ''>('');
const readinessClass = computed(() => {
  const r = increment.value?.brief?.readiness ?? 0;
  return r >= 70 ? 'good' : r >= 40 ? 'mid' : 'low';
});
let genPollTimer: ReturnType<typeof setInterval> | null = null;
let pollTicks = 0;
/** 通用后台任务轮询（润色/检测），与生成轮询互斥使用，避免多定时器叠加。 */
let bgTaskPollTimer: ReturnType<typeof setInterval> | null = null;
function stopBgTaskPoll() {
  if (bgTaskPollTimer) {
    clearInterval(bgTaskPollTimer);
    bgTaskPollTimer = null;
  }
}
/**
 * 提交后台任务后轮询其最终状态：成功回调刷新数据，失败回调展示后端真实错误。
 * 这样润色/检测的失败原因不再被吞（此前提交后完全不轮询，用户只看到"已提交"）。
 */
function pollBgTask(
  taskId: string,
  label: string,
  onSuccess: () => Promise<void>,
  msgRef: { value: string },
) {
  stopBgTaskPoll();
  let ticks = 0;
  bgTaskPollTimer = setInterval(async () => {
    ticks += 1;
    try {
      const t = await getTask(taskId);
      if (t.status === 'success') {
        stopBgTaskPoll();
        busy.value = false;
        await onSuccess();
        msgRef.value = `✓ ${label}已完成。`;
        return;
      }
      if (t.status === 'failed' || t.status === 'cancelled') {
        stopBgTaskPoll();
        busy.value = false;
        error.value = `${label}失败：${t.error || '未知错误（可在任务中心查看）'}`;
        return;
      }
      if (ticks >= 60) {
        stopBgTaskPoll();
        busy.value = false;
        msgRef.value = `${label}耗时较长，仍在后台处理中，可稍后刷新查看结果。`;
      }
    } catch {
      /* 单次轮询失败不中断，下一轮重试 */
    }
  }, 2000);
}

// ============ 对标归档资产（写作台直接调用）============
const assetFields = [
  { kind: 'account_profile', label: '账号画像' },
  { kind: 'title_formula', label: '标题公式' },
  { kind: 'reverse_prompt', label: '反推生文提示词' },
] as const;
const insightAssets = ref<InsightAssetItem[]>([]);
const assetSelection = ref<Record<string, string>>({
  account_profile: '', title_formula: '', reverse_prompt: '',
});
const insightBusy = ref(false);
const insightMsg = ref('');
const insightMsgType = ref<'ok' | 'err' | ''>('');
const hasAnyAsset = computed(() => insightAssets.value.length > 0);

function assetsByKind(kind: string): InsightAssetItem[] {
  return insightAssets.value.filter((a) => a.kind === kind);
}
/** 按对标来源账号分组，默认的排前面，避免几十条资产平铺成「乱七八糟」的一长串。 */
function assetGroups(
  kind: string,
): { name: string; label: string; items: InsightAssetItem[] }[] {
  const map = new Map<string, InsightAssetItem[]>();
  for (const a of assetsByKind(kind)) {
    const key = a.sourceAccountName || '未指定来源账号';
    const arr = map.get(key) ?? [];
    arr.push(a);
    map.set(key, arr);
  }
  return [...map.entries()].map(([name, items]) => ({
    name,
    label: `${name}（${items.length} 条）`,
    items: [...items].sort((x, y) => Number(y.isDefault) - Number(x.isDefault)),
  }));
}
function assetPreview(kind: string): string {
  const a = insightAssets.value.find((x) => x.id === assetSelection.value[kind]);
  return a?.preview ? a.preview.slice(0, 160) : '';
}
async function loadInsightAssets() {
  try {
    insightAssets.value = await listInsightAssets();
  } catch {
    insightAssets.value = [];
  }
  try {
    const applied = await getAppliedInsightAssets(projectId);
    assetSelection.value = {
      account_profile: applied.accountProfileId ?? '',
      title_formula: applied.titleFormulaId ?? '',
      reverse_prompt: applied.reversePromptId ?? '',
    };
  } catch {
    /* 项目尚未应用过归档资产，保留空选择即可 */
  }
}
/** 下拉一改就保存到项目快照：AI 生成初稿时由后端读取并覆盖提示词。 */
async function saveInsightAssets() {
  insightBusy.value = true;
  insightMsg.value = '';
  insightMsgType.value = '';
  try {
    const s = assetSelection.value;
    const r = await applyInsightAssets({
      projectId,
      ...(s.account_profile ? { accountProfileId: s.account_profile } : {}),
      ...(s.title_formula ? { titleFormulaId: s.title_formula } : {}),
      ...(s.reverse_prompt ? { reversePromptId: s.reverse_prompt } : {}),
    });
    const names = Object.values(r.applied).filter(Boolean) as string[];
    insightMsg.value = names.length
      ? `已生效：AI 生成初稿将调用 ${names.join('、')}`
      : '已清空调用，AI 生成将回到默认提示词模板。';
    insightMsgType.value = 'ok';
  } catch (e) {
    insightMsg.value = `保存失败：${(e as Error).message}`;
    insightMsgType.value = 'err';
  } finally {
    insightBusy.value = false;
  }
}
async function setAssetDefault(kind: string) {
  const id = assetSelection.value[kind];
  if (!id) return;
  insightBusy.value = true;
  insightMsg.value = '';
  try {
    await setDefaultInsightAsset(id, ctx.value?.account?.id || undefined);
    insightAssets.value = await listInsightAssets();
    insightMsg.value = '已设为该账号默认，之后新建内容项目会自动带上这一项。';
    insightMsgType.value = 'ok';
  } catch (e) {
    insightMsg.value = `设置默认失败：${(e as Error).message}`;
    insightMsgType.value = 'err';
  } finally {
    insightBusy.value = false;
  }
}

// T3.7 朱雀检测 / 第三方润色
const textReviews = ref<TextReviewRunItem[]>([]);
const detectMsg = ref('');
const polishMsg = ref('');
const polishTone = ref('');

// T3.6 审核状态机
const review = ref<ContentReview | null>(null);
const reviewComment = ref('');
const reviewMsg = ref('');

// T3.11 合规预审（广告法极限词/敏感词，送审前自动标红硬卡点）
const compliance = ref<ComplianceCheckResult | null>(null);
const complianceMsg = ref('');
const complianceBusy = ref(false);
const complianceOverride = ref(false);

// T3.8 复制/导出 + 发布信息录入 + AI 生成标识声明入口
const aiGenerated = ref(true);
const aiDeclaration = ref('');
const declSaved = ref(false);
const exportMsg = ref('');
const publishAt = ref('');
const publishUrl = ref('');
const publishNote = ref('');
const publishMsg = ref('');

// T3.9 公众号发布执行：草稿箱同步 / 发布 / 群发（可定时）
const publishState = ref<WeChatPublishState | null>(null);
const wechatBusy = ref(false);
const wechatMsg = ref('');
const massSchedule = ref('');
const publishBusy = ref(false);

const mode = ref<'edit' | 'preview'>('edit');
const versionNote = ref('');
const saveStatus = ref<'idle' | 'saving' | 'saved' | 'error'>('idle');
const lastSavedAt = ref<Date | null>(null);
let saveTimer: ReturnType<typeof setTimeout> | null = null;

// T5.2 刷新上下文快照（一键重新定格）
const ctxBusy = ref(false);
async function refreshCtx() {
  if (!ctx.value) return;
  ctxBusy.value = true;
  error.value = '';
  try {
    ctx.value = await refreshContentProjectContext(projectId);
  } catch (e) {
    error.value = '刷新上下文失败：' + (e as Error).message;
  } finally {
    ctxBusy.value = false;
  }
}

const saveStateClass = computed(() => ({
  'st-idle': saveStatus.value === 'idle',
  'st-saving': saveStatus.value === 'saving',
  'st-saved': saveStatus.value === 'saved',
  'st-error': saveStatus.value === 'error',
}));
const saveStateText = computed(() => {
  switch (saveStatus.value) {
    case 'saving':
      return '保存中…';
    case 'saved':
      return lastSavedAt.value ? `已保存 ${formatTime(lastSavedAt.value.toISOString())}` : '已保存';
    case 'error':
      return '保存失败';
    default:
      return '尚未编辑';
  }
});

const previewHtml = computed(() => renderMarkdown(editorContent.value));

// T3.6 审核状态机：状态标签与清单完整性
const reviewStatusLabel = computed(() =>
  detail.value ? REVIEW_STATUS_LABELS[detail.value.status] ?? detail.value.status : '—',
);
const reviewAllChecked = computed(() => {
  const items = review.value?.checklist ?? [];
  return items.length > 0 && items.every((it) => it.checked);
});
const reviewBadgeClass = computed(() => {
  switch (detail.value?.status) {
    case 'CREATING':
      return 'st-creating';
    case 'PENDING_REVIEW':
      return 'st-review';
    case 'NEEDS_REVISION':
      return 'st-revision';
    case 'APPROVED':
    case 'PUBLISHED':
    case 'ARCHIVED':
      return 'st-approved';
    default:
      return '';
  }
});

function goBack() {
  // 直接回草稿箱（独立路由，强制项目页签），避免用户再手动切页签找刚编辑的草稿。
  router.push('/drafts');
}

// ============ 增量点分析 ============
function applyIncrementState(s: IncrementState) {
  increment.value = s;
  incSelected.value = Array.isArray(s.selectedAngles) ? [...s.selectedAngles] : [];
  incSupplements.value = s.supplements ?? '';
}
async function loadIncrement() {
  try {
    applyIncrementState(await getIncrement(projectId));
  } catch {
    // 首次加载失败不报错（项目可能还没分析过），静默即可
  }
}
async function runIncrement() {
  if (!projectId) return;
  incBusy.value = true;
  incMsg.value = '';
  incMsgType.value = '';
  try {
    applyIncrementState(await analyzeIncrement(projectId));
    incMsg.value = '分析完成：勾选要写进正文的切入点，补充你的一手信息后保存。';
    incMsgType.value = 'ok';
  } catch (e) {
    incMsg.value = `分析失败：${(e as Error).message}`;
    incMsgType.value = 'err';
  } finally {
    incBusy.value = false;
  }
}
function toggleAngle(angle: string) {
  const i = incSelected.value.indexOf(angle);
  if (i >= 0) incSelected.value.splice(i, 1);
  else incSelected.value.push(angle);
}
async function saveIncrement() {
  incSaving.value = true;
  incMsg.value = '';
  try {
    applyIncrementState(
      await saveIncrementSelection(projectId, {
        selectedAngles: incSelected.value,
        supplements: incSupplements.value,
      }),
    );
    incMsg.value = '已保存。接下来生成初稿会自动带上这些信息。';
    incMsgType.value = 'ok';
  } catch (e) {
    incMsg.value = `保存失败：${(e as Error).message}`;
    incMsgType.value = 'err';
  } finally {
    incSaving.value = false;
  }
}
/** 流水线步骤：滚动定位到对应区块并短暂高亮。 */
function scrollToStep(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.classList.remove('step-flash');
  void (el as HTMLElement).offsetWidth;
  el.classList.add('step-flash');
  window.setTimeout(() => el.classList.remove('step-flash'), 1400);
}
/** 流水线第 4 步：切到编辑模式、展开排版模板库并定位到工具栏。 */
function goFormat() {
  mode.value = 'edit';
  showTemplates.value = true;
  nextTick(() => scrollToStep('step-gen'));
}
function formatTags(tags: unknown): string {
  if (Array.isArray(tags)) return (tags as unknown[]).join('、');
  if (typeof tags === 'string' && tags) return tags;
  return '—';
}
function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function versionSourceLabel(source: string): string {
  const map: Record<string, string> = {
    manual: '人工保存',
    draft: 'AI 初稿',
    continue: '续写',
    rewrite: '改写',
    compress: '压缩',
    expand: '扩写',
    polish: '润色',
    detect: '检测',
  };
  return map[source] ?? source ?? '未知';
}
function isStaging(v: ContentVersionItem): boolean {
  return !!v.source && v.source !== 'manual';
}
function stageLabel(stage: string): string {
  const map: Record<string, string> = {
    draft: '初稿',
    continue: '续写',
    rewrite: '改写',
    compress: '压缩',
    expand: '扩写',
  };
  return map[stage] ?? stage ?? '未知';
}
function runStatusClass(status: string): string {
  switch (status) {
    case 'running':
      return 'st-running';
    case 'success':
      return 'st-ok';
    case 'failed':
      return 'st-err';
    case 'queued':
      return 'st-idle';
    default:
      return 'st-warn';
  }
}
function serviceLabel(service: string): string {
  const map: Record<string, string> = {
    zhuque: '朱雀检测',
    llm: 'LLM 基准检测',
    unavailable: '未配置',
  };
  return map[service] ?? service ?? '未知';
}
function decisionLabel(decision: TextReviewDecision): string {
  const map: Record<TextReviewDecision, string> = {
    accepted: '采纳',
    ignored: '忽略',
    flagged: '标红',
  };
  return map[decision] ?? decision;
}

// ============ 排版工具栏 / 模板库 / 一键复制 ============

const TPL_STORAGE_KEY = 'media-workbench.format-templates.v1';
const editorRef = ref<HTMLTextAreaElement | null>(null);
const showTemplates = ref(false);
const tplScope = ref<'all' | 'account'>('all');
const customTemplates = ref<FormatTemplate[]>([]);
const newTplName = ref('');
const newTplScope = ref('global');
const editorMsg = ref('');
const editorMsgType = ref<'ok' | 'err' | ''>('');

const currentAccountName = computed(() => ctx.value?.account?.name || '');
const visibleTemplates = computed(() => {
  const customs = customTemplates.value.filter(
    (t) =>
      tplScope.value === 'all' ||
      t.scope === 'global' ||
      t.scope === currentAccountName.value,
  );
  return [...BUILTIN_TEMPLATES, ...customs];
});

function loadCustomTemplates() {
  try {
    customTemplates.value = normalizeCustomTemplates(
      JSON.parse(localStorage.getItem(TPL_STORAGE_KEY) || '[]'),
    );
  } catch {
    customTemplates.value = [];
  }
}
function persistTemplates() {
  try {
    localStorage.setItem(TPL_STORAGE_KEY, JSON.stringify(customTemplates.value));
  } catch {
    editorMsgType.value = 'err';
    editorMsg.value = '模板已加入当前页面，但浏览器存储不可用，刷新后可能丢失';
  }
}

function templateVars(): Record<string, string> {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    title: ctx.value?.title?.text || detail.value?.selectedTitle?.text || '（标题）',
    topic: ctx.value?.topic?.title || '（选题）',
    account: currentAccountName.value || '本账号',
    date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
  };
}
function templateSample(t: FormatTemplate): string {
  const s = resolveTemplate(t.body, templateVars()).replace(/\n{2,}/g, '\n').slice(0, 140);
  return s + (s.length >= 140 ? '…' : '');
}

/** 写回编辑器并恢复选区；程序化写值不经过 @input，自动保存由这里显式调度。 */
function writeEditor(text: string, start: number, end: number) {
  editorContent.value = text;
  scheduleSave();
  void nextTick(() => {
    const ta = editorRef.value;
    if (!ta) return;
    ta.focus();
    try {
      ta.setSelectionRange(start, end);
    } catch {
      /* 浏览器限制时忽略，内容本身已写入 */
    }
  });
}

function mdCommand(cmd: MdCommand) {
  mode.value = 'edit';
  const ta = editorRef.value;
  const len = editorContent.value.length;
  const result = applyMdCommand(
    editorContent.value,
    ta?.selectionStart ?? len,
    ta?.selectionEnd ?? len,
    cmd,
  );
  writeEditor(result.text, result.start, result.end);
}

function onEditorKeydown(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey)) return;
  const key = e.key.toLowerCase();
  if (key === 'b') {
    e.preventDefault();
    mdCommand('bold');
  } else if (key === 'i') {
    e.preventDefault();
    mdCommand('italic');
  } else if (key === 'k') {
    e.preventDefault();
    mdCommand('link');
  }
}

function applyTemplate(t: FormatTemplate, applyMode: 'wrap' | 'insert') {
  if (
    applyMode === 'wrap' &&
    editorContent.value.trim() &&
    !window.confirm('将用模板包住当前正文（原文会保留在模板正文区），确定继续？')
  ) {
    return;
  }
  const body = composeTemplate(t.body, editorContent.value, templateVars(), applyMode);
  if (applyMode === 'wrap') {
    writeEditor(body, 0, Math.min(body.length, 120));
    editorMsgType.value = 'ok';
    editorMsg.value = `已套用「${t.name}」，原正文保留在模板正文区；确认后点「保存版本」固化。`;
    return;
  }
  const ta = editorRef.value;
  const len = editorContent.value.length;
  const r = insertBlock(
    editorContent.value,
    ta?.selectionStart ?? len,
    ta?.selectionEnd ?? len,
    body,
  );
  const marker = '（在这里写正文）';
  const idx = r.text.indexOf(marker, r.start);
  writeEditor(
    r.text,
    idx >= 0 ? idx : r.start,
    idx >= 0 ? idx + marker.length : r.end,
  );
  editorMsgType.value = 'ok';
  editorMsg.value = `已在光标处插入「${t.name}」排版骨架，正文占位已选中，直接输入即可。`;
}

function saveCurrentAsTemplate() {
  const name = newTplName.value.trim();
  if (!name) {
    editorMsgType.value = 'err';
    editorMsg.value = '请先填写模板名称';
    return;
  }
  if (!editorContent.value.trim()) {
    editorMsgType.value = 'err';
    editorMsg.value = '当前正文为空，无法存为模板';
    return;
  }
  const tpl: FormatTemplate = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.slice(0, 40),
    desc: '由当前正文保存的自定义排版模板',
    body: editorContent.value.slice(0, 20000),
    builtin: false,
    scope: newTplScope.value === 'global' ? 'global' : currentAccountName.value || 'global',
  };
  customTemplates.value = [tpl, ...customTemplates.value];
  persistTemplates();
  newTplName.value = '';
  editorMsgType.value = 'ok';
  editorMsg.value = `已保存模板「${tpl.name}」（${tpl.scope === 'global' ? '全局可用' : '仅 ' + tpl.scope + ' 可用'}）。`;
}
function deleteTemplate(t: FormatTemplate) {
  if (!window.confirm(`删除自定义模板「${t.name}」？此操作不可恢复。`)) return;
  customTemplates.value = customTemplates.value.filter((x) => x.id !== t.id);
  persistTemplates();
  editorMsgType.value = 'ok';
  editorMsg.value = `已删除模板「${t.name}」。`;
}

/** 一键复制：MD 源码 / 带样式富文本（可直接粘公众号）/ 去记号纯文本。 */
async function copyEditor(kind: 'markdown' | 'rich' | 'plain') {
  const text = editorContent.value;
  if (!text.trim()) {
    editorMsgType.value = 'err';
    editorMsg.value = '正文为空，没有可复制的内容';
    return;
  }
  try {
    if (kind === 'rich' && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
      const html = richHtmlForClipboard(previewHtml.value);
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' }),
        }),
      ]);
    } else {
      await navigator.clipboard.writeText(kind === 'plain' ? markdownToPlain(text) : text);
    }
    editorMsgType.value = 'ok';
    editorMsg.value =
      kind === 'rich'
        ? '已复制带样式的富文本，可直接粘贴到公众号 / 邮箱等富文本编辑器'
        : kind === 'plain'
          ? `已复制纯文本（${markdownToPlain(text).length} 字）`
          : `已复制 Markdown 源码（${text.length} 字）`;
  } catch {
    editorMsgType.value = 'err';
    editorMsg.value = '剪贴板不可用（浏览器可能限制了权限），请手动选择正文复制';
  }
}

// 编辑器输入（程序化赋值不会触发 @input，避免初始化/恢复时误触发自动保存）
function onInput(e: Event) {
  editorContent.value = (e.target as HTMLTextAreaElement).value;
  scheduleSave();
}
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(doAutoSave, 2000);
}
async function doAutoSave() {
  saveStatus.value = 'saving';
  try {
    await updateContentProject(projectId, { workingContent: editorContent.value });
    saveStatus.value = 'saved';
    lastSavedAt.value = new Date();
  } catch (e) {
    saveStatus.value = 'error';
    error.value = (e as Error).message;
  }
}

async function saveVersion() {
  error.value = '';
  busy.value = true;
  try {
    const v = await saveContentVersion(projectId, {
      content: editorContent.value,
      note: versionNote.value || undefined,
      source: 'manual',
    });
    versions.value = [v, ...versions.value.filter((x) => x.id !== v.id)];
    if (detail.value) detail.value.currentVersionId = v.id;
    versionNote.value = '';
    await doAutoSave(); // 同步 workingContent 为刚保存内容（幂等）
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

async function restore(v: ContentVersionItem) {
  error.value = '';
  busy.value = true;
  try {
    const restored = await restoreContentVersion(projectId, v.id);
    editorContent.value = restored.content; // 不触发 input：workingContent 已由接口还原
    if (detail.value) detail.value.currentVersionId = restored.id;
    versions.value = await listContentVersions(projectId);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

/** 采纳 staging 版本（设当前 + 还原缓冲），并刷新生成记录。 */
async function adopt(v: ContentVersionItem) {
  error.value = '';
  busy.value = true;
  try {
    const adopted = await adoptContentVersion(projectId, v.id);
    editorContent.value = adopted.content;
    if (detail.value) detail.value.currentVersionId = adopted.id;
    versions.value = await listContentVersions(projectId);
    genRuns.value = await listGenerationRuns(projectId);
    if (lastStagingVersion.value?.id === v.id) lastStagingVersion.value = null;
    genMsgType.value = 'ok';
    genMsg.value = `已采纳 v${adopted.versionNo}，正文已写入编辑器。可继续编辑后点「保存版本」固化。`;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

/** 放弃 staging 版本（硬删），从列表移除。 */
async function discard(v: ContentVersionItem) {
  error.value = '';
  busy.value = true;
  try {
    await discardContentVersion(projectId, v.id);
    versions.value = versions.value.filter((x) => x.id !== v.id);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

/** 环境自检：是否有启用的 LLM 供应商（只读，不暴露密钥）。失败时静默，不阻断生成。 */
async function loadAiEnv() {
  try {
    const { providers } = await fetchProviders();
    const enabled = providers.filter((p) => p.enabled && p.apiKeyConfigured);
    aiEnv.value = {
      llmConfigured: enabled.length > 0,
      queueReady: true, // 队列就绪无法只读探测，按「可入队」处理；实际卡住由轮询提示
      model: enabled[0]?.model || '',
    };
  } catch {
    aiEnv.value = { llmConfigured: false, queueReady: false, model: '' };
  }
}

function stopGenPoll() {
  if (genPollTimer) {
    clearInterval(genPollTimer);
    genPollTimer = null;
  }
}

/** 触发生成并轮询结果：成功提示采纳待采纳版本，失败显示后端真实错误。 */
async function gen(stage: ProjectStage) {
  error.value = '';
  genMsg.value = '';
  genMsgType.value = '';
  genStage.value = stage;
  genBusy.value = true;
  lastStagingVersion.value = null;
  stopGenPoll();
  const before = new Set(genRuns.value.map((r) => r.id));
  try {
    const r = await triggerProjectGeneration(projectId, stage);
    lastTask.value = r;
    genRuns.value = await listGenerationRuns(projectId);
    genMsg.value = r.dispatched
      ? `已提交「${stageLabel(stage)}」任务，等待 AI 生成…`
      : `已提交「${stageLabel(stage)}」任务（队列未就绪，排队中）…`;
    // 轮询：最多 ~60 次 × 2s ≈ 2 分钟，覆盖真实 LLM 生成耗时
    pollTicks = 0;
    genPollTimer = setInterval(async () => {
      pollTicks += 1;
      try {
        const runs = await listGenerationRuns(projectId);
        const fresh = runs.find((run) => !before.has(run.id));
        if (fresh) {
          if (fresh.status === 'success') {
            stopGenPoll();
            genBusy.value = false;
            genRuns.value = runs;
            versions.value = await listContentVersions(projectId);
            const staged = fresh.outputVersionId
              ? versions.value.find((v) => v.id === fresh.outputVersionId) ?? null
              : null;
            lastStagingVersion.value = staged;
            const vNo = staged?.versionNo ?? fresh.outputVersion?.versionNo;
            genMsgType.value = 'ok';
            genMsg.value = `✓「${stageLabel(stage)}」已生成${vNo ? ` v${vNo}` : ''}（待采纳版本）。点下方「立即采纳」写入编辑器，或到版本历史自行处理。`;
            return;
          }
          if (fresh.status === 'failed') {
            stopGenPoll();
            genBusy.value = false;
            genRuns.value = runs;
            genMsgType.value = 'err';
            genMsg.value = `生成失败：${fresh.error || '未知错误'}。请检查「系统设置 → AI 与模型」的模型配置与配额。`;
            return;
          }
        }
        genRuns.value = runs;
        if (pollTicks >= 60) {
          stopGenPoll();
          genBusy.value = false;
          genMsgType.value = 'err';
          genMsg.value = '生成任务耗时较长，仍未完成。可在下方「生成运行记录」查看状态，或稍后刷新页面。';
        }
      } catch {
        /* 轮询单次失败不中断，下一轮重试 */
      }
    }, 2000);
  } catch (e) {
    stopGenPoll();
    genBusy.value = false;
    genMsgType.value = 'err';
    genMsg.value = `提交生成失败：${(e as Error).message}`;
  }
}

async function loadAll() {
  error.value = '';
  loading.value = true;
  try {
    const [d, c, v, g, r, tr] = await Promise.all([
      getContentProject(projectId),
      getContentProjectContext(projectId),
      listContentVersions(projectId),
      listGenerationRuns(projectId),
      getContentProjectReview(projectId),
      listTextReviews(projectId),
    ]);
    detail.value = d;
    ctx.value = c;
    editorContent.value = d.workingContent ?? '';
    aiGenerated.value = d.aiGenerated ?? true;
    aiDeclaration.value = d.aiDeclaration ?? '';
    publishAt.value = isoToLocalInput(d.publishedAt);
    publishUrl.value = d.externalUrl ?? '';
    publishNote.value = d.publishNote ?? '';
    declSaved.value = false;
    versions.value = v;
    genRuns.value = g;
    review.value = r;
    textReviews.value = tr;
    saveStatus.value = d.workingContent ? 'saved' : 'idle';
    // T3.9 加载发布状态（media_id / 链接 / 定时 / 错误）
    await refreshPublishState();
    // T3.11 进入创作/修改阶段时自动跑一次合规预审，提前标红风险词
    if (d.status === 'CREATING' || d.status === 'NEEDS_REVISION') {
      await loadCompliance();
    }
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}

// ============ T3.11 合规预审（广告法极限词/敏感词，送审前自动标红硬卡点）============

/** 运行合规预审（对当前生效版本正文扫描）。 */
async function loadCompliance() {
  complianceMsg.value = '';
  complianceBusy.value = true;
  try {
    compliance.value = await checkCompliance(projectId);
  } catch (e) {
    // 无令牌/未就绪时静默（不阻断主流程）；DB 待环境时后端会返回错误，这里仅记录
    complianceMsg.value = (e as Error).message;
  } finally {
    complianceBusy.value = false;
  }
}

/** 是否存在阻断级风险词（硬卡点）。 */
const hasBlockingRisk = computed(() => (compliance.value?.blockingCount ?? 0) > 0);

// T3.9 发布状态徽标配色
const publishStatusClass = computed(() => {
  const s = publishState.value?.publishStatus;
  if (s === 'PUBLISHED') return 'badge-ok';
  if (s === 'FAILED') return 'badge-err';
  if (s === 'SCHEDULED') return 'badge-warn';
  return '';
});

// ============ T3.7 朱雀检测 / 第三方润色 ============

/** 检测当前版本（TEXT_DETECT，绑定版本不改文）。 */
async function doDetect() {
  error.value = '';
  detectMsg.value = '';
  const versionId = detail.value?.currentVersionId;
  if (!versionId) {
    error.value = '请先保存至少一个版本再检测';
    return;
  }
  busy.value = true;
  try {
    const r = await detectVersion(projectId, versionId);
    detectMsg.value = `已提交检测任务，等待 AI 检测…`;
    textReviews.value = await listTextReviews(projectId);
    if (!r.dispatched) detectMsg.value = '任务队列未就绪，任务已排队，等待 Worker 处理…';
    if (r.dispatched) {
      // 轮询任务结果：成功刷新检测记录并高亮结论，失败透传真实错误（不再静默）。
      pollBgTask(r.taskId, '检测', async () => {
        textReviews.value = await listTextReviews(projectId);
      }, detectMsg);
    } else {
      busy.value = false;
    }
  } catch (e) {
    busy.value = false;
    error.value = (e as Error).message;
  }
}

/** 记录对某条检测结果的决策（标记采纳 / 标红存疑 / 忽略）。 */
async function decideReview(r: TextReviewRunItem, decision: TextReviewDecision) {
  error.value = '';
  busy.value = true;
  try {
    const updated = await decideTextReview(projectId, r.id, decision);
    textReviews.value = textReviews.value.map((x) => (x.id === updated.id ? updated : x));
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

/** 触发生成润色（TEXT_POLISH，原稿不变，结果写 polish 待采纳版本）。 */
async function doPolish() {
  error.value = '';
  polishMsg.value = '';
  busy.value = true;
  try {
    const r = await polishProject(projectId, { tone: polishTone.value.trim() || undefined });
    polishMsg.value = '已提交润色任务，等待 AI 处理…（分段润色较长正文，稍候）';
    if (!r.dispatched) {
      polishMsg.value = '任务队列未就绪，任务已排队，等待 Worker 处理…';
      busy.value = false;
      return;
    }
    // 轮询任务结果：成功刷新版本列表露出 polish 待采纳版本，失败透传真实错误。
    pollBgTask(r.taskId, '润色', async () => {
      versions.value = await listContentVersions(projectId);
    }, polishMsg);
  } catch (e) {
    busy.value = false;
    error.value = (e as Error).message;
  }
}

// ============ T3.6 审核状态机操作 ============

/** 切换某清单项勾选状态（仅改本地，需点「保存清单」才落库）。 */
function toggleChecklist(item: ReviewChecklistItem) {
  item.checked = !item.checked;
}
/** 保存审核清单（整体替换，白名单校验在服务端）。 */
async function saveChecklist() {
  if (!review.value) return;
  error.value = '';
  reviewMsg.value = '';
  busy.value = true;
  try {
    review.value = await updateReviewChecklist(
      projectId,
      (review.value.checklist as ReviewChecklistItem[]).map((it) => ({ ...it })),
    );
    reviewMsg.value = '审核清单已保存';
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function onReviewError(e: unknown) {
  error.value = (e as Error).message;
}
async function doSubmit() {
  error.value = '';
  reviewMsg.value = '';
  // T3.11 客户端预校验：先跑合规预审，存在阻断级风险词且未显式覆盖则拦截（服务端仍是权威硬卡点）
  if (!complianceOverride.value) {
    try {
      compliance.value = await checkCompliance(projectId);
    } catch {
      /* 预审失败不阻断提交，交由服务端裁决 */
    }
    if ((compliance.value?.blockingCount ?? 0) > 0) {
      error.value = '送审被合规预审拦截：存在阻断级风险词（极限词/违禁词）。请修改正文后重试，或确认风险后点击「覆盖提交」。';
      complianceMsg.value = '';
      return;
    }
  }
  busy.value = true;
  try {
    const d = await submitForReview(projectId, { overrideCompliance: complianceOverride.value });
    if (detail.value) detail.value.status = d.status;
    review.value = await getContentProjectReview(projectId);
    reviewMsg.value = '已提交审核（待审核）';
    complianceOverride.value = false;
  } catch (e) {
    onReviewError(e);
  } finally {
    busy.value = false;
  }
}

/** T3.11 覆盖提交：确认已知合规风险后强制送审（后端仍记录预审结果备查）。 */
async function doSubmitOverride() {
  complianceOverride.value = true;
  await doSubmit();
}
async function doSendBack() {
  error.value = '';
  reviewMsg.value = '';
  if (!reviewComment.value.trim()) {
    error.value = '请先填写退回修改意见';
    return;
  }
  busy.value = true;
  try {
    const d = await sendBackForRevision(projectId, reviewComment.value.trim());
    if (detail.value) detail.value.status = d.status;
    review.value = await getContentProjectReview(projectId);
    reviewComment.value = '';
    reviewMsg.value = '已退回修改';
  } catch (e) {
    onReviewError(e);
  } finally {
    busy.value = false;
  }
}
async function doApprove() {
  error.value = '';
  reviewMsg.value = '';
  busy.value = true;
  try {
    const d = await approveReview(projectId);
    if (detail.value) detail.value.status = d.status;
    review.value = await getContentProjectReview(projectId);
    reviewMsg.value = '审核通过（已审核）';
  } catch (e) {
    onReviewError(e);
  } finally {
    busy.value = false;
  }
}

// ============ T3.8 复制/导出 + 发布信息录入 + AI 生成标识声明入口 ============

/** ISO(UTC) → 本地 datetime-local 字符串（YYYY-MM-DDTHH:mm）。 */
function isoToLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
/** 本地 datetime-local 字符串 → ISO；空串回 null。 */
function localInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** 保存 AI 生成标识声明（合规 §12）。 */
async function saveDeclaration() {
  error.value = '';
  declSaved.value = false;
  busy.value = true;
  try {
    const d = await updateContentProject(projectId, {
      aiGenerated: aiGenerated.value,
      aiDeclaration: aiDeclaration.value.trim(),
    });
    if (detail.value) {
      detail.value.aiGenerated = d.aiGenerated;
      detail.value.aiDeclaration = d.aiDeclaration;
    }
    declSaved.value = true;
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}

/** 拉取导出 Markdown 内容（供复制/下载共用）。 */
async function loadExport(): Promise<{ filename: string; content: string } | null> {
  exportMsg.value = '';
  try {
    return await exportContentProject(projectId);
  } catch (e) {
    exportMsg.value = '导出失败：' + (e as Error).message;
    return null;
  }
}

/** 复制 Markdown 纯文本到剪贴板。 */
async function copyMarkdown() {
  const r = await loadExport();
  if (!r) return;
  try {
    await navigator.clipboard.writeText(r.content);
    exportMsg.value = `已复制 Markdown 到剪贴板（${r.content.length} 字符）`;
  } catch {
    exportMsg.value = '剪贴板不可用，请改用「下载 .md」';
  }
}

/** 下载为 .md 文件。 */
async function downloadMarkdown() {
  const r = await loadExport();
  if (!r) return;
  const blob = new Blob([r.content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = r.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  exportMsg.value = `已下载 ${r.filename}`;
}

/** 记录发布信息（APPROVED → PUBLISHED + publishedAt/externalUrl/publishNote）。 */
async function doRecordPublication() {
  error.value = '';
  publishMsg.value = '';
  publishBusy.value = true;
  try {
    const payload: { publishedAt?: string; externalUrl?: string; publishNote?: string } = {};
    const iso = localInputToIso(publishAt.value);
    if (iso) payload.publishedAt = iso;
    if (publishUrl.value.trim()) payload.externalUrl = publishUrl.value.trim();
    if (publishNote.value.trim()) payload.publishNote = publishNote.value.trim();
    const d = await recordPublication(projectId, payload);
    if (detail.value) {
      detail.value.status = d.status;
      detail.value.publishedAt = d.publishedAt;
      detail.value.externalUrl = d.externalUrl;
      detail.value.publishNote = d.publishNote;
    }
    publishMsg.value = `已记录发布信息（状态 → ${d.status}）`;
  } catch (e) {
    publishMsg.value = (e as Error).message;
  } finally {
    publishBusy.value = false;
  }
}

onMounted(() => {
  loadCustomTemplates();
  void loadAll();
  void loadAiEnv();
  void loadIncrement();
  void loadInsightAssets();
});
onUnmounted(() => {
  stopGenPoll();
  stopBgTaskPoll();
});

// ============ T3.9 公众号发布执行 ============

/** 读取当前发布状态（同步 media_id / 链接 / 定时 / 错误）。 */
async function refreshPublishState() {
  try {
    publishState.value = await getWeChatPublishState(projectId);
  } catch (e) {
    // 非阻断：状态读取失败不打断编辑
    publishState.value = null;
  }
}

/** 同步草稿箱（add_draft）。 */
async function doSyncDraft() {
  wechatMsg.value = '';
  wechatBusy.value = true;
  try {
    const d = await syncWeChatDraft(projectId);
    if (detail.value) Object.assign(detail.value, d);
    await refreshPublishState();
    wechatMsg.value = `已同步草稿箱（media_id=${d.externalMediaId ?? ''}）`;
  } catch (e) {
    wechatMsg.value = (e as Error).message;
  } finally {
    wechatBusy.value = false;
  }
}

/** 正式发布（freepublish），回写文章链接。 */
async function doSubmitPublish() {
  wechatMsg.value = '';
  wechatBusy.value = true;
  try {
    const d = await submitWeChatPublish(projectId);
    if (detail.value) Object.assign(detail.value, d);
    await refreshPublishState();
    wechatMsg.value =
      d.publishStatus === 'PUBLISHED'
        ? `已发布：${d.externalUrl ?? ''}`
        : '已提交发布，正在生效中，可稍后刷新状态';
  } catch (e) {
    wechatMsg.value = (e as Error).message;
  } finally {
    wechatBusy.value = false;
  }
}

/** 群发（可定时）。 */
async function doMassPublish() {
  wechatMsg.value = '';
  wechatBusy.value = true;
  try {
    const payload: { scheduleTime?: string } = {};
    if (massSchedule.value.trim()) payload.scheduleTime = massSchedule.value.trim();
    const d = await massWeChatPublish(projectId, payload);
    if (detail.value) Object.assign(detail.value, d);
    await refreshPublishState();
    wechatMsg.value =
      d.publishStatus === 'SCHEDULED'
        ? `已登记定时群发（${massSchedule.value}）`
        : '已提交群发';
  } catch (e) {
    wechatMsg.value = (e as Error).message;
  } finally {
    wechatBusy.value = false;
  }
}

</script>

<style scoped>
.ct {
  padding: 8px 0;
}
.topbar {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 12px;
}

/* ===== 创作流水线步骤条：把「生成→润色→检测→排版→发布」串成一条可见主线 ===== */
.pipeline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 14px;
  margin-bottom: 14px;
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: var(--shadow);
}
.pipeline-label {
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  margin-right: 6px;
  letter-spacing: 0.5px;
}
.pipe-step {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px 5px 6px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--bg-soft);
  color: var(--text);
  font-size: 13px;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}
.pipe-step:hover {
  background: var(--brand-soft);
  border-color: var(--brand);
}
.pipe-step i {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  background: var(--brand);
  color: var(--brand-ink);
  font-size: 11px;
  font-style: normal;
  font-weight: 700;
}
.pipe-step.pipe-done i {
  background: var(--ok, #1d9e75);
  color: #fff;
}
.pipe-arrow {
  color: var(--border-strong);
  font-size: 18px;
  line-height: 1;
}
.step-no {
  font-size: 11px;
  font-weight: 600;
  color: var(--brand);
  background: var(--brand-soft);
  border-radius: 999px;
  padding: 2px 9px;
  margin-left: 6px;
  vertical-align: middle;
}

/* ===== 折叠卡片：高级/调试信息默认收起，避免首屏信息过载 ===== */
.fold-card {
  padding: 0;
}
.fold-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  cursor: pointer;
  font-weight: 600;
  font-size: 14px;
  color: var(--text);
  list-style: none;
  user-select: none;
}
.fold-summary::-webkit-details-marker {
  display: none;
}
.fold-caret {
  color: var(--muted);
  transition: transform 0.15s;
  display: inline-block;
}
details[open] > .fold-summary .fold-caret {
  transform: rotate(90deg);
}
.fold-card[open] .fold-summary,
details[open] > .fold-summary {
  border-bottom: 1px solid var(--border);
}
.fold-hint {
  font-size: 12px;
  font-weight: 400;
  color: var(--muted);
}
.fold-count {
  font-size: 11px;
  color: var(--brand);
  background: var(--brand-soft);
  border-radius: 999px;
  padding: 1px 7px;
}
.fold-card > ul,
.fold-card > p,
.fold-card > div {
  margin: 12px 16px;
}
.ctx-more {
  margin-top: 8px;
  border-top: 1px dashed var(--border);
  padding-top: 8px;
}
.ctx-more summary {
  cursor: pointer;
  font-size: 12px;
  color: var(--muted);
  list-style: none;
  user-select: none;
}
.ctx-more summary::-webkit-details-marker {
  display: none;
}
.ctx-more summary::before {
  content: '▸ ';
  color: var(--muted);
}
.ctx-more[open] summary::before {
  content: '▾ ';
}
.polish-block {
  margin-bottom: 10px;
}
.step-flash {
  animation: stepFlash 1.4s ease-out;
}
@keyframes stepFlash {
  0%,
  30% {
    box-shadow: 0 0 0 3px var(--brand-soft), var(--shadow);
  }
  100% {
    box-shadow: var(--shadow);
  }
}
.title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}
.layout {
  display: flex;
  gap: 16px;
  align-items: flex-start;
}
.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.sidebar {
  width: 360px;
  flex: 0 0 360px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
@media (max-width: 900px) {
  .layout {
    flex-direction: column;
  }
  .sidebar {
    width: 100%;
    flex: 1 1 auto;
  }
}

.card {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 16px;
}
.sub-title {
  margin: 0 0 10px;
  font-size: 14px;
}
.hint {
  color: var(--muted);
  font-size: 12px;
  margin: 4px 0 10px;
  line-height: 1.6;
}
.message {
  font-size: 13px;
  margin: 8px 0;
}
.message.err {
  color: var(--warn);
}
.message.warn {
  color: #b45309;
  background: #fffbeb;
  border: 1px solid #fde68a;
  border-radius: var(--radius);
  padding: 6px 10px;
}

/* ===== T3.11 合规预审 ===== */
.compliance {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
  margin: 8px 0 4px;
  background: #fcfcfd;
}
.compliance-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}
.compliance-banner {
  font-size: 13px;
  padding: 6px 10px;
  border-radius: var(--radius);
  margin-bottom: 8px;
}
.compliance-banner.ok {
  color: #047857;
  background: #ecfdf5;
  border: 1px solid #a7f3d0;
}
.compliance-banner.blocked {
  color: #b91c1c;
  background: #fef2f2;
  border: 1px solid #fecaca;
}
.compliance-preview {
  font-size: 13px;
  line-height: 1.7;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 8px 10px;
  margin-bottom: 8px;
  white-space: pre-wrap;
  word-break: break-word;
}
.compliance-preview .seg.hit-block {
  color: #b91c1c;
  background: #fee2e2;
  border-radius: 3px;
  padding: 0 2px;
  font-weight: 600;
}
.compliance-preview .seg.hit-warn {
  color: #b45309;
  background: #fef3c7;
  border-radius: 3px;
  padding: 0 2px;
}
.compliance-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.compliance-list li {
  font-size: 12px;
  border-bottom: 1px dashed var(--border);
  padding-bottom: 6px;
  line-height: 1.5;
}
.compliance-list li.blocking .tag {
  background: #fee2e2;
  color: #b91c1c;
}
.compliance-list li.warning .tag {
  background: #fef3c7;
  color: #b45309;
}
.compliance-list .tag {
  display: inline-block;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 8px;
  margin-right: 6px;
}
.compliance-list .cat {
  color: var(--muted);
  margin: 0 6px;
}
.compliance-list .sug {
  color: var(--muted);
  display: block;
}
.ph {
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  padding: 28px;
  text-align: center;
  color: var(--muted);
  background: #fafbfc;
}

/* 编辑器 */
.editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.editor-head-right {
  display: flex;
  align-items: center;
  gap: 12px;
}
.save-state {
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--border);
}
.st-idle {
  color: var(--muted);
}
.st-saving {
  color: var(--brand);
  border-color: var(--brand);
}
.st-saved {
  color: var(--ok);
  border-color: #b7e0cd;
  background: #eef8f3;
}
.st-error {
  color: var(--warn);
  border-color: #f1c0c0;
  background: #fdf0f0;
}
.seg {
  display: inline-flex;
  border: 1px solid var(--border);
  border-radius: 6px;
  overflow: hidden;
}
.seg-btn {
  border: none;
  background: #fff;
  color: var(--text);
  padding: 5px 12px;
  cursor: pointer;
  font-size: 13px;
}
.seg-btn.on {
  background: var(--brand);
  color: #fff;
}
.editor {
  width: 100%;
  min-height: 320px;
  resize: vertical;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 13px;
  line-height: 1.7;
  background: #fff;
  color: var(--text);
}
.preview {
  min-height: 320px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px 16px;
  background: #fff;
  overflow: auto;
}
.editor-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  flex-wrap: wrap;
}
.note-input {
  flex: 1;
  min-width: 160px;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 13px;
  background: #fff;
  color: var(--text);
}

/* 版本历史 */
.ver-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ver-item {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 4px 12px;
  align-items: center;
}
.ver-item.current {
  border-color: var(--brand);
  background: #f3f8ff;
}
.ver-main {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ver-no {
  font-weight: 700;
  font-size: 14px;
}
.ver-src {
  font-size: 12px;
  color: var(--muted);
}
.ver-badge {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--brand);
  color: #fff;
}
.ver-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--muted);
  grid-column: 1 / 2;
}
.ver-note {
  color: var(--text);
}
.ver-actions {
  grid-column: 2 / 3;
  grid-row: 1 / 3;
  align-self: center;
  display: flex;
  gap: 6px;
}
.ver-item.staging {
  border-color: #f0c14b;
  background: #fffaf0;
}
.ver-staging {
  background: #f0c14b;
  color: #5a3d00;
}

/* 生成运行记录 */
.run-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.run-item {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
}
.run-main {
  display: flex;
  align-items: center;
  gap: 8px;
}
.run-stage {
  font-weight: 700;
  font-size: 14px;
}
.run-status {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--border);
}
.run-status.st-idle {
  color: var(--muted);
}
.run-status.st-running {
  color: var(--brand);
  border-color: var(--brand);
}
.run-status.st-ok {
  color: var(--ok);
  border-color: #b7e0cd;
  background: #eef8f3;
}
.run-status.st-err {
  color: var(--warn);
  border-color: #f1c0c0;
  background: #fdf0f0;
}
.run-status.st-warn {
  color: #a86a00;
  border-color: #f0c14b;
  background: #fffaf0;
}
.run-out {
  font-size: 12px;
  color: var(--brand);
}
.run-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--muted);
  margin-top: 4px;
}
.run-err {
  font-size: 12px;
  color: var(--warn);
  margin-top: 4px;
  word-break: break-all;
}

/* 审核状态机（T3.6） */
.review-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}
.review-badge {
  font-size: 12px;
  padding: 2px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: #f1f3f5;
  color: var(--muted);
}
.review-badge.st-review {
  background: #fffaf0;
  border-color: #f0c14b;
  color: #a86a00;
}
.review-badge.st-revision {
  background: #fdf0f0;
  border-color: #f1c0c0;
  color: var(--warn);
}
.review-badge.st-approved {
  background: #eef8f3;
  border-color: #b7e0cd;
  color: var(--ok);
}
.review-badge.st-creating {
  background: #eef3ff;
  border-color: #b9cdf5;
  color: var(--brand);
}
.chk-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 8px 0 10px;
}
.chk-item {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 10px;
  align-items: center;
  padding: 8px 10px;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
}
.chk-item input[type='checkbox'] {
  width: 16px;
  height: 16px;
  cursor: pointer;
}
.chk-label {
  font-size: 13px;
}
.chk-note {
  grid-column: 2 / 3;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 5px 8px;
  font-size: 12px;
  background: #fff;
  color: var(--text);
}
.review-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 10px;
}
.review-textarea {
  flex: 1;
  min-width: 180px;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 13px;
  background: #fff;
  color: var(--text);
  resize: vertical;
  min-height: 38px;
}
.review-comment {
  font-size: 12px;
  color: var(--warn);
  background: #fdf0f0;
  border: 1px solid #f1c0c0;
  border-radius: 6px;
  padding: 8px 10px;
  margin: 10px 0 0;
}
.review-ok {
  font-size: 13px;
  color: var(--ok);
  margin: 0;
}

/* 上下文面板 */
.ctx-note {
  margin-bottom: 12px;
}
.ctx-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 6px;
}
.origin-legend {
  display: block;
  margin-top: 6px;
  color: var(--muted);
  font-size: 11px;
}
.origin-tag {
  display: inline-block;
  font-size: 10px;
  line-height: 1;
  padding: 2px 6px;
  border-radius: 6px;
  margin-left: 4px;
  vertical-align: middle;
  font-weight: 600;
}
.origin-tag.frozen {
  color: #9a6700;
  background: #fef3c7;
  border: 1px solid #fde68a;
}
.origin-tag.live {
  color: #1d4ed8;
  background: #e0ecff;
  border: 1px solid #b9cdf5;
}
.ctx-item {
  padding: 10px 0;
  border-top: 1px solid var(--border);
}
.ctx-item:first-of-type {
  border-top: none;
}
.ctx-k {
  font-size: 12px;
  color: var(--muted);
  margin-bottom: 4px;
}
.ctx-v {
  font-size: 14px;
  font-weight: 600;
  word-break: break-word;
}
.ctx-sub {
  font-size: 12px;
  color: var(--muted);
  margin-top: 2px;
}
.ctx-summary {
  font-size: 12px;
  color: var(--text);
  margin-top: 6px;
  max-height: 120px;
  overflow: auto;
  background: #f7f8fa;
  border-radius: 6px;
  padding: 8px;
  white-space: pre-wrap;
  word-break: break-word;
}
.ctx-pre {
  font-size: 12px;
  margin: 4px 0 0;
  max-height: 200px;
  overflow: auto;
  background: #f7f8fa;
  border-radius: 6px;
  padding: 8px;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

/* AI 一键创作主入口（编辑器顶部首屏） */
.ai-hero {
  border: 1px solid var(--brand, #2563eb);
  background: linear-gradient(180deg, #f5f9ff 0%, #fff 100%);
  border-radius: var(--radius);
  padding: 12px 14px;
  margin: 10px 0 14px;
}
.ai-hero-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.ai-hero-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--brand, #2563eb);
}
.ai-hero-sub {
  font-size: 12px;
  color: var(--muted);
}
.ai-hero-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.ai-gen-main {
  font-weight: 600;
}
.ai-env {
  font-size: 12px;
  margin: 10px 0 0;
  padding: 5px 9px;
  border-radius: 6px;
  line-height: 1.5;
}
.ai-env.warn {
  color: #a86a00;
  background: #fffaf0;
  border: 1px solid #f0c14b;
}
.ai-env.ok {
  color: #047857;
  background: #eef8f3;
  border: 1px solid #b7e0cd;
}
.ai-adopt-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 10px;
  padding: 8px 10px;
  border: 1px solid #b7e0cd;
  background: #eef8f3;
  border-radius: 6px;
  font-size: 13px;
}

.ai-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 8px;
}

.btn {
  border: 1px solid var(--border);
  background: #fff;
  color: var(--text);
  border-radius: 6px;
  padding: 7px 12px;
  cursor: pointer;
  font-size: 13px;
}
.btn:hover {
  border-color: var(--brand);
  color: var(--brand);
}
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.btn.primary {
  background: var(--brand);
  color: #fff;
  border-color: var(--brand);
}
.btn.primary:hover {
  color: #fff;
  filter: brightness(0.95);
}
.btn.danger {
  background: #dc2626;
  color: #fff;
  border-color: #dc2626;
}
.btn.danger:hover {
  color: #fff;
  filter: brightness(0.95);
}
.btn.small {
  padding: 5px 10px;
  font-size: 12px;
}
.btn.ghost {
  background: transparent;
}
.badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  border: 1px solid var(--border);
  background: #f1f3f5;
  color: var(--muted);
  margin-left: 6px;
}
.badge-ok {
  color: var(--ok);
  border-color: #b7e0cd;
  background: #eef8f3;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

/* T3.7 润色入口 + 检测记录 */
.polish-row {
  display: flex;
  gap: 8px;
  margin: 8px 0 4px;
}
.tone-input {
  flex: 1;
  min-width: 120px;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 13px;
  background: #fff;
  color: var(--text);
}
.detect-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}
.review-run-list {
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.review-run-item {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 10px 12px;
}
.review-run-item.st-failed {
  border-color: #f1c0c0;
  background: #fdf0f0;
}
.review-run-item.st-stale {
  opacity: 0.78;
}
.rr-main {
  display: flex;
  align-items: center;
  gap: 8px;
}
.rr-service {
  font-weight: 700;
  font-size: 14px;
}
.rr-status {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid var(--border);
}
.rr-badge {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--brand);
  color: #fff;
}
.rr-badge.rr-stale {
  background: #999;
}
.rr-summary {
  font-size: 13px;
  margin-top: 6px;
  white-space: pre-wrap;
  word-break: break-word;
  color: var(--text);
}
.rr-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--muted);
  margin-top: 4px;
}
.rr-err {
  font-size: 12px;
  color: var(--warn);
  margin-top: 4px;
}
.rr-actions {
  display: flex;
  gap: 6px;
  margin-top: 8px;
}

/* ===== T3.8 复制/导出 + 发布信息录入 + AI 生成标识声明 ===== */
.t38-block {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 12px;
  margin: 10px 0;
  background: #fcfcfd;
}
.t38-sub {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 8px;
}
.t38-decl {
  width: 100%;
  margin-top: 8px;
  resize: vertical;
  font-size: 13px;
}
.t38-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.t38-publish-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-bottom: 8px;
}
.t38-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--muted);
}
.t38-field-wide {
  grid-column: 1 / 3;
}
.t38-field input {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 7px 10px;
  font-size: 13px;
  background: #fff;
  color: var(--text);
  width: 100%;
  box-sizing: border-box;
}
@media (max-width: 900px) {
  .t38-publish-grid {
    grid-template-columns: 1fr;
  }
  .t38-field-wide {
    grid-column: 1 / 2;
  }
}

/* 预览 Markdown 基础排版 */
.markdown :deep(h1),
.markdown :deep(h2),
.markdown :deep(h3),
.markdown :deep(h4),
.markdown :deep(h5),
.markdown :deep(h6) {
  margin: 12px 0 6px;
  line-height: 1.3;
}
.markdown :deep(p) {
  margin: 6px 0;
  line-height: 1.7;
}
.markdown :deep(ul) {
  margin: 6px 0;
  padding-left: 20px;
}
.markdown :deep(code) {
  background: #f1f3f5;
  border-radius: 4px;
  padding: 1px 5px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}
.markdown :deep(pre) {
  background: #f1f3f5;
  border-radius: 6px;
  padding: 12px;
  overflow: auto;
}
.markdown :deep(pre code) {
  background: transparent;
  padding: 0;
}
.markdown :deep(blockquote) {
  margin: 6px 0;
  padding: 4px 12px;
  border-left: 3px solid var(--border);
  color: var(--muted);
}
.markdown :deep(a) {
  color: var(--brand);
}
.markdown .empty {
  color: var(--muted);
}

/* ===== T3.9 公众号发布执行 ===== */
.publish-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
  margin: 4px 0 8px;
}
.schedule-wrap {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}
.publish-state {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
  align-items: center;
  padding: 8px 10px;
  background: var(--card-2, rgba(255, 255, 255, 0.04));
  border-radius: 8px;
  margin-top: 6px;
}
.publish-state .kv {
  font-size: 12px;
  color: var(--muted);
}
.publish-state .kv.err {
  color: var(--danger, #e5484d);
}
.publish-state code {
  background: rgba(127, 127, 127, 0.18);
  padding: 1px 5px;
  border-radius: 4px;
}
.badge-warn {
  background: rgba(245, 158, 11, 0.18);
  color: #f5a623;
}
.badge-err {
  background: rgba(229, 72, 77, 0.18);
  color: #e5484d;
}

/* ===== 正文排版工具栏 ===== */
.editor-shell {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  background: #fff;
}
.md-toolbar {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding: 7px 9px;
  background: var(--panel-soft, #f7f8fa);
  border-bottom: 1px solid var(--border);
}
.md-tool-group {
  display: inline-flex;
  align-items: center;
  gap: 3px;
}
.md-sep {
  width: 1px;
  height: 18px;
  background: var(--border);
  margin: 0 2px;
}
.md-spacer {
  flex: 1 1 auto;
}
.md-tool {
  border: 1px solid transparent;
  background: transparent;
  color: var(--text);
  border-radius: 5px;
  padding: 4px 8px;
  font-size: 12px;
  line-height: 1.3;
  cursor: pointer;
  white-space: nowrap;
}
.md-tool:hover {
  border-color: var(--brand);
  color: var(--brand);
  background: #fff;
}
.md-tool.on {
  background: var(--brand);
  color: #fff;
  border-color: var(--brand);
}
.md-tool.md-bold {
  font-weight: 800;
}
.md-tool.md-italic {
  font-style: italic;
}
.md-tool.md-strike {
  text-decoration: line-through;
}
.md-tool.md-accent {
  color: var(--brand);
  font-weight: 600;
}
.editor-shell .editor {
  border: none;
  border-radius: 0;
  min-height: 360px;
}

/* ===== 预设排版模板库 ===== */
.tpl-panel {
  padding: 12px;
  background: var(--panel-soft, #fafbfc);
  border-bottom: 1px solid var(--border);
}
.tpl-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.tpl-head strong {
  font-size: 13px;
  margin-right: 8px;
}
.tpl-head .hint {
  display: inline;
  margin: 0;
}
.tpl-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}
.tpl-card {
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: #fff;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.tpl-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tpl-name {
  font-size: 13px;
  font-weight: 700;
}
.tpl-tag {
  font-size: 10px;
  color: var(--muted);
  border: 1px solid var(--border);
  border-radius: 999px;
  padding: 1px 6px;
  white-space: nowrap;
}
.tpl-desc {
  font-size: 11px;
  color: var(--muted);
  margin: 0;
  line-height: 1.5;
}
.tpl-sample {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 10px;
  line-height: 1.5;
  color: var(--muted);
  background: var(--panel-soft, #f7f8fa);
  border-radius: 5px;
  padding: 6px 7px;
  margin: 0;
  height: 62px;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
}
.tpl-actions {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.tpl-foot {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 10px;
}
.tpl-select {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 12px;
  background: #fff;
  color: var(--text);
}

/* 预览：表格 / 删除线 / 图片 / 分割线 */
.markdown :deep(table) {
  border-collapse: collapse;
  margin: 10px 0;
  width: 100%;
  font-size: 13px;
}
.markdown :deep(th),
.markdown :deep(td) {
  border: 1px solid var(--border);
  padding: 6px 9px;
  text-align: left;
}
.markdown :deep(th) {
  background: var(--panel-soft, #f7f8fa);
  font-weight: 700;
}
.markdown :deep(del) {
  color: var(--muted);
}
.markdown :deep(img) {
  max-width: 100%;
  height: auto;
}
.markdown :deep(hr) {
  border: none;
  border-top: 1px solid var(--border);
  margin: 16px 0;
}
.markdown :deep(ol) {
  margin: 6px 0;
  padding-left: 20px;
}

/* ============ 增量点分析卡片 ============ */
.inc-card { border-left: 3px solid var(--brand); }
.inc-badge {
  font-size: 11px; font-weight: 500; padding: 2px 7px; border-radius: 999px;
  background: var(--brand-soft); color: var(--brand-ink); margin-left: 6px;
}
.inc-body { margin-top: 14px; }
.inc-readiness {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
  padding: 10px 12px; border-radius: 8px; background: var(--bg-soft, #f7f8fa); font-size: 12px;
}
.inc-readiness b { font-size: 13px; }
.inc-bar {
  flex: 1; min-width: 100px; height: 8px; border-radius: 999px;
  background: var(--border); overflow: hidden;
}
.inc-bar i { display: block; height: 100%; border-radius: 999px; background: var(--brand); }
.inc-readiness.good .inc-bar i { background: #1d9e75; }
.inc-readiness.mid .inc-bar i { background: #ef9f27; }
.inc-readiness.low .inc-bar i { background: #e5484d; }
.inc-warn { color: #e5484d; font-weight: 500; }
.inc-ok { color: #1d9e75; font-weight: 500; }
.inc-rec {
  margin-top: 12px; padding: 10px 12px; border-radius: 8px;
  background: var(--brand-soft); font-size: 13px; line-height: 1.6;
}
.inc-block { margin-top: 16px; }
.inc-block h4 {
  margin: 0 0 8px; font-size: 13px; font-weight: 600;
  display: flex; align-items: center; gap: 8px;
}
.inc-block ul { margin: 0; padding-left: 18px; }
.inc-block li { font-size: 13px; line-height: 1.7; }
.inc-tip { font-size: 11px; font-weight: 400; color: var(--muted); }
.inc-avoid { padding: 10px 12px; border-radius: 8px; background: rgba(229, 72, 77, 0.07); }
.inc-avoid h4 { color: #e5484d; }
.inc-point {
  display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px;
  border: 1px solid var(--border); border-radius: 8px; margin-bottom: 8px; cursor: pointer;
}
.inc-point:hover { border-color: var(--brand); }
.inc-point input { margin-top: 3px; }
.inc-point b { font-size: 13px; }
.inc-point p { margin: 4px 0 0; font-size: 12px; line-height: 1.6; color: var(--muted); }
.inc-k { color: var(--text, var(--brand-ink)); font-weight: 500; }
.inc-supp { margin-top: 16px; }
.inc-supp label { display: block; font-size: 13px; font-weight: 600; margin-bottom: 6px; }
.inc-supp textarea {
  width: 100%; box-sizing: border-box; padding: 10px; border-radius: 8px;
  border: 1px solid var(--border); background: var(--panel); color: var(--text);
  font-size: 13px; font-family: inherit; line-height: 1.6; resize: vertical;
}
.inc-footer { display: flex; align-items: center; gap: 12px; margin-top: 12px; flex-wrap: wrap; }
.inc-raw pre {
  white-space: pre-wrap; word-break: break-word; font-size: 12px;
  padding: 10px; border-radius: 8px; background: var(--bg-soft, #f7f8fa);
}
.inc-empty { margin-top: 12px; }

/* 对标归档资产下拉 */
.ins-assets { margin-top: 14px; }
.ins-assets .hint { margin: 0 0 10px; line-height: 1.7; }
.ins-assets .hint strong { color: var(--text); }
.ins-asset-row { margin-bottom: 10px; }
.ins-asset-k { display: block; font-size: 12px; color: var(--muted, #9aa3b2); margin-bottom: 4px; }
.ins-asset-select {
  width: 100%; box-sizing: border-box; padding: 7px 9px; border-radius: 6px;
  border: 1px solid var(--border); background: var(--panel); color: var(--text);
  font-size: 12px;
}
.ins-asset-row .btn { margin-top: 6px; }
.ins-asset-preview {
  margin: 6px 0 0; padding: 7px 9px; border-radius: 6px;
  background: var(--bg-soft, #f7f8fa); color: var(--muted, #9aa3b2);
  font-size: 11px; line-height: 1.6; white-space: pre-wrap; word-break: break-word;
}
.ins-assets .message.err { color: #ff9b9b; }
</style>
