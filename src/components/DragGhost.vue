<script setup lang="ts">
import { computed } from 'vue'
import { useLauncherStore } from '@/stores/launcher'
import { backgroundStyle } from '@/utils/backgrounds'
import { GAP, PITCH } from '@/utils/grid'
import { resolveIcon } from '@/utils/icons'

const store = useLauncherStore()

const gesture = computed(() => store.gesture)

const tile = computed(() => {
  const g = gesture.value
  if (!g) return null
  const cluster = store.findCluster(g.clusterId)
  if (!cluster) return null
  return cluster.tiles.find((item) => item.id === g.tileId) ?? null
})

const ghostStyle = computed<Record<string, string>>(() => {
  const g = gesture.value
  if (!g) return { left: '0px', top: '0px' }
  return {
    left: `${g.pointerX - g.grabOffsetX}px`,
    top: `${g.pointerY - g.grabOffsetY}px`,
  }
})

const tileStyle = computed<Record<string, string>>(() => {
  const g = gesture.value
  if (!g || !tile.value) return { width: '0px', height: '0px' }
  return {
    width: `${g.unit.w * PITCH - GAP}px`,
    height: `${g.unit.h * PITCH - GAP}px`,
    ...backgroundStyle(tile.value.bg),
  }
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="gesture && gesture.kind === 'move'"
      class="drag-ghost"
      :style="ghostStyle"
      aria-hidden="true"
    >
      <div v-if="tile" class="ghost-tile" :class="{ 'is-folder-ghost': Boolean(tile.folder) }" :style="tileStyle">
        <component :is="resolveIcon(tile.icon)" class="ghost-tile-icon" :size="44" :stroke-width="1.7" />
        <div class="ghost-tile-title">{{ tile.folder ? '大文件夹' : (tile.title || '未命名磁贴') }}</div>
      </div>
      <div class="drag-ghost-tag">{{ tile?.folder ? '移动大文件夹' : '移动磁贴' }}</div>
    </div>
  </Teleport>
</template>
