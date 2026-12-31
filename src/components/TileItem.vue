<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useMessage } from 'naive-ui'
import { CircleCheck, CircleX, LoaderCircle } from 'lucide-vue-next'
import type { Placement, ResizeCorner, Tile } from '@/types/launcher'
import { useLauncherStore } from '@/stores/launcher'
import { useLaunch } from '@/composables/useLaunch'
import { pointerLight, samplePointerLight } from '@/composables/usePointerLight'
import { backgroundStyle } from '@/utils/backgrounds'
import { clamp, tileCssRect } from '@/utils/grid'
import { resolveIcon } from '@/utils/icons'

const props = withDefaults(defineProps<{
  tile: Tile
  clusterId: string
  display: Placement
  editMode?: boolean
  selected?: boolean
  /** 大文件夹内部磁贴：禁用自身拖动，由所属文件夹管理布局 */
  embedded?: boolean
  /** 所属大文件夹磁贴 id */
  folderId?: string
  /** 透明磁贴表面：让主簇/文件夹的栅格背景透出 */
  transparent?: boolean
}>(), {
  editMode: false,
  selected: false,
  embedded: false,
  transparent: false,
})

const store = useLauncherStore()
const message = useMessage()
const { launchTile } = useLaunch()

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

const iconComp = computed(() => resolveIcon(props.tile.icon))
const bgStyle = computed(() => backgroundStyle(props.tile.bg))
const shellStyle = computed(() => tileCssRect(props.display))

// 磁贴不单独进入 Tab 顺序：所有模式都由所在的簇舞台统一接收键盘导航（Tab 切换簇，方向键选磁贴）
const isFocusable = computed(() => false)
const RESIZE_CORNERS: ResizeCorner[] = ['nw', 'ne', 'sw', 'se']
const RESIZE_CORNER_TITLES: Record<ResizeCorner, string> = {
  nw: '拖动左上角调整大小',
  ne: '拖动右上角调整大小',
  sw: '拖动左下角调整大小',
  se: '拖动右下角调整大小',
}
const launchKey = computed(() => `tile:${props.tile.id}`)
const isLaunching = computed(() => Boolean(store.launching[launchKey.value]))
const launchResult = computed(() => store.launchResults[launchKey.value])

/** 正在被拖动的源磁贴：由全局手势判断，隐藏原磁贴，仅保留幽灵与目标占位 */
const isGhostSource = computed(() => {
  const g = store.gesture
  return Boolean(g && g.kind === 'move' && g.clusterId === props.clusterId && g.tileId === props.tile.id)
})

const isMoving = computed(() => dragging.value || isGhostSource.value)

const showResizeHandle = computed(() => props.selected && props.editMode && !props.embedded && !store.gesture)

const sizeClasses = computed(() => {
  const { w, h } = props.display
  return {
    'is-small': w === 1 && h === 1,
    'is-horizontal': w > h && h === 1,
    'is-tall': h >= 3 && w === 1,
    'is-medium-plus': w >= 2 && h >= 2,
  }
})

const iconSize = computed(() => {
  const { w, h } = props.display
  if (w === 1 && h === 1) return 26
  if (w > h && h === 1) return 30
  if (w >= 2 && h >= 2) return 46
  if (h >= 3) return 34
  return 30
})

const shellClasses = computed(() => ({
  'is-pressed': pressed.value && !isGhostSource.value,
  'is-dragging': isMoving.value,
  'is-resizing': resizing.value,
  'is-selected': props.selected,
  'is-edit-mode': props.editMode,
  'is-ghost-source': isGhostSource.value,
  'has-status': Boolean(launchResult.value),
  'status-failed': launchResult.value?.status === 'failed',
  'status-running': launchResult.value?.status === 'running',
}))

// 按压效果：保留 rotateX / rotateY 的三维倾斜，但把倾斜后的最高角作为支撑面，
// 再用 translateZ 把最高角压回原平面（边缘按压时 z<=0），因此按下的区域向内凹陷、对侧角不会翘起。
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
  // CSS 变换顺序 translateZ(tz) rotateX(rx) rotateY(ry) 下，平面四角旋转后的 z 坐标：
  // z = y * sin(rx) - x * sin(ry) * cos(rx)；先找出最高角（最接近观察者），
  // 再整体下移使最高角最多停在原平面（中心按压时允许整体轻微下沉）。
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

/**
 * 指针光源采样：
 * - 使用磁贴的真实屏幕矩形与指针位置计算高光坐标（可为负值或超出磁贴宽度，即光源在间隙或磁贴外）；
 * - 不判断“哪条边最近”，而是按光源到矩形最近点的距离做连续衰减；
 * - 指针位于两块磁贴的间隙时，两侧磁贴都会各自采样到较强光照。
 */
function updateLight() {
  const root = rootRef.value
  const inner = innerRef.value
  if (!root || !inner) return
  const pressActive = pressed.value && !isGhostSource.value
  if (!pressActive) resetPressTilt()
  if (!pointerLight.active || isGhostSource.value) {
    inner.style.setProperty('--light', '0')
    inner.style.setProperty('--edge-opacity', '0')
    return
  }
  const rect = root.getBoundingClientRect()
  const sample = samplePointerLight(rect)
  inner.style.setProperty('--light', sample.intensity.toFixed(3))
  inner.style.setProperty('--lx', `${sample.lx.toFixed(1)}px`)
  inner.style.setProperty('--ly', `${sample.ly.toFixed(1)}px`)
  inner.style.setProperty('--edge-opacity', (sample.intensity * 0.95).toFixed(3))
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

function removePointerListeners() {
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onWindowPointerUp)
  window.removeEventListener('pointercancel', onWindowPointerCancel)
}

function addPointerListeners() {
  window.addEventListener('pointermove', onWindowPointerMove)
  window.addEventListener('pointerup', onWindowPointerUp)
  window.addEventListener('pointercancel', onWindowPointerCancel)
}

function beginDrag(clientX: number, clientY: number) {
  if (dragging.value) return
  const stage = getStage()
  if (!stage) return
  const ok = store.beginMoveGesture(props.clusterId, props.tile.id, clientX, clientY, stage.getBoundingClientRect())
  if (!ok) return
  dragging.value = true
  holding.value = false
  clearHoldTimer()
  document.body.classList.add('is-dragging-tile')
}

function onPointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  if (!e.isPrimary) return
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
  addPointerListeners()

  if (!props.embedded && !props.editMode) {
    // 普通模式：长按 340ms 后进入拖拽（Windows 10 磁贴按压拖动）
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
  if (props.embedded) return
  const distance = Math.hypot(e.clientX - startX, e.clientY - startY)

  if (dragging.value) {
    const stage = getStage()
    if (stage) store.updateGesture(e.clientX, e.clientY, stage.getBoundingClientRect())
    return
  }

  if (holding.value && distance > 7) {
    // 在长按计时结束前发生明显位移：取消长按与点击
    clearHoldTimer()
    holding.value = false
    moved = true
    pressed.value = false
    resetPressTilt()
    removePointerListeners()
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
  removePointerListeners()
  document.body.classList.remove('is-dragging-tile')
}

function onWindowPointerUp(e: PointerEvent) {
  if (activePointerId != null && e.pointerId !== activePointerId) return
  clearHoldTimer()
  holding.value = false
  removePointerListeners()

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

  // 无位移点击
  if (props.editMode) {
    if (props.embedded && props.folderId) {
      store.selectInnerTile(props.clusterId, props.folderId, props.tile.id)
    } else {
      store.selectTile(props.clusterId, props.tile.id)
    }
    getStage()?.focus({ preventScroll: true })
    return
  }
  if (!props.tile.action) {
    message.warning('该磁贴尚未配置启动动作，请进入编辑模式配置')
    return
  }
  void launchTile(props.clusterId, props.tile)
}

function onWindowPointerCancel(e: PointerEvent) {
  if (activePointerId != null && e.pointerId !== activePointerId) return
  if (dragging.value) {
    store.cancelGesture()
    document.body.classList.remove('is-dragging-tile')
  }
  finishPress()
}

function onContextMenu(e: MouseEvent) {
  e.preventDefault()
  if (props.embedded) return
  store.openContextMenu(e.clientX, e.clientY, props.clusterId, props.tile.id)
}

function onKeyActivate() {
  if (store.editMode) {
    if (props.embedded && props.folderId) {
      store.selectInnerTile(props.clusterId, props.folderId, props.tile.id)
    } else {
      store.selectTile(props.clusterId, props.tile.id)
    }
    return
  }
  if (!props.tile.action) {
    message.warning('该磁贴尚未配置启动动作')
    return
  }
  void launchTile(props.clusterId, props.tile)
}

// ---------------------------------------------------------------------------
// 缩放手柄（仅选中的交互磁贴在编辑模式显示）
// ---------------------------------------------------------------------------
function onResizeDown(e: PointerEvent, corner: ResizeCorner = 'se') {
  if (e.button !== 0) return
  e.preventDefault()
  e.stopPropagation()
  if (!store.beginResizeGesture(props.clusterId, props.tile.id, e.clientX, e.clientY, corner)) return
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

// 外部（如 Esc）取消手势时，重置本地按压状态
watch(
  () => store.gesture,
  (value) => {
    if (!value) {
      if (dragging.value) {
        dragging.value = false
        pressed.value = false
        holding.value = false
        clearHoldTimer()
        removePointerListeners()
        resetPressTilt()
        document.body.classList.remove('is-dragging-tile')
      }
      if (resizing.value) {
        resizing.value = false
        cleanupResizeListeners()
      }
    }
  },
)

// 全局指针位置变化或滚动时重新采样光源
watch(() => pointerLight.version, updateLight)
watch(pressed, updateLight)
watch(
  () => [props.display.x, props.display.y, props.display.w, props.display.h, isGhostSource.value] as const,
  () => {
    nextTick(updateLight)
  },
)

onMounted(() => {
  updateLight()
})

onBeforeUnmount(() => {
  clearHoldTimer()
  removePointerListeners()
  cleanupResizeListeners()
  if (dragging.value || resizing.value) store.cancelGesture()
  document.body.classList.remove('is-dragging-tile')
})
</script>

<template>
  <div
    ref="rootRef"
    class="tile-shell"
    :class="shellClasses"
    :style="shellStyle"
    :data-tile-id="tile.id"
    :tabindex="isFocusable ? 0 : -1"
    :role="isFocusable ? 'button' : undefined"
    :aria-label="`${tile.title}${tile.subtitle ? '，' + tile.subtitle : ''}`"
    :aria-pressed="isFocusable ? selected : undefined"
    @pointerdown="onPointerDown"
    @contextmenu="onContextMenu"
    @keydown.enter.prevent="onKeyActivate"
    @keydown.space.prevent="onKeyActivate"
    @transitionend="updateLight"
  >
    <div ref="innerRef" class="tile-inner" :class="[sizeClasses, { 'is-transparent-surface': transparent }]">
      <div v-if="!transparent" class="tile-bg" :style="bgStyle"></div>
      <div class="tile-content">
        <div class="tile-icon-row">
          <component :is="iconComp" class="tile-icon" :size="iconSize" :stroke-width="1.75" aria-hidden="true" />
        </div>
        <div class="tile-text">
          <div class="tile-title">{{ tile.title || '未命名磁贴' }}</div>
          <div v-if="tile.subtitle" class="tile-subtitle">{{ tile.subtitle }}</div>
        </div>
      </div>
      <div class="tile-edge" aria-hidden="true"></div>
      <div v-if="holding" class="tile-hold-bar" aria-hidden="true"></div>

      <div v-if="isLaunching" class="tile-launch-overlay">
        <LoaderCircle class="spin" :size="22" />
        <span>启动中…</span>
      </div>
      <div
        v-if="launchResult && !isLaunching"
        class="tile-status-chip"
        :class="launchResult.status"
        :title="launchResult.message"
      >
        <component :is="launchResult.status === 'running' ? CircleCheck : CircleX" :size="12" />
        <span>{{ launchResult.status === 'running' ? '运行中' : '失败' }}</span>
      </div>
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
