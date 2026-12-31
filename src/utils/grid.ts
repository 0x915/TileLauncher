import type { LayoutMode, LauncherSettings, Placement, TileBackground } from '@/types/launcher'

/** 单个磁贴单元的边长（px） */
export const CELL = 72
/** 磁贴之间的间隙（px） */
export const GAP = 4
/** 节距：一个网格单元占据的像素跨度 */
export const PITCH = CELL + GAP

export interface MaxTileSize {
  w: number
  h: number
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * 磁贴尺寸上限。默认短边 2、长边 4（即 2×4）；
 * 固定列数（向下扩展）时为 2 宽 × 4 高，固定行数（向右扩展）时旋转为 4 宽 × 2 高。
 */
export function getMaxTileSize(settings: Pick<LauncherSettings, 'layoutMode' | 'maxShort' | 'maxLong'>): MaxTileSize {
  return settings.layoutMode === 'fixed-columns'
    ? { w: Math.max(1, settings.maxShort), h: Math.max(1, settings.maxLong) }
    : { w: Math.max(1, settings.maxLong), h: Math.max(1, settings.maxShort) }
}

export function clampTileSize(w: number, h: number, max: MaxTileSize): { w: number; h: number } {
  return {
    w: clamp(Math.round(w), 1, Math.max(1, max.w)),
    h: clamp(Math.round(h), 1, Math.max(1, max.h)),
  }
}

export function overlaps(a: Placement, b: Placement): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

/** 扩展方向上的占用跨度：固定列数时是行数，固定行数时是列数 */
export function laneStart(box: Placement, mode: LayoutMode): number {
  return mode === 'fixed-columns' ? box.y : box.x
}

export function laneSpan(box: Placement, mode: LayoutMode): number {
  return mode === 'fixed-columns' ? box.h : box.w
}

export function fixedStart(box: Placement, mode: LayoutMode): number {
  return mode === 'fixed-columns' ? box.x : box.y
}

export function fixedSpan(box: Placement, mode: LayoutMode): number {
  return mode === 'fixed-columns' ? box.w : box.h
}

/** 当前内容在扩展方向上占用的通道数量 */
export function contentExtent(items: Placement[], mode: LayoutMode): number {
  let max = 0
  for (const item of items) {
    max = Math.max(max, laneStart(item, mode) + laneSpan(item, mode))
  }
  return max
}

export function contentFixedExtent(items: Placement[], mode: LayoutMode): number {
  let max = 0
  for (const item of items) {
    max = Math.max(max, fixedStart(item, mode) + fixedSpan(item, mode))
  }
  return max
}

export function gridDimensions(lanes: number, fixedCount: number, mode: LayoutMode): { cols: number; rows: number } {
  const safeLanes = Math.max(1, lanes)
  return mode === 'fixed-columns'
    ? { cols: fixedCount, rows: safeLanes }
    : { cols: safeLanes, rows: fixedCount }
}

export function isValidPlacement(box: Placement, mode: LayoutMode, fixedCount: number, capacity?: number): boolean {
  if (box.x < 0 || box.y < 0 || box.w < 1 || box.h < 1) return false
  if (mode === 'fixed-columns') {
    if (box.x + box.w > fixedCount) return false
    if (capacity != null && box.y + box.h > capacity) return false
  } else {
    if (box.y + box.h > fixedCount) return false
    if (capacity != null && box.x + box.w > capacity) return false
  }
  return true
}

/**
 * 自动布局：消除扩展方向上完全空白的行/列，同时保留其余方向上的相对位置。
 * 例如固定列数（向下扩展）时，仅删除空行；固定行数（向右扩展）时，仅删除空列。
 */
export function compactBoxes<T extends Placement>(items: T[], mode: LayoutMode): T[] {
  if (items.length <= 1) return items
  const occupied = new Set<number>()
  for (const item of items) {
    const start = laneStart(item, mode)
    const span = laneSpan(item, mode)
    for (let lane = start; lane < start + span; lane++) occupied.add(lane)
  }
  const lanes = [...occupied].sort((a, b) => a - b)
  // 仅当存在缺口时才重新映射
  let hasGap = false
  for (let i = 0; i < lanes.length; i++) {
    if (lanes[i] !== i) {
      hasGap = true
      break
    }
  }
  if (!hasGap) return items

  const mapStart = new Map<number, number>()
  lanes.forEach((lane, index) => mapStart.set(lane, index))
  let changed = false
  const result = items.map((item) => {
    const start = laneStart(item, mode)
    const nextStart = mapStart.get(start) ?? 0
    if (nextStart === start) return item
    changed = true
    return mode === 'fixed-columns' ? { ...item, y: nextStart } : { ...item, x: nextStart }
  })
  return changed ? result : items
}

/**
 * 挤压放置算法（Windows 10 磁贴推进逻辑）：
 * 把移动/缩放对象放到 target 后，沿磁贴视图的扩展方向（固定列数→向下，固定行数→向右）推开碰撞对象，
 * 被推开的对象继续推动后续对象。返回 [target, ...others] 的新位置；若静态视图空间不足返回 null。
 *
 * @param capacity 静态视图的通道容量；自动布局时传 undefined 表示可无限扩展
 */
export function resolvePlacement(
  target: Placement,
  others: Placement[],
  mode: LayoutMode,
  fixedCount: number,
  capacity?: number,
): Placement[] | null {
  const targetBox: Placement = { x: Math.round(target.x), y: Math.round(target.y), w: Math.round(target.w), h: Math.round(target.h) }
  if (!isValidPlacement(targetBox, mode, fixedCount, capacity)) return null

  const source: Placement[] = others.map((item) => ({ x: item.x, y: item.y, w: item.w, h: item.h }))
  const pushed = new Map<number, Placement>()
  // settledOwners 与 settled 平行：-1 表示移动目标，其余为 source 中的下标，避免把自己上一版位置当成碰撞对象
  const settled: Placement[] = [targetBox]
  const settledOwners: number[] = [-1]
  const settledSlot = new Map<number, number>()

  const getBox = (index: number) => pushed.get(index) ?? source[index]
  let guard = 0

  while (guard++ < 1200) {
    let changed = false
    const order = source.map((_, index) => index)
    order.sort((a, b) => {
      const boxA = getBox(a)
      const boxB = getBox(b)
      return laneStart(boxA, mode) - laneStart(boxB, mode) || fixedStart(boxA, mode) - fixedStart(boxB, mode)
    })

    for (const index of order) {
      const current = getBox(index)
      const conflicts = settled.filter((box, settledIndex) => settledOwners[settledIndex] !== index && overlaps(box, current))
      if (conflicts.length === 0) continue

      const next: Placement = { ...current }
      if (mode === 'fixed-columns') {
        next.y = Math.max(...conflicts.map((box) => box.y + box.h))
        if (next.y <= current.y) continue
      } else {
        next.x = Math.max(...conflicts.map((box) => box.x + box.w))
        if (next.x <= current.x) continue
      }

      pushed.set(index, next)
      const slot = settledSlot.get(index)
      if (slot != null) {
        settled[slot] = next
      } else {
        settledSlot.set(index, settled.length)
        settled.push(next)
        settledOwners.push(index)
      }
      changed = true
    }

    if (!changed) break
  }

  const result: Placement[] = [{ ...targetBox }, ...source.map((_, index) => ({ ...getBox(index) }))]

  // 最终校验：边界、容量、无重叠。防止异常布局写入状态。
  for (const box of result) {
    if (!isValidPlacement(box, mode, fixedCount, capacity)) return null
  }
  for (let i = 0; i < result.length; i++) {
    for (let j = i + 1; j < result.length; j++) {
      if (overlaps(result[i], result[j])) return null
    }
  }
  return result
}

/** 按扫描顺序找到第一个可容纳 w×h 的空位，用于新增磁贴 */
export function firstFitPlacement(
  occupied: Placement[],
  w: number,
  h: number,
  mode: LayoutMode,
  fixedCount: number,
  capacity?: number,
): Placement | null {
  if (fixedSpan({ x: 0, y: 0, w, h }, mode) > fixedCount) return null
  const spanLane = laneSpan({ x: 0, y: 0, w, h }, mode)
  if (capacity != null && spanLane > capacity) return null

  const maxExistingLane = occupied.reduce((max, item) => Math.max(max, laneStart(item, mode)), 0)
  const lastLane = capacity != null ? capacity - spanLane : maxExistingLane + spanLane

  for (let lane = 0; lane <= lastLane; lane++) {
    for (let fixed = 0; fixed + fixedSpan({ x: 0, y: 0, w, h }, mode) <= fixedCount; fixed++) {
      const candidate: Placement = mode === 'fixed-columns'
        ? { x: fixed, y: lane, w, h }
        : { x: lane, y: fixed, w, h }
      if (!occupied.some((item) => overlaps(item, candidate))) return candidate
    }
  }
  return null
}

/** 把网格坐标换算为像素矩形 */
export function cellRect(placement: Placement): { left: number; top: number; width: number; height: number } {
  return {
    left: placement.x * PITCH,
    top: placement.y * PITCH,
    width: placement.w * PITCH - GAP,
    height: placement.h * PITCH - GAP,
  }
}

export function tileCssRect(placement: Placement): Record<string, string> {
  const r = cellRect(placement)
  return {
    transform: `translate3d(${r.left}px, ${r.top}px, 0)`,
    width: `${r.width}px`,
    height: `${r.height}px`,
  }
}

/** 当固定数/方向/尺寸上限变化时，将瓦片重新压入新网格（保留原有顺序与相对形状） */
export function repackBoxes<T extends Placement>(
  items: T[],
  mode: LayoutMode,
  fixedCount: number,
  oldMode: LayoutMode,
): T[] {
  const sorted = [...items].sort((a, b) => {
    return (
      laneStart(a, oldMode) - laneStart(b, oldMode) ||
      fixedStart(a, oldMode) - fixedStart(b, oldMode)
    )
  })
  const placed: Placement[] = []
  const result: T[] = []
  for (const item of sorted) {
    const spot = firstFitPlacement(placed, item.w, item.h, mode, fixedCount)
    if (!spot) {
      // 理论不会发生；兜底放到末尾新通道
      const lane = contentExtent(placed, mode)
      const fallback: Placement = mode === 'fixed-columns' ? { x: 0, y: lane, w: item.w, h: item.h } : { x: lane, y: 0, w: item.w, h: item.h }
      placed.push(fallback)
      result.push({ ...item, ...fallback })
    } else {
      placed.push(spot)
      result.push({ ...item, ...spot })
    }
  }
  return result
}

export function randomId(prefix: string): string {
  const raw = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
    : Math.random().toString(36).slice(2, 12)
  return `${prefix}-${raw}`
}

export function isDarkBackground(_bg: TileBackground): boolean {
  return true
}
