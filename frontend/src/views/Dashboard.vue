<template>
  <div class="page">
    <!-- 问候 -->
    <header class="hello">
      <div>
        <h1 class="page-title">{{ greeting }}，{{ auth.nickname || auth.username }}</h1>
        <p class="hello-sub">{{ dueWords.length ? '有几个词该复习了，别让它们凉掉。' : '今天没有到期词，可以读点新东西。' }}</p>
      </div>
      <el-dropdown trigger="click" placement="bottom-end" @command="changeLevel">
        <button class="level-pill" type="button" :disabled="levelSaving">
          {{ LEVEL_LABEL[auth.difficulty] || auth.difficulty }}
          <span class="level-caret">▾</span>
        </button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item
              v-for="(label, key) in LEVEL_LABEL"
              :key="key"
              :command="key"
              :disabled="key === auth.difficulty"
            >{{ label }}</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </header>

    <!-- 主行动卡 -->
    <GlassCard class="hero" :class="{ 'gen-pulse': dueLoading }">
      <div class="hero-main">
        <div class="hero-eyebrow">{{ dueWords.length ? '今日待复习' : '今日推荐' }}</div>

        <h2 v-if="dueWords.length" class="hero-title">
          <b>{{ dueWords.length }}</b> 个词等你再看一眼
        </h2>
        <h2 v-else class="hero-title">今天空着，正好读一篇</h2>

        <p class="hero-desc">
          {{ dueWords.length
            ? '把它们编进一篇新文章，在语境里过一遍，比刷卡片记得牢。'
            : '从你的难度档里随机抽词，生成一篇为你写的短文。' }}
        </p>

        <div v-if="dueWords.length" class="hero-words">
          <span v-for="w in duePreview" :key="w.id" class="word-chip">{{ w.text }}</span>
          <span v-if="dueWords.length > 8" class="word-more">+{{ dueWords.length - 8 }}</span>
        </div>

        <div class="hero-actions">
          <button class="btn-cta" :disabled="generating" @click="dueWords.length ? genDue() : goGenerate()">
            {{ generating ? '正在发起…' : (dueWords.length ? '一键编成文章' : '开始探索') }}
          </button>
          <button class="btn-ghost" @click="goGenerate">
            {{ dueWords.length ? '自己挑词' : '查看生成中心' }}
          </button>
        </div>
      </div>

      <div class="hero-side">
        <div class="hero-figure">
          <b>{{ dueWords.length || 0 }}</b>
          <span>{{ dueWords.length ? '个待复习' : '今日清空' }}</span>
        </div>
      </div>
    </GlassCard>

    <!-- 数据条：一行四格，不抢主行动 -->
    <GlassCard class="stats">
      <div class="stat clickable" @click="$router.push('/words')">
        <span class="stat-num">{{ dash.wordTotal ?? 0 }}</span>
        <span class="stat-label">生词</span>
      </div>
      <div class="stat clickable" @click="$router.push('/words')">
        <span class="stat-num">{{ dash.wordMastered ?? 0 }}</span>
        <span class="stat-label">已掌握</span>
      </div>
      <div class="stat clickable" @click="$router.push('/history')">
        <span class="stat-num">{{ dash.articleTotal ?? 0 }}</span>
        <span class="stat-label">文章</span>
      </div>
      <div class="stat clickable" @click="$router.push('/generate')">
        <span class="stat-num">{{ dash.quotaUsed ?? 0 }}<i>/{{ dash.quotaLimit ?? 0 }}</i></span>
        <span class="stat-label">今日额度</span>
      </div>
    </GlassCard>

    <!-- 最近阅读 -->
    <div class="sec-head">
      <h2 class="sec-title">最近阅读</h2>
      <router-link to="/history" class="more">全部 →</router-link>
    </div>

    <div v-if="recent.length" class="recent-list">
      <GlassCard v-for="a in recent" :key="a.id" class="recent-item" hover
        @click="$router.push(`/article/${a.id}`)">
        <div class="recent-main">
          <div class="recent-title">{{ a.title }}</div>
          <div class="recent-meta">{{ a.wordCount }} 词 · {{ a.questionCount }} 题 · {{ shortDate(a.createdAt) }}</div>
        </div>
        <span class="recent-arrow">→</span>
      </GlassCard>
    </div>

    <GlassCard v-else class="empty">
      <p class="sub-text">还没有阅读记录，生成第一篇试试。</p>
      <button class="btn-cta mt-16" @click="goGenerate">去生成</button>
    </GlassCard>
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

/* ---------- 难度档 ---------- */
const LEVEL_LABEL: Record<string, string> = { CET4: '四级', CET6: '六级', KAOYAN: '考研', TOEFL: '托福' }
const levelSaving = ref(false)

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
</script>

<style scoped>
/* ---------- 问候 ---------- */
.hello {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
}
.hello .page-title { margin: 0 0 6px; }
.hello-sub { margin: 0; font-size: 13px; color: var(--ink-3); }

.level-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  color: var(--brand);
  background: var(--brand-soft);
  border: 1px solid transparent;
  border-radius: 999px;
  padding: 6px 14px;
  margin-top: 6px;
  cursor: pointer;
  transition: background .18s var(--ease), border-color .18s var(--ease), transform .18s var(--ease);
}
.level-pill:hover:not(:disabled) {
  background: #E2EFE8;
  border-color: #CFE3D8;
  transform: translateY(-1px);
}
.level-pill:disabled { cursor: default; opacity: .6; }
.level-caret { font-size: 10px; opacity: .7; }

/* ---------- 主行动卡 ---------- */
.hero {
  position: relative;
  display: flex;
  align-items: center;
  gap: 28px;
  padding: 30px 32px;
  border: 1px solid #E4EDE7;
  background:
    radial-gradient(120% 160% at 100% 0%, #E8F3EE 0%, transparent 55%),
    linear-gradient(135deg, #FCFDFB 0%, #FFFFFF 60%);
}
.hero-main { flex: 1; min-width: 0; }

.hero-eyebrow {
  font-size: 12px;
  letter-spacing: .08em;
  color: var(--brand-2);
  margin-bottom: 10px;
}
.hero-title {
  margin: 0 0 10px;
  font-size: 23px;
  font-weight: 700;
  letter-spacing: -.01em;
  color: var(--ink);
}
.hero-title b {
  font-size: 30px;
  color: var(--brand);
  font-variant-numeric: tabular-nums;
  margin-right: 2px;
}
.hero-desc {
  margin: 0 0 18px;
  font-size: 14px;
  line-height: 1.7;
  color: var(--ink-2);
  max-width: 46ch;
}

.hero-words { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
.word-chip {
  font-size: 13px;
  color: var(--ink-2);
  background: #fff;
  border: 1px solid var(--line-soft);
  border-radius: 999px;
  padding: 5px 12px;
}
.word-more { font-size: 13px; color: var(--ink-3); align-self: center; }

.hero-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }

/* 右侧数字块 */
.hero-side { flex: none; }
.hero-figure {
  width: 108px;
  padding: 18px 12px;
  border-radius: 20px;
  background: rgba(255, 255, 255, .72);
  border: 1px solid #E4EDE7;
  text-align: center;
}
.hero-figure b {
  display: block;
  font-size: 32px;
  font-weight: 700;
  line-height: 1.1;
  color: var(--brand);
  font-variant-numeric: tabular-nums;
}
.hero-figure span { font-size: 11px; color: var(--ink-3); }

/* ---------- 数据条 ---------- */
.stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  margin-top: 18px;
  padding: 4px 0;
}
.stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 16px 8px;
  border-radius: 14px;
  cursor: pointer;
  transition: background .2s var(--ease);
}
.stat:hover { background: var(--surface-soft); }
.stat + .stat { border-left: 1px solid var(--line-soft); }
.stat-num {
  font-size: 22px;
  font-weight: 700;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}
.stat-num i {
  font-style: normal;
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-3);
  margin-left: 1px;
}
.stat-label { font-size: 12px; color: var(--ink-3); }

/* ---------- 最近阅读 ---------- */
.sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: 32px 0 14px;
}
.sec-title { font-size: 17px; font-weight: 700; color: var(--ink); margin: 0; }
.more { font-size: 13px; color: var(--ink-3); text-decoration: none; transition: color .2s var(--ease); }
.more:hover { color: var(--brand); }

.recent-list { display: flex; flex-direction: column; gap: 10px; }
.recent-item {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 22px;
  cursor: pointer;
}
.recent-main { flex: 1; min-width: 0; }
.recent-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
  margin-bottom: 5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.recent-meta { font-size: 12px; color: var(--ink-3); }
.recent-arrow {
  flex: none;
  color: var(--ink-3);
  font-size: 15px;
  transition: transform .22s var(--ease), color .22s var(--ease);
}
.recent-item:hover .recent-arrow { transform: translateX(3px); color: var(--brand); }

.empty { padding: 36px; text-align: center; }

/* ---------- 响应式 ---------- */
@media (max-width: 860px) {
  .hero { flex-direction: column; align-items: flex-start; gap: 20px; padding: 24px; }
  .hero-side { align-self: flex-end; margin-top: -56px; }
  .hero-desc { max-width: none; }
}
@media (max-width: 620px) {
  .stats { grid-template-columns: repeat(2, 1fr); }
  .stat + .stat { border-left: none; }
  .stat:nth-child(even) { border-left: 1px solid var(--line-soft); }
  .stat:nth-child(n+3) { border-top: 1px solid var(--line-soft); }
  .hero-side { display: none; }
}
</style>
