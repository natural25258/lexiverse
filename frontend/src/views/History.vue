<template>
  <div class="page">
    <header class="page-head">
      <div>
        <h1 class="page-title">阅读记录</h1>
        <p class="sub-text">{{ total ? `共 ${total} 篇，点任意一篇继续读` : '读过的文章都会留在这里' }}</p>
      </div>
    </header>

    <div v-if="items.length" class="list">
      <GlassCard v-for="a in items" :key="a.id" class="item" hover
        @click="$router.push(`/article/${a.id}`)">
        <div class="item-main">
          <div class="item-title">{{ a.title }}</div>
          <div class="item-meta">
            {{ a.wordCount }} 词 · {{ a.questionCount }} 题 ·
            {{ a.source === 'EXPLORE' ? '探索' : '选词' }} · {{ a.difficulty }}
          </div>
        </div>
        <span class="item-date">{{ shortTime(a.createdAt) }}</span>
        <span class="item-arrow">→</span>
      </GlassCard>
    </div>

    <GlassCard v-else class="empty">
      <p class="empty-title">还没有阅读记录</p>
      <p class="sub-text">生成第一篇文章，把你的生词读进语境里。</p>
      <button class="btn-cta mt-16" @click="$router.push('/generate')">去生成第一篇</button>
    </GlassCard>

    <div v-if="total > size" class="pager">
      <el-pagination layout="prev, pager, next" :total="total" :page-size="size"
        :current-page="page" @current-change="load" />
    </div>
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
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: 24px;
}
.page-title { margin: 0 0 6px; }

.list { display: flex; flex-direction: column; gap: 12px; }

.item {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 20px 24px;
  cursor: pointer;
}
.item-main { flex: 1; min-width: 0; }
.item-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
  margin-bottom: 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.item-meta { font-size: 12px; color: var(--ink-3); }
.item-date {
  flex: none;
  font-size: 12px;
  color: var(--ink-3);
  font-variant-numeric: tabular-nums;
}
.item-arrow {
  flex: none;
  color: var(--ink-3);
  font-size: 15px;
  transition: transform .22s var(--ease), color .22s var(--ease);
}
.item:hover .item-arrow { transform: translateX(3px); color: var(--brand); }

.empty { padding: 56px 24px; text-align: center; }
.empty-title {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}

.pager { display: flex; justify-content: center; margin-top: 24px; }

@media (max-width: 640px) {
  .item { padding: 16px 18px; gap: 12px; }
  .item-date { display: none; }
}
</style>
