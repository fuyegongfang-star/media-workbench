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
.ifp {
  margin-top: 10px;
  border: 1px dashed var(--border, #2a2c3a);
  border-radius: 8px;
  padding: 10px 12px;
  background: rgba(79, 140, 255, 0.04);
  transition: border-color 0.15s, background 0.15s;
}
.ifp.is-drag {
  border-color: var(--brand, #4f8cff);
  background: rgba(79, 140, 255, 0.12);
}
.ifp-row {
  display: flex;
  align-items: center;
  gap: 12px;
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
  padding: 6px 12px;
  border: 1px solid var(--brand, #4f8cff);
  border-radius: 6px;
  color: #9fc1ff;
  font-size: 12px;
}
.ifp-pick:hover .ifp-btn {
  background: rgba(79, 140, 255, 0.16);
}
.ifp-file {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13px;
  color: var(--text, #e6e8ef);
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
  color: #7fb0ff;
  white-space: nowrap;
}
.ifp-hint {
  font-size: 12px;
  color: var(--side-text, #9aa3b2);
}
.ifp-clear {
  margin-left: auto;
  background: transparent;
  border: 1px solid var(--border, #2a2c3a);
  color: var(--side-text, #9aa3b2);
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 12px;
  cursor: pointer;
}
.ifp-err {
  margin: 8px 0 0;
  font-size: 12px;
  color: #ff9b9b;
}
</style>
