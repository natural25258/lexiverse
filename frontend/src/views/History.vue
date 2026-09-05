<template>
  <div class="page">
    <h1 class="page-title">阅读记录</h1>
    <GlassCard>
      <div class="list">
        <div v-for="a in items" :key="a.id" class="item row-flat clickable"
          @click="$router.push(`/article/${a.id}`)">
          <div class="item-main">
            <div class="item-title">{{ a.title }}</div>
            <div class="sub-text">
              {{ a.wordCount }} 词 · {{ a.questionCount }} 题 ·
              {{ a.source === 'EXPLORE' ? '探索' : '选词' }} · {{ a.difficulty }}
            </div>
          </div>
          <span class="sub-text">{{ shortTime(a.createdAt) }}</span>
        </div>
        <div v-if="!items.length" class="empty">
          <p class="sub-text">还没有阅读记录</p>
          <button class="btn-cta mt-16" @click="$router.push('/generate')">去生成第一篇</button>
        </div>
      </div>
    </GlassCard>
    <el-pagination v-if="total > size" class="mt-16" layout="prev, pager, next" :total="total"
      :page-size="size" :current-page="page" @current-change="load" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import GlassCard from '../components/GlassCard.vue'
import { articleApi } from '../api'
import { errMsg } from '../api/http'
import { ElMessage } from 'element-plus'

const items = ref<any[]>([])
const total = ref(0)
const page = ref(1)
const size = 10

onMounted(() => load(1))

async function load(p = 1) {
  page.value = p
  try {
    const d: any = await articleApi.list(p, size)
    items.value = d.items
    total.value = d.total
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

function shortTime(s: string) {
  return (s || '').slice(0, 16).replace('T', ' ')
}
</script>

<style scoped>
.list { padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.item { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; cursor: pointer; }
.item:hover { background: rgba(255,255,255,0.05); }
.item-title { color: var(--text-primary); font-weight: 600; }
.empty { padding: 48px; text-align: center; }
</style>
