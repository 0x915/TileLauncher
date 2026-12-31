<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  NAlert,
  NButton,
  NEmpty,
  NInput,
  NSelect,
  NTabPane,
  NTabs,
  useDialog,
  useMessage,
} from 'naive-ui'
import {
  Brush,
  Info,
  MousePointerClick,
  Play,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-vue-next'
import type { ActionType, ClusterBackground, Tile, TileAction, TileBackground } from '@/types/launcher'
import { useLauncherStore } from '@/stores/launcher'
import { useLaunch } from '@/composables/useLaunch'
import { makeClusterBackground } from '@/utils/clusterBackground'
import { gridDimensions } from '@/utils/grid'
import { resolveIcon, PICKER_ICONS } from '@/utils/icons'
import BackgroundEditor from './BackgroundEditor.vue'
import ClusterBackgroundEditor from './ClusterBackgroundEditor.vue'
import LayoutSettingsForm from './LayoutSettingsForm.vue'

const store = useLauncherStore()
const dialog = useDialog()
const message = useMessage()
const { launchTile } = useLaunch()

type InspectTab = 'tile' | 'cluster' | 'layout'
const activeTab = ref<InspectTab>('tile')

watch(
  () => store.selected?.tileId,
  (tileId) => {
    if (tileId) activeTab.value = 'tile'
  },
)

const selected = computed(() => store.selected)
const selectedTile = computed<Tile | null>(() => store.selectedTile)
const selectedFolder = computed<Tile | null>(() => store.selectedFolderTile)
const isInnerSelected = computed(() => Boolean(selected.value?.innerTileId))
const isFolderSelected = computed(() => Boolean(selectedFolder.value && !isInnerSelected.value))
const selectedFolderBackground = computed<ClusterBackground>(() => selectedFolder.value?.folder?.background ?? makeClusterBackground(true))

const actionTypeOptions = [
  { label: '应用 App', value: 'app' },
  { label: '网址 URL', value: 'url' },
  { label: '命令 Command', value: 'command' },
  { label: '文件夹 Folder', value: 'folder' },
]

const targetPlaceholder = computed(() => {
  const type = selectedTile.value?.action?.type ?? 'app'
  if (type === 'url') return 'https://example.com'
  if (type === 'command') return 'wt.exe'
  if (type === 'folder') return 'C:\\Users\\Lin\\Documents'
  return 'msedge'
})

const tileLaunchKey = computed(() => (selectedTile.value ? `tile:${selectedTile.value.id}` : ''))
const tileLaunching = computed(() => Boolean(tileLaunchKey.value && store.launching[tileLaunchKey.value]))

function updateFields(patch: Partial<Pick<Tile, 'title' | 'subtitle' | 'icon' | 'action'>>) {
  const refValue = selected.value
  if (!refValue) return
  store.updateTileFields(refValue.clusterId, refValue.tileId, patch, refValue.innerTileId)
}

function updateAction(patch: Partial<TileAction>) {
  const tile = selectedTile.value
  if (!tile) return
  const base: TileAction = {
    type: tile.action?.type ?? 'app',
    target: tile.action?.target ?? '',
    args: tile.action?.args,
  }
  updateFields({ action: { ...base, ...patch } })
}

function onActionType(value: string | number) {
  updateAction({ type: value as ActionType })
}

function onTitle(value: string) {
  updateFields({ title: value })
}

function onSubtitle(value: string) {
  updateFields({ subtitle: value })
}

function onIcon(name: string) {
  updateFields({ icon: name })
}

function onTileBackground(bg: TileBackground) {
  const refValue = selected.value
  if (!refValue) return
  store.updateTileBackground(refValue.clusterId, refValue.tileId, bg, refValue.innerTileId)
}

function onFolderBackground(background: ClusterBackground) {
  const folder = selectedFolder.value
  const refValue = selected.value
  if (!folder || !refValue || !folder.folder) return
  store.updateFolderBackground(refValue.clusterId, folder.id, background)
}

function onAddFolderTile() {
  const folder = selectedFolder.value
  const refValue = selected.value
  if (!folder || !refValue) return
  const result = store.addFolderTile(refValue.clusterId, folder.id)
  if (!result.ok && result.message) message.warning(result.message, { duration: 3000 })
}

function onSelectParentFolder() {
  const folder = selectedFolder.value
  const refValue = selected.value
  if (!folder || !refValue) return
  store.selectTile(refValue.clusterId, folder.id)
}

function testTileLaunch() {
  const refValue = selected.value
  const tile = selectedTile.value
  if (!refValue || !tile) return
  if (store.launching[`tile:${tile.id}`]) return
  void launchTile(refValue.clusterId, tile)
}

const sizeOptions = computed(() => {
  const max = store.maxTileSize
  const options: Array<{ w: number; h: number; key: string }> = []
  for (let w = 1; w <= max.w; w++) {
    for (let h = 1; h <= max.h; h++) {
      options.push({ w, h, key: `${w}x${h}` })
    }
  }
  return options
})

function sizePreviewStyle(w: number, h: number): Record<string, string> {
  return {
    width: `${w * 10}px`,
    height: `${h * 10}px`,
  }
}

function onResize(w: number, h: number) {
  const refValue = selected.value
  if (!refValue) return
  const result = store.resizeTile(refValue.clusterId, refValue.tileId, w, h)
  if (!result.ok && result.message) message.warning(result.message, { duration: 3400 })
}

function confirmDeleteSelected() {
  const refValue = selected.value
  const tile = selectedTile.value
  if (!refValue || !tile) return
  if (refValue.innerTileId && selectedFolder.value) {
    const result = store.removeInnerTile(refValue.clusterId, refValue.tileId, refValue.innerTileId)
    if (result.ok) message.success(result.message ?? '已删除内部磁贴')
    else if (result.message) message.warning(result.message)
    return
  }
  const isFolder = Boolean(tile.folder)
  dialog.warning({
    title: isFolder ? '删除大文件夹' : '删除磁贴',
    content: isFolder
      ? '确定删除这个大文件夹及其中的所有内部磁贴吗？'
      : `确定删除「${tile.title || '未命名磁贴'}」吗？该操作可在重置演示数据前通过浏览器本地状态保留，但无法撤销。`,
    positiveText: isFolder ? '删除大文件夹' : '删除磁贴',
    negativeText: '取消',
    onPositiveClick: () => {
      const result = store.removeTile(refValue.clusterId, refValue.tileId)
      if (result.ok) message.success(result.message ?? '已删除磁贴')
      else if (result.message) message.warning(result.message)
    },
  })
}

const activeCluster = computed(() => {
  return store.clusters.find((cluster) => cluster.id === store.activeClusterId)
    ?? store.clusters.find((cluster) => cluster.id === selected.value?.clusterId)
    ?? store.clusters[0]
    ?? null
})

const clusterExtent = computed(() => {
  if (!activeCluster.value) return 1
  return store.settings.autoLayout
    ? Math.max(1, store.contentExtentOfCluster(activeCluster.value))
    : Math.max(activeCluster.value.extent, store.contentExtentOfCluster(activeCluster.value), 1)
})

const clusterBgDims = computed(() => {
  if (!activeCluster.value) return { cols: 4, rows: 4 }
  const lanes = Math.max(1, clusterExtent.value)
  const dims = gridDimensions(lanes, store.settings.fixedCount, store.settings.layoutMode)
  return { cols: Math.max(1, Math.min(12, dims.cols)), rows: Math.max(1, Math.min(12, dims.rows)) }
})

const clusterBackground = computed<ClusterBackground>(
  () => activeCluster.value?.background ?? makeClusterBackground(false),
)

function onClusterBackground(background: ClusterBackground) {
  if (!activeCluster.value) return
  store.updateClusterBackground(activeCluster.value.id, background)
}

function onSelectCluster(value: string) {
  store.setActiveCluster(value)
}

function onRenameCluster(value: string) {
  if (activeCluster.value) store.renameCluster(activeCluster.value.id, value)
}

function onAddClusterTile() {
  if (activeCluster.value) store.openAddTileModal(activeCluster.value.id)
}

function onMoveCluster(direction: -1 | 1) {
  if (!activeCluster.value) return
  const result = store.moveCluster(activeCluster.value.id, direction)
  if (!result.ok && result.message) message.warning(result.message)
}

function onDeleteCluster() {
  const cluster = activeCluster.value
  if (!cluster) return
  dialog.warning({
    title: '删除分组',
    content: `确定删除「${cluster.title || '未命名分组'}」吗？容器内的所有磁贴都会被移除。`,
    positiveText: '删除分组',
    negativeText: '取消',
    onPositiveClick: () => {
      const result = store.removeCluster(cluster.id)
      if (result.ok) message.success(result.message ?? '已删除分组')
      else if (result.message) message.warning(result.message)
    },
  })
}

function onAdjustExtent(delta: number) {
  if (!activeCluster.value) return
  const result = store.adjustExtent(activeCluster.value.id, delta)
  if (result.ok && result.message) message.success(result.message, { duration: 2400 })
  else if (result.message) message.warning(result.message, { duration: 3000 })
}

function onResetDemo() {
  dialog.warning({
    title: '重置演示数据',
    content: '将恢复初始的 3 个分组、演示磁贴/大文件夹与背景设置，并重置布局设置。此操作不可撤销。',
    positiveText: '重置为演示数据',
    negativeText: '取消',
    onPositiveClick: () => {
      const result = store.resetDemo()
      message.success(result.message ?? '已重置')
    },
  })
}
</script>

<template>
  <aside class="inspector-panel" aria-label="属性面板">
    <header class="inspector-head">
      <div class="inspector-head-copy">
        <span class="inspector-eyebrow">TILE EDITOR</span>
        <h2>属性面板</h2>
      </div>
      <NButton size="tiny" quaternary @click="store.exitEditMode()">
        退出编辑
      </NButton>
    </header>

    <div class="inspector-context">
      <span class="ctx-chip">
        <MousePointerClick :size="12" />
        交互磁贴 · 可启动
      </span>
      <span class="ctx-hint">自动保存到本地</span>
    </div>

    <NTabs v-model:value="activeTab" type="line" size="small" justify-content="space-evenly" class="inspector-tabs">
      <NTabPane name="tile" tab="磁贴">
        <div class="inspector-scroll">
          <NEmpty v-if="!selectedTile" description="选择一个交互磁贴" class="inspector-empty">
            <template #icon><MousePointerClick :size="30" /></template>
            <template #extra>
              <p class="empty-tip">
                点击任意磁贴编辑标题、图标、启动动作、背景与尺寸。<br>
                右键磁贴可打开快捷菜单；长按可拖动并挤压其他磁贴。
              </p>
            </template>
          </NEmpty>

          <template v-else-if="isFolderSelected && selectedFolder">
            <NAlert type="info" :show-icon="true" :bordered="false" class="inspector-alert">
              <template #icon><Info :size="17" /></template>
              大文件夹是没有标题的子簇容器：内部磁贴可直接点击启动，拖动文件夹空白处可整体移动；内部磁贴的位置由子簇网格自动管理。
            </NAlert>

            <section class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">大文件夹</h3>
                <span class="card-badge">{{ selectedFolder.w }} × {{ selectedFolder.h }}</span>
              </div>
              <p class="card-desc">
                {{ selectedFolder.w * selectedFolder.h }} 个内部栅格 · 已放置 {{ selectedFolder.folder?.tiles.length ?? 0 }} 个磁贴。不支持嵌套子簇。
              </p>
              <div class="action-row">
                <NButton type="primary" size="small" @click="onAddFolderTile">
                  <template #icon><Plus :size="14" /></template>
                  添加内部磁贴
                </NButton>
              </div>
              <NButton size="small" type="error" secondary block @click="confirmDeleteSelected">
                <template #icon><Trash2 :size="14" /></template>
                删除大文件夹
              </NButton>
            </section>

            <section class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">子簇背景</h3>
                <span class="card-badge"><Brush :size="11" /> 全栅格共用</span>
              </div>
              <ClusterBackgroundEditor
                :key="selectedFolder.id"
                :model-value="selectedFolderBackground"
                :cols="selectedFolder.w"
                :rows="selectedFolder.h"
                label="大文件夹"
                @update:model-value="onFolderBackground"
              />
            </section>
          </template>

          <template v-else>
            <section class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">基本信息</h3>
                <span class="card-badge">{{ selectedTile.w }} × {{ selectedTile.h }}</span>
              </div>
              <p v-if="isInnerSelected" class="card-desc">当前编辑大文件夹内部磁贴，位置与背景由所属子簇统一管理。</p>
              <div v-if="isInnerSelected" class="action-row">
                <NButton size="small" secondary @click="onSelectParentFolder">
                  返回所属大文件夹
                </NButton>
              </div>
              <div class="field">
                <label class="field-label">标题</label>
                <NInput :value="selectedTile.title" size="small" placeholder="磁贴标题" maxlength="40" @update:value="onTitle" />
              </div>
              <div class="field">
                <label class="field-label">副标题</label>
                <NInput :value="selectedTile.subtitle ?? ''" size="small" placeholder="可选说明" maxlength="60" @update:value="onSubtitle" />
              </div>
              <div class="field">
                <label class="field-label">图标</label>
                <div class="icon-grid" role="group" aria-label="选择磁贴图标">
                  <button
                    v-for="name in PICKER_ICONS"
                    :key="name"
                    type="button"
                    class="icon-cell"
                    :class="{ 'is-active': selectedTile.icon === name }"
                    :title="name"
                    @click="onIcon(name)"
                  >
                    <component :is="resolveIcon(name)" :size="17" :stroke-width="1.8" />
                  </button>
                </div>
              </div>
            </section>

            <section class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">启动动作</h3>
                <span class="card-badge is-accent">可编辑</span>
              </div>
              <div class="field">
                <label class="field-label">动作类型</label>
                <NSelect
                  :value="selectedTile.action?.type ?? 'app'"
                  :options="actionTypeOptions"
                  size="small"
                  @update:value="onActionType"
                />
              </div>
              <div class="field">
                <label class="field-label">启动目标</label>
                <NInput
                  :value="selectedTile.action?.target ?? ''"
                  size="small"
                  :placeholder="targetPlaceholder"
                  @update:value="(value: string) => updateAction({ target: value })"
                />
              </div>
              <div v-if="(selectedTile.action?.type ?? 'app') === 'app' || (selectedTile.action?.type ?? 'app') === 'command'" class="field">
                <label class="field-label">启动参数</label>
                <NInput
                  :value="selectedTile.action?.args ?? ''"
                  size="small"
                  placeholder="可选，例如 -p PowerShell"
                  @update:value="(value: string) => updateAction({ args: value || undefined })"
                />
              </div>
              <NAlert type="info" :show-icon="false" :bordered="false" class="inspector-note">
                提交后由 FastAPI 模拟后端打印日志并返回 running / failed；目标的参数包含 <code>fail</code>、<code>error</code> 或 <code>denied</code> 时触发模拟失败。
              </NAlert>
              <div class="action-row">
                <NButton type="primary" size="small" :loading="tileLaunching" :disabled="tileLaunching" @click="testTileLaunch">
                  <template #icon><Play :size="14" /></template>
                  测试启动
                </NButton>
                <span class="action-row-hint">仅模拟，不会真正打开程序</span>
              </div>
            </section>

            <section v-if="!isInnerSelected" class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">磁贴尺寸</h3>
                <span class="card-badge is-accent">{{ selectedTile.w }} × {{ selectedTile.h }}</span>
              </div>
              <div class="size-grid" role="group" aria-label="选择磁贴尺寸">
                <button
                  v-for="option in sizeOptions"
                  :key="option.key"
                  type="button"
                  class="size-option"
                  :class="{ 'is-active': selectedTile.w === option.w && selectedTile.h === option.h }"
                  :title="`调整为 ${option.w}×${option.h}`"
                  @click="onResize(option.w, option.h)"
                >
                  <span class="size-preview">
                    <i :style="sizePreviewStyle(option.w, option.h)"></i>
                  </span>
                  <span class="size-label">{{ option.w }}×{{ option.h }}</span>
                </button>
              </div>
              <p class="card-desc">
                最小 1×1，当前上限 {{ store.maxTileSize.w }}×{{ store.maxTileSize.h }}（随扩展方向旋转）。
                也可拖拽选中磁贴右下角手柄实时缩放，碰撞的磁贴会沿扩展方向被挤压。
              </p>
            </section>

            <section v-if="!isInnerSelected" class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">磁贴背景</h3>
                <span class="card-badge"><Brush :size="11" /> 实时预览</span>
              </div>
              <BackgroundEditor :model-value="selectedTile.bg" @update:model-value="onTileBackground" />
            </section>

            <section class="inspector-card is-danger">
              <NButton size="small" type="error" secondary block @click="confirmDeleteSelected">
                <template #icon><Trash2 :size="14" /></template>
                {{ isInnerSelected ? '删除内部磁贴' : '删除磁贴' }}
              </NButton>
            </section>
          </template>
        </div>
      </NTabPane>

      <NTabPane name="cluster" tab="分组">
        <div class="inspector-scroll">
          <template v-if="activeCluster">
            <div class="cluster-switcher">
              <button
                v-for="item in store.clusters"
                :key="item.id"
                type="button"
                class="cluster-switch-chip"
                :class="{ 'is-active': item.id === activeCluster.id }"
                @click="onSelectCluster(item.id)"
              >
                {{ item.title || '未命名分组' }}
              </button>
            </div>

            <NAlert type="info" :show-icon="true" :bordered="false" class="inspector-alert">
              <template #icon><Info :size="17" /></template>
              分组是磁贴容器：容器参与启动器整体布局，磁贴只在所属容器内部排布、挤压与自动整理。
            </NAlert>

            <section class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">容器信息</h3>
                <span class="card-badge">{{ store.settings.autoLayout ? '自动整理' : '静态视图' }}</span>
              </div>
              <div class="field">
                <label class="field-label">分组名称</label>
                <NInput
                  :value="activeCluster.title"
                  size="small"
                  placeholder="分组名称"
                  maxlength="20"
                  @update:value="onRenameCluster"
                />
              </div>
              <div class="stat-grid">
                <div class="stat-cell">
                  <span>磁贴</span>
                  <b>{{ activeCluster.tiles.length }}</b>
                </div>
                <div class="stat-cell">
                  <span>固定{{ store.fixedUnitWord }}数</span>
                  <b>{{ store.settings.fixedCount }}</b>
                </div>
                <div class="stat-cell">
                  <span>{{ store.expansionUnitWord }}通道</span>
                  <b>{{ clusterExtent }}</b>
                </div>
              </div>
              <p class="card-desc">
                当前按 <b>固定{{ store.fixedUnitWord }}数 · {{ store.expansionDirectionLabel }}</b> 排布，占用 {{ clusterExtent }} 条{{ store.expansionUnitWord }}通道。
              </p>
            </section>

            <section class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">分组背景</h3>
                <span class="card-badge"><Brush :size="11" /> 全栅格共用</span>
              </div>
              <ClusterBackgroundEditor
                :key="activeCluster.id"
                :model-value="clusterBackground"
                :cols="clusterBgDims.cols"
                :rows="clusterBgDims.rows"
                label="分组"
                @update:model-value="onClusterBackground"
              />
            </section>

            <section class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">容器操作</h3>
              </div>
              <NButton type="primary" size="small" block @click="onAddClusterTile">
                <template #icon><Plus :size="14" /></template>
                向此分组添加磁贴
              </NButton>
              <div class="action-row">
                <NButton size="small" secondary :disabled="store.clusters.findIndex((c) => c.id === activeCluster?.id) <= 0" @click="onMoveCluster(-1)">
                  向前移动
                </NButton>
                <NButton
                  size="small"
                  secondary
                  :disabled="store.clusters.findIndex((c) => c.id === activeCluster?.id) >= store.clusters.length - 1"
                  @click="onMoveCluster(1)"
                >
                  向后移动
                </NButton>
              </div>
              <NButton size="small" type="error" secondary block :disabled="store.clusters.length <= 1" @click="onDeleteCluster">
                <template #icon><Trash2 :size="14" /></template>
                删除分组
              </NButton>
              <p class="card-desc">调整分组顺序只改变容器在启动器中的排列，不改变容器内部磁贴布局。</p>
            </section>

            <section class="inspector-card">
              <div class="card-title-row">
                <h3 class="card-title">空{{ store.expansionUnitWord }}管理</h3>
                <span class="card-badge" :class="{ 'is-accent': store.settings.autoLayout }">
                  {{ store.settings.autoLayout ? '自动消除' : '静态保留' }}
                </span>
              </div>
              <template v-if="store.settings.autoLayout">
                <p class="card-desc">
                  自动布局已开启：扩展方向（{{ store.expansionDirectionLabel }}）上的空{{ store.expansionUnitWord }}会在拖拽、缩放、删除后自动消除，并向末端自动生长。
                </p>
              </template>
              <template v-else>
                <p class="card-desc">
                  静态视图：空{{ store.expansionUnitWord }}由你手动管理并原样保留。增加一条空{{ store.expansionUnitWord }}后即可把磁贴拖入或放置到空白区域。
                </p>
                <div class="extent-stepper">
                  <NButton size="small" secondary circle :disabled="clusterExtent <= 1" aria-label="减少空行/空列" @click="onAdjustExtent(-1)">−</NButton>
                  <div class="extent-readout">
                    <b>{{ clusterExtent }}</b>
                    <span>条{{ store.expansionUnitWord }}通道（含空{{ store.expansionUnitWord }}）</span>
                  </div>
                  <NButton size="small" secondary circle aria-label="增加空行/空列" @click="onAdjustExtent(1)">+</NButton>
                </div>
              </template>
            </section>
          </template>
          <NEmpty v-else description="暂无分组" class="inspector-empty" />
        </div>
      </NTabPane>

      <NTabPane name="layout" tab="布局">
        <div class="inspector-scroll">
          <LayoutSettingsForm />
          <section class="inspector-card">
            <div class="card-title-row">
              <h3 class="card-title">交互规则</h3>
            </div>
            <ul class="rule-list">
              <li><b>推动挤压：</b>固定列数时磁贴向下推挤；固定行数时向右推挤，被挤压者继续传递。</li>
              <li><b>尺寸：</b>最小 1×1；默认短边 ≤ 2、长边 ≤ 4，随扩展方向旋转为 2×4 或 4×2。</li>
              <li><b>自动 vs 静态：</b>自动仅消除扩展方向上的空{{ store.expansionUnitWord }}；静态完整保留空位，可手动增删空{{ store.expansionUnitWord }}。</li>
            </ul>
          </section>
          <section class="inspector-card is-danger">
            <NButton size="small" secondary block @click="onResetDemo">
              <template #icon><RotateCcw :size="14" /></template>
              重置为演示数据
            </NButton>
          </section>
        </div>
      </NTabPane>
    </NTabs>
  </aside>
</template>
