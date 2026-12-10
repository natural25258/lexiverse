<template>
  <header class="topbar" :class="{ scrolled }">
    <div class="topbar-inner">
      <!-- 左：品牌 + 主功能导航 -->
      <div class="brand-nav">
        <span class="logo" @click="$router.push('/')">词境 LexiVerse</span>
        <nav v-if="auth.isLoggedIn" class="main-nav">
          <router-link v-for="n in navs" :key="n.path" :to="n.path"
            class="nav-item" :class="{ on: isActive(n.path) }">
            {{ n.label }}
          </router-link>
        </nav>
      </div>

      <!-- 中：全局词典搜索（实战中锁定） -->
      <div v-if="auth.isLoggedIn" ref="boxRef" class="search-box" :class="{ locked: examLocked }">
        <el-icon class="search-ico"><Search /></el-icon>
        <input ref="searchInputRef" v-model="q" :disabled="examLocked"
          :placeholder="examLocked ? '实战中已锁定' : '查任何单词（Ctrl+K）'"
          @input="onInput" @focus="onInput"
          @keydown.esc="panelVisible = false" />
        <div v-if="panelVisible" class="search-panel">
          <div v-if="searching" class="sub-text pad">查询中…</div>
          <template v-else-if="dictResult">
            <div class="dict-word">{{ dictResult.word }}</div>
            <div v-if="dictResult.en" class="sub-text dict-en">{{ dictResult.en }}</div>
            <div v-if="dictResult.cn" class="dict-cn">{{ dictResult.cn }}</div>
            <div v-if="!dictResult.en && !dictResult.cn" class="sub-text pad">暂无释义</div>
            <div class="pad-top">
              <button v-if="!dictResult.inWordbook" class="btn-cta mini"
                @click="collectFromSearch">加入生词本</button>
              <el-button v-else size="small" disabled plain>已在生词本</el-button>
            </div>
          </template>
          <div v-else class="sub-text pad">输入至少 2 个字母开始查询</div>
        </div>
      </div>

      <!-- 右：账号（只放账号相关操作） -->
      <el-dropdown v-if="auth.isLoggedIn" class="user-area" @command="onCommand">
        <span class="user-chip clickable">
          <span class="avatar">{{ initial }}</span>
          {{ auth.nickname || auth.username }}
          <el-icon><ArrowDown /></el-icon>
        </span>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="logout">
              <el-icon><SwitchButton /></el-icon>退出登录
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'
import { useArticleStore } from '../stores/article'
import { wordApi } from '../api'
import { errMsg } from '../api/http'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()
const articleStore = useArticleStore()

/** 顶栏主导航（账号相关不在这里） */
const navs = [
  { path: '/', label: '仪表盘' },
  { path: '/words', label: '生词本' },
  { path: '/generate', label: '生成中心' },
  { path: '/history', label: '阅读记录' },
]

function isActive(path: string) {
  if (path === '/') return route.path === '/'
  return route.path.startsWith(path)
}

const initial = computed(() => {
  const n = auth.nickname || auth.username || '?'
  return n.slice(0, 1).toUpperCase()
})

/** 实战中锁定搜索（阅读页离开时自动复位） */
const examLocked = computed(() =>
  articleStore.mode === 'EXAM_RUNNING' || articleStore.mode === 'EXAM_SUBMIT'
)

const q = ref('')
const panelVisible = ref(false)
const searching = ref(false)
const dictResult = ref<any>(null)
const searchInputRef = ref<HTMLInputElement>()
const boxRef = ref<HTMLElement>()
const scrolled = ref(false)
let searchTimer: ReturnType<typeof setTimeout> | null = null

function onScroll() {
  scrolled.value = window.scrollY > 8
}

/** 300ms 防抖查询（与阅读页点词同节奏） */
function onInput() {
  panelVisible.value = true
  if (searchTimer) clearTimeout(searchTimer)
  const w = q.value.trim().toLowerCase()
  if (!/^[a-z][a-z'-]{1,39}$/.test(w)) {
    dictResult.value = null
    searching.value = false
    return
  }
  searchTimer = setTimeout(async () => {
    searching.value = true
    try {
      dictResult.value = await wordApi.dict(w)
    } catch {
      dictResult.value = null
    } finally {
      searching.value = false
    }
  }, 300)
}

async function collectFromSearch() {
  if (!dictResult.value) return
  try {
    const r: any = await wordApi.collect({
      text: dictResult.value.word,
      definition: dictResult.value.cn || undefined,
    })
    dictResult.value.inWordbook = true
    if (!r.duplicated) ElMessage.success('已加入生词本')
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

/** Ctrl+K / Cmd+K 聚焦搜索（实战中不响应） */
function onKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    if (examLocked.value || !auth.isLoggedIn) return
    e.preventDefault()
    searchInputRef.value?.focus()
  }
}

/** 点击搜索框外关闭浮层 */
function onDocClick(e: MouseEvent) {
  if (boxRef.value && !boxRef.value.contains(e.target as Node)) panelVisible.value = false
}

/** 实战开始时强制收起浮层 */
watch(examLocked, (v) => { if (v) panelVisible.value = false })

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('click', onDocClick)
  window.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('click', onDocClick)
  window.removeEventListener('scroll', onScroll)
  if (searchTimer) clearTimeout(searchTimer)
})

function onCommand(cmd: string) {
  if (cmd === 'logout') {
    auth.logout()
    router.push('/login')
  }
}
</script>

<style scoped>
/* ============ bycat 纸面（仅 body.bc 页面） ============ */
body.bc .topbar {
  background: transparent;
  border-bottom: 1px solid var(--bc-hair);
  backdrop-filter: none;
}
body.bc .topbar-inner { max-width: 1240px; padding: 0 40px; height: 68px; }
@media (max-width: 900px) {
  body.bc .topbar-inner { padding: 0 20px; }
}
body.bc .logo {
  font-family: var(--bc-display);
  font-size: 24px;
  letter-spacing: .04em;
  color: var(--bc-ink);
  -webkit-text-stroke: .4px currentColor;
}
body.bc .main-nav { gap: 22px; }
body.bc .nav-item {
  padding: 2px 0;
  border-radius: 0;
  color: var(--bc-ink-2);
  font-size: 14px;
  background: none;
}
body.bc .nav-item:hover { color: var(--bc-ink); background: none; }
body.bc .nav-item.on {
  color: var(--bc-ink);
  background: none;
  font-weight: 400;
  box-shadow: inset 0 -2px 0 var(--bc-pen);
}
body.bc .search-box {
  border-radius: 0;
  border: 0;
  border-bottom: 1px solid var(--bc-hair);
  background: transparent;
  padding: 6px 0;
}
body.bc .search-box:hover,
body.bc .search-box:focus-within { background: transparent; box-shadow: none; border-color: var(--bc-ink); }
body.bc .search-panel { border-radius: 0; border: 1px solid var(--bc-hair); box-shadow: 0 18px 40px rgba(29,27,24,.08); }
body.bc .dict-word { font-family: var(--bc-display); font-weight: 400; font-size: 22px; }
body.bc .user-chip { border-radius: 0; }
body.bc .avatar {
  border-radius: 50%;
  background: transparent;
  border: 1px solid var(--bc-ink);
  color: var(--bc-ink);
  font-family: var(--bc-hand);
  font-size: 15px;
}

/* ---------- 左：品牌 + 导航 ---------- */
.brand-nav {
  justify-self: start;
  display: flex;
  align-items: center;
  gap: 30px;
  min-width: 0;
}

.main-nav { display: flex; align-items: center; gap: 4px; }

.nav-item {
  position: relative;
  font-size: 14px;
  color: var(--ink-3);
  text-decoration: none;
  padding: 7px 12px;
  border-radius: 999px;
  white-space: nowrap;
  transition: color .2s var(--ease), background .2s var(--ease);
}
.nav-item:hover { color: var(--ink); background: rgba(255, 255, 255, .7); }
.nav-item.on {
  color: var(--brand);
  background: var(--brand-soft);
  font-weight: 600;
}

/* ---------- 中：搜索 ---------- */
.search-box {
  position: relative;
  justify-self: center;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, .7);
  border: 1px solid var(--line-soft);
  transition: border-color .2s var(--ease), background .2s var(--ease),
              box-shadow .2s var(--ease);
}
.search-box:hover { background: #fff; }
.search-box:focus-within {
  background: #fff;
  border-color: var(--brand-2);
  box-shadow: 0 0 0 3px rgba(46, 139, 114, .12);
}
.search-box.locked { opacity: .45; }

.search-ico { color: var(--ink-3); font-size: 14px; }

.search-box input {
  background: none;
  border: none;
  outline: none;
  color: var(--ink);
  font-size: 13px;
  width: 190px;
  font-family: inherit;
}
.search-box input::placeholder { color: var(--ink-3); }

.search-panel {
  position: absolute;
  top: calc(100% + 10px);
  left: 50%;
  transform: translateX(-50%);
  width: 300px;
  padding: 18px;
  border-radius: 18px;
  background: #fff;
  border: 1px solid var(--line-soft);
  box-shadow: var(--shadow-2);
  z-index: 200;
  text-align: left;
  animation: panel-in .22s var(--ease) both;
}
@keyframes panel-in {
  from { opacity: 0; transform: translate(-50%, -6px); }
  to   { opacity: 1; transform: translate(-50%, 0); }
}

.dict-word { color: var(--brand); font-size: 18px; font-weight: 700; }
.dict-en { margin-top: 6px; font-size: 12px; line-height: 1.5; }
.dict-cn { margin-top: 8px; color: var(--ink); font-size: 14px; line-height: 1.7; }
.pad { padding: 8px 0; text-align: center; }
.pad-top { margin-top: 14px; }
.mini { padding: 7px 16px; font-size: 13px; }

/* ---------- 右：账号 ---------- */
.user-area { justify-self: end; }

.user-chip {
  color: var(--ink-2);
  font-size: 14px;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 5px 12px 5px 5px;
  border-radius: 999px;
  cursor: pointer;
  transition: background .2s var(--ease), color .2s var(--ease);
}
.user-chip:hover { color: var(--ink); background: rgba(255, 255, 255, .8); }

.avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--brand-soft);
  color: var(--brand);
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  transition: transform .3s var(--spring);
}
.user-chip:hover .avatar { transform: scale(1.08) rotate(-4deg); }

/* ============ 平板 / 手机 ============ */

/* 1024 以下：顶栏从 grid 改 flex，导航保留且可横向滚动 */
@media (max-width: 1024px) {
  .topbar-inner {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 16px;
  }

  /* 用 display:contents 把 logo 与 nav 拆成两个独立 flex 项，
     让导航能占据中间的弹性空间；否则整块 brand-nav 会被挤没 */
  .brand-nav { display: contents; }
  .logo { order: 1; flex: none; white-space: nowrap; }

  .main-nav {
    order: 2;
    display: flex;
    flex: 1 1 auto;
    min-width: 0;
    gap: 2px;
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
  }
  .main-nav::-webkit-scrollbar { display: none; }

  .search-box { order: 3; flex: 0 1 200px; min-width: 0; }
  .search-box input { width: 100%; min-width: 0; font-size: 13px; }
  .search-panel {
    width: min(300px, 84vw);
    left: 0;
    transform: none;
  }

  .user-area { order: 4; flex: none; }
}

/* 768 以下：收起全局搜索（站内点词查义仍然可用），只留头像 */
@media (max-width: 768px) {
  .search-box { display: none; }
  .logo { font-size: 15px; }
  .nav-item { padding: 6px 10px; font-size: 13px; }
  .user-chip { padding: 3px; gap: 0; font-size: 0; }
  .user-chip :deep(.el-icon) { display: none; }
}

@media (max-width: 420px) {
  .logo { font-size: 14px; }
  .nav-item { padding: 6px 9px; font-size: 12.5px; }
}
</style>
