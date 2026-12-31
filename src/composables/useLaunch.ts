import { useMessage } from 'naive-ui'
import { useLauncherStore } from '@/stores/launcher'
import type { AppDefinition, LaunchInput, LaunchResponse, Tile } from '@/types/launcher'

/** 统一的启动调用：请求模拟后端 + 根据 running / failed 显示消息反馈 */
export function useLaunch() {
  const store = useLauncherStore()
  const message = useMessage()

  function notify(result: LaunchResponse, silent = false): void {
    if (silent) return
    if (result.status === 'running') {
      message.success(result.pid ? `${result.message} · 模拟 PID ${result.pid}` : result.message, { duration: 3200 })
    } else {
      message.error(result.message, { duration: 4200 })
    }
  }

  async function launch(input: LaunchInput, options: { silent?: boolean } = {}): Promise<LaunchResponse> {
    const result = await store.launchResource(input)
    notify(result, options.silent)
    return result
  }

  async function launchTile(clusterId: string, tile: Tile, options: { silent?: boolean } = {}): Promise<LaunchResponse> {
    const result = await store.launchTile(clusterId, tile)
    notify(result, options.silent)
    return result
  }

  function launchApp(app: AppDefinition, options: { silent?: boolean } = {}): Promise<LaunchResponse> {
    return launch(
      {
        key: `app:${app.id}`,
        title: app.name,
        icon: app.icon,
        action: { ...app.action },
        source: 'applist',
      },
      options,
    )
  }

  return { launch, launchTile, launchApp }
}
