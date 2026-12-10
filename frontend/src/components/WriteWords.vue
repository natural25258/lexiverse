<template>
  <div class="writing">
    <template v-if="words.length">
      <div class="w-word-wrap">
        <span :key="i" class="w-word">{{ current }}</span>
        <svg class="w-line" viewBox="0 0 240 12" preserveAspectRatio="none" aria-hidden="true">
          <path :key="i" pathLength="1" vector-effect="non-scaling-stroke"
            d="M3 8.4 C 46 3.4, 92 9.4, 138 6 S 206 5.2, 237 7.2" />
        </svg>
      </div>
      <div class="w-meta">
        <span class="w-count">{{ Math.min(i + 1, words.length) }} / {{ words.length }}</span>
        <span class="w-hint">{{ hint }}</span>
      </div>
    </template>
    <div v-else class="w-empty">{{ fallback }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  /** 本次生成的目标词，按顺序逐个"写"出来 */
  words?: string[]
  hint?: string
  fallback?: string
  /** 每个词的停留时间，毫秒 */
  interval?: number
}>(), {
  words: () => [],
  hint: '',
  fallback: '正在挑词…',
  interval: 1600,
})

const i = ref(0)
const current = computed(() => props.words[i.value % Math.max(props.words.length, 1)] || '')

let timer: ReturnType<typeof setInterval> | undefined
function start() {
  stop()
  i.value = 0
  if (props.words.length < 2) return
  timer = setInterval(() => {
    i.value = (i.value + 1) % props.words.length
  }, props.interval)
}
function stop() {
  if (timer) clearInterval(timer)
  timer = undefined
}

watch(() => props.words, start, { immediate: true })
onUnmounted(stop)
</script>

<style scoped>
.writing {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 14px;
  padding: 4px 0 2px;
}

.w-word-wrap {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  min-height: 56px;
  padding-bottom: 14px;
}

.w-word {
  font-size: 36px;
  font-weight: 600;
  line-height: 1.1;
  letter-spacing: .01em;
  color: var(--ink);
  clip-path: inset(0 100% 0 0);
  animation: w-write .52s cubic-bezier(.3, .9, .25, 1) both;
}

.w-line {
  position: absolute;
  left: -6px;
  right: -6px;
  bottom: 0;
  width: calc(100% + 12px);
  height: 10px;
  overflow: visible;
}

.w-line path {
  fill: none;
  stroke: var(--pen-red);
  stroke-width: 2;
  stroke-linecap: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: w-draw .42s ease .42s both;
}

.w-meta {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: center;
}

.w-count {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: .06em;
  color: var(--pen-red);
}

.w-hint { font-size: 13px; color: var(--ink-2); }

.w-empty { font-size: 15px; color: var(--ink-2); }

@keyframes w-write {
  to { clip-path: inset(0 0 0 0); }
}

@keyframes w-draw {
  to { stroke-dashoffset: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .w-word { animation: none; clip-path: none; }
  .w-line path { animation: none; stroke-dashoffset: 0; }
}
</style>
