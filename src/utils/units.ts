import type { LayoutMode, Placement, Tile } from '@/types/launcher'
import { compactBoxes, contentExtent, laneSpan, fixedSpan, laneStart, fixedStart, resolvePlacement, type MaxTileSize } from './grid'

export interface TilePlacement extends Placement {
  id: string
}

export function buildTileUnits(tiles: Tile[]): TilePlacement[] {
  return tiles.map((tile) => ({ id: tile.id, x: tile.x, y: tile.y, w: tile.w, h: tile.h }))
}

export function unitsToBoxes(units: TilePlacement[]): Placement[] {
  return units.map((unit) => ({ x: unit.x, y: unit.y, w: unit.w, h: unit.h }))
}

export function unitsToTilePlacements(
  units: TilePlacement[],
  boxes: Placement[],
  sizeOverrides?: Map<string, { w: number; h: number }>,
): TilePlacement[] {
  return units.map((unit, index) => {
    const box = boxes[index] ?? unit
    const override = sizeOverrides?.get(unit.id)
    return {
      id: unit.id,
      x: box.x,
      y: box.y,
      w: override?.w ?? unit.w,
      h: override?.h ?? unit.h,
    }
  })
}

/**
 * 将指定磁贴移动到 targetBox，并按扩展方向挤压其他磁贴。
 * 返回与 units 顺序对齐的新盒子数组（含移动磁贴本身）；空间不足时返回 null。
 */
export function reseatUnits(
  units: TilePlacement[],
  movingUnitId: string,
  targetBox: Placement,
  mode: LayoutMode,
  fixedCount: number,
  capacity?: number,
): Placement[] | null {
  const movingIndex = units.findIndex((unit) => unit.id === movingUnitId)
  if (movingIndex < 0) return null
  const others = units.filter((_, index) => index !== movingIndex).map((unit) => ({
    x: unit.x,
    y: unit.y,
    w: unit.w,
    h: unit.h,
  }))
  const layout = resolvePlacement(targetBox, others, mode, fixedCount, capacity)
  if (!layout) return null
  const boxes: Placement[] = new Array(units.length)
  boxes[movingIndex] = layout[0]
  let cursor = 1
  units.forEach((_, index) => {
    if (index !== movingIndex) boxes[index] = layout[cursor++]
  })
  return boxes
}

/** 对单元做自动紧凑压缩（消除扩展方向上的空通道） */
export function compactUnits(units: TilePlacement[], mode: LayoutMode): TilePlacement[] {
  const compactedBoxes = compactBoxes(units, mode)
  return units.map((unit, index) => ({
    ...unit,
    x: compactedBoxes[index].x,
    y: compactedBoxes[index].y,
  }))
}

/**
 * 重新排布磁贴：按原顺序扫描首个可用位置，并按新的最大尺寸裁剪。
 */
export function repackTiles(
  tiles: Tile[],
  mode: LayoutMode,
  oldMode: LayoutMode,
  fixedCount: number,
  maxSize: MaxTileSize,
): TilePlacement[] {
  const sorted = tiles
    .map((tile) => ({
      id: tile.id,
      x: tile.x,
      y: tile.y,
      w: Math.min(tile.w, maxSize.w),
      h: Math.min(tile.h, maxSize.h),
    }))
    .sort((a, b) => {
      return laneStart(a, oldMode) - laneStart(b, oldMode) || fixedStart(a, oldMode) - fixedStart(b, oldMode)
    })

  const placed: Placement[] = []
  const boxes: Placement[] = []
  const maxLaneLimit = sorted.reduce((max, unit) => Math.max(max, laneStart(unit, oldMode) + laneSpan(unit, oldMode)), 0) + 8

  for (const unit of sorted) {
    let spot: Placement | null = null
    for (let lane = 0; !spot && lane <= maxLaneLimit + contentExtent(placed, mode); lane++) {
      for (let fixed = 0; fixed + fixedSpan(unit, mode) <= fixedCount; fixed++) {
        const candidate: Placement = mode === 'fixed-columns'
          ? { x: fixed, y: lane, w: unit.w, h: unit.h }
          : { x: lane, y: fixed, w: unit.w, h: unit.h }
        const collision = placed.some(
          (p) =>
            p.x < candidate.x + candidate.w &&
            p.x + p.w > candidate.x &&
            p.y < candidate.y + candidate.h &&
            p.y + p.h > candidate.y,
        )
        if (!collision) {
          spot = candidate
          break
        }
      }
    }
    if (!spot) {
      const lane = contentExtent(placed, mode)
      spot = mode === 'fixed-columns'
        ? { x: 0, y: lane, w: unit.w, h: unit.h }
        : { x: lane, y: 0, w: unit.w, h: unit.h }
    }
    placed.push(spot)
    boxes.push(spot)
  }

  return unitsToTilePlacements(sorted, boxes)
}
