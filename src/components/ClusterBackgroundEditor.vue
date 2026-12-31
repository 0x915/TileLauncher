<script setup lang="ts">
import { computed, ref } from 'vue'
import { NButton, NColorPicker, NInput, NSlider } from 'naive-ui'
import type { ClusterBackground, ClusterBgCell } from '@/types/launcher'
import { bgCellKey } from '@/utils/clusterBackground'

const props = withDefaults(defineProps<{
  modelValue: ClusterBackground
  cols: number
  rows: number
  label?: string
}>(), {
  label: '背景',
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: ClusterBackground): void
}>()

const selectedKeys = ref<string[]>([])
const colorDraft = ref('#1f6feb')
const imageDraft = ref('/demo/tile-photos.svg')
const overlayDraft = ref(18)

const safeCols = computed(() => Math.max(1, Math.round(props.cols)))
const safeRows = computed(() => Math.max(1, Math.round(props.rows)))
const gridCells = computed(() => {
  const cells: Array<{ x: number; y: number; key: string }> = []
  for (let y = 0; y < safeRows.value; y++) {
    for (let x = 0; x < safeCols.value; x++) {
      cells.push({ x, y, key: bgCellKey(x, y) })
    }
  }
  return cells
})
const cellMap = computed(() => new Map(props.modelValue.cells.map((cell) => [bgCellKey(cell.x, cell.y), cell])))
const selectedSet = computed(() => new Set(selectedKeys.value))

function emitBackground(patch: Partial<ClusterBackground>) {
  emit('update:modelValue', {
    enabled: patch.enabled ?? props.modelValue.enabled,
    baseColor: patch.baseColor ?? props.modelValue.baseColor,
    cells: (patch.cells ?? props.modelValue.cells).map((cell) => ({ ...cell })),
  })
}

function onEnabledChange(event: Event) {
  emitBackground({ enabled: (event.target as HTMLInputElement).checked })
}

function onBaseColor(value: string) {
  emitBackground({ baseColor: value || '#111b2a' })
}

function toggleCell(key: string) {
  if (selectedSet.value.has(key)) {
    selectedKeys.value = selectedKeys.value.filter((item) => item !== key)
  } else {
    selectedKeys.value = [...selectedKeys.value, key]
  }
}

function selectAll() {
  selectedKeys.value = gridCells.value.map((cell) => cell.key)
}

function clearSelection() {
  selectedKeys.value = []
}

function parseKey(key: string): { x: number; y: number } | null {
  const [x, y] = key.split(',').map(Number)
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null
  return { x, y }
}

function applyColor() {
  const map = new Map(cellMap.value)
  for (const key of selectedKeys.value) {
    const pos = parseKey(key)
    if (!pos) continue
    map.set(key, { x: pos.x, y: pos.y, type: 'color', color: colorDraft.value })
  }
  if (selectedKeys.value.length === 0) return
  emitBackground({ enabled: true, cells: [...map.values()] })
}

function applyImage() {
  const image = imageDraft.value.trim()
  if (!image || selectedKeys.value.length === 0) return
  const overlay = Math.min(1, Math.max(0, overlayDraft.value / 100))
  const map = new Map(cellMap.value)
  for (const key of selectedKeys.value) {
    const pos = parseKey(key)
    if (!pos) continue
    map.set(key, {
      x: pos.x,
      y: pos.y,
      type: 'image',
      color: colorDraft.value,
      image,
      overlay,
    })
  }
  emitBackground({ enabled: true, cells: [...map.values()] })
}

function clearSelectedCells() {
  const keys = selectedSet.value
  emitBackground({ cells: props.modelValue.cells.filter((cell) => !keys.has(bgCellKey(cell.x, cell.y))) })
}

function cellPreviewStyle(x: number, y: number): Record<string, string> {
  const cell = cellMap.value.get(bgCellKey(x, y))
  if (!cell) return { backgroundColor: props.modelValue.baseColor }
  if (cell.type === 'color') return { backgroundColor: cell.color }
  const url = (cell.image ?? '').replace(/"/g, '\\"')
  const overlay = cell.overlay ?? 0.16
  return {
    backgroundColor: cell.color,
    backgroundImage: `linear-gradient(rgba(4, 10, 18, ${overlay}), rgba(4, 10, 18, ${overlay})), url("${url}")`,
    backgroundSize: 'cover',
    backgroundPosition: 'center',
  }
}
</script>

<template>
  <div class="cluster-bg-editor">
    <div class="cluster-bg-editor-head">
      <label class="cluster-bg-enable">
        <input type="checkbox" :checked="modelValue.enabled" @change="onEnabledChange">
        <span>启用{{ label }}栅格背景</span>
      </label>
      <span class="cluster-bg-grid-size">{{ safeCols }} × {{ safeRows }}</span>
    </div>

    <div class="cluster-bg-base-row">
      <span class="cluster-bg-field-label">底色</span>
      <NColorPicker
        class="bg-color-picker"
        :value="modelValue.baseColor"
        :show-alpha="false"
        :modes="['hex']"
        size="small"
        @update:value="onBaseColor"
      />
      <span class="cluster-bg-tip">未单独指定颜色/图片的栅格显示底色</span>
    </div>

    <div
      class="cluster-bg-grid"
      :style="{ gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))` }"
      role="group"
      :aria-label="`${label}栅格选择`"
    >
      <button
        v-for="cell in gridCells"
        :key="cell.key"
        type="button"
        class="cluster-bg-cell-btn"
        :class="{ 'is-selected': selectedSet.has(cell.key) }"
        :style="cellPreviewStyle(cell.x, cell.y)"
        :title="`栅格 (${cell.x + 1}, ${cell.y + 1})`"
        @click="toggleCell(cell.key)"
      ></button>
    </div>

    <div class="cluster-bg-selection-row">
      <span>已选 <b>{{ selectedKeys.length }}</b> 个栅格（连续同图会无缝拼成一张图）</span>
      <div class="cluster-bg-selection-actions">
        <button type="button" class="cluster-bg-link" @click="selectAll">全选</button>
        <button type="button" class="cluster-bg-link" @click="clearSelection">清空选择</button>
      </div>
    </div>

    <div class="cluster-bg-paint-row">
      <span class="cluster-bg-field-label">颜色</span>
      <NColorPicker
        class="bg-color-picker"
        :value="colorDraft"
        :show-alpha="false"
        :modes="['hex']"
        size="small"
        @update:value="(value: string) => (colorDraft = value || '#1f6feb')"
      />
      <NButton size="tiny" secondary :disabled="selectedKeys.length === 0" @click="applyColor">填充颜色</NButton>
    </div>

    <div class="cluster-bg-paint-col">
      <div class="cluster-bg-paint-row">
        <span class="cluster-bg-field-label">图片</span>
        <NInput
          v-model:value="imageDraft"
          size="small"
          placeholder="/demo/tile-photos.svg 或图片 URL"
          clearable
        />
      </div>
      <div class="cluster-bg-paint-row">
        <span class="cluster-bg-field-label">遮罩</span>
        <div class="cluster-bg-slider">
          <NSlider v-model:value="overlayDraft" :min="0" :max="80" :step="1" />
          <span>{{ overlayDraft }}%</span>
        </div>
        <NButton size="tiny" type="primary" :disabled="selectedKeys.length === 0 || !imageDraft.trim()" @click="applyImage">
          填充图片
        </NButton>
      </div>
      <div class="cluster-bg-image-presets">
        <button type="button" class="cluster-bg-preset" @click="imageDraft = '/demo/tile-photos.svg'">照片图</button>
        <button type="button" class="cluster-bg-preset" @click="imageDraft = '/demo/tile-music.svg'">音乐图</button>
      </div>
    </div>

    <div class="cluster-bg-footer-row">
      <NButton size="tiny" quaternary :disabled="selectedKeys.length === 0" @click="clearSelectedCells">
        清除所选栅格样式
      </NButton>
      <span class="cluster-bg-tip">每个栅格只保留一种样式：颜色或图片</span>
    </div>
  </div>
</template>
