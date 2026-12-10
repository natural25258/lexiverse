<template>
  <div class="bc dash">
    <header class="head">
      <div class="head-main">
        <p class="bc-eyebrow">NO.002 — {{ dateLine }}</p>
        <h1 class="hero-line">
          <renzhen-write class="hero-hand" writer="sprout" size="40" width="560" lead="1.05">{{ greeting }}，{{ auth.nickname || auth.username }}。</renzhen-write>
        </h1>
        <p class="lead">
          <template v-if="dueWords.length">
            今天 <span class="bc-mark">{{ dueWords.length }} 个词</span> 到期，还有 {{ dash.articleTotal ?? 0 }} 篇文章在读。先从最短的那篇开始。
          </template>
          <template v-else>今天没有到期词，可以读点新东西。</template>
        </p>
      </div>

      <div class="head-actions">
        <button class="bc-btn" :disabled="generating" @click="dueWords.length ? genDue() : goGenerate()">
          {{ generating ? '正在发起…' : (dueWords.length ? '一键编成文章' : '开始探索') }} <span v-if="!generating">→</span>
        </button>
        <button class="bc-btn-ghost" @click="goGenerate">
          {{ dueWords.length ? '自己挑词' : '生成中心' }}
        </button>
        <span class="bc-meta">预计 6 分钟</span>
      </div>
    </header>

    <section class="head-level">
      <span class="bc-label" style="margin: 0 12px 0 0">难度档</span>
      <div class="bc-chips" role="group" aria-label="难度档">
        <button v-for="(label, key) in LEVEL_LABEL" :key="key" class="bc-chip" type="button"
          :aria-pressed="key === auth.difficulty" :disabled="levelSaving" @click="changeLevel(key)">
          {{ label }}
        </button>
      </div>
      <span v-if="levelSaving" class="bc-meta" style="margin-left: 12px">切换中…</span>
    </section>

    <section class="stats">
      <div class="sec-head">
        <span class="no">01</span>
        <h2>今天的进度</h2>
      </div>
      <div class="stat-grid">
        <div class="stat clickable" @click="$router.push('/words')">
          <span class="num">{{ dueWords.length }}</span><small>今天到期</small>
        </div>
        <div class="stat clickable" @click="$router.push('/words')">
          <span class="num">{{ dash.wordTotal ?? 0 }}</span><small>生词总量</small>
        </div>
        <div class="stat clickable" @click="$router.push('/words')">
          <span class="num">{{ dash.wordMastered ?? 0 }}</span><small>已掌握</small>
        </div>
        <div class="stat clickable" @click="$router.push('/generate')">
          <span class="num">{{ dash.quotaUsed ?? 0 }}<i>/{{ dash.quotaLimit ?? 0 }}</i></span><small>今日额度</small>
        </div>
      </div>
    </section>

    <section>
      <div class="sec-head">
        <span class="no">02</span>
        <h2>最近在读</h2>
        <router-link class="more" to="/history">全部 {{ dash.articleTotal ?? 0 }} 篇 →</router-link>
      </div>

      <div v-if="recent.length">
        <router-link v-for="a in recent" :key="a.id" class="bc-row" :to="`/article/${a.id}`">
          <div>
            <p class="bc-row-title">{{ a.title }}</p>
            <p class="bc-row-sub">{{ levelLabel }} · {{ a.wordCount }} 词 · {{ a.questionCount }} 题 · {{ shortDate(a.createdAt) }}</p>
          </div>
          <div class="bc-bar"><i :style="{ width: barWidth(a) }"></i></div>
          <span class="bc-meta" style="text-align: right">去读 →</span>
        </router-link>
      </div>

      <div v-else class="empty">
        <p class="bc-meta" style="margin: 0 0 16px">还没有阅读记录。生成一篇，五分钟读完。</p>
        <button class="bc-btn" @click="goGenerate">去生成 <span>→</span></button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
// 标题由认真体插件 <renzhen-write> 现场书写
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

const LEVEL_LABEL: Record<string, string> = { CET4: '四级', CET6: '六级', KAOYAN: '考研', TOEFL: '托福' }
const levelSaving = ref(false)
const levelLabel = computed(() => LEVEL_LABEL[auth.difficulty] || auth.difficulty)
const recent = computed(() => dash.value.recentArticles || [])

const greeting = computed(() => {
  const h = new Date().getHours()
  if (h < 6) return '夜深了'
  if (h < 12) return '早上好'
  if (h < 18) return '下午好'
  return '晚上好'
})

const dateLine = computed(() => {
  const d = new Date()
  const week = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()]
  return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} 星期${week}`
})

onMounted(async () => {
  document.body.classList.add('bc')
  await loadDashboard()
  await loadDue()
})
onBeforeUnmount(() => document.body.classList.remove('bc'))

async function changeLevel(d: string) {
  if (d === auth.difficulty || levelSaving.value) return
  levelSaving.value = true
  try {
    await auth.setDifficulty(d)
    ElMessage.success(`难度已切换为「${LEVEL_LABEL[d]}」，下一篇按这个难度生成`)
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    levelSaving.value = false
  }
}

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

function goGenerate() {
  router.push('/generate')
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

/** 没有阅读进度接口，按题目数给一个保守的视觉条 */
function barWidth(a: any) {
  const q = a.questionCount || 0
  return `${Math.min(100, 45 + q * 8)}%`
}
</script>

<style scoped>
.dash { max-width: 1240px; margin: 0 auto; padding: 0 40px 40px; }

/* ---------- 头 ---------- */
.head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 40px;
  padding: 22px 0 20px;
  border-bottom: 1px solid var(--bc-hair);
}
.head-main { min-width: 0; }

.hero-line {
  font-family: var(--bc-display);
  font-weight: 400;
  font-size: 58px;
  line-height: 1.15;
  margin: 10px 0 12px;
  letter-spacing: .02em;
  -webkit-text-stroke: .5px currentColor;
  text-shadow: 1px 1px 0 rgba(29, 27, 24, .16);
}
.hero-line .bc-display { display: inline; -webkit-text-stroke: 0; text-shadow: none; }
.hero-hand { display: inline-block; vertical-align: baseline; margin-right: 6px; }
.hero-line .latin { font-family: 'Inter', 'PingFang SC', system-ui, sans-serif; font-weight: 500; font-size: .8em; letter-spacing: -.02em; }
.hero-line .flat { display: inline-block; }

.lead { margin: 0; color: var(--bc-ink-2); font-size: 15px; line-height: 1.8; }

.head-actions { display: flex; align-items: center; gap: 12px; flex: none; }

.head-level {
  display: flex;
  align-items: center;
  padding: 14px 0;
  border-bottom: 1px solid var(--bc-hair);
}

/* ---------- 进度 ---------- */
.sec-head { display: flex; align-items: baseline; gap: 12px; padding: 24px 0 12px; }
.sec-head .no { font-family: var(--bc-hand); font-size: 18px; color: var(--bc-ink-3); }
.sec-head h2 { margin: 0; font-family: var(--bc-display); font-weight: 400; font-size: 20px; letter-spacing: .03em; }
.sec-head .more { margin-left: auto; font-size: 13px; color: var(--bc-ink-2); text-decoration: none; padding: 4px 2px; }
.sec-head .more:hover { color: var(--bc-pen); }

.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  border-bottom: 1px solid var(--bc-hair);
}
.stat {
  padding: 10px 0 18px 20px;
  border-left: 1px solid var(--bc-hair);
  cursor: pointer;
  transition: background .16s;
}
.stat:first-child { border-left: 0; padding-left: 0; }
.stat:hover { background: rgba(29, 27, 24, .025); }
.stat .num {
  display: block;
  font-family: var(--bc-hand);
  font-size: 44px;
  font-weight: 600;
  line-height: 1;
  color: var(--bc-ink);
}
.stat .num i { font-style: normal; font-size: 20px; color: var(--bc-ink-3); margin-left: 2px; }
.stat small { display: block; margin-top: 6px; font-size: 12px; color: var(--bc-ink-3); }

/* ---------- 最近 ---------- */
.bc-row { grid-template-columns: minmax(0, 1fr) 220px 96px; }

.empty { padding: 40px 0; border-bottom: 1px solid var(--bc-hair); }

/* ---------- 响应式 ---------- */
@media (max-width: 1024px) {
  .head { flex-direction: column; align-items: flex-start; gap: 18px; }
  .head-actions { flex-wrap: wrap; }
  .hero-line { font-size: 44px; }
  .bc-row { grid-template-columns: minmax(0, 1fr) 120px; }
  .bc-row > :last-child { display: none; }
}
@media (max-width: 900px) {
  .dash { padding: 0 20px 32px; }
}
@media (max-width: 640px) {
  .hero-line { font-size: 34px; }
  .stat-grid { grid-template-columns: repeat(2, 1fr); }
  .stat { padding: 12px 0 14px 14px; }
  .stat:nth-child(odd) { border-left: 0; padding-left: 0; }
  .stat:nth-child(n+3) { border-top: 1px solid var(--bc-hair); }
  .bc-row { grid-template-columns: minmax(0, 1fr); gap: 8px; }
  .bc-row .bc-bar { display: none; }
  .head-level { flex-wrap: wrap; gap: 8px; }
  .bc-btn, .bc-btn-ghost { flex: 1; }
}
</style>
