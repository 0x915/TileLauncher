<script setup lang="ts">
import { computed } from 'vue'
import { useMessage, NSwitch } from 'naive-ui'
import { Columns3, Info, Rows3, Sparkles } from 'lucide-vue-next'
import type { AppListMode, LayoutMode } from '@/types/launcher'
import { useLauncherStore } from '@/stores/launcher'

const store = useLauncherStore()
const message = useMessage()

const settings = computed(() => store.settings)
const fixedWord = computed(() => store.fixedUnitWord)
const expansionWord = computed(() => store.expansionUnitWord)
const maxSize = computed(() => store.maxTileSize)
const verticalMaxLabel = computed(() => `${settings.value.maxShort}×${settings.value.maxLong}`)
const horizontalMaxLabel = computed(() => `${settings.value.maxLong}×${settings.value.maxShort}`)

const countOptions = [2, 3, 4, 5, 6, 7, 8]
const shortOptions = [1, 2]
const longOptions = [1, 2, 3, 4]

function notify(result: { ok: boolean; message?: string }) {
  if (result.ok && result.message) message.success(result.message, { duration: 2800 })
  else if (!result.ok && result.message) message.warning(result.message)
}

function setMode(mode: LayoutMode) {
  if (settings.value.layoutMode === mode) return
  notify(store.applySettings({ layoutMode: mode }))
}

function setFixedCount(value: number) {
  if (settings.value.fixedCount === value) return
  notify(store.applySettings({ fixedCount: value }))
}

function setMaxShort(value: number) {
  if (settings.value.maxShort === value) return
  notify(store.applySettings({ maxShort: value }))
}

function setMaxLong(value: number) {
  if (settings.value.maxLong === value) return
  notify(store.applySettings({ maxLong: value }))
}

function setAutoLayout(value: boolean) {
  notify(store.applySettings({ autoLayout: value }))
}

function setAppListMode(mode: AppListMode) {
  if (settings.value.appListMode === mode) return
  notify(store.applySettings({ appListMode: mode }))
}
</script>

<template>
  <div class="layout-form">
    <div class="layout-summary">
      <Sparkles :size="14" />
      <span>固定 {{ settings.fixedCount }} {{ fixedWord }} · {{ store.expansionDirectionLabel }} · 最大 {{ maxSize.w }}×{{ maxSize.h }} · {{ settings.autoLayout ? '自动整理' : '静态视图' }}</span>
    </div>

    <section class="layout-section">
      <div class="layout-section-head">
        <span class="layout-section-title">扩展方向</span>
        <span class="layout-section-desc">固定列数时向下扩展，固定行数时向右扩展</span>
      </div>
      <div class="option-grid two">
        <button
          type="button"
          class="option-card"
          :class="{ 'is-active': settings.layoutMode === 'fixed-columns' }"
          :aria-pressed="settings.layoutMode === 'fixed-columns'"
          @click="setMode('fixed-columns')"
        >
          <span class="option-icon"><Rows3 :size="19" /></span>
          <span class="option-copy">
            <strong>固定列数</strong>
            <small>纵向排布 · 向下扩展 · 最大 {{ verticalMaxLabel }}</small>
          </span>
        </button>
        <button
          type="button"
          class="option-card"
          :class="{ 'is-active': settings.layoutMode === 'fixed-rows' }"
          :aria-pressed="settings.layoutMode === 'fixed-rows'"
          @click="setMode('fixed-rows')"
        >
          <span class="option-icon"><Columns3 :size="19" /></span>
          <span class="option-copy">
            <strong>固定行数</strong>
            <small>横向排布 · 向右扩展 · 最大 {{ horizontalMaxLabel }}</small>
          </span>
        </button>
      </div>
    </section>

    <section class="layout-section">
      <div class="layout-section-head">
        <span class="layout-section-title">固定{{ fixedWord }}数</span>
        <span class="layout-section-desc">决定磁贴视图的固定轴宽度（2–8）</span>
      </div>
      <div class="chip-row" role="group" :aria-label="`固定${fixedWord}数`">
        <button
          v-for="value in countOptions"
          :key="value"
          type="button"
          class="chip"
          :class="{ 'is-active': settings.fixedCount === value }"
          :aria-pressed="settings.fixedCount === value"
          @click="setFixedCount(value)"
        >
          {{ value }} {{ fixedWord }}
        </button>
      </div>
      <p class="layout-tip">
        <Info :size="12" />
        <span>修改方向或固定数量会按原有顺序重新排布磁贴，合并背景组在新固定轴放不下时会自动解散。</span>
      </p>
    </section>

    <section class="layout-section">
      <div class="layout-section-head">
        <span class="layout-section-title">自动布局</span>
        <span class="layout-section-desc">消除或保留{{ expansionWord === '行' ? '空行' : '空列' }}</span>
      </div>
      <div class="switch-row">
        <div class="switch-copy">
          <strong>自动整理空{{ expansionWord }}</strong>
          <small v-if="settings.autoLayout">拖拽 / 缩放 / 删除后自动压缩{{ expansionWord }}方向上的空{{ expansionWord }}，拉伸或移动时自动扩展。</small>
          <small v-else>静态视图：拖拽时仍会临时推挤，停留在运行方向边缘会按计时器追加临时空{{ expansionWord }}，松手后才应用；取消或打断恢复原布局，磁贴之间的空{{ expansionWord }}保留，尾部空{{ expansionWord }}应用后裁掉。</small>
        </div>
        <NSwitch :value="settings.autoLayout" @update:value="setAutoLayout">
          <template #checked>自动</template>
          <template #unchecked>静态</template>
        </NSwitch>
      </div>
    </section>

    <section class="layout-section">
      <div class="layout-section-head">
        <span class="layout-section-title">应用列表展开方式</span>
        <span class="layout-section-desc">底部左侧「所有应用」面板展开时的布局行为</span>
      </div>
      <div class="option-grid two">
        <button
          type="button"
          class="option-card"
          :class="{ 'is-active': settings.appListMode === 'push' }"
          :aria-pressed="settings.appListMode === 'push'"
          @click="setAppListMode('push')"
        >
          <span class="option-icon"><Rows3 :size="19" /></span>
          <span class="option-copy">
            <strong>平铺（默认）</strong>
            <small>展开 / 收起时改变窗口宽度，磁贴区宽度保持不变</small>
          </span>
        </button>
        <button
          type="button"
          class="option-card"
          :class="{ 'is-active': settings.appListMode === 'overlay' }"
          :aria-pressed="settings.appListMode === 'overlay'"
          @click="setAppListMode('overlay')"
        >
          <span class="option-icon"><Sparkles :size="19" /></span>
          <span class="option-copy">
            <strong>悬浮</strong>
            <small>展开时浮在磁贴区上方覆盖内容</small>
          </span>
        </button>
      </div>
    </section>

    <section class="layout-section">
      <div class="layout-section-head">
        <span class="layout-section-title">磁贴尺寸上限</span>
        <span class="layout-section-desc">最小 1×1，默认最大 2×4（随扩展方向旋转）</span>
      </div>
      <div class="span-row">
        <span class="span-label">短边 ≤</span>
        <div class="chip-row compact">
          <button
            v-for="value in shortOptions"
            :key="value"
            type="button"
            class="chip"
            :class="{ 'is-active': settings.maxShort === value }"
            @click="setMaxShort(value)"
          >
            {{ value }}
          </button>
        </div>
        <span class="span-label">长边 ≤</span>
        <div class="chip-row compact">
          <button
            v-for="value in longOptions"
            :key="value"
            type="button"
            class="chip"
            :class="{ 'is-active': settings.maxLong === value }"
            :disabled="value < settings.maxShort"
            @click="setMaxLong(value)"
          >
            {{ value }}
          </button>
        </div>
      </div>
      <p class="layout-tip">
        <Info :size="12" />
        <span>当前最大磁贴：{{ maxSize.w }} × {{ maxSize.h }}（{{ settings.layoutMode === 'fixed-columns' ? '宽 × 高' : '宽 × 高' }}）。固定{{ fixedWord }}模式下，扩展方向上最多占 {{ expansionWord === '行' ? maxSize.h : maxSize.w }} 格。</span>
      </p>
    </section>
  </div>
</template>
