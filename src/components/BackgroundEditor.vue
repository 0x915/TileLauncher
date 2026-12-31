<script setup lang="ts">
import { computed } from 'vue'
import {
  NColorPicker,
  NInput,
  NRadioButton,
  NRadioGroup,
  NSlider,
} from 'naive-ui'
import { RefreshCw } from 'lucide-vue-next'
import type { TileBackground } from '@/types/launcher'
import { TILE_PRESETS, type BackgroundPreset } from '@/utils/backgrounds'

const props = defineProps<{
  modelValue: TileBackground
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: TileBackground): void
}>()

const bg = computed(() => props.modelValue)

function patch(partial: Partial<TileBackground>): void {
  emit('update:modelValue', {
    ...bg.value,
    colors: [...bg.value.colors] as [string, string],
    pattern: 'none',
    ...partial,
  })
}

function setType(value: string | number): void {
  const type = value as TileBackground['type']
  patch({ type })
}

function setColor(index: 0 | 1, value: string): void {
  const colors = [...bg.value.colors] as [string, string]
  colors[index] = value || (index === 0 ? '#1f6feb' : '#2f81f7')
  patch({ colors })
}

function applyPreset(preset: BackgroundPreset): void {
  emit('update:modelValue', {
    ...bg.value,
    type: 'gradient',
    colors: [...preset.colors] as [string, string],
    angle: preset.angle,
    pattern: 'none',
  })
}

function setAngle(value: number): void {
  patch({ angle: value })
}

function setOverlay(value: number): void {
  patch({ overlay: Math.min(1, Math.max(0, value / 100)) })
}

function isPresetActive(preset: BackgroundPreset): boolean {
  return bg.value.type === 'gradient' &&
    bg.value.colors[0].toLowerCase() === preset.colors[0].toLowerCase() &&
    bg.value.colors[1].toLowerCase() === preset.colors[1].toLowerCase()
}

function reset(): void {
  applyPreset(TILE_PRESETS[0])
}
</script>

<template>
  <div class="bg-editor">
    <div class="bg-editor-row">
      <span class="bg-editor-label">类型</span>
      <NRadioGroup :value="bg.type" size="small" name="bg-type" @update:value="setType">
        <NRadioButton value="gradient">渐变</NRadioButton>
        <NRadioButton value="solid">纯色</NRadioButton>
        <NRadioButton value="image">图片</NRadioButton>
      </NRadioGroup>
    </div>

    <div class="bg-preset-grid" role="group" aria-label="背景预设">
      <button
        v-for="preset in TILE_PRESETS"
        :key="preset.id"
        type="button"
        class="bg-preset-swatch"
        :class="{ 'is-active': isPresetActive(preset) }"
        :title="preset.name"
        :aria-label="preset.name"
        :style="{ backgroundImage: `linear-gradient(${preset.angle}deg, ${preset.colors[0]}, ${preset.colors[1]})` }"
        @click="applyPreset(preset)"
      ></button>
    </div>

    <div v-if="bg.type === 'solid'" class="bg-editor-row">
      <span class="bg-editor-label">颜色</span>
      <NColorPicker
        class="bg-color-picker"
        :value="bg.colors[0]"
        :show-alpha="false"
        :modes="['hex']"
        size="small"
        @update:value="(value: string) => setColor(0, value)"
      />
    </div>

    <template v-else>
      <div class="bg-editor-row">
        <span class="bg-editor-label">{{ bg.type === 'image' ? '遮罩色' : '渐变色' }}</span>
        <div class="bg-color-pair">
          <NColorPicker
            class="bg-color-picker"
            :value="bg.colors[0]"
            :show-alpha="false"
            :modes="['hex']"
            size="small"
            @update:value="(value: string) => setColor(0, value)"
          />
          <span class="bg-color-arrow">→</span>
          <NColorPicker
            class="bg-color-picker"
            :value="bg.colors[1]"
            :show-alpha="false"
            :modes="['hex']"
            size="small"
            @update:value="(value: string) => setColor(1, value)"
          />
        </div>
      </div>
      <div v-if="bg.type === 'gradient'" class="bg-editor-row">
        <span class="bg-editor-label">角度</span>
        <div class="bg-slider-wrap">
          <NSlider :value="bg.angle" :min="0" :max="360" :step="1" :tooltip="true" @update:value="setAngle" />
          <span class="bg-slider-value">{{ bg.angle }}°</span>
        </div>
      </div>
    </template>

    <template v-if="bg.type === 'image'">
      <div class="bg-editor-row is-stack">
        <span class="bg-editor-label">图片地址</span>
        <NInput
          :value="bg.image ?? ''"
          size="small"
          placeholder="https://… 或 assets/xxx.png"
          clearable
          @update:value="(value: string) => patch({ image: value })"
        />
      </div>
      <div class="bg-editor-row">
        <span class="bg-editor-label">遮罩强度</span>
        <div class="bg-slider-wrap">
          <NSlider :value="Math.round((bg.overlay ?? 0.4) * 100)" :min="0" :max="95" :step="1" @update:value="setOverlay" />
          <span class="bg-slider-value">{{ Math.round((bg.overlay ?? 0.4) * 100) }}%</span>
        </div>
      </div>
    </template>

    <div class="bg-editor-footer">
      <span class="bg-editor-tip">背景实时生效并自动保存</span>
      <button type="button" class="bg-editor-reset" @click="reset">
        <RefreshCw :size="12" />
        <span>恢复默认</span>
      </button>
    </div>
  </div>
</template>
