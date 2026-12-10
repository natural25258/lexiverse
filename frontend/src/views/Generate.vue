<template>
  <div class="bc dash gen">
    <main class="wrap">
      <section class="head">
        <p class="bc-eyebrow">NO.005 — 今日额度 {{ quotaUsed }} / {{ quotaLimit }}</p>
        <h1 class="title">
          <renzhen-write writer="sprout" size="44" width="460" lead="1.05">让它写一篇。</renzhen-write>
        </h1>
        <p class="bc-lead">从生词本挑几个词，或者让词库按难度抽一批，编成一篇有论点的文章。</p>
      </section>

      <div class="two-col">
        <!-- ① 选词生成 -->
        <section class="gc">
          <div class="gc-head">
            <h2 class="gc-title">选词生成</h2>
            <span class="gc-no">01</span>
          </div>
          <p class="bc-row-sub">从生词本挑 3~20 个词，AI 把它们编进一篇文章。</p>

          <el-input v-model="search" class="pick-search" placeholder="搜索生词" clearable />

          <div class="word-pick">
            <label
              v-for="w in filtered"
              :key="w.id"
              class="pick-row"
              :class="{ on: selected.has(w.id), off: !selected.has(w.id) && atLimit }"
            >
              <input
                v-model="picked"
                type="checkbox"
                :value="w.id"
                :disabled="!selected.has(w.id) && atLimit"
                class="pick-input"
              />
              <span class="tick" aria-hidden="true">
                <svg viewBox="0 0 16 16"><path pathLength="1" d="M3 8.4 C 4.6 10, 5.8 11.4, 6.6 12.2 C 8.4 9.4, 10.6 6, 13.4 3" /></svg>
              </span>
              <span class="pw">{{ w.text }}</span>
              <span class="pd">{{ w.definition || '' }}</span>
            </label>
            <p v-if="!filtered.length" class="bc-row-sub empty-pick">生词本为空，试试右边的探索模式</p>
          </div>

          <div class="pick-foot">
            <span>手动 {{ manualCount }} + 到期 {{ dueCount }} = 共 {{ manualCount + dueCount }} / 20</span>
            <button v-if="dueWords.length && !dueAllIn" class="bc-link" @click="addDue">
              带上今日到期词（{{ dueWords.length }}）
            </button>
          </div>

          <button class="bc-btn full" :disabled="!canGen || !!genStore.activeTaskId" @click="startPick">
            {{ genStore.activeTaskId ? '正在写…' : '生成这一篇 →' }}
          </button>
        </section>

        <!-- ② 探索模式 -->
        <section class="gc">
          <div class="gc-head">
            <h2 class="gc-title">探索模式</h2>
            <span class="gc-no">02</span>
          </div>
          <p class="bc-row-sub">生词本空着也能用：从内置词库按难度抽词。</p>

          <div class="chips-row">
            <span class="bc-label inline">难度档</span>
            <div class="bc-chips">
              <button
                v-for="d in DIFFS"
                :key="d.value"
                class="bc-chip"
                :aria-pressed="exploreDiff === d.value"
                @click="exploreDiff = d.value"
              >{{ d.label }}</button>
            </div>
          </div>

          <div class="chips-row">
            <span class="bc-label inline">抽词数</span>
            <div class="stepper">
              <button class="step" :disabled="exploreCount <= 15" @click="exploreCount = Math.max(15, exploreCount - 1)">−</button>
              <span class="step-no">{{ exploreCount }}</span>
              <button class="step" :disabled="exploreCount >= 20" @click="exploreCount = Math.min(20, exploreCount + 1)">+</button>
            </div>
          </div>

          <p v-if="exploreDiff === 'CUSTOM'" class="bc-row-sub custom-tip">
            用你上传的自定义词库（去重 ≤ 5000 词）
            <button class="bc-link" @click="uploadVisible = true">上传 / 更新</button>
          </p>

          <button class="bc-btn full" :disabled="!canGen || !!genStore.activeTaskId" @click="startExplore">
            {{ genStore.activeTaskId ? '正在写…' : '探索一篇 →' }}
          </button>
          <p class="tip">生成通常 30~60 秒，写完自动进入阅读页；探索模式不会写进你的生词本。</p>
        </section>
      </div>

      <!-- 当前任务：把目标词一笔一笔写出来 -->
      <section v-if="genStore.activeTaskId" class="running">
        <p class="running-text">正在为你写这一篇</p>
        <WriteWords class="ww-block" :words="genWords"
          hint="文章 + 5 道真题式选择题，通常需要 30~60 秒，完成后自动跳转" />
      </section>

      <!-- 最近生成 -->
      <section class="bc-sec">
        <div class="bc-sec-head">
          <span class="no">03</span>
          <h2>最近生成</h2>
          <span class="more">{{ genStore.history.length }} 条</span>
        </div>
        <div v-for="t in genStore.history" :key="t.taskId" class="bc-row task-row">
          <div class="row-main">
            <p class="row-title">{{ t.genType === 'EXPLORE' ? '探索生成' : '选词生成' }}</p>
            <p class="bc-row-sub">{{ shortTime(t.createdAt) }} · {{ t.genType === 'EXPLORE' ? '探索' : '选词' }}</p>
          </div>
          <span v-if="t.status === 'SUCCESS'" class="ok">命中 {{ Math.round((t.hitRatio || 0) * 100) }}%</span>
          <span v-else-if="t.status === 'FAILED'" class="err">失败</span>
          <span v-else class="go">生成中…</span>
          <button v-if="t.status === 'SUCCESS' && t.articleId" class="go link" @click="$router.push(`/article/${t.articleId}`)">去读 →</button>
          <button v-else-if="t.status === 'FAILED'" class="go link" @click="retry">重试</button>
          <span v-else></span>
        </div>
        <p v-if="!genStore.history.length" class="bc-row-sub empty-pick">还没有生成记录</p>
      </section>

      <el-dialog v-model="uploadVisible" title="上传自定义词库" width="480px">
        <p class="bc-row-sub">每行一词，可选 Tab/逗号 分隔释义；重复上传将覆盖旧词库</p>
        <el-input v-model="syllabusText" type="textarea" :rows="8" class="mt-16"
          placeholder="harbor&#10;serene  adj. 安宁的" />
        <div class="mt-8 flex gap-8">
          <el-button size="small" @click="fileInput?.click()">选择文件（csv/xlsx）</el-button>
          <span v-if="uploadCount !== null" class="bc-row-sub">已入库 {{ uploadCount }} 词</span>
        </div>
        <template #footer>
          <el-button @click="uploadVisible = false">关闭</el-button>
          <button class="bc-btn" :disabled="uploading" @click="doUploadText">
            {{ uploading ? '上传中…' : '上传' }}
          </button>
        </template>
      </el-dialog>
      <input ref="fileInput" type="file" accept=".csv,.xlsx" hidden @change="onSyllabusFile" />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import WriteWords from '../components/WriteWords.vue'
import { useGenStore } from '../stores/generate'
import { useAuthStore } from '../stores/auth'
import { wordApi, genApi, syllabusApi, dashApi } from '../api'
import { errMsg } from '../api/http'

defineOptions({ name: 'GenerateView' })  // keep-alive（F6）

const DIFFS = [
  { label: '四级', value: 'CET4' },
  { label: '六级', value: 'CET6' },
  { label: '考研', value: 'KAOYAN' },
  { label: '托福', value: 'TOEFL' },
  { label: '自定义词库', value: 'CUSTOM' },
]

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
  document.body.classList.add('bc')
  // F2：刷新恢复——拉历史任务，进行中任务自动恢复轮询
  await genStore.loadHistory().catch(() => {})
  await Promise.all([loadWords(), loadDue(), loadQuota()])
})
onBeforeUnmount(() => document.body.classList.remove('bc'))
// keep-alive 缓存：回到本页时补一次数据（生词可能在别处新增了）
onActivated(() => { document.body.classList.add('bc'); loadWords(); loadDue(); loadQuota() })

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

function shortTime(s: string) {
  return (s || '').slice(5, 16).replace('T', ' ')
}
</script>

<style scoped>
.wrap { width: 100%; max-width: 1240px; margin: 0 auto; padding: 18px 40px 40px; }

.head { padding: 6px 0 2px; }
.title { margin: 8px 0 12px; }

.two-col { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-top: 8px; }

.gc {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--bc-hair);
  background: #fffefb;
  padding: 22px 24px 24px;
}
.gc-head { display: flex; align-items: baseline; justify-content: space-between; }
.gc-title { margin: 0 0 6px; font-family: var(--bc-display); font-weight: 400; font-size: 22px; }
.gc-no { font-family: var(--bc-hand); font-size: 18px; color: var(--bc-ink-3); }

.pick-search { margin: 16px 0 8px; }
.word-pick { min-height: 168px; max-height: 268px; overflow: auto; }
.pick-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 2px;
  border-bottom: 1px solid var(--bc-hair);
  cursor: pointer;
}
.pick-row.off { opacity: .38; cursor: not-allowed; }
.pick-input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.tick { width: 16px; height: 16px; border: 1.4px solid var(--bc-ink-3); position: relative; flex: none; }
.tick svg { position: absolute; inset: -5px; width: 26px; height: 26px; overflow: visible; }
.tick svg path {
  fill: none;
  stroke: var(--bc-pen);
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  transition: stroke-dashoffset .22s ease;
}
.pick-input:checked ~ .tick { border-color: var(--bc-ink-2); }
.pick-input:checked ~ .tick svg path { stroke-dashoffset: 0; }
.pw { font-size: 16px; min-width: 104px; }
.pd { font-size: 12px; color: var(--bc-ink-3); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.empty-pick { padding: 28px 0; }

.pick-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 12px 0 14px;
  font-size: 12px;
  color: var(--bc-ink-3);
}

.chips-row { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--bc-hair); }
.bc-label.inline { margin: 0; flex: none; width: 48px; }
.stepper { display: flex; align-items: center; gap: 2px; }
.step {
  width: 32px;
  height: 30px;
  border: 1px solid var(--bc-hair);
  background: none;
  font: inherit;
  font-size: 16px;
  color: var(--bc-ink-2);
  cursor: pointer;
}
.step:disabled { opacity: .35; cursor: default; }
.step-no {
  min-width: 52px;
  text-align: center;
  font-family: var(--bc-hand);
  font-size: 22px;
  color: var(--bc-ink);
}
.custom-tip { display: flex; align-items: center; gap: 10px; padding: 10px 0 0; }

.full { width: 100%; margin-top: auto; }
.gc .bc-btn { margin-top: 14px; }
.tip { margin: 12px 0 0; font-size: 12px; line-height: 1.7; color: var(--bc-ink-3); }

.running { margin-top: 26px; padding: 26px 24px; border: 1px solid var(--bc-hair); text-align: center; }
.running-text { margin: 0 0 6px; font-size: 15px; color: var(--bc-ink-2); }
.ww-block { margin-top: 4px; }

.task-row { grid-template-columns: minmax(0, 1fr) 96px 88px; gap: 18px; padding: 12px 0; }
.row-main { min-width: 0; }
.row-title {
  margin: 0 0 4px;
  font-size: 16px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ok { color: var(--bc-green); font-size: 13px; }
.err { color: var(--bc-pen); font-size: 13px; }
.go { font-size: 13px; color: var(--bc-ink-3); text-align: right; }
.go.link { border: 0; background: none; font: inherit; font-size: 13px; color: var(--bc-ink-2); cursor: pointer; padding: 6px 0; }
.go.link:hover { color: var(--bc-pen); }

@media (max-width: 992px) {
  .wrap { padding: 12px 18px 30px; }
  .two-col { grid-template-columns: 1fr; gap: 18px; }
}
</style>
