import type { PatternId, TileBackground } from '@/types/launcher'

export interface BackgroundPreset {
  id: string
  name: string
  colors: [string, string]
  angle: number
  pattern: PatternId
}

/** 简约预设：低装饰性的纯色 / 双色块，不再附带纹理图案 */
export const TILE_PRESETS: BackgroundPreset[] = [
  { id: 'azure', name: '蓝', colors: ['#1f6feb', '#2f81f7'], angle: 135, pattern: 'none' },
  { id: 'ocean', name: '青', colors: ['#0e7490', '#0891b2'], angle: 135, pattern: 'none' },
  { id: 'mint', name: '绿', colors: ['#15803d', '#22c55e'], angle: 135, pattern: 'none' },
  { id: 'amber', name: '琥珀', colors: ['#b45309', '#f59e0b'], angle: 135, pattern: 'none' },
  { id: 'coral', name: '红', colors: ['#b91c1c', '#ef4444'], angle: 135, pattern: 'none' },
  { id: 'magenta', name: '紫红', colors: ['#a21caf', '#d946ef'], angle: 135, pattern: 'none' },
  { id: 'violet', name: '紫', colors: ['#6d28d9', '#8b5cf6'], angle: 135, pattern: 'none' },
  { id: 'indigo', name: '靛', colors: ['#3730a3', '#6366f1'], angle: 135, pattern: 'none' },
  { id: 'graphite', name: '石墨', colors: ['#272f3b', '#4b5563'], angle: 135, pattern: 'none' },
  { id: 'sunrise', name: '橙', colors: ['#c2410c', '#f59e0b'], angle: 135, pattern: 'none' },
  { id: 'aurora', name: '极光', colors: ['#0b6e99', '#7b2ff7'], angle: 135, pattern: 'none' },
  { id: 'forest', name: '松绿', colors: ['#166534', '#2f855a'], angle: 135, pattern: 'none' },
]

export function makeBackground(
  presetIdOrColors: string | [string, string],
  overrides: Partial<TileBackground> = {},
): TileBackground {
  const preset = typeof presetIdOrColors === 'string'
    ? TILE_PRESETS.find((item) => item.id === presetIdOrColors) ?? TILE_PRESETS[0]
    : null
  const colors: [string, string] = preset ? [...preset.colors] : [...(presetIdOrColors as [string, string])]
  return {
    type: 'gradient',
    colors,
    angle: preset?.angle ?? 135,
    pattern: 'none',
    overlay: 0.4,
    ...overrides,
  }
}

export function cloneBackground(bg: TileBackground): TileBackground {
  return { ...bg, colors: [...bg.colors] as [string, string] }
}

export function withAlpha(color: string, alpha: number): string {
  const c = color.trim()
  const hex = c.startsWith('#') ? c.slice(1) : ''
  if (/^[0-9a-f]{3}$/i.test(hex)) {
    const r = parseInt(hex[0] + hex[0], 16)
    const g = parseInt(hex[1] + hex[1], 16)
    const b = parseInt(hex[2] + hex[2], 16)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  if (/^[0-9a-f]{6}$/i.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    return `rgba(${r}, ${g}, ${b}, ${alpha})`
  }
  return c
}

/** 将磁贴背景描述转换为可用于 CSS 的样式对象（无纹理、无装饰） */
export function backgroundStyle(bg: TileBackground): Record<string, string> {
  const [a, b] = bg.colors
  const angle = bg.angle ?? 135
  if (bg.type === 'solid') {
    return { backgroundColor: a, backgroundImage: 'none' }
  }
  if (bg.type === 'image' && bg.image && bg.image.trim()) {
    const overlay = Math.min(0.95, Math.max(0, bg.overlay ?? 0.4))
    return {
      backgroundColor: a,
      backgroundImage: `linear-gradient(${angle}deg, ${withAlpha(a, Math.min(1, overlay + 0.25))}, ${withAlpha(b, overlay)}), url("${bg.image.trim().replace(/"/g, '%22')}")`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
    }
  }
  return {
    backgroundColor: a,
    backgroundImage: `linear-gradient(${angle}deg, ${a} 0%, ${b} 100%)`,
  }
}

export function describeBackground(bg: TileBackground): string {
  if (bg.type === 'solid') return `纯色 ${bg.colors[0]}`
  if (bg.type === 'image') return `图片背景 ${bg.image?.trim() ? '' : '（未填写地址，回退为渐变）'}`
  return `渐变 ${bg.colors[0]} → ${bg.colors[1]}`
}
