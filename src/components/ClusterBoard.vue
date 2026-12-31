<script setup lang="ts">
import { useMessage } from 'naive-ui'
import { LayoutGrid, Plus } from 'lucide-vue-next'
import { useLauncherStore } from '@/stores/launcher'
import TileCluster from './TileCluster.vue'

const store = useLauncherStore()
const message = useMessage()

function onAddCluster() {
  const result = store.addCluster()
  if (result.message) message.success(result.message)
}
</script>

<template>
  <div class="cluster-board">
    <TileCluster
      v-for="(cluster, index) in store.clusters"
      :key="cluster.id"
      :cluster="cluster"
      :index="index"
      :total="store.clusters.length"
    />

    <button
      v-if="store.editMode"
      type="button"
      class="add-cluster-card"
      @click="onAddCluster"
    >
      <span class="add-cluster-icon"><Plus :size="24" /></span>
      <strong>新建分组</strong>
      <span class="add-cluster-sub">容器参与启动器布局</span>
      <LayoutGrid :size="62" class="add-cluster-watermark" />
    </button>
  </div>
</template>
