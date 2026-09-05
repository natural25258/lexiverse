<template>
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
