import type {
  HealthResponse,
  LaunchInput,
  LaunchResponse,
  LogsResponse,
} from '@/types/launcher'

async function readJson<T>(response: Response): Promise<T> {
  let data: unknown = null
  try {
    data = await response.json()
  } catch {
    data = null
  }
  if (!response.ok) {
    const detail = (data as { detail?: unknown } | null)?.detail
    const message = typeof detail === 'string'
      ? detail
      : Array.isArray(detail)
        ? detail.map((item) => (item as { msg?: string }).msg ?? JSON.stringify(item)).join('；')
        : `请求失败（HTTP ${response.status}）`
    throw new Error(message)
  }
  return data as T
}

export async function launchAction(input: LaunchInput): Promise<LaunchResponse> {
  const response = await fetch('/api/launch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({
      tileId: input.tileId ?? null,
      clusterId: input.clusterId ?? null,
      title: input.title,
      icon: input.icon ?? null,
      source: input.source,
      action: {
        type: input.action.type,
        target: input.action.target,
        args: input.action.args ?? null,
      },
      clientTime: new Date().toISOString(),
    }),
  })
  return readJson<LaunchResponse>(response)
}

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch('/api/health', {
    signal: AbortSignal.timeout(3500),
    cache: 'no-store',
  })
  return readJson<HealthResponse>(response)
}

export async function fetchLogs(limit = 80): Promise<LogsResponse> {
  const response = await fetch(`/api/logs?limit=${limit}`, {
    signal: AbortSignal.timeout(4000),
    cache: 'no-store',
  })
  return readJson<LogsResponse>(response)
}
