<template>
  <svg width="0" height="0" style="position: absolute" aria-hidden="true">
    <filter id="bc-ink" x="-8%" y="-8%" width="116%" height="116%">
      <feMorphology operator="erode" radius="1.4" />
    </filter>
  </svg>
  <div class="aurora"></div>
  <TopBar v-if="showTopBar" />
  <router-view v-slot="{ Component }">
    <keep-alive include="WordsView,GenerateView">
      <component :is="Component" />
    </keep-alive>
  </router-view>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from './stores/auth'
import TopBar from './components/TopBar.vue'

const route = useRoute()
const auth = useAuthStore()
const showTopBar = computed(() => !route.meta.public)

onMounted(() => auth.init())  // F1：初始化验证 token
</script>
