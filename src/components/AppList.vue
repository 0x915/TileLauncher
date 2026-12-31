<script setup lang="ts">
import { computed, ref } from 'vue'
import { NEmpty, NInput } from 'naive-ui'
import { ChevronRight, CircleCheck, CircleX, LoaderCircle, Search } from 'lucide-vue-next'
import type { AppDefinition } from '@/types/launcher'
import { APP_CATALOG } from '@/data/apps'
import { useLauncherStore } from '@/stores/launcher'
import { useLaunch } from '@/composables/useLaunch'
import { backgroundStyle } from '@/utils/backgrounds'
import { resolveIcon } from '@/utils/icons'

const store = useLauncherStore()
const { launchApp } = useLaunch()
const query = ref('')

const sortedApps = computed(() => {
  const keyword = query.value.trim().toLowerCase()
  return [...APP_CATALOG]
    .filter((app) => !keyword || app.name.toLowerCase().includes(keyword) || app.subtitle.toLowerCase().includes(keyword) || app.id.includes(keyword))
    .sort((a, b) => a.sortKey.localeCompare(b.sortKey) || a.name.localeCompare(b.name, 'zh-CN'))
})

const groupedApps = computed(() => {
  const groups: Array<{ letter: string; apps: AppDefinition[] }> = []
  for (const app of sortedApps.value) {
    const letter = app.sortKey.toUpperCase()
    let group = groups[groups.length - 1]
    if (!group || group.letter !== letter) {
      group = { letter, apps: [] }
      groups.push(group)
    }
    group.apps.push(app)
  }
  return groups
})

function onLaunch(app: AppDefinition) {
  if (store.launching[`app:${app.id}`]) return
  void launchApp(app)
}

function resultOf(app: AppDefinition) {
  return store.launchResults[`app:${app.id}`]
}
</script>

<template>
  <aside class="app-list" aria-label="所有应用">
    <div class="app-list-head">
      <div class="app-list-title-row">
        <h2>所有应用</h2>
        <span class="app-list-count">{{ APP_CATALOG.length }}</span>
      </div>
      <NInput
        v-model:value="query"
        size="small"
        clearable
        placeholder="搜索应用"
        aria-label="搜索应用"
      >
        <template #prefix><Search :size="14" /></template>
      </NInput>
    </div>

    <div class="app-list-scroll">
      <template v-if="groupedApps.length">
        <section v-for="group in groupedApps" :key="group.letter" class="app-group">
          <h3 class="app-group-letter">{{ group.letter }}</h3>
          <button
            v-for="app in group.apps"
            :key="app.id"
            type="button"
            class="app-row"
            :data-app-id="app.id"
            @click="onLaunch(app)"
          >
            <span class="app-row-icon" :style="backgroundStyle(app.bg)">
              <component :is="resolveIcon(app.icon)" :size="17" :stroke-width="1.7" />
            </span>
            <span class="app-row-copy">
              <strong>{{ app.name }}</strong>
              <small>{{ app.subtitle }}</small>
            </span>
            <span class="app-row-tail">
              <LoaderCircle v-if="store.launching[`app:${app.id}`]" :size="15" class="spin" />
              <CircleCheck v-else-if="resultOf(app)?.status === 'running'" :size="15" class="status-ok" />
              <CircleX v-else-if="resultOf(app)?.status === 'failed'" :size="15" class="status-fail" />
              <ChevronRight v-else :size="15" class="app-row-arrow" />
            </span>
          </button>
        </section>
      </template>
      <NEmpty v-else size="small" description="没有匹配的应用" class="app-list-empty">
        <template #icon><Search :size="24" /></template>
      </NEmpty>
    </div>

    <div class="app-list-foot">
      <span>点击应用 → 发送到模拟后端</span>
    </div>
  </aside>
</template>
