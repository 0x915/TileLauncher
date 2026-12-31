<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { Maximize2, Minimize2, Minus } from 'lucide-vue-next'
import { useLauncherStore } from '@/stores/launcher'
import StartMenu from './StartMenu.vue'

const store = useLauncherStore()

interface WindowRect {
  x: number
  y: number
  width: number
  height: number
}

type ResizeDir = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const STORAGE_KEY = 'tileflow.desktop.window.v1'
const MIN_WIDTH = 520
const MIN_HEIGHT = 420
const APP_LIST_PUSH_WIDTH = 236
const WIDTH_PRESETS = [1280, 1100, 960, 800, 640]
const RESIZE_DIRS: ResizeDir[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

const workspaceRef = ref<HTMLElement | null>(null)
const workspace = reactive({ width: 0, height: 0 })
const rect = reactive<WindowRect>({ x: 0, y: 0, width: 1100, height: 700 })
const restoreRect = ref<WindowRect | null>(null)
const maximized = ref(false)
const minimized = ref(false)
const dragging = ref(false)
const resizing = ref(false)

const displayRect = computed<WindowRect>(() => {
  if (maximized.value) return { x: 0, y: 0, width: workspace.width, height: workspace.height }
  return { ...rect }
})

const windowStyle = computed<Record<string, string>>(() => ({
  left: `${displayRect.value.x}px`,
  top: `${displayRect.value.y}px`,
  width: `${displayRect.value.width}px`,
  height: `${displayRect.value.height}px`,
}))

const stateText = computed(() => {
  if (minimized.value) return '最小化'
  if (maximized.value) return '最大化'
  return '窗口'
})

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function clampWindowRect(input: WindowRect, areaWidth: number, areaHeight: number): WindowRect {
  const maxW = Math.max(1, areaWidth)
  const maxH = Math.max(1, areaHeight)
  const minW = Math.min(MIN_WIDTH, maxW)
  const minH = Math.min(MIN_HEIGHT, maxH)
  const width = clamp(Math.round(input.width), minW, maxW)
  const height = clamp(Math.round(input.height), minH, maxH)
  return {
    x: clamp(Math.round(input.x), 0, Math.max(0, maxW - width)),
    y: clamp(Math.round(input.y), 0, Math.max(0, maxH - height)),
    width,
    height,
  }
}

function readSavedRect(): WindowRect | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<WindowRect>
    if (
      typeof data.x === 'number' && Number.isFinite(data.x)
      && typeof data.y === 'number' && Number.isFinite(data.y)
      && typeof data.width === 'number' && Number.isFinite(data.width)
      && typeof data.height === 'number' && Number.isFinite(data.height)
    ) {
      return { x: data.x, y: data.y, width: data.width, height: data.height }
    }
  } catch {
    /* ignore corrupted stored state */
  }
  return null
}

function saveRect(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...rect }))
  } catch {
    /* ignore storage failures */
  }
}

function defaultRect(): WindowRect {
  const width = Math.min(1180, Math.max(Math.min(MIN_WIDTH, workspace.width), workspace.width - 48))
  const height = Math.min(720, Math.max(Math.min(MIN_HEIGHT, workspace.height), workspace.height - 40))
  return clampWindowRect(
    {
      x: Math.max(0, (workspace.width - width) / 2),
      y: Math.max(0, (workspace.height - height) / 2),
      width,
      height,
    },
    workspace.width,
    workspace.height,
  )
}

let workspaceObserver: ResizeObserver | null = null
let dragStart: { px: number; py: number; x: number; y: number } | null = null
let resizeStart: { px: number; py: number; rect: WindowRect; dir: ResizeDir } | null = null

function measureWorkspace(): void {
  const el = workspaceRef.value
  if (!el) return
  workspace.width = el.clientWidth
  workspace.height = el.clientHeight
  if (maximized.value) return
  Object.assign(rect, clampWindowRect(rect, workspace.width, workspace.height))
}

function startDrag(e: PointerEvent): void {
  if (e.button !== 0 || maximized.value) return
  if ((e.target as HTMLElement | null)?.closest('button')) return
  dragStart = { px: e.clientX, py: e.clientY, x: rect.x, y: rect.y }
  dragging.value = true
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', stopDrag)
  window.addEventListener('pointercancel', stopDrag)
  e.preventDefault()
}

function onDragMove(e: PointerEvent): void {
  if (!dragStart) return
  rect.x = clamp(dragStart.x + e.clientX - dragStart.px, 0, Math.max(0, workspace.width - rect.width))
  rect.y = clamp(dragStart.y + e.clientY - dragStart.py, 0, Math.max(0, workspace.height - rect.height))
}

function stopDrag(): void {
  if (!dragStart) return
  dragStart = null
  dragging.value = false
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', stopDrag)
  window.removeEventListener('pointercancel', stopDrag)
  saveRect()
}

function startResize(e: PointerEvent, dir: ResizeDir): void {
  if (e.button !== 0 || maximized.value) return
  resizeStart = { px: e.clientX, py: e.clientY, rect: { ...rect }, dir }
  resizing.value = true
  window.addEventListener('pointermove', onResizeMove)
  window.addEventListener('pointerup', stopResize)
  window.addEventListener('pointercancel', stopResize)
  e.preventDefault()
  e.stopPropagation()
}

function onResizeMove(e: PointerEvent): void {
  if (!resizeStart) return
  const { rect: base, dir, px, py } = resizeStart
  const dx = e.clientX - px
  const dy = e.clientY - py
  const minW = Math.min(MIN_WIDTH, workspace.width)
  const minH = Math.min(MIN_HEIGHT, workspace.height)
  let { x, y, width, height } = base

  if (dir.includes('e')) width = clamp(base.width + dx, minW, workspace.width - base.x)
  if (dir.includes('w')) {
    const newX = clamp(base.x + dx, 0, base.x + base.width - minW)
    width = base.x + base.width - newX
    x = newX
  }
  if (dir.includes('s')) height = clamp(base.height + dy, minH, workspace.height - base.y)
  if (dir.includes('n')) {
    const newY = clamp(base.y + dy, 0, base.y + base.height - minH)
    height = base.y + base.height - newY
    y = newY
  }
  rect.x = x
  rect.y = y
  rect.width = width
  rect.height = height
}

function stopResize(): void {
  if (!resizeStart) return
  resizeStart = null
  resizing.value = false
  window.removeEventListener('pointermove', onResizeMove)
  window.removeEventListener('pointerup', stopResize)
  window.removeEventListener('pointercancel', stopResize)
  saveRect()
}

function toggleMaximize(): void {
  if (minimized.value) minimized.value = false
  if (maximized.value) {
    maximized.value = false
    if (restoreRect.value) Object.assign(rect, clampWindowRect(restoreRect.value, workspace.width, workspace.height))
    restoreRect.value = null
  } else {
    restoreRect.value = { ...rect }
    maximized.value = true
  }
  saveRect()
}

function minimizeWindow(): void {
  minimized.value = true
  stopDrag()
  stopResize()
}

function activateWindow(): void {
  minimized.value = false
}

/** 展开左侧面板：保持窗口左上角固定，仅向右增加窗口宽度（配合 CSS 过渡动画） */
function expandWindowForLeftPanel(width: number): void {
  if (maximized.value || width <= 0) return
  // 左上角固定：窗口最大宽度受当前右边界到工作区右边缘限制
  const maxW = Math.max(1, workspace.width - rect.x)
  const newWidth = Math.min(maxW, rect.width + width)
  if (newWidth <= rect.width) return
  rect.width = newWidth
  Object.assign(rect, clampWindowRect(rect, workspace.width, workspace.height))
  saveRect()
}

/** 收起左侧面板：保持窗口左上角固定，仅向右收缩窗口宽度（配合 CSS 过渡动画） */
function shrinkWindowForLeftPanel(width: number): void {
  if (maximized.value || width <= 0) return
  const minW = Math.min(MIN_WIDTH, workspace.width)
  const newWidth = Math.max(minW, rect.width - width)
  if (newWidth === rect.width) return
  rect.width = newWidth
  Object.assign(rect, clampWindowRect(rect, workspace.width, workspace.height))
  saveRect()
}

let panelWidthWatchReady = false
let pendingPanelDelta = 0
let panelWidthRaf: number | null = null

/** 与 Vue 应用列表 enter/leave 过渡对齐到同一帧后，再改变窗口宽度 */
function queuePanelWidthDelta(delta: number): void {
  pendingPanelDelta += delta
  if (panelWidthRaf !== null) return
  // Vue Transition 使用双 rAF 启动 enter/leave，窗口宽度也延后两帧以保证同步
  panelWidthRaf = requestAnimationFrame(() => {
    panelWidthRaf = requestAnimationFrame(() => {
      panelWidthRaf = null
      const deltaNow = pendingPanelDelta
      pendingPanelDelta = 0
      if (deltaNow > 0) expandWindowForLeftPanel(deltaNow)
      else if (deltaNow < 0) shrinkWindowForLeftPanel(-deltaNow)
    })
  })
}

watch(
  () => store.ui.appListOpen,
  (open, wasOpen) => {
    if (!panelWidthWatchReady || open === wasOpen) return
    if (store.settings.appListMode !== 'push') return
    queuePanelWidthDelta(open ? APP_LIST_PUSH_WIDTH : -APP_LIST_PUSH_WIDTH)
  },
)

watch(
  () => store.settings.appListMode,
  (mode, oldMode) => {
    if (!panelWidthWatchReady || mode === oldMode || !store.ui.appListOpen) return
    // 切换展开方式没有列表宽度过渡，直接补偿窗口宽度
    if (mode === 'push') expandWindowForLeftPanel(APP_LIST_PUSH_WIDTH)
    else shrinkWindowForLeftPanel(APP_LIST_PUSH_WIDTH)
  },
)

function applyWidthPreset(width: number): void {
  minimized.value = false
  if (maximized.value) {
    maximized.value = false
    if (restoreRect.value) Object.assign(rect, restoreRect.value)
    restoreRect.value = null
  }
  const nextWidth = clamp(width, Math.min(MIN_WIDTH, workspace.width), Math.max(1, workspace.width))
  rect.width = nextWidth
  rect.x = clamp(Math.round((workspace.width - nextWidth) / 2), 0, Math.max(0, workspace.width - nextWidth))
  Object.assign(rect, clampWindowRect(rect, workspace.width, workspace.height))
  saveRect()
}

onMounted(() => {
  const el = workspaceRef.value
  if (el) {
    workspace.width = el.clientWidth
    workspace.height = el.clientHeight
  }
  const saved = readSavedRect()
  Object.assign(rect, clampWindowRect(saved ?? defaultRect(), workspace.width, workspace.height))
  if (el && typeof ResizeObserver !== 'undefined') {
    workspaceObserver = new ResizeObserver(() => measureWorkspace())
    workspaceObserver.observe(el)
  }
  panelWidthWatchReady = true
})

onBeforeUnmount(() => {
  workspaceObserver?.disconnect()
  workspaceObserver = null
  if (panelWidthRaf !== null) {
    cancelAnimationFrame(panelWidthRaf)
    panelWidthRaf = null
  }
  stopDrag()
  stopResize()
})

watch(
  () => [workspace.width, workspace.height],
  () => {
    if (workspace.width > 0 && workspace.height > 0 && !maximized.value) {
      Object.assign(rect, clampWindowRect(rect, workspace.width, workspace.height))
    }
  },
)
</script>

<template>
  <div class="desktop-shell" aria-label="虚拟桌面测试环境">
    <div ref="workspaceRef" class="desktop-workspace">
      <section
        v-show="!minimized"
        class="virtual-window"
        :class="{ 'is-maximized': maximized, 'is-dragging': dragging, 'is-resizing': resizing }"
        :style="windowStyle"
        aria-label="TileFlow 启动器测试窗口"
      >
        <header
          class="virtual-window-titlebar"
          @pointerdown="startDrag"
          @dblclick="toggleMaximize"
        >
          <div class="virtual-window-title">
            <span class="virtual-window-dot" aria-hidden="true"></span>
            <span class="virtual-window-name">TileFlow 启动器</span>
            <small>虚拟测试窗口</small>
          </div>
          <span class="virtual-window-size">{{ Math.round(displayRect.width) }} × {{ Math.round(displayRect.height) }}</span>
          <div class="virtual-window-controls" @pointerdown.stop>
            <button type="button" title="最小化到任务栏" aria-label="最小化" @click="minimizeWindow">
              <Minus :size="14" />
            </button>
            <button
              type="button"
              :title="maximized ? '还原窗口' : '最大化窗口'"
              :aria-label="maximized ? '还原窗口' : '最大化窗口'"
              @click="toggleMaximize"
            >
              <component :is="maximized ? Minimize2 : Maximize2" :size="13" />
            </button>
          </div>
        </header>

        <div class="virtual-window-content">
          <StartMenu />
        </div>

        <div
          v-for="dir in RESIZE_DIRS"
          :key="dir"
          class="window-resize-handle"
          :class="`is-${dir}`"
          :aria-hidden="true"
          @pointerdown="startResize($event, dir)"
        ></div>
      </section>
    </div>

    <footer class="desktop-taskbar" aria-label="桌面任务栏">
      <button
        type="button"
        class="taskbar-window-entry"
        :class="{ 'is-minimized': minimized, 'is-maximized': maximized }"
        :title="minimized ? '点击还原窗口' : '当前窗口'"
        @click="activateWindow"
      >
        <span class="taskbar-window-dot" aria-hidden="true"></span>
        <span class="taskbar-window-title">TileFlow 启动器</span>
        <span class="taskbar-window-state">{{ stateText }}</span>
        <span class="taskbar-window-size">{{ Math.round(displayRect.width) }} × {{ Math.round(displayRect.height) }} px</span>
        <span class="taskbar-window-position">X {{ Math.round(displayRect.x) }} · Y {{ Math.round(displayRect.y) }}</span>
      </button>

      <div class="taskbar-width-tools" aria-label="窗口宽度测试预设">
        <span>窗口宽度</span>
        <button
          v-for="w in WIDTH_PRESETS"
          :key="w"
          type="button"
          :class="{ 'is-active': !maximized && !minimized && Math.abs(rect.width - w) < 2 }"
          @click="applyWidthPreset(w)"
        >{{ w }}</button>
      </div>
    </footer>
  </div>
</template>
