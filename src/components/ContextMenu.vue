<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useDialog, useMessage } from 'naive-ui'
import { Pencil, Play, Trash2 } from 'lucide-vue-next'
import type { Tile } from '@/types/launcher'
import { useLauncherStore } from '@/stores/launcher'
import { useLaunch } from '@/composables/useLaunch'
import { backgroundStyle } from '@/utils/backgrounds'
import { cellRect } from '@/utils/grid'
import { resolveIcon } from '@/utils/icons'

const store = useLauncherStore()
const dialog = useDialog()
const message = useMessage()
const { launchTile } = useLaunch()

const menuRef = ref<HTMLElement | null>(null)
const position = ref({ x: 0, y: 0 })

const menu = computed(() => store.contextMenu)
const cluster = computed(() => (menu.value ? store.findCluster(menu.value.clusterId) : undefined))
const tile = computed<Tile | null>(() => {
  if (!menu.value || !cluster.value) return null
  return cluster.value.tiles.find((item) => item.id === menu.value!.tileId) ?? null
})

const sizeOptions = computed(() => {
  const max = store.maxTileSize
  const options: Array<{ w: number; h: number; key: string }> = []
  for (let w = 1; w <= max.w; w++) {
    for (let h = 1; h <= max.h; h++) options.push({ w, h, key: `${w}x${h}` })
  }
  return options
})

const menuStyle = computed(() => ({ left: `${position.value.x}px`, top: `${position.value.y}px` }))

function sizeRectStyle(w: number, h: number) {
  const rect = cellRect({ x: 0, y: 0, w, h })
  const scale = 1 / 9
  return {
    width: `${Math.max(7, rect.width * scale)}px`,
    height: `${Math.max(7, rect.height * scale)}px`,
  }
}

function placeMenu() {
  const current = menu.value
  if (!current) return
  nextTick(() => {
    const el = menuRef.value
    const width = el?.offsetWidth ?? 260
    const height = el?.offsetHeight ?? 360
    const padding = 10
    const x = Math.min(Math.max(padding, current.x), Math.max(padding, window.innerWidth - width - padding))
    const y = Math.min(Math.max(padding, current.y), Math.max(padding, window.innerHeight - height - padding))
    position.value = { x, y }
  })
}

watch(
  () => menu.value,
  (value) => {
    if (value) {
      position.value = { x: value.x, y: value.y }
      placeMenu()
    }
  },
  { immediate: true },
)

function close() {
  store.closeContextMenu()
}

function onLaunch() {
  const currentMenu = menu.value
  const currentTile = tile.value
  if (!currentMenu || !currentTile) return
  close()
  if (!currentTile.action) {
    message.warning('该磁贴尚未配置启动动作，请选择「编辑磁贴」进行配置')
    return
  }
  void launchTile(currentMenu.clusterId, currentTile)
}

function onResize(w: number, h: number) {
  const currentMenu = menu.value
  if (!currentMenu) return
  const result = store.resizeTile(currentMenu.clusterId, currentMenu.tileId, w, h)
  if (result.ok) {
    message.success(`磁贴已调整为 ${w} × ${h}`)
    close()
  } else if (result.message) {
    message.warning(result.message, { duration: 3400 })
  }
}

function onEdit() {
  const currentMenu = menu.value
  if (!currentMenu) return
  close()
  store.enterTileEditing()
  store.setActiveCluster(currentMenu.clusterId)
  store.selectTile(currentMenu.clusterId, currentMenu.tileId)
}

function onDelete() {
  const currentMenu = menu.value
  const currentTile = tile.value
  if (!currentMenu || !currentTile) return
  close()
  dialog.warning({
    title: '删除磁贴',
    content: `确定删除「${currentTile.title || '未命名磁贴'}」吗？删除后自动布局会压缩空${store.expansionUnitWord}。`,
    positiveText: '删除',
    negativeText: '取消',
    onPositiveClick: () => {
      const result = store.removeTile(currentMenu.clusterId, currentMenu.tileId)
      if (result.ok) message.success(result.message ?? '已删除磁贴')
      else if (result.message) message.warning(result.message)
    },
  })
}

function onGlobalPointerDown(e: PointerEvent) {
  if (!menu.value) return
  const target = e.target as Node | null
  if (menuRef.value && target && menuRef.value.contains(target)) return
  close()
}

function onGlobalKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape' && menu.value) close()
}

function onGlobalClose() {
  if (menu.value) close()
}

onMounted(() => {
  window.addEventListener('pointerdown', onGlobalPointerDown, true)
  window.addEventListener('keydown', onGlobalKeyDown, true)
  window.addEventListener('resize', onGlobalClose)
  window.addEventListener('blur', onGlobalClose)
  window.addEventListener('wheel', onGlobalClose, { capture: true, passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', onGlobalPointerDown, true)
  window.removeEventListener('keydown', onGlobalKeyDown, true)
  window.removeEventListener('resize', onGlobalClose)
  window.removeEventListener('blur', onGlobalClose)
  window.removeEventListener('wheel', onGlobalClose, true)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="context-menu">
      <div
        v-if="menu && tile && cluster"
        ref="menuRef"
        class="context-menu"
        :style="menuStyle"
        role="menu"
        :aria-label="`${tile.title} 磁贴菜单`"
        @contextmenu.prevent
      >
        <div class="context-head">
          <span class="context-thumb" :style="backgroundStyle(tile.bg)">
            <component :is="resolveIcon(tile.icon)" :size="20" :stroke-width="1.8" />
          </span>
          <div class="context-head-copy">
            <strong>{{ tile.title || '未命名磁贴' }}</strong>
            <small>{{ tile.w }}×{{ tile.h }} · {{ cluster.title || '未命名分组' }}</small>
          </div>
        </div>

        <button type="button" class="context-item is-primary" role="menuitem" @click="onLaunch">
          <Play :size="15" />
          <span class="context-item-copy">
            <b>启动</b>
            <small>{{ tile.action?.type ?? '未配置' }} · {{ tile.action?.target || '无启动目标' }}</small>
          </span>
        </button>

        <div class="context-divider"></div>

        <div class="context-section-label">调整大小 · 最大 {{ store.maxTileSize.w }}×{{ store.maxTileSize.h }}</div>
        <div class="context-size-grid" role="group" aria-label="调整磁贴大小">
          <button
            v-for="option in sizeOptions"
            :key="option.key"
            type="button"
            class="context-size-btn"
            :class="{ 'is-active': tile.w === option.w && tile.h === option.h }"
            :title="`调整为 ${option.w}×${option.h}`"
            @click="onResize(option.w, option.h)"
          >
            <span class="context-size-preview">
              <i :style="sizeRectStyle(option.w, option.h)"></i>
            </span>
            <span>{{ option.w }}×{{ option.h }}</span>
          </button>
        </div>

        <div class="context-divider"></div>

        <button type="button" class="context-item" role="menuitem" @click="onEdit">
          <Pencil :size="15" />
          <span class="context-item-copy">
            <b>编辑磁贴</b>
            <small>动作、背景、图标与尺寸</small>
          </span>
        </button>

        <button type="button" class="context-item is-danger" role="menuitem" @click="onDelete">
          <Trash2 :size="15" />
          <span class="context-item-copy">
            <b>删除磁贴</b>
            <small>仅移除交互层 0 的磁贴</small>
          </span>
        </button>
      </div>
    </Transition>
  </Teleport>
</template>
