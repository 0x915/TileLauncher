import type {
  AppDefinition,
  LauncherSettings,
  Tile,
  TileAction,
  TileBackground,
  TileCluster,
} from '@/types/launcher'
import { cloneBackground, makeBackground } from '@/utils/backgrounds'
import { makeClusterBackground } from '@/utils/clusterBackground'
import { contentExtent, getMaxTileSize } from '@/utils/grid'

export const STORAGE_KEY = 'tileflow.launcher.v6'

export const DEFAULT_SETTINGS: LauncherSettings = {
  layoutMode: 'fixed-columns',
  fixedCount: 4,
  autoLayout: true,
  maxShort: 2,
  maxLong: 4,
  appListMode: 'push',
}

export interface SeedState {
  settings: LauncherSettings
  clusters: TileCluster[]
}

/** 演示用图片背景（本地 public/demo 下的 SVG，不走网络） */
function imageBackground(image: string, tint: [string, string], overlay = 0.16): TileBackground {
  return {
    type: 'image',
    colors: [...tint] as [string, string],
    angle: 135,
    pattern: 'none',
    overlay,
    image,
  }
}

function tile(
  id: string,
  title: string,
  subtitle: string,
  icon: string,
  bg: TileBackground,
  x: number,
  y: number,
  w: number,
  h: number,
  action: TileAction,
): Tile {
  return { id, title, subtitle, icon, bg, x, y, w, h, action }
}

function buildCluster(
  id: string,
  title: string,
  tiles: Tile[],
): TileCluster {
  const extent = Math.max(1, contentExtent(tiles, DEFAULT_SETTINGS.layoutMode))
  return { id, title, tiles, extent, background: makeClusterBackground(false) }
}

/** 首次载入 / 重置时使用的演示数据：3 个分组、交互磁贴与大文件夹示例 */
export function createSeedState(): SeedState {
  const efficiency = [
    tile(
      'tile-edge',
      'Microsoft Edge',
      '浏览器 · 快速访问',
      'Compass',
      makeBackground('azure'),
      0, 0, 2, 2,
      { type: 'url', target: 'https://www.bing.com' },
    ),
    tile(
      'tile-terminal',
      '终端',
      'PowerShell · 模拟启动',
      'Terminal',
      makeBackground('graphite'),
      2, 0, 2, 2,
      { type: 'command', target: 'wt.exe', args: '-p PowerShell' },
    ),
    tile(
      'tile-vscode',
      'Visual Studio Code',
      '代码编辑器',
      'Code',
      makeBackground('indigo'),
      0, 2, 2, 2,
      { type: 'app', target: 'code' },
    ),
    tile(
      'tile-files',
      '文件资源管理器',
      '文档 · 项目 · 下载',
      'FolderOpen',
      makeBackground('amber'),
      2, 2, 2, 2,
      { type: 'folder', target: 'C:\\Users\\Lin\\Documents' },
    ),
  ]

  const life = [
    tile(
      'tile-weather',
      '天气',
      '24° 晴 · 上海',
      'CloudSun',
      makeBackground(['#0284c7', '#38bdf8'], { angle: 160 }),
      0, 0, 2, 2,
      { type: 'app', target: 'msn-weather' },
    ),
    tile(
      'tile-calendar',
      '日历',
      '12月30日 · 周三',
      'CalendarDays',
      makeBackground(['#d83b01', '#ff8a00'], { angle: 150 }),
      2, 0, 1, 4,
      { type: 'app', target: 'outlook-calendar' },
    ),
    tile(
      'tile-todo',
      '待办事项',
      '3 项待办',
      'ListTodo',
      makeBackground('violet'),
      3, 0, 1, 2,
      { type: 'app', target: 'ms-todo' },
    ),
    tile(
      'tile-mail',
      '邮件',
      '12 封未读',
      'Mail',
      makeBackground('ocean'),
      3, 2, 1, 2,
      { type: 'app', target: 'outlook' },
    ),
    {
      id: 'folder-life-demo',
      title: '',
      icon: 'Folder',
      bg: makeBackground('graphite'),
      x: 0,
      y: 2,
      w: 2,
      h: 2,
      folder: {
        background: {
          enabled: true,
          baseColor: '#12253a',
          cells: [
            { x: 0, y: 0, type: 'image' as const, color: '#0f766e', image: '/demo/tile-photos.svg', overlay: 0.18 },
            { x: 1, y: 0, type: 'image' as const, color: '#0f766e', image: '/demo/tile-photos.svg', overlay: 0.18 },
            { x: 0, y: 1, type: 'color' as const, color: '#1d4ed8' },
            { x: 1, y: 1, type: 'color' as const, color: '#0f766e' },
          ],
        },
        tiles: [
          tile(
            'folder-life-notes',
            '便笺',
            '',
            'StickyNote',
            makeBackground('aurora'),
            0, 0, 1, 1,
            { type: 'app', target: 'notepad' },
          ),
          tile(
            'folder-life-calendar',
            '日程',
            '',
            'CalendarDays',
            makeBackground('sunrise'),
            1, 0, 1, 1,
            { type: 'app', target: 'calendar' },
          ),
        ],
      },
    },
  ]

  const create = [
    tile(
      'tile-photos',
      '照片',
      '128 张 · 图片背景示意',
      'Image',
      imageBackground('/demo/tile-photos.svg', ['#0f766e', '#0e7490'], 0.16),
      0, 0, 2, 2,
      { type: 'app', target: 'ms-photos' },
    ),
    tile(
      'tile-music',
      '音乐',
      'Lo-Fi · 图片背景示意',
      'Music',
      imageBackground('/demo/tile-music.svg', ['#6d28d9', '#a21caf'], 0.14),
      2, 0, 2, 2,
      { type: 'app', target: 'spotify' },
    ),
    tile(
      'tile-paint',
      '画图',
      '轻量绘图',
      'Brush',
      makeBackground('forest'),
      0, 2, 2, 1,
      { type: 'app', target: 'mspaint' },
    ),
    tile(
      'tile-calc',
      '计算器',
      '标准计算',
      'Calculator',
      makeBackground('graphite'),
      2, 2, 1, 1,
      { type: 'app', target: 'calc' },
    ),
    tile(
      'tile-notepad',
      '记事本',
      '纯文本笔记',
      'StickyNote',
      makeBackground('sunrise'),
      3, 2, 1, 1,
      { type: 'app', target: 'notepad' },
    ),
  ]

  const clusters: TileCluster[] = [
    buildCluster('cluster-efficiency', '效率', efficiency),
    buildCluster('cluster-life', '资讯与生活', life),
    buildCluster('cluster-create', '创作与工具', create),
  ]

  return {
    settings: { ...DEFAULT_SETTINGS },
    clusters,
  }
}

/** 根据应用目录条目生成一个交互磁贴 */
export function tileFromApp(app: AppDefinition, maxSize: { w: number; h: number }, id?: string): Tile {
  const w = Math.min(app.defaultW ?? 2, maxSize.w)
  const h = Math.min(app.defaultH ?? 2, maxSize.h)
  return {
    id: id ?? `tile-${app.id}-${Math.random().toString(36).slice(2, 7)}`,
    title: app.name,
    subtitle: app.subtitle,
    icon: app.icon,
    bg: cloneBackground(app.bg),
    action: { ...app.action },
    x: 0,
    y: 0,
    w,
    h,
  }
}

export function createBlankTile(maxSize: { w: number; h: number }): Tile {
  return {
    id: `tile-custom-${Math.random().toString(36).slice(2, 8)}`,
    title: '自定义磁贴',
    subtitle: '在右侧编辑动作与背景',
    icon: 'Rocket',
    bg: makeBackground('aurora'),
    action: { type: 'app', target: 'custom-app' },
    x: 0,
    y: 0,
    w: Math.min(2, maxSize.w),
    h: Math.min(2, maxSize.h),
  }
}

export function defaultExtentFor(clusters: TileCluster[], mode: LauncherSettings['layoutMode'], fixedCount: number, maxShort: number, maxLong: number): number {
  const max = getMaxTileSize({ layoutMode: mode, maxShort, maxLong })
  let extent = 1
  for (const cluster of clusters) {
    const clamped = cluster.tiles.map((tile) => ({
      ...tile,
      w: Math.min(tile.w, max.w),
      h: Math.min(tile.h, max.h),
    }))
    extent = Math.max(extent, contentExtent(clamped, mode))
  }
  return Math.max(1, Math.min(extent, fixedCount > 0 ? 999 : 999))
}