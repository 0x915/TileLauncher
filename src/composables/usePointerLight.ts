import { reactive } from 'vue'

/**
 * 全局指针光源状态。
 *
 * 悬浮效果不再由单个磁贴的 pointerenter / 最近边算法驱动，而是把指针视为一个平面光源：
 * 每块磁贴根据自己的屏幕矩形与光源位置计算光照强度和高光位置。
 * 因此指针停在两块磁贴的间隙上时，两侧磁贴都会同时被照亮。
 */
export const pointerLight = reactive({
  x: -9999,
  y: -9999,
  active: false,
  /** 每次指针移动、滚动、缩放或按下时递增，便于各磁贴重新计算局部光照 */
  version: 0,
})

let installed = false

/** 在应用根部安装一次全局指针跟踪，返回卸载函数 */
export function installPointerLight(): () => void {
  if (installed || typeof window === 'undefined') return () => {}
  installed = true

  const update = (event: PointerEvent) => {
    pointerLight.x = event.clientX
    pointerLight.y = event.clientY
    pointerLight.active = true
    pointerLight.version++
  }

  const bump = () => {
    pointerLight.version++
  }

  const leave = () => {
    pointerLight.active = false
    pointerLight.version++
  }

  window.addEventListener('pointermove', update, { passive: true })
  window.addEventListener('pointerdown', update, { passive: true, capture: true })
  window.addEventListener('resize', bump, { passive: true })
  window.addEventListener('scroll', bump, { passive: true, capture: true })
  window.addEventListener('blur', leave)
  document.addEventListener('pointerleave', leave)

  return () => {
    window.removeEventListener('pointermove', update)
    window.removeEventListener('pointerdown', update, true)
    window.removeEventListener('resize', bump)
    window.removeEventListener('scroll', bump, true)
    window.removeEventListener('blur', leave)
    document.removeEventListener('pointerleave', leave)
    installed = false
    pointerLight.active = false
  }
}

export interface PointerLightSample {
  intensity: number
  lx: number
  ly: number
}

/** 指针光源的影响半径（px，屏幕像素） */
export const LIGHT_DISTANCE = 96

/**
 * 计算一个矩形区域受到指针光源照射的强度与局部高光坐标。
 * - 光源落在矩形内部：强度 1，高光坐标就是指针位置；
 * - 光源在矩形外：按到矩形最近点的欧氏距离平滑衰减，高光坐标保留真实光源位置（可落在磁贴外），
 *   画面由 radial-gradient 自然裁剪，不进行“哪条边更近”的离散判断。
 */
export function samplePointerLight(rect: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>): PointerLightSample {
  if (!pointerLight.active || rect.width <= 0 || rect.height <= 0) {
    return { intensity: 0, lx: rect.width / 2, ly: rect.height / 2 }
  }
  const lx = pointerLight.x - rect.left
  const ly = pointerLight.y - rect.top
  const dx = lx < 0 ? -lx : lx > rect.width ? lx - rect.width : 0
  const dy = ly < 0 ? -ly : ly > rect.height ? ly - rect.height : 0
  const outside = Math.hypot(dx, dy)
  const raw = Math.min(1, Math.max(0, 1 - outside / LIGHT_DISTANCE))
  // 平滑衰减，让近处明亮、远处自然消失
  const intensity = Math.pow(raw, 1.5)
  return { intensity, lx, ly }
}
