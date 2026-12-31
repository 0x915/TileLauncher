import type { ClusterBackground, ClusterBgCell } from '@/types/launcher'
import { clamp } from './grid'

export const DEFAULT_CLUSTER_BG_COLOR = '#111b2a'

export function makeClusterBackground(enabled = false, baseColor = DEFAULT_CLUSTER_BG_COLOR): ClusterBackground {
  return { enabled, baseColor, cells: [] }
}

export function cloneClusterBackground(bg: ClusterBackground): ClusterBackground {
  return {
    enabled: bg.enabled,
    baseColor: bg.baseColor,
    cells: bg.cells.map((cell) => ({ ...cell })),
  }
}

export function bgCellKey(x: number, y: number): string {
  return `${x},${y}`
}

export function sanitizeClusterBackground(raw: unknown, defaultEnabled = false): ClusterBackground {
  const value = raw as Partial<ClusterBackground> | null | undefined
  if (!value || typeof value !== 'object') return makeClusterBackground(defaultEnabled)
  const seen = new Set<string>()
  const cells: ClusterBgCell[] = []
  if (Array.isArray(value.cells)) {
    for (const item of value.cells) {
      const cell = item as Partial<ClusterBgCell> | null | undefined
      if (!cell || typeof cell !== 'object') continue
      const x = Math.max(0, Math.round(Number(cell.x)))
      const y = Math.max(0, Math.round(Number(cell.y)))
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue
      const key = bgCellKey(x, y)
      if (seen.has(key)) continue
      seen.add(key)
      const type = cell.type === 'image' ? 'image' : 'color'
      const color = typeof cell.color === 'string' && cell.color ? cell.color : DEFAULT_CLUSTER_BG_COLOR
      const image = typeof cell.image === 'string' && cell.image.trim() ? cell.image.trim() : undefined
      const overlay = Number.isFinite(Number(cell.overlay)) ? clamp(Number(cell.overlay), 0, 1) : 0.16
      if (type === 'image' && !image) {
        cells.push({ x, y, type: 'color', color })
      } else {
        cells.push({ x, y, type, color, image, overlay })
      }
    }
  }
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : defaultEnabled,
    baseColor: typeof value.baseColor === 'string' && value.baseColor ? value.baseColor : DEFAULT_CLUSTER_BG_COLOR,
    cells,
  }
}

export interface BackgroundImageGroup {
  image: string
  overlay: number
  minX: number
  minY: number
  maxX: number
  maxY: number
  cells: Array<{ x: number; y: number }>
}

/**
 * 相邻且图片相同的栅格组成一个共享图片区域：
 * 渲染时每个栅格只负责自己那一份裁剪，但背景坐标相对整个连通区域统一计算，
 * 因此连续栅格会显示一张连续的大图，而不是每格重复自己的图片。
 */
export function groupBackgroundImageCells(
  cells: ClusterBgCell[],
  cols: number,
  rows: number,
): BackgroundImageGroup[] {
  const map = new Map<string, ClusterBgCell>()
  for (const cell of cells) {
    if (cell.type !== 'image' || !cell.image) continue
    if (cell.x < 0 || cell.y < 0 || cell.x >= cols || cell.y >= rows) continue
    map.set(bgCellKey(cell.x, cell.y), cell)
  }
  const visited = new Set<string>()
  const groups: BackgroundImageGroup[] = []
  for (const [startKey, startCell] of map) {
    if (visited.has(startKey)) continue
    const image = startCell.image!
    const overlay = startCell.overlay ?? 0.16
    const queue: ClusterBgCell[] = [startCell]
    visited.add(startKey)
    const found: ClusterBgCell[] = []
    while (queue.length > 0) {
      const current = queue.shift()!
      found.push(current)
      const neighbors = [
        [current.x - 1, current.y],
        [current.x + 1, current.y],
        [current.x, current.y - 1],
        [current.x, current.y + 1],
      ]
      for (const [nx, ny] of neighbors) {
        const key = bgCellKey(nx, ny)
        if (visited.has(key)) continue
        const neighbor = map.get(key)
        if (!neighbor || neighbor.image !== image) continue
        visited.add(key)
        queue.push(neighbor)
      }
    }
    groups.push({
      image,
      overlay,
      minX: Math.min(...found.map((c) => c.x)),
      minY: Math.min(...found.map((c) => c.y)),
      maxX: Math.max(...found.map((c) => c.x)),
      maxY: Math.max(...found.map((c) => c.y)),
      cells: found.map((c) => ({ x: c.x, y: c.y })),
    })
  }
  return groups
}
