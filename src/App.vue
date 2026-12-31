<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import {
  NConfigProvider,
  NDialogProvider,
  NMessageProvider,
  darkTheme,
  dateZhCN,
  zhCN,
  type GlobalThemeOverrides,
} from 'naive-ui'
import { useLauncherStore } from '@/stores/launcher'
import { installPointerLight } from '@/composables/usePointerLight'
import DesktopTestShell from '@/components/DesktopTestShell.vue'
import DragGhost from '@/components/DragGhost.vue'
import ContextMenu from '@/components/ContextMenu.vue'
import SettingsModal from '@/components/SettingsModal.vue'
import ActivityDrawer from '@/components/ActivityDrawer.vue'
import RailDrawer from '@/components/RailDrawer.vue'
import AddTileModal from '@/components/AddTileModal.vue'

const store = useLauncherStore()

const themeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: '#4cc2ff',
    primaryColorHover: '#72d3ff',
    primaryColorPressed: '#1aa7e4',
    primaryColorSuppl: '#4cc2ff',
    infoColor: '#4cc2ff',
    successColor: '#4ade80',
    warningColor: '#fbbf24',
    errorColor: '#ff6b6b',
    bodyColor: '#0b1220',
    cardColor: 'rgba(15, 23, 40, 0.96)',
    modalColor: 'rgba(14, 21, 37, 0.97)',
    popoverColor: 'rgba(15, 24, 42, 0.98)',
    tableColor: 'rgba(15, 23, 40, 0.9)',
    inputColor: 'rgba(255, 255, 255, 0.055)',
    inputColorDisabled: 'rgba(255, 255, 255, 0.03)',
    borderColor: 'rgba(255, 255, 255, 0.1)',
    dividerColor: 'rgba(255, 255, 255, 0.08)',
    textColorBase: '#f3f7ff',
    textColor1: '#f3f7ff',
    textColor2: 'rgba(226, 235, 250, 0.82)',
    textColor3: 'rgba(197, 211, 235, 0.56)',
    borderRadius: '4px',
    borderRadiusSmall: '3px',
    fontFamily: "'Segoe UI Variable', 'Segoe UI', 'Microsoft YaHei UI', 'PingFang SC', system-ui, sans-serif",
    fontSize: '13px',
    fontSizeSmall: '12px',
    heightSmall: '30px',
    heightMedium: '34px',
    boxShadow2: '0 14px 40px rgba(0, 0, 0, 0.5)',
  },
  Tabs: {
    tabTextColor: 'rgba(226, 235, 250, 0.64)',
    tabTextColorActive: '#f5f9ff',
    tabTextColorHover: '#ffffff',
    barColor: '#4cc2ff',
    tabBorderRadius: '6px',
  },
  Input: {
    color: 'rgba(255, 255, 255, 0.055)',
    colorFocus: 'rgba(255, 255, 255, 0.085)',
    border: '1px solid rgba(255, 255, 255, 0.1)',
    borderHover: '1px solid rgba(76, 194, 255, 0.45)',
    borderFocus: '1px solid #4cc2ff',
    boxShadowFocus: '0 0 0 2px rgba(76, 194, 255, 0.18)',
    textColor: '#f3f7ff',
    placeholderColor: 'rgba(203, 216, 238, 0.42)',
    caretColor: '#4cc2ff',
  },
  Slider: {
    fillColor: '#4cc2ff',
    fillColorHover: '#72d3ff',
    railColor: 'rgba(255, 255, 255, 0.14)',
    railColorHover: 'rgba(255, 255, 255, 0.22)',
    indicatorColor: '#10203a',
  },
  Switch: {
    railColorActive: '#2aa8e0',
  },
}

let disposePointerLight: (() => void) | null = null

onMounted(() => {
  disposePointerLight = installPointerLight()
  void store.init()
})

onBeforeUnmount(() => {
  disposePointerLight?.()
  disposePointerLight = null
})
</script>

<template>
  <NConfigProvider :theme="darkTheme" :theme-overrides="themeOverrides" :locale="zhCN" :date-locale="dateZhCN">
    <NMessageProvider placement="bottom-right" :max="4">
      <NDialogProvider>
        <!-- 虚拟桌面测试画布：启动器运行在可拖动、可缩放的仿真窗口内 -->
        <DesktopTestShell />

        <DragGhost />
        <ContextMenu />
        <SettingsModal />
        <ActivityDrawer />
        <RailDrawer />
        <AddTileModal />
      </NDialogProvider>
    </NMessageProvider>
  </NConfigProvider>
</template>
