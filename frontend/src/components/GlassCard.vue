<template>
  <div class="glass-card" :class="{ 'glass-card--hover': hover }" :style="{ borderRadius: radius }">
    <slot />
  </div>
</template>

<script setup lang="ts">
/** 全站唯一玻璃卡组件（规范第 5 节：禁止页面私造玻璃样式） */
defineProps<{
  hover?: boolean
  radius?: string
}>()
</script>
