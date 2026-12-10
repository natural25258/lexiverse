<template>
  <svg class="brush" :class="[kind, `tone-${tone}`]" :width="size" :height="size" viewBox="0 0 24 24"
    role="img" :aria-label="label" fill="none">
    <template v-if="kind === 'check'">
      <path class="halo" :style="{ animationDelay: `${delay}ms` }" pathLength="1"
        d="M3.8 12.2 C 6.4 15, 8.4 17.4, 9.8 18.8 C 12.2 15.2, 16.2 9.4, 20.8 4.4" />
      <path class="main" :style="{ animationDelay: `${delay}ms` }" pathLength="1"
        d="M4.2 12.4 C 6.6 15, 8.6 17.2, 9.7 18.2 C 12 14.8, 15.9 9.2, 20.4 4.8" />
    </template>

    <template v-else-if="kind === 'cross'">
      <path class="halo" :style="{ animationDelay: `${delay}ms` }" pathLength="1" d="M5 5 L19 19" />
      <path class="main" :style="{ animationDelay: `${delay}ms` }" pathLength="1" d="M5.4 5.4 L18.6 18.6" />
      <path class="halo" :style="{ animationDelay: `${delay + 170}ms` }" pathLength="1" d="M19 5 L5 19" />
      <path class="main" :style="{ animationDelay: `${delay + 170}ms` }" pathLength="1" d="M18.6 5.4 L5.4 18.6" />
    </template>

    <template v-else-if="kind === 'circle'">
      <path class="halo" :style="{ animationDelay: `${delay}ms` }" pathLength="1"
        d="M3.4 12.6 C 3.6 7.2, 9 3.8, 14.6 4.6 C 20.4 5.4, 23 10, 20.8 14.8 C 18.4 20, 10.6 21.4, 6 18.6 C 2 16.2, 2.4 9.6, 7.4 6.4" />
      <path class="main" :style="{ animationDelay: `${delay}ms` }" pathLength="1"
        d="M3.8 12.4 C 4 7.4, 9.2 4.2, 14.4 5 C 19.8 5.8, 22.4 10.2, 20.4 14.6 C 18.2 19.4, 10.8 20.8, 6.4 18 C 2.6 15.6, 3 9.8, 7.6 6.8" />
    </template>

    <template v-else-if="kind === 'strike'">
      <path class="halo" :style="{ animationDelay: `${delay}ms` }" pathLength="1" d="M1.6 13.2 C 7 10.2, 14 11.6, 22.4 12.2" />
      <path class="main" :style="{ animationDelay: `${delay}ms` }" pathLength="1" d="M2 13 C 7.4 10.6, 14.2 11.4, 22 12" />
    </template>
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  kind: 'check' | 'cross' | 'circle' | 'strike'
  size?: number
  /** 起画延迟，毫秒；复盘时按题号错开 */
  delay?: number
  tone?: 'red' | 'green'
  label?: string
}>(), {
  size: 20,
  delay: 0,
  tone: 'red',
  label: '',
})
</script>

<style scoped>
.brush { display: block; overflow: visible; flex: none; }

.brush path {
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation-duration: var(--dur, .34s);
  animation-timing-function: cubic-bezier(.3, .9, .25, 1);
  animation-fill-mode: both;
  animation-name: brush-draw;
}

.brush .main { stroke: var(--pen-red); stroke-width: 2.3; }
.brush .halo { stroke: var(--pen-red); stroke-width: 3.8; opacity: .15; }

.brush.tone-green .main { stroke: var(--pen-green); }
.brush.tone-green .halo { stroke: var(--pen-green); }

/* 圆头 + 轻微过冲，才像笔不像图标 */
.brush.circle .main, .brush.circle .halo { animation-duration: .58s; }
.brush.cross .main, .brush.cross .halo { animation-duration: .22s; }

@keyframes brush-draw {
  to { stroke-dashoffset: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .brush path { animation: none; stroke-dashoffset: 0; }
}
</style>
