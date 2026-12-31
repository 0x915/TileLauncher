export type LayoutMode = 'fixed-columns' | 'fixed-rows'

export type PatternId = 'none' | 'glow' | 'rings' | 'grid' | 'dots' | 'diag' | 'waves'

export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se'

export type AppListMode = 'push' | 'overlay'

export type ActionType = 'app' | 'url' | 'command' | 'folder'

export type LaunchStatus = 'running' | 'failed'

export interface TileAction {
  type: ActionType
  target: string
  args?: string
}

export interface TileBackground {
  type: 'solid' | 'gradient' | 'image'
  colors: [string, string]
  angle: number
  pattern: PatternId
  image?: string
  overlay?: number
}

export type ClusterBgCellType = 'color' | 'image'

export interface ClusterBgCell {
  x: number
  y: number
  type: ClusterBgCellType
  color: string
  image?: string
  overlay?: number
}

/** 主簇 / 大文件夹共用的全栅格背景画布 */
export interface ClusterBackground {
  enabled: boolean
  baseColor: string
  cells: ClusterBgCell[]
}

export interface FolderContent {
  tiles: Tile[]
  background: ClusterBackground
}

export interface Placement {
  x: number
  y: number
  w: number
  h: number
}

export interface Tile extends Placement {
  id: string
  title: string
  subtitle?: string
  icon: string
  bg: TileBackground
  action?: TileAction
  /** 大文件夹：占据父簇网格的特殊磁贴，内部磁贴使用本地网格坐标 */
  folder?: FolderContent
}

export interface TileCluster {
  id: string
  title: string
  tiles: Tile[]
  /** 静态视图下沿扩展方向保留的通道数（行或列） */
  extent: number
  /** 主簇背景画布（与文件夹共用同一套栅格背景规则） */
  background: ClusterBackground
}

export interface LauncherSettings {
  /** fixed-columns：固定列数、向下扩展；fixed-rows：固定行数、向右扩展 */
  layoutMode: LayoutMode
  /** 固定列数 / 行数（2–8，可调） */
  fixedCount: number
  /** 自动消除扩展方向上的空行/空列；关闭后为静态视图，空行空列保留 */
  autoLayout: boolean
  /** 短边最大跨度（1–2，默认 2） */
  maxShort: number
  /** 长边最大跨度（1–4，默认 4） */
  maxLong: number
  /** 应用列表展开方式：push 平铺挤压磁贴区（默认）；overlay 悬浮覆盖磁贴区 */
  appListMode: AppListMode
}

export interface AppDefinition {
  id: string
  name: string
  subtitle: string
  sortKey: string
  icon: string
  bg: TileBackground
  action: TileAction
  defaultW?: number
  defaultH?: number
}

export interface LaunchLogEntry {
  id: string
  requestId: string
  timestamp: string
  title: string
  source: string
  actionType: ActionType
  target: string
  args?: string | null
  status: LaunchStatus
  message: string
  durationMs: number
  pid?: number | null
  line: string
}

export interface LaunchResponse {
  requestId: string
  status: LaunchStatus
  simulated: boolean
  message: string
  launchedAt: string
  durationMs: number
  pid: number | null
  target: string
  title: string
}

export interface HealthResponse {
  status: 'ok'
  service: string
  simulated: boolean
  version: string
  time: string
}

export interface LogsResponse {
  entries: LaunchLogEntry[]
  backendTime: string
}

export interface LaunchInput {
  key: string
  title: string
  icon?: string
  action: TileAction
  tileId?: string
  clusterId?: string
  source: 'tile' | 'applist' | 'rail' | 'test'
}

export interface SelectedRef {
  clusterId: string
  /** 主磁贴 id，或大文件夹磁贴 id */
  tileId: string
  /** 大文件夹内部被选中的磁贴 id（无则为普通磁贴选择） */
  innerTileId?: string
}
