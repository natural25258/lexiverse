<template>
  <div class="page article-page">
    <!-- 顶栏：模式切换 / 计时器 / 进度 -->
    <div class="flex-between mb-16">
      <div class="flex gap-12">
        <el-button text @click="$router.back()">← 返回</el-button>
        <el-tag v-if="store.mode === 'EXAM_RUNNING' || store.mode === 'EXAM_SUBMIT'"
          type="warning" effect="dark" round>实战模式</el-tag>
        <el-tag v-else effect="plain" round>{{ reviewMode ? '复盘' : '训练模式' }}</el-tag>
      </div>
      <div class="flex gap-12">
        <!-- P1：实战进行中隐藏切换按钮 -->
        <template v-if="store.mode === 'EXAM_RUNNING'">
          <span class="timer" :class="{ danger: overtimeWarn }">{{ timerText }}</span>
          <span class="sub-text">已答 {{ store.answeredCount }}/{{ questions.length }}</span>
          <button class="btn-cta" @click="confirmSubmit">交卷</button>
        </template>
        <template v-else-if="!reviewMode">
          <button class="btn-cta" @click="examChoiceVisible = true">开始实战</button>
        </template>
        <template v-else>
          <button class="btn-cta" @click="backToPractice">切回训练模式</button>
        </template>
      </div>
    </div>

    <!-- P2：软约束提示条（不弹窗打断） -->
    <div v-if="overtimeWarn" class="overtime-tip">时间已到，可继续完成作答（不会强制收卷）</div>

    <div class="layout">
      <!-- 文章正文 -->
      <GlassCard class="article-card">
        <div class="scroll-area article-scroll">
          <h1 class="article-title">{{ article.title }}</h1>
          <p class="meta sub-text">
            {{ article.wordCount }} 词 · {{ article.difficulty }} ·
            {{ article.source === 'EXPLORE' ? '探索' : '选词生成' }}
          </p>
          <!-- 复盘模式：原文默认折叠（R3），点定位句展开 -->
          <div v-if="reviewMode && !showPassage" class="fold clickable" @click="showPassage = true">
            展开原文 ▾
          </div>
          <div v-show="!reviewMode || showPassage" ref="passageRef" class="passage"
            @click="onWordClick">
            <span v-for="(seg, i) in segments" :key="i" :class="{ 'seg-target': seg.target }">
              <template v-if="seg.target">
                <span v-for="(tk, j) in seg.tokens" :key="j" class="target-word">{{ tk }}</span>
              </template>
              <template v-else>{{ seg.text }}</template>
            </span>
          </div>
        </div>
      </GlassCard>

      <!-- 右侧：训练=释义小窗；实战=答题区 -->
      <div class="side">
        <!-- 释义小窗（训练/复盘可用，实战锁定 DD-二 2） -->
        <GlassCard v-if="store.mode === 'PRACTICE' || reviewMode" class="dict-card">
          <div v-if="dictLoading" class="dict-skeleton sub-text">查询中…</div>
          <template v-else-if="dict">
            <div class="dict-word">{{ dict.word }}</div>
            <div v-if="dict.en" class="dict-en sub-text">{{ dict.en }}</div>
            <div v-if="dict.cn" class="dict-cn">{{ dict.cn }}</div>
            <div v-if="!dict.en && !dict.cn" class="sub-text">暂无释义</div>
            <div class="mt-16">
              <button v-if="!dict.inWordbook" class="btn-cta" style="padding: 8px 16px; font-size: 14px"
                @click="collect">加入生词本</button>
              <el-button v-else size="small" disabled plain>已在生词本</el-button>
            </div>
          </template>
          <div v-else class="sub-text dict-empty">点击文中任意单词查看释义</div>
        </GlassCard>

        <!-- 题目区 -->
        <GlassCard class="quiz-card">
          <div class="scroll-area quiz-scroll">
            <!-- 训练：折叠可选做题（P3） -->
            <template v-if="store.mode === 'PRACTICE'">
              <div v-if="!practiceOpen" class="fold clickable" @click="practiceOpen = true">
                检验一下 —— 本篇 {{ questions.length }} 题 ▾
              </div>
              <template v-else>
                <div class="flex-between mb-8">
                  <span class="q-title">随堂练习（不计时）</span>
                  <el-button text size="small" @click="practiceOpen = false">收起</el-button>
                </div>
                <QuestionItem v-for="q in questions" :key="q.id" :q="q" mode="practice"
                  :draft="store.drafts[q.id]" @pick="(c: string) => store.setDraft(q.id, c)" />
              </template>
            </template>

            <!-- 实战作答 -->
            <template v-else-if="store.mode === 'EXAM_RUNNING'">
              <div class="q-title">实战答题</div>
              <QuestionItem v-for="q in questions" :key="q.id" :q="q" mode="exam"
                :draft="store.drafts[q.id]" @pick="(c: string) => store.setDraft(q.id, c)" />
            </template>

            <!-- 交卷中 -->
            <div v-else-if="store.mode === 'EXAM_SUBMIT'" class="dict-skeleton sub-text">判分中…</div>

            <!-- 复盘 -->
            <template v-else-if="reviewMode">
              <div class="score-card">
                <span class="score">{{ reviewScore }}</span>
                <span class="sub-text">分 · 用时 {{ reviewDuration }}</span>
              </div>
              <QuestionItem v-for="q in questions" :key="q.id" :q="q" mode="review"
                :myChoice="myChoiceOf(q.id)" @locate="locateEvidence" />
              <!-- P4：错题一键复习 -->
              <div v-if="wrongWords.length" class="wrong-bar">
                <div class="sub-text">错题涉及目标词：{{ wrongWords.join(' · ') }}</div>
                <button class="btn-cta mt-8" style="padding: 8px 16px; font-size: 14px"
                  :disabled="batchReviewing" @click="batchReview">
                  {{ batchReviewing ? '提交中…' : '一键发起复习' }}
                </button>
              </div>
            </template>
          </div>
        </GlassCard>
      </div>
    </div>

    <!-- 时长设定弹窗（EXAM_READY） -->
    <el-dialog v-model="examReadyVisible" title="开始实战" width="380px">
      <p class="sub-text">预估时长按词数估算（110 词/分钟 + 做题缓冲），可调整 5~60 分钟</p>
      <div class="flex-between mt-16">
        <span>时长</span>
        <el-input-number v-model="examMinutes" :min="5" :max="60" />
      </div>
      <p class="sub-text mt-16">实战中：点词释义与收词将锁定，计时归零不会强制收卷</p>
      <template #footer>
        <el-button @click="examReadyVisible = false">取消</el-button>
        <button class="btn-cta" @click="startExam">开始</button>
      </template>
    </el-dialog>

    <!-- 实战方式二选一（2026-09-13 体验修订：排除练习效应） -->
    <el-dialog v-model="examChoiceVisible" title="选择实战方式" width="480px"
      :close-on-click-modal="!regenerating" :show-close="!regenerating">
      <div class="choice-list">
        <div class="choice-card clickable" @click="chooseSameArticle">
          <div class="choice-title">本篇实战</div>
          <div class="sub-text">刚读过的这篇直接计时作答，不消耗额度</div>
        </div>
        <div class="choice-card clickable" :class="{ disabled: regenerating }" @click="chooseNewArticle">
          <div class="choice-title">换新文章实战 <span class="quota-tip">消耗 1 次额度</span></div>
          <div class="sub-text">同一批目标词生成全新文章与题目，排除记忆干扰，检验真实掌握度</div>
        </div>
      </div>
      <div v-if="regenerating" class="regen-status">
        <span class="regen-pulse"></span>
        <div>
          <div>新文章生成中…（约 30~60 秒）</div>
          <div class="sub-text">完成后自动进入新文章实战，可先关闭本窗口</div>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import GlassCard from '../components/GlassCard.vue'
import QuestionItem from '../components/QuestionItem.vue'
import { articleApi, genApi, quizApi, wordApi, reviewApi } from '../api'
import { errMsg } from '../api/http'
import { useArticleStore } from '../stores/article'

const route = useRoute()
const router = useRouter()
const store = useArticleStore()

const article = ref<any>({})
const words = ref<any[]>([])
const questions = ref<any[]>([])
const lastAttempt = ref<any>(null)
const passageRef = ref<HTMLElement>()

const practiceOpen = ref(false)
const showPassage = ref(false)
const dict = ref<any>(null)
const dictLoading = ref(false)
const examMinutes = ref(5)
const batchReviewing = ref(false)
const examChoiceVisible = ref(false)
const regenerating = ref(false)
let regenTimer: ReturnType<typeof setInterval> | null = null

let dictTimer: ReturnType<typeof setTimeout> | null = null
let tickTimer: ReturnType<typeof setInterval> | null = null

/** [[word]] 标记解析为段落 segments */
const segments = computed(() => {
  const content: string = article.value.content || ''
  const out: { target: boolean; text?: string; tokens?: string[] }[] = []
  const re = /\[\[([^\]]+)\]\]/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(content))) {
    if (m.index > last) out.push({ target: false, text: content.slice(last, m.index) })
    out.push({ target: true, tokens: m[1].split(/(\s+)/) })
    last = m.index + m[0].length
  }
  if (last < content.length) out.push({ target: false, text: content.slice(last) })
  return out
})

const reviewMode = computed(() => store.mode === 'REVIEW')
const overtimeWarn = computed(() => store.overtime)
const reviewScore = computed(() => store.lastResult?.score ?? lastAttempt.value?.score ?? 0)
const reviewDuration = computed(() => {
  const s = reviewDurationSec.value
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})
const reviewDurationSec = ref(0)

const timerText = computed(() => {
  const s = store.examRemain
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
})

/** 复盘：错题目标词归集（DD-二 5.2：related_words ∩ 答错；无标注取 evidence 中目标词） */
const wrongWords = computed(() => {
  if (!store.lastResult) return []
  const wrongSet = new Set(store.lastResult.wrongQuestions)
  const targetTexts = new Set(words.value.map((w: any) => w.text))
  const out = new Set<string>()
  for (const q of questions.value) {
    if (!wrongSet.has(q.id)) continue
    for (let rw of q.relatedWords || []) {
      rw = rw.toLowerCase()
      if (targetTexts.has(rw)) out.add(rw)
    }
    if (!(q.relatedWords || []).length && q.evidence) {
      // evidence 句中出现的目标词兜底
      for (const w of words.value) {
        if (w.hit && q.evidence.toLowerCase().includes(w.text)) out.add(w.text)
      }
    }
  }
  return [...out]
})

const examReadyVisible = computed({
  get: () => store.mode === 'EXAM_READY',
  set: (v) => { if (!v && store.mode === 'EXAM_READY') store.mode = 'PRACTICE' },
})

async function loadArticle(id: number) {
  store.reset()
  try {
    // mode=PRACTICE：后端返回答案（训练即时判分 P3 + 复盘恢复共用）
    const data: any = await articleApi.detail(id, 'PRACTICE')
    article.value = data.article
    words.value = data.words
    questions.value = data.questions
    lastAttempt.value = data.lastAttempt
    // DD-二 1.3：有交卷记录 → 直接进复盘（REVIEW 恢复）
    if (lastAttempt.value) {
      store.mode = 'REVIEW'
      const attempts: any = await quizApi.attempts(id).catch(() => [])
      const a = attempts[0]
      if (a) {
        reviewDurationSec.value = a.durationSeconds
        store.lastResult = {
          attemptId: a.attemptId,
          score: Number(a.score),
          answers: a.answers,
          wrongQuestions: a.answers.filter((x: any) => !x.correct).map((x: any) => x.questionId),
        }
      }
    }
    // 时长预估：ceil(词数/110) + 2 分钟缓冲
    examMinutes.value = Math.min(60, Math.max(5, Math.ceil((data.article.wordCount || 300) / 110) + 2))
    // 换新文章实战跳转：直接进入时长设定
    if (route.query.exam === '1' && !lastAttempt.value) {
      store.mode = 'EXAM_READY'
      router.replace({ query: {} })
    }
  } catch (e) {
    ElMessage.error(errMsg(e))
    router.back()
  }
}

onMounted(() => loadArticle(Number(route.params.id)))

/** 同路由文章互跳（换新文章实战）：组件复用不重新挂载，watch 参数重新加载 */
watch(() => route.params.id, (nid) => {
  if (!nid || !route.path.startsWith('/article/')) return
  if (tickTimer) { clearInterval(tickTimer); tickTimer = null }
  dict.value = null
  practiceOpen.value = false
  showPassage.value = false
  loadArticle(Number(nid))
})

onUnmounted(() => {
  if (tickTimer) clearInterval(tickTimer)
  stopRegenPolling()
  // 离开阅读页清理实战状态（顶栏全局词典锁定依赖该状态）
  if (store.mode === 'EXAM_RUNNING' || store.mode === 'EXAM_SUBMIT') store.reset()
})

/* ---------- 实战方式二选一（2026-09-13 修订：练习效应） ---------- */
function chooseSameArticle() {
  examChoiceVisible.value = false
  store.mode = 'EXAM_READY'
}

async function chooseNewArticle() {
  if (regenerating.value) return
  regenerating.value = true
  try {
    // 1. 目标词全部入库（生成 API 只认生词本 wordId；已在库的直接复用）
    const ids: number[] = []
    for (const w of words.value) {
      if (w.wordId) { ids.push(w.wordId); continue }
      const r: any = await wordApi.collect({ text: w.text, articleId: article.value.id })
      ids.push(r.id)
      w.wordId = r.id
    }
    if (ids.length < 3) throw new Error('目标词不足 3 个，无法生成')
    // 2. 发起生成（同批目标词，上限 20）
    const resp: any = await genApi.start({ wordIds: ids.slice(0, 20) })
    // 3. 本地轮询：成功后跳新文章并直接进入实战
    pollRegen(resp.taskId)
  } catch (e) {
    regenerating.value = false
    ElMessage.error(errMsg(e))
  }
}

function pollRegen(taskId: number) {
  stopRegenPolling()
  regenTimer = setInterval(async () => {
    try {
      const s: any = await genApi.status(taskId)
      if (s.status === 'SUCCESS') {
        stopRegenPolling()
        regenerating.value = false
        examChoiceVisible.value = false
        router.push(`/article/${s.articleId}?exam=1`)
      } else if (s.status === 'FAILED') {
        stopRegenPolling()
        regenerating.value = false
        ElMessage.error(s.errorMsg || '生成失败，额度已退回')
      }
    } catch {
      stopRegenPolling()
      regenerating.value = false
      ElMessage.error('任务状态查询失败，请到生成中心查看')
    }
  }, 2000)
}

function stopRegenPolling() {
  if (regenTimer) { clearInterval(regenTimer); regenTimer = null }
}

watch(() => store.mode, (m) => {
  if (m === 'EXAM_RUNNING') {
    tickTimer = setInterval(() => store.tick(), 1000)
  } else if (tickTimer) {
    clearInterval(tickTimer)
    tickTimer = null
  }
})

/* ---------- 点词（训练/复盘可用，实战锁死） ---------- */
function onWordClick(ev: MouseEvent) {
  if (store.mode !== 'PRACTICE' && !reviewMode.value) return
  const el = ev.target as HTMLElement
  let word = ''
  if (el.classList?.contains('target-word')) {
    // 目标词高亮 span：本身就是单词，直接取文本
    word = (el.textContent || '').trim().replace(/[^A-Za-z'-]/g, '')
  } else {
    // 普通文本段：按点击位置取词（划词软件标准做法）
    word = wordAtPoint(ev.clientX, ev.clientY)
  }
  // 首尾连接符修剪 + 长度上限（超长串不发请求）
  word = word.replace(/^['-]+|['-]+$/g, '')
  if (!word || word.length < 2 || word.length > 30) return
  if (dictTimer) clearTimeout(dictTimer)
  // F3：300ms 防抖
  dictTimer = setTimeout(() => lookup(word.toLowerCase()), 300)
}

/** 按坐标取词：caretRangeFromPoint 拿到文本节点内偏移，向两侧扩展到单词边界 */
function wordAtPoint(x: number, y: number): string {
  const doc = document as any
  let node: Node | null = null
  let offset = 0
  if (typeof doc.caretRangeFromPoint === 'function') {
    const r = doc.caretRangeFromPoint(x, y)
    if (r) { node = r.startContainer; offset = r.startOffset }
  } else if (typeof doc.caretPositionFromPoint === 'function') {
    const p = doc.caretPositionFromPoint(x, y)
    if (p) { node = p.offsetNode; offset = p.offset }
  }
  if (!node || node.nodeType !== Node.TEXT_NODE) return ''
  const text = node.textContent || ''
  const isW = (c: string) => /[A-Za-z'-]/.test(c)
  let start = offset
  let end = offset
  if ((offset > 0 && isW(text[offset - 1])) || isW(text[offset])) {
    // 光标落在词内：向两侧扩展到边界
    while (start > 0 && isW(text[start - 1])) start--
    while (end < text.length && isW(text[end])) end++
  } else {
    // 落在空白/标点上：先向右找最近词，找不到再向左
    let i = offset
    while (i < text.length && !isW(text[i])) i++
    const s2 = i
    while (i < text.length && isW(text[i])) i++
    if (s2 < i) { start = s2; end = i } else {
      let j = offset
      while (j > 0 && !isW(text[j - 1])) j--
      const e2 = j
      while (j > 0 && isW(text[j - 1])) j--
      if (j >= e2) return ''
      start = j; end = e2
    }
  }
  return text.slice(start, end).replace(/^['-]+|['-]+$/g, '')
}

let lastLookupKey = ''
async function lookup(word: string) {
  if (word === lastLookupKey && dict.value) return  // F3：请求中禁发新请求的简化版
  lastLookupKey = word
  dictLoading.value = true
  try {
    dict.value = await wordApi.dict(word)
  } catch (e) {
    dict.value = { word, en: '', cn: '', inWordbook: false }
  } finally {
    dictLoading.value = false
  }
}

async function collect() {
  if (!dict.value) return
  try {
    const r: any = await wordApi.collect({
      text: dict.value.word,
      definition: dict.value.cn || undefined,
      articleId: article.value.id,
    })
    dict.value.inWordbook = true
    if (!r.duplicated) ElMessage.success('已加入生词本')
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

/* ---------- 实战 ---------- */
async function startExam() {
  // 加固：拉无答案版题目覆盖内存，实战期间网络层与内存均无答案
  try {
    const data: any = await articleApi.detail(article.value.id, 'EXAM')
    questions.value = data.questions
  } catch { /* 拉取失败不阻塞实战 */ }
  store.startExam(examMinutes.value)
}

async function confirmSubmit() {
  if (store.answeredCount === 0) {
    ElMessage.warning('至少作答 1 题才能交卷')
    return
  }
  const unanswered = questions.value.length - store.answeredCount
  try {
    await ElMessageBox.confirm(
      `已答 ${store.answeredCount} 题${unanswered ? `，${unanswered} 题未作答` : ''}，确认交卷？`,
      '交卷确认',
      { confirmButtonText: '交卷', cancelButtonText: '继续作答' }
    )
  } catch { return }
  await submit()
}

async function submit() {
  store.mode = 'EXAM_SUBMIT'
  try {
    const answers = questions.value
      .filter((q) => store.drafts[q.id])
      .map((q) => ({ questionId: q.id, choice: store.drafts[q.id] }))
    const r: any = await quizApi.submit({
      articleId: article.value.id,
      mode: 'EXAM',
      durationSeconds: store.examTotal - store.examRemain,
      answers,
    })
    store.lastResult = r
    reviewDurationSec.value = store.examTotal - store.examRemain
    store.mode = 'REVIEW'
    // 交卷后重新拉题：此刻后端返回答案/定位句/解析，复盘完整展示
    articleApi.detail(article.value.id, 'PRACTICE')
      .then((d: any) => { questions.value = d.questions })
      .catch(() => {})
  } catch (e) {
    ElMessage.error(errMsg(e))
    store.mode = 'EXAM_RUNNING'  // 判分失败回到作答，草稿还在
  }
}

async function backToPractice() {
  // 实战期间题目被无答案版覆盖，切回训练需恢复答案（即时判分）
  if (!questions.value[0]?.answer) {
    try {
      const d: any = await articleApi.detail(article.value.id, 'PRACTICE')
      questions.value = d.questions
    } catch { /* 忽略：保持现状 */ }
  }
  store.mode = 'PRACTICE'
  showPassage.value = true
}

function myChoiceOf(qid: number): string | null {
  if (store.lastResult) {
    return store.lastResult.answers.find((a) => a.questionId === qid)?.choice ?? null
  }
  return null
}

/* ---------- 复盘定位句：滚动到原文并高亮 ---------- */
function locateEvidence(evidence: string) {
  showPassage.value = true
  requestAnimationFrame(() => {
    const passage = passageRef.value
    if (!passage) return
    const text = passage.textContent || ''
    const idx = text.indexOf(evidence.slice(0, 40))
    if (idx >= 0) {
      // 简化定位：遍历子节点找到包含句子的元素滚动过去
      const walker = document.createTreeWalker(passage, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walker.nextNode())) {
        if (node.textContent && evidence.slice(0, 40).includes(node.textContent.trim().slice(0, 20))) {
          const parent = (node as Text).parentElement
          parent?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          parent?.animate(
            [{ background: 'rgba(34,211,238,0.3)' }, { background: 'transparent' }],
            { duration: 1800 }
          )
          return
        }
      }
    }
  })
}

/* ---------- P4 错题一键复习 ---------- */
async function batchReview() {
  batchReviewing.value = true
  try {
    const r: any = await reviewApi.batch({
      wordTexts: wrongWords.value,
      quality: 1,
      articleId: article.value.id,
    })
    ElMessage.success(`${r.scheduled} 个词已加入明日复习计划${r.collected ? `（新收录 ${r.collected}）` : ''}`)
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    batchReviewing.value = false
  }
}
</script>

<style scoped>
.article-page { max-width: 1280px; }
.layout { display: grid; grid-template-columns: 1fr 400px; gap: 16px; align-items: start; }
.article-card { padding: 28px 32px; }
.article-title { color: #fff; font-size: 22px; margin: 0 0 6px; }
.article-scroll { max-height: calc(100vh - 190px); }
.passage {
  color: var(--text-article); font-size: 16px; line-height: 2;
  white-space: pre-wrap; margin-top: 12px;
}
.seg-target .target-word { margin: 0 1px; }
.timer { font-size: 20px; font-weight: 700; color: var(--text-primary); font-variant-numeric: tabular-nums; }
.timer.danger { color: var(--red-wrong); }
.overtime-tip {
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.35);
  color: #FCD34D; border-radius: 10px; padding: 8px 14px; font-size: 13px; margin-bottom: 12px;
}
.side { display: flex; flex-direction: column; gap: 16px; }
.dict-card { padding: 20px; position: sticky; top: 72px; }
.dict-word { color: #67E8F9; font-size: 20px; font-weight: 700; }
.dict-en { margin-top: 8px; font-size: 13px; }
.dict-cn { margin-top: 6px; color: var(--text-primary); line-height: 1.6; }
.dict-empty, .dict-skeleton { padding: 12px 0; text-align: center; }
.quiz-card { padding: 20px; }
.quiz-scroll { max-height: calc(100vh - 190px); }
.q-title { color: #fff; font-weight: 600; margin-bottom: 12px; }
.fold {
  color: #67E8F9; padding: 10px; text-align: center; cursor: pointer;
  border: 1px dashed rgba(255,255,255,0.15); border-radius: 10px;
}
.score-card { text-align: center; padding: 8px 0 16px; border-bottom: 1px solid rgba(255,255,255,0.08); margin-bottom: 16px; }
.score { color: var(--green-ok); font-size: 36px; font-weight: 700; }
.wrong-bar { margin-top: 16px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.08); }
.choice-list { display: flex; flex-direction: column; gap: 12px; }
.choice-card {
  padding: 16px 18px; border-radius: 12px;
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08);
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.choice-card:hover { border-color: rgba(34,211,238,0.4); transform: scale(0.99); }
.choice-card.disabled { pointer-events: none; opacity: 0.6; }
.choice-title { color: var(--text-primary); font-weight: 600; font-size: 15px; }
.quota-tip { font-size: 12px; color: #FCD34D; font-weight: 400; margin-left: 6px; }
.regen-status {
  margin-top: 14px; padding: 14px; border-radius: 12px;
  display: flex; gap: 12px; align-items: center;
  background: rgba(34,211,238,0.06); border: 1px solid rgba(34,211,238,0.25);
  color: var(--text-primary); font-size: 14px;
}
.regen-pulse {
  width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0;
  background: linear-gradient(135deg, #22D3EE, #3B82F6);
  animation: regen-breathe 1.4s ease-in-out infinite;
}
@keyframes regen-breathe {
  0%, 100% { opacity: 0.4; transform: scale(0.8); }
  50% { opacity: 1; transform: scale(1.15); }
}
@media (prefers-reduced-motion: reduce) { .regen-pulse { animation: none; } }
@media (max-width: 992px) {
  .layout { grid-template-columns: 1fr; }
  .dict-card { position: static; order: -1; }  /* 移动端小窗置顶（简化处理底部抽屉） */
}
</style>
