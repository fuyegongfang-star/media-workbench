<template>
  <div
    class="ifp"
    :class="{ 'is-drag': dragging }"
    @dragover.prevent="dragging = true"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <div class="ifp-row">
      <label class="ifp-pick">
        <input ref="inputEl" type="file" :accept="accept" :multiple="allowWordBatch" @change="onChange" />
        <span class="ifp-btn">{{ fileName ? '更换文件' : allowWordBatch ? '选择文件（可多选 Word）' : '选择文件' }}</span>
      </label>
      <span v-if="fileName" class="ifp-file">
        <strong>{{ fileName }}</strong>
        <span class="ifp-meta">{{ sizeLabel }} · {{ formatLabel }} · 已载入</span>
      </span>
      <span v-else class="ifp-hint">{{ hint }}</span>
      <button v-if="fileName" type="button" class="ifp-clear" @click="clear">清除</button>
    </div>
    <p v-if="error" class="ifp-err">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  acceptAttr,
  formatFileSize,
  readImportFiles,
  type ImportFileFormat,
} from '../utils/import-file';

const props = withDefaults(
  defineProps<{
    allowedFormats: readonly ImportFileFormat[];
    hint?: string;
  }>(),
  { hint: '也可以把文件拖到这里；或直接把内容粘贴进下方文本框' },
);

const emit = defineEmits<{
  (
    e: 'loaded',
    payload: { raw: string; format: ImportFileFormat; name: string; size: number },
  ): void;
  (e: 'cleared'): void;
}>();

const accept = computed(() => acceptAttr(props.allowedFormats));
/** 导出的对标文章常是一批 .docx，允许该处多选；其它格式仍单选。 */
const allowWordBatch = computed(() => props.allowedFormats.includes('word'));
const inputEl = ref<HTMLInputElement | null>(null);
const fileName = ref('');
const sizeLabel = ref('');
const formatLabel = ref('');
const error = ref('');
const dragging = ref(false);

function onDragLeave(e: DragEvent) {
  const el = e.currentTarget as HTMLElement;
  if (!el.contains(e.relatedTarget as Node | null)) dragging.value = false;
}

function onDrop(e: DragEvent) {
  dragging.value = false;
  const files = Array.from(e.dataTransfer?.files ?? []);
  if (files.length) void load(files);
}

function onChange(e: Event) {
  const target = e.target as HTMLInputElement;
  const files = Array.from(target.files ?? []);
  if (files.length) void load(files);
  // 清空 value，保证再次选择同一个文件也能触发 change
  target.value = '';
}

function clear() {
  fileName.value = '';
  sizeLabel.value = '';
  formatLabel.value = '';
  error.value = '';
  if (inputEl.value) inputEl.value.value = '';
  emit('cleared');
}

async function load(files: File[]) {
  error.value = '';
  try {
    const result = await readImportFiles(files, props.allowedFormats);
    fileName.value = result.name;
    sizeLabel.value = formatFileSize(result.size);
    formatLabel.value = result.label;
    emit('loaded', {
      raw: result.raw,
      format: result.format,
      name: result.name,
      size: result.size,
    });
  } catch (cause) {
    error.value = (cause as Error).message;
  }
}
</script>

<style scoped>
/* 与 web/src/styles.css 的浅色设计系统保持一致；不再用深色主题亮蓝字。 */
.ifp {
  margin-top: 10px;
  border: 1px dashed var(--border-strong);
  border-radius: 10px;
  padding: 14px 16px;
  background: var(--bg-soft);
  transition: border-color 0.15s, background 0.15s;
}
.ifp.is-drag {
  border-color: var(--brand);
  background: var(--brand-soft);
}
.ifp-row {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
}
.ifp-pick {
  cursor: pointer;
  flex: none;
}
.ifp-pick input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}
.ifp-btn {
  display: inline-block;
  padding: 8px 14px;
  border: 1px solid var(--brand);
  border-radius: var(--radius-sm);
  background: var(--panel);
  color: var(--brand);
  font-size: 13px;
  font-weight: 500;
}
.ifp-pick:hover .ifp-btn {
  background: var(--brand-soft);
}
.ifp-file {
  display: flex;
  align-items: baseline;
  gap: 10px;
  font-size: 13px;
  color: var(--text);
  min-width: 0;
}
.ifp-file strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 320px;
}
.ifp-meta {
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
}
.ifp-hint {
  font-size: 13px;
  line-height: 1.7;
  color: var(--muted);
}
.ifp-clear {
  margin-left: auto;
  background: var(--panel);
  border: 1px solid var(--border-strong);
  color: var(--muted);
  border-radius: var(--radius-sm);
  padding: 5px 12px;
  font-size: 12px;
  cursor: pointer;
}
.ifp-clear:hover {
  border-color: var(--brand);
  color: var(--brand);
}
.ifp-err {
  margin: 10px 0 0;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--danger);
  background: var(--danger-soft);
  border: 1px solid #eec4bf;
}
</style>
