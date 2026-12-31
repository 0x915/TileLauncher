<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useMessage } from 'naive-ui'
import type { ClusterBackground, Placement, ResizeCorner, Tile } from '@/types/launcher'
import { useLauncherStore } from '@/stores/launcher'
import { makeClusterBackground } from '@/utils/clusterBackground'
import { clamp, tileCssRect } from '@/utils/grid'
import ClusterBackgroundView from './ClusterBackgroundView.vue'
import TileItem from './TileItem.vue'

const props = withDefaults(defineProps<{
  folder: Tile
  clusterId: string
  display: Placement
  editMode?: boolean
  selected?: boolean
}>(), {
  editMode: false,
  selected: false,
})

const store = useLauncherStore()
const message = useMessage()

const LONG_PRESS_MS = 340
const rootRef = ref<HTMLElement | null>(null)
const innerRef = ref<HTMLElement | null>(null)
const pressed = ref(false)
const holding = ref(false)
const dragging = ref(false)
const resizing = ref(false)

let holdTimer: number | null = null
let activePointerId: number | null = null
let startX = 0
let startY = 0
let lastX = 0
let lastY = 0
let moved = false

const RESIZE_CORNERS: ResizeCorner[] = ['nw', 'ne', 'sw', 'se']
const RESIZE_CORNER_TITLES: Record<ResizeCorner, string> = {
  nw: '拖动左上角调整大小',
  ne: '拖动右上角调整大小',
  sw: '拖动左下角调整大小',
  se: '拖动右下角调整大小',
}

const shellStyle = computed(() => tileCssRect(props.display))
const background = computed<ClusterBackground>(() => props.folder.folder?.background ?? makeClusterBackground(true))
const innerTiles = computed(() => props.folder.folder?.tiles ?? [])
const cols = computed(() => Math.max(2, Math.round(props.display.w)))
const rows = computed(() => Math.max(2, Math.round(props.display.h)))

const isGhostSource = computed(() => {
  const g = store.gesture
  return Boolean(g && g.kind === 'move' && g.clusterId === props.clusterId && g.tileId === props.folder.id)
})

const shellClasses = computed(() => ({
  'folder-shell': true,
  'is-pressed': pressed.value && !isGhostSource.value,
  'is-dragging': dragging.value || isGhostSource.value,
  'is-resizing': resizing.value,
  'is-selected': props.selected,
  'is-edit-mode': props.editMode,
  'is-ghost-source': isGhostSource.value,
}))

const showResizeHandle = computed(() => props.selected && props.editMode && !store.gesture)

// 与普通磁贴一致的三维按压：按压处向内下压，对侧角不翘起
const PRESS_TILT_DEG = 10
const PRESS_CENTER_DEPTH = 6
let pressRect: { left: number; top: number; width: number; height: number } | null = null

function applyPressTilt(clientX: number, clientY: number) {
  const inner = innerRef.value
  if (!inner) return
  const rect = pressRect ?? rootRef.value?.getBoundingClientRect()
  if (!rect) return
  const nx = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1)
  const ny = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1)
  const dx = (nx - 0.5) * 2
  const dy = (ny - 0.5) * 2
  const rx = (0.5 - ny) * PRESS_TILT_DEG
  const ry = (nx - 0.5) * PRESS_TILT_DEG
  const radX = (rx * Math.PI) / 180
  const radY = (ry * Math.PI) / 180
  const sinX = Math.sin(radX)
  const sinY = Math.sin(radY)
  const cosX = Math.cos(radX)
  const halfW = rect.width / 2
  const halfH = rect.height / 2
  let maxRotatedZ = -Infinity
  for (const x of [-halfW, halfW]) {
    for (const y of [-halfH, halfH]) {
      const z = y * sinX - x * sinY * cosX
      if (z > maxRotatedZ) maxRotatedZ = z
    }
  }
  const edgeFactor = Math.min(1, Math.max(Math.abs(dx), Math.abs(dy)))
  const centerDepth = PRESS_CENTER_DEPTH * (1 - edgeFactor)
  const tz = -(maxRotatedZ + centerDepth)
  inner.style.setProperty('--rx', `${rx.toFixed(2)}deg`)
  inner.style.setProperty('--ry', `${ry.toFixed(2)}deg`)
  inner.style.setProperty('--tz', `${tz.toFixed(2)}px`)
}

function resetPressTilt() {
  pressRect = null
  const inner = innerRef.value
  if (!inner) return
  inner.style.setProperty('--rx', '0deg')
  inner.style.setProperty('--ry', '0deg')
  inner.style.setProperty('--tz', '0px')
}

function isInnerSelected(tileId: string): boolean {
  const sel = store.selected
  return Boolean(sel && sel.clusterId === props.clusterId && sel.tileId === props.folder.id && sel.innerTileId === tileId)
}

function clearHoldTimer() {
  if (holdTimer != null) {
    window.clearTimeout(holdTimer)
    holdTimer = null
  }
}

function getStage(): HTMLElement | null {
  return (rootRef.value?.closest('.cluster-stage') as HTMLElement | null) ?? null
}

function removeListeners() {
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerCancel)
}

function addListeners() {
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerup', onWindowPointerUp)
  window.addEventListener('pointercancel', onWindowPointerCancel)
}

function beginDrag(clientX: number, clientY: number) {
  if (dragging.value) return
  const stage = getStage()
  if (!stage) return
  const ok = store.beginMoveGesture(props.clusterId, props.folder.id, clientX, clientY, stage.getBoundingClientRect())
  if (!ok) return
  dragging.value = true
  holding.value = false
  clearHoldTimer()
  document.body.classList.add('is-dragging-tile')
}

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  if (!e.isPrimary) return
  const target = e.target as HTMLElement | null
  // 内部磁贴自己处理交互；只有未命中内部磁贴时才拖动整个文件夹
  if (target) {
    const innerShell = target.closest('.tile-shell')
    if (innerShell && innerShell !== rootRef.value) return
  }
  if (store.gesture) return
  e.preventDefault()
  startX = lastX = e.clientX
  startY = lastY = e.clientY
  activePointerId = e.pointerId
  const rootRect = rootRef.value?.getBoundingClientRect()
  pressRect = rootRect
    ? { left: rootRect.left, top: rootRect.top, width: rootRect.width, height: rootRect.height }
    : null
  pressed.value = true
  moved = false
  dragging.value = false
  applyPressTilt(e.clientX, e.clientY)
  addListeners()

  if (!props.editMode) {
    holding.value = true
    holdTimer = window.setTimeout(() => {
      holdTimer = null
      if (pressed.value && !moved) {
        holding.value = false
        beginDrag(lastX, lastY)
      }
    }, LONG_PRESS_MS)
  }
}

function onWindowPointerMove(e: PointerEvent) {
  if (!pressed.value) return
  if (activePointerId != null && e.pointerId !== activePointerId) return
  lastX = e.clientX
  lastY = e.clientY
  applyPressTilt(e.clientX, e.clientY)
  const distance = Math.hypot(e.clientX - startX, e.clientY - startY)
  if (dragging.value) {
    const stage = getStage()
    if (stage) store.updateGesture(e.clientX, e.clientY, stage.getBoundingClientRect())
    return
  }
  if (holding.value && distance > 7) {
    clearHoldTimer()
    holding.value = false
    moved = true
    pressed.value = false
    resetPressTilt()
    removeListeners()
    return
  }
  if (props.editMode && distance > 5) {
    beginDrag(e.clientX, e.clientY)
  }
}

function finishPress() {
  clearHoldTimer()
  holding.value = false
  pressed.value = false
  dragging.value = false
  resetPressTilt()
  removeListeners()
  document.body.classList.remove('is-dragging-tile')
}

function onWindowPointerUp(e: PointerEvent) {
  if (activePointerId != null && e.pointerId !== activePointerId) return
  clearHoldTimer()
  holding.value = false
  removeListeners()
  if (dragging.value) {
    dragging.value = false
    pressed.value = false
    resetPressTilt()
    document.body.classList.remove('is-dragging-tile')
    const result = store.endGesture()
    if (!result.ok && result.message) message.warning(result.message, { duration: 3600 })
    return
  }
  const wasPressed = pressed.value
  pressed.value = false
  resetPressTilt()
  if (!wasPressed || moved) return
  if (props.editMode) {
    store.selectTile(props.clusterId, props.folder.id)
    getStage()?.focus({ preventScroll: true })
  }
}

function onWindowPointerCancel(e: PointerEvent) {
  if (activePointerId != null && e.pointerId !== activePointerId) return
  if (dragging.value) store.cancelGesture()
  finishPress()
}

function onResizeDown(e: PointerEvent, corner: ResizeCorner = 'se') {
  if (e.button !== 0) return
  e.preventDefault()
  e.stopPropagation()
  if (!store.beginResizeGesture(props.clusterId, props.folder.id, e.clientX, e.clientY, corner)) return
  resizing.value = true
  window.addEventListener('pointermove', onResizeMove)
  window.addEventListener('pointerup', onResizeUp)
  window.addEventListener('pointercancel', onResizeCancel)
}

function onResizeMove(e: PointerEvent) {
  if (!resizing.value) return
  store.updateResizeGesture(e.clientX, e.clientY)
}

function cleanupResizeListeners() {
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', onResizeUp)
  window.removeEventListener('pointercancel', onResizeCancel)
}

function onResizeUp() {
  if (!resizing.value) return
  resizing.value = false
  cleanupResizeListeners()
  const result = store.endGesture()
  if (!result.ok && result.message) message.warning(result.message, { duration: 3600 })
}

function onResizeCancel() {
  if (!resizing.value) return
  resizing.value = false
  cleanupResizeListeners()
  store.cancelGesture()
}

watch(
  () => store.gesture,
  (value) => {
    if (!value) {
      if (dragging.value) finishPress()
      if (resizing.value) {
        resizing.value = false
        cleanupResizeListeners()
      }
    }
  },
)

onBeforeUnmount(() => {
  clearHoldTimer()
  removeListeners()
  cleanupResizeListeners()
  if (dragging.value || resizing.value) store.cancelGesture()
  document.body.classList.remove('is-dragging-tile')
})
</script>

<template>
  <div
    ref="rootRef"
    class="tile-shell folder-shell"
    :class="shellClasses"
    :style="shellStyle"
    :data-folder-id="folder.id"
    @pointerdown="onPointerDown"
    @contextmenu.prevent
  >
    <div ref="innerRef" class="tile-inner folder-inner">
      <ClusterBackgroundView v-if="background.enabled" :background="background" :cols="cols" :rows="rows" />
      <div class="folder-tile-layer">
        <TileItem
          v-for="tile in innerTiles"
          :key="tile.id"
          :tile="tile"
          :cluster-id="clusterId"
          :folder-id="folder.id"
          :display="{ x: tile.x, y: tile.y, w: tile.w, h: tile.h }"
          :edit-mode="editMode"
          :selected="isInnerSelected(tile.id)"
          embedded
          :transparent="background.enabled"
        />
      </div>
      <div class="tile-edge" aria-hidden="true"></div>
    </div>

    <template v-if="showResizeHandle">
      <button
        v-for="corner in RESIZE_CORNERS"
        :key="corner"
        type="button"
        class="tile-resize-handle"
        :class="`is-${corner}`"
        :title="RESIZE_CORNER_TITLES[corner]"
        :aria-label="RESIZE_CORNER_TITLES[corner]"
        tabindex="-1"
        @pointerdown="onResizeDown($event, corner)"
        @click.stop
        @contextmenu.stop.prevent
      ></button>
    </template>
  </div>
</template>
