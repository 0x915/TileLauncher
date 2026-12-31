<script setup lang="ts">
import { computed } from 'vue'
import { NButton, NDrawer, useMessage } from 'naive-ui'
import {
  CircleCheck,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image,
  Lock,
  PenTool,
  Presentation,
  Settings,
  User,
  X,
} from 'lucide-vue-next'
import { useLauncherStore } from '@/stores/launcher'
import { useLaunch } from '@/composables/useLaunch'

const store = useLauncherStore()
const message = useMessage()
const { launch } = useLaunch()

const panel = computed(() => store.ui.railPanel)
const show = computed({
  get: () => store.ui.railPanel !== null,
  set: (value: boolean) => {
    if (!value) store.ui.railPanel = null
  },
})

const titles: Record<string, string> = {
  docs: '文档',
  pictures: '图片',
  user: '账户',
}

interface DocItem {
  id: string
  name: string
  icon: typeof FileText
  color: string
  meta: string
}

const docs: DocItem[] = [
  { id: 'plan', name: '季度产品规划.pptx', icon: Presentation, color: '#f97316', meta: '修改于 今天 09:42' },
  { id: 'spec', name: '启动器交互规范.md', icon: FileText, color: '#38bdf8', meta: '修改于 昨天 18:20' },
  { id: 'budget', name: '磁贴布局预算.xlsx', icon: FileSpreadsheet, color: '#34d399', meta: '修改于 12月28日' },
  { id: 'checklist', name: '发布检查清单.docx', icon: FileText, color: '#60a5fa', meta: '修改于 12月26日' },
  { id: 'assets', name: '图标资源索引.fig', icon: PenTool, color: '#c084fc', meta: '修改于 12月24日' },
]

const pictures = [
  { id: 'aurora', name: '极光', gradient: 'linear-gradient(135deg, #0ea5e9, #7c3aed 55%, #34d399)', meta: '3840 × 2160' },
  { id: 'coast', name: '海岸', gradient: 'linear-gradient(135deg, #0369a1, #38bdf8 50%, #fde68a)', meta: '2560 × 1440' },
  { id: 'dusk', name: '暮色', gradient: 'linear-gradient(135deg, #7f1d1d, #f97316 55%, #7c2d12)', meta: '2560 × 1440' },
  { id: 'forest', name: '森林', gradient: 'linear-gradient(135deg, #064e3b, #10b981 55%, #a3e635)', meta: '1920 × 1080' },
  { id: 'neon', name: '霓虹', gradient: 'linear-gradient(135deg, #4c1d95, #ec4899 55%, #f59e0b)', meta: '3840 × 2160' },
  { id: 'snow', name: '雪原', gradient: 'linear-gradient(135deg, #334155, #93c5fd 55%, #f8fafc)', meta: '1920 × 1080' },
]

function openDoc(doc: DocItem) {
  void launch({
    key: `rail:doc:${doc.id}`,
    title: doc.name,
    icon: 'FileText',
    action: { type: 'folder', target: `C:\\Users\\Lin\\Documents\\${doc.name}` },
    source: 'rail',
  })
}

function openPicture(pic: { id: string; name: string }) {
  void launch({
    key: `rail:pic:${pic.id}`,
    title: `图片 · ${pic.name}`,
    icon: 'Image',
    action: { type: 'folder', target: `C:\\Users\\Lin\\Pictures\\${pic.id}.png` },
    source: 'rail',
  })
}

function openAccountSettings() {
  void launch({
    key: 'rail:account-settings',
    title: '账户设置',
    icon: 'Settings',
    action: { type: 'app', target: 'ms-settings:accounts' },
    source: 'rail',
  })
}

function lockDevice() {
  store.ui.railPanel = null
  message.info('已模拟锁定设备（演示环境，仅返回提示）')
}

function switchAccount() {
  message.info('演示账户仅有一个本地配置：林晓（lin.xiao@tileflow.demo）')
}
</script>

<template>
  <NDrawer v-model:show="show" :width="390" placement="left">
    <div class="rail-drawer">
      <header class="rail-drawer-head">
        <div class="rail-drawer-title">
          <span class="rail-drawer-icon">
            <component :is="panel === 'user' ? User : panel === 'pictures' ? Image : FolderOpen" :size="18" />
          </span>
          <div>
            <span class="activity-eyebrow">WINDOWS 10 QUICK PANEL</span>
            <h2>{{ titles[panel ?? 'docs'] }}</h2>
          </div>
        </div>
        <button type="button" class="activity-icon-btn" aria-label="关闭面板" @click="show = false">
          <X :size="17" />
        </button>
      </header>

      <div v-if="panel === 'docs'" class="rail-drawer-body">
        <p class="rail-drawer-desc">最近使用的文档（演示数据）。点击条目会向后端发送模拟打开请求并打印日志。</p>
        <div class="doc-list">
          <button v-for="doc in docs" :key="doc.id" type="button" class="doc-row" @click="openDoc(doc)">
            <span class="doc-icon" :style="{ color: doc.color, backgroundColor: doc.color + '1f' }">
              <component :is="doc.icon" :size="19" :stroke-width="1.7" />
            </span>
            <span class="doc-copy">
              <strong>{{ doc.name }}</strong>
              <small>{{ doc.meta }}</small>
            </span>
            <span class="doc-action">模拟打开</span>
          </button>
        </div>
        <div class="rail-drawer-foot">
          <CircleCheck :size="13" />
          <span>路径：C:\Users\Lin\Documents\</span>
        </div>
      </div>

      <div v-else-if="panel === 'pictures'" class="rail-drawer-body">
        <p class="rail-drawer-desc">图片库（演示渐变缩略图）。点击任意图片会向后端发送模拟打开请求并打印日志。</p>
        <div class="picture-grid">
          <button v-for="pic in pictures" :key="pic.id" type="button" class="picture-card" @click="openPicture(pic)">
            <span class="picture-thumb" :style="{ backgroundImage: pic.gradient }">
              <Image :size="20" :stroke-width="1.6" />
            </span>
            <span class="picture-copy">
              <strong>{{ pic.name }}</strong>
              <small>{{ pic.meta }}</small>
            </span>
          </button>
        </div>
        <div class="rail-drawer-foot">
          <CircleCheck :size="13" />
          <span>路径：C:\Users\Lin\Pictures\</span>
        </div>
      </div>

      <div v-else-if="panel === 'user'" class="rail-drawer-body">
        <div class="user-card">
          <span class="user-avatar">林</span>
          <div class="user-copy">
            <strong>林晓</strong>
            <small>lin.xiao@tileflow.demo</small>
            <span class="user-badge">本地演示账户</span>
          </div>
        </div>
        <div class="user-actions">
          <NButton block size="small" secondary @click="openAccountSettings">
            <template #icon><Settings :size="14" /></template>
            账户设置（模拟启动）
          </NButton>
          <NButton block size="small" secondary @click="switchAccount">
            <template #icon><User :size="14" /></template>
            切换账户
          </NButton>
          <NButton block size="small" secondary @click="lockDevice">
            <template #icon><Lock :size="14" /></template>
            锁定设备（模拟）
          </NButton>
        </div>
        <div class="user-plan-card">
          <span class="user-plan-icon"><Settings :size="16" /></span>
          <div>
            <strong>演示工作区 · TileFlow</strong>
            <small>磁贴、分组、多层背景与合并逻辑全部保存在浏览器本地；启动状态由 FastAPI 模拟后端返回。</small>
          </div>
        </div>
      </div>
    </div>
  </NDrawer>
</template>
