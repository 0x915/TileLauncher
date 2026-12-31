<script setup lang="ts">
import { computed } from 'vue'
import { NButton, NModal, useDialog, useMessage } from 'naive-ui'
import { Database, RotateCcw, Server, Settings, SquareTerminal } from 'lucide-vue-next'
import { useLauncherStore } from '@/stores/launcher'
import LayoutSettingsForm from './LayoutSettingsForm.vue'

const store = useLauncherStore()
const dialog = useDialog()
const message = useMessage()

const show = computed({
  get: () => store.ui.settingsOpen,
  set: (value: boolean) => {
    store.ui.settingsOpen = value
  },
})

const stats = computed(() => ({
  clusters: store.clusters.length,
  tiles: store.clusters.reduce((sum, cluster) => sum + cluster.tiles.length, 0),
}))

async function onCheck() {
  const online = await store.checkHealth()
  if (online) {
    void store.refreshLogs()
    message.success('模拟后端在线')
  } else {
    message.warning('模拟后端离线：请运行 python -m uvicorn backend.main:app --port 8765')
  }
}

function openLogs() {
  store.ui.settingsOpen = false
  store.ui.activityOpen = true
  void store.refreshLogs()
}

function onReset() {
  dialog.warning({
    title: '重置演示数据',
    content: '将恢复初始的 3 个分组、演示磁贴/大文件夹与背景设置，并重置布局设置。此操作不可撤销。',
    positiveText: '重置为演示数据',
    negativeText: '取消',
    onPositiveClick: () => {
      const result = store.resetDemo()
      message.success(result.message ?? '已重置演示数据')
    },
  })
}
</script>

<template>
  <NModal
    v-model:show="show"
    preset="card"
    class="settings-modal"
    :bordered="false"
    :style="{ width: 'min(700px, calc(100vw - 36px))' }"
  >
    <template #header>
      <div class="modal-title-row">
        <span class="modal-title-icon"><Settings :size="17" /></span>
        <div>
          <h2>启动器设置</h2>
          <p>调整磁贴视图方向、固定数量、自动布局、应用列表展开方式与尺寸上限</p>
        </div>
      </div>
    </template>

    <div class="settings-body">
      <LayoutSettingsForm />

      <section class="settings-card">
        <div class="settings-card-head">
          <span class="settings-card-icon"><Server :size="16" /></span>
          <div>
            <strong>FastAPI 模拟启动后端</strong>
            <small>前端只负责交互，启动请求由后端打印日志并返回模拟状态</small>
          </div>
          <span class="settings-status" :class="store.backendOnline ? 'is-online' : 'is-offline'">
            <i></i>{{ store.backendOnline ? '在线' : '离线' }}
          </span>
        </div>
        <div class="settings-kv">
          <span>接口地址</span><code>POST /api/launch · GET /api/logs · GET /api/health</code>
        </div>
        <div class="settings-kv">
          <span>后端端口</span><code>http://127.0.0.1:8765（Vite 代理 /api）</code>
        </div>
        <div class="settings-card-actions">
          <NButton size="small" secondary @click="onCheck">重新检测连接</NButton>
          <NButton size="small" secondary @click="openLogs">
            <template #icon><SquareTerminal :size="14" /></template>
            查看运行日志
          </NButton>
        </div>
      </section>

      <section class="settings-card">
        <div class="settings-card-head">
          <span class="settings-card-icon"><Database :size="16" /></span>
          <div>
            <strong>本地数据</strong>
            <small>磁贴、分组与设置自动保存到浏览器 localStorage</small>
          </div>
        </div>
        <div class="settings-stat-grid">
          <div><b>{{ stats.clusters }}</b><span>分组容器</span></div>
          <div><b>{{ stats.tiles }}</b><span>磁贴</span></div>
        </div>
        <div class="settings-card-actions">
          <NButton size="small" type="error" secondary @click="onReset">
            <template #icon><RotateCcw :size="14" /></template>
            重置为演示数据
          </NButton>
        </div>
      </section>
    </div>

    <template #footer>
      <div class="settings-footer">
        <span>更改会立即保存并生效</span>
        <NButton type="primary" size="small" @click="show = false">完成</NButton>
      </div>
    </template>
  </NModal>
</template>
