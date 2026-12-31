<script setup lang="ts">
import { useMessage } from 'naive-ui'
import {
  Check,
  Pencil,
  Settings,
  SquareTerminal,
} from 'lucide-vue-next'
import { useLauncherStore } from '@/stores/launcher'

const store = useLauncherStore()
const message = useMessage()

async function onCheckHealth() {
  const online = await store.checkHealth()
  if (online) {
    void store.refreshLogs()
    message.success('模拟后端在线（FastAPI · 127.0.0.1:8765）')
  } else {
    message.warning('模拟后端离线：请运行 python -m uvicorn backend.main:app --port 8765')
  }
}

function openLogs() {
  store.ui.activityOpen = true
  void store.refreshLogs()
}

function onToggleEdit() {
  store.toggleEditMode()
}

function openSettings() {
  store.ui.settingsOpen = true
}
</script>

<template>
  <header class="launcher-toolbar">
    <div class="toolbar-brand">
      <span class="brand-glyph" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <div class="brand-copy">
        <div class="brand-title-row">
          <h1>TileFlow</h1>
          <span class="brand-sub">磁贴启动器</span>
        </div>
      </div>
    </div>

    <div class="toolbar-actions">
      <button
        type="button"
        class="toolbar-status"
        :class="store.backendOnline ? 'is-online' : 'is-offline'"
        title="点击重新检测模拟后端连接"
        data-action="health"
        @click="onCheckHealth"
      >
        <i class="status-dot"></i>
        <span>{{ store.backendOnline ? '模拟后端在线' : store.backendChecked ? '模拟后端离线' : '检测后端…' }}</span>
      </button>

      <button type="button" class="toolbar-btn" title="查看后端启动日志" data-action="logs" @click="openLogs">
        <SquareTerminal :size="15" />
        <span>运行日志</span>
        <em v-if="store.logs.length" class="toolbar-count">{{ store.logs.length }}</em>
      </button>

      <button
        type="button"
        class="toolbar-btn is-primary"
        :class="{ 'is-active': store.editMode }"
        :title="store.editMode ? '退出编辑模式' : '进入编辑模式'"
        data-action="toggle-edit"
        @click="onToggleEdit"
      >
        <component :is="store.editMode ? Check : Pencil" :size="15" />
        <span>{{ store.editMode ? '完成编辑' : '编辑模式' }}</span>
      </button>

      <button type="button" class="toolbar-icon-btn" title="启动器设置" aria-label="启动器设置" data-action="settings" @click="openSettings">
        <Settings :size="17" />
      </button>
    </div>
  </header>
</template>
