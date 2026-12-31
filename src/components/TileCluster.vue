<script setup lang="ts">
import { computed, ref } from 'vue'
import { useDialog, useMessage } from 'naive-ui'
import { ChevronLeft, ChevronRight, FolderPlus, Plus, Trash2 } from 'lucide-vue-next'
import type { Placement, Tile, TileCluster } from '@/types/launcher'
import { useLauncherStore } from '@/stores/launcher'
import {
  CELL,
  GAP,
  PITCH,
  cellRect,
  contentExtent,
  gridDimensions,
  tileCssRect,
} from '@/utils/grid'
import TileItem from './TileItem.vue'
import FolderItem from './FolderItem.vue'
import ClusterBackgroundView from './ClusterBackgroundView.vue'

const props = defineProps<{
  cluster: TileCluster
  index: number
  total: number
}>()

const store = useLauncherStore()
const dialog = useDialog()
const message = useMessage()

const stageRef = ref<HTMLElement | null>(null)

const settings = computed(() => store.settings)
const cluster = computed(() => props.cluster)

const contentAll = computed(() => Math.max(1, store.contentExtentOfCluster(cluster.value)))
const activeContentExtent = computed(() => contentExtent(cluster.value.tiles, settings.value.layoutMode))

/** 手势落点所在簇（拖拽跨簇时为悬停的目标簇；源簇通过 gestureHere 隐藏被拖磁贴） */
const gestureAtTarget = computed(() => {
  const g = store.gesture
  if (!g) return null
  return (g.targetClusterId ?? g.clusterId) === cluster.value.id ? g : null
})

const previewMap = computed<Map<string, Placement> | null>(() => {
  const preview = gestureAtTarget.value?.preview
  if (!preview) return null
  return new Map(preview.map((placement) => [placement.id, { x: placement.x, y: placement.y, w: placement.w, h: placement.h }]))
})

function displayOf(tile: Tile): Placement {
  const map = previewMap.value
  if (map) {
    const preview = map.get(tile.id)
    if (preview) return preview
  }
  return { x: tile.x, y: tile.y, w: tile.w, h: tile.h }
}

const previewLanes = computed(() => {
  if (!gestureAtTarget.value?.preview) return 0
  return contentExtent(gestureAtTarget.value.preview, settings.value.layoutMode)
})

/** 静态布局拖拽时：目标簇由边缘计时器临时扩展出的容量（不会写入 cluster.extent） */
const staticPreviewCapacity = computed(() => {
  const g = gestureAtTarget.value
  if (!g || settings.value.autoLayout) return 0
  return g.staticTempCapacity ?? 0
})

const viewLanes = computed(() => {
  if (settings.value.autoLayout) {
    let lanes = Math.max(contentAll.value, 1)
    // 仅在布局（编辑）模式下预留一格生长通道；普通模式拖拽时只按实际预览范围扩展
    if (store.editMode) lanes = Math.max(lanes, activeContentExtent.value + 1)
    lanes = Math.max(lanes, previewLanes.value)
    return lanes
  }
  // 静态布局：临时布局可以因边缘计时器或推挤溢出而扩展，手势结束/取消后自动回退；
  // 持久化的 cluster.extent 只在放下成功后才更新。
  return Math.max(cluster.value.extent, contentAll.value, previewLanes.value, staticPreviewCapacity.value, 1)
})

const dims = computed(() => gridDimensions(viewLanes.value, settings.value.fixedCount, settings.value.layoutMode))
const viewCols = computed(() => dims.value.cols)
const viewRows = computed(() => dims.value.rows)

const stageStyle = computed<Record<string, string>>(() => ({
  width: `${viewCols.value * PITCH - GAP}px`,
  height: `${viewRows.value * PITCH - GAP}px`,
}))

const gridCells = computed(() => {
  const cells: Array<{ key: string; x: number; y: number; growth: boolean }> = []
  // 非布局（非编辑）模式下不渲染任何背景网格，包括拖拽过程中
  if (!store.editMode) return cells
  const mode = settings.value.layoutMode
  const growthStart = activeContentExtent.value
  for (let lane = 0; lane < viewLanes.value; lane++) {
    const growth = settings.value.autoLayout && lane >= growthStart
    for (let fixed = 0; fixed < settings.value.fixedCount; fixed++) {
      const x = mode === 'fixed-columns' ? fixed : lane
      const y = mode === 'fixed-columns' ? lane : fixed
      cells.push({ key: `${x}-${y}`, x, y, growth })
    }
  }
  return cells
})

function gridCellStyle(x: number, y: number): Record<string, string> {
  return {
    transform: `translate3d(${x * PITCH}px, ${y * PITCH}px, 0)`,
    width: `${CELL}px`,
    height: `${CELL}px`,
  }
}

const dropSlot = computed(() => {
  const g = gestureAtTarget.value
  if (!g || g.kind !== 'move' || !g.target) return null
  const rect = cellRect(g.target)
  return {
    style: {
      transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    },
    invalid: !g.previewValid,
    label: '放置磁贴',
  }
})

const resizeInfo = computed(() => {
  const g = gestureAtTarget.value
  if (!g || g.kind !== 'resize') return null
  const target = g.target ?? g.unit
  const left = Math.min(target.x * PITCH + target.w * PITCH - GAP + 8, viewCols.value * PITCH - 70)
  return {
    w: g.candidate.w,
    h: g.candidate.h,
    valid: g.previewValid,
    style: {
      transform: `translate3d(${left}px, ${Math.max(0, target.y * PITCH + 2)}px, 0)`,
    },
  }
})

function isTileSelected(tile: Tile): boolean {
  const sel = store.selected
  if (!sel || sel.clusterId !== cluster.value.id || sel.tileId !== tile.id) return false
  // 选中大文件夹内部磁贴时只高亮内部磁贴，不把整个文件夹描边
  if (tile.folder && sel.innerTileId) return false
  return true
}

function onStagePointerDown(e: PointerEvent) {
  if (e.button !== 0) return
  if (e.target === stageRef.value) store.handleStagePointerDown(cluster.value.id)
}

function onStageFocus(e: FocusEvent) {
  const stage = e.currentTarget as HTMLElement | null
  if (!stage) return
  const sel = store.selected
  if (sel && sel.clusterId === cluster.value.id) return
  // 鼠标空白点击不重新选中；键盘 Tab 聚焦时自动选中该簇内首个磁贴
  if (stage.matches(':focus-visible')) store.focusClusterSelection(cluster.value.id)
}

function onTitleInput(e: Event) {
  store.renameCluster(cluster.value.id, (e.target as HTMLInputElement).value)
}

function onMoveCluster(direction: -1 | 1) {
  store.moveCluster(cluster.value.id, direction)
}

function onDeleteCluster() {
  dialog.warning({
    title: '删除分组',
    content: `确定删除「${cluster.value.title || '未命名分组'}」及其中的磁贴吗？`,
    positiveText: '删除分组',
    negativeText: '取消',
    onPositiveClick: () => {
      const result = store.removeCluster(cluster.value.id)
      if (!result.ok && result.message) message.warning(result.message)
    },
  })
}

function onAdjustExtent(delta: number) {
  const result = store.adjustExtent(cluster.value.id, delta)
  if (!result.ok && result.message) message.warning(result.message, { duration: 3000 })
}

function onAddFolder() {
  const result = store.addFolder(cluster.value.id)
  if (!result.ok && result.message) message.warning(result.message, { duration: 3400 })
}

const isActiveCluster = computed(() => store.editMode && store.activeClusterId === cluster.value.id)
</script>

<template>
  <section
    class="cluster-shell"
    :class="{
      'is-active-cluster': isActiveCluster,
      'is-tile-edit': store.editMode,
      'is-normal': !store.editMode,
    }"
    :data-cluster-id="cluster.id"
  >
    <!-- 普通模式：Windows 10 风格分组标题 -->
    <header v-if="!store.editMode" class="cluster-header is-passive">
      <h3 class="cluster-title">{{ cluster.title || '未命名分组' }}</h3>
      <span class="cluster-count">{{ cluster.tiles.length }} 个元素</span>
    </header>

    <!-- 磁贴编辑模式：标题可编辑 + 容器操作 -->
    <header v-else class="cluster-header is-editing" @pointerdown.stop="store.setActiveCluster(cluster.id)">
      <input
        class="cluster-title-input"
        :value="cluster.title"
        placeholder="分组名称"
        maxlength="20"
        aria-label="分组名称"
        @input="onTitleInput"
        @pointerdown.stop
      >
      <div class="cluster-actions">
        <button
          type="button"
          class="cluster-icon-btn"
          title="向前移动分组"
          :disabled="index === 0"
          @click.stop="onMoveCluster(-1)"
        >
          <ChevronLeft :size="15" />
        </button>
        <button
          type="button"
          class="cluster-icon-btn"
          title="向后移动分组"
          :disabled="index === total - 1"
          @click.stop="onMoveCluster(1)"
        >
          <ChevronRight :size="15" />
        </button>
        <button
          type="button"
          class="cluster-icon-btn is-danger"
          title="删除分组"
          @click.stop="onDeleteCluster"
        >
          <Trash2 :size="14" />
        </button>
      </div>
    </header>

    <div
      ref="stageRef"
      class="cluster-stage"
      tabindex="0"
      :style="stageStyle"
      @pointerdown="onStagePointerDown"
      @focus="onStageFocus"
    >
      <ClusterBackgroundView
        v-if="cluster.background.enabled"
        class="cluster-bg-canvas"
        :background="cluster.background"
        :cols="viewCols"
        :rows="viewRows"
      />

      <!-- 网格参考线（编辑 / 拖拽时显示，永不拦截指针） -->
      <div v-if="gridCells.length" class="grid-guide" :style="{ zIndex: 25 }" aria-hidden="true">
        <div
          v-for="cell in gridCells"
          :key="cell.key"
          class="grid-cell"
          :class="{ 'is-growth': cell.growth }"
          :style="gridCellStyle(cell.x, cell.y)"
        ></div>
      </div>

      <template v-for="tile in cluster.tiles" :key="tile.id">
        <FolderItem
          v-if="tile.folder"
          :folder="tile"
          :cluster-id="cluster.id"
          :display="displayOf(tile)"
          :edit-mode="store.editMode"
          :selected="isTileSelected(tile)"
        />
        <TileItem
          v-else
          :tile="tile"
          :cluster-id="cluster.id"
          :display="displayOf(tile)"
          :edit-mode="store.editMode"
          :selected="isTileSelected(tile)"
          :transparent="cluster.background.enabled"
        />
      </template>

      <!-- 拖拽落点占位（显示挤压目标与无效状态） -->
      <div
        v-if="dropSlot"
        class="drop-slot"
        :class="{ 'is-invalid': dropSlot.invalid }"
        :style="dropSlot.style"
        aria-hidden="true"
      >
        <span class="drop-slot-label">{{ dropSlot.invalid ? '空间不足' : dropSlot.label }}</span>
      </div>

      <!-- 缩放手柄拖动时的尺寸气泡 -->
      <div
        v-if="resizeInfo"
        class="resize-badge"
        :class="{ 'is-invalid': !resizeInfo.valid }"
        :style="resizeInfo.style"
        aria-hidden="true"
      >
        {{ resizeInfo.w }} × {{ resizeInfo.h }}
        <span v-if="!resizeInfo.valid"> · 放不下</span>
      </div>
    </div>

    <!-- 磁贴编辑模式页脚：添加磁贴 / 大文件夹 + 静态空行控制 -->
    <footer v-if="store.editMode" class="cluster-footer">
      <button type="button" class="cluster-add-tile" @click="store.openAddTileModal(cluster.id)">
        <Plus :size="14" />
        <span>添加磁贴</span>
      </button>
      <button type="button" class="cluster-add-tile cluster-add-folder" @click="onAddFolder">
        <FolderPlus :size="14" />
        <span>大文件夹</span>
      </button>
      <div v-if="!store.settings.autoLayout" class="extent-control" title="静态视图：空行/空列由你手动管理">
        <span class="extent-label">静态空{{ store.expansionUnitWord }}</span>
        <button type="button" class="extent-btn" aria-label="减少空行/空列" @click="onAdjustExtent(-1)">−</button>
        <b class="extent-value">{{ viewLanes }}</b>
        <button type="button" class="extent-btn" aria-label="增加空行/空列" @click="onAdjustExtent(1)">+</button>
      </div>
      <span v-else class="cluster-auto-hint">自动整理 · 空{{ store.expansionUnitWord }}自动消除</span>
    </footer>
  </section>
</template>
