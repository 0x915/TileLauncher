<script setup lang="ts">
import { ref } from 'vue'
import { NTooltip, NPopover, useDialog, useMessage } from 'naive-ui'
import {
  ChevronDown,
  ChevronUp,
  Folder,
  Image,
  Menu,
  Moon,
  Power,
  RotateCw,
  Settings,
  User,
} from 'lucide-vue-next'
import { useLauncherStore } from '@/stores/launcher'

const store = useLauncherStore()
const dialog = useDialog()
const message = useMessage()
const powerOpen = ref(false)

function toggleAppList() {
  // 编辑模式下左侧栏被属性面板占用，不改动应用列表开关，退出编辑后恢复原布局
  if (store.editMode) return
  store.ui.appListOpen = !store.ui.appListOpen
}

function openRailPanel(panel: 'docs' | 'pictures' | 'user') {
  store.ui.railPanel = store.ui.railPanel === panel ? null : panel
}

function openSettings() {
  store.ui.settingsOpen = true
}

type PowerAction = 'sleep' | 'shutdown' | 'restart'

function onPower(action: PowerAction) {
  powerOpen.value = false
  const labels: Record<PowerAction, string> = { sleep: '睡眠', shutdown: '关机', restart: '重启' }
  const label = labels[action]
  dialog.warning({
    title: `模拟${label}`,
    content: `这是启动器演示环境，不会真正执行${label}操作，仅返回模拟提示。`,
    positiveText: `模拟${label}`,
    negativeText: '取消',
    onPositiveClick: () => {
      message.success(`已模拟${label}（演示环境不会真正${label}）`)
    },
  })
}
</script>

<template>
  <footer class="launcher-bottom-bar" aria-label="启动器快捷栏">
    <div class="bottom-bar-left">
      <NTooltip placement="top" :delay="350">
        <template #trigger>
          <button
            type="button"
            class="bottom-apps-btn"
            :class="{ 'is-active': store.ui.appListOpen }"
            :disabled="store.editMode"
            :aria-label="store.editMode ? '编辑模式下属性面板占用左侧栏' : '展开或收起所有应用'"
            data-rail="menu"
            @click="toggleAppList"
          >
            <Menu :size="18" />
            <span>所有应用</span>
            <component :is="store.ui.appListOpen ? ChevronUp : ChevronDown" :size="14" />
          </button>
        </template>
        {{ store.editMode ? '编辑模式下属性面板占用左侧栏' : (store.ui.appListOpen ? '收起应用列表' : '展开应用列表') }}
      </NTooltip>

      <span class="bottom-bar-divider" aria-hidden="true"></span>

      <NTooltip placement="top" :delay="350">
        <template #trigger>
          <button
            type="button"
            class="bottom-quick-btn"
            :class="{ 'is-active': store.ui.railPanel === 'docs' }"
            aria-label="文档"
            data-rail="docs"
            @click="openRailPanel('docs')"
          >
            <Folder :size="17" /><span>文档</span>
          </button>
        </template>
        文档
      </NTooltip>

      <NTooltip placement="top" :delay="350">
        <template #trigger>
          <button
            type="button"
            class="bottom-quick-btn"
            :class="{ 'is-active': store.ui.railPanel === 'pictures' }"
            aria-label="图片"
            data-rail="pictures"
            @click="openRailPanel('pictures')"
          >
            <Image :size="17" /><span>图片</span>
          </button>
        </template>
        图片
      </NTooltip>

      <NTooltip placement="top" :delay="350">
        <template #trigger>
          <button
            type="button"
            class="bottom-quick-btn"
            :class="{ 'is-active': store.ui.railPanel === 'user' }"
            aria-label="用户账户"
            data-rail="user"
            @click="openRailPanel('user')"
          >
            <User :size="17" /><span>账户</span>
          </button>
        </template>
        用户账户
      </NTooltip>
    </div>

    <div class="bottom-bar-right">
      <span class="bottom-key-hint">WASD / 方向键 · Tab 切换簇 · Enter 启动</span>

      <NTooltip placement="top" :delay="350">
        <template #trigger>
          <button type="button" class="bottom-icon-btn" aria-label="设置" data-rail="settings" @click="openSettings">
            <Settings :size="17" />
          </button>
        </template>
        启动器设置
      </NTooltip>

      <NPopover v-model:show="powerOpen" trigger="click" placement="top-end" :show-arrow="false" raw>
        <template #trigger>
          <button type="button" class="bottom-icon-btn" aria-label="电源" data-rail="power">
            <Power :size="17" />
          </button>
        </template>
        <div class="power-menu">
          <div class="power-menu-head">电源（模拟）</div>
          <button type="button" class="power-item" @click="onPower('sleep')">
            <Moon :size="16" /><span>睡眠</span><small>Sleep</small>
          </button>
          <button type="button" class="power-item" @click="onPower('shutdown')">
            <Power :size="16" /><span>关机</span><small>Shut down</small>
          </button>
          <button type="button" class="power-item" @click="onPower('restart')">
            <RotateCw :size="16" /><span>重启</span><small>Restart</small>
          </button>
          <div class="power-menu-foot">演示环境不会执行真实系统操作</div>
        </div>
      </NPopover>
    </div>
  </footer>
</template>
