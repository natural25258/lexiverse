<template>
  <div class="page">
    <div class="flex-between mb-16">
      <h1 class="page-title">{{ greeting }}，{{ auth.nickname || auth.username }}</h1>
      <el-tag effect="plain" round>{{ auth.difficulty }}</el-tag>
    </div>

    <!-- 复习大卡片（D3：主 CTA） -->
    <GlassCard class="due-card" :class="{ 'gen-pulse': dueLoading }">
      <template v-if="dueWords.length > 0">
        <div class="due-head">
          <span class="due-num">📖 今日待复习 {{ dueWords.length }} 词</span>
        </div>
        <div class="due-words">
          <el-tag v-for="w in duePreview" :key="w.id" effect="plain" round>{{ w.text }}</el-tag>
          <span v-if="dueWords.length > 8" class="sub-text">等 {{ dueWords.length }} 词</span>
        </div>
        <div class="mt-16">
          <button class="btn-cta" :disabled="generating" @click="genDue">
            {{ generating ? '发起中…' : '一键编入新文章' }}
          </button>
          <span class="sub-text tip">当日到期词自动编入新文章，在语境中巩固</span>
        </div>
      </template>
      <template v-else>
        <div class="due-head"><span class="due-num">✨ 今天没有到期词</span></div>
        <p class="sub-text mt-8">去读一篇新的？从词库随机抽词开始探索。</p>
        <div class="mt-16">
          <button class="btn-cta" @click="$router.push('/generate')">探索模式</button>
        </div>
      </template>
    </GlassCard>

    <!-- 指标条 -->
    <div class="stats mt-24">
      <GlassCard class="stat clickable" hover @click="$router.push('/words')">
        <div class="stat-num">{{ dash.wordTotal }}</div>
        <div class="sub-text">生词</div>
      </GlassCard>
      <GlassCard class="stat clickable" hover @click="$router.push('/words')">
        <div class="stat-num">{{ dash.wordMastered }}</div>
        <div class="sub-text">已掌握</div>
      </GlassCard>
      <GlassCard class="stat clickable" hover @click="$router.push('/history')">
        <div class="stat-num">{{ dash.articleTotal }}</div>
        <div class="sub-text">文章</div>
      </GlassCard>
      <GlassCard class="stat clickable" hover @click="$router.push('/generate')">
        <div class="stat-num">{{ dash.quotaUsed }}/{{ dash.quotaLimit }}</div>
        <div class="sub-text">今日额度</div>
      </GlassCard>
    </div>

    <!-- 最近阅读 -->
    <div class="flex-between mt-24 mb-16">
      <h2 class="sec-title">最近阅读</h2>
      <router-link to="/history" class="more">全部 →</router-link>
    </div>
    <div v-if="recent.length" class="recent-list">
      <GlassCard v-for="a in recent" :key="a.id" class="recent-item" hover
        @click="$router.push(`/article/${a.id}`)">
        <div class="recent-title">{{ a.title }}</div>
        <div class="sub-text">{{ a.wordCount }} 词 · {{ a.questionCount }} 题 · {{ shortDate(a.createdAt) }}</div>
      </GlassCard>
    </div>
    <GlassCard v-else class="empty">
      <p class="sub-text">还没有阅读记录</p>
      <button class="btn-cta mt-16" @click="$router.push('/generate')">去生成第一篇</button>
    </GlassCard>

    <div class="mt-24">
      <button class="btn-cta" @click="$router.push('/generate')">生成中心 →</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import GlassCard from '../components/GlassCard.vue'
import { useAuthStore } from '../stores/auth'
import { useGenStore } from '../stores/generate'
import { dashApi, wordApi, genApi } from '../api'
import { errMsg } from '../api/http'

const router = useRouter()
const auth = useAuthStore()
const genStore = useGenStore()

const dash = ref<any>({})
const dueWords = ref<any[]>([])
const dueLoading = ref(false)
const generating = ref(false)

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 18) return '下午好'
  return '晚上好'
})
const duePreview = computed(() => dueWords.value.slice(0, 8))
const recent = computed(() => dash.value.recentArticles || [])

onMounted(async () => {
  await loadDashboard()
  await loadDue()
})

async function loadDashboard() {
  try {
    dash.value = await dashApi.dashboard()
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}
async function loadDue() {
  dueLoading.value = true
  try {
    const d: any = await wordApi.due()
    dueWords.value = d.items || []
  } catch { /* 静默 */ }
  finally { dueLoading.value = false }
}

async function genDue() {
  generating.value = true
  try {
    const ids = dueWords.value.map((w: any) => w.id).slice(0, 20)
    const data: any = await genApi.start({ wordIds: ids })
    genStore.startPolling(data.taskId)
    router.push('/generate')
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    generating.value = false
  }
}

function shortDate(s: string) {
  return (s || '').slice(5, 10)
}
</script>

<style scoped>
.due-card { padding: 24px; }
.due-head { font-size: 18px; font-weight: 600; }
.due-num { color: var(--text-primary); }
.due-words { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.tip { margin-left: 12px; }
.stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
.stat { padding: 20px; text-align: center; }
.stat-num { font-size: 28px; font-weight: 700; color: #fff; }
.sec-title { font-size: 18px; color: #fff; margin: 0; }
.more { color: #67E8F9; text-decoration: none; font-size: 14px; }
.recent-list { display: flex; flex-direction: column; gap: 10px; }
.recent-item { padding: 16px 20px; cursor: pointer; }
.recent-title { color: var(--text-primary); font-weight: 600; }
.empty { padding: 32px; text-align: center; }
@media (max-width: 992px) { .stats { grid-template-columns: repeat(2, 1fr); } }
</style>
