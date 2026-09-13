<template>
  <header class="topbar">
    <div class="topbar-inner">
      <span class="logo" @click="$router.push('/')">词境 LexiVerse</span>

      <!-- 全局词典搜索（2026-09-13 新增；实战中锁定） -->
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

      <span class="spacer"></span>
      <el-dropdown v-if="auth.isLoggedIn" @command="onCommand">
        <span class="user-chip clickable">
          {{ auth.nickname || auth.username }}
          <el-icon><ArrowDown /></el-icon>
        </span>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="/">仪表盘</el-dropdown-item>
            <el-dropdown-item command="/words">生词本</el-dropdown-item>
            <el-dropdown-item command="/generate">生成中心</el-dropdown-item>
            <el-dropdown-item command="/history">阅读记录</el-dropdown-item>
            <el-dropdown-item divided command="logout">登出</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </header>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '../stores/auth'
import { useArticleStore } from '../stores/article'
import { wordApi } from '../api'
import { errMsg } from '../api/http'

const router = useRouter()
const auth = useAuthStore()
const articleStore = useArticleStore()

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
let searchTimer: ReturnType<typeof setTimeout> | null = null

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
})
onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('click', onDocClick)
  if (searchTimer) clearTimeout(searchTimer)
})

function onCommand(cmd: string) {
  if (cmd === 'logout') {
    auth.logout()
    router.push('/login')
  } else {
    router.push(cmd)
  }
}
</script>

<style scoped>
.search-box {
  position: relative;
  margin-left: 24px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
  transition: border-color 0.2s ease;
}
.search-box:focus-within { border-color: rgba(34, 211, 238, 0.4); }
.search-box.locked { opacity: 0.45; }
.search-ico { color: var(--text-secondary); font-size: 14px; }
.search-box input {
  background: none; border: none; outline: none;
  color: var(--text-primary); font-size: 13px; width: 190px;
  font-family: inherit;
}
.search-box input::placeholder { color: var(--text-secondary); opacity: 0.7; }
.search-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  width: 300px;
  padding: 16px;
  border-radius: 12px;
  background: rgba(15, 23, 42, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.1);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.4);
  z-index: 200;
  text-align: left;
}
.dict-word { color: #67e8f9; font-size: 17px; font-weight: 700; }
.dict-en { margin-top: 6px; font-size: 12px; line-height: 1.5; }
.dict-cn { margin-top: 6px; color: var(--text-primary); font-size: 14px; line-height: 1.6; }
.pad { padding: 8px 0; text-align: center; }
.pad-top { margin-top: 12px; }
.mini { padding: 6px 14px; font-size: 13px; }

@media (max-width: 768px) {
  .search-box { margin-left: 12px; flex: 1; }
  .search-box input { width: 100%; }
  .search-panel { width: 260px; }
}

.user-chip {
  color: var(--text-secondary);
  font-size: 14px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border-radius: 10px;
  cursor: pointer;
}
.user-chip:hover { color: var(--text-primary); background: rgba(255, 255, 255, 0.06); }
</style>
