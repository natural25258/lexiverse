<template>
  <div class="stamp" :style="{ '--rot': `${rotate}deg`, animationDelay: `${delay}ms` }"
    role="img" :aria-label="text">
    <span class="stamp-text">{{ text }}</span>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  text?: string
  /** 落章角度，略微倾斜才像手盖的 */
  rotate?: number
  delay?: number
}>(), {
  text: '已批',
  rotate: -7,
  delay: 0,
})
</script>

<style scoped>
.stamp {
  display: inline-grid;
  place-items: center;
  padding: 7px 12px 6px;
  border: 2px solid var(--pen-red);
  border-radius: 3px;
  color: var(--pen-red);
  opacity: 0;
  transform: rotate(var(--rot)) scale(1.7);
  animation: stamp-in .42s cubic-bezier(.2, 1.2, .3, 1) both;
  will-change: transform, opacity;
}

.stamp-text {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: .18em;
  text-indent: .18em;
  line-height: 1.2;
}

@keyframes stamp-in {
  0% { opacity: 0; transform: rotate(var(--rot)) scale(1.7); filter: blur(2px); }
  62% { opacity: 1; transform: rotate(var(--rot)) scale(.96); filter: blur(0); }
  100% { opacity: .92; transform: rotate(var(--rot)) scale(1); }
}

@media (prefers-reduced-motion: reduce) {
  .stamp { animation: none; opacity: .92; transform: rotate(var(--rot)); }
}
</style>
