<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NDrawer, NEmpty, NTooltip } from 'naive-ui'
import {
  CircleCheck,
  CircleX,
  RefreshCw,
  SquareTerminal,
  X,
} from 'lucide-vue-next'
import { useLauncherStore } from '@/stores/launcher'

const store = useLauncherStore()
const refreshing = ref(false)

const show = computed({
  get: () => store.ui.activityOpen,
  set: (value: boolean) => {
    store.ui.activityOpen = value
  },
})

watch(
  () => store.ui.activityOpen,
  (open) => {
    if (open) void refresh()
  },
)

async function refresh() {
  if (refreshing.value) return
  refreshing.value = true
  try {
    await store.refreshLogs()
  } finally {
    refreshing.value = false
  }
}

const SOURCE_LABELS: Record<string, string> = {
  tile: '磁贴',
  applist: '应用列表',
  rail: '快捷入口',
  test: '测试',
}

const ACTION_LABELS: Record<string, string> = {
  app: '应用',
  url: '网址',
  command: '命令',
  folder: '文件夹',
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function onShow(value: boolean) {
  show.value = value
}
</script>

<template>
  <NDrawer :show="show" :width="480" placement="right" @update:show="onShow">
    <div class="activity-drawer">
      <header class="activity-head">
        <div class="activity-head-copy">
          <span class="activity-eyebrow">SIMULATED BACKEND LOGS</span>
          <h2><SquareTerminal :size="19" /> 运行日志</h2>
        </div>
        <div class="activity-head-actions">
          <NTooltip :delay="300">
            <template #trigger>
              <button type="button" class="activity-icon-btn" aria-label="刷新日志" :disabled="refreshing" @click="refresh">
                <RefreshCw :size="16" :class="{ spin: refreshing }" />
              </button>
            </template>
            刷新后端日志
          </NTooltip>
          <button type="button" class="activity-icon-btn" aria-label="关闭日志" @click="show = false">
            <X :size="17" />
          </button>
        </div>
      </header>

      <div class="activity-summary">
        <span class="settings-status" :class="store.backendOnline ? 'is-online' : 'is-offline'">
          <i></i>{{ store.backendOnline ? '模拟后端在线' : '模拟后端离线' }}
        </span>
        <span class="activity-summary-text">后端每次收到启动请求都会在终端与 <code>backend/logs/launcher.log</code> 打印日志</span>
      </div>

      <div v-if="!store.backendOnline && store.backendChecked" class="activity-offline-tip">
        无法连接 FastAPI 模拟后端。请在项目根目录运行：
        <code>python -m uvicorn backend.main:app --host 127.0.0.1 --port 8765</code>
      </div>

      <div class="activity-list">
        <template v-if="store.logs.length">
          <article
            v-for="entry in store.logs"
            :key="entry.id"
            class="activity-entry"
            :class="entry.status"
          >
            <div class="activity-entry-head">
              <span class="activity-entry-status">
                <component :is="entry.status === 'running' ? CircleCheck : CircleX" :size="16" />
                {{ entry.status === 'running' ? '运行中' : '失败' }}
              </span>
              <strong class="activity-entry-title">{{ entry.title }}</strong>
              <time class="activity-entry-time">{{ formatTime(entry.timestamp) }}</time>
            </div>
            <div class="activity-entry-meta">
              <span class="meta-pill">{{ SOURCE_LABELS[entry.source] ?? entry.source }}</span>
              <span class="meta-pill">{{ ACTION_LABELS[entry.actionType] ?? entry.actionType }}</span>
              <code class="meta-target">{{ (entry.target || '<empty>') + (entry.args ? ' ' + entry.args : '') }}</code>
            </div>
            <p class="activity-entry-message">{{ entry.message }}</p>
            <div class="activity-entry-foot">
              <span>请求 <code>{{ entry.requestId }}</code></span>
              <span v-if="entry.pid">PID {{ entry.pid }}</span>
              <span>{{ entry.durationMs }} ms</span>
            </div>
            <pre class="activity-entry-raw">{{ entry.line }}</pre>
          </article>
        </template>
        <NEmpty v-else description="暂无启动日志" class="activity-empty">
          <template #icon><SquareTerminal :size="30" /></template>
          <template #extra>
            <p class="empty-tip">点击任意磁贴、应用列表条目或快捷入口，模拟后端会返回状态并在这里记录日志。</p>
          </template>
        </NEmpty>
      </div>
    </div>
  </NDrawer>
</template>
