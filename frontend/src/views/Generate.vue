<template>
  <div class="page">
    <div class="flex-between mb-16">
      <h1 class="page-title">生成文章</h1>
      <span class="sub-text">今日额度 {{ quotaUsed }}/{{ quotaLimit }}</span>
    </div>

    <div class="two-col">
      <!-- ① 选词生成 -->
      <GlassCard class="pick-card">
        <h3 class="card-title">选词生成</h3>
        <p class="sub-text">从生词本挑选 3~20 词，AI 为你创作一篇语境文章</p>
        <el-input v-model="search" placeholder="搜索生词" size="small" clearable class="mt-16"
           />
        <div class="word-pick scroll-area mt-8">
          <label v-for="w in filtered" :key="w.id" class="pick-row clickable"
            :class="{ checked: selected.has(w.id), disabled: !selected.has(w.id) && atLimit }">
            <input v-model="picked" type="checkbox" :value="w.id" :disabled="!selected.has(w.id) && atLimit" />
            <span class="pw">{{ w.text }}</span>
            <span class="sub-text pd">{{ w.definition || '' }}</span>
          </label>
          <div v-if="!filtered.length" class="sub-text empty-pick">
            生词本为空，试试右侧的探索模式
          </div>
        </div>
        <div class="mt-8 pick-foot">
          <!-- R-1 三段式计数 -->
          <span class="sub-text">
            手动 {{ manualCount }} + 到期 {{ dueCount }} = 共 {{ manualCount + dueCount }}/20
          </span>
          <el-button v-if="dueWords.length && !dueAllIn" size="small" text type="primary"
            @click="addDue">
            带上今日到期词({{ dueWords.length }})
          </el-button>
        </div>
        <button class="btn-cta full mt-16" :disabled="!canGen || !!genStore.activeTaskId" @click="startPick">
          {{ genStore.activeTaskId ? '生成中…' : '生成 ➤' }}
        </button>
      </GlassCard>

      <!-- ② 探索模式 -->
      <GlassCard class="explore-card">
        <h3 class="card-title">探索模式</h3>
        <p class="sub-text">没有生词也能学：从词库随机抽词生成文章</p>
        <div class="mt-16 form-col">
          <div class="form-row">
            <span class="sub-text">难度档</span>
            <el-select v-model="exploreDiff" style="width: 160px">
              <el-option label="四级 CET4" value="CET4" />
              <el-option label="六级 CET6" value="CET6" />
              <el-option label="考研 KAOYAN" value="KAOYAN" />
              <el-option label="托福 TOEFL" value="TOEFL" />
              <el-option label="我的自定义词库" value="CUSTOM" />
            </el-select>
          </div>
          <div class="form-row">
            <span class="sub-text">抽词数</span>
            <el-input-number v-model="exploreCount" :min="15" :max="20" />
          </div>
          <div v-if="exploreDiff === 'CUSTOM'" class="custom-tip">
            <span class="sub-text">使用你上传的自定义词库（去重 ≤5000 词）</span>
            <el-button size="small" text type="primary" @click="uploadVisible = true">上传 / 更新</el-button>
          </div>
        </div>
        <button class="btn-cta full mt-16 push-bottom" :disabled="!canGen || !!genStore.activeTaskId" @click="startExplore">
          {{ genStore.activeTaskId ? '生成中…' : '探索生成 ➤' }}
        </button>
      </GlassCard>
    </div>

    <!-- 当前任务：把目标词一笔一笔写出来，填满等待 -->
    <GlassCard v-if="genStore.activeTaskId" class="gen-pulse running-card mt-24">
      <div class="running-text">正在为你写这一篇</div>
      <WriteWords class="ww-block" :words="genWords"
        hint="文章 + 5 道真题式选择题，通常需要 30~60 秒，完成后自动跳转" />
    </GlassCard>

    <!-- 历史任务 -->
    <div class="flex-between mt-24 mb-16">
      <h2 class="sec-title">历史任务</h2>
    </div>
    <GlassCard>
      <div class="task-list">
        <div v-for="t in genStore.history" :key="t.taskId" class="task-row row-flat">
          <span class="task-time sub-text">{{ shortTime(t.createdAt) }}</span>
          <el-tag size="small" effect="plain" :type="taskTagType(t.status)">{{ t.genType === 'EXPLORE' ? '探索' : '选词' }}</el-tag>
          <span v-if="t.status === 'SUCCESS'" class="ok">
            命中率 {{ Math.round((t.hitRatio || 0) * 100) }}%
          </span>
          <span v-else-if="t.status === 'FAILED'" class="err">失败</span>
          <span v-else class="sub-text">生成中…</span>
          <span class="spacer"></span>
          <el-button v-if="t.status === 'SUCCESS' && t.articleId" size="small" text type="primary"
            @click="$router.push(`/article/${t.articleId}`)">阅读</el-button>
          <el-button v-else-if="t.status === 'FAILED'" size="small" text type="primary"
            @click="retry">重试</el-button>
        </div>
        <div v-if="!genStore.history.length" class="sub-text empty-pick">还没有生成记录</div>
      </div>
    </GlassCard>

    <!-- 自定义词库上传 -->
    <el-dialog v-model="uploadVisible" title="上传自定义词库" width="480px">
      <p class="sub-text">每行一词，可选 Tab/逗号 分隔释义；重复上传将覆盖旧词库</p>
      <el-input v-model="syllabusText" type="textarea" :rows="8" class="mt-16"
        placeholder="harbor&#10;serene  adj. 安宁的" />
      <div class="mt-8 flex gap-8">
        <el-button size="small" @click="fileInput?.click()">选择文件（csv/xlsx）</el-button>
        <span v-if="uploadCount !== null" class="sub-text">已入库 {{ uploadCount }} 词</span>
      </div>
      <template #footer>
        <el-button @click="uploadVisible = false">关闭</el-button>
        <button class="btn-cta" :disabled="uploading" @click="doUploadText">
          {{ uploading ? '上传中…' : '上传' }}
        </button>
      </template>
    </el-dialog>
    <input ref="fileInput" type="file" accept=".csv,.xlsx" hidden @change="onSyllabusFile" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import GlassCard from '../components/GlassCard.vue'
import WriteWords from '../components/WriteWords.vue'
import { useGenStore } from '../stores/generate'
import { useAuthStore } from '../stores/auth'
import { wordApi, genApi, syllabusApi, dashApi } from '../api'
import { errMsg } from '../api/http'

defineOptions({ name: 'GenerateView' })  // keep-alive（F6）

const genStore = useGenStore()
const auth = useAuthStore()

const words = ref<any[]>([])
const dueWords = ref<any[]>([])
const picked = ref<number[]>([])
const search = ref('')
const quotaUsed = ref(0)
const quotaLimit = ref(20)

const exploreDiff = ref(auth.difficulty || 'CET6')
const exploreCount = ref(18)
const uploadVisible = ref(false)
const syllabusText = ref('')
const uploading = ref(false)
const uploadCount = ref<number | null>(null)
const fileInput = ref<HTMLInputElement>()
/** 等待期间逐词"写"出来的目标词（后端 start 接口返回，选词/探索都有） */
const genWords = ref<string[]>([])

const selected = computed(() => new Set(picked.value))
const manualCount = computed(() => picked.value.length)
/** R-1：到期词勾选状态与手动勾选去重合并 */
const dueIds = computed(() => new Set(dueWords.value.map((w: any) => w.id)))
const dueCount = computed(() => picked.value.filter((id) => dueIds.value.has(id)).length)
const dueAllIn = computed(() =>
  dueWords.value.length > 0 && dueWords.value.every((w: any) => selected.value.has(w.id))
)
const atLimit = computed(() => manualCount.value >= 20)
const canGen = computed(() => quotaUsed.value < quotaLimit.value)

const filtered = computed(() => {
  const kw = search.value.trim().toLowerCase()
  return kw ? words.value.filter((w) => w.text.includes(kw)) : words.value
})

onMounted(async () => {
  // F2：刷新恢复——拉历史任务，进行中任务自动恢复轮询
  await genStore.loadHistory().catch(() => {})
  await Promise.all([loadWords(), loadDue(), loadQuota()])
})

onUnmounted(() => {
  /* 轮询由 genStore 持有，页面卸载不清除（切页面后完成仍可跳转） */
})

async function loadWords() {
  try {
    const d: any = await wordApi.list({ page: 1, size: 100 })
    words.value = d.items
  } catch { /* 静默 */ }
}
async function loadDue() {
  try {
    const d: any = await wordApi.due()
    dueWords.value = d.items || []
  } catch { /* 静默 */ }
}
async function loadQuota() {
  try {
    const d: any = await dashApi.dashboard()
    quotaUsed.value = d.quotaUsed
    quotaLimit.value = d.quotaLimit
  } catch { /* 静默 */ }
}

function addDue() {
  for (const w of dueWords.value) {
    if (picked.value.length >= 20) break
    if (!selected.value.has(w.id)) picked.value.push(w.id)
  }
}

async function startPick() {
  if (manualCount.value < 3) {
    ElMessage.warning('至少选择 3 个词')
    return
  }
  try {
    const data: any = await genApi.start({ wordIds: [...selected.value] })
    genWords.value = data.words
      || words.value.filter((w: any) => selected.value.has(w.id)).map((w: any) => w.text)
    genStore.startPolling(data.taskId)
    quotaUsed.value += 1
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

async function startExplore() {
  try {
    const data: any = await genApi.start({
      explore: true,
      difficulty: exploreDiff.value,
      count: exploreCount.value,
    })
    genWords.value = data.words || []
    genStore.startPolling(data.taskId)
    quotaUsed.value += 1
    if (data.supplemented) {
      // R-3 降档 toast
      ElMessage.info(`自定义词库词量不足，已从 ${data.supplementFrom} 词库补充 ${data.supplemented} 词`)
    }
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

async function retry() {
  // 重新发起最近一次配置（简化：回到表单由用户确认）
  genStore.stopPolling()
  ElMessage.info('请重新选择配置发起')
}

async function doUploadText() {
  if (!syllabusText.value.trim()) return
  uploading.value = true
  try {
    const r: any = await syllabusApi.uploadText(syllabusText.value)
    uploadCount.value = r.wordCount
    ElMessage.success(`已入库 ${r.wordCount} 词`)
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    uploading.value = false
  }
}

async function onSyllabusFile(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const r: any = await syllabusApi.uploadFile(file)
    uploadCount.value = r.wordCount
    ElMessage.success(`已入库 ${r.wordCount} 词`)
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    ;(ev.target as HTMLInputElement).value = ''
  }
}

function taskTagType(s: string) {
  return ({ SUCCESS: 'success', FAILED: 'danger', RUNNING: 'primary', PENDING: 'info' } as any)[s] || 'info'
}
function shortTime(s: string) {
  return (s || '').slice(5, 16).replace('T', ' ')
}
</script>

<style scoped>
.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; align-items: stretch; }
.pick-card { padding: 22px; display: flex; flex-direction: column; }
.explore-card { padding: 22px; display: flex; flex-direction: column; }
.push-bottom { margin-top: auto; }
.card-title { margin: 0 0 6px; color: var(--ink); font-size: 17px; }
.word-pick { max-height: 300px; display: flex; flex-direction: column; gap: 4px; }
.pick-row { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-radius: 10px; cursor: pointer; }
.pick-row:hover { background: var(--surface-soft); }
.pick-row.checked { background: var(--brand-soft); border: 1px solid #CFE5DA; }
.pick-row.disabled { opacity: 0.35; cursor: not-allowed; }
.pw { color: var(--text-primary); font-weight: 500; min-width: 110px; }
.pd { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pick-foot { display: flex; justify-content: space-between; align-items: center; }
.full { width: 100%; }
.form-col { display: flex; flex-direction: column; gap: 12px; }
.form-row { display: flex; align-items: center; justify-content: space-between; }
.custom-tip { display: flex; align-items: center; gap: 8px; }
.running-card { padding: 24px; text-align: center; }
.ww-block { margin-top: 10px; }
.running-text { color: var(--brand); font-size: 17px; font-weight: 600; }
.sec-title { font-size: 18px; color: var(--ink); margin: 0; }
.task-list { padding: 12px; display: flex; flex-direction: column; gap: 8px; }
.task-row { display: flex; align-items: center; gap: 12px; padding: 10px 14px; }
.task-time { min-width: 110px; }
.ok { color: var(--green-ok); }
.err { color: var(--red-wrong); }
.spacer { flex: 1; }
.empty-pick { padding: 24px; text-align: center; }
@media (max-width: 992px) { .two-col { grid-template-columns: 1fr; } }
</style>
