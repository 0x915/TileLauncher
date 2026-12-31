import { computed, reactive, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import type {
  ClusterBackground,
  FolderContent,
  LaunchInput,
  LaunchLogEntry,
  LaunchResponse,
  LauncherSettings,
  LayoutMode,
  Placement,
  ResizeCorner,
  SelectedRef,
  Tile,
  TileAction,
  TileBackground,
  TileCluster,
} from '@/types/launcher'
import { findApp } from '@/data/apps'
import {
  DEFAULT_SETTINGS,
  STORAGE_KEY,
  createBlankTile,
  createSeedState,
  tileFromApp,
} from '@/data/seed'
import { cloneBackground, makeBackground } from '@/utils/backgrounds'
import {
  cloneClusterBackground,
  makeClusterBackground,
  sanitizeClusterBackground,
} from '@/utils/clusterBackground'
import {
  PITCH,
  clamp,
  clampTileSize,
  contentExtent,
  firstFitPlacement,
  fixedSpan,
  getMaxTileSize,
  isValidPlacement,
  laneStart,
  randomId,
} from '@/utils/grid'
import {
  buildTileUnits,
  compactUnits,
  repackTiles,
  reseatUnits,
  unitsToTilePlacements,
  type TilePlacement,
} from '@/utils/units'
import { fetchHealth, fetchLogs, launchAction as requestLaunch } from '@/services/api'

export type DragKind = 'move' | 'resize'

export interface GestureTraceEntry {
  seq: number
  time: number
  event: string
  detail?: Record<string, unknown>
}

/** 静态布局：拖拽项停留在运行方向边缘时，每隔多久主动追加一条空行/空列 */
export const STATIC_EDGE_GROW_INTERVAL_MS = 500
/** 网格沿扩展方向的最大通道数（与持久化加载时的 99 上限一致） */
export const MAX_STATIC_LANES = 99

export interface GestureState {
  kind: DragKind
  clusterId: string
  /** 当前拖拽落点所属分组（支持跨分组拖拽 / 放置） */
  targetClusterId: string
  /** 按下的磁贴 */
  tileId: string
  /** 起始时的磁贴包围盒（网格坐标） */
  unit: Placement
  /** 当前目标位置包围盒 */
  target: Placement | null
  grabOffsetX: number
  grabOffsetY: number
  pointerX: number
  pointerY: number
  /** 最近一次合法预览的磁贴布局 */
  preview: TilePlacement[] | null
  previewValid: boolean
  origW: number
  origH: number
  startClientX: number
  startClientY: number
  candidate: { w: number; h: number }
  /** 缩放拖拽的角（仅 resize 手势） */
  resizeCorner?: ResizeCorner
  /** 最近一次目标簇舞台左上角（静态边缘计时器重算用） */
  lastStage: { left: number; top: number } | null
  /** 静态布局：本次手势在目标簇临时追加的空行/空列数量（不写入 cluster.extent） */
  staticExtraLanes: number
  /** 静态布局：目标簇当前临时容量；自动布局为 null */
  staticTempCapacity: number | null
  /** 静态布局：被拖动项当前是否贴在运行方向的边缘上 */
  staticAtEdge: boolean
  /** 静态布局：边缘计时器是否正在等待 */
  staticEdgeWaiting: boolean
}

export interface ContextMenuState {
  x: number
  y: number
  clusterId: string
  tileId: string
}

export interface ActionResult {
  ok: boolean
  message?: string
}

export interface AddTileResult extends ActionResult {
  tileId?: string
}

export interface EndGestureResult extends ActionResult {
  kind?: DragKind
}

const ACTION_TYPES: TileAction['type'][] = ['app', 'url', 'command', 'folder']

function normalizeSettings(raw: Partial<LauncherSettings> | null | undefined): LauncherSettings {
  const mode: LayoutMode = raw?.layoutMode === 'fixed-rows' ? 'fixed-rows' : 'fixed-columns'
  const fixedCount = clamp(Math.round(Number(raw?.fixedCount ?? DEFAULT_SETTINGS.fixedCount)), 2, 8)
  const maxShort = clamp(Math.round(Number(raw?.maxShort ?? DEFAULT_SETTINGS.maxShort)), 1, 2)
  const maxLong = clamp(Math.round(Number(raw?.maxLong ?? DEFAULT_SETTINGS.maxLong)), maxShort, 4)
  return {
    layoutMode: mode,
    fixedCount,
    autoLayout: raw?.autoLayout !== false,
    maxShort,
    maxLong,
    appListMode: raw?.appListMode === 'overlay' ? 'overlay' : 'push',
  }
}

function sanitizeBackground(raw: unknown): TileBackground {
  const value = raw as Partial<TileBackground> | null | undefined
  if (!value || typeof value !== 'object') return makeBackground('azure')
  const type = value.type === 'solid' || value.type === 'image' || value.type === 'gradient' ? value.type : 'gradient'
  const colorsRaw = Array.isArray(value.colors) ? value.colors : []
  const fallback = makeBackground('azure')
  const colors: [string, string] = [
    typeof colorsRaw[0] === 'string' ? colorsRaw[0] : fallback.colors[0],
    typeof colorsRaw[1] === 'string' ? colorsRaw[1] : fallback.colors[1],
  ]
  return {
    type,
    colors,
    angle: Number.isFinite(Number(value.angle)) ? clamp(Number(value.angle), 0, 360) : 135,
    pattern: 'none',
    image: typeof value.image === 'string' ? value.image : undefined,
    overlay: Number.isFinite(Number(value.overlay)) ? clamp(Number(value.overlay), 0, 1) : 0.4,
  }
}

function sanitizeTile(raw: unknown, allowAction: boolean, allowFolder = true): Tile | null {
  const value = raw as Partial<Tile> | null | undefined
  if (!value || typeof value.id !== 'string') return null
  const tile: Tile = {
    id: value.id,
    title: typeof value.title === 'string' ? value.title : '磁贴',
    subtitle: typeof value.subtitle === 'string' ? value.subtitle : undefined,
    icon: typeof value.icon === 'string' ? value.icon : 'Rocket',
    x: Math.max(0, Math.round(Number(value.x ?? 0))),
    y: Math.max(0, Math.round(Number(value.y ?? 0))),
    w: Math.max(1, Math.round(Number(value.w ?? 2))),
    h: Math.max(1, Math.round(Number(value.h ?? 2))),
    bg: sanitizeBackground(value.bg),
  }
  if (allowAction && value.action && typeof value.action === 'object') {
    const action = value.action as Partial<TileAction>
    if (typeof action.target === 'string' && ACTION_TYPES.includes(action.type as TileAction['type'])) {
      tile.action = {
        type: action.type as TileAction['type'],
        target: action.target,
        args: typeof action.args === 'string' ? action.args : undefined,
      }
    }
  }
  if (allowFolder && value.folder && typeof value.folder === 'object') {
    const folderRaw = value.folder as Partial<FolderContent>
    const folderTiles = Array.isArray(folderRaw.tiles)
      ? folderRaw.tiles.map((item) => sanitizeTile(item, true, false)).filter((item): item is Tile => Boolean(item))
      : []
    tile.folder = {
      tiles: folderTiles,
      background: sanitizeClusterBackground(folderRaw.background, true),
    }
  }
  return tile
}

export const useLauncherStore = defineStore('launcher', () => {
  // ---------------------------------------------------------------------------
  // 持久化核心状态
  // ---------------------------------------------------------------------------
  const settings = reactive<LauncherSettings>({ ...DEFAULT_SETTINGS })
  const clusters = ref<TileCluster[]>([])

  function persistableState() {
    return {
      version: 3 as const,
      settings: { ...settings },
      clusters: clusters.value,
    }
  }

  // ---------------------------------------------------------------------------
  // 会话 / UI 状态
  // ---------------------------------------------------------------------------
  const editMode = ref(false)
  const activeClusterId = ref('')
  const selected = ref<SelectedRef | null>(null)
  const gesture = ref<GestureState | null>(null)
  const contextMenu = ref<ContextMenuState | null>(null)
  const gestureTrace = ref<GestureTraceEntry[]>([])
  let gestureTraceSeq = 0
  let staticEdgeTimer: number | null = null
  let staticEdgeTimerToken = 0

  const ui = reactive({
    appListOpen: true,
    settingsOpen: false,
    activityOpen: false,
    railPanel: null as null | 'docs' | 'pictures' | 'user',
    addTileOpen: false,
    addTileClusterId: null as string | null,
  })

  // ---------------------------------------------------------------------------
  // 模拟后端状态
  // ---------------------------------------------------------------------------
  const backendOnline = ref(false)
  const backendChecked = ref(false)
  const logs = ref<LaunchLogEntry[]>([])
  const launching = ref<Record<string, boolean>>({})
  const launchResults = ref<Record<string, LaunchResponse | undefined>>({})
  const pendingLaunches = new Map<string, Promise<LaunchResponse>>()
  let healthTimer: number | null = null
  let initPromise: Promise<void> | null = null

  function traceGesture(event: string, detail?: Record<string, unknown>): void {
    gestureTraceSeq += 1
    gestureTrace.value.push({
      seq: gestureTraceSeq,
      time: Math.round(typeof performance !== 'undefined' ? performance.now() : Date.now()),
      event,
      ...(detail ? { detail } : {}),
    })
    if (gestureTrace.value.length > 160) {
      gestureTrace.value.splice(0, gestureTrace.value.length - 160)
    }
    if (typeof window !== 'undefined') {
      try {
        if (window.localStorage.getItem('tileflow.gesture.debug') === '1') {
          console.debug('[tileflow:gesture]', event, detail ?? {})
        }
      } catch {
        /* 调试输出不可用时静默忽略 */
      }
    }
  }

  function clearGestureTrace(): void {
    gestureTrace.value = []
    gestureTraceSeq = 0
  }

  function clearStaticEdgeTimer(): void {
    if (staticEdgeTimer != null) {
      if (typeof window !== 'undefined') window.clearTimeout(staticEdgeTimer)
      staticEdgeTimer = null
    }
    staticEdgeTimerToken += 1
    if (gesture.value) gesture.value.staticEdgeWaiting = false
  }

  // ---------------------------------------------------------------------------
  // 基础读取辅助
  // ---------------------------------------------------------------------------
  function findCluster(clusterId: string): TileCluster | undefined {
    return clusters.value.find((cluster) => cluster.id === clusterId)
  }

  function insertTileAtFirstFree(cluster: TileCluster, tile: Tile): Placement | null {
    const capacity = staticCapacity(cluster)
    const spot = firstFitPlacement(cluster.tiles, tile.w, tile.h, settings.layoutMode, settings.fixedCount, capacity)
    if (!spot) return null
    tile.x = spot.x
    tile.y = spot.y
    return spot
  }

  // ---------------------------------------------------------------------------
  // 初始化 / 读取 / 持久化
  // ---------------------------------------------------------------------------
  function applySeedState(): void {
    const seed = createSeedState()
    Object.assign(settings, seed.settings)
    clusters.value = seed.clusters
    activeClusterId.value = clusters.value[0]?.id ?? ''
    selected.value = null
    gesture.value = null
    contextMenu.value = null
    editMode.value = false
    ui.addTileOpen = false
  }

  function loadPersistedState(): void {
    let loaded = false
    try {
      const text = localStorage.getItem(STORAGE_KEY)
      if (text) {
        const data = JSON.parse(text) as {
          version?: number
          settings?: Partial<LauncherSettings>
          clusters?: Array<Partial<TileCluster>>
        }
        if (data && data.settings && Array.isArray(data.clusters) && data.clusters.length > 0) {
          const normalizedSettings = normalizeSettings(data.settings)
          const newClusters: TileCluster[] = []
          for (const rawCluster of data.clusters) {
            if (!rawCluster) continue
            const id = typeof rawCluster.id === 'string' ? rawCluster.id : randomId('cluster')
            const tiles = Array.isArray(rawCluster.tiles)
              ? rawCluster.tiles.map((tile) => sanitizeTile(tile, true)).filter((tile): tile is Tile => Boolean(tile))
              : []
            newClusters.push({
              id,
              title: typeof rawCluster.title === 'string' ? rawCluster.title : '分组',
              tiles,
              extent: clamp(Math.round(Number(rawCluster.extent ?? 1)), 1, 99),
              background: sanitizeClusterBackground(rawCluster.background, false),
            })
          }

          if (newClusters.length > 0) {
            Object.assign(settings, normalizedSettings)
            clusters.value = newClusters
            activeClusterId.value = newClusters[0].id
            selected.value = null
            loaded = true
          }
        }
      }
    } catch (error) {
      console.warn('[tileflow] 读取本地持久化数据失败，已回退演示数据。', error)
    }
    if (!loaded) applySeedState()
  }

  loadPersistedState()

  watch(
    [settings, clusters],
    () => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(persistableState()))
      } catch {
        /* 存储不可用时静默忽略，内存状态仍然有效 */
      }
    },
    { deep: true },
  )

  // ---------------------------------------------------------------------------
  // 计算属性
  // ---------------------------------------------------------------------------
  const maxTileSize = computed(() => getMaxTileSize(settings))

  const expansionUnitWord = computed(() => (settings.layoutMode === 'fixed-columns' ? '行' : '列'))
  const fixedUnitWord = computed(() => (settings.layoutMode === 'fixed-columns' ? '列' : '行'))
  const expansionDirectionLabel = computed(() => (settings.layoutMode === 'fixed-columns' ? '向下扩展' : '向右扩展'))

  /** 左侧共享侧栏是否显示：普通模式由应用列表开关控制，编辑模式始终显示属性面板 */
  const sidebarVisible = computed(() => editMode.value || ui.appListOpen)
  /** 共享侧栏是否悬浮覆盖磁贴区（仅普通模式 + 应用列表悬浮模式） */
  const sidebarOverlay = computed(() => !editMode.value && settings.appListMode === 'overlay')
  /** 共享侧栏是否以平铺方式占用布局宽度（编辑模式强制平铺展开） */
  const sidebarPushOpen = computed(() => editMode.value || (ui.appListOpen && settings.appListMode === 'push'))

  const selectedTile = computed<Tile | null>(() => {
    const refValue = selected.value
    if (!refValue) return null
    const cluster = findCluster(refValue.clusterId)
    if (!cluster) return null
    const parent = cluster.tiles.find((tile) => tile.id === refValue.tileId)
    if (!parent) return null
    if (refValue.innerTileId) {
      return parent.folder?.tiles.find((tile) => tile.id === refValue.innerTileId) ?? null
    }
    return parent
  })

  /** 当前选中项所属的大文件夹磁贴（选择文件夹本身或其中磁贴时返回） */
  const selectedFolderTile = computed<Tile | null>(() => {
    const refValue = selected.value
    if (!refValue) return null
    const cluster = findCluster(refValue.clusterId)
    if (!cluster) return null
    const parent = cluster.tiles.find((tile) => tile.id === refValue.tileId)
    return parent?.folder ? parent : null
  })

  function contentExtentOfCluster(cluster: TileCluster): number {
    return contentExtent(cluster.tiles, settings.layoutMode)
  }

  /** 静态视图容量；自动布局时返回 undefined（允许无限扩展） */
  function staticCapacity(cluster: TileCluster): number | undefined {
    if (settings.autoLayout) return undefined
    return Math.max(cluster.extent, contentExtentOfCluster(cluster), 1)
  }

  /** 静态视图拖拽临时容量：基础容量 + 本次手势在边缘临时追加的空行/空列 */
  function staticTempCapacityFor(cluster: TileCluster, extraLanes: number): number {
    const base = staticCapacity(cluster) ?? 1
    return clamp(base + Math.max(0, Math.round(extraLanes)), 1, MAX_STATIC_LANES)
  }

  function syncClusterExtent(cluster: TileCluster): void {
    const contentLanes = Math.max(1, contentExtentOfCluster(cluster))
    if (settings.autoLayout) cluster.extent = contentLanes
    else cluster.extent = Math.max(cluster.extent, contentLanes, 1)
  }

  function previewMatchesCurrent(tiles: Tile[], preview: TilePlacement[] | Placement[]): boolean {
    if (tiles.length === 0) return false
    const map = new Map<string, Placement>()
    for (const placement of preview as Array<Placement & { id?: string }>) {
      if (typeof placement.id === 'string') map.set(placement.id, placement)
    }
    if (map.size === 0) return false
    return tiles.every((tile) => {
      const placement = map.get(tile.id)
      return Boolean(
        placement &&
        placement.x === tile.x &&
        placement.y === tile.y &&
        placement.w === tile.w &&
        placement.h === tile.h,
      )
    })
  }

  function applyPlacements(tiles: Tile[], placements: TilePlacement[] | Placement[], updateSize: boolean): void {
    const list = placements as Array<Placement & { id?: string }>
    const map = new Map<string, Placement>()
    for (const placement of list) {
      const id = (placement as TilePlacement).id
      if (typeof id === 'string') map.set(id, placement)
    }
    if (map.size === 0) {
      // 按顺序对应（兼容没有 id 的调用）
      tiles.forEach((tile, index) => {
        const p = placements[index]
        if (!p) return
        tile.x = p.x
        tile.y = p.y
        if (updateSize) {
          tile.w = p.w
          tile.h = p.h
          if (tile.folder) fitFolderTiles(tile)
        }
      })
      return
    }
    for (const tile of tiles) {
      const p = map.get(tile.id)
      if (!p) continue
      tile.x = p.x
      tile.y = p.y
      if (updateSize) {
        tile.w = p.w
        tile.h = p.h
        if (tile.folder) fitFolderTiles(tile)
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 紧凑布局 / 重排
  // ---------------------------------------------------------------------------
  function compactCluster(cluster: TileCluster): void {
    const tiles = cluster.tiles
    if (tiles.length <= 1) return
    const units = buildTileUnits(tiles)
    const compacted = compactUnits(units, settings.layoutMode)
    const placements = unitsToTilePlacements(compacted, compacted)
    applyPlacements(tiles, placements, false)
  }

  /**
   * 拖拽 / 缩放成功后应用布局：
   * - 自动整理：压缩扩展方向上的所有内部空行/空列；
   * - 静态布局：保留两个磁贴之间的内部空行/空列，不调用 compactCluster；
   * - 两种模式都不保留尾部空行/空列：extent 收缩到实际内容占用。
   */
  function finalizeGestureExtent(cluster: TileCluster): void {
    if (settings.autoLayout) compactCluster(cluster)
    cluster.extent = Math.max(1, contentExtentOfCluster(cluster))
  }

  function reflowAll(previousMode: LayoutMode): void {
    const maxSize = maxTileSize.value
    for (const cluster of clusters.value) {
      const placements = repackTiles(cluster.tiles, settings.layoutMode, previousMode, settings.fixedCount, maxSize)
      applyPlacements(cluster.tiles, placements, true)
      cluster.extent = Math.max(1, contentExtentOfCluster(cluster))
    }
  }

  // ---------------------------------------------------------------------------
  // 设置
  // ---------------------------------------------------------------------------
  function applySettings(patch: Partial<LauncherSettings>): ActionResult {
    const previous = { ...settings }
    const next = normalizeSettings({ ...settings, ...patch })
    const structural =
      next.layoutMode !== previous.layoutMode ||
      next.fixedCount !== previous.fixedCount ||
      next.maxShort !== previous.maxShort ||
      next.maxLong !== previous.maxLong
    const autoChanged = next.autoLayout !== previous.autoLayout
    const appListChanged = next.appListMode !== previous.appListMode

    if (!structural && !autoChanged && !appListChanged) return { ok: true }

    if (gesture.value) cancelGesture()
    contextMenu.value = null
    Object.assign(settings, next)

    let message = ''
    if (appListChanged && !structural && !autoChanged) {
      message = settings.appListMode === 'overlay'
        ? '应用列表已切换为悬浮展开（覆盖磁贴区）'
        : '应用列表已切换为平铺展开（改变窗口宽度，磁贴区宽度不变）'
    }
    if (structural) {
      reflowAll(previous.layoutMode)
      selected.value = null
      message = '已按新布局重排磁贴'
    } else if (autoChanged) {
      if (settings.autoLayout) {
        for (const cluster of clusters.value) {
          compactCluster(cluster)
          cluster.extent = Math.max(1, contentExtentOfCluster(cluster))
        }
        message = '已开启自动整理，扩展方向上的空行/空列会被消除'
      } else {
        for (const cluster of clusters.value) {
          cluster.extent = Math.max(1, contentExtentOfCluster(cluster))
        }
        message = '已切换为静态视图，空行/空列将按你的设置保留'
      }
    }
    return { ok: true, message }
  }

  function resetDemo(): ActionResult {
    if (gesture.value) cancelGesture()
    applySeedState()
    launchResults.value = {}
    launching.value = {}
    ui.settingsOpen = false
    ui.addTileOpen = false
    ui.activityOpen = false
    return { ok: true, message: '已恢复演示数据' }
  }

  // ---------------------------------------------------------------------------
  // 编辑模式
  // ---------------------------------------------------------------------------
  function clearSelection(): void {
    selected.value = null
  }

  function cancelGesture(): void {
    const current = gesture.value
    if (!current) return
    clearStaticEdgeTimer()
    traceGesture('gesture-cancel', {
      kind: current.kind,
      clusterId: current.clusterId,
      targetClusterId: current.targetClusterId,
      staticMode: !settings.autoLayout,
      staticRowsAdded: current.staticExtraLanes,
      hadPreview: Boolean(current.preview),
    })
    gesture.value = null
  }

  function enterTileEditing(): void {
    if (gesture.value) cancelGesture()
    contextMenu.value = null
    editMode.value = true
    clearSelection()
  }

  function exitEditMode(): void {
    if (gesture.value) cancelGesture()
    contextMenu.value = null
    editMode.value = false
    clearSelection()
  }

  function toggleEditMode(): void {
    if (editMode.value) exitEditMode()
    else enterTileEditing()
  }

  // ---------------------------------------------------------------------------
  // 选择 / 右键菜单
  // ---------------------------------------------------------------------------
  function selectTile(clusterId: string, tileId: string): void {
    const cluster = findCluster(clusterId)
    if (!cluster || !cluster.tiles.some((tile) => tile.id === tileId)) return
    selected.value = { clusterId, tileId }
    activeClusterId.value = clusterId
    contextMenu.value = null
  }

  function selectInnerTile(clusterId: string, folderTileId: string, innerTileId: string): void {
    const cluster = findCluster(clusterId)
    if (!cluster) return
    const parent = cluster.tiles.find((tile) => tile.id === folderTileId)
    if (!parent?.folder?.tiles.some((tile) => tile.id === innerTileId)) return
    selected.value = { clusterId, tileId: folderTileId, innerTileId }
    activeClusterId.value = clusterId
    contextMenu.value = null
  }

  function handleStagePointerDown(clusterId: string): void {
    if (!editMode.value || gesture.value) return
    contextMenu.value = null
    activeClusterId.value = clusterId
    clearSelection()
  }

  function openContextMenu(x: number, y: number, clusterId: string, tileId: string): void {
    const cluster = findCluster(clusterId)
    if (!cluster || !cluster.tiles.some((tile) => tile.id === tileId)) return
    selected.value = { clusterId, tileId }
    activeClusterId.value = clusterId
    contextMenu.value = { x, y, clusterId, tileId }
  }

  function closeContextMenu(): void {
    contextMenu.value = null
  }

  function setActiveCluster(clusterId: string): void {
    if (!findCluster(clusterId)) return
    if (activeClusterId.value === clusterId) return
    activeClusterId.value = clusterId
    if (selected.value && selected.value.clusterId !== clusterId) clearSelection()
  }

  // ---------------------------------------------------------------------------
  // 磁贴增删改
  // ---------------------------------------------------------------------------
  function findEditableTile(cluster: TileCluster, tileId: string, innerTileId?: string): Tile | null {
    const parent = cluster.tiles.find((item) => item.id === tileId)
    if (!parent) return null
    if (!innerTileId) return parent
    return parent.folder?.tiles.find((item) => item.id === innerTileId) ?? null
  }

  function updateTileFields(
    clusterId: string,
    tileId: string,
    patch: Partial<Pick<Tile, 'title' | 'subtitle' | 'icon' | 'action'>>,
    innerTileId?: string,
  ): void {
    const cluster = findCluster(clusterId)
    if (!cluster) return
    const tile = findEditableTile(cluster, tileId, innerTileId)
    if (!tile) return
    if (patch.title !== undefined) tile.title = patch.title
    if (patch.subtitle !== undefined) tile.subtitle = patch.subtitle
    if (patch.icon !== undefined) tile.icon = patch.icon
    if (patch.action !== undefined) {
      tile.action = patch.action ? { ...patch.action } : undefined
    }
  }

  function updateTileBackground(clusterId: string, tileId: string, bg: TileBackground, innerTileId?: string): void {
    const cluster = findCluster(clusterId)
    if (!cluster) return
    const tile = findEditableTile(cluster, tileId, innerTileId)
    if (!tile) return
    tile.bg = cloneBackground(bg)
  }

  function updateClusterBackground(clusterId: string, background: ClusterBackground): void {
    const cluster = findCluster(clusterId)
    if (!cluster) return
    cluster.background = cloneClusterBackground(background)
  }

  function updateFolderBackground(clusterId: string, folderTileId: string, background: ClusterBackground): void {
    const cluster = findCluster(clusterId)
    const folderTile = cluster?.tiles.find((item) => item.id === folderTileId)
    if (!folderTile?.folder) return
    folderTile.folder.background = cloneClusterBackground(background)
  }

  function computeFolderPacking(tiles: Tile[], cols: number, rows: number): Array<{ id: string; x: number; y: number; w: number; h: number }> | null {
    const placed: Array<{ x: number; y: number; w: number; h: number }> = []
    const result: Array<{ id: string; x: number; y: number; w: number; h: number }> = []
    const sorted = [...tiles].sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id))
    for (const tile of sorted) {
      const w = Math.min(Math.max(1, tile.w), Math.max(1, cols))
      const h = Math.min(Math.max(1, tile.h), Math.max(1, rows))
      let spot: { x: number; y: number } | null = null
      for (let y = 0; y <= rows - h && !spot; y++) {
        for (let x = 0; x <= cols - w && !spot; x++) {
          const hit = placed.some(
            (p) => p.x < x + w && p.x + p.w > x && p.y < y + h && p.y + p.h > y,
          )
          if (!hit) spot = { x, y }
        }
      }
      if (!spot) return null
      placed.push({ x: spot.x, y: spot.y, w, h })
      result.push({ id: tile.id, x: spot.x, y: spot.y, w, h })
    }
    return result
  }

  function fitFolderTiles(folderTile: Tile): void {
    if (!folderTile.folder) return
    const packed = computeFolderPacking(folderTile.folder.tiles, folderTile.w, folderTile.h)
    if (!packed) return
    const byId = new Map(packed.map((item) => [item.id, item]))
    for (const tile of folderTile.folder.tiles) {
      const spot = byId.get(tile.id)
      if (!spot) continue
      tile.x = spot.x
      tile.y = spot.y
      tile.w = spot.w
      tile.h = spot.h
    }
  }

  function addFolder(clusterId: string): AddTileResult {
    const cluster = findCluster(clusterId)
    if (!cluster) return { ok: false, message: '找不到目标分组' }
    if (gesture.value) cancelGesture()
    const capacity = staticCapacity(cluster)
    const spot = firstFitPlacement(cluster.tiles, 2, 2, settings.layoutMode, settings.fixedCount, capacity)
    if (!spot) return { ok: false, message: '当前分组放不下 2×2 大文件夹，请先整理空间或增加空行/空列' }
    const id = `folder-${randomId('tile')}`
    const folderTile: Tile = {
      id,
      title: '',
      icon: 'Folder',
      bg: makeBackground('graphite'),
      x: spot.x,
      y: spot.y,
      w: 2,
      h: 2,
      folder: {
        tiles: [],
        background: makeClusterBackground(true, '#12253a'),
      },
    }
    cluster.tiles.push(folderTile)
    if (settings.autoLayout) compactCluster(cluster)
    syncClusterExtent(cluster)
    activeClusterId.value = clusterId
    editMode.value = true
    selected.value = { clusterId, tileId: id }
    contextMenu.value = null
    return { ok: true, tileId: id, message: '已新建大文件夹' }
  }

  function addFolderTile(clusterId: string, folderTileId: string): AddTileResult {
    const cluster = findCluster(clusterId)
    const folderTile = cluster?.tiles.find((item) => item.id === folderTileId)
    if (!cluster || !folderTile?.folder) return { ok: false, message: '找不到大文件夹' }
    const { w: cols, h: rows } = folderTile
    const occupied = folderTile.folder.tiles
    let spot: { x: number; y: number } | null = null
    for (let y = 0; y < rows && !spot; y++) {
      for (let x = 0; x < cols && !spot; x++) {
        const hit = occupied.some((tile) => tile.x < x + 1 && tile.x + tile.w > x && tile.y < y + 1 && tile.y + tile.h > y)
        if (!hit) spot = { x, y }
      }
    }
    if (!spot) return { ok: false, message: '大文件夹内已没有空余栅格' }
    const tile = createBlankTile({ w: 1, h: 1 })
    tile.id = `folder-tile-${randomId('tile')}`
    tile.title = '新磁贴'
    tile.x = spot.x
    tile.y = spot.y
    tile.w = 1
    tile.h = 1
    folderTile.folder.tiles.push(tile)
    activeClusterId.value = clusterId
    editMode.value = true
    selected.value = { clusterId, tileId: folderTileId, innerTileId: tile.id }
    contextMenu.value = null
    return { ok: true, tileId: tile.id }
  }

  function removeInnerTile(clusterId: string, folderTileId: string, innerTileId: string): ActionResult {
    const cluster = findCluster(clusterId)
    const folderTile = cluster?.tiles.find((item) => item.id === folderTileId)
    if (!cluster || !folderTile?.folder) return { ok: false, message: '找不到大文件夹' }
    const index = folderTile.folder.tiles.findIndex((tile) => tile.id === innerTileId)
    if (index < 0) return { ok: false, message: '找不到内部磁贴' }
    folderTile.folder.tiles.splice(index, 1)
    if (selected.value?.tileId === folderTileId && selected.value?.innerTileId === innerTileId) {
      selected.value = { clusterId, tileId: folderTileId }
    }
    return { ok: true, message: '已删除内部磁贴' }
  }

  function addTile(clusterId: string, options: { appId?: string; blank?: boolean } = {}): AddTileResult {
    const cluster = findCluster(clusterId)
    if (!cluster) return { ok: false, message: '找不到目标分组' }
    if (gesture.value) cancelGesture()
    const app = options.appId ? findApp(options.appId) : undefined
    const tile = app ? tileFromApp(app, maxTileSize.value) : createBlankTile(maxTileSize.value)
    const spot = insertTileAtFirstFree(cluster, tile)
    if (!spot) {
      return { ok: false, message: '静态网格空间不足：请先在分组中添加空行/空列，或开启自动整理' }
    }
    cluster.tiles.push(tile)
    if (settings.autoLayout) compactCluster(cluster)
    syncClusterExtent(cluster)
    activeClusterId.value = clusterId
    if (!editMode.value) editMode.value = true
    selected.value = { clusterId, tileId: tile.id }
    contextMenu.value = null
    return { ok: true, tileId: tile.id }
  }

  function removeTile(clusterId: string, tileId: string): ActionResult {
    const cluster = findCluster(clusterId)
    if (!cluster) return { ok: false, message: '找不到分组' }
    const index = cluster.tiles.findIndex((tile) => tile.id === tileId)
    if (index < 0) return { ok: false, message: '找不到磁贴' }
    if (gesture.value) cancelGesture()
    cluster.tiles.splice(index, 1)
    if (settings.autoLayout) compactCluster(cluster)
    syncClusterExtent(cluster)
    if (selected.value?.tileId === tileId) clearSelection()
    return { ok: true, message: '已删除磁贴' }
  }

  function resizeTile(clusterId: string, tileId: string, width: number, height: number): ActionResult {
    if (gesture.value) cancelGesture()
    const cluster = findCluster(clusterId)
    if (!cluster) return { ok: false, message: '找不到分组' }
    const tile = cluster.tiles.find((item) => item.id === tileId)
    if (!tile) return { ok: false, message: '找不到磁贴' }
    const clamped = clampTileSize(width, height, maxTileSize.value)
    if (clamped.w === tile.w && clamped.h === tile.h) return { ok: true }
    const units = buildTileUnits(cluster.tiles)
    const capacity = staticCapacity(cluster)
    const target: Placement = { x: tile.x, y: tile.y, w: clamped.w, h: clamped.h }
    const boxes = reseatUnits(units, tile.id, target, settings.layoutMode, settings.fixedCount, capacity)
    if (!boxes) {
      return { ok: false, message: '静态网格空间不足：请添加空行/空列，或开启自动整理后再试' }
    }
    const preview = unitsToTilePlacements(units, boxes, new Map([[tile.id, clamped]]))
    applyPlacements(cluster.tiles, preview, true)
    if (settings.autoLayout) compactCluster(cluster)
    syncClusterExtent(cluster)
    selected.value = { clusterId, tileId }
    contextMenu.value = null
    return { ok: true }
  }

  // ---------------------------------------------------------------------------
  // 分组（磁贴簇 / 容器）操作
  // ---------------------------------------------------------------------------
  function addCluster(): ActionResult {
    if (gesture.value) cancelGesture()
    const id = randomId('cluster')
    const title = `新分组 ${clusters.value.length + 1}`
    const cluster: TileCluster = { id, title, tiles: [], extent: 1, background: makeClusterBackground(false) }
    clusters.value.push(cluster)
    activeClusterId.value = id
    clearSelection()
    if (!editMode.value) editMode.value = true
    return { ok: true, message: `已新建「${title}」` }
  }

  function removeCluster(clusterId: string): ActionResult {
    if (clusters.value.length <= 1) return { ok: false, message: '至少保留一个分组' }
    const index = clusters.value.findIndex((cluster) => cluster.id === clusterId)
    if (index < 0) return { ok: false, message: '找不到分组' }
    if (gesture.value) cancelGesture()
    clusters.value.splice(index, 1)
    if (activeClusterId.value === clusterId) activeClusterId.value = clusters.value[0]?.id ?? ''
    if (selected.value?.clusterId === clusterId) clearSelection()
    return { ok: true, message: '已删除分组' }
  }

  function renameCluster(clusterId: string, title: string): void {
    const cluster = findCluster(clusterId)
    if (cluster) cluster.title = title
  }

  function moveCluster(clusterId: string, direction: -1 | 1): ActionResult {
    const index = clusters.value.findIndex((cluster) => cluster.id === clusterId)
    const nextIndex = index + direction
    if (index < 0 || nextIndex < 0 || nextIndex >= clusters.value.length) return { ok: false }
    const [item] = clusters.value.splice(index, 1)
    clusters.value.splice(nextIndex, 0, item)
    activeClusterId.value = clusterId
    return { ok: true }
  }

  function adjustExtent(clusterId: string, delta: number): ActionResult {
    if (settings.autoLayout) return { ok: false, message: '自动整理模式下网格会自动扩展，无需手动增删' }
    const cluster = findCluster(clusterId)
    if (!cluster) return { ok: false, message: '找不到分组' }
    const contentLanes = Math.max(1, contentExtentOfCluster(cluster))
    const current = Math.max(cluster.extent, contentLanes, 1)
    const next = current + delta
    if (next < 1) return { ok: false, message: '至少保留一条网格通道' }
    if (next < contentLanes) {
      return { ok: false, message: `无法继续减少：当前内容已占用 ${contentLanes} ${expansionUnitWord.value}` }
    }
    if (next === current) return { ok: true }
    cluster.extent = next
    if (delta > 0) {
      return { ok: true, message: `已添加 1 ${expansionUnitWord.value}空白${expansionUnitWord.value}` }
    }
    return { ok: true, message: `已移除 1 ${expansionUnitWord.value}空白${expansionUnitWord.value}` }
  }

  // ---------------------------------------------------------------------------
  // 键盘选择 / 键盘移动
  // ---------------------------------------------------------------------------
  function focusClusterSelection(clusterId: string): ActionResult {
    const cluster = findCluster(clusterId)
    if (!cluster) return { ok: false, message: '分组不存在' }
    activeClusterId.value = clusterId
    const current = selected.value
    if (current && current.clusterId === clusterId) {
      if (cluster.tiles.some((tile) => tile.id === current.tileId)) return { ok: true }
    }
    const tiles = cluster.tiles
    if (tiles.length === 0) {
      clearSelection()
      return { ok: false, message: '该分组暂无可选磁贴' }
    }
    let prev: Tile | undefined
    if (current) {
      const prevCluster = findCluster(current.clusterId)
      prev = prevCluster?.tiles.find((tile) => tile.id === current.tileId)
    }
    const sorted = [...tiles].sort((a, b) => {
      if (prev) {
        const da = Math.abs(a.x - prev.x) + Math.abs(a.y - prev.y)
        const db = Math.abs(b.x - prev.x) + Math.abs(b.y - prev.y)
        if (da !== db) return da - db
      }
      return laneStart(a, settings.layoutMode) - laneStart(b, settings.layoutMode)
        || (settings.layoutMode === 'fixed-columns' ? a.x - b.x : a.y - b.y)
    })
    selectTile(clusterId, sorted[0].id)
    return { ok: true }
  }

  /** 按布局工作方向的阅读顺序：固定列数（向下工作）为行优先，固定行数（向右工作）为列优先 */
  function sortedClusterTiles(cluster: TileCluster): Tile[] {
    const vertical = settings.layoutMode === 'fixed-columns'
    return [...cluster.tiles].sort((a, b) =>
      vertical
        ? (a.y - b.y) || (a.x - b.x) || a.id.localeCompare(b.id)
        : (a.x - b.x) || (a.y - b.y) || a.id.localeCompare(b.id),
    )
  }

  /** 碰撞簇边缘后切换到相邻磁贴簇：向后取首磁贴，向前取末磁贴 */
  function switchClusterByDirection(clusterId: string, step: 1 | -1): ActionResult {
    const index = clusters.value.findIndex((cluster) => cluster.id === clusterId)
    if (index < 0) return { ok: false }
    const target = clusters.value[index + step]
    if (!target) return { ok: false }
    const tiles = sortedClusterTiles(target)
    if (tiles.length === 0) return { ok: false }
    const chosen = step > 0 ? tiles[0] : tiles[tiles.length - 1]
    selectTile(target.id, chosen.id)
    return { ok: true }
  }

  /**
   * 普通模式方向键 / WASD：在所属分组的磁贴之间做键盘焦点导航。
   * - 沿自动换行方向（固定列数：左右；固定行数：上下）：
   *   严格按左上角坐标排序后的序号逐个前进 / 后退，保证簇内每个磁贴都会被选中；
   *   到达序列首尾后切换到相邻簇。
   * - 沿工作（扩展）方向：先按几何方向找相邻磁贴，碰簇边缘则切换到相邻簇。
   */
  function focusSelectedByDirection(dx: number, dy: number): ActionResult {
    const current = selected.value
    if (!current) return { ok: false }
    const cluster = findCluster(current.clusterId)
    if (!cluster) return { ok: false }
    const currentTile = cluster.tiles.find((tile) => tile.id === current.tileId)
    if (!currentTile) return { ok: false }

    const vertical = settings.layoutMode === 'fixed-columns'
    const lineDelta = vertical ? dx : dy
    if (lineDelta !== 0) {
      // 按左上角坐标排序（固定列数：先 y 后 x；固定行数：先 x 后 y），并按序号移动
      const order = sortedClusterTiles(cluster)
      const currentIndex = order.findIndex((tile) => tile.id === currentTile.id)
      const next = order[currentIndex + (lineDelta > 0 ? 1 : -1)]
      if (next) {
        selected.value = { clusterId: cluster.id, tileId: next.id }
        activeClusterId.value = cluster.id
        contextMenu.value = null
        return { ok: true }
      }
      return switchClusterByDirection(cluster.id, lineDelta > 0 ? 1 : -1)
    }

    // 工作（扩展）方向：按几何方向寻找下一磁贴
    const cx = currentTile.x + currentTile.w / 2
    const cy = currentTile.y + currentTile.h / 2
    let best: Tile | null = null
    let bestScore = Infinity
    for (const tile of cluster.tiles) {
      if (tile.id === currentTile.id) continue
      const tx = tile.x + tile.w / 2
      const ty = tile.y + tile.h / 2
      const along = dx !== 0 ? (tx - cx) * dx : (ty - cy) * dy
      if (along <= 0.01) continue
      const cross = dx !== 0 ? Math.abs(ty - cy) : Math.abs(tx - cx)
      const score = along + cross * 1.6
      if (score < bestScore) {
        bestScore = score
        best = tile
      }
    }
    if (best) {
      selected.value = { clusterId: cluster.id, tileId: best.id }
      activeClusterId.value = cluster.id
      contextMenu.value = null
      return { ok: true }
    }
    const workDelta = vertical ? dy : dx
    if (workDelta !== 0) return switchClusterByDirection(cluster.id, workDelta > 0 ? 1 : -1)
    return { ok: false }
  }

  /**
   * 编辑模式 WASD / 方向键：将当前选中磁贴在所属分组内移动一格。
   * 碰簇边缘时：沿排版线方向尝试自动换行移动磁贴；沿工作方向正方向或无法换行时切换到下一个簇选择。
   */
  function moveSelectedBy(dx: number, dy: number): ActionResult {
    if (!editMode.value || gesture.value) return { ok: false }
    const current = selected.value
    if (!current) return { ok: false, message: '请先选择一个磁贴' }
    const cluster = findCluster(current.clusterId)
    if (!cluster) return { ok: false }
    const tiles = cluster.tiles
    const units = buildTileUnits(tiles)
    const unit = units.find((item) => item.id === current.tileId)
    if (!unit) return { ok: false }
    const mode = settings.layoutMode
    const capacity = staticCapacity(cluster)
    const target: Placement = { x: unit.x + dx, y: unit.y + dy, w: unit.w, h: unit.h }
    const boxes = isValidPlacement(target, mode, settings.fixedCount, capacity)
      ? reseatUnits(units, unit.id, target, mode, settings.fixedCount, capacity)
      : null
    if (boxes) {
      const preview = unitsToTilePlacements(units, boxes)
      applyPlacements(tiles, preview, false)
      if (settings.autoLayout) compactCluster(cluster)
      syncClusterExtent(cluster)
      return { ok: true }
    }

    const vertical = mode === 'fixed-columns'
    const lineDelta = vertical ? dx : dy
    if (lineDelta !== 0) {
      // 自动换行：右/下越界换到下一行或下一列首端，反向换到上一行或上一列末端
      const wrap: Placement = vertical
        ? lineDelta > 0
          ? { x: 0, y: unit.y + unit.h, w: unit.w, h: unit.h }
          : { x: settings.fixedCount - unit.w, y: unit.y - unit.h, w: unit.w, h: unit.h }
        : lineDelta > 0
          ? { x: unit.x + unit.w, y: 0, w: unit.w, h: unit.h }
          : { x: unit.x - unit.w, y: settings.fixedCount - unit.h, w: unit.w, h: unit.h }
      if (wrap.x >= 0 && wrap.y >= 0 && isValidPlacement(wrap, mode, settings.fixedCount, capacity)) {
        const wrapBoxes = reseatUnits(units, unit.id, wrap, mode, settings.fixedCount, capacity)
        if (wrapBoxes) {
          const preview = unitsToTilePlacements(units, wrapBoxes)
          applyPlacements(tiles, preview, false)
          if (settings.autoLayout) compactCluster(cluster)
          syncClusterExtent(cluster)
          return { ok: true }
        }
      }
      if (lineDelta > 0) return switchClusterByDirection(cluster.id, 1)
      return { ok: false }
    }
    const workDelta = vertical ? dy : dx
    if (workDelta > 0) return switchClusterByDirection(cluster.id, 1)
    return { ok: false }
  }

  // ---------------------------------------------------------------------------
  // 手势：移动 / 挤压 / 缩放
  // ---------------------------------------------------------------------------
  /**
   * 静态布局边缘计时器：拖拽项停留在目标簇运行方向边缘时，每隔
   * STATIC_EDGE_GROW_INTERVAL_MS 临时追加一条空行/空列；每次创建后重置计时器，
   * 只要仍满足贴边条件就继续创建。临时通道只存在手势预览中，放下或取消即消失/裁切。
   */
  function scheduleStaticEdgeTimer(current: GestureState): void {
    if (settings.autoLayout) {
      if (staticEdgeTimer != null || current.staticEdgeWaiting) clearStaticEdgeTimer()
      return
    }
    if (!current.staticAtEdge) {
      if (staticEdgeTimer != null || current.staticEdgeWaiting) {
        const detail = {
          targetClusterId: current.targetClusterId,
          target: current.target,
          staticRowsAdded: current.staticExtraLanes,
          reason: 'left-edge',
        }
        clearStaticEdgeTimer()
        traceGesture('edge-wait-reset', detail)
      }
      return
    }
    if (staticEdgeTimer != null) return
    const token = ++staticEdgeTimerToken
    current.staticEdgeWaiting = true
    traceGesture('edge-wait-start', {
      targetClusterId: current.targetClusterId,
      target: current.target,
      tempCapacity: current.staticTempCapacity,
      intervalMs: STATIC_EDGE_GROW_INTERVAL_MS,
    })
    if (typeof window === 'undefined') return
    staticEdgeTimer = window.setTimeout(() => {
      staticEdgeTimer = null
      if (token !== staticEdgeTimerToken) return
      const g = gesture.value
      if (!g) return
      g.staticEdgeWaiting = false
      if (settings.autoLayout || !g.staticAtEdge) return
      const dest = findCluster(g.targetClusterId)
      if (!dest) return
      const base = staticCapacity(dest)
      if (base == null) return
      const currentCapacity = g.staticTempCapacity ?? base
      if (currentCapacity >= MAX_STATIC_LANES) {
        traceGesture('edge-growth-blocked', {
          targetClusterId: dest.id,
          capacity: currentCapacity,
          max: MAX_STATIC_LANES,
        })
        return
      }
      g.staticExtraLanes += 1
      traceGesture('edge-row-created', {
        targetClusterId: dest.id,
        rowsAdded: g.staticExtraLanes,
        tempCapacity: currentCapacity + 1,
        target: g.target,
        pointer: { x: g.pointerX, y: g.pointerY },
        timerReset: true,
      })
      if (g.kind === 'move') {
        const liveRect = clusterStageRect(dest.id)
        const rect = liveRect ?? g.lastStage
        if (rect) updateGesture(g.pointerX, g.pointerY, { left: rect.left, top: rect.top })
      } else {
        updateResizeGesture(g.pointerX, g.pointerY)
      }
    }, STATIC_EDGE_GROW_INTERVAL_MS)
  }

  function beginMoveGesture(
    clusterId: string,
    tileId: string,
    clientX: number,
    clientY: number,
    stageRect: { left: number; top: number },
  ): boolean {
    if (gesture.value) cancelGesture()
    contextMenu.value = null
    const cluster = findCluster(clusterId)
    if (!cluster) return false
    const tile = cluster.tiles.find((item) => item.id === tileId)
    if (!tile) return false

    if (editMode.value) {
      activeClusterId.value = clusterId
      selected.value = { clusterId, tileId }
    }

    gesture.value = {
      kind: 'move',
      clusterId,
      targetClusterId: clusterId,
      tileId,
      unit: { x: tile.x, y: tile.y, w: tile.w, h: tile.h },
      target: { x: tile.x, y: tile.y, w: tile.w, h: tile.h },
      grabOffsetX: clientX - (stageRect.left + tile.x * PITCH),
      grabOffsetY: clientY - (stageRect.top + tile.y * PITCH),
      pointerX: clientX,
      pointerY: clientY,
      preview: null,
      previewValid: true,
      origW: tile.w,
      origH: tile.h,
      startClientX: clientX,
      startClientY: clientY,
      candidate: { w: tile.w, h: tile.h },
      lastStage: { left: stageRect.left, top: stageRect.top },
      staticExtraLanes: 0,
      staticTempCapacity: null,
      staticAtEdge: false,
      staticEdgeWaiting: false,
    }
    if (!settings.autoLayout) {
      traceGesture('gesture-begin', {
        kind: 'move',
        clusterId,
        tileId,
        unit: { x: tile.x, y: tile.y, w: tile.w, h: tile.h },
        staticMode: true,
      })
    }
    updateGesture(clientX, clientY, stageRect)
    return true
  }

  function clusterStageRect(clusterId: string): { left: number; top: number; right: number; bottom: number } | null {
    const shell = document.querySelector<HTMLElement>(`.cluster-shell[data-cluster-id="${clusterId}"]`)
    const stage = shell?.querySelector<HTMLElement>('.cluster-stage')
    if (!stage) return null
    const rect = stage.getBoundingClientRect()
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
  }

  function findClusterStageAtPoint(
    clientX: number,
    clientY: number,
  ): { clusterId: string; rect: { left: number; top: number; right: number; bottom: number } } | null {
    const shells = document.querySelectorAll<HTMLElement>('.cluster-shell[data-cluster-id]')
    for (const shell of shells) {
      const clusterId = shell.dataset.clusterId
      if (!clusterId || !findCluster(clusterId)) continue
      const stage = shell.querySelector<HTMLElement>('.cluster-stage')
      if (!stage) continue
      const rect = stage.getBoundingClientRect()
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        return {
          clusterId,
          rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
        }
      }
    }
    return null
  }

  function updateGesture(clientX: number, clientY: number, stageRect: { left: number; top: number }): void {
    const current = gesture.value
    if (!current || current.kind !== 'move') return
    current.pointerX = clientX
    current.pointerY = clientY

    // 跨簇拖拽：指针进入另一个磁贴簇舞台时切换落点分组；离开所有舞台时保留上一个落点
    const hit = findClusterStageAtPoint(clientX, clientY)
    let targetClusterId = hit?.clusterId ?? current.targetClusterId ?? current.clusterId
    if (!findCluster(targetClusterId)) targetClusterId = current.clusterId
    const targetRect = (hit && hit.clusterId === targetClusterId ? hit.rect : clusterStageRect(targetClusterId)) ?? stageRect
    current.lastStage = { left: targetRect.left, top: targetRect.top }
    if (targetClusterId !== current.targetClusterId) {
      const previousTarget = current.targetClusterId
      clearStaticEdgeTimer()
      current.staticExtraLanes = 0
      current.staticTempCapacity = null
      current.staticAtEdge = false
      traceGesture('target-change', {
        from: previousTarget,
        to: targetClusterId,
        staticTempReset: !settings.autoLayout,
      })
    }
    current.targetClusterId = targetClusterId
    const destCluster = findCluster(targetClusterId)
    if (!destCluster) {
      current.previewValid = false
      current.preview = null
      current.staticAtEdge = false
      clearStaticEdgeTimer()
      return
    }

    const rawX = clientX - targetRect.left - current.grabOffsetX
    const rawY = clientY - targetRect.top - current.grabOffsetY
    let targetX = Math.round(rawX / PITCH)
    let targetY = Math.round(rawY / PITCH)
    const { w, h } = current.unit
    const mode = settings.layoutMode
    const staticMode = !settings.autoLayout
    // 静态布局：拖拽中临时容量 = 当前容量 + 边缘计时器临时追加的空行/空列。
    // 预览推挤时再允许内容向尾部临时溢出；只有松手后才会写入 cluster.extent。
    const tempCapacity = staticMode ? staticTempCapacityFor(destCluster, current.staticExtraLanes) : null
    current.staticTempCapacity = tempCapacity
    const layerExtent = Math.max(0, contentExtentOfCluster(destCluster))

    if (mode === 'fixed-columns') {
      targetX = clamp(targetX, 0, settings.fixedCount - w)
      if (tempCapacity != null) {
        const maxY = tempCapacity - h
        targetY = maxY < 0 ? 0 : clamp(targetY, 0, maxY)
      } else {
        targetY = clamp(targetY, 0, layerExtent)
      }
    } else {
      targetY = clamp(targetY, 0, settings.fixedCount - h)
      if (tempCapacity != null) {
        const maxX = tempCapacity - w
        targetX = maxX < 0 ? 0 : clamp(targetX, 0, maxX)
      } else {
        targetX = clamp(targetX, 0, layerExtent)
      }
    }

    const target: Placement = { x: targetX, y: targetY, w, h }
    current.target = target
    current.staticAtEdge = tempCapacity != null && (
      mode === 'fixed-columns'
        ? target.y + target.h >= tempCapacity
        : target.x + target.w >= tempCapacity
    )

    const destTiles = destCluster.tiles
    let unitsForReseat = buildTileUnits(destTiles)

    if (targetClusterId === current.clusterId) {
      if (!unitsForReseat.some((item) => item.id === current.tileId)) {
        current.previewValid = false
        current.preview = null
        current.staticAtEdge = false
        clearStaticEdgeTimer()
        return
      }
    } else {
      const sourceCluster = findCluster(current.clusterId)
      if (!sourceCluster) {
        current.previewValid = false
        current.preview = null
        current.staticAtEdge = false
        clearStaticEdgeTimer()
        return
      }
      const sourceUnit = buildTileUnits(sourceCluster.tiles).find((item) => item.id === current.tileId)
      if (!sourceUnit) {
        current.previewValid = false
        current.preview = null
        current.staticAtEdge = false
        clearStaticEdgeTimer()
        return
      }
      const movingUnit: TilePlacement = { ...sourceUnit, x: target.x, y: target.y }
      unitsForReseat = [...unitsForReseat, movingUnit]
    }

    // 自动布局与静态布局的拖拽预览都允许推挤溢出到尾部；差异只在松手应用时：
    // 自动布局会压缩所有空行，静态布局保留内部空行并裁掉尾部空行。
    const resolveCapacity = staticMode ? MAX_STATIC_LANES : undefined
    const boxes = reseatUnits(unitsForReseat, current.tileId, target, mode, settings.fixedCount, resolveCapacity)
    if (!boxes) {
      current.previewValid = false
      current.preview = null
      current.staticAtEdge = false
      clearStaticEdgeTimer()
      traceGesture('preview-invalid', {
        targetClusterId,
        target,
        tempCapacity,
        reason: 'placement-failed',
      })
      return
    }
    current.preview = unitsToTilePlacements(unitsForReseat, boxes)
    current.previewValid = true
    scheduleStaticEdgeTimer(current)
  }

  function beginResizeGesture(
    clusterId: string,
    tileId: string,
    clientX: number,
    clientY: number,
    corner: ResizeCorner = 'se',
  ): boolean {
    if (gesture.value) cancelGesture()
    contextMenu.value = null
    const cluster = findCluster(clusterId)
    if (!cluster) return false
    const tile = cluster.tiles.find((item) => item.id === tileId)
    if (!tile) return false
    activeClusterId.value = clusterId
    selected.value = { clusterId, tileId }
    gesture.value = {
      kind: 'resize',
      clusterId,
      targetClusterId: clusterId,
      tileId,
      unit: { x: tile.x, y: tile.y, w: tile.w, h: tile.h },
      target: { x: tile.x, y: tile.y, w: tile.w, h: tile.h },
      grabOffsetX: 0,
      grabOffsetY: 0,
      pointerX: clientX,
      pointerY: clientY,
      preview: cluster.tiles.map((item) => ({ id: item.id, x: item.x, y: item.y, w: item.w, h: item.h })),
      previewValid: true,
      origW: tile.w,
      origH: tile.h,
      startClientX: clientX,
      startClientY: clientY,
      candidate: { w: tile.w, h: tile.h },
      resizeCorner: corner,
      lastStage: null,
      staticExtraLanes: 0,
      staticTempCapacity: null,
      staticAtEdge: false,
      staticEdgeWaiting: false,
    }
    if (!settings.autoLayout) {
      traceGesture('gesture-begin', {
        kind: 'resize',
        clusterId,
        tileId,
        unit: { x: tile.x, y: tile.y, w: tile.w, h: tile.h },
        corner,
        staticMode: true,
      })
    }
    return true
  }

  function updateResizeGesture(clientX: number, clientY: number): void {
    const current = gesture.value
    if (!current || current.kind !== 'resize') return
    current.pointerX = clientX
    current.pointerY = clientY
    const cluster = findCluster(current.clusterId)
    if (!cluster) return
    const tile = cluster.tiles.find((item) => item.id === current.tileId)
    if (!tile) return
    const max = maxTileSize.value
    const corner = current.resizeCorner ?? 'se'
    const origin = current.unit
    const dxCells = Math.round((clientX - current.startClientX) / PITCH)
    const dyCells = Math.round((clientY - current.startClientY) / PITCH)
    let nextW = corner === 'ne' || corner === 'se' ? origin.w + dxCells : origin.w - dxCells
    let nextH = corner === 'sw' || corner === 'se' ? origin.h + dyCells : origin.h - dyCells
    nextW = clamp(nextW, 1, max.w)
    nextH = clamp(nextH, 1, max.h)
    let nextX = corner === 'nw' || corner === 'sw' ? origin.x + origin.w - nextW : origin.x
    let nextY = corner === 'nw' || corner === 'ne' ? origin.y + origin.h - nextH : origin.y
    const mode = settings.layoutMode
    const staticMode = !settings.autoLayout
    const tempCapacity = staticMode ? staticTempCapacityFor(cluster, current.staticExtraLanes) : null
    current.staticTempCapacity = tempCapacity

    // 固定轴边界与静态视图临时容量约束：保持拖拽角对应的对角锚点不动，超出则收缩尺寸；
    // 静态视图中容量可由边缘计时器临时扩展，推挤溢出同样只在松手时应用。
    if (mode === 'fixed-columns') {
      if (nextX < 0) {
        nextW += nextX
        nextX = 0
      }
      if (nextX + nextW > settings.fixedCount) nextW = settings.fixedCount - nextX
      if (tempCapacity != null && nextY + nextH > tempCapacity) nextH = tempCapacity - nextY
    } else {
      if (nextY < 0) {
        nextH += nextY
        nextY = 0
      }
      if (nextY + nextH > settings.fixedCount) nextH = settings.fixedCount - nextY
      if (tempCapacity != null && nextX + nextW > tempCapacity) nextW = tempCapacity - nextX
    }
    nextW = clamp(nextW, 1, max.w)
    nextH = clamp(nextH, 1, max.h)
    if (tile.folder) {
      nextW = Math.max(2, nextW)
      nextH = Math.max(2, nextH)
      if (!computeFolderPacking(tile.folder.tiles, nextW, nextH)) {
        current.previewValid = false
        current.preview = null
        current.staticAtEdge = false
        clearStaticEdgeTimer()
        traceGesture('preview-invalid', {
          targetClusterId: current.targetClusterId,
          target: { x: nextX, y: nextY, w: nextW, h: nextH },
          tempCapacity,
          reason: 'folder-content-does-not-fit',
        })
        return
      }
    }
    if (mode === 'fixed-columns') {
      nextX = clamp(nextX, 0, Math.max(0, settings.fixedCount - nextW))
      if (tempCapacity != null) nextY = clamp(nextY, 0, Math.max(0, tempCapacity - nextH))
    } else {
      nextY = clamp(nextY, 0, Math.max(0, settings.fixedCount - nextH))
      if (tempCapacity != null) nextX = clamp(nextX, 0, Math.max(0, tempCapacity - nextW))
    }
    current.candidate = { w: nextW, h: nextH }
    const target: Placement = { x: nextX, y: nextY, w: nextW, h: nextH }
    current.target = target
    current.staticAtEdge = tempCapacity != null && (
      mode === 'fixed-columns'
        ? target.y + target.h >= tempCapacity
        : target.x + target.w >= tempCapacity
    )
    const units = buildTileUnits(cluster.tiles)
    const resolveCapacity = staticMode ? MAX_STATIC_LANES : undefined
    const boxes = reseatUnits(units, tile.id, target, mode, settings.fixedCount, resolveCapacity)
    if (!boxes) {
      current.previewValid = false
      current.preview = null
      current.staticAtEdge = false
      clearStaticEdgeTimer()
      traceGesture('preview-invalid', {
        targetClusterId: current.targetClusterId,
        target,
        tempCapacity,
        reason: 'resize-placement-failed',
      })
      return
    }
    current.preview = unitsToTilePlacements(units, boxes, new Map([[tile.id, { w: nextW, h: nextH }]]))
    current.previewValid = true
    scheduleStaticEdgeTimer(current)
  }

  function endGesture(): EndGestureResult {
    const current = gesture.value
    if (!current) return { ok: true }
    clearStaticEdgeTimer()
    if (!current.previewValid || !current.preview) {
      const message = current.kind === 'resize'
        ? '该尺寸在静态网格中放不下：请添加空行/空列，或开启自动整理'
        : '目标位置空间不足，已取消移动：请添加空行/空列，或开启自动整理'
      traceGesture('drop-invalid', {
        kind: current.kind,
        clusterId: current.clusterId,
        targetClusterId: current.targetClusterId,
        staticMode: !settings.autoLayout,
        staticRowsAdded: current.staticExtraLanes,
        restored: true,
      })
      gesture.value = null
      return { ok: false, message, kind: current.kind }
    }
    const cluster = findCluster(current.clusterId)
    if (!cluster) {
      traceGesture('drop-invalid', { reason: 'cluster-missing', clusterId: current.clusterId })
      gesture.value = null
      return { ok: false, message: '分组不存在' }
    }
    const targetClusterId = current.targetClusterId ?? current.clusterId
    const targetCluster = findCluster(targetClusterId)
    if (!targetCluster) {
      traceGesture('drop-invalid', { reason: 'target-cluster-missing', targetClusterId })
      gesture.value = null
      return { ok: false, message: '目标分组不存在' }
    }

    // 跨簇移动：从源簇移除拖拽磁贴，合并到目标簇的预览布局
    if (current.kind === 'move' && targetCluster.id !== cluster.id) {
      const sourceTiles = cluster.tiles
      const unit = sourceTiles.find((tile) => tile.id === current.tileId)
      if (!unit) {
        traceGesture('drop-invalid', { reason: 'tile-missing', clusterId: cluster.id, tileId: current.tileId })
        gesture.value = null
        return { ok: false, message: '找不到被移动的磁贴' }
      }
      const sourceExtentBefore = cluster.extent
      const destExtentBefore = targetCluster.extent

      const destTiles = targetCluster.tiles
      applyPlacements(destTiles, current.preview, false)

      const previewMap = new Map<string, Placement>()
      for (const placement of current.preview as Array<Placement & { id?: string }>) {
        if (typeof placement.id === 'string') previewMap.set(placement.id, placement)
      }
      const placement = previewMap.get(unit.id)
      if (placement) {
        unit.x = placement.x
        unit.y = placement.y
        unit.w = placement.w
        unit.h = placement.h
      }

      cluster.tiles = sourceTiles.filter((tile) => tile.id !== unit.id)
      destTiles.push(unit)

      finalizeGestureExtent(cluster)
      finalizeGestureExtent(targetCluster)
      traceGesture('drop-commit-cross', {
        kind: current.kind,
        staticMode: !settings.autoLayout,
        sourceClusterId: cluster.id,
        targetClusterId: targetCluster.id,
        tileId: current.tileId,
        target: current.target,
        staticRowsAdded: current.staticExtraLanes,
        sourceExtentBefore,
        sourceExtentAfter: cluster.extent,
        destExtentBefore,
        destExtentAfter: targetCluster.extent,
      })
      selectTile(targetCluster.id, unit.id)
      gesture.value = null
      return { ok: true, kind: current.kind }
    }

    const tiles = cluster.tiles
    if (!settings.autoLayout && previewMatchesCurrent(tiles, current.preview)) {
      traceGesture('drop-noop', {
        kind: current.kind,
        staticMode: true,
        clusterId: cluster.id,
        tileId: current.tileId,
        staticRowsAdded: current.staticExtraLanes,
      })
      gesture.value = null
      return { ok: true, kind: current.kind }
    }
    const extentBefore = cluster.extent
    applyPlacements(tiles, current.preview, current.kind === 'resize')
    finalizeGestureExtent(cluster)
    traceGesture('drop-commit', {
      kind: current.kind,
      staticMode: !settings.autoLayout,
      clusterId: cluster.id,
      tileId: current.tileId,
      target: current.target,
      staticRowsAdded: current.staticExtraLanes,
      extentBefore,
      extentAfter: cluster.extent,
    })
    gesture.value = null
    return { ok: true, kind: current.kind }
  }

  // ---------------------------------------------------------------------------
  // 模拟启动（后端打印日志并返回状态）
  // ---------------------------------------------------------------------------
  async function checkHealth(): Promise<boolean> {
    try {
      const health = await fetchHealth()
      backendOnline.value = health.status === 'ok'
      backendChecked.value = true
      return backendOnline.value
    } catch {
      backendOnline.value = false
      backendChecked.value = true
      return false
    }
  }

  async function refreshLogs(): Promise<void> {
    try {
      const data = await fetchLogs(80)
      logs.value = Array.isArray(data.entries) ? data.entries : []
      backendOnline.value = true
      backendChecked.value = true
    } catch {
      // 后端不可用时由健康检查更新状态，保留已有日志
    }
  }

  async function init(): Promise<void> {
    if (initPromise) return initPromise
    initPromise = (async () => {
      const ok = await checkHealth()
      if (ok) await refreshLogs()
      if (healthTimer == null && typeof window !== 'undefined') {
        healthTimer = window.setInterval(() => {
          void checkHealth()
        }, 20000)
      }
    })()
    return initPromise
  }

  function launchResource(input: LaunchInput): Promise<LaunchResponse> {
    const pending = pendingLaunches.get(input.key)
    if (pending) return pending
    launching.value = { ...launching.value, [input.key]: true }
    const task = (async (): Promise<LaunchResponse> => {
      try {
        const response = await requestLaunch(input)
        launchResults.value = { ...launchResults.value, [input.key]: response }
        void refreshLogs()
        backendOnline.value = true
        backendChecked.value = true
        return response
      } catch (error) {
        const response: LaunchResponse = {
          requestId: `client-${randomId('req')}`,
          status: 'failed',
          simulated: true,
          message: error instanceof Error ? `模拟后端连接失败：${error.message}` : '模拟后端连接失败',
          launchedAt: new Date().toISOString(),
          durationMs: 0,
          pid: null,
          target: input.action.target,
          title: input.title,
        }
        launchResults.value = { ...launchResults.value, [input.key]: response }
        return response
      } finally {
        const next = { ...launching.value }
        delete next[input.key]
        launching.value = next
        pendingLaunches.delete(input.key)
      }
    })()
    pendingLaunches.set(input.key, task)
    return task
  }

  function launchTile(clusterId: string, tile: Tile): Promise<LaunchResponse> {
    const key = `tile:${tile.id}`
    return launchResource({
      key,
      title: tile.title || '未命名磁贴',
      icon: tile.icon,
      action: tile.action ? { ...tile.action } : { type: 'app', target: '' },
      tileId: tile.id,
      clusterId,
      source: 'tile',
    })
  }

  function openAddTileModal(clusterId?: string): void {
    const target = clusterId ?? activeClusterId.value ?? clusters.value[0]?.id
    if (!target) return
    ui.addTileClusterId = target
    ui.addTileOpen = true
    contextMenu.value = null
  }

  function closeAddTileModal(): void {
    ui.addTileOpen = false
    ui.addTileClusterId = null
  }

  function switchToAddTileCluster(clusterId: string): void {
    if (findCluster(clusterId)) ui.addTileClusterId = clusterId
  }

  return {
    // 状态
    settings,
    clusters,
    editMode,
    activeClusterId,
    selected,
    gesture,
    contextMenu,
    gestureTrace,
    ui,
    backendOnline,
    backendChecked,
    logs,
    launching,
    launchResults,
    // 计算属性
    maxTileSize,
    expansionUnitWord,
    fixedUnitWord,
    expansionDirectionLabel,
    sidebarVisible,
    sidebarOverlay,
    sidebarPushOpen,
    selectedTile,
    selectedFolderTile,
    // 基础读取
    findCluster,
    contentExtentOfCluster,
    staticCapacity,
    // 设置 / 重置
    applySettings,
    resetDemo,
    // 编辑模式
    enterTileEditing,
    exitEditMode,
    toggleEditMode,
    // 选择 / 菜单
    selectTile,
    selectInnerTile,
    clearSelection,
    cancelGesture,
    handleStagePointerDown,
    openContextMenu,
    closeContextMenu,
    setActiveCluster,
    // 磁贴
    updateTileFields,
    updateTileBackground,
    updateClusterBackground,
    updateFolderBackground,
    addTile,
    addFolder,
    addFolderTile,
    removeTile,
    removeInnerTile,
    resizeTile,
    // 分组
    addCluster,
    removeCluster,
    renameCluster,
    moveCluster,
    adjustExtent,
    // 键盘选择 / 移动
    focusClusterSelection,
    focusSelectedByDirection,
    moveSelectedBy,
    // 手势
    beginMoveGesture,
    updateGesture,
    beginResizeGesture,
    updateResizeGesture,
    endGesture,
    clearGestureTrace,
    // 后端 / 启动
    init,
    checkHealth,
    refreshLogs,
    launchResource,
    launchTile,
    // 弹窗
    openAddTileModal,
    closeAddTileModal,
    switchToAddTileCluster,
  }
})
