<script setup lang="ts">
import { computed } from 'vue'
import type { ClusterBackground, ClusterBgCell } from '@/types/launcher'
import { groupBackgroundImageCells } from '@/utils/clusterBackground'
import { GAP, PITCH } from '@/utils/grid'

const props = defineProps<{
  background: ClusterBackground
  cols: number
  rows: number
}>()

const safeCols = computed(() => Math.max(1, Math.round(props.cols)))
const safeRows = computed(() => Math.max(1, Math.round(props.rows)))
const cellW = computed(() => (safeCols.value * PITCH - GAP) / safeCols.value)
const cellH = computed(() => (safeRows.value * PITCH - GAP) / safeRows.value)

const validCells = computed(() =>
  props.background.cells.filter(
    (cell) => cell.x >= 0 && cell.y >= 0 && cell.x < safeCols.value && cell.y < safeRows.value,
  ),
)

const colorCells = computed(() => validCells.value.filter((cell) => cell.type === 'color'))

const imageGroups = computed(() =>
  groupBackgroundImageCells(props.background.cells, safeCols.value, safeRows.value),
)

function cellStyle(cell: ClusterBgCell): Record<string, string> {
  return {
    left: `${cell.x * cellW.value}px`,
    top: `${cell.y * cellH.value}px`,
    width: `${cellW.value}px`,
    height: `${cellH.value}px`,
    backgroundColor: cell.color,
  }
}

function imageCellStyle(cell: { x: number; y: number }, group: {
  image: string
  overlay: number
  minX: number
  minY: number
  maxX: number
  maxY: number
}): Record<string, string> {
  const width = (group.maxX - group.minX + 1) * cellW.value
  const height = (group.maxY - group.minY + 1) * cellH.value
  const offsetX = -(cell.x - group.minX) * cellW.value
  const offsetY = -(cell.y - group.minY) * cellH.value
  const url = group.image.replace(/"/g, '\\"')
  const overlay = `rgba(4, 10, 18, ${group.overlay.toFixed(2)})`
  return {
    left: `${cell.x * cellW.value}px`,
    top: `${cell.y * cellH.value}px`,
    width: `${cellW.value}px`,
    height: `${cellH.value}px`,
    backgroundImage: `linear-gradient(${overlay}, ${overlay}), url("${url}")`,
    backgroundSize: `${width}px ${height}px, ${width}px ${height}px`,
    backgroundPosition: `${offsetX}px ${offsetY}px, ${offsetX}px ${offsetY}px`,
    backgroundRepeat: 'no-repeat',
  }
}
</script>

<template>
  <div class="cluster-bg" :style="{ backgroundColor: background.baseColor }" aria-hidden="true">
    <div
      v-for="cell in colorCells"
      :key="`c-${cell.x}-${cell.y}`"
      class="cluster-bg-cell"
      :style="cellStyle(cell)"
    ></div>
    <template v-for="(group, groupIndex) in imageGroups" :key="`g-${groupIndex}-${group.image}`">
      <div
        v-for="cell in group.cells"
        :key="`i-${cell.x}-${cell.y}`"
        class="cluster-bg-image-cell"
        :style="imageCellStyle(cell, group)"
      ></div>
    </template>
  </div>
</template>
