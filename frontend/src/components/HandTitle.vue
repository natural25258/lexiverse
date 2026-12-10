<template>
  <component :is="tag" class="bc-display bc-jitter" :style="style">
    <span v-for="(ch, i) in chars" :key="i" :class="{ flat: isFlat(ch) }">{{ ch === ' ' ? '\u00a0' : ch }}</span>
  </component>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  text: string
  tag?: string
  size?: string | number
}>(), {
  tag: 'h1',
  size: '',
})

const chars = computed(() => Array.from(props.text || ''))
const style = computed(() => (props.size
  ? { fontSize: typeof props.size === 'number' ? `${props.size}px` : props.size }
  : undefined))

/** 标点不打歪，否则句号会压到前一个字上 */
function isFlat(ch: string) {
  return /[，。、；：？！,.;:?!·—…“”‘’（）()]/.test(ch)
}
</script>
