<script setup lang="ts">
import { computed } from 'vue'
import { NButton, NEmpty, NModal, NSelect, useMessage } from 'naive-ui'
import { Info, Plus, Rocket } from 'lucide-vue-next'
import type { AppDefinition } from '@/types/launcher'
import { APP_CATALOG } from '@/data/apps'
import { useLauncherStore } from '@/stores/launcher'
import { backgroundStyle } from '@/utils/backgrounds'
import { resolveIcon } from '@/utils/icons'

const store = useLauncherStore()
const message = useMessage()

const selectedClusterId = computed(() => store.ui.addTileClusterId ?? store.clusters[0]?.id ?? '')
const targetCluster = computed(() => store.clusters.find((cluster) => cluster.id === selectedClusterId.value) ?? null)

const clusterOptions = computed(() => store.clusters.map((cluster) => ({
  label: `${cluster.title || '未命名分组'} · ${cluster.tiles.length} 个磁贴`,
  value: cluster.id,
})))

function onShowChange(value: boolean) {
  if (!value) store.closeAddTileModal()
}

function onClusterChange(value: string) {
  if (value) store.switchToAddTileCluster(value)
}

function addFromApp(app: AppDefinition) {
  const clusterId = selectedClusterId.value
  if (!clusterId) return
  const result = store.addTile(clusterId, { appId: app.id })
  if (result.ok) {
    message.success(`已将「${app.name}」添加为磁贴，可在右侧编辑属性`, { duration: 2800 })
    store.closeAddTileModal()
  } else if (result.message) {
    message.warning(result.message, { duration: 3600 })
  }
}

function addBlank() {
  const clusterId = selectedClusterId.value
  if (!clusterId) return
  const result = store.addTile(clusterId, { blank: true })
  if (result.ok) {
    message.success('已添加自定义磁贴，请在右侧编辑动作与背景', { duration: 2800 })
    store.closeAddTileModal()
  } else if (result.message) {
    message.warning(result.message, { duration: 3600 })
  }
}
</script>

<template>
  <NModal
    :show="store.ui.addTileOpen"
    preset="card"
    class="add-tile-modal"
    :bordered="false"
    :mask-closable="true"
    :style="{ width: 'min(820px, calc(100vw - 36px))' }"
    @update:show="onShowChange"
  >
    <template #header>
      <div class="modal-title-row">
        <span class="modal-title-icon"><Plus :size="17" /></span>
        <div>
          <h2>添加磁贴到分组容器</h2>
          <p>选择应用目录条目，或添加一个可自由编辑的自定义磁贴</p>
        </div>
      </div>
    </template>

    <div class="add-tile-top">
      <div class="add-tile-target">
        <span class="field-label">目标分组</span>
        <NSelect
          :value="selectedClusterId"
          :options="clusterOptions"
          size="small"
          placeholder="选择分组"
          @update:value="onClusterChange"
        />
      </div>
      <div class="add-tile-note">
        <Info :size="13" />
        <span>磁贴只在所属容器内部参与布局；按 2×2 创建，可在右侧调整到 1×1–{{ store.maxTileSize.w }}×{{ store.maxTileSize.h }}。</span>
      </div>
    </div>

    <div v-if="targetCluster" class="add-tile-scroll">
      <div class="add-tile-grid">
        <button type="button" class="add-catalog-card is-custom" @click="addBlank">
          <span class="add-card-icon is-custom"><Rocket :size="21" :stroke-width="1.7" /></span>
          <span class="add-card-copy">
            <strong>自定义磁贴</strong>
            <small>空白模板 · 自由配置动作与背景</small>
          </span>
          <Plus :size="15" class="add-card-plus" />
        </button>

        <button
          v-for="app in APP_CATALOG"
          :key="app.id"
          type="button"
          class="add-catalog-card"
          :data-app-id="app.id"
          @click="addFromApp(app)"
        >
          <span class="add-card-icon" :style="backgroundStyle(app.bg)">
            <component :is="resolveIcon(app.icon)" :size="20" :stroke-width="1.75" />
          </span>
          <span class="add-card-copy">
            <strong>{{ app.name }}</strong>
            <small>{{ app.subtitle }}</small>
          </span>
          <Plus :size="15" class="add-card-plus" />
        </button>
      </div>
    </div>

    <NEmpty v-else description="没有可用分组" />

    <template #footer>
      <div class="add-tile-footer">
        <span v-if="targetCluster">将添加到「{{ targetCluster.title || '未命名分组' }}」，放置到首个可用空位</span>
        <span v-if="!store.settings.autoLayout" class="is-warn">静态视图空间不足时，请先在分组底部添加空{{ store.expansionUnitWord }}</span>
        <NButton size="small" @click="store.closeAddTileModal()">取消</NButton>
      </div>
    </template>
  </NModal>
</template>
