<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, watch } from 'vue'
import { useMessage } from 'naive-ui'
import { Info } from 'lucide-vue-next'
import { useLauncherStore } from '@/stores/launcher'
import { useLaunch } from '@/composables/useLaunch'
import LauncherBottomBar from './LauncherBottomBar.vue'
import AppList from './AppList.vue'
import LauncherToolbar from './LauncherToolbar.vue'
import ClusterBoard from './ClusterBoard.vue'
import InspectorPanel from './InspectorPanel.vue'

const store = useLauncherStore()
const { launchTile } = useLaunch()
const message = useMessage()

function onBlankPointerDown() {
  store.closeContextMenu()
  if (store.editMode && !store.gesture) store.clearSelection()
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

function isOverlayOpen(): boolean {
  return store.ui.addTileOpen || store.ui.settingsOpen || store.ui.activityOpen || store.ui.railPanel !== null || store.contextMenu !== null
}

function getFocusStops(): HTMLElement[] {
  const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  return Array.from(document.querySelectorAll<HTMLElement>(selector)).filter((el) => {
    if (el.classList.contains('tile-shell')) return false
    if (el.closest('[aria-hidden="true"]')) return false
    if (el.hasAttribute('hidden')) return false
    const rect = el.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) return false
    const cs = getComputedStyle(el)
    return cs.visibility !== 'hidden' && cs.display !== 'none'
  })
}

function focusPreviousStop(active: HTMLElement): void {
  const stops = getFocusStops()
  const index = stops.indexOf(active)
  if (index > 0) stops[index - 1].focus()
  else if (index < 0 && stops.length > 0) stops[stops.length - 1].focus()
}

function focusClusterStage(clusterId: string): void {
  store.focusClusterSelection(clusterId)
  const stage = document.querySelector<HTMLElement>(`[data-cluster-id="${clusterId}"] .cluster-stage`)
  stage?.focus({ preventScroll: false })
}

function focusStageIfClusterChanged(prevClusterId: string | null): void {
  const nextId = store.selected?.clusterId
  if (!nextId || nextId === prevClusterId) return
  const stage = document.querySelector<HTMLElement>(`[data-cluster-id="${nextId}"] .cluster-stage`)
  stage?.focus({ preventScroll: false })
}

function handleCtrlTab(e: KeyboardEvent, active: HTMLElement): void {
  e.preventDefault()
  if (active.classList.contains('cluster-stage')) {
    const shell = active.closest<HTMLElement>('.cluster-shell')
    const clusterId = shell?.dataset.clusterId
    const index = clusterId ? store.clusters.findIndex((c) => c.id === clusterId) : -1
    if (index > 0) {
      focusClusterStage(store.clusters[index - 1].id)
      return
    }
  }
  focusPreviousStop(active)
}

function handleTabForward(e: KeyboardEvent, active: HTMLElement | null): void {
  if (!active || isTypingTarget(active) || isOverlayOpen()) return
  if (!active.classList.contains('cluster-stage')) return
  const shell = active.closest<HTMLElement>('.cluster-shell')
  const clusterId = shell?.dataset.clusterId
  const index = clusterId ? store.clusters.findIndex((c) => c.id === clusterId) : -1
  // 在磁贴簇舞台聚焦时 Tab 跳到下一个磁贴簇（普通模式与编辑模式都适用）；最后一个簇交给标准 Tab
  if (index >= 0 && index < store.clusters.length - 1) {
    e.preventDefault()
    focusClusterStage(store.clusters[index + 1].id)
  }
}

function handleMoveKeys(e: KeyboardEvent): boolean {
  if (isOverlayOpen() || isTypingTarget(e.target)) return false
  if (e.ctrlKey || e.metaKey || e.altKey) return false
  const key = e.key.toLowerCase()
  let dx = 0
  let dy = 0
  if (key === 'arrowup' || key === 'w') dy = -1
  else if (key === 'arrowdown' || key === 's') dy = 1
  else if (key === 'arrowleft' || key === 'a') dx = -1
  else if (key === 'arrowright' || key === 'd') dx = 1
  else return false

  if (store.editMode) {
    if (!store.selected) {
      const active = document.activeElement as HTMLElement | null
      if (active?.classList.contains('cluster-stage')) {
        const cid = active.closest<HTMLElement>('.cluster-shell')?.dataset.clusterId
        if (cid) store.focusClusterSelection(cid)
      }
    }
    if (!store.selected) return false
    e.preventDefault()
    // 编辑模式：磁贴位置移动；碰边缘时自动换行或切换相邻簇选择
    const prevCluster = store.selected.clusterId
    store.moveSelectedBy(dx, dy)
    focusStageIfClusterChanged(prevCluster)
    return true
  }

  // 普通模式：焦点在簇舞台上时，方向键在簇内移动键盘选中磁贴（不跨簇，不改变磁贴位置）
  const active = document.activeElement as HTMLElement | null
  const onStage = !active || active === document.body || active.classList.contains('cluster-stage')
  if (!onStage) return false
  if (!store.selected) {
    const cid = active?.classList.contains('cluster-stage')
      ? active.closest<HTMLElement>('.cluster-shell')?.dataset.clusterId
      : (store.activeClusterId || store.clusters[0]?.id)
    if (!cid) return false
    e.preventDefault()
    focusClusterStage(cid)
    return true
  }
  e.preventDefault()
  const prevCluster = store.selected.clusterId
  store.focusSelectedByDirection(dx, dy)
  focusStageIfClusterChanged(prevCluster)
  return true
}

function handleNormalActivate(e: KeyboardEvent): boolean {
  if (store.editMode || isOverlayOpen() || isTypingTarget(e.target)) return false
  if (e.key !== 'Enter' && e.key !== ' ') return false
  const active = document.activeElement as HTMLElement | null
  const onStage = !active || active === document.body || active.classList.contains('cluster-stage')
  if (!onStage) return false
  let sel = store.selected
  if (!sel) {
    const cid = active?.classList.contains('cluster-stage')
      ? active.closest<HTMLElement>('.cluster-shell')?.dataset.clusterId
      : (store.activeClusterId || store.clusters[0]?.id)
    if (!cid) return false
    focusClusterStage(cid)
    sel = store.selected
  }
  if (!sel) return false
  const cluster = store.findCluster(sel.clusterId)
  const tile = cluster?.tiles.find((item) => item.id === sel!.tileId)
  if (!tile) return false
  e.preventDefault()
  if (!tile.action) {
    message.warning('该磁贴尚未配置启动动作，请进入编辑模式配置')
    return true
  }
  void launchTile(sel.clusterId, tile)
  return true
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    if (store.contextMenu) {
      store.closeContextMenu()
      return
    }
    if (store.gesture) {
      store.cancelGesture()
    }
    return
  }
  const active = document.activeElement as HTMLElement | null
  if (e.key === 'Tab' && e.ctrlKey && !e.altKey && !e.metaKey) {
    if (active) handleCtrlTab(e, active)
    return
  }
  if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
    handleTabForward(e, active)
    return
  }
  if (handleNormalActivate(e)) return
  handleMoveKeys(e)
}

// 初次载入以及进入/退出编辑模式时，自动选中当前簇磁贴并将焦点放到簇舞台，
// 这样普通模式与编辑模式都可以只用键盘立即操作。
watch(
  () => store.editMode,
  async () => {
    await nextTick()
    const clusterId = store.activeClusterId || store.clusters[0]?.id
    if (clusterId) focusClusterStage(clusterId)
  },
)

onMounted(() => {
  window.addEventListener('keydown', onKeyDown)
  nextTick(() => {
    const clusterId = store.activeClusterId || store.clusters[0]?.id
    if (clusterId) focusClusterStage(clusterId)
  })
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKeyDown))
</script>

<template>
  <div class="launcher-page" role="application" aria-label="TileFlow 磁贴启动器">
    <div class="launcher-body" :class="{ 'is-applist-overlay': store.sidebarOverlay }">
      <Transition name="sidebar">
        <div
          v-if="store.sidebarVisible"
          class="launcher-sidebar"
          :class="store.editMode ? 'is-inspector' : 'is-apps'"
        >
          <InspectorPanel v-if="store.editMode" />
          <AppList v-else />
        </div>
      </Transition>

      <main class="launcher-main">
        <LauncherToolbar />

        <div class="stage-scroll" @pointerdown.self="onBlankPointerDown">
          <div
            class="stage-inner"
            :class="{ 'is-editing': store.editMode }"
            @pointerdown.self="onBlankPointerDown"
          >
            <div v-if="store.editMode" class="edit-hint-bar">
              <Info :size="14" />
              <span>编辑模式：点击磁贴选中 · WASD / 方向键在簇内移动 · Tab 切换下一簇 · 拖动四角手柄缩放 · 拖动磁贴挤压其他磁贴</span>
            </div>

            <ClusterBoard @pointerdown.self="onBlankPointerDown" />
          </div>
        </div>
      </main>
    </div>

    <LauncherBottomBar />
  </div>
</template>
